const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer, WebSocket } = require('ws');

const PORT = Number(process.env.PORT || 6767);
const INDEX_PATH = path.join(__dirname, 'index.html');
const INDEX_NO_INTRO_PATH = path.join(__dirname, 'index-no-intro.html');
const SOUNDS_DIR = path.join(__dirname, 'sounds');
const AUDIO_MIME = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac'
};

// Single authoritative game state
const state = {
  players: new Map(),   // clientId -> player state
  entities: new Map(),  // netId -> entity state
  blocks: new Map(),    // "x,y,z" -> blockType | null (null = removed)
  blockMeta: new Map(), // "x,y,z" -> { channel, dir }
  girlSkins: new Map(), // netId -> config
  chatHistory: [],      // last 50 chat messages
  settings: null        // shared game settings
};

let nextPlayerNum = 1;

const server = http.createServer((req, res) => {
  if (req.url && req.url.startsWith('/vendor/')) {
    const rel = decodeURIComponent(req.url.slice('/vendor/'.length).split('?')[0]).replace(/^\/+/, '');
    const vendorDir = path.join(__dirname, 'vendor');
    const filePath = path.resolve(vendorDir, rel);
    if (!filePath.startsWith(vendorDir + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Vendor file not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const mime = ext === '.js' ? 'application/javascript; charset=utf-8' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=86400' });
      res.end(data);
    });
    return;
  }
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
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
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
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Model not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': data.length, 'Cache-Control': 'public, max-age=31536000, immutable' });
      res.end(data);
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
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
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
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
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
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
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
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(data);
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
  if (req.url && req.url.startsWith('/sounds/')) {
    const rel = decodeURIComponent(req.url.slice('/sounds/'.length)).replace(/^\/+/, '');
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
    id: clientId,
    count: state.players.size + 1,
    players: Array.from(state.players.values()),
    entities: Array.from(state.entities.values()),
    blocks: Array.from(state.blocks.entries()),
    blockMeta: Array.from(state.blockMeta.entries()),
    girlSkins: Array.from(state.girlSkins.entries()),
    chatHistory: state.chatHistory,
    settings: state.settings,
    boneSettings: state.boneSettings || null
  });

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
          waistScale: m.waistScale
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
          const next = Object.assign({}, prev, m.channel ? { channel: m.channel } : {}, typeof m.dir === 'number' ? { dir: m.dir } : {});
          state.blockMeta.set(m.key, next);
          broadcast({ type: 'blockMeta', from: clientId, key: m.key, channel: next.channel, dir: next.dir }, ws);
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
      case 'clearEntities': {
        state.entities.clear();
        broadcast({ type: 'clearEntities', from: clientId });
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
function isBlockedOnServer(x, y, z) {
  const bx = Math.floor(x + 0.5);
  const bz = Math.floor(z + 0.5);
  const baseY = Math.floor((y ?? 3.5) + 0.5);
  for (let dy = 0; dy <= 1; dy++) {
    const b = state.blocks.get(`${bx},${baseY + dy},${bz}`);
    if (b && b !== 'snow' && b !== 'torch') return true;
  }
  return false;
}
const aiTick = setInterval(() => {
  if (wss.clients.size === 0 || state.entities.size === 0) return;
  const dt = 0.05;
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
      const blocked = isBlockedOnServer(nx + Math.sin(ent.yaw || 0) * 0.35, ent.y, nz + Math.cos(ent.yaw || 0) * 0.35);
      if (!blocked && Math.abs(nx) < WORLD_LIMIT && Math.abs(nz) < WORLD_LIMIT) {
        ent.x = nx;
        ent.z = nz;
        ent.stepPhase = (ent.stepPhase || 0) + dt * 7;
      } else {
        ent.yaw = (ent.yaw || 0) + Math.PI * 0.65;
      }
    }

    updates.push({
      netId: ent.netId,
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
