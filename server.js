const http = require('http');
const https = require('https');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 6767);
const INDEX_PATH = path.join(__dirname, 'index.html');
const INDEX_NO_INTRO_PATH = path.join(__dirname, 'index-no-intro.html');
const SOUNDS_DIR = path.join(__dirname, 'sounds');
const JUKEBOX_CACHE_DIR = path.join(__dirname, 'jukebox_cache');
if (!fs.existsSync(JUKEBOX_CACHE_DIR)) fs.mkdirSync(JUKEBOX_CACHE_DIR, { recursive: true });
const AUDIO_MIME = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.mp4': 'video/mp4'
};

// Single authoritative game state
const state = {
  worldSeed: Math.floor(Math.random() * 2147483647) + 1,
  players: new Map(),   // clientId -> player state
  entities: new Map(),  // netId -> entity state
  blocks: new Map(),    // "x,y,z" -> blockType | null (null = removed)
  blockMeta: new Map(), // "x,y,z" -> { channel, dir }
  jukeboxes: new Map(), // "x,y,z" -> url
  girlSkins: new Map(), // netId -> config
  chatHistory: [],      // last 50 chat messages
  settings: null,       // shared game settings
  boss: {
    state: 'roam', // 'roam' | 'cutscene' | 'fight' | 'dead'
    hp: 300,
    maxHp: 300,
    phase: 1,
    x: 24, y: 3.5, z: -22, yaw: 0, walkPhase: 0, isMoving: true, aiTimer: 1.5,
    bkSpawned: false, bkX: 24, bkY: 3.5, bkZ: -22,
    arenaCenterX: 6, arenaCenterZ: -6, arenaStartY: -10, arenaTargetY: 10, arenaY: -10,
    cutsceneTimer: 0,
    attackCd: 2.2,
    closeKnockCd: 0,
    jumping: false, jumpVelY: 0,
    laserCharge: 0, laserCd: 0, laserFireTimer: 0, laserAim: { x: 0, y: 0, z: 0 },
    deadPlayers: new Set(),
    respawnTimer: 0
  }
};

function resetBossIfNoParticipants() {
  const b = state.boss;
  if (b.state !== 'cutscene' && b.state !== 'fight') return false;
  for (const p of state.players.values()) {
    if (p && !b.deadPlayers.has(p.id)) return false;
  }
  b.state = 'roam';
  b.hp = 300;
  b.phase = 1;
  b.x = typeof b.bkX === 'number' ? b.bkX : 24;
  b.y = typeof b.bkY === 'number' ? b.bkY : 3.5;
  b.z = typeof b.bkZ === 'number' ? b.bkZ : -22;
  b.jumping = false;
  b.laserCharge = 0;
  b.laserCd = 0;
  b.laserFireTimer = 0;
  b.deadPlayers.clear();
  broadcast({ type: 'bossEvent', kind: 'reset' });
  broadcast({ type: 'bossSync', boss: serializeBoss() });
  return true;
}

function serializeBoss() {
  const b = state.boss;
  return {
    state: b.state, hp: b.hp, maxHp: b.maxHp, phase: b.phase,
    x: b.x, y: b.y, z: b.z, yaw: b.yaw, walkPhase: b.walkPhase, isMoving: b.isMoving,
    arenaCenterX: b.arenaCenterX, arenaCenterZ: b.arenaCenterZ,
    arenaStartY: b.arenaStartY, arenaTargetY: b.arenaTargetY, arenaY: b.arenaY,
    cutsceneTimer: b.cutsceneTimer,
    bkSpawned: !!b.bkSpawned, bkX: b.bkX, bkY: b.bkY, bkZ: b.bkZ,
    deadPlayers: Array.from(b.deadPlayers)
  };
}

let nextPlayerNum = 1;

