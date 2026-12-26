/**
 * Emulates a second multiplayer WebSocket player + HTTP asset health checker
 * for playcanvas-port/server.js.
 *
 * Usage:
 *   node tests/mp-bot-emulator.js [port]
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('../node_modules/ws');

const PORT = Number(process.argv[2] || process.env.PORT || 6789);
const HOST = '127.0.0.1';
const ROOT = path.resolve(__dirname, '..');

function httpGetStatus(urlPath) {
    return new Promise((resolve) => {
        const req = http.get({ host: HOST, port: PORT, path: encodeURI(urlPath) }, (res) => {
            res.resume();
            res.on('end', () => resolve({ path: urlPath, status: res.statusCode, type: res.headers['content-type'] || '' }));
        });
        req.on('error', (err) => resolve({ path: urlPath, status: 'ERR', err: err.message }));
    });
}

async function checkAssets() {
    const routes = ['/', '/no-intro', '/editor', '/vendor/playcanvas.min.js', '/female_body.json', '/bananateam.jpg'];
    const addDir = (dir, prefix) => {
        const full = path.join(ROOT, dir);
        if (!fs.existsSync(full)) return;
        for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
            if (entry.isDirectory()) addDir(path.join(dir, entry.name), `${prefix}/${entry.name}`);
            else if (/\.(js|png|jpg|mp3|glb)$/i.test(entry.name)) routes.push(`${prefix}/${entry.name}`);
        }
    };
    addDir('engine', '/engine');
    addDir('textures', '/textures');
    addDir('sounds', '/sounds');
    addDir('models', '/models');

    let failures = 0;
    const batchSize = 8;
    for (let i = 0; i < routes.length; i += batchSize) {
        const results = await Promise.all(routes.slice(i, i + batchSize).map(httpGetStatus));
        for (const r of results) {
            if (r.status !== 200) {
                console.error(`[ASSET FAIL] ${r.status} ${r.path} ${r.err || ''}`);
                failures++;
            }
        }
    }
    console.log(`[ASSETS] Checked ${routes.length} routes/assets -> ${failures} failures`);
    return failures;
}

function connectBot(name) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://${HOST}:${PORT}`);
        const inbox = [];
        ws.on('message', (raw) => {
            try {
                const msg = JSON.parse(raw.toString());
                inbox.push(msg);
            } catch (err) {
                inbox.push({ type: '__parse_error__', raw: raw.toString(), err: err.message });
            }
        });
        ws.on('open', () => resolve({ ws, inbox, name }));
        ws.on('error', reject);
    });
}

function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

async function runMultiplayerTest() {
    const botA = await connectBot('BotA');
    const botB = await connectBot('BotB');
    await sleep(300);

    // Send messages matching server.js protocol
    botA.ws.send(JSON.stringify({ type: 'player', player: { x: 2.5, y: 4.0, z: -1.5, yaw: 0.5, step: 1.0, skin: null } }));
    await sleep(180);

    botA.ws.send(JSON.stringify({ type: 'world', action: 'set', x: 3, y: 4, z: 3, block: 'diamond_block' }));
    await sleep(180);

    botA.ws.send(JSON.stringify({ type: 'chat', text: 'Hello from EmuBotA' }));
    await sleep(180);

    botA.ws.send(JSON.stringify({ type: 'settings', settings: { bust: 0.95 } }));
    await sleep(180);

    const parseErrorsA = botA.inbox.filter((m) => m.type === '__parse_error__').length;
    const parseErrorsB = botB.inbox.filter((m) => m.type === '__parse_error__').length;
    const receivedTypesB = Array.from(new Set(botB.inbox.map((m) => m.type)));

    const sawWelcome = botA.inbox.some((m) => m.type === 'welcome');
    const sawPlayer = botB.inbox.some((m) => m.type === 'player' && m.player && m.player.x === 2.5);
    const sawWorld = botB.inbox.some((m) => m.type === 'world' && m.action === 'set' && m.block === 'diamond_block');
    const sawChat = botB.inbox.some((m) => m.type === 'chat' && m.text === 'Hello from EmuBotA');
    const sawSettings = botB.inbox.some((m) => m.type === 'settings' && m.settings && m.settings.bust === 0.95);

    console.log(`[MP] BotA inbox: ${botA.inbox.length} msgs, parseErrors: ${parseErrorsA}, sawWelcome: ${sawWelcome}`);
    console.log(`[MP] BotB inbox: ${botB.inbox.length} msgs, parseErrors: ${parseErrorsB}, types: ${receivedTypesB.join(', ')}`);
    console.log(`[MP] Checks -> sawPlayer: ${sawPlayer}, sawWorld: ${sawWorld}, sawChat: ${sawChat}, sawSettings: ${sawSettings}`);

    // Clean up test block
    botA.ws.send(JSON.stringify({ type: 'world', action: 'remove', x: 3, y: 4, z: 3 }));
    await sleep(100);

    botA.ws.close();
    botB.ws.close();
    await sleep(150);

    const mpOk = parseErrorsA === 0 && parseErrorsB === 0 && sawWelcome && sawPlayer && sawWorld && sawChat && sawSettings;
    return mpOk ? 0 : 1;
}

(async () => {
    try {
        const assetFailures = await checkAssets();
        const mpFailures = await runMultiplayerTest();
        if (assetFailures > 0 || mpFailures > 0) {
            console.error(`[RESULT] FAIL (assetFailures=${assetFailures}, mpFailures=${mpFailures})`);
            process.exit(1);
        }
        console.log('[RESULT] PASS (all assets 200 OK, WebSocket multiplayer synced cleanly)');
        process.exit(0);
    } catch (err) {
        console.error('[FATAL]', err);
        process.exit(1);
    }
})();
