/**
 * =============================================================================
 * МЕНЕДЖЕР МИРА, ЧАНКОВ И КОЛЛИЗИЙ (WorldManager)
 * =============================================================================
 * Отвечает за генерацию открытого мира, динамические чанки, instanced-рендер, двери, TNT, камеры и коллизии блоков.
 * =============================================================================
 */

import { buildMergedChunkMeshes } from './chunk-mesher.js';

export class WorldManager {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.WORLD_HALF = 2000;
                ctx.CHUNK_SIZE = 16;
                ctx.MESH_EXCLUDE_RADIUS = 0;
                ctx.RENDER_CHUNKS_RADIUS = (('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.innerWidth < 768) ? 2 : 3;
                ctx.worldMap = new Map();
                ctx.blockChannels = new Map();
                ctx.cameraDirs = new Map();
                ctx.blockRotations = new Map();
                ctx.protectedStructureCols = new Set();
                ctx.jukeboxes = new Map();
                ctx.setJukeboxTrack = function setJukeboxTrack(key, url, broadcastNet = true, seekSec = 0) {
                    const prev = ctx.jukeboxes.get(key);
                    if (prev && prev.audio) {
                        try { prev.audio.pause(); prev.audio.src = ''; } catch (e) {}
                        const prevMesh = ctx.dynamicBlockMeshes.get(key);
                        if (prevMesh) {
                            prevMesh.scale.set(1, 1, 1);
                            prevMesh.position.y = prev.y;
                            prevMesh.rotation.z = 0;
                        }
                    }
                    const cleanUrl = (url || '').trim();
                    if (!cleanUrl) {
                        ctx.jukeboxes.delete(key);
                    } else {
                        const [jx, jy, jz] = key.split(',').map(Number);
                        if (!ctx.dynamicBlockMeshes.has(key) && ctx.worldMap.get(key) === 'jukebox') {
                            ctx.removeBlockVisualOnly(jx, jy, jz);
                            ctx.addBlockVisual(jx, jy, jz, 'jukebox');
                        }
                        const isExternal = /^https?:\/\//i.test(cleanUrl) && !cleanUrl.startsWith(location.origin);
                        const playUrl = isExternal ? ('/jukebox-audio?url=' + encodeURIComponent(cleanUrl)) : cleanUrl;
                        const audio = new Audio();
                        audio.loop = true;
                        audio.crossOrigin = 'anonymous';
                        const reqStartAt = Date.now();
                        let seekApplied = false;
                        const applySeek = () => {
                            if (seekApplied || !(seekSec > 0)) return;
                            if (isFinite(audio.duration) && audio.duration > 0) {
                                seekApplied = true;
                                const totalElapsed = seekSec + (Date.now() - reqStartAt) / 1000;
                                try { audio.currentTime = totalElapsed % audio.duration; } catch (e) {}
                            }
                        };
                        audio.addEventListener('loadedmetadata', applySeek);
                        audio.addEventListener('canplay', applySeek);
                        audio.src = playUrl;
                        let panner = null;
                        let gainNode = null;
                        let analyser = null;
                        let freqData = null;
                        try {
                            const AudioCtx = window.AudioContext || window.webkitAudioContext;
                            if (AudioCtx) {
                                if (!window._jukeboxAudioCtx) window._jukeboxAudioCtx = new AudioCtx();
                                const actx = window._jukeboxAudioCtx;
                                if (actx.state === 'suspended') actx.resume().catch(() => {});
                                const srcNode = actx.createMediaElementSource(audio);
                                analyser = actx.createAnalyser();
                                analyser.fftSize = 128;
                                analyser.smoothingTimeConstant = 0.8;
                                freqData = new Uint8Array(analyser.frequencyBinCount);
                                panner = typeof actx.createStereoPanner === 'function' ? actx.createStereoPanner() : null;
                                gainNode = actx.createGain();
                                srcNode.connect(analyser);
                                if (panner) {
                                    analyser.connect(panner);
                                    panner.connect(gainNode);
                                } else {
                                    analyser.connect(gainNode);
                                }
                                gainNode.connect(actx.destination);
                            }
                        } catch (e) { console.warn('[JUKEBOX] WebAudio err:', e); }
                        const masterVol = typeof window._jukeboxVolume === 'number' ? window._jukeboxVolume : 0.75;
                        const dist = ctx.player ? Math.hypot(ctx.player.pos.x - jx, ctx.player.pos.y - jy, ctx.player.pos.z - jz) : 0;
                        const vol = dist >= 30 ? 0 : Math.max(0, Math.min(1, masterVol * (1 - dist / 30)));
                        if (gainNode) { gainNode.gain.value = vol; audio.volume = 1; }
                        else audio.volume = vol;
                        audio.play().catch((err) => { console.warn('[JUKEBOX] play err:', err); });
                        ctx.jukeboxes.set(key, { x: jx, y: jy, z: jz, key, url: cleanUrl, audio, panner, gainNode, analyser, freqData, _y: 0, _vel: 0, _squash: 0, _prevBass: 0 });
                    }
                    if (broadcastNet && ctx.mp && ctx.mp.connected) {
                        ctx.mpBroadcast({ type: 'jukebox', key, url: cleanUrl });
                    }
                };
                (() => {
                    const modal = document.getElementById('jukebox-modal');
                    const input = document.getElementById('jukebox-url-input');
                    const btnPlay = document.getElementById('btn-jukebox-play');
                    const btnStop = document.getElementById('btn-jukebox-stop');
                    const btnClose = document.getElementById('btn-jukebox-close');
                    const closeModal = () => { if (modal) modal.classList.add('hidden'); };
                    if (btnClose) btnClose.onclick = closeModal;
                    if (btnPlay) btnPlay.onclick = () => {
                        if (!ctx._activeJukeboxKey) return;
                        const u = input ? input.value.trim() : '';
                        if (!u) { ctx.showToast('Вставьте ссылку на аудио!'); return; }
                        ctx.setJukeboxTrack(ctx._activeJukeboxKey, u, true);
                        ctx.showToast('🎵 Музыка включена для всех в радиусе 30 блоков!');
                        closeModal();
                    };
                    if (btnStop) btnStop.onclick = () => {
                        if (!ctx._activeJukeboxKey) return;
                        ctx.setJukeboxTrack(ctx._activeJukeboxKey, '', true);
                        ctx.showToast('⏹ Проигрыватель остановлен');
                        closeModal();
                    };
                })();
                ctx.getDoorTransform = function getDoorTransform(x, y, z) {
                    const k = ctx.keyOf(x, y, z);
                    const baseSteps = ctx.blockRotations ? (ctx.blockRotations.get(k) || 0) : 0;
                    const baseRot = baseSteps * (Math.PI * 0.5);
                    const isOpen = ctx.openDoors && ctx.openDoors.has(k);
                    if (!isOpen) {
                        return { xPos: x, yPos: y + 0.5, zPos: z, rotY: baseRot };
                    }
                    const c = Math.cos(baseRot), s = Math.sin(baseRot);
                    const lx = -0.41, lz = 0.41;
                    return {
                        xPos: x + lx * c + lz * s,
                        yPos: y + 0.5,
                        zPos: z - lx * s + lz * c,
                        rotY: baseRot + Math.PI * 0.5
                    };
                };
                ctx.openDoors = new Set();
                ctx.doorAngles = new Map();
                ctx.doorIndexMap = new Map();
                ctx.isOnBed = false;
                if (typeof ctx.THREE.Vector2 !== 'function') ctx.THREE.Vector2 = class { constructor(x = 0, y = 0) { this.x = x; this.y = y; } };
                if (typeof ctx.THREE.LatheGeometry !== 'function') ctx.THREE.LatheGeometry = class extends ctx.THREE.CylinderGeometry { constructor() { super(0.18, 0.22, 0.26, 20); } };
                if (typeof ctx.THREE.CatmullRomCurve3 !== 'function') ctx.THREE.CatmullRomCurve3 = class { constructor(pts) { this.points = pts || []; } };
                if (typeof ctx.THREE.TubeGeometry !== 'function') ctx.THREE.TubeGeometry = class extends ctx.THREE.BoxGeometry { constructor() { super(0.01, 0.01, 0.01); } };
                ctx.camRenderTarget = (typeof ctx.THREE.WebGLRenderTarget === 'function') ? new ctx.THREE.WebGLRenderTarget(256, 256) : null;
                ctx.monCanvas = document.createElement('canvas');
                ctx.monCanvas.width = 128; ctx.monCanvas.height = 128;
                ctx.monCtx = ctx.monCanvas.getContext('2d');
                ctx.monFallbackTex = new ctx.THREE.CanvasTexture(ctx.monCanvas);
                if (ctx.THREE.NearestFilter) { ctx.monFallbackTex.magFilter = ctx.THREE.NearestFilter; ctx.monFallbackTex.minFilter = ctx.THREE.NearestFilter; }
                if (ctx.BLOCK_TYPES.monitor && ctx.BLOCK_TYPES.monitor.materials) {
                    ctx.BLOCK_TYPES.monitor.materials.forEach((m) => { m.map = ctx.monFallbackTex; m.needsUpdate = true; });
                }
                ctx.securityCam = new ctx.THREE.PerspectiveCamera(75, 1, 0.2, 80);
                ctx.camRenderFrame = 0;

                ctx.activeMonitorChannel = 1;
                ctx.playTntSound = function playTntSound(type) {
                    try {
                        const ctx = new (window.AudioContext || window.webkitAudioContext)();
                        const osc = ctx.createOscillator();
                        const gain = ctx.createGain();
                        if (type === 'fuse') {
                            osc.type = 'sawtooth';
                            osc.frequency.setValueAtTime(420, ctx.currentTime);
                            osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.25);
                            gain.gain.setValueAtTime(0.18, ctx.currentTime);
                            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
                            osc.connect(gain); gain.connect(ctx.destination);
                            osc.start(); osc.stop(ctx.currentTime + 0.25);
                        } else {
                            osc.type = 'triangle';
                            osc.frequency.setValueAtTime(120, ctx.currentTime);
                            osc.frequency.exponentialRampToValueAtTime(28, ctx.currentTime + 0.45);
                            gain.gain.setValueAtTime(0.55, ctx.currentTime);
                            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);
                            osc.connect(gain); gain.connect(ctx.destination);
                            osc.start(); osc.stop(ctx.currentTime + 0.45);
                        }
                    } catch (e) {}
                }
                ctx.igniteTnt = function igniteTnt(bx, by, bz, delay = 2000, vx = 0, vy = 0, vz = 0, visualOnly = false) {
                    const k = ctx.keyOf(bx, by, bz);
                    if (!visualOnly) {
                        if (ctx.worldMap.get(k) === 'tnt') ctx.removeBlockData(bx, by, bz);
                        if (ctx.mp && ctx.mp.connected && typeof ctx.mpBroadcast === 'function') {
                            ctx.mpBroadcast({ type: 'tntIgnite', bx, by, bz, delay, vx, vy, vz });
                        }
                    }
                    ctx.playTntSound('fuse');
                    const flashMat = new ctx.THREE.MeshBasicMaterial({ color: 0xffffff });
                    const tntMesh = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(1.02, 1.02, 1.02), ctx.BLOCK_TYPES.tnt.materials);
                    tntMesh.position.set(bx, by, bz);
                    ctx.scene.add(tntMesh);
                    let elapsed = 0;
                    const stepMs = 50;
                    const timer = setInterval(() => {
                        elapsed += stepMs;
                        tntMesh.position.x += vx * 0.05;
                        tntMesh.position.z += vz * 0.05;
                        vy -= 18 * 0.05;
                        const nextY = tntMesh.position.y + vy * 0.05;
                        if (vy <= 0 && (nextY <= -26.5 || ctx.isSolidBlockAt(tntMesh.position.x, nextY - 0.52, tntMesh.position.z))) {
                            vy = 0; vx *= 0.6; vz *= 0.6;
                            if (nextY <= -26.5) tntMesh.position.y = -26.5;
                        } else {
                            tntMesh.position.y = nextY;
                        }
                        const flashOn = Math.floor(elapsed / 140) % 2 === 0;
                        tntMesh.material = flashOn ? flashMat : ctx.BLOCK_TYPES.tnt.materials;
                        const s = flashOn ? 1.06 : 1.0;
                        tntMesh.scale.set(s, s, s);
                        if (elapsed >= delay) {
                            clearInterval(timer);
                            const ex = Math.round(tntMesh.position.x);
                            const ey = Math.max(-26, Math.round(tntMesh.position.y));
                            const ez = Math.round(tntMesh.position.z);
                            ctx.scene.remove(tntMesh);
                            if (visualOnly) {
                                ctx.playTntSound('boom');
                                if (typeof ctx.spawnConfettiBurst === 'function') ctx.spawnConfettiBurst(24, new ctx.THREE.Vector3(ex, ey + 0.5, ez), false);
                            } else {
                                ctx.explodeTnt(ex, ey, ez);
                            }
                        }
                    }, stepMs);
                }
                ctx.explodeTnt = function explodeTnt(ex, ey, ez) {
                    ctx.playTntSound('boom');
                    if (typeof ctx.spawnConfettiBurst === 'function') ctx.spawnConfettiBurst(24, new ctx.THREE.Vector3(ex, ey + 0.5, ez), false);
                    let goldOreMined = 0;
                    for (let dx = -2; dx <= 2; dx++) {
                        for (let dy = -2; dy <= 2; dy++) {
                            for (let dz = -2; dz <= 2; dz++) {
                                if (dx * dx + dy * dy + dz * dz <= 6 && ey + dy > -27) {
                                    const nk = ctx.keyOf(ex + dx, ey + dy, ez + dz);
                                    const bt = ctx.worldMap.get(nk);
                                    if (bt === 'bedrock') continue;
                                    if (bt === 'tnt') {
                                        if (Math.random() < 0.45) {
                                            ctx.igniteTnt(ex + dx, ey + dy, ez + dz, 950, dx * 2.6, 5.5, dz * 2.6);
                                        } else {
                                            setTimeout(() => ctx.igniteTnt(ex + dx, ey + dy, ez + dz, 80), 40);
                                        }
                                    } else if (bt) {
                                        if (bt === 'gold_ore') goldOreMined++;
                                        ctx.removeBlockData(ex + dx, ey + dy, ez + dz);
                                    }
                                }
                            }
                        }
                    }
                    if (goldOreMined > 0 && typeof ctx.addItemToInventory === 'function') {
                        ctx.addItemToInventory('gold_ore', goldOreMined);
                        ctx.showToast?.(`🪙 Добыто взрывом: ${goldOreMined}× Золотая руда!`);
                    }
                }
                ctx.interactTargetBlock = function interactTargetBlock() {
                    if (typeof ctx.player === 'undefined' || !ctx.worldReady) return;
                    const hit = ctx.raycastVoxel(6.0);
                    if (!hit) return;
                    let k = ctx.keyOf(hit.bx, hit.by, hit.bz);
                    let t = ctx.worldMap.get(k);
                    if (!t && ctx.worldMap.get(ctx.keyOf(hit.bx, hit.by - 1, hit.bz)) === 'door') {
                        hit.by -= 1;
                        k = ctx.keyOf(hit.bx, hit.by, hit.bz);
                        t = 'door';
                    }
                    if (t === 'brewing_stand') {
                        ctx.openBrewingStand(hit.bx, hit.by, hit.bz);
                    } else if (t === 'grinder') {
                        ctx.openGrinderModal?.(hit.bx, hit.by, hit.bz);
                    } else if (t === 'camera_block' || t === 'monitor') {
                        const nextCh = ((ctx.blockChannels.get(k) || 1) % 4) + 1;
                        ctx.blockChannels.set(k, nextCh);
                        if (t === 'monitor') {
                            ctx.activeMonitorChannel = nextCh;
                            // Flood-fill all connected monitors in multi-block structure
                            const queue = [[hit.bx, hit.by, hit.bz]];
                            const visited = new Set([k]);
                            const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
                            while (queue.length > 0) {
                                const [cx, cy, cz] = queue.shift();
                                dirs.forEach(([dx, dy, dz]) => {
                                    const nk = ctx.keyOf(cx + dx, cy + dy, cz + dz);
                                    if (!visited.has(nk) && ctx.worldMap.get(nk) === 'monitor') {
                                        visited.add(nk);
                                        ctx.blockChannels.set(nk, nextCh);
                                        if (ctx.mp && ctx.mp.connected) ctx.mpBroadcast({ type: 'blockMeta', key: nk, channel: nextCh });
                                        queue.push([cx + dx, cy + dy, cz + dz]);
                                    }
                                });
                            }
                            if (ctx.mp && ctx.mp.connected) ctx.mpBroadcast({ type: 'blockMeta', key: k, channel: nextCh });
                            ctx.showToast(`🖥️ Монитор (${visited.size} бл.): Канал ${nextCh}`);
                        } else {
                            if (ctx.mp && ctx.mp.connected) ctx.mpBroadcast({ type: 'blockMeta', key: k, channel: nextCh });
                            ctx.showToast(`📹 Камера: Канал ${nextCh}`);
                        }
                    } else if (t === 'door') {
                        const opening = !ctx.openDoors.has(k);
                        if (opening) {
                            ctx.openDoors.add(k);
                            ctx.showToast('🚪 Дверь открыта');
                        } else {
                            ctx.openDoors.delete(k);
                            ctx.showToast('🚪 Дверь закрыта');
                        }
                        try {
                            const ctx = new (window.AudioContext || window.webkitAudioContext)();
                            const osc = ctx.createOscillator();
                            const gain = ctx.createGain();
                            osc.type = 'square';
                            osc.frequency.setValueAtTime(opening ? 190 : 240, ctx.currentTime);
                            osc.frequency.exponentialRampToValueAtTime(opening ? 260 : 140, ctx.currentTime + 0.08);
                            gain.gain.setValueAtTime(0.18, ctx.currentTime);
                            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.09);
                            osc.connect(gain); gain.connect(ctx.destination);
                            osc.start(); osc.stop(ctx.currentTime + 0.09);
                        } catch (e) {}
                        const doorRec = ctx.blockInstanceMap.get(k);
                        const dt = ctx.getDoorTransform(hit.bx, hit.by, hit.bz);
                        const dynDoor = ctx.dynamicBlockMeshes.get(k);
                        if (dynDoor) {
                            dynDoor.position.set(dt.xPos, dt.yPos, dt.zPos);
                            dynDoor.rotation.y = dt.rotY;
                        } else if (doorRec && doorRec.mesh) {
                            const dQuat = new ctx.THREE.Quaternion().setFromAxisAngle(new ctx.THREE.Vector3(0, 1, 0), dt.rotY);
                            const dMat = new ctx.THREE.Matrix4().compose(new ctx.THREE.Vector3(dt.xPos, dt.yPos, dt.zPos), dQuat, new ctx.THREE.Vector3(1, 1, 1));
                            doorRec.mesh.setMatrixAt(doorRec.idx, dMat);
                            doorRec.mesh.instanceMatrix.needsUpdate = true;
                        } else if (doorRec && doorRec.type === 'door' && ctx.instancedGroups.door) {
                            const dQuat = new ctx.THREE.Quaternion().setFromAxisAngle(new ctx.THREE.Vector3(0, 1, 0), dt.rotY);
                            const dMat = new ctx.THREE.Matrix4().compose(new ctx.THREE.Vector3(dt.xPos, dt.yPos, dt.zPos), dQuat, new ctx.THREE.Vector3(1, 1, 1));
                            ctx.instancedGroups.door.setMatrixAt(doorRec.idx, dMat);
                            ctx.instancedGroups.door.instanceMatrix.needsUpdate = true;
                        } else {
                            ctx.worldDirty = true;
                        }
                    } else if (t === 'jukebox') {
                        ctx._activeJukeboxKey = k;
                        const modal = document.getElementById('jukebox-modal');
                        const input = document.getElementById('jukebox-url-input');
                        const cur = ctx.jukeboxes.get(k);
                        if (input) input.value = cur ? cur.url : '';
                        if (modal) modal.classList.remove('hidden');
                        if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
                            try { document.exitPointerLock(); } catch (e) {}
                        }
                    } else if (t === 'tnt') {
                        ctx.igniteTnt(hit.bx, hit.by, hit.bz, 2000);
                        ctx.showToast('🧨 Динамит подожжён!');
                    } else if (t === 'bed') {
                        ctx.isOnBed = !ctx.isOnBed;
                        if (ctx.isOnBed) {
                            ctx.player.pos.set(hit.bx, hit.by + 0.65, hit.bz);
                            ctx.player.vel.set(0, 0, 0);
                            ctx.showToast('🛏️ Вы легли на кровать (нажмите T чтобы встать)');
                        } else {
                            ctx.player.pos.y += 0.5;
                            ctx.showToast('🛏️ Вы встали с кровати');
                        }
                    } else if (t === 'toilet') {
                        ctx.isSittingOnToilet = !ctx.isSittingOnToilet;
                        if (ctx.isSittingOnToilet) {
                            ctx._toiletSeatPos = { x: hit.bx, y: hit.by - 0.30, z: hit.bz };
                            ctx.player.pos.set(hit.bx, hit.by - 0.30, hit.bz);
                            ctx.player.vel.set(0, 0, 0);
                            ctx.showToast('🚽 Вы сели (нажмите T или W/Space чтобы встать)');
                        } else {
                            ctx._toiletSeatPos = null;
                            ctx.player.pos.y += 0.85;
                            ctx.showToast('🚽 Вы встали');
                        }
                    }
                }
                window.interactTargetBlock = ctx.interactTargetBlock;
                ctx.rotateTargetCamera = function rotateTargetCamera() {
                    const hit = ctx.raycastVoxel(6.0);
                    if (!hit) {
                        ctx.showToast('Наведите прицел на блок!');
                        return;
                    }
                    const k = ctx.keyOf(hit.bx, hit.by, hit.bz);
                    const bType = ctx.worldMap.get(k);
                    if (!bType) return;
                    if (bType === 'camera_block') {
                        const nextDir = ((ctx.cameraDirs.get(k) || 0) + 1) % 6;
                        ctx.cameraDirs.set(k, nextDir);
                        if (ctx.mp && ctx.mp.connected) ctx.mpBroadcast({ type: 'blockMeta', key: k, dir: nextDir });
                        const names = ['Север (-Z)', 'Восток (+X)', 'Юг (+Z)', 'Запад (-X)', 'Вверх (+Y)', 'Вниз (-Y)'];
                        ctx.showToast(`📹 Поворот камеры: ${names[nextDir]}`);
                    } else {
                        const nextRot = ((ctx.blockRotations.get(k) || 0) + 1) % 4;
                        ctx.blockRotations.set(k, nextRot);
                        ctx.removeBlockVisualOnly(hit.bx, hit.by, hit.bz);
                        if (!ctx.addBlockVisual(hit.bx, hit.by, hit.bz, bType)) ctx.worldDirty = true;
                        if (ctx.mp && ctx.mp.connected) ctx.mpBroadcast({ type: 'blockMeta', key: k, rot: nextRot });
                        ctx.showToast(`🔄 Поворот блока: ${nextRot * 90}°`);
                    }
                }
                window.rotateTargetCamera = ctx.rotateTargetCamera;
                ctx.generatedChunks = new Set();
                { const __destr = ctx.createBlockIndex(ctx.worldMap, ctx.CHUNK_SIZE);; ctx.chunkBlockIndex = __destr.chunkBlockIndex; ctx.keyOf = __destr.keyOf; ctx.indexWorldBlock = __destr.indexWorldBlock; ctx.unindexWorldBlock = __destr.unindexWorldBlock; ctx.unindexWorldBlockKey = __destr.unindexWorldBlockKey; }
                ctx.chunkLoadQueue = [];
                ctx.queuedChunks = new Set();
                ctx.chunkInstanceGroups = new Map();
                ctx.lastChunkLoadAt = -Infinity;
                ctx.instancedGroups = {};
                ctx.unitBoxGeo = new ctx.THREE.BoxGeometry(1, 1, 1);
                const translateGeo = (g, dx, dy, dz) => {
                    if (typeof g.translate === 'function') { g.translate(dx, dy, dz); return g; }
                    const pos = g.attributes && g.attributes.position;
                    if (pos) {
                        for (let i = 0; i < pos.count; i++) {
                            pos.setXYZ(i, pos.getX(i) + dx, pos.getY(i) + dy, pos.getZ(i) + dz);
                        }
                        pos.needsUpdate = true;
                    }
                    return g;
                };
                const applyWorldBoxUVs = (g, yOff = 0) => {
                    const pos = g.attributes && g.attributes.position;
                    const norm = g.attributes && g.attributes.normal;
                    const uv = g.attributes && g.attributes.uv;
                    if (!pos || !norm || !uv) return g;
                    for (let i = 0; i < pos.count; i++) {
                        const x = pos.getX(i), y = pos.getY(i) + yOff, z = pos.getZ(i);
                        const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i);
                        let u = 0, v = 0;
                        if (Math.abs(nx) > 0.5) {
                            u = nx > 0 ? 0.5 - z : z + 0.5;
                            v = y + 0.5;
                        } else if (Math.abs(ny) > 0.5) {
                            u = x + 0.5;
                            v = ny > 0 ? 0.5 - z : z + 0.5;
                        } else {
                            u = nz > 0 ? x + 0.5 : 0.5 - x;
                            v = y + 0.5;
                        }
                        uv.setXY(i, u, v);
                    }
                    uv.needsUpdate = true;
                    return g;
                };
                ctx.snowLayerGeo = new ctx.THREE.BoxGeometry(1, 0.14, 1);
                applyWorldBoxUVs(ctx.snowLayerGeo, -0.43);
                ctx.slabGeo = new ctx.THREE.BoxGeometry(1, 0.5, 1);
                translateGeo(ctx.slabGeo, 0, -0.25, 0);
                applyWorldBoxUVs(ctx.slabGeo);
                ctx.buildStairsGeometry = () => {
                    const b1 = new ctx.THREE.BoxGeometry(1, 0.5, 1);
                    translateGeo(b1, 0, -0.25, 0);
                    applyWorldBoxUVs(b1);
                    const b2 = new ctx.THREE.BoxGeometry(1, 0.5, 0.5);
                    translateGeo(b2, 0, 0.25, -0.25);
                    applyWorldBoxUVs(b2);
                    const parts = [b1, b2];
                    const pos = [], norm = [], uv = [];
                    const matGroups = [[], [], [], [], [], []];
                    let vOffset = 0;
                    for (const g of parts) {
                        const p = g.attributes.position.array;
                        const n = g.attributes.normal.array;
                        const u = g.attributes.uv.array;
                        for (let i = 0; i < p.length; i++) pos.push(p[i]);
                        for (let i = 0; i < n.length; i++) norm.push(n[i]);
                        for (let i = 0; i < u.length; i++) uv.push(u[i]);
                        const idx = g.index ? g.index.array : null;
                        for (const grp of g.groups) {
                            const mi = grp.materialIndex || 0;
                            for (let k = grp.start; k < grp.start + grp.count; k++) {
                                matGroups[mi].push(vOffset + (idx ? idx[k] : k));
                            }
                        }
                        vOffset += g.attributes.position.count;
                    }
                    const geo = new ctx.THREE.BufferGeometry();
                    geo.setAttribute('position', new ctx.THREE.Float32BufferAttribute(pos, 3));
                    geo.setAttribute('normal', new ctx.THREE.Float32BufferAttribute(norm, 3));
                    geo.setAttribute('uv', new ctx.THREE.Float32BufferAttribute(uv, 2));
                    const finalIndices = [];
                    for (let mi = 0; mi < 6; mi++) {
                        const start = finalIndices.length;
                        for (let k = 0; k < matGroups[mi].length; k++) finalIndices.push(matGroups[mi][k]);
                        if (matGroups[mi].length > 0) geo.addGroup(start, matGroups[mi].length, mi);
                    }
                    geo.setIndex(finalIndices);
                    return geo;
                };
                ctx.stairsGeo = ctx.buildStairsGeometry();
                ctx.toiletMaterial = new ctx.THREE.MeshLambertMaterial({ vertexColors: true });
                ctx.buildToiletMergedGeometry = () => {
                    const parts = [
                        { size: [0.42, 0.28, 0.50], pos: [0, -0.36, 0.04], col: [0.95, 0.97, 0.99] },
                        { size: [0.56, 0.28, 0.62], pos: [0, -0.08, 0.06], col: [0.98, 0.99, 1.00] },
                        { size: [0.36, 0.04, 0.38], pos: [0, 0.06, 0.08], col: [0.49, 0.83, 0.99] },
                        { size: [0.60, 0.07, 0.64], pos: [0, 0.09, 0.06], col: [1.00, 1.00, 1.00] },
                        { size: [0.56, 0.68, 0.24], pos: [0, 0.18, -0.28], col: [0.95, 0.97, 0.99] },
                        { size: [0.14, 0.06, 0.10], pos: [0, 0.55, -0.28], col: [0.58, 0.64, 0.72] }
                    ];
                    const positions = [], normals = [], colors = [], indices = [];
                    let vOffset = 0;
                    parts.forEach((p) => {
                        const bg = new ctx.THREE.BoxGeometry(p.size[0], p.size[1], p.size[2]);
                        const posAttr = bg.attributes.position;
                        const normAttr = bg.attributes.normal;
                        const idxAttr = bg.index;
                        for (let i = 0; i < posAttr.count; i++) {
                            positions.push(posAttr.getX(i) + p.pos[0], posAttr.getY(i) + p.pos[1], posAttr.getZ(i) + p.pos[2]);
                            normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
                            colors.push(p.col[0], p.col[1], p.col[2]);
                        }
                        if (idxAttr) {
                            for (let i = 0; i < idxAttr.count; i++) indices.push(idxAttr.getX(i) + vOffset);
                        }
                        vOffset += posAttr.count;
                        bg.dispose();
                    });
                    const geo = new ctx.THREE.BufferGeometry();
                    geo.setAttribute('position', new ctx.THREE.Float32BufferAttribute(positions, 3));
                    geo.setAttribute('normal', new ctx.THREE.Float32BufferAttribute(normals, 3));
                    geo.setAttribute('color', new ctx.THREE.Float32BufferAttribute(colors, 3));
                    geo.setIndex(indices);
                    return geo;
                };
                const EndRodMat = ctx.THREE.MeshStandardMaterial || ctx.THREE.MeshLambertMaterial;
                ctx.endRodMaterial = new EndRodMat({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.2 });
                ctx.chunkGeometries = {
                    torch: new ctx.THREE.BoxGeometry(0.75, 0.75, 0.75),
                    camera_block: new ctx.THREE.BoxGeometry(0.42, 0.36, 0.55),
                    door: new ctx.THREE.BoxGeometry(1, 2, 0.18),
                    bed: new ctx.THREE.BoxGeometry(1, 0.55, 2),
                    end_rod: new ctx.THREE.BoxGeometry(0.18, 1.0, 0.18),
                    toilet: ctx.buildToiletMergedGeometry(),
                    herb_plant: new ctx.THREE.Group(),
                    herb_sprout_1: new ctx.THREE.Group(),
                    herb_sprout_2: new ctx.THREE.Group(),
                    brewing_stand: new ctx.THREE.Group(),
                    grinder: new ctx.THREE.Group()
                };
                ctx.herbGeoLeaf = new ctx.THREE.BoxGeometry(0.14, 0.62, 0.1);
                ctx.herbGeoStem = new ctx.THREE.BoxGeometry(0.12, 0.48, 0.12);
                ctx.herbPlantMaterial = new ctx.THREE.MeshLambertMaterial({ color: 0x48a66a });
                ctx.herbStemMaterial = new ctx.THREE.MeshLambertMaterial({ color: 0x73502d });
                ctx.standMaterial = new ctx.THREE.MeshLambertMaterial({ color: 0x815b36 });
                ctx.standMetalMaterial = new ctx.THREE.MeshLambertMaterial({ color: 0x9ca3af });
                ctx.herbPlantPrototype = ctx.chunkGeometries.herb_plant;
                ctx.herbStem = new ctx.THREE.Mesh(ctx.herbGeoStem, ctx.herbStemMaterial);
                ctx.herbStem.position.y = 0.18;
                ctx.herbPlantPrototype.add(ctx.herbStem);
                [-0.28, 0.02, 0.3].forEach((angle, index) => {
                    const leaf = new ctx.THREE.Mesh(ctx.herbGeoLeaf, ctx.herbPlantMaterial);
                    leaf.position.set(Math.sin(angle) * 0.18, 0.28 + (index === 1 ? 0.1 : 0), Math.cos(angle) * 0.18);
                    leaf.rotation.z = angle < 0 ? -0.5 : 0.5;
                    leaf.rotation.y = angle;
                    ctx.herbPlantPrototype.add(leaf);
                });
                {
                    const s1 = ctx.chunkGeometries.herb_sprout_1;
                    const stem1 = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.06, 0.18, 0.06), ctx.herbPlantMaterial);
                    stem1.position.y = 0.09;
                    const leaf1 = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.16, 0.06, 0.08), ctx.herbPlantMaterial);
                    leaf1.position.y = 0.18;
                    s1.add(stem1, leaf1);

                    const s2 = ctx.chunkGeometries.herb_sprout_2;
                    const stem2 = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.09, 0.32, 0.09), ctx.herbStemMaterial);
                    stem2.position.y = 0.16;
                    const l2a = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.12, 0.34, 0.08), ctx.herbPlantMaterial);
                    l2a.position.set(-0.1, 0.22, 0); l2a.rotation.z = 0.45;
                    const l2b = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.12, 0.34, 0.08), ctx.herbPlantMaterial);
                    l2b.position.set(0.1, 0.22, 0); l2b.rotation.z = -0.45;
                    s2.add(stem2, l2a, l2b);

                    const gr = ctx.chunkGeometries.grinder;
                    const gBase = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.76, 0.42, 0.76), ctx.standMaterial);
                    gBase.position.y = -0.29;
                    const gBowl = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.56, 0.28, 0.56), ctx.standMetalMaterial);
                    gBowl.position.y = 0.05;
                    const gCrank = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.12, 0.22, 0.12), ctx.standMetalMaterial);
                    gCrank.position.y = 0.30;
                    const gHandle = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.32, 0.08, 0.08), new ctx.THREE.MeshLambertMaterial({ color: 0xfbbf24 }));
                    gHandle.position.set(0.12, 0.38, 0);
                    gr.add(gBase, gBowl, gCrank, gHandle);
                }
                ctx.standPrototype = ctx.chunkGeometries.brewing_stand;
                ctx.standStoneMat = new ctx.THREE.MeshLambertMaterial({ color: 0x6b7280 });
                ctx.standBlazeMat = new ctx.THREE.MeshLambertMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.45 });
                ctx.standArmMat = new ctx.THREE.MeshLambertMaterial({ color: 0xfbbf24 });
                ctx.standCapMat = new ctx.THREE.MeshLambertMaterial({ color: 0x374151 });
                ctx.standGlassMat = new ctx.THREE.MeshLambertMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.55 });
                ctx.standBasePlate = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.18, 0.08, 0.18), ctx.standStoneMat);
                ctx.standBasePlate.position.set(0, -0.46, 0);
                ctx.standPrototype.add(ctx.standBasePlate);
                // 3 каменные ножки как в Minecraft
                [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach((ang, idx) => {
                    const fx = Math.cos(ang) * 0.25;
                    const fz = Math.sin(ang) * 0.25;
                    const foot = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.28, 0.1, 0.28), ctx.standStoneMat);
                    foot.position.set(fx, -0.45, fz);
                    ctx.standPrototype.add(foot);
                    // Лапка-перемычка к центру
                    const bridge = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.08, 0.06, 0.24), ctx.standCapMat);
                    bridge.position.set(fx * 0.5, -0.42, fz * 0.5);
                    bridge.rotation.y = Math.atan2(fx, fz);
                    ctx.standPrototype.add(bridge);
                    // Кронштейн для зелья
                    const arm = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.05, 0.05, 0.26), ctx.standArmMat);
                    arm.position.set(fx * 0.52, 0.16, fz * 0.52);
                    arm.rotation.y = Math.atan2(fx, fz);
                    ctx.standPrototype.add(arm);
                    // Держатель сверху бутылочки
                    const hanger = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.04, 0.14, 0.04), ctx.standArmMat);
                    hanger.position.set(fx * 0.92, 0.09, fz * 0.92);
                    ctx.standPrototype.add(hanger);
                    // Стеклянная бутылочка с зельем
                    const bottleColors = [0xa855f7, 0x06b6d4, 0xf472b6];
                    const neck = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.08, 0.08, 0.08), ctx.standGlassMat);
                    neck.position.set(fx * 0.92, -0.02, fz * 0.92);
                    const flask = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.18, 0.2, 0.18), ctx.standGlassMat);
                    flask.position.set(fx * 0.92, -0.16, fz * 0.92);
                    const liquid = new ctx.THREE.Mesh(
                        new ctx.THREE.BoxGeometry(0.14, 0.11, 0.14),
                        new ctx.THREE.MeshLambertMaterial({ color: bottleColors[idx], emissive: bottleColors[idx], emissiveIntensity: 0.35 })
                    );
                    liquid.position.set(fx * 0.92, -0.19, fz * 0.92);
                    ctx.standPrototype.add(neck, flask, liquid);
                });
                // Центральный стержень ифрита (Blaze Rod) + верхушка
                ctx.standRod = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.1, 0.78, 0.1), ctx.standBlazeMat);
                ctx.standRod.position.set(0, -0.03, 0);
                ctx.standCap = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.18, 0.07, 0.18), ctx.standCapMat);
                ctx.standCap.position.set(0, 0.37, 0);
                ctx.standPrototype.add(ctx.standRod, ctx.standCap);
                ctx.blockDummy = new ctx.THREE.Object3D();
                ctx.lastPlayerChunkKey = '';

                ctx.removeInstancedMesh = function removeInstancedMesh(mesh) {
                    if (mesh && typeof mesh.dispose === 'function') mesh.dispose();
                    ctx.scene.remove(mesh);
                }

                ctx.isBuriedTerrainBlock = function isBuriedTerrainBlock(x, y, z, type) {
                    if (type !== 'stone' && type !== 'dirt' && type !== 'grass') return false;
                    const localX = ((x % ctx.CHUNK_SIZE) + ctx.CHUNK_SIZE) % ctx.CHUNK_SIZE;
                    const localZ = ((z % ctx.CHUNK_SIZE) + ctx.CHUNK_SIZE) % ctx.CHUNK_SIZE;
                    if (localX === 0 || localX === ctx.CHUNK_SIZE - 1 || localZ === 0 || localZ === ctx.CHUNK_SIZE - 1) return false;
                    const isTerrain = (block) => block === 'stone' || block === 'dirt' || block === 'grass';
                    return isTerrain(ctx.worldMap.get(ctx.keyOf(x + 1, y, z)))
                        && isTerrain(ctx.worldMap.get(ctx.keyOf(x - 1, y, z)))
                        && isTerrain(ctx.worldMap.get(ctx.keyOf(x, y + 1, z)))
                        && isTerrain(ctx.worldMap.get(ctx.keyOf(x, y - 1, z)))
                        && isTerrain(ctx.worldMap.get(ctx.keyOf(x, y, z + 1)))
                        && isTerrain(ctx.worldMap.get(ctx.keyOf(x, y, z - 1)));
                }

                ctx.removeBlockVisualOnly = function removeBlockVisualOnly(x, y, z) {
                    const k = ctx.keyOf(x, y, z);
                    const dyn = ctx.dynamicBlockMeshes.get(k);
                    if (dyn) { ctx.scene.remove(dyn); ctx.dynamicBlockMeshes.delete(k); }
                    const rec = ctx.blockInstanceMap.get(k);
                    if (rec && rec.merged) {
                        const ck = rec.chunkKey;
                        ctx.blockInstanceMap.delete(k);
                        if (ck) {
                            const [rcx, rcz] = ck.split(',').map(Number);
                            ctx.scheduleSingleChunkRebuild(rcx, rcz);
                        } else {
                            ctx.scheduleBlockSceneRebuild();
                        }
                    } else if (rec && rec.mesh) {
                        rec.mesh.setMatrixAt(rec.idx, ctx._zeroMat4);
                        rec.mesh.instanceMatrix.needsUpdate = true;
                        ctx.blockInstanceMap.delete(k);
                    } else if (rec && ctx.instancedGroups[rec.type]) {
                        ctx.instancedGroups[rec.type].setMatrixAt(rec.idx, ctx._zeroMat4);
                        ctx.instancedGroups[rec.type].instanceMatrix.needsUpdate = true;
                        ctx.blockInstanceMap.delete(k);
                    }
                }

                ctx.addBlockVisual = function addBlockVisual(x, y, z, type) {
                    const def = ctx.BLOCK_TYPES[type];
                    const isCustomMesh = type === 'herb_plant' || type === 'herb_sprout_1' || type === 'herb_sprout_2' || type === 'brewing_stand' || type === 'grinder';
                    if (!def || (!def.materials && !isCustomMesh) || type === 'monitor') return false;
                    if (isCustomMesh) {
                        if (!ctx.dynamicBlockMeshes.has(ctx.keyOf(x, y, z))) {
                            const proto = ctx.chunkGeometries[type];
                            if (!proto || typeof proto.clone !== 'function') return false;
                            const mesh = proto.clone();
                            const centerOrigin = (type === 'brewing_stand' || type === 'grinder');
                            mesh.position.set(x, centerOrigin ? y : (y - 0.5), z);
                            ctx.scene.add(mesh);
                            ctx.dynamicBlockMeshes.set(ctx.keyOf(x, y, z), mesh);
                        }
                        return true;
                    }
                    let geo = def.isThinLayer ? ctx.snowLayerGeo : (def.isSlab ? ctx.slabGeo : (def.isStairs ? ctx.stairsGeo : ctx.unitBoxGeo));
                    let yPos = def.isThinLayer ? (y - 0.43) : y;
                    let zPos = z;
                    if (type === 'torch') { geo = ctx.chunkGeometries.torch; yPos = y - 0.175; }
                    else if (type === 'camera_block') { geo = ctx.chunkGeometries.camera_block; }
                    else if (type === 'door') { geo = ctx.chunkGeometries.door; yPos = y + 0.5; }
                    else if (type === 'bed') { geo = ctx.chunkGeometries.bed; yPos = y - 0.225; zPos = z + 0.5; }
                    else if (type === 'end_rod') { geo = ctx.chunkGeometries.end_rod; }
                    else if (type === 'toilet') {
                        const tKey = ctx.keyOf(x, y, z);
                        const mesh = new ctx.THREE.Mesh(ctx.chunkGeometries.toilet, ctx.toiletMaterial);
                        mesh.position.set(x, y, z);
                        mesh.rotation.y = (ctx.blockRotations && ctx.blockRotations.has(tKey))
                            ? ctx.blockRotations.get(tKey) * (Math.PI * 0.5)
                            : Math.PI;
                        ctx.scene.add(mesh);
                        ctx.dynamicBlockMeshes.set(tKey, mesh);
                        return true;
                    }
                    const matUsed = type === 'end_rod' ? ctx.endRodMaterial : def.materials;
                    const mesh = new ctx.THREE.Mesh(geo, matUsed);
                    const bKey = ctx.keyOf(x, y, z);
                    if (type === 'door') {
                        const dt = ctx.getDoorTransform(x, y, z);
                        mesh.position.set(dt.xPos, dt.yPos, dt.zPos);
                        mesh.rotation.y = dt.rotY;
                    } else {
                        mesh.position.set(x, yPos, zPos);
                        const rotSteps = ctx.blockRotations ? (ctx.blockRotations.get(bKey) || 0) : 0;
                        if (rotSteps) mesh.rotation.y = rotSteps * (Math.PI * 0.5);
                    }
                    ctx.scene.add(mesh);
                    ctx.dynamicBlockMeshes.set(bKey, mesh);
                    return true;
                }

                ctx.setBlockData = function setBlockData(x, y, z, type) {
                    if (Math.abs(x) > ctx.WORLD_HALF || Math.abs(z) > ctx.WORLD_HALF || y < -30 || y > 300) return;
                    const k = ctx.keyOf(x, y, z);
                    const had = ctx.worldMap.has(k);
                    ctx.indexWorldBlock(x, y, z, type);
                    if (!ctx.worldReady) { ctx.worldDirty = true; return; }
                    if (had) ctx.removeBlockVisualOnly(x, y, z);
                    if (!ctx.addBlockVisual(x, y, z, type)) ctx.worldDirty = true;
                }

                ctx.removeBlockData = function removeBlockData(x, y, z) {
                    const k = ctx.keyOf(x, y, z);
                    const prev = ctx.worldMap.get(k);
                    if (prev === 'herb_plant' && !ctx.herbPickupSuppressed) {
                        ctx.herbBackpack.herb++;
                        if (typeof ctx.addItemToInventory === 'function') ctx.addItemToInventory('herb_plant', 1);
                        ctx.updateHerbBackpack();
                    }
                    if (ctx.worldMap.delete(k)) {
                        ctx.unindexWorldBlock(x, y, z);
                        if (ctx.blockRotations) ctx.blockRotations.delete(k);
                        if (prev === 'jukebox' && typeof ctx.setJukeboxTrack === 'function') ctx.setJukeboxTrack(k, '', true);
                        console.warn('[BREAK]', { x, y, z, prev, dynHad: ctx.dynamicBlockMeshes.has(k), instRec: ctx.blockInstanceMap.get(k) ? { idx: ctx.blockInstanceMap.get(k).idx, merged: !!ctx.blockInstanceMap.get(k).merged, chunkKey: ctx.blockInstanceMap.get(k).chunkKey } : null });
                        if (!ctx.worldReady || prev === 'monitor') { ctx.worldDirty = true; return; }
                        ctx.removeBlockVisualOnly(x, y, z);
                        const ownCx = Math.floor(x / ctx.CHUNK_SIZE);
                        const ownCz = Math.floor(z / ctx.CHUNK_SIZE);
                        const rebuiltNeighbors = new Set([`${ownCx},${ownCz}`]);
                        [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].forEach(([dx,dy,dz]) => {
                            const nx=x+dx, ny=y+dy, nz=z+dz, neighborKey=ctx.keyOf(nx,ny,nz), neighborType=ctx.worldMap.get(neighborKey);
                            if (!neighborType) return;
                            const ncx = Math.floor(nx / ctx.CHUNK_SIZE);
                            const ncz = Math.floor(nz / ctx.CHUNK_SIZE);
                            const nck = `${ncx},${ncz}`;
                            const nChunk = ctx.chunkInstanceGroups.get(nck);
                            if (nChunk && nChunk.isMerged) {
                                if (!rebuiltNeighbors.has(nck)) {
                                    rebuiltNeighbors.add(nck);
                                    ctx.scheduleSingleChunkRebuild(ncx, ncz);
                                }
                                return;
                            }
                            if (!ctx.isBuriedTerrainBlock(nx,ny,nz,neighborType)
                                && !ctx.blockInstanceMap.has(neighborKey) && !ctx.dynamicBlockMeshes.has(neighborKey)) {
                                ctx.addBlockVisual(nx,ny,nz,neighborType);
                            }
                        });
                    }
                }

                ctx.getWorldSeed = () => (typeof ctx.worldSeed === 'number' && ctx.worldSeed > 0)
                    ? ctx.worldSeed
                    : (typeof window._activeWorldSeed === 'number' && window._activeWorldSeed > 0 ? window._activeWorldSeed : 1337);

                ctx.getBiomeAt = function getBiomeAt(x, z) {
                    const distFromCenter = Math.hypot(x, z);
                    if (distFromCenter < 16) return 'plains';
                    const seed = ctx.getWorldSeed();
                    const sx = ((seed * 16807) % 10000) * 0.73;
                    const sz = ((seed * 48271) % 10000) * 0.61;
                    const wx = x + sx;
                    const wz = z + sz;
                    const temp = Math.sin(wx * 0.022 + 1.1) * Math.cos(wz * 0.021 - 0.7) + Math.sin((wx - wz) * 0.013) * 0.55 + Math.cos(wx * 0.008) * 0.25;
                    const humid = Math.cos(wx * 0.019 - 0.4) * Math.sin(wz * 0.023 + 0.9) + Math.cos((wx + wz) * 0.012) * 0.55 + Math.sin(wz * 0.009) * 0.25;
                    if (temp < -0.32) return 'snow';
                    if (temp > 0.42 && humid < 0.05) return 'stone_hills';
                    if (humid > 0.38 && temp > -0.05) return 'sakura';
                    if (humid > 0.10) return 'forest';
                    return 'plains';
                }

                ctx.getTerrainHeight = function getTerrainHeight(x, z) {
                    // В центре (вокруг спавна) ровная поляна y = 3, дальше — разнообразный рельеф по сиду мира и биомам
                    const distFromCenter = Math.hypot(x, z);
                    if (distFromCenter < 15) return 3;
                    const blend = Math.min(1, (distFromCenter - 15) / 14);
                    const seed = ctx.getWorldSeed();
                    const sx = ((seed * 16807) % 10000) * 0.73;
                    const sz = ((seed * 48271) % 10000) * 0.61;
                    const wx = x + sx;
                    const wz = z + sz;
                    const biome = ctx.getBiomeAt(x, z);
                    const macro = Math.sin(wx * 0.028) * Math.cos(wz * 0.026) * 3.2 + Math.sin((wx - wz) * 0.019) * 2.0;
                    const hill = Math.sin(wx * 0.095) * Math.cos(wz * 0.092) * 2.2 + Math.sin((wx + wz) * 0.055) * 1.4;
                    const detail = Math.cos(wx * 0.18 + wz * 0.14) * 0.65;
                    const biomeBoost = biome === 'stone_hills' ? 3.8 : (biome === 'snow' ? 1.8 : (biome === 'sakura' ? 0.6 : 0));
                    return Math.max(2, Math.round(3 + (macro + hill + detail + biomeBoost) * blend));
                }

                ctx.placedStructures = [];
                ctx.canPlaceStructure = function canPlaceStructure(centerX, centerZ, halfW, halfD, margin = 8) {
                    const x0 = centerX - halfW - margin;
                    const x1 = centerX + halfW + margin;
                    const z0 = centerZ - halfD - margin;
                    const z1 = centerZ + halfD + margin;
                    for (let i = 0; i < ctx.placedStructures.length; i++) {
                        const r = ctx.placedStructures[i];
                        if (x0 <= r.x1 && x1 >= r.x0 && z0 <= r.z1 && z1 >= r.z0) return false;
                    }
                    return true;
                };
                ctx.registerStructure = function registerStructure(centerX, centerZ, halfW, halfD, name = 'Данж', baseY = 4) {
                    ctx.placedStructures.push({
                        name,
                        cx: centerX,
                        y: baseY,
                        cz: centerZ,
                        x0: centerX - halfW,
                        x1: centerX + halfW,
                        z0: centerZ - halfD,
                        z1: centerZ + halfD
                    });
                };
                ctx.isNearBurgerKing = function isNearBurgerKing(centerX, centerZ, halfW = 14, halfD = 14) {
                    const cs = ctx.CHUNK_SIZE || 16;
                    const wh = ctx.WORLD_HALF || 2000;
                    const seed = ctx.getWorldSeed();
                    const gx0 = Math.floor(centerX / (cs * 6));
                    const gz0 = Math.floor(centerZ / (cs * 6));
                    for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) {
                        for (let gz = gz0 - 1; gz <= gz0 + 1; gz++) {
                            const bh = Math.abs((gx * 486187739) ^ (gz * 1610612741) ^ seed) % 20;
                            if (bh !== 0) continue;
                            const bx = (gx * 6 + 1) * cs + 8;
                            const bz = (gz * 6 + 1) * cs + 8;
                            if (Math.hypot(bx, bz) < 36) continue;
                            if (Math.abs(bx) > wh - 38 || Math.abs(bz) > wh - 38) continue;
                            if (Math.abs(centerX - bx) <= 28 + halfW + 10 && Math.abs(centerZ - bz) <= 24 + halfD + 10) {
                                return true;
                            }
                        }
                    }
                    return false;
                };
                ctx.locateNearestDungeons = function locateNearestDungeons(px = 0, pz = 0, filter = '') {
                    const cs = ctx.CHUNK_SIZE || 16;
                    const wh = ctx.WORLD_HALF || 2000;
                    const seed = ctx.getWorldSeed();
                    const f = String(filter || '').trim().toLowerCase();
                    const best = { toilet: null, club: null, bk: null, stall: null };
                    const consider = (key, name, cx, cz, halfW, halfD) => {
                        const centerX = cx * cs + 8;
                        const centerZ = cz * cs + 8;
                        if (Math.abs(centerX) > wh - halfW - 10 || Math.abs(centerZ) > wh - halfD - 10) return;
                        const dist = Math.round(Math.hypot(centerX - px, centerZ - pz));
                        if (!best[key] || dist < best[key].dist) {
                            const y = Math.round(ctx.getStructureBaseY(centerX, centerZ, Math.min(12, halfW), Math.min(12, halfD)) + 1);
                            best[key] = { name, x: centerX, y, z: centerZ, dist };
                        }
                    };
                    const gx4Min = Math.floor(-wh / (cs * 4)) - 1;
                    const gx4Max = Math.ceil(wh / (cs * 4)) + 1;
                    for (let gx = gx4Min; gx <= gx4Max; gx++) {
                        for (let gz = gx4Min; gz <= gx4Max; gz++) {
                            if (!f || 'туалет'.includes(f)) {
                                const mh = Math.abs((gx * 73856093) ^ (gz * 19349663) ^ seed);
                                if ((mh % 10) <= 5) {
                                    const tcx = gx * 4 + 1 + (mh % 2);
                                    const tcz = gz * 4 + 1 + ((mh >> 2) % 2);
                                    if (Math.hypot(tcx * cs + 8, tcz * cs + 8) >= 26) {
                                        consider('toilet', 'Туалет', tcx, tcz, 9, 8);
                                    }
                                }
                            }
                            if (!f || 'клуб'.includes(f)) {
                                const ch = Math.abs((gx * 297121507) ^ (gz * 83492791) ^ seed) % 10;
                                if (ch <= 4) {
                                    const ccx = gx * 4 + 3;
                                    const ccz = gz * 4 + 3;
                                    if (Math.hypot(ccx * cs + 8, ccz * cs + 8) >= 34) {
                                        consider('club', 'Клуб', ccx, ccz, 13, 12);
                                    }
                                }
                            }
                            if (!f || 'ларек ларёк торговец мужик трава'.includes(f)) {
                                const sh = Math.abs((gx * 32452843) ^ (gz * 49979687) ^ seed) % 5;
                                if (sh <= 1) {
                                    const scx = gx * 4 + 2;
                                    const scz = gz * 4 + 2;
                                    if (Math.hypot(scx * cs + 8, scz * cs + 8) >= 26) {
                                        consider('stall', 'Ларёк (Торговец)', scx, scz, 4, 4);
                                    }
                                }
                            }
                        }
                    }
                    if (!f || 'бургер кинг'.includes(f)) {
                        const gx6Min = Math.floor(-wh / (cs * 6)) - 1;
                        const gx6Max = Math.ceil(wh / (cs * 6)) + 1;
                        for (let gx = gx6Min; gx <= gx6Max; gx++) {
                            for (let gz = gx6Min; gz <= gx6Max; gz++) {
                                const bh = Math.abs((gx * 486187739) ^ (gz * 1610612741) ^ seed) % 20;
                                if (bh === 0) {
                                    const bcx = gx * 6 + 1;
                                    const bcz = gz * 6 + 1;
                                    if (Math.hypot(bcx * cs + 8, bcz * cs + 8) >= 36) {
                                        consider('bk', 'Бургер Кинг', bcx, bcz, 28, 24);
                                    }
                                }
                            }
                        }
                    }
                    return [best.toilet, best.club, best.bk, best.stall].filter(Boolean).sort((a, b) => a.dist - b.dist);
                };
                ctx.getStructureBaseY = function getStructureBaseY(centerX, centerZ, halfW, halfD) {
                    let maxY = ctx.getTerrainHeight(centerX, centerZ);
                    const stepX = Math.max(4, Math.floor(halfW / 2));
                    const stepZ = Math.max(4, Math.floor(halfD / 2));
                    for (let sx = -halfW; sx <= halfW; sx += stepX) {
                        for (let sz = -halfD; sz <= halfD; sz += stepZ) {
                            const h = ctx.getTerrainHeight(centerX + sx, centerZ + sz);
                            if (h > maxY) maxY = h;
                        }
                    }
                    return maxY;
                };
                ctx.blendStructureTerrain = function blendStructureTerrain(srcCx, srcCz, centerX, centerZ, halfW, halfD, baseY, border = 8) {
                    const limX = halfW + border;
                    const limZ = halfD + border;
                    for (let px = -limX; px <= limX; px++) {
                        for (let pz = -limZ; pz <= limZ; pz++) {
                            const ox = Math.max(0, Math.abs(px) - halfW);
                            const oz = Math.max(0, Math.abs(pz) - halfD);
                            const dist = Math.hypot(ox, oz);
                            if (dist > border) continue;
                            const wx = centerX + px;
                            const wz = centerZ + pz;
                            if (Math.abs(wx) > ctx.WORLD_HALF || Math.abs(wz) > ctx.WORLD_HALF) continue;
                            const colKey = `${wx},${wz}`;
                            if (ctx.protectedStructureCols && ctx.protectedStructureCols.has(colKey)) continue;
                            if (ctx.protectedStructureCols) ctx.protectedStructureCols.add(colKey);

                            const t = dist / border;
                            const s = t * t * (3 - 2 * t);
                            const natY = ctx.getTerrainHeight(wx, wz);
                            const smoothY = Math.max(1, Math.round(baseY + (natY - baseY) * s));

                            for (let y = 0; y < smoothY; y++) {
                                const k = ctx.keyOf(wx, y, wz);
                                if (!ctx.offlineBlockChanges || !ctx.offlineBlockChanges.has(k)) {
                                    ctx.indexWorldBlock(wx, y, wz, y === 0 ? 'bedrock' : 'dirt');
                                }
                            }
                            const topK = ctx.keyOf(wx, smoothY, wz);
                            if (!ctx.offlineBlockChanges || !ctx.offlineBlockChanges.has(topK)) {
                                ctx.indexWorldBlock(wx, smoothY, wz, smoothY >= 9 ? 'snow' : 'grass');
                            }
                            const clearTop = Math.max(baseY + 14, natY + 6);
                            for (let cy = smoothY + 1; cy <= clearTop; cy++) {
                                const ak = ctx.keyOf(wx, cy, wz);
                                if (!ctx.offlineBlockChanges || !ctx.offlineBlockChanges.has(ak)) {
                                    ctx.worldMap.delete(ak);
                                    if (ctx.unindexWorldBlock) ctx.unindexWorldBlock(wx, cy, wz);
                                }
                            }
                            const ncx = Math.floor(wx / ctx.CHUNK_SIZE), ncz = Math.floor(wz / ctx.CHUNK_SIZE);
                            if ((ncx !== srcCx || ncz !== srcCz) && ctx.chunkInstanceGroups && ctx.chunkInstanceGroups.has(`${ncx},${ncz}`)) {
                                ctx.scheduleSingleChunkRebuild(ncx, ncz);
                            }
                        }
                    }
                };

                ctx.tryGenerateToiletDungeon = function tryGenerateToiletDungeon(cx, cz, startX, startZ) {
                    // В каждом макро-блоке 4x4 чанков выбираем случайный чанк и поворот (0, 90, 180, 270)
                    const gx = Math.floor(cx / 4);
                    const gz = Math.floor(cz / 4);
                    const macroHash = Math.abs((gx * 73856093) ^ (gz * 19349663) ^ ctx.getWorldSeed());
                    if ((macroHash % 10) > 5) return; // ~60% макро-блоков содержат данж
                    const targetCx = gx * 4 + 1 + (macroHash % 2);
                    const targetCz = gz * 4 + 1 + ((macroHash >> 2) % 2);
                    if (cx !== targetCx || cz !== targetCz) return;

                    const centerX = startX + 8;
                    const centerZ = startZ + 8;
                    if (Math.hypot(centerX, centerZ) < 26) return;
                    if (Math.abs(centerX) > ctx.WORLD_HALF - 16 || Math.abs(centerZ) > ctx.WORLD_HALF - 16) return;
                    if (ctx.isNearBurgerKing(centerX, centerZ, 9, 8)) return;
                    if (!ctx.canPlaceStructure(centerX, centerZ, 9, 8, 8)) return;
                    const baseY = ctx.getStructureBaseY(centerX, centerZ, 8, 6);
                    ctx.registerStructure(centerX, centerZ, 9, 8, 'Туалет', baseY + 1);

                    const rot = Math.abs((cx * 83492791) ^ (cz * 297121507)) % 4;
                    const toWorld = (dx, dz) => {
                        const lx = dx - 7;
                        const lz = dz - 5;
                        if (rot === 0) return [centerX + lx, centerZ + lz];
                        if (rot === 1) return [centerX - lz, centerZ + lx];
                        if (rot === 2) return [centerX - lx, centerZ - lz];
                        return [centerX + lz, centerZ - lx];
                    };
                    const putAt = (dx, y, dz, type) => {
                        const [wx, wz] = toWorld(dx, dz);
                        if (Math.abs(wx) > ctx.WORLD_HALF || Math.abs(wz) > ctx.WORLD_HALF) return;
                        if (ctx.protectedStructureCols) ctx.protectedStructureCols.add(`${wx},${wz}`);
                        const k = ctx.keyOf(wx, y, wz);
                        if (ctx.offlineBlockChanges && ctx.offlineBlockChanges.has(k)) return;
                        ctx.indexWorldBlock(wx, y, wz, type);
                        if (ctx.blockRotations && !ctx.blockRotations.has(k)) {
                            if (type === 'door') ctx.blockRotations.set(k, rot);
                            else if (type === 'toilet') ctx.blockRotations.set(k, (2 + rot) % 4);
                        }
                        const ncx = Math.floor(wx / ctx.CHUNK_SIZE), ncz = Math.floor(wz / ctx.CHUNK_SIZE);
                        if ((ncx !== cx || ncz !== cz) && ctx.chunkInstanceGroups && ctx.chunkInstanceGroups.has(`${ncx},${ncz}`)) {
                            ctx.scheduleSingleChunkRebuild(ncx, ncz);
                        }
                    };
                    const clearAt = (dx, y, dz) => {
                        const [wx, wz] = toWorld(dx, dz);
                        if (ctx.protectedStructureCols) ctx.protectedStructureCols.add(`${wx},${wz}`);
                        const k = ctx.keyOf(wx, y, wz);
                        if (ctx.offlineBlockChanges && ctx.offlineBlockChanges.has(k)) return;
                        ctx.worldMap.delete(k);
                        if (ctx.unindexWorldBlock) ctx.unindexWorldBlock(wx, y, wz);
                    };

                    const W = 15; // dx: 0..14 (0..6 девочки, 7 перегородка, 8..14 мальчики)
                    const D = 11; // dz: 0..10
                    const H = 6;  // dy: 1..6 (основная крыша на baseY + 6)

                    // 0. Внешний подиум, дорожки ко входам и декоративные клумбы с кустами
                    for (let dx = -1; dx <= W; dx++) {
                        for (let dz = -2; dz <= D; dz++) {
                            const isInsideFootprint = dx >= 0 && dx < W && dz >= 0 && dz < D;
                            if (isInsideFootprint) continue;
                            for (let y = 0; y < baseY; y++) {
                                putAt(dx, y, dz, y === 0 ? 'stone' : 'dirt');
                            }
                            for (let dy = 1; dy <= H + 2; dy++) {
                                clearAt(dx, baseY + dy, dz);
                            }
                            const isPathGirls = (dx === 3 || dx === 4) && dz < 0;
                            const isPathBoys = (dx === 10 || dx === 11) && dz < 0;
                            if (isPathGirls) {
                                putAt(dx, baseY, dz, 'pink');
                            } else if (isPathBoys) {
                                putAt(dx, baseY, dz, 'neon_cyan');
                            } else if (dz >= -1 && dz <= D) {
                                putAt(dx, baseY, dz, 'white_concrete');
                            }
                            if (dz === -1 && (dx === 1 || dx === 6 || dx === 8 || dx === 13)) {
                                putAt(dx, baseY + 1, dz, 'leaves');
                            }
                        }
                    }

                    // 1. Фундамент, пол (шахматная плитка) и расчистка воздуха внутри
                    for (let dx = 0; dx < W; dx++) {
                        for (let dz = 0; dz < D; dz++) {
                            const isGirls = dx < 7;
                            const isBoys = dx > 7;
                            for (let y = 0; y < baseY; y++) {
                                putAt(dx, y, dz, y === 0 ? 'stone' : 'dirt');
                            }
                            const checker = (dx + dz) % 2 === 0;
                            let floorBlock = 'white_concrete';
                            if (!checker) {
                                floorBlock = isGirls ? 'pink' : (isBoys ? 'neon_cyan' : 'white_concrete');
                            }
                            putAt(dx, baseY, dz, floorBlock);

                            for (let dy = 1; dy <= H + 2; dy++) {
                                clearAt(dx, baseY + dy, dz);
                            }
                        }
                    }

                    // 2. Наружные стены с колоннами, цоколем и большими окнами
                    for (let dx = 0; dx < W; dx++) {
                        for (let dz = 0; dz < D; dz++) {
                            const isEdge = dx === 0 || dx === W - 1 || dz === 0 || dz === D - 1;
                            const isMidWall = dx === 7;
                            const isGirls = dx < 7;
                            const isBoys = dx > 7;
                            const accent = isGirls ? 'neon_pink' : (isBoys ? 'neon_cyan' : 'white_concrete');
                            const isCorner = (dx === 0 || dx === W - 1 || dx === 7) && (dz === 0 || dz === D - 1);

                            if (isEdge || isMidWall) {
                                for (let dy = 1; dy < H; dy++) {
                                    if (dz === 0 && (dx === 3 || dx === 4 || dx === 10 || dx === 11) && dy <= 3) {
                                        continue;
                                    }
                                    const isSideWin = (dx === 0 || dx === W - 1) && (dz === 2 || dz === 4 || dz === 6 || dz === 8) && (dy === 2 || dy === 3);
                                    const isBackWin = dz === D - 1 && (dx === 2 || dx === 4 || dx === 10 || dx === 12) && (dy === 2 || dy === 3);
                                    const isFrontWin = dz === 0 && (dx === 1 || dx === 6 || dx === 8 || dx === 13) && (dy === 2 || dy === 3);

                                    let wallBlock = 'white_concrete';
                                    if (isCorner) {
                                        wallBlock = dy === 3 ? accent : 'white_concrete';
                                    } else if (dy === 1 && isEdge) {
                                        wallBlock = 'white_concrete';
                                    } else if (dy === H - 1) {
                                        wallBlock = accent;
                                    } else if (isSideWin || isBackWin || isFrontWin) {
                                        wallBlock = 'glass';
                                    }
                                    putAt(dx, baseY + dy, dz, wallBlock);
                                }
                            }
                        }
                    }

                    // 3. Входные арки, козырьки с подсветкой и неоновые вывески над входами
                    const buildPorch = (cx0, accent) => {
                        for (let dx = cx0 - 1; dx <= cx0 + 2; dx++) {
                            for (let dz = -2; dz <= -1; dz++) {
                                const isSide = dx === cx0 - 1 || dx === cx0 + 2;
                                const isFront = dz === -2;
                                putAt(dx, baseY + 4, dz, (isSide || isFront) ? accent : 'lamp');
                            }
                        }
                        for (let dy = 1; dy <= 3; dy++) {
                            putAt(cx0 - 1, baseY + dy, -1, dy === 2 ? accent : 'white_concrete');
                            putAt(cx0 + 2, baseY + dy, -1, dy === 2 ? accent : 'white_concrete');
                        }
                        putAt(cx0, baseY + 4, 0, accent);
                        putAt(cx0 + 1, baseY + 4, 0, accent);
                    };
                    buildPorch(3, 'neon_pink');
                    buildPorch(10, 'neon_cyan');

                    // 4. Высокие кабинки с туалетами вдоль задней стены (dz: 7..9)
                    const buildStall = (startDx, accentBlock) => {
                        for (let dz = 7; dz <= 9; dz++) {
                            putAt(startDx, baseY + 1, dz, accentBlock);
                            putAt(startDx, baseY + 2, dz, 'white_concrete');
                            putAt(startDx, baseY + 3, dz, 'white_concrete');
                        }
                        putAt(startDx + 1, baseY + 1, 7, 'door');
                        putAt(startDx + 1, baseY + 3, 7, 'white_concrete');
                        putAt(startDx + 1, baseY + 1, 9, 'toilet');
                    };
                    buildStall(1, 'pink');
                    buildStall(3, 'pink');
                    buildStall(5, 'pink');
                    buildStall(8, 'neon_cyan');
                    buildStall(10, 'neon_cyan');
                    buildStall(12, 'neon_cyan');

                    // 5. Раковины и зеркала у боковых стен
                    for (let dz = 2; dz <= 4; dz++) {
                        putAt(1, baseY + 1, dz, 'white_concrete');
                        putAt(0, baseY + 2, dz, 'glass');
                        putAt(13, baseY + 1, dz, 'white_concrete');
                        putAt(14, baseY + 2, dz, 'glass');
                    }

                    // 6. Двухуровневая крыша с выступающим карнизом, неоновой окантовкой и световым фонарём
                    for (let dx = -1; dx <= W; dx++) {
                        for (let dz = -1; dz <= D; dz++) {
                            const isOuterEave = dx === -1 || dx === W || dz === -1 || dz === D;
                            const isGirls = dx < 7;
                            const isBoys = dx > 7;
                            const isSkylight = (dx === 3 || dx === 11) && (dz === 3 || dz === 6);
                            let roofBlock = 'white_concrete';
                            if (isOuterEave) {
                                roofBlock = 'white_concrete';
                            } else if (dx === 0 || dx === W - 1 || dz === 0 || dz === D - 1) {
                                roofBlock = isGirls ? 'neon_pink' : (isBoys ? 'neon_cyan' : 'white_concrete');
                            } else if (isSkylight) {
                                roofBlock = 'lamp';
                            }
                            putAt(dx, baseY + H, dz, roofBlock);
                        }
                    }
                    for (let dx = 2; dx <= W - 3; dx++) {
                        for (let dz = 2; dz <= D - 3; dz++) {
                            const isRim = dx === 2 || dx === W - 3 || dz === 2 || dz === D - 3;
                            const isGirls = dx < 7;
                            const isBoys = dx > 7;
                            let topBlock = 'glass';
                            if (isRim) {
                                topBlock = isGirls ? 'neon_pink' : (isBoys ? 'neon_cyan' : 'white_concrete');
                            } else if (dx === 7) {
                                topBlock = 'white_concrete';
                            }
                            putAt(dx, baseY + H + 1, dz, topBlock);
                        }
                    }
                    putAt(3, baseY + 5, 2, 'lamp');
                    putAt(11, baseY + 5, 2, 'lamp');
                    ctx.blendStructureTerrain(cx, cz, centerX, centerZ, 8, 7, baseY, 6);
                }

                ctx.tryGenerateClubDungeon = function tryGenerateClubDungeon(cx, cz, startX, startZ) {
                    // В каждом макро-блоке 4x4 чанков ставим клуб в свободном углу (3,3), чтобы не пересекался с туалетами
                    const gx = Math.floor(cx / 4);
                    const gz = Math.floor(cz / 4);
                    if (cx !== gx * 4 + 3 || cz !== gz * 4 + 3) return;
                    const clubHash = Math.abs((gx * 297121507) ^ (gz * 83492791) ^ ctx.getWorldSeed()) % 10;
                    if (clubHash > 4) return; // ~50% макро-блоков

                    const centerX = startX + 8;
                    const centerZ = startZ + 8;
                    if (Math.hypot(centerX, centerZ) < 34) return;
                    if (Math.abs(centerX) > ctx.WORLD_HALF - 20 || Math.abs(centerZ) > ctx.WORLD_HALF - 20) return;
                    if (ctx.isNearBurgerKing(centerX, centerZ, 13, 12)) return;
                    if (!ctx.canPlaceStructure(centerX, centerZ, 13, 12, 8)) return;
                    const baseY = ctx.getStructureBaseY(centerX, centerZ, 12, 10);
                    ctx.registerStructure(centerX, centerZ, 13, 12, 'Клуб', baseY + 1);

                    const rot = Math.abs((cx * 19349663) ^ (cz * 73856093)) % 4;
                    const W = 23; // dx: 0..22
                    const D = 19; // dz: 0..18
                    const H = 8;  // dy: 1..7 внутри, крыша на baseY + 8
                    const toWorld = (dx, dz) => {
                        const lx = dx - 11;
                        const lz = dz - 9;
                        if (rot === 0) return [centerX + lx, centerZ + lz];
                        if (rot === 1) return [centerX - lz, centerZ + lx];
                        if (rot === 2) return [centerX - lx, centerZ - lz];
                        return [centerX + lz, centerZ - lx];
                    };
                    const putAt = (dx, y, dz, type, facingOffset = 0) => {
                        const [wx, wz] = toWorld(dx, dz);
                        if (Math.abs(wx) > ctx.WORLD_HALF || Math.abs(wz) > ctx.WORLD_HALF) return;
                        if (ctx.protectedStructureCols) ctx.protectedStructureCols.add(`${wx},${wz}`);
                        const k = ctx.keyOf(wx, y, wz);
                        if (ctx.offlineBlockChanges && ctx.offlineBlockChanges.has(k)) return;
                        ctx.indexWorldBlock(wx, y, wz, type);
                        if (ctx.blockRotations && !ctx.blockRotations.has(k)) {
                            if (type === 'door') ctx.blockRotations.set(k, (rot + facingOffset) % 4);
                            else if (type === 'toilet') ctx.blockRotations.set(k, (2 + rot + facingOffset) % 4);
                        }
                        const ncx = Math.floor(wx / ctx.CHUNK_SIZE), ncz = Math.floor(wz / ctx.CHUNK_SIZE);
                        if ((ncx !== cx || ncz !== cz) && ctx.chunkInstanceGroups && ctx.chunkInstanceGroups.has(`${ncx},${ncz}`)) {
                            ctx.scheduleSingleChunkRebuild(ncx, ncz);
                        }
                    };
                    const clearAt = (dx, y, dz) => {
                        const [wx, wz] = toWorld(dx, dz);
                        if (ctx.protectedStructureCols) ctx.protectedStructureCols.add(`${wx},${wz}`);
                        const k = ctx.keyOf(wx, y, wz);
                        if (ctx.offlineBlockChanges && ctx.offlineBlockChanges.has(k)) return;
                        ctx.worldMap.delete(k);
                        if (ctx.unindexWorldBlock) ctx.unindexWorldBlock(wx, y, wz);
                    };

                    // 0. Входная VIP-дорожка со столбиками и неоновой подсветкой
                    for (let dx = 8; dx <= 14; dx++) {
                        for (let dz = -4; dz <= -1; dz++) {
                            for (let y = 0; y < baseY; y++) putAt(dx, y, dz, y === 0 ? 'stone' : 'dirt');
                            for (let dy = 1; dy <= H + 2; dy++) clearAt(dx, baseY + dy, dz);
                            const isCarpet = dx >= 10 && dx <= 12;
                            putAt(dx, baseY, dz, isCarpet ? 'pink' : 'black_concrete');
                            if ((dx === 9 || dx === 13) && (dz === -3 || dz === -1)) {
                                putAt(dx, baseY + 1, dz, 'neon_pink');
                                if (dz === -3) putAt(dx, baseY + 2, dz, 'lamp');
                            }
                        }
                    }

                    // 1. Фундамент, чёрный пол с неоновым танцполом и расчистка внутри
                    for (let dx = 0; dx < W; dx++) {
                        for (let dz = 0; dz < D; dz++) {
                            for (let y = 0; y < baseY; y++) putAt(dx, y, dz, y === 0 ? 'stone' : 'dirt');
                            const isFloorBorder = (dx === 2 || dx === W - 3 || dz === 2 || dz === D - 3) && dx >= 2 && dx <= W - 3 && dz >= 2 && dz <= D - 3;
                            const isDanceGrid = dx >= 6 && dx <= 16 && dz >= 4 && dz <= 14 && (dx === 6 || dx === 16 || dz === 4 || dz === 14);
                            let floorBlock = 'black_concrete';
                            if (isFloorBorder) floorBlock = ((dx + dz) % 2 === 0) ? 'neon_cyan' : 'black_concrete';
                            else if (isDanceGrid) floorBlock = ((dx + dz) % 2 === 0) ? 'neon_pink' : 'black_concrete';
                            putAt(dx, baseY, dz, floorBlock);
                            for (let dy = 1; dy <= H + 1; dy++) clearAt(dx, baseY + dy, dz);
                        }
                    }

                    // 2. Чёрные стены БЕЗ ОКОН, внутри с объёмными неоновыми узорами
                    for (let dx = 0; dx < W; dx++) {
                        for (let dz = 0; dz < D; dz++) {
                            const isOuter = dx === 0 || dx === W - 1 || dz === 0 || dz === D - 1;
                            if (!isOuter) continue;
                            for (let dy = 1; dy < H; dy++) {
                                if (dz === 0 && dx >= 10 && dx <= 12 && dy <= 3) continue;
                                putAt(dx, baseY + dy, dz, 'black_concrete');
                            }
                        }
                    }
                    // Рельефные чёрные колонны снаружи на углах и у входа
                    [0, 9, 13, W - 1].forEach((cx0) => {
                        for (let dy = 1; dy <= H; dy++) {
                            putAt(cx0, baseY + dy, -1, dy === 4 ? 'neon_cyan' : 'black_concrete');
                        }
                    });
                    // Внутренние неоновые узоры по всем стенам (горизонтальные пояса + вертикальные колонны)
                    for (let dx = 1; dx <= W - 2; dx++) {
                        const isCol = dx % 3 === 0;
                        const colMat = (dx % 2 === 0) ? 'neon_pink' : 'neon_cyan';
                        if (isCol) {
                            for (let dy = 2; dy <= H - 2; dy++) {
                                putAt(dx, baseY + dy, D - 2, colMat);
                                if (dx < 9 || dx > 13) putAt(dx, baseY + dy, 1, colMat);
                            }
                        }
                        putAt(dx, baseY + H - 2, D - 2, (dx % 2 === 0) ? 'neon_cyan' : 'neon_pink');
                        if (dx < 9 || dx > 13) putAt(dx, baseY + H - 2, 1, (dx % 2 === 0) ? 'neon_pink' : 'neon_cyan');
                    }
                    for (let dz = 2; dz <= D - 3; dz++) {
                        const isCol = dz % 3 === 0;
                        const colMat = (dz % 2 === 0) ? 'neon_cyan' : 'neon_pink';
                        if (isCol) {
                            for (let dy = 2; dy <= H - 2; dy++) {
                                putAt(1, baseY + dy, dz, colMat);
                                putAt(W - 2, baseY + dy, dz, colMat);
                            }
                        }
                        putAt(1, baseY + H - 2, dz, (dz % 2 === 0) ? 'neon_pink' : 'neon_cyan');
                        putAt(W - 2, baseY + H - 2, dz, (dz % 2 === 0) ? 'neon_cyan' : 'neon_pink');
                    }

                    // 3. Козырёк и неоновая вывеска снаружи над входом
                    for (let dx = 9; dx <= 13; dx++) {
                        for (let dz = -2; dz <= -1; dz++) {
                            putAt(dx, baseY + 4, dz, (dx === 9 || dx === 13 || dz === -2) ? 'neon_pink' : 'lamp');
                        }
                        putAt(dx, baseY + 5, 0, (dx % 2 === 0) ? 'neon_cyan' : 'neon_pink');
                    }

                    // 4. Огромный центральный VIP-стол (dx: 9..13, dz: 7..11), сиденья-туалеты вокруг и белая палка (Стержень Энда) до потолка!
                    for (let dx = 9; dx <= 13; dx++) {
                        for (let dz = 7; dz <= 11; dz++) {
                            const isRim = dx === 9 || dx === 13 || dz === 7 || dz === 11;
                            putAt(dx, baseY + 1, dz, isRim ? 'neon_pink' : 'black_concrete');
                            if (isRim && (dx === 9 || dx === 13) && (dz === 7 || dz === 11)) {
                                putAt(dx, baseY + 2, dz, 'lamp');
                            }
                        }
                    }
                    // Сиденья вокруг стола — унитазы (toilet), повёрнутые лицом к столу!
                    [9, 11, 13].forEach((sx) => {
                        putAt(sx, baseY + 1, 5, 'toilet', 2);  // со стороны -Z смотрят на +Z (к столу)
                        putAt(sx, baseY + 1, 13, 'toilet', 0); // со стороны +Z смотрят на -Z (к столу)
                    });
                    [7, 9, 11].forEach((sz) => {
                        putAt(7, baseY + 1, sz, 'toilet', 3);  // развёрнуты на 180°
                        putAt(15, baseY + 1, sz, 'toilet', 1); // развёрнуты на 180°
                    });
                    // Белая палка (Стержень Энда) в самом центре стола до потолка (dy = 2..7)
                    for (let dy = 2; dy <= H - 1; dy++) {
                        putAt(11, baseY + dy, 9, 'end_rod');
                    }

                    // 5. Большая барная стойка слева (dx: 2..7, dz: 13..17) с напитками, полками и сиденьями-туалетами
                    for (let dx = 2; dx <= 7; dx++) {
                        putAt(dx, baseY + 1, 14, 'black_concrete');
                        putAt(dx, baseY + 2, 14, 'neon_cyan');
                        // Сиденья-туалеты у бара, смотрят к барной стойке
                        if (dx % 2 === 0) putAt(dx, baseY + 1, 12, 'toilet', 2);
                        // Задняя стенка бара с полками и подсветкой
                        putAt(dx, baseY + 1, 17, 'bookshelf');
                        putAt(dx, baseY + 2, 17, 'bookshelf');
                        if (dx % 2 === 1) putAt(dx, baseY + 3, 17, 'lamp');
                    }
                    putAt(2, baseY + 1, 15, 'black_concrete');
                    putAt(2, baseY + 2, 15, 'neon_cyan');
                    putAt(3, baseY + 3, 14, 'brewing_stand');
                    putAt(5, baseY + 3, 14, 'brewing_stand');
                    putAt(7, baseY + 3, 14, 'brewing_stand');

                    // 6. DJ-подиум, колонки и проигрыватель (jukebox) (dx: 2..6, dz: 2..5)
                    for (let dx = 2; dx <= 6; dx++) {
                        for (let dz = 2; dz <= 4; dz++) {
                            putAt(dx, baseY + 1, dz, (dx === 2 || dx === 6 || dz === 4) ? 'neon_pink' : 'black_concrete');
                        }
                    }
                    // Колонки по бокам DJ-пульта
                    putAt(2, baseY + 2, 3, 'black_concrete'); putAt(2, baseY + 3, 3, 'neon_cyan');
                    putAt(6, baseY + 2, 3, 'black_concrete'); putAt(6, baseY + 3, 3, 'neon_cyan');
                    putAt(4, baseY + 2, 3, 'jukebox');

                    // 7. Детализированные туалеты в правом дальнем углу клуба (dx: 16..21, dz: 13..17)
                    [16, 18, 20].forEach((tx) => {
                        for (let dz = 14; dz <= 17; dz++) {
                            putAt(tx, baseY + 1, dz, 'black_concrete');
                            putAt(tx, baseY + 2, dz, 'neon_pink');
                            putAt(tx, baseY + 3, dz, 'black_concrete');
                        }
                        if (tx < 20) {
                            putAt(tx + 1, baseY + 1, 14, 'door');
                            putAt(tx + 1, baseY + 3, 14, 'black_concrete');
                            putAt(tx + 1, baseY + 1, 16, 'toilet', 0);
                        }
                    });
                    // Раковина и зеркало перед туалетами
                    putAt(21, baseY + 1, 11, 'white_concrete');
                    putAt(21, baseY + 2, 11, 'glass');

                    // 8. Чёрная крыша с неоновой окантовкой и яркой подсветкой под потолком
                    for (let dx = 0; dx < W; dx++) {
                        for (let dz = 0; dz < D; dz++) {
                            const isBorder = dx === 0 || dx === W - 1 || dz === 0 || dz === D - 1;
                            const isLight = (dx === 4 || dx === 11 || dx === 18) && (dz === 4 || dz === 9 || dz === 14);
                            putAt(dx, baseY + H, dz, isBorder ? 'neon_cyan' : 'black_concrete');
                            if (isLight && !(dx === 11 && dz === 9)) {
                                putAt(dx, baseY + H - 1, dz, 'lamp');
                            }
                        }
                    }
                    ctx.blendStructureTerrain(cx, cz, centerX, centerZ, 13, 13, baseY, 7);
                }

                const isPassableForEntity = (t) => !t || t === 'snow' || t === 'leaves' || t === 'sakura_leaves' || t === 'torch';

                ctx.getSurfaceY = function getSurfaceY(x, z) {
                    const bx = Math.round(x);
                    const bz = Math.round(z);
                    let blockY = 3.5;
                    for (let y = 24; y >= 1; y--) {
                        const t = ctx.worldMap.get(ctx.keyOf(bx, y, bz));
                        if (!isPassableForEntity(t)) { blockY = y + 0.5; break; }
                    }
                    const bkY = ctx.getBurgerKingSurfaceY ? ctx.getBurgerKingSurfaceY(x, z, 30) : null;
                    return (bkY !== null && bkY > blockY) ? bkY : blockY;
                }

                // Локальный поиск опоры: ищет пол не выше currentY + maxStep с запасом по высоте,
                // чтобы персонажи внутри зданий не телепортировались на крышу и поднимались макс. на 1 блок.
                ctx.getStepSurfaceY = function getStepSurfaceY(x, z, currentY, maxStep = 1.0) {
                    if (typeof currentY !== 'number' || !Number.isFinite(currentY)) {
                        return ctx.getSurfaceY(x, z);
                    }
                    const bx = Math.round(x);
                    const bz = Math.round(z);
                    const maxBlockY = Math.min(24, Math.floor(currentY + maxStep - 0.5 + 0.05));
                    let blockY = null;
                    for (let y = maxBlockY; y >= 1; y--) {
                        const t = ctx.worldMap.get(ctx.keyOf(bx, y, bz));
                        if (isPassableForEntity(t)) continue;
                        const above1 = ctx.worldMap.get(ctx.keyOf(bx, y + 1, bz));
                        const above2 = ctx.worldMap.get(ctx.keyOf(bx, y + 2, bz));
                        if (isPassableForEntity(above1) && isPassableForEntity(above2)) {
                            blockY = y + 0.5;
                            break;
                        }
                    }
                    const bkY = ctx.getBurgerKingSurfaceY ? ctx.getBurgerKingSurfaceY(x, z, currentY + maxStep + 0.05) : null;
                    if (bkY !== null && (blockY === null || bkY > blockY)) return bkY;
                    return blockY;
                }

                ctx.generateChunk = function generateChunk(cx, cz) {
                    const cKey = `${cx},${cz}`;
                    if (ctx.generatedChunks.has(cKey)) return false;
                    ctx.generatedChunks.add(cKey);

                    const startX = cx * ctx.CHUNK_SIZE;
                    const startZ = cz * ctx.CHUNK_SIZE;
                    for (let x = startX; x < startX + ctx.CHUNK_SIZE; x++) {
                        for (let z = startZ; z < startZ + ctx.CHUNK_SIZE; z++) {
                            if (Math.abs(x) > ctx.WORLD_HALF || Math.abs(z) > ctx.WORLD_HALF) continue;
                            if (ctx.protectedStructureCols && ctx.protectedStructureCols.has(`${x},${z}`)) continue;
                            const topY = ctx.getTerrainHeight(x, z);
                            const biome = ctx.getBiomeAt(x, z);
                            const setIfEmpty = (bx, by, bz, bt) => {
                                const bk = ctx.keyOf(bx, by, bz);
                                if (!ctx.worldMap.has(bk) && (!ctx.offlineBlockChanges || !ctx.offlineBlockChanges.has(bk))) {
                                    ctx.indexWorldBlock(bx, by, bz, bt);
                                }
                            };
                            setIfEmpty(x, 0, z, 'stone');
                            for (let y = 1; y < topY; y++) {
                                setIfEmpty(x, y, z, y < topY - 1 ? 'stone' : 'dirt');
                            }
                            const isBeach = false;
                            let surfaceBlock = 'grass';
                            if (biome === 'stone_hills') {
                                surfaceBlock = ((x * 31 + z * 17) & 3) === 0 ? 'obsidian' : 'stone';
                            } else if (biome === 'sakura') {
                                surfaceBlock = 'sakura_grass';
                            }
                            setIfEmpty(x, topY, z, surfaceBlock);

                            // В горных местах (каменные холмы / высокие скалы) торчат жилы золотой руды по 1-2 блока (добываются только динамитом)
                            if (biome === 'stone_hills' || (topY >= 9 && (surfaceBlock === 'stone' || surfaceBlock === 'obsidian'))) {
                                const oreHash = Math.abs((x * 19349663) ^ (z * 83492791) ^ ctx.getWorldSeed()) % 29;
                                if (oreHash === 5) {
                                    ctx.indexWorldBlock(x, topY, z, 'gold_ore');
                                    if ((oreHash + x + z) % 2 === 0 && !(ctx.protectedStructureCols && ctx.protectedStructureCols.has(`${x + 1},${z}`))) {
                                        ctx.indexWorldBlock(x + 1, topY, z, 'gold_ore');
                                    }
                                }
                            }

                            const herbHash = Math.abs((x * 83492791) ^ (z * 297121507)) % (biome === 'forest' || biome === 'sakura' ? 2803 : 4211);
                            if (herbHash === 19 && Math.hypot(x, z) > 12 && !isBeach && biome !== 'snow' && biome !== 'stone_hills') {
                                setIfEmpty(x, topY + 1, z, 'herb_plant');
                            }

                            const treeMod = biome === 'forest' ? 79 : (biome === 'sakura' ? 109 : (biome === 'snow' ? 149 : (biome === 'stone_hills' ? 389 : 197)));
                            const hash = Math.abs((x * 73856093) ^ (z * 19349663)) % treeMod;
                            const hasTree = (hash === 7 && Math.hypot(x, z) > 10 && !isBeach && biome !== 'stone_hills');

                            // Плавный переход рельефа: ставим полублоки со всех 8 сторон у подножия подъёмов (включая углы и крутые склоны)
                            if (!hasTree) {
                                let hasHigherNeighbor = false;
                                for (let ox = -1; ox <= 1 && !hasHigherNeighbor; ox++) {
                                    for (let oz = -1; oz <= 1; oz++) {
                                        if (ox === 0 && oz === 0) continue;
                                        if (ctx.getTerrainHeight(x + ox, z + oz) >= topY + 1) {
                                            hasHigherNeighbor = true;
                                            break;
                                        }
                                    }
                                }
                                if (hasHigherNeighbor) {
                                    const transitionSlab = biome === 'sakura'
                                        ? 'sakura_grass_slab'
                                        : (biome === 'stone_hills' ? 'stone_slab' : 'grass_slab');
                                    setIfEmpty(x, topY + 1, z, transitionSlab);
                                }
                            }

                            // Процедурные деревья в открытом мире с учётом биома (до снега, чтобы снег не мешал стволам)
                            if (hasTree) {
                                const leafBlock = biome === 'sakura' ? 'sakura_leaves' : 'leaves';
                                for (let ty = topY + 1; ty <= topY + 4; ty++) {
                                    setIfEmpty(x, ty, z, 'wood');
                                }
                                for (let lx = x - 2; lx <= x + 2; lx++) {
                                    for (let lz = z - 2; lz <= z + 2; lz++) {
                                        for (let ly = topY + 4; ly <= topY + 6; ly++) {
                                            if (Math.abs(lx - x) + Math.abs(lz - z) + (ly - (topY + 4)) <= 3) {
                                                if (!(lx === x && lz === z && ly === topY + 4)) {
                                                    if (ctx.protectedStructureCols && ctx.protectedStructureCols.has(`${lx},${lz}`)) continue;
                                                    setIfEmpty(lx, ly, lz, leafBlock);
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            // Снежный покров в зимнем биоме (тонкий слой только там, где нет дерева/травы/полублока)
                            if (biome === 'snow' && !isBeach && !hasTree) {
                                setIfEmpty(x, topY + 1, z, 'snow');
                            }
                        }
                    }
                    // Генерация данжей: сначала Бургер Кинг (приоритет), затем ларёк с травой, клуб и туалеты
                    ctx.tryGenerateBurgerKingDungeon(cx, cz, startX, startZ);
                    ctx.tryGenerateHerbStall(cx, cz, startX, startZ);
                    ctx.tryGenerateClubDungeon(cx, cz, startX, startZ);
                    ctx.tryGenerateToiletDungeon(cx, cz, startX, startZ);
                    return true;
                }

                ctx.herbStalls = [];
                ctx.countInventoryItem = (itemId) => {
                    let total = 0;
                    if (ctx.hotbar && ctx.hotbarCounts) {
                        for (let i = 0; i < ctx.hotbar.length; i++) {
                            if (ctx.hotbar[i] === itemId) total += (ctx.hotbarCounts[i] || 0);
                        }
                    }
                    if (ctx.invStorage) {
                        for (let i = 0; i < ctx.invStorage.length; i++) {
                            const e = ctx.invStorage[i];
                            if (e && e.id === itemId) total += (e.count || 0);
                        }
                    }
                    return total;
                };
                ctx.consumeInventoryItem = (itemId, amount) => {
                    let left = amount;
                    if (ctx.hotbar && ctx.hotbarCounts) {
                        for (let i = 0; i < ctx.hotbar.length && left > 0; i++) {
                            if (ctx.hotbar[i] === itemId && ctx.hotbarCounts[i] > 0) {
                                const take = Math.min(left, ctx.hotbarCounts[i]);
                                ctx.hotbarCounts[i] -= take;
                                left -= take;
                                if (ctx.hotbarCounts[i] <= 0) ctx.hotbar[i] = null;
                            }
                        }
                    }
                    if (ctx.invStorage) {
                        for (let i = 0; i < ctx.invStorage.length && left > 0; i++) {
                            const e = ctx.invStorage[i];
                            if (e && e.id === itemId && e.count > 0) {
                                const take = Math.min(left, e.count);
                                e.count -= take;
                                left -= take;
                                if (e.count <= 0) ctx.invStorage[i] = null;
                            }
                        }
                    }
                    ctx.renderHotbar?.();
                    ctx.renderInvStorage?.();
                    return left === 0;
                };
                ctx.getNearbyHerbStall = (maxDist = 4.6) => {
                    if (!ctx.player || !ctx.player.pos || !ctx.herbStalls.length) return null;
                    let best = null, bestD = maxDist;
                    for (let i = 0; i < ctx.herbStalls.length; i++) {
                        const s = ctx.herbStalls[i];
                        const d = Math.hypot(ctx.player.pos.x - s.cx, ctx.player.pos.z - s.cz);
                        if (d < bestD && Math.abs(ctx.player.pos.y - s.y) < 4) {
                            bestD = d;
                            best = s;
                        }
                    }
                    return best;
                };
                window.talkToHerbDealer = () => {
                    const stall = ctx.getNearbyHerbStall();
                    if (!stall) return false;
                    const goldCount = ctx.countInventoryItem('gold_ore');
                    if (goldCount >= 5) {
                        ctx.showToast?.('🧔 Мужик: «Накопил? Жми [H], продам 1 порошок за 5 золотой руды!»');
                    } else {
                        ctx.showToast?.(`🧔 Мужик: «Продам траву по секрету, но только за 5 блоков золотой руды! (У тебя ${goldCount}/5, ищи в горах и взрывай динамитом)»`);
                    }
                    return true;
                };
                window.buyFromHerbDealer = () => {
                    const stall = ctx.getNearbyHerbStall();
                    if (!stall) return false;
                    const goldCount = ctx.countInventoryItem('gold_ore');
                    if (goldCount < 5) {
                        ctx.showToast?.(`🧔 Мужик: «Мало руды! Надо 5 золотой руды (сейчас ${goldCount}/5).»`);
                        return true;
                    }
                    if (ctx.consumeInventoryItem('gold_ore', 5)) {
                        ctx.addItemToInventory?.('white_powder', 1);
                        ctx.showToast?.('🤝 Куплено: 1× Белый порошок за 5 золотой руды!');
                    }
                    return true;
                };
                ctx.tryGenerateHerbStall = function tryGenerateHerbStall(cx, cz, startX, startZ) {
                    const gx = Math.floor(cx / 4);
                    const gz = Math.floor(cz / 4);
                    if (cx !== gx * 4 + 2 || cz !== gz * 4 + 2) return;
                    const stHash = Math.abs((gx * 32452843) ^ (gz * 49979687) ^ ctx.getWorldSeed()) % 5;
                    if (stHash > 1) return;
                    const centerX = startX + 8;
                    const centerZ = startZ + 8;
                    if (Math.hypot(centerX, centerZ) < 26) return;
                    if (Math.abs(centerX) > ctx.WORLD_HALF - 16 || Math.abs(centerZ) > ctx.WORLD_HALF - 16) return;
                    if (!ctx.canPlaceStructure(centerX, centerZ, 4, 4, 6)) return;
                    const baseY = Math.max(3, ctx.getTerrainHeight(centerX, centerZ));
                    ctx.registerStructure(centerX, centerZ, 3, 3, 'Ларёк с травой', baseY + 1);
                    const putAt = (dx, y, dz, bt) => {
                        const wx = centerX + dx, wz = centerZ + dz;
                        if (ctx.protectedStructureCols) ctx.protectedStructureCols.add(`${wx},${wz}`);
                        ctx.indexWorldBlock(wx, y, wz, bt);
                    };
                    for (let dx = -2; dx <= 2; dx++) {
                        for (let dz = -2; dz <= 2; dz++) {
                            for (let y = baseY - 2; y <= baseY; y++) putAt(dx, y, dz, y === baseY ? 'planks' : 'dirt');
                            for (let y = baseY + 1; y <= baseY + 5; y++) ctx.unindexWorldBlock(centerX + dx, y, centerZ + dz);
                        }
                    }
                    // Стойка, столбы, навес и колонка
                    for (let dx = -2; dx <= 2; dx++) {
                        putAt(dx, baseY + 1, 2, 'planks'); // прилавок спереди
                        putAt(dx, baseY + 1, -2, 'wood'); // задняя стенка
                        putAt(dx, baseY + 2, -2, 'planks');
                        putAt(dx, baseY + 3, -2, 'planks');
                    }
                    [[-2, 2], [2, 2], [-2, -2], [2, -2]].forEach(([px, pz]) => {
                        putAt(px, baseY + 1, pz, 'wood');
                        putAt(px, baseY + 2, pz, 'wood');
                        putAt(px, baseY + 3, pz, 'wood');
                    });
                    for (let dx = -2; dx <= 2; dx++) {
                        for (let dz = -2; dz <= 2; dz++) {
                            putAt(dx, baseY + 4, dz, (dx + dz) % 2 === 0 ? 'pink' : 'white_concrete');
                        }
                    }
                    putAt(0, baseY + 3, 2, 'lamp');
                    putAt(-1, baseY + 2, 2, 'herb_plant');
                    putAt(2, baseY + 1, 1, 'jukebox'); // колонка рядом с ларьком
                    // Спавн мужика-продавца за прилавком
                    if (typeof ctx.buildHumanoidRig === 'function' && ctx.scene) {
                        const rig = ctx.buildHumanoidRig({
                            silhouette: 'male',
                            outfit: 'hoodie',
                            skinColor: '#e0b394',
                            shirtColor: '#1e293b',
                            pantsColor: '#0f172a',
                            hairColor: '#1f2937'
                        });
                        rig.root.position.set(centerX, baseY + 0.5, centerZ + 0.8);
                        ctx.scene.add(rig.root);
                    }
                    if (!ctx.herbStalls.some((s) => s.cx === centerX && s.cz === centerZ)) {
                        ctx.herbStalls.push({
                            cx: centerX,
                            y: baseY + 1,
                            cz: centerZ,
                            speakerX: centerX + 2,
                            speakerY: baseY + 1,
                            speakerZ: centerZ + 1
                        });
                    }
                };

                ctx.tryGenerateBurgerKingDungeon = function tryGenerateBurgerKingDungeon(cx, cz, startX, startZ) {
                    // В каждом макро-блоке 6x6 чанков ставим Бургер Кинг в углу (1,1) с редким шансом 5%
                    const gx = Math.floor(cx / 6);
                    const gz = Math.floor(cz / 6);
                    if (cx !== gx * 6 + 1 || cz !== gz * 6 + 1) return;
                    const bkHash = Math.abs((gx * 486187739) ^ (gz * 1610612741) ^ ctx.getWorldSeed()) % 20;
                    if (bkHash !== 0) return; // 5% шанс

                    const centerX = startX + 8;
                    const centerZ = startZ + 8;
                    if (Math.hypot(centerX, centerZ) < 36) return;
                    if (Math.abs(centerX) > ctx.WORLD_HALF - 38 || Math.abs(centerZ) > ctx.WORLD_HALF - 38) return;
                    if (!ctx.canPlaceStructure(centerX, centerZ, 28, 24, 10)) return;
                    // Берём максимальную высоту рельефа по пятну застройки, чтобы данж был НАД землёй
                    const baseY = ctx.getStructureBaseY(centerX, centerZ, 28, 24);
                    ctx.registerStructure(centerX, centerZ, 28, 24, 'Бургер Кинг', baseY + 1);

                    const W = 29; // dx: 0..28
                    const D = 25; // dz: 0..24
                    const H = 9;  // dy: 1..9
                    const toWorld = (dx, dz) => [centerX + (dx - 14), centerZ + (dz - 12)];
                    const putAt = (dx, y, dz, type, rotVal = null) => {
                        const [wx, wz] = toWorld(dx, dz);
                        if (Math.abs(wx) > ctx.WORLD_HALF || Math.abs(wz) > ctx.WORLD_HALF) return;
                        if (ctx.protectedStructureCols) ctx.protectedStructureCols.add(`${wx},${wz}`);
                        const k = ctx.keyOf(wx, y, wz);
                        if (ctx.offlineBlockChanges && ctx.offlineBlockChanges.has(k)) return;
                        ctx.indexWorldBlock(wx, y, wz, type);
                        if (ctx.blockRotations && rotVal !== null && !ctx.blockRotations.has(k)) {
                            ctx.blockRotations.set(k, rotVal);
                        }
                        const ncx = Math.floor(wx / ctx.CHUNK_SIZE), ncz = Math.floor(wz / ctx.CHUNK_SIZE);
                        if ((ncx !== cx || ncz !== cz) && ctx.chunkInstanceGroups && ctx.chunkInstanceGroups.has(`${ncx},${ncz}`)) {
                            ctx.scheduleSingleChunkRebuild(ncx, ncz);
                        }
                    };
                    const clearAt = (dx, y, dz) => {
                        const [wx, wz] = toWorld(dx, dz);
                        if (ctx.protectedStructureCols) ctx.protectedStructureCols.add(`${wx},${wz}`);
                        const k = ctx.keyOf(wx, y, wz);
                        if (ctx.offlineBlockChanges && ctx.offlineBlockChanges.has(k)) return;
                        ctx.worldMap.delete(k);
                        if (ctx.unindexWorldBlock) ctx.unindexWorldBlock(wx, y, wz);
                    };

                    // 1. Плоская площадка-фундамент под 3D-модель Бургер Кинга и расчистка воздуха
                    const padHalfW = 28;
                    const padHalfD = 24;
                    ctx.blendStructureTerrain(cx, cz, centerX, centerZ, padHalfW, padHalfD, baseY, 10);
                    for (let px = -padHalfW; px <= padHalfW; px++) {
                        for (let pz = -padHalfD; pz <= padHalfD; pz++) {
                            const wx = centerX + px;
                            const wz = centerZ + pz;
                            if (Math.abs(wx) > ctx.WORLD_HALF || Math.abs(wz) > ctx.WORLD_HALF) continue;
                            if (ctx.protectedStructureCols) ctx.protectedStructureCols.add(`${wx},${wz}`);
                            for (let y = 0; y < baseY; y++) {
                                const k = ctx.keyOf(wx, y, wz);
                                if (!ctx.offlineBlockChanges || !ctx.offlineBlockChanges.has(k)) {
                                    ctx.indexWorldBlock(wx, y, wz, y === 0 ? 'bedrock' : 'dirt');
                                }
                            }
                            const fk = ctx.keyOf(wx, baseY, wz);
                            if (!ctx.offlineBlockChanges || !ctx.offlineBlockChanges.has(fk)) {
                                ctx.indexWorldBlock(wx, baseY, wz, 'stone');
                            }
                            for (let dy = 1; dy <= H + 12; dy++) {
                                const ak = ctx.keyOf(wx, baseY + dy, wz);
                                if (!ctx.offlineBlockChanges || !ctx.offlineBlockChanges.has(ak)) {
                                    ctx.worldMap.delete(ak);
                                    if (ctx.unindexWorldBlock) ctx.unindexWorldBlock(wx, baseY + dy, wz);
                                }
                            }
                            const ncx = Math.floor(wx / ctx.CHUNK_SIZE), ncz = Math.floor(wz / ctx.CHUNK_SIZE);
                            if ((ncx !== cx || ncz !== cz) && ctx.chunkInstanceGroups && ctx.chunkInstanceGroups.has(`${ncx},${ncz}`)) {
                                ctx.scheduleSingleChunkRebuild(ncx, ncz);
                            }
                        }
                    }

                    ctx.burgerKingSpawns = ctx.burgerKingSpawns || [];
                    if (!ctx.burgerKingSpawns.some((b) => b.x === centerX + 6 && b.z === centerZ + 2)) {
                        ctx.burgerKingSpawns.push({ x: centerX + 6, y: baseY + 0.5, z: centerZ + 2 });
                    }

                    // 2. Спавним мешированную 3D-модель Бургер Кинга с текстурами и проходами без дверей
                    if (ctx.placeBurgerKingModel) {
                        ctx.placeBurgerKingModel(centerX, baseY, centerZ);
                    }
                };

                ctx.ensureChunksAround = function ensureChunksAround(px, pz) {
                    const pcx = Math.floor(px / ctx.CHUNK_SIZE);
                    const pcz = Math.floor(pz / ctx.CHUNK_SIZE);
                    const pKeyNow = `${pcx},${pcz}`;
                    if (ctx._lastPlayerChunkKey !== pKeyNow) {
                        ctx._lastPlayerChunkKey = pKeyNow;
                        const toRemesh = [];
                        ctx.chunkInstanceGroups.forEach((chunk, key) => {
                            const [ccx, ccz] = key.split(',').map(Number);
                            const dist = Math.max(Math.abs(ccx - pcx), Math.abs(ccz - pcz));
                            const wantMerged = dist > (ctx.MESH_EXCLUDE_RADIUS ?? 1);
                            if (Boolean(chunk.isMerged) !== wantMerged) {
                                toRemesh.push({ ccx, ccz, key, wantMerged });
                            }
                        });
                        toRemesh.forEach(({ ccx, ccz, key, wantMerged }) => {
                            if (window.gameLogTag) {
                                window.gameLogTag('info', 'CHUNK', wantMerged ? `Чанк ${key} МЕШИРОВАН (ушёл дальше)` : `Чанк ${key} РАЗМЕШИРОВАН (подошёл ближе)`);
                            }
                            ctx.scheduleSingleChunkRebuild(ccx, ccz);
                        });
                    }
                    const ck = `${pcx},${pcz}`;
                    if (ck !== ctx.lastPlayerChunkKey) {
                        ctx.lastPlayerChunkKey = ck;
                        ctx.unloadChunksOutside(px, pz);
                        // Удаляем устаревшие задания, сохраняя актуальные уже сгенерированные чанки.
                        const active = [];
                        ctx.chunkLoadQueue.forEach((job) => {
                            if (Math.abs(job.cx - pcx) <= ctx.RENDER_CHUNKS_RADIUS && Math.abs(job.cz - pcz) <= ctx.RENDER_CHUNKS_RADIUS) active.push(job);
                            else ctx.queuedChunks.delete(job.key);
                        });
                        ctx.chunkLoadQueue.length = 0;
                        active.sort((a, b) => (Math.abs(a.cx - pcx) + Math.abs(a.cz - pcz)) - (Math.abs(b.cx - pcx) + Math.abs(b.cz - pcz)));
                        ctx.chunkLoadQueue.push(...active);
                        // Сначала ближние к игроку чанки, дальние добавляются постепенно.
                        const radius = ctx.RENDER_CHUNKS_RADIUS;
                        for (let ring = 0; ring <= radius; ring++) {
                            for (let dx = -radius; dx <= radius; dx++) {
                                for (let dz = -radius; dz <= radius; dz++) {
                                    if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
                                    const cx = pcx + dx, cz = pcz + dz;
                                    const key = `${cx},${cz}`;
                                    const needsGeometry = !ctx.generatedChunks.has(key) || (ctx.worldReady && !ctx.chunkInstanceGroups.has(key));
                                    if (needsGeometry && !ctx.queuedChunks.has(key)) {
                                        ctx.chunkLoadQueue.push({ cx, cz, key });
                                        ctx.queuedChunks.add(key);
                                    }
                                }
                            }
                        }
                    }
                    // По одному чанку за вызов: генерация не блокирует кадр целой областью.
                    const loadInterval = (('ontouchstart' in window) || navigator.maxTouchPoints > 0) ? 100 : 60;
                    if (performance.now() - ctx.lastChunkLoadAt < loadInterval) return;
                    const currentX = Math.floor(px / ctx.CHUNK_SIZE);
                    const currentZ = Math.floor(pz / ctx.CHUNK_SIZE);
                    while (ctx.chunkLoadQueue.length) {
                        const job = ctx.chunkLoadQueue.shift();
                        ctx.queuedChunks.delete(job.key);
                        if (Math.abs(job.cx - currentX) > ctx.RENDER_CHUNKS_RADIUS || Math.abs(job.cz - currentZ) > ctx.RENDER_CHUNKS_RADIUS) continue;
                        const generatedNow = ctx.generateChunk(job.cx, job.cz);
                        if (ctx.worldReady && (generatedNow || !ctx.chunkInstanceGroups.has(job.key))) ctx.addChunkInstances(job.cx, job.cz);
                        ctx.lastChunkLoadAt = performance.now();
                        break;
                    }
                }

                // Точечная пересборка ОДНОГО чанка вместо всего мира
                ctx._dirtySingleChunks = new Set();
                ctx._singleChunkRebuildQueued = false;
                ctx.rebuildSingleChunk = function rebuildSingleChunk(cx, cz) {
                    const key = `${cx},${cz}`;
                    const old = ctx.chunkInstanceGroups.get(key);
                    if (old) {
                        old.meshes.forEach(ctx.removeInstancedMesh);
                        if (old.keys) old.keys.forEach((bk) => ctx.blockInstanceMap.delete(bk));
                        ctx.chunkInstanceGroups.delete(key);
                    }
                    // Удаляем устаревшие одиночные динамические меши, чтобы сломанные/пересобранные блоки не дублировались
                    const prefix = ctx.chunkBlockIndex.get(key);
                    if (prefix) {
                        prefix.forEach((bk) => {
                            const dyn = ctx.dynamicBlockMeshes.get(bk);
                            if (dyn) {
                                ctx.scene.remove(dyn);
                                ctx.dynamicBlockMeshes.delete(bk);
                            }
                            if (!ctx.worldMap.has(bk)) {
                                prefix.delete(bk);
                                ctx.blockInstanceMap.delete(bk);
                            }
                        });
                    }
                    ctx.addChunkInstances(cx, cz);
                };
                ctx.scheduleSingleChunkRebuild = function scheduleSingleChunkRebuild(cx, cz) {
                    ctx._dirtySingleChunks.add(`${cx},${cz}`);
                    if (ctx._singleChunkRebuildQueued) return;
                    ctx._singleChunkRebuildQueued = true;
                    requestAnimationFrame(() => {
                        ctx._singleChunkRebuildQueued = false;
                        const list = Array.from(ctx._dirtySingleChunks);
                        ctx._dirtySingleChunks.clear();
                        list.forEach((ck) => {
                            const [ccx, ccz] = ck.split(',').map(Number);
                            ctx.rebuildSingleChunk(ccx, ccz);
                        });
                    });
                };

                ctx.scheduleBlockSceneRebuild = function scheduleBlockSceneRebuild() {
                    ctx.worldDirty = true;
                    if (!ctx.worldReady || ctx.blockSceneRebuildScheduled) return;
                    ctx.blockSceneRebuildScheduled = true;
                    requestAnimationFrame(() => {
                        ctx.blockSceneRebuildScheduled = false;
                        if (ctx.worldDirty) ctx.rebuildWorldInstances();
                    });
                }

                ctx.addChunkInstances = function addChunkInstances(cx, cz) {
                    const startX = cx * ctx.CHUNK_SIZE;
                    const startZ = cz * ctx.CHUNK_SIZE;
                    const endX = startX + ctx.CHUNK_SIZE;
                    const endZ = startZ + ctx.CHUNK_SIZE;
                    const chunkKey = `${cx},${cz}`;
                    const cells = [];
                    const chunkKeys = new Set();
                    const chunkMeshes = [];
                    const indexedKeys = ctx.chunkBlockIndex.get(chunkKey);
                    if (indexedKeys) indexedKeys.forEach((key) => {
                        const type = ctx.worldMap.get(key);
                        if (!type) return;
                        const [x, y, z] = key.split(',').map(Number);
                        if (type === 'herb_plant' || type === 'herb_sprout_1' || type === 'herb_sprout_2' || type === 'brewing_stand' || type === 'grinder' || type === 'jukebox') {
                            if (!ctx.blockInstanceMap.has(key) && !ctx.dynamicBlockMeshes.has(key)) ctx.addBlockVisual(x, y, z, type);
                            return;
                        }
                        if (!ctx.isBuriedTerrainBlock(x, y, z, type) && !ctx.blockInstanceMap.has(key) && !ctx.dynamicBlockMeshes.has(key)) cells.push([type, x, y, z]);
                    });
                    if (!cells.length) {
                        ctx.chunkInstanceGroups.set(chunkKey, { meshes: chunkMeshes, keys: chunkKeys });
                        return;
                    }
                    const pcxNow = ctx.player ? Math.floor(ctx.player.pos.x / ctx.CHUNK_SIZE) : 0;
                    const pczNow = ctx.player ? Math.floor(ctx.player.pos.z / ctx.CHUNK_SIZE) : 0;
                    const distChunks = Math.max(Math.abs(cx - pcxNow), Math.abs(cz - pczNow));
                    const shouldMerge = distChunks > (ctx.MESH_EXCLUDE_RADIUS ?? 4);

                    let specialCells = cells;
                    if (shouldMerge) {
                        const mergedResult = buildMergedChunkMeshes({
                            THREE: ctx.THREE,
                            worldMap: ctx.worldMap,
                            keyOf: ctx.keyOf,
                            blockTypes: ctx.BLOCK_TYPES,
                            cells,
                            blockRotations: ctx.blockRotations
                        });
                        mergedResult.meshes.forEach((m) => {
                            ctx.scene.add(m);
                            chunkMeshes.push(m);
                        });
                        mergedResult.culledKeys.forEach((key) => {
                            ctx.blockInstanceMap.set(key, { mesh: null, idx: -1, chunkKey, merged: true });
                            chunkKeys.add(key);
                        });
                        specialCells = mergedResult.specialCells;
                    }

                    const batches = {};
                    specialCells.forEach(([type, x, y, z]) => {
                        const def = ctx.BLOCK_TYPES[type];
                        if (!def?.materials || type === 'monitor') return;
                        if (!batches[type]) batches[type] = [];
                        batches[type].push([x, y, z]);
                    });
                    Object.entries(batches).forEach(([type, positions]) => {
                        const def = ctx.BLOCK_TYPES[type];
                        const geo = ctx.chunkGeometries[type] || (def.isThinLayer ? ctx.snowLayerGeo : (def.isSlab ? ctx.slabGeo : (def.isStairs ? ctx.stairsGeo : ctx.unitBoxGeo)));
                        const rawMat = type === 'toilet' ? ctx.toiletMaterial : (type === 'end_rod' ? ctx.endRodMaterial : def.materials);
                        const mat = (Array.isArray(rawMat) && rawMat.length && rawMat.every((m) => m === rawMat[0])) ? rawMat[0] : rawMat;
                        const mesh = new ctx.THREE.InstancedMesh(geo, mat, positions.length);
                        mesh.castShadow = false;
                        mesh.receiveShadow = true;
                        positions.forEach(([x, y, z], index) => {
                            const key = ctx.keyOf(x, y, z);
                            ctx.blockDummy.position.set(x, def.isThinLayer ? y - 0.43 : y, z);
                            ctx.blockDummy.scale.set(1, 1, 1);
                            const rotSteps = ctx.blockRotations ? (ctx.blockRotations.get(key) || 0) : 0;
                            const rotY = (type === 'toilet' && (!ctx.blockRotations || !ctx.blockRotations.has(key))) ? Math.PI : (rotSteps * Math.PI * 0.5);
                            ctx.blockDummy.rotation.set(0, rotY, 0);
                            if (type === 'torch') ctx.blockDummy.position.y = y - 0.175;
                            else if (type === 'door') {
                                const dt = ctx.getDoorTransform(x, y, z);
                                ctx.blockDummy.position.set(dt.xPos, dt.yPos, dt.zPos);
                                ctx.blockDummy.rotation.set(0, dt.rotY, 0);
                            }
                            else if (type === 'bed') { ctx.blockDummy.position.y = y - 0.225; ctx.blockDummy.position.z = z + 0.5; }
                            ctx.blockDummy.updateMatrix();
                            mesh.setMatrixAt(index, ctx.blockDummy.matrix);
                            ctx.blockInstanceMap.set(key, { mesh, idx: index, chunkKey });
                            chunkKeys.add(key);
                        });
                        mesh.instanceMatrix.needsUpdate = true;
                        ctx.scene.add(mesh);
                        chunkMeshes.push(mesh);
                    });
                    ctx.chunkInstanceGroups.set(chunkKey, { meshes: chunkMeshes, keys: chunkKeys, isMerged: shouldMerge, cx, cz });
                    if (window.gameLogTag) {
                        window.gameLogTag(
                            'info',
                            'CHUNK',
                            shouldMerge ? `Чанк ${chunkKey} МЕШИРОВАН` : `Чанк ${chunkKey} НЕ меширован (InstancedMesh)`,
                            { meshes: chunkMeshes.length, distChunks }
                        );
                    }
                    if (ctx._chunkDebugVisible) ctx.refreshChunkDebugPillars();
                }

                // Отладочная визуализация границ чанков «палками в небо» (F8 или Ctrl+Shift+M)
                ctx._chunkDebugVisible = false;
                ctx._chunkDebugGroup = null;
                ctx.refreshChunkDebugPillars = function refreshChunkDebugPillars() {
                    if (ctx._chunkDebugGroup) {
                        ctx.scene.remove(ctx._chunkDebugGroup);
                        ctx._chunkDebugGroup = null;
                    }
                    if (!ctx._chunkDebugVisible || !ctx.THREE) return;
                    const group = new ctx.THREE.Group();
                    const pillarGeo = new ctx.THREE.BoxGeometry(0.28, 160, 0.28);
                    const mergedMat = new ctx.THREE.MeshBasicMaterial({ color: 0x3b82f6, fog: false }); // Синие = мешированные
                    const rawMat = new ctx.THREE.MeshBasicMaterial({ color: 0xef4444, fog: false });    // Красные = не мешированные
                    ctx.chunkInstanceGroups.forEach((chunk, key) => {
                        const parts = key.split(',').map(Number);
                        const ccx = chunk.cx !== undefined ? chunk.cx : parts[0];
                        const ccz = chunk.cz !== undefined ? chunk.cz : parts[1];
                        const x0 = ccx * ctx.CHUNK_SIZE - 0.5;
                        const z0 = ccz * ctx.CHUNK_SIZE - 0.5;
                        const x1 = x0 + ctx.CHUNK_SIZE;
                        const z1 = z0 + ctx.CHUNK_SIZE;
                        const mat = chunk.isMerged ? mergedMat : rawMat;
                        [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(([px, pz]) => {
                            const p = new ctx.THREE.Mesh(pillarGeo, mat);
                            p.position.set(px, 80, pz);
                            group.add(p);
                        });
                    });
                    ctx.scene.add(group);
                    ctx._chunkDebugGroup = group;
                };
                ctx.toggleChunkDebugPillars = function toggleChunkDebugPillars() {
                    ctx._chunkDebugVisible = !ctx._chunkDebugVisible;
                    ctx.refreshChunkDebugPillars();
                    if (typeof ctx.showToast === 'function') {
                        ctx.showToast(ctx._chunkDebugVisible
                            ? '🧱 Границы чанков: ВКЛ (Синие = меш, Красные = инстансы)'
                            : '🧱 Границы чанков: ВЫКЛ');
                    }
                };
                if (!window._chunkDebugKeyBound) {
                    window._chunkDebugKeyBound = true;
                    window.addEventListener('keydown', (e) => {
                        const isF8 = e.code === 'F8';
                        const isCtrlShiftM = e.ctrlKey && e.shiftKey && e.code === 'KeyM';
                        if (isF8 || isCtrlShiftM) {
                            e.preventDefault();
                            ctx.toggleChunkDebugPillars();
                        }
                    });
                }

                ctx.unloadChunksOutside = function unloadChunksOutside(px, pz) {
                    const pcx = Math.floor(px / ctx.CHUNK_SIZE);
                    const pcz = Math.floor(pz / ctx.CHUNK_SIZE);
                    ctx.chunkInstanceGroups.forEach((chunk, key) => {
                        const [cx, cz] = key.split(',').map(Number);
                        if (Math.abs(cx - pcx) <= ctx.RENDER_CHUNKS_RADIUS && Math.abs(cz - pcz) <= ctx.RENDER_CHUNKS_RADIUS) return;
                        chunk.meshes.forEach(ctx.removeInstancedMesh);
                        const indexedKeys = ctx.chunkBlockIndex.get(key);
                        if (indexedKeys) indexedKeys.forEach((blockKey) => {
                            const dynamicMesh = ctx.dynamicBlockMeshes.get(blockKey);
                            if (dynamicMesh) {
                                ctx.scene.remove(dynamicMesh);
                                ctx.dynamicBlockMeshes.delete(blockKey);
                            }
                            const rec = ctx.blockInstanceMap.get(blockKey);
                            if (rec && rec.chunkKey === key) ctx.blockInstanceMap.delete(blockKey);
                        });
                        ctx.chunkInstanceGroups.delete(key);
                    });
                    // Выгружаем далёкие чанки из worldMap, чтобы число блоков не росло бесконечно
                    const evictRadius = ctx.RENDER_CHUNKS_RADIUS + 2;
                    ctx.chunkBlockIndex.forEach((keys, key) => {
                        if (ctx.chunkInstanceGroups.has(key)) return;
                        const [cx, cz] = key.split(',').map(Number);
                        if (Math.abs(cx - pcx) <= evictRadius && Math.abs(cz - pcz) <= evictRadius) return;
                        keys.forEach((blockKey) => ctx.worldMap.delete(blockKey));
                        ctx.chunkBlockIndex.delete(key);
                        ctx.generatedChunks.delete(key);
                        if (ctx.protectedStructureCols) {
                            const sx = cx * ctx.CHUNK_SIZE;
                            const sz = cz * ctx.CHUNK_SIZE;
                            for (let px = sx; px < sx + ctx.CHUNK_SIZE; px++) {
                                for (let pz = sz; pz < sz + ctx.CHUNK_SIZE; pz++) {
                                    ctx.protectedStructureCols.delete(`${px},${pz}`);
                                }
                            }
                        }
                        if (ctx.placedStructures && ctx.placedStructures.length) {
                            for (let si = ctx.placedStructures.length - 1; si >= 0; si--) {
                                const st = ctx.placedStructures[si];
                                if (Math.floor(st.cx / ctx.CHUNK_SIZE) === cx && Math.floor(st.cz / ctx.CHUNK_SIZE) === cz) {
                                    ctx.placedStructures.splice(si, 1);
                                }
                            }
                        }
                    });
                }

                ctx.rebuildWorldInstances = function rebuildWorldInstances() {
                    const _t0 = performance.now();
                    Object.keys(ctx.instancedGroups).forEach((t) => {
                        ctx.removeInstancedMesh(ctx.instancedGroups[t]);
                        delete ctx.instancedGroups[t];
                    });
                    ctx.chunkInstanceGroups.forEach((chunk) => chunk.meshes.forEach(ctx.removeInstancedMesh));
                    ctx.chunkInstanceGroups.clear();
                    ctx.blockInstanceMap.clear();

                    const buckets = {};
                    const pcx = Math.floor(ctx.player.pos.x / ctx.CHUNK_SIZE);
                    const pcz = Math.floor(ctx.player.pos.z / ctx.CHUNK_SIZE);
                    const maxBlockDist = (ctx.RENDER_CHUNKS_RADIUS + 1) * ctx.CHUNK_SIZE;

                    ctx.worldMap.forEach((type, k) => {
                        const parts = k.split(',');
                        const bx = parseInt(parts[0], 10);
                        const by = parseInt(parts[1], 10);
                        const bz = parseInt(parts[2], 10);
                        if (Math.abs(bx - pcx * ctx.CHUNK_SIZE) > maxBlockDist || Math.abs(bz - pcz * ctx.CHUNK_SIZE) > maxBlockDist || ctx.isBuriedTerrainBlock(bx, by, bz, type)) return;
                        if (!buckets[type]) buckets[type] = [];
                        buckets[type].push([bx, by, bz]);
                    });

                    const dummyPos = new ctx.THREE.Vector3();
                    const dummyUpAxis = new ctx.THREE.Vector3(0, 1, 0);
                    const dummyQuat = new ctx.THREE.Quaternion();
                    const dummyScale = new ctx.THREE.Vector3(1, 1, 1);
                    const mat4 = new ctx.THREE.Matrix4();

                    const torchGeo = ctx.chunkGeometries.torch;
                    const camGeo = ctx.chunkGeometries.camera_block;
                    const doorGeo = ctx.chunkGeometries.door;
                    const bedGeo = ctx.chunkGeometries.bed;
                    if (window._mergedMonitors) {
                        window._mergedMonitors.forEach((m) => ctx.scene.remove(m));
                    }
                    window._mergedMonitors = [];
                    ctx.blockInstanceMap.clear();
                    ctx.dynamicBlockMeshes.forEach((m) => ctx.scene.remove(m));
                    ctx.dynamicBlockMeshes.clear();

                    Object.keys(buckets).forEach((type) => {
                        const list = buckets[type];
                        const def = ctx.BLOCK_TYPES[type];
                        if (!def || !def.materials || list.length === 0) return;
                        if (type === 'monitor') {
                            const monSet = new Set(list.map(([x, y, z]) => ctx.keyOf(x, y, z)));
                            const vis = new Set();
                            const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
                            list.forEach(([sx, sy, sz]) => {
                                const sk = ctx.keyOf(sx, sy, sz);
                                if (vis.has(sk)) return;
                                vis.add(sk);
                                const q = [[sx, sy, sz]];
                                let minX = sx, maxX = sx, minY = sy, maxY = sy, minZ = sz, maxZ = sz;
                                while (q.length > 0) {
                                    const [cx, cy, cz] = q.shift();
                                    minX = Math.min(minX, cx); maxX = Math.max(maxX, cx);
                                    minY = Math.min(minY, cy); maxY = Math.max(maxY, cy);
                                    minZ = Math.min(minZ, cz); maxZ = Math.max(maxZ, cz);
                                    dirs.forEach(([dx, dy, dz]) => {
                                        const nk = ctx.keyOf(cx + dx, cy + dy, cz + dz);
                                        if (monSet.has(nk) && !vis.has(nk)) { vis.add(nk); q.push([cx + dx, cy + dy, cz + dz]); }
                                    });
                                }
                                const w = maxX - minX + 1, h = maxY - minY + 1, d = maxZ - minZ + 1;
                                const mMesh = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(w, h, d), def.materials);
                                mMesh.position.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
                                mMesh.castShadow = true;
                                mMesh.receiveShadow = true;
                                ctx.scene.add(mMesh);
                                window._mergedMonitors.push(mMesh);
                            });
                            return;
                        }

                        let geo = def.isThinLayer ? ctx.snowLayerGeo : (def.isSlab ? ctx.slabGeo : (def.isStairs ? ctx.stairsGeo : ctx.unitBoxGeo));
                        if (type === 'torch') geo = torchGeo;
                        else if (type === 'camera_block') geo = camGeo;
                        else if (type === 'door') geo = doorGeo;
                        else if (type === 'bed') geo = bedGeo;
                        else if (type === 'end_rod') geo = ctx.chunkGeometries.end_rod;
                        else if (type === 'toilet') geo = ctx.chunkGeometries.toilet;
                        const im = new ctx.THREE.InstancedMesh(geo, type === 'toilet' ? ctx.toiletMaterial : (type === 'end_rod' ? ctx.endRodMaterial : def.materials), list.length);
                        im.castShadow = true;
                        im.receiveShadow = false;
                        if (type === 'door') ctx.doorIndexMap.clear();
                        for (let i = 0; i < list.length; i++) {
                            const [bx, by, bz] = list[i];
                            let xPos = bx;
                            let yPos = def.isThinLayer ? (by - 0.43) : by;
                            let zPos = bz;
                            dummyQuat.x = 0; dummyQuat.y = 0; dummyQuat.z = 0; dummyQuat.w = 1;
                            const instKey = ctx.keyOf(bx, by, bz);
                            const instRot = ctx.blockRotations ? (ctx.blockRotations.get(instKey) || 0) : 0;
                            if (instRot) dummyQuat.setFromAxisAngle(dummyUpAxis, instRot * (Math.PI * 0.5));
                            if (type === 'torch') yPos = by - 0.175;
                            else if (type === 'door') {
                                const dt = ctx.getDoorTransform(bx, by, bz);
                                xPos = dt.xPos;
                                yPos = dt.yPos;
                                zPos = dt.zPos;
                                dummyQuat.setFromAxisAngle(dummyUpAxis, dt.rotY);
                            }
                            else if (type === 'bed') { yPos = by - 0.225; zPos = bz + 0.5; }
                            dummyPos.set(xPos, yPos, zPos);
                            mat4.compose(dummyPos, dummyQuat, dummyScale);
                            im.setMatrixAt(i, mat4);
                            ctx.blockInstanceMap.set(ctx.keyOf(bx, by, bz), { type, idx: i });
                        }
                        im.instanceMatrix.needsUpdate = true;
                        ctx.scene.add(im);
                        ctx.instancedGroups[type] = im;
                    });

                    ctx.worldDirty = false;
                    ctx.worldReady = true;
                    const _summary = Object.keys(buckets).map((k) => `${k}:${buckets[k].length}`).join(', ');
                    console.warn(`[RENDER] rebuildWorldInstances за ${(performance.now() - _t0).toFixed(1)}ms | блоков: ${_summary}`);
                }

                // Первичная генерация центральных чанков открытого мира
                for (let cx = -2; cx <= 2; cx++) {
                    for (let cz = -2; cz <= 2; cz++) {
                        ctx.generateChunk(cx, cz);
                    }
                }

                // Загон для овечек
                for (let x = 6; x <= 12; x++) {
                    ctx.setBlockData(x, 4, -8, 'planks');
                    if (x !== 9) ctx.setBlockData(x, 4, -2, 'planks');
                }
                for (let z = -8; z <= -2; z++) {
                    ctx.setBlockData(6, 4, z, 'planks');
                    ctx.setBlockData(12, 4, z, 'planks');
                }

                ctx.isSolidBlockAt = function isSolidBlockAt(x, y, z, forVertical = false) {
                    const bx = Math.floor(x + 0.5);
                    const by = Math.floor(y + 0.5);
                    const bz = Math.floor(z + 0.5);
                    if (by <= -27) return true;
                    if (ctx.isBurgerKingSolidAt && ctx.isBurgerKingSolidAt(x, y, z, forVertical)) return true;
                    if (ctx.boss && !ctx.boss.localDead && (ctx.boss.state === 'cutscene' || ctx.boss.state === 'fight')) {
                        const r = ctx.boss.arenaRadius || 17;
                        const ay = ctx.boss.state === 'cutscene' ? ctx.boss.arenaY : ctx.boss.arenaTargetY;
                        if (Math.abs(x - ctx.boss.arenaCenterX) <= r && Math.abs(z - ctx.boss.arenaCenterZ) <= r && y <= ay + 0.05 && y >= ay - 2.2) {
                            return true;
                        }
                    }
                    const t = ctx.worldMap.get(ctx.keyOf(bx, by, bz));
                    if (t === 'door' && ctx.openDoors.has(ctx.keyOf(bx, by, bz))) return false;
                    if (!t && ctx.worldMap.get(ctx.keyOf(bx, by - 1, bz)) === 'door' && !ctx.openDoors.has(ctx.keyOf(bx, by - 1, bz))) return true;
                    if (!t || t === 'snow' || t === 'torch') return false;
                    const def = ctx.BLOCK_TYPES[t];
                    if (def && def.isSlab) {
                        return (y - by) <= 0.02;
                    }
                    if (def && def.isStairs) {
                        if ((y - by) <= 0.02) return true;
                        const rotSteps = ctx.blockRotations ? (ctx.blockRotations.get(ctx.keyOf(bx, by, bz)) || 0) : 0;
                        const lx = x - bx;
                        const lz = z - bz;
                        if (rotSteps === 0) return lz <= 0.02;
                        if (rotSteps === 1) return lx <= 0.02;
                        if (rotSteps === 2) return lz >= -0.02;
                        return lx >= -0.02;
                    }
                    return true;
                }

                ctx.checkPlayerCollision = function checkPlayerCollision(nx, ny, nz, forVertical = false, skipHead = false) {
                    const hw = 0.28;
                    const heights = forVertical
                        ? [0.05, 1.32, 1.74]
                        : (skipHead ? [0.38, 0.88] : [0.38, 0.88, 1.30, 1.56, 1.74]);
                    for (let h of heights) {
                        if (
                            ctx.isSolidBlockAt(nx - hw, ny + h, nz - hw, forVertical) ||
                            ctx.isSolidBlockAt(nx + hw, ny + h, nz - hw, forVertical) ||
                            ctx.isSolidBlockAt(nx - hw, ny + h, nz + hw, forVertical) ||
                            ctx.isSolidBlockAt(nx + hw, ny + h, nz + hw, forVertical)
                        ) {
                            return true;
                        }
                    }
                    return false;
                }
    }
}