const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith('/engine/')) {
    const rel = decodeURIComponent(req.url.slice('/engine/'.length).split('?')[0]).replace(/^\/+/, '');
    const engineDir = path.join(__dirname, 'engine');
    const filePath = path.resolve(engineDir, rel);
    if (!filePath.startsWith(engineDir + path.sep) || !filePath.endsWith('.js')) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Module not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store, must-revalidate' });
      res.end(data);
    });
    return;
  }
  if (req.url && req.url.startsWith('/models/')) {
    const rel = decodeURIComponent(req.url.slice('/models/'.length).split('?')[0]).replace(/^\/+/, '');
    const modelsDir = path.join(__dirname, 'models');
    const filePath = path.resolve(modelsDir, rel);
    if (!filePath.startsWith(modelsDir + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    fs.stat(filePath, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Model not found');
        return;
      }
      const ctype = filePath.endsWith('.png')
        ? 'image/png'
        : (filePath.endsWith('.jpg') ? 'image/jpeg' : (filePath.endsWith('.fbx') ? 'application/octet-stream' : 'model/gltf-binary'));
      res.writeHead(200, {
        'Content-Type': ctype,
        'Content-Length': stat.size,
        'Cache-Control': 'no-store'
      });
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => { if (!res.destroyed) res.destroy(); });
      stream.pipe(res);
    });
    return;
  }
  if (req.url === '/female_body.json') {
    fs.readFile(path.join(__dirname, 'female_body.json'), (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"parts":[]}');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(data);
    });
    return;
  }
  if (req.url === '/editor' || req.url === '/editor.html') {
    fs.readFile(path.join(__dirname, 'editor.html'), (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Error loading editor.html');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, must-revalidate' });
      res.end(data);
    });
    return;
  }
  if (req.url === '/bananateam.jpg') {
    fs.readFile(path.join(__dirname, 'bananateam.jpg'), (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Image not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400' });
      res.end(data);
    });
    return;
  }
  if (req.url === '/' || req.url === '/index.html') {
    fs.readFile(INDEX_PATH, (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Error loading index.html');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, must-revalidate' });
      res.end(data);
    });
    return;
  }
  if (req.url === '/no-intro' || req.url === '/index-no-intro.html') {
    fs.readFile(INDEX_NO_INTRO_PATH, (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Error loading index-no-intro.html');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, must-revalidate' });
      res.end(data);
    });
    return;
  }
  if (req.url && req.url.startsWith('/engine/')) {
    const rel = decodeURIComponent(req.url.slice('/engine/'.length)).replace(/^\/+/, '');
    const engDir = path.join(__dirname, 'engine');
    const filePath = path.resolve(engDir, rel);
    if (!filePath.startsWith(engDir + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Engine module not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store, must-revalidate' });
      res.end(data);
    });
    return;
  }
  if (req.url === '/api/check-pass' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      if (body.length < 1024) body += chunk;
    });
    req.on('end', () => {
      let ok = false;
      try {
        const parsed = JSON.parse(body || '{}');
        const hash = crypto.createHash('sha256').update(String(parsed.pass || '')).digest('hex');
        ok = hash === 'c7a67b14cba49c542e0c0d9a11556b092fe89c9ce656f52c023e620c09e47320';
      } catch {}
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok }));
    });
    return;
  }
  if (req.url && req.url.startsWith('/textures/')) {
    const rel = decodeURIComponent(req.url.slice('/textures/'.length)).replace(/^\/+/, '');
    const texDir = path.join(__dirname, 'textures');
    const filePath = path.resolve(texDir, rel);
    if (!filePath.startsWith(texDir + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Texture not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
      res.end(data);
    });
    return;
  }
  if (req.url && req.url.startsWith('/emotes/')) {
    const rel = decodeURIComponent(req.url.slice('/emotes/'.length).split('?')[0]).replace(/^\/+/, '');
    const emotesDir = path.join(__dirname, 'emotes');
    const filePath = path.resolve(emotesDir, rel);
    if (!filePath.startsWith(emotesDir + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Emote not found');
        return;
      }
      const ctype = filePath.endsWith('.fbx')
        ? 'application/octet-stream'
        : (filePath.endsWith('.js') ? 'application/javascript; charset=utf-8' : 'application/json; charset=utf-8');
      const cc = filePath.endsWith('.json') ? 'no-cache' : 'public, max-age=86400';
      res.writeHead(200, { 'Content-Type': ctype, 'Cache-Control': cc });
      res.end(data);
    });
    return;
  }
  if (req.url && req.url.startsWith('/sounds/')) {
    const rel = decodeURIComponent(req.url.slice('/sounds/'.length).split('?')[0]).replace(/^\/+/, '');
    const filePath = path.resolve(SOUNDS_DIR, rel);
    if (!filePath.startsWith(SOUNDS_DIR + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Sound not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': AUDIO_MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=86400'
      });
      res.end(data);
    });
    return;
  }
  if (req.url && req.url.startsWith('/jukebox-audio')) {
    const uObj = new URL(req.url, 'http://localhost');
    const targetUrl = uObj.searchParams.get('url') || '';
    if (!/^https?:\/\//i.test(targetUrl)) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('Invalid url');
      return;
    }
    const hash = crypto.createHash('sha256').update(targetUrl).digest('hex');
    const extMatch = targetUrl.split('?')[0].match(/\.(mp3|wav|ogg|m4a|aac)$/i);
    const ext = extMatch ? extMatch[0].toLowerCase() : '.mp3';
    const cacheFile = path.join(JUKEBOX_CACHE_DIR, hash + ext);

    const serveCachedFile = () => {
      fs.readFile(cacheFile, (err, data) => {
        if (err) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('Cache read error');
          return;
        }
        res.writeHead(200, {
          'Content-Type': AUDIO_MIME[ext] || 'audio/mpeg',
          'Content-Length': data.length,
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=86400'
        });
        res.end(data);
      });
    };

    if (fs.existsSync(cacheFile)) {
      serveCachedFile();
      return;
    }

    const downloadWithRedirects = (curUrl, redirectsLeft) => {
      const client = curUrl.startsWith('https:') ? https : http;
      const request = client.get(curUrl, { headers: { 'User-Agent': 'PilaksasaJukebox/1.0' } }, (upstream) => {
        if ([301, 302, 303, 307, 308].includes(upstream.statusCode) && upstream.headers.location && redirectsLeft > 0) {
          upstream.resume();
          const nextUrl = new URL(upstream.headers.location, curUrl).toString();
          downloadWithRedirects(nextUrl, redirectsLeft - 1);
          return;
        }
        if (upstream.statusCode !== 200) {
          upstream.resume();
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('Upstream error: ' + upstream.statusCode);
          return;
        }
        const chunks = [];
        let total = 0;
        const MAX_BYTES = 30 * 1024 * 1024;
        upstream.on('data', (chunk) => {
          total += chunk.length;
          if (total <= MAX_BYTES) chunks.push(chunk);
        });
        upstream.on('end', () => {
          if (total > MAX_BYTES) {
            res.writeHead(413, { 'Content-Type': 'text/plain' });
            res.end('Audio too large');
            return;
          }
          const buf = Buffer.concat(chunks);
          fs.writeFile(cacheFile, buf, () => {
            res.writeHead(200, {
              'Content-Type': AUDIO_MIME[ext] || 'audio/mpeg',
              'Content-Length': buf.length,
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'public, max-age=86400'
            });
            res.end(buf);
          });
        });
      });
      request.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'text/plain' });
          res.end('Fetch failed');
        }
      });
    };
    downloadWithRedirects(targetUrl, 5);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

const wss = new WebSocketServer({ server, perMessageDeflate: false });

function send(ws, msg) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcast(msg, excludeWs = null) {
  const raw = JSON.stringify(msg);
  for (const client of wss.clients) {
    if (client !== excludeWs && client.readyState === WebSocket.OPEN) {
      client.send(raw);
    }
  }
}

function broadcastPlayerCount() {
  broadcast({ type: 'count', count: state.players.size });
}

wss.on('connection', (ws) => {
  const clientId = 'p' + (nextPlayerNum++);
  ws.clientId = clientId;
  ws.isAlive = true;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  // Send welcome + full snapshot of the single world
  send(ws, {
    type: 'welcome',
    worldSeed: state.worldSeed,
    id: clientId,
    count: state.players.size + 1,
    players: Array.from(state.players.values()),
    entities: Array.from(state.entities.values()),
    blocks: Array.from(state.blocks.entries()),
    blockMeta: Array.from(state.blockMeta.entries()),
    jukeboxes: Array.from(state.jukeboxes.entries()).map(([k, v]) => [k, v.url, Math.max(0, (Date.now() - (v.startedAt || Date.now())) / 1000)]),
    girlSkins: Array.from(state.girlSkins.entries()),
    chatHistory: state.chatHistory,
    settings: state.settings,
    boneSettings: state.boneSettings || null,
    boss: serializeBoss()
  });

  if (state.boss.state === 'cutscene' || state.boss.state === 'fight') {
    state.boss.deadPlayers.add(clientId);
  }
  state.players.set(clientId, { id: clientId, x: 0, y: 2, z: 0, yaw: 0, step: 0, skin: null });
  broadcastPlayerCount();

  ws.on('message', (raw) => {
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return;
    }
    if (!m || typeof m !== 'object') return;
    m.from = clientId;

    switch (m.type) {
      case 'player': {
        if (m.player) {
          m.player.id = clientId;
          state.players.set(clientId, m.player);
          broadcast({ type: 'player', from: clientId, player: m.player }, ws);
        }
        break;
      }
      case 'skin': {
        if (m.netId && m.config) {
          state.girlSkins.set(m.netId, m.config);
          const ent = state.entities.get(m.netId);
          if (ent) ent.config = m.config;
          broadcast({ type: 'skin', from: clientId, netId: m.netId, config: m.config }, ws);
        }
        break;
      }
      case 'spawn': {
        if (m.entity && m.entity.netId) {
          state.entities.set(m.entity.netId, Object.assign({
            isMoving: false,
            aiTimer: 1.5,
            stepPhase: 0
          }, m.entity));
          broadcast({ type: 'spawn', from: clientId, entity: m.entity }, ws);
        }
        break;
      }
      case 'initEntities': {
        if (Array.isArray(m.entities) && state.entities.size === 0) {
          for (const ent of m.entities) {
            if (ent && ent.netId) {
              state.entities.set(ent.netId, Object.assign({
                isMoving: false,
                aiTimer: Math.random() * 2,
                stepPhase: 0
              }, ent));
            }
          }
          if (state.entities.size > 0) {
            broadcast({ type: 'entitiesSync', from: clientId, entities: Array.from(state.entities.values()) }, ws);
          }
        }
        break;
      }
      case 'grab': {
        const ent = state.entities.get(m.netId);
        if (ent && (!ent.carrier || ent.carrier === clientId)) {
          ent.carrier = clientId;
          ent.carried = true;
          broadcast({ type: 'lock', from: clientId, netId: m.netId, carrier: clientId });
        } else if (ent && ent.carrier && ent.carrier !== clientId) {
          send(ws, { type: 'lock-denied', netId: m.netId });
        } else {
          // Entity not yet tracked on server: allow grab and track lock
          state.entities.set(m.netId, { netId: m.netId, carrier: clientId, carried: true });
          broadcast({ type: 'lock', from: clientId, netId: m.netId, carrier: clientId });
        }
        break;
      }
      case 'drop': {
        const ent = state.entities.get(m.netId);
        if (ent && ent.carrier === clientId) {
          ent.carrier = null;
          ent.carried = false;
          broadcast({ type: 'lock', from: clientId, netId: m.netId, carrier: null });
        }
        break;
      }
      case 'entitypos': {
        const ent = state.entities.get(m.netId);
        if (ent) {
          ent.x = m.x;
          ent.y = m.y;
          ent.z = m.z;
          if (typeof m.yaw === 'number') ent.yaw = m.yaw;
        }
        broadcast({
          type: 'entitypos',
          from: clientId,
          netId: m.netId,
          x: m.x,
          y: m.y,
          z: m.z,
          yaw: m.yaw,
          rotX: m.rotX,
          rotY: m.rotY,
          rotZ: m.rotZ,
          jiggleWave: m.jiggleWave,
          waistWave: m.waistWave,
          bustScale: m.bustScale,
          waistScale: m.waistScale,
          rakActive: !!m.rakActive,
          rakTime: typeof m.rakTime === 'number' ? m.rakTime : 0,
          buttSpread: typeof m.buttSpread === 'number' ? m.buttSpread : 0
        }, ws);
        break;
      }
      case 'world': {
        const key = `${m.x},${m.y},${m.z}`;
        if (m.action === 'set') {
          state.blocks.set(key, m.block);
        } else if (m.action === 'remove') {
          state.blocks.set(key, null);
          state.blockMeta.delete(key);
        }
        broadcast({ type: 'world', from: clientId, action: m.action, x: m.x, y: m.y, z: m.z, block: m.block }, ws);
        break;
      }
      case 'blockMeta': {
        if (m.key) {
          const prev = state.blockMeta.get(m.key) || {};
          const next = Object.assign(
            {},
            prev,
            m.channel ? { channel: m.channel } : {},
            typeof m.dir === 'number' ? { dir: m.dir } : {},
            typeof m.rot === 'number' ? { rot: m.rot } : {}
          );
          state.blockMeta.set(m.key, next);
          broadcast({ type: 'blockMeta', from: clientId, key: m.key, channel: next.channel, dir: next.dir, rot: next.rot }, ws);
        }
        break;
      }
      case 'settings': {
        if (m.settings && typeof m.settings === 'object') {
          state.settings = Object.assign({}, state.settings || {}, m.settings);
          broadcast({ type: 'settings', from: clientId, settings: state.settings }, ws);
        }
        break;
      }
      case 'confetti': {
        broadcast({ type: 'confetti', from: clientId, x: m.x, y: m.y, z: m.z, count: m.count || 18 }, ws);
        break;
      }
      case 'tntIgnite': {
        broadcast({ type: 'tntIgnite', from: clientId, bx: m.bx, by: m.by, bz: m.bz, delay: m.delay, vx: m.vx, vy: m.vy, vz: m.vz }, ws);
        break;
      }
      case 'burgerRocket': {
        broadcast({ type: 'burgerRocket', from: clientId, x: m.x, y: m.y, z: m.z, vx: m.vx, vy: m.vy, vz: m.vz }, ws);
        break;
      }
      case 'burgerKill': {
        broadcast({ type: 'burgerKill', from: clientId, targetId: m.targetId }, ws);
        break;
      }
      case 'giveBurger': {
        broadcast({ type: 'giveBurger', from: clientId, targetId: m.targetId }, ws);
        break;
      }
      case 'bossSpawnBk': {
        const b = state.boss;
        if (b.state === 'roam' && !b.bkSpawned && typeof m.x === 'number' && typeof m.z === 'number') {
          b.bkSpawned = true;
          b.bkX = m.x;
          b.bkY = typeof m.y === 'number' ? m.y : 3.5;
          b.bkZ = m.z;
          b.x = m.x;
          b.y = b.bkY;
          b.z = m.z;
          b.isMoving = false;
          b.aiTimer = 2.5;
          broadcast({ type: 'bossSync', boss: serializeBoss() });
        }
        break;
      }
      case 'bossStart': {
        const b = state.boss;
        if (b.state === 'roam') {
          b.state = 'cutscene';
          b.hp = 300;
          b.phase = 1;
          b.cutsceneTimer = 0;
          b.arenaCenterX = typeof m.cx === 'number' ? m.cx : Math.round(b.x);
          b.arenaCenterZ = typeof m.cz === 'number' ? m.cz : Math.round(b.z);
          const baseY = typeof m.baseY === 'number' ? m.baseY : 4;
          b.arenaStartY = baseY - 12;
          b.arenaTargetY = baseY + 14;
          b.arenaY = b.arenaStartY;
          b.jumping = false;
          b.laserCharge = 0;
          b.attackCd = 2.0;
          b.closeKnockCd = 0;
          b.noHitTimer = 0;
          b.healRemaining = 0;
          b.healTickTimer = 0;
          b.deadPlayers.clear();
          broadcast({ type: 'bossStart', from: clientId, cx: b.arenaCenterX, cz: b.arenaCenterZ, baseY }, ws);
        }
        break;
      }
      case 'bossDmg': {
        const b = state.boss;
        if (b.state === 'fight') {
          const amt = Math.max(0, Number(m.amount) || 0);
          b.hp = Math.max(0, b.hp - amt);
          b.noHitTimer = 0;
          b.healRemaining = 0;
          b.healTickTimer = 0;
          if (b.hp <= 200 && b.phase < 2 && b.hp > 0) b.phase = 2;
          if (b.hp <= 100 && b.phase < 3 && b.hp > 0) b.phase = 3;
          broadcast({ type: 'bossDmg', from: clientId, amount: amt, hp: b.hp, phase: b.phase }, ws);
          if (b.hp <= 0) {
            b.state = 'dead';
            b.respawnTimer = 18;
          }
        }
        break;
      }
      case 'bossPlayerDied': {
        state.boss.deadPlayers.add(clientId);
        resetBossIfNoParticipants();
        break;
      }
      case 'co-shake': {
        broadcast({ type: 'co-shake', from: clientId, netId: m.netId, active: !!m.active, mode: m.mode || 'none' }, ws);
        break;
      }
      case 'shout': {
        broadcast({ type: 'shout', from: clientId, netId: m.netId, text: m.text }, ws);
        break;
      }
      case 'sound': {
        broadcast({ type: 'sound', from: clientId, url: m.url, x: m.x, y: m.y, z: m.z }, ws);
        break;
      }
      case 'chat': {
        if (m.text) {
          const txt = String(m.text).slice(0, 140);
          if (txt.trim() === '/restart') {
            state.blocks.clear();
            state.blockMeta.clear();
            state.entities.clear();
            state.settings = null;
            state.boneSettings = null;
            broadcast({ type: 'serverRestart', by: m.nick || clientId });
            setTimeout(() => process.exit(0), 300);
            break;
          }
          const entry = { type: 'chat', from: clientId, nick: m.nick || clientId, text: txt };
          state.chatHistory.push(entry);
          if (state.chatHistory.length > 50) state.chatHistory.shift();
          broadcast(entry);
          const normTxt = txt.toLowerCase().replace(/h/g, 'н').replace(/e/g, 'е').replace(/t/g, 'т').replace(/n/g, 'н').replace(/o/g, 'о');
          const wordRe = /(^|[\s.,!?;:()"'`-])(нет|no)($|[\s.,!?;:()"'`-])/i;
          if (wordRe.test(txt) || wordRe.test(normTxt)) {
            const egoEntry = { type: 'chat', from: 'egoism', nick: 'EGOISM', text: 'EGOISM' };
            state.chatHistory.push(egoEntry);
            if (state.chatHistory.length > 50) state.chatHistory.shift();
            broadcast(egoEntry);
          }
        }
        break;
      }
      case 'boneSettings': {
        if (m.data && typeof m.data === 'object') {
          state.boneSettings = m.data;
          broadcast({ type: 'boneSettings', from: clientId, data: state.boneSettings }, ws);
        }
        break;
      }
      case 'snowShot': {
        broadcast({ type: 'snowShot', from: clientId, origin: m.origin, dir: m.dir }, ws);
        break;
      }
      case 'snowPatch': {
        broadcast({ type: 'snowPatch', from: clientId, x: m.x, y: m.y, z: m.z }, ws);
        break;
      }
      case 'snowHit': {
        broadcast({ type: 'snowHit', from: clientId, targetId: m.targetId, sec: m.sec || 2.5 }, ws);
        break;
      }
      case 'clearSnow': {
        broadcast({ type: 'clearSnow', from: clientId });
        break;
      }
      case 'jukebox': {
        if (m.key) {
          const cleanUrl = String(m.url || '').trim().slice(0, 500);
          const startedAt = Date.now();
          if (cleanUrl) state.jukeboxes.set(m.key, { url: cleanUrl, startedAt });
          else state.jukeboxes.delete(m.key);
          broadcast({ type: 'jukebox', from: clientId, key: m.key, url: cleanUrl, startedAt }, ws);
        }
        break;
      }
      case 'clearEntities': {
        state.entities.clear();
        broadcast({ type: 'clearEntities', from: clientId });
        break;
      }
      case 'ping': {
        send(ws, { type: 'pong', t: m.t });
        break;
      }
      case 'sharedSettings': {
        if (m.settings && typeof m.settings === 'object') {
          state.sharedSettings = Object.assign({}, state.sharedSettings || {}, m.settings);
          broadcast({ type: 'sharedSettings', from: clientId, settings: state.sharedSettings }, ws);
        }
        break;
      }
      case 'requestSharedSettings': {
        if (state.sharedSettings) {
          send(ws, { type: 'sharedSettings', settings: state.sharedSettings });
        } else {
          broadcast({ type: 'requestSharedSettings', from: clientId }, ws);
        }
        break;
      }
      case 'restartServer': {
        state.blocks.clear();
        state.blockMeta.clear();
        state.entities.clear();
        state.settings = null;
        state.boneSettings = null;
        broadcast({ type: 'serverRestart', by: clientId });
        setTimeout(() => process.exit(0), 300);
        break;
      }
      case 'kickAll': {
        for (const client of wss.clients) {
          if (client !== ws) {
            try { client.close(1000, 'Kicked'); } catch {}
          }
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    state.players.delete(clientId);
    state.boss.deadPlayers.delete(clientId);
    resetBossIfNoParticipants();
    // Release any entities carried by disconnected player
    for (const [netId, ent] of state.entities.entries()) {
      if (ent.carrier === clientId) {
        ent.carrier = null;
        ent.carried = false;
        broadcast({ type: 'lock', from: clientId, netId, carrier: null });
      }
    }
    broadcast({ type: 'leave', id: clientId });
    broadcastPlayerCount();
  });
});

// Server-side entity AI tick (20 Hz)
const WORLD_LIMIT = 45;
function isPassableOnServer(b) {
  return !b || b === 'snow' || b === 'leaves' || b === 'sakura_leaves' || b === 'torch';
}
function isBlockedOnServer(x, y, z) {
  const bx = Math.floor(x + 0.5);
  const bz = Math.floor(z + 0.5);
  const baseY = Math.floor((y ?? 3.5) + 0.5);
  for (let dy = 0; dy <= 1; dy++) {
    const b = state.blocks.get(`${bx},${baseY + dy},${bz}`);
    if (!isPassableOnServer(b)) return true;
  }
  return false;
}
function getServerStepSurfaceY(x, z, currentY, maxStep = 1.0) {
  const bx = Math.round(x);
  const bz = Math.round(z);
  const curY = typeof currentY === 'number' ? currentY : 3.5;
  const maxBlockY = Math.min(24, Math.floor(curY + maxStep - 0.5 + 0.05));
  for (let y = maxBlockY; y >= 1; y--) {
    const b = state.blocks.get(`${bx},${y},${bz}`);
    if (isPassableOnServer(b)) continue;
    const above1 = state.blocks.get(`${bx},${y + 1},${bz}`);
    const above2 = state.blocks.get(`${bx},${y + 2},${bz}`);
    if (isPassableOnServer(above1) && isPassableOnServer(above2)) {
      return y + 0.5;
    }
  }
  return null;
}
const aiTick = setInterval(() => {
  if (wss.clients.size === 0) return;
  const dt = 0.05;

  // Server-authoritative single Хлэпэтэн boss AI
  const b = state.boss;
  if (b.state === 'dead') {
    b.respawnTimer -= dt;
    if (b.respawnTimer <= 0) {
      b.state = 'roam';
      b.hp = 300;
      b.phase = 1;
      b.x = 24; b.y = 3.5; b.z = -22;
  b.bkSpawned = false;
      b.deadPlayers.clear();
      broadcast({ type: 'bossSync', boss: serializeBoss() });
    }
  } else if (b.state === 'roam' && b.bkSpawned) {
    b.y = b.bkY || 3.5;
    b.aiTimer -= dt;
    if (b.aiTimer <= 0) {
      b.isMoving = Math.random() < 0.72;
      b.yaw += (Math.random() - 0.5) * 2.2;
      b.aiTimer = 1.4 + Math.random() * 2.2;
    }
    if (b.isMoving) {
      const spd = 1.6;
      const nx = b.x + Math.sin(b.yaw) * spd * dt;
      const nz = b.z + Math.cos(b.yaw) * spd * dt;
      if (!isBlockedOnServer(nx, b.y, nz) && Math.abs(nx - b.bkX) < 5.5 && Math.abs(nz - b.bkZ) < 5.5) {
        b.x = nx; b.z = nz;
        b.walkPhase += dt * 7;
      } else {
        b.yaw += Math.PI * 0.6;
      }
    }
    broadcast({ type: 'bossSync', boss: serializeBoss() });
  } else if (b.state === 'cutscene') {
    if (resetBossIfNoParticipants()) return;
    b.cutsceneTimer += dt;
    const t = Math.min(1, b.cutsceneTimer / 4.8);
    const ease = t * t * (3 - 2 * t);
    b.arenaY = b.arenaStartY + (b.arenaTargetY - b.arenaStartY) * ease;
    b.x = b.arenaCenterX;
    b.y = b.arenaY;
    b.z = b.arenaCenterZ - 9;
    b.yaw = 0;
    if (b.cutsceneTimer >= 4.8) {
      b.state = 'fight';
      b.y = b.arenaTargetY;
    }
    broadcast({ type: 'bossSync', boss: serializeBoss() });
  } else if (b.state === 'fight') {
    // Pick closest ALIVE player (ignoring anyone in b.deadPlayers)
    let targetP = null;
    let bestD = Infinity;
    for (const p of state.players.values()) {
      if (!p || b.deadPlayers.has(p.id)) continue;
      const d = Math.hypot((p.x || 0) - b.x, (p.z || 0) - b.z);
      if (d < bestD) { bestD = d; targetP = p; }
    }
    if (!targetP) {
      // All players dead or left -> reset boss to roam
      b.state = 'roam';
      b.hp = 300;
      b.phase = 1;
      b.x = 24; b.y = 3.5; b.z = -22;
  b.bkSpawned = false;
      b.jumping = false;
      b.laserCharge = 0;
      b.laserCd = 0;
      b.laserFireTimer = 0;
      b.deadPlayers.clear();
      broadcast({ type: 'bossEvent', kind: 'reset' });
    } else {
      if (b.hp > 0 && b.hp < b.maxHp) {
        if ((b.healRemaining || 0) <= 0) {
          b.noHitTimer = (b.noHitTimer || 0) + dt;
          if (b.noHitTimer >= 10) {
            b.healRemaining = 10;
            b.healTickTimer = 1.0;
          }
        } else {
          b.healRemaining -= dt;
          b.healTickTimer = (b.healTickTimer || 0) + dt;
          while (b.healTickTimer >= 1.0 && b.healRemaining >= -0.05) {
            b.healTickTimer -= 1.0;
            b.hp = Math.min(b.maxHp, b.hp + 5);
          }
          if (b.healRemaining <= 0) {
            b.healRemaining = 0;
            b.noHitTimer = 0;
          }
        }
      }
      const dx = (targetP.x || 0) - b.x;
      const dz = (targetP.z || 0) - b.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.1) b.yaw = Math.atan2(dx, dz);

      if (b.closeKnockCd > 0) b.closeKnockCd -= dt;
      if (dist < 3.1 && b.closeKnockCd <= 0 && !b.jumping) {
        b.closeKnockCd = 1.6;
        const nx = dist > 0.01 ? dx / dist : Math.sin(b.yaw);
        const nz = dist > 0.01 ? dz / dist : Math.cos(b.yaw);
        broadcast({ type: 'bossEvent', kind: 'knockback', targetId: targetP.id, nx, nz, dmg: b.phase === 3 ? 16 : 10 });
      }

      if (b.laserFireTimer > 0) b.laserFireTimer = Math.max(0, b.laserFireTimer - dt);
      const moveSpd = b.phase === 3 ? 4.6 : (b.phase === 2 ? 3.6 : 2.7);
      if (dist > 2.2 && !b.jumping && b.laserCharge <= 0 && b.laserFireTimer <= 0) {
        b.x += (dx / dist) * moveSpd * dt;
        b.z += (dz / dist) * moveSpd * dt;
        b.walkPhase += dt * moveSpd * 2.2;
      }

      if (b.jumping) {
        b.jumpVelY -= 24 * dt;
        b.y += b.jumpVelY * dt;
        if (b.y <= b.arenaTargetY) {
          b.y = b.arenaTargetY;
          b.jumping = false;
          b.jumpVelY = 0;
          broadcast({ type: 'bossEvent', kind: 'jumpLand', x: b.x, z: b.z });
        }
      } else {
        b.y = b.arenaTargetY;
      }

      if (b.laserCharge > 0) {
        b.laserCharge -= dt;
        if (b.laserCharge > 0.35) {
          const trackRate = Math.min(1, dt * (b.phase === 3 ? 5.5 : (b.phase === 2 ? 4.5 : 3.5)));
          b.laserAim.x += ((targetP.x || 0) - b.laserAim.x) * trackRate;
          b.laserAim.y += (((targetP.y || b.arenaTargetY) + 0.55) - b.laserAim.y) * trackRate;
          b.laserAim.z += ((targetP.z || 0) - b.laserAim.z) * trackRate;
        }
        if (b.laserCharge <= 0) {
          const sweepDir = Math.random() < 0.5 ? 1 : -1;
          const sweepSpeed = b.phase === 3 ? 1.60 : (b.phase === 2 ? 1.30 : 1.00);
          b.laserFireTimer = b.phase === 3 ? 1.35 : (b.phase === 2 ? 1.25 : 1.15);
          broadcast({ type: 'bossEvent', kind: 'laserFire', aim: b.laserAim, sweepDir, sweepSpeed });
        }
      }

      if (b.laserCd > 0) b.laserCd = Math.max(0, b.laserCd - dt);
      b.attackCd -= dt;
      if (b.attackCd <= 0 && !b.jumping && b.laserCharge <= 0 && b.laserFireTimer <= 0) {
        const roll = Math.random();
        if (roll < 0.35 && b.laserCd <= 0) {
          const aim = { x: targetP.x || 0, y: (targetP.y || b.arenaTargetY) + 0.55, z: targetP.z || 0 };
          b.laserAim = aim;
          b.laserCharge = b.phase === 3 ? 0.55 : (b.phase === 2 ? 0.80 : 1.05);
          b.laserCd = b.phase === 3 ? 4.5 : (b.phase === 2 ? 5.5 : 6.5);
          broadcast({ type: 'bossEvent', kind: 'laserTelegraph', aim, chargeDur: b.laserCharge });
          b.attackCd = b.phase === 3 ? 1.6 : (b.phase === 2 ? 2.1 : 2.6);
        } else if (roll < 0.65) {
          const count = b.phase === 3 ? 3 : (b.phase === 2 ? 2 : 1);
          const dur = b.phase === 3 ? 0.95 : (b.phase === 2 ? 1.15 : 1.35);
          const maxR = 14.8;
          const strikes = [];
          for (let s = 0; s < count; s++) {
            const ox = s === 0 ? 0 : (Math.random() - 0.5) * 9.0;
            const oz = s === 0 ? 0 : (Math.random() - 0.5) * 9.0;
            const sx = Math.max(b.arenaCenterX - maxR, Math.min(b.arenaCenterX + maxR, (targetP.x || 0) + ox));
            const sz = Math.max(b.arenaCenterZ - maxR, Math.min(b.arenaCenterZ + maxR, (targetP.z || 0) + oz));
            strikes.push({ x: sx, z: sz });
          }
          broadcast({ type: 'bossEvent', kind: 'lightningTelegraph', strikes, dur });
          b.attackCd = b.phase === 3 ? 1.7 : 2.4;
        } else if (roll < 0.85) {
          b.jumping = true;
          b.jumpVelY = 10.5;
          b.attackCd = b.phase === 3 ? 2.0 : 2.8;
        } else {
          broadcast({ type: 'bossEvent', kind: 'roar' });
          b.attackCd = b.phase === 3 ? 1.8 : 2.5;
        }
      }
      broadcast({ type: 'bossSync', boss: serializeBoss() });
    }
  }

  if (state.entities.size === 0) return;
  const updates = [];

  for (const ent of state.entities.values()) {
    if (ent.carrier) continue; // Carried by a player; player controls position/shake

    ent.aiTimer = (ent.aiTimer ?? 1.0) - dt;
    if (ent.aiTimer <= 0) {
      ent.isMoving = Math.random() < 0.65;
      if (ent.isMoving) {
        ent.yaw = (ent.yaw || 0) + (Math.random() - 0.5) * 2.4;
      }
      ent.aiTimer = 1.2 + Math.random() * 2.5;
    }

    if (ent.isMoving) {
      const spd = ent.kind === 'sheep' ? 1.25 : 1.55;
      const nx = (ent.x || 0) + Math.sin(ent.yaw || 0) * spd * dt;
      const nz = (ent.z || 0) + Math.cos(ent.yaw || 0) * spd * dt;
      const curY = ent.y ?? 3.5;
      let nextY = getServerStepSurfaceY(nx, nz, curY, 1.0);
      if (nextY === null && !isBlockedOnServer(nx, curY, nz)) {
        nextY = curY;
      }
      const canStep = nextY !== null && nextY - curY <= 1.05 && curY - nextY <= 3.0;
      const blocked = !canStep || isBlockedOnServer(nx, nextY, nz);
      if (!blocked && Math.abs(nx) < WORLD_LIMIT && Math.abs(nz) < WORLD_LIMIT) {
        ent.x = nx;
        ent.z = nz;
        ent.y = nextY;
        ent.stepPhase = (ent.stepPhase || 0) + dt * 7;
      } else {
        ent.yaw = (ent.yaw || 0) + Math.PI * 0.65;
      }
    }

    updates.push({
      netId: ent.netId,
      kind: ent.kind,
      presetKey: ent.presetKey,
      x: ent.x,
      y: ent.y,
      z: ent.z,
      yaw: ent.yaw || 0,
      isMoving: !!ent.isMoving,
      stepPhase: ent.stepPhase || 0
    });
  }

  if (updates.length > 0) {
    broadcast({ type: 'entities', list: updates });
  }
}, 50);

// Fast heartbeat to clean up dead sockets
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);

wss.on('close', () => {
  clearInterval(heartbeat);
  clearInterval(aiTick);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Pilaksasa server running at http://localhost:${PORT}`);
});
