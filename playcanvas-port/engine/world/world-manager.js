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
                ctx.RENDER_CHUNKS_RADIUS = (('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.innerWidth < 768) ? 1 : 2;
                ctx.worldMap = new Map();
                ctx.blockChannels = new Map();
                ctx.cameraDirs = new Map();
                ctx.openDoors = new Set();
                ctx.doorAngles = new Map();
                ctx.doorIndexMap = new Map();
                ctx.isOnBed = false;
                if (typeof ctx.gfx.Vector2 !== 'function') ctx.gfx.Vector2 = class { constructor(x = 0, y = 0) { this.x = x; this.y = y; } };
                if (typeof ctx.gfx.LatheGeometry !== 'function') ctx.gfx.LatheGeometry = class extends ctx.gfx.CylinderGeometry { constructor() { super(0.18, 0.22, 0.26, 20); } };
                if (typeof ctx.gfx.CatmullRomCurve3 !== 'function') ctx.gfx.CatmullRomCurve3 = class { constructor(pts) { this.points = pts || []; } };
                if (typeof ctx.gfx.TubeGeometry !== 'function') ctx.gfx.TubeGeometry = class extends ctx.gfx.BoxGeometry { constructor() { super(0.01, 0.01, 0.01); } };
                ctx.camRenderTarget = (typeof ctx.gfx.WebGLRenderTarget === 'function') ? new ctx.gfx.WebGLRenderTarget(256, 256) : null;
                ctx.monCanvas = document.createElement('canvas');
                ctx.monCanvas.width = 128; ctx.monCanvas.height = 128;
                ctx.monCtx = ctx.monCanvas.getContext('2d');
                ctx.monFallbackTex = new ctx.gfx.CanvasTexture(ctx.monCanvas);
                if (ctx.gfx.NearestFilter) { ctx.monFallbackTex.magFilter = ctx.gfx.NearestFilter; ctx.monFallbackTex.minFilter = ctx.gfx.NearestFilter; }
                if (ctx.BLOCK_TYPES.monitor && ctx.BLOCK_TYPES.monitor.materials) {
                    ctx.BLOCK_TYPES.monitor.materials.forEach((m) => { m.map = ctx.monFallbackTex; m.needsUpdate = true; });
                }
                ctx.securityCam = new ctx.gfx.PerspectiveCamera(75, 1, 0.2, 80);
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
                ctx.igniteTnt = function igniteTnt(bx, by, bz, delay = 2000, vx = 0, vy = 0, vz = 0) {
                    const k = ctx.keyOf(bx, by, bz);
                    if (ctx.worldMap.get(k) === 'tnt') ctx.removeBlockData(bx, by, bz);
                    ctx.playTntSound('fuse');
                    const flashMat = new ctx.gfx.MeshBasicMaterial({ color: 0xffffff });
                    const tntMesh = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(1.02, 1.02, 1.02), ctx.BLOCK_TYPES.tnt.materials);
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
                        if (vy <= 0 && ctx.isSolidBlockAt(tntMesh.position.x, nextY - 0.52, tntMesh.position.z)) {
                            vy = 0; vx *= 0.6; vz *= 0.6;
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
                            const ey = Math.round(tntMesh.position.y);
                            const ez = Math.round(tntMesh.position.z);
                            ctx.scene.remove(tntMesh);
                            ctx.explodeTnt(ex, ey, ez);
                        }
                    }, stepMs);
                }
                ctx.explodeTnt = function explodeTnt(ex, ey, ez) {
                    ctx.playTntSound('boom');
                    if (typeof ctx.spawnConfettiBurst === 'function') ctx.spawnConfettiBurst(24, new ctx.gfx.Vector3(ex, ey + 0.5, ez), false);
                    for (let dx = -2; dx <= 2; dx++) {
                        for (let dy = -2; dy <= 2; dy++) {
                            for (let dz = -2; dz <= 2; dz++) {
                                if (dx * dx + dy * dy + dz * dz <= 6 && ey + dy >= -30) {
                                    const nk = ctx.keyOf(ex + dx, ey + dy, ez + dz);
                                    const bt = ctx.worldMap.get(nk);
                                    if (bt === 'tnt') {
                                        if (Math.random() < 0.45) {
                                            ctx.igniteTnt(ex + dx, ey + dy, ez + dz, 950, dx * 2.6, 5.5, dz * 2.6);
                                        } else {
                                            setTimeout(() => ctx.igniteTnt(ex + dx, ey + dy, ez + dz, 80), 40);
                                        }
                                    } else if (bt) {
                                        ctx.removeBlockData(ex + dx, ey + dy, ez + dz);
                                    }
                                }
                            }
                        }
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
                        ctx.openBrewingStand();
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
                        if (doorRec && doorRec.type === 'door' && ctx.instancedGroups.door) {
                            const dQuat = new ctx.gfx.Quaternion();
                            let dx = hit.bx, dy = hit.by + 0.5, dz = hit.bz;
                            if (opening) {
                                dQuat.setFromAxisAngle(new ctx.gfx.Vector3(0, 1, 0), Math.PI * 0.5);
                                dx = hit.bx - 0.41;
                                dz = hit.bz + 0.41;
                            }
                            const dMat = new ctx.gfx.Matrix4().compose(new ctx.gfx.Vector3(dx, dy, dz), dQuat, new ctx.gfx.Vector3(1, 1, 1));
                            ctx.instancedGroups.door.setMatrixAt(doorRec.idx, dMat);
                            ctx.instancedGroups.door.instanceMatrix.needsUpdate = true;
                        } else {
                            ctx.worldDirty = true;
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
                    }
                }
                window.interactTargetBlock = ctx.interactTargetBlock;
                ctx.rotateTargetCamera = function rotateTargetCamera() {
                    const hit = ctx.raycastVoxel(6.0);
                    if (hit && ctx.worldMap.get(ctx.keyOf(hit.bx, hit.by, hit.bz)) === 'camera_block') {
                        const k = ctx.keyOf(hit.bx, hit.by, hit.bz);
                        const nextDir = ((ctx.cameraDirs.get(k) || 0) + 1) % 6;
                        ctx.cameraDirs.set(k, nextDir);
                        if (ctx.mp && ctx.mp.connected) ctx.mpBroadcast({ type: 'blockMeta', key: k, dir: nextDir });
                        const names = ['Север (-Z)', 'Восток (+X)', 'Юг (+Z)', 'Запад (-X)', 'Вверх (+Y)', 'Вниз (-Y)'];
                        ctx.showToast(`📹 Поворот камеры: ${names[nextDir]}`);
                    } else {
                        ctx.showToast('Наведите прицел на блок камеры!');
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
                ctx.unitBoxGeo = new ctx.gfx.BoxGeometry(1, 1, 1);
                ctx.snowLayerGeo = new ctx.gfx.BoxGeometry(1, 0.14, 1);
                ctx.chunkGeometries = {
                    torch: new ctx.gfx.BoxGeometry(0.75, 0.75, 0.75),
                    camera_block: new ctx.gfx.BoxGeometry(0.42, 0.36, 0.55),
                    door: new ctx.gfx.BoxGeometry(1, 2, 0.18),
                    bed: new ctx.gfx.BoxGeometry(1, 0.55, 2),
                    herb_plant: new ctx.gfx.Group(),
                    brewing_stand: new ctx.gfx.Group()
                };
                ctx.herbGeoLeaf = new ctx.gfx.BoxGeometry(0.14, 0.62, 0.1);
                ctx.herbGeoStem = new ctx.gfx.BoxGeometry(0.12, 0.48, 0.12);
                ctx.herbPlantMaterial = new ctx.gfx.MeshLambertMaterial({ color: 0x48a66a });
                ctx.herbStemMaterial = new ctx.gfx.MeshLambertMaterial({ color: 0x73502d });
                ctx.standMaterial = new ctx.gfx.MeshLambertMaterial({ color: 0x815b36 });
                ctx.standMetalMaterial = new ctx.gfx.MeshLambertMaterial({ color: 0x9ca3af });
                ctx.herbPlantPrototype = ctx.chunkGeometries.herb_plant;
                ctx.herbStem = new ctx.gfx.Mesh(ctx.herbGeoStem, ctx.herbStemMaterial);
                ctx.herbStem.position.y = 0.18;
                ctx.herbPlantPrototype.add(ctx.herbStem);
                [-0.28, 0.02, 0.3].forEach((angle, index) => {
                    const leaf = new ctx.gfx.Mesh(ctx.herbGeoLeaf, ctx.herbPlantMaterial);
                    leaf.position.set(Math.sin(angle) * 0.18, 0.28 + (index === 1 ? 0.1 : 0), Math.cos(angle) * 0.18);
                    leaf.rotation.z = angle < 0 ? -0.5 : 0.5;
                    leaf.rotation.y = angle;
                    ctx.herbPlantPrototype.add(leaf);
                });
                ctx.standPrototype = ctx.chunkGeometries.brewing_stand;
                ctx.standStoneMat = new ctx.gfx.MeshLambertMaterial({ color: 0x6b7280 });
                ctx.standBlazeMat = new ctx.gfx.MeshLambertMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.45 });
                ctx.standArmMat = new ctx.gfx.MeshLambertMaterial({ color: 0xfbbf24 });
                ctx.standCapMat = new ctx.gfx.MeshLambertMaterial({ color: 0x374151 });
                ctx.standGlassMat = new ctx.gfx.MeshLambertMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.55 });
                ctx.standBasePlate = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.18, 0.08, 0.18), ctx.standStoneMat);
                ctx.standBasePlate.position.set(0, -0.46, 0);
                ctx.standPrototype.add(ctx.standBasePlate);
                // 3 каменные ножки как в Minecraft
                [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach((ang, idx) => {
                    const fx = Math.cos(ang) * 0.25;
                    const fz = Math.sin(ang) * 0.25;
                    const foot = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.28, 0.1, 0.28), ctx.standStoneMat);
                    foot.position.set(fx, -0.45, fz);
                    ctx.standPrototype.add(foot);
                    // Лапка-перемычка к центру
                    const bridge = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.08, 0.06, 0.24), ctx.standCapMat);
                    bridge.position.set(fx * 0.5, -0.42, fz * 0.5);
                    bridge.rotation.y = Math.atan2(fx, fz);
                    ctx.standPrototype.add(bridge);
                    // Кронштейн для зелья
                    const arm = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.05, 0.05, 0.26), ctx.standArmMat);
                    arm.position.set(fx * 0.52, 0.16, fz * 0.52);
                    arm.rotation.y = Math.atan2(fx, fz);
                    ctx.standPrototype.add(arm);
                    // Держатель сверху бутылочки
                    const hanger = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.04, 0.14, 0.04), ctx.standArmMat);
                    hanger.position.set(fx * 0.92, 0.09, fz * 0.92);
                    ctx.standPrototype.add(hanger);
                    // Стеклянная бутылочка с зельем
                    const bottleColors = [0xa855f7, 0x06b6d4, 0xf472b6];
                    const neck = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.08, 0.08, 0.08), ctx.standGlassMat);
                    neck.position.set(fx * 0.92, -0.02, fz * 0.92);
                    const flask = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.18, 0.2, 0.18), ctx.standGlassMat);
                    flask.position.set(fx * 0.92, -0.16, fz * 0.92);
                    const liquid = new ctx.gfx.Mesh(
                        new ctx.gfx.BoxGeometry(0.14, 0.11, 0.14),
                        new ctx.gfx.MeshLambertMaterial({ color: bottleColors[idx], emissive: bottleColors[idx], emissiveIntensity: 0.35 })
                    );
                    liquid.position.set(fx * 0.92, -0.19, fz * 0.92);
                    ctx.standPrototype.add(neck, flask, liquid);
                });
                // Центральный стержень ифрита (Blaze Rod) + верхушка
                ctx.standRod = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.1, 0.78, 0.1), ctx.standBlazeMat);
                ctx.standRod.position.set(0, -0.03, 0);
                ctx.standCap = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.18, 0.07, 0.18), ctx.standCapMat);
                ctx.standCap.position.set(0, 0.37, 0);
                ctx.standPrototype.add(ctx.standRod, ctx.standCap);
                ctx.blockDummy = new ctx.gfx.Object3D();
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
                        ctx.blockInstanceMap.delete(k);
                        ctx.scheduleBlockSceneRebuild();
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
                    if (!def || (!def.materials && type !== 'herb_plant' && type !== 'brewing_stand') || type === 'monitor') return false;
                    if (type === 'herb_plant' || type === 'brewing_stand') {
                        if (!ctx.dynamicBlockMeshes.has(ctx.keyOf(x, y, z))) {
                            const proto = ctx.chunkGeometries[type];
                            if (!proto || typeof proto.clone !== 'function') return false;
                            const mesh = proto.clone();
                            mesh.position.set(x, type === 'brewing_stand' ? y : (y - 0.5), z);
                            ctx.scene.add(mesh);
                            ctx.dynamicBlockMeshes.set(ctx.keyOf(x, y, z), mesh);
                        }
                        return true;
                    }
                    let geo = def.isThinLayer ? ctx.snowLayerGeo : ctx.unitBoxGeo;
                    let yPos = def.isThinLayer ? (y - 0.43) : y;
                    let zPos = z;
                    if (type === 'torch') { geo = ctx.chunkGeometries.torch; yPos = y - 0.175; }
                    else if (type === 'camera_block') { geo = ctx.chunkGeometries.camera_block; }
                    else if (type === 'door') { geo = ctx.chunkGeometries.door; yPos = y + 0.5; }
                    else if (type === 'bed') { geo = ctx.chunkGeometries.bed; yPos = y - 0.225; zPos = z + 0.5; }
                    const mesh = new ctx.gfx.Mesh(geo, def.materials);
                    mesh.position.set(x, yPos, zPos);
                    ctx.scene.add(mesh);
                    ctx.dynamicBlockMeshes.set(ctx.keyOf(x, y, z), mesh);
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
                        if (!ctx.worldReady || prev === 'monitor') { ctx.worldDirty = true; return; }
                        ctx.removeBlockVisualOnly(x, y, z);
                        [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].forEach(([dx,dy,dz]) => {
                            const nx=x+dx, ny=y+dy, nz=z+dz, neighborKey=ctx.keyOf(nx,ny,nz), neighborType=ctx.worldMap.get(neighborKey);
                            if ((neighborType==='stone'||neighborType==='dirt'||neighborType==='grass')
                                && !ctx.isBuriedTerrainBlock(nx,ny,nz,neighborType)
                                && !ctx.blockInstanceMap.has(neighborKey) && !ctx.dynamicBlockMeshes.has(neighborKey)) {
                                ctx.addBlockVisual(nx,ny,nz,neighborType);
                            }
                        });
                    }
                }

                ctx.getTerrainHeight = function getTerrainHeight(x, z) {
                    // В центре (вокруг спавна и загона) ровная поляна y = 3, дальше — плавные холмы
                    const distFromCenter = Math.hypot(x, z);
                    if (distFromCenter < 15) return 3;
                    const blend = Math.min(1, (distFromCenter - 15) / 14);
                    const hill = Math.sin(x * 0.11) * Math.cos(z * 0.11) * 2.4 + Math.sin((x + z) * 0.06) * 1.6;
                    return Math.max(2, Math.round(3 + hill * blend));
                }

                ctx.getSurfaceY = function getSurfaceY(x, z) {
                    const bx = Math.round(x);
                    const bz = Math.round(z);
                    for (let y = 24; y >= 1; y--) {
                        const t = ctx.worldMap.get(ctx.keyOf(bx, y, bz));
                        if (t && t !== 'snow' && t !== 'leaves') return y + 0.5;
                    }
                    return 3.5;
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
                            const topY = ctx.getTerrainHeight(x, z);
                            ctx.indexWorldBlock(x, 0, z, 'stone');
                            for (let y = 1; y < topY; y++) {
                                ctx.indexWorldBlock(x, y, z, y < topY - 1 ? 'stone' : 'dirt');
                            }
                            const isBeach = topY === 2 && Math.hypot(x, z) > 18;
                            ctx.indexWorldBlock(x, topY, z, isBeach ? 'planks' : 'grass');

                            const herbHash = Math.abs((x * 83492791) ^ (z * 297121507)) % 211;
                            if (herbHash === 19 && Math.hypot(x, z) > 12 && !isBeach) ctx.indexWorldBlock(x, topY + 1, z, 'herb_plant');

                            // Процедурные деревья в открытом мире
                            const hash = Math.abs((x * 73856093) ^ (z * 19349663)) % 197;
                            if (hash === 7 && Math.hypot(x, z) > 10 && !isBeach) {
                                for (let ty = topY + 1; ty <= topY + 4; ty++) {
                                    ctx.indexWorldBlock(x, ty, z, 'wood');
                                }
                                for (let lx = x - 2; lx <= x + 2; lx++) {
                                    for (let lz = z - 2; lz <= z + 2; lz++) {
                                        for (let ly = topY + 4; ly <= topY + 6; ly++) {
                                            if (Math.abs(lx - x) + Math.abs(lz - z) + (ly - (topY + 4)) <= 3) {
                                                if (!(lx === x && lz === z && ly === topY + 4)) {
                                                    const lk = ctx.keyOf(lx, ly, lz);
                                                    if (!ctx.worldMap.has(lk)) ctx.indexWorldBlock(lx, ly, lz, 'leaves');
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    return true;
                }

                ctx.ensureChunksAround = function ensureChunksAround(px, pz) {
                    const pcx = Math.floor(px / ctx.CHUNK_SIZE);
                    const pcz = Math.floor(pz / ctx.CHUNK_SIZE);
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
                        if (type === 'herb_plant' || type === 'brewing_stand') {
                            if (!ctx.blockInstanceMap.has(key) && !ctx.dynamicBlockMeshes.has(key)) ctx.addBlockVisual(x, y, z, type);
                            return;
                        }
                        if (!ctx.isBuriedTerrainBlock(x, y, z, type) && !ctx.blockInstanceMap.has(key) && !ctx.dynamicBlockMeshes.has(key)) cells.push([type, x, y, z]);
                    });
                    if (!cells.length) {
                        ctx.chunkInstanceGroups.set(chunkKey, { meshes: chunkMeshes, keys: chunkKeys });
                        return;
                    }
                    const mergedResult = buildMergedChunkMeshes({
                        gfx: ctx.gfx,
                        worldMap: ctx.worldMap,
                        keyOf: ctx.keyOf,
                        blockTypes: ctx.BLOCK_TYPES,
                        cells
                    });
                    mergedResult.meshes.forEach((m) => {
                        ctx.scene.add(m);
                        chunkMeshes.push(m);
                    });
                    mergedResult.culledKeys.forEach((key) => {
                        ctx.blockInstanceMap.set(key, { mesh: null, idx: -1, chunkKey, merged: true });
                        chunkKeys.add(key);
                    });

                    const batches = {};
                    mergedResult.specialCells.forEach(([type, x, y, z]) => {
                        const def = ctx.BLOCK_TYPES[type];
                        if (!def?.materials || type === 'monitor') return;
                        if (!batches[type]) batches[type] = [];
                        batches[type].push([x, y, z]);
                    });
                    Object.entries(batches).forEach(([type, positions]) => {
                        const def = ctx.BLOCK_TYPES[type];
                        const geo = ctx.chunkGeometries[type] || (def.isThinLayer ? ctx.snowLayerGeo : ctx.unitBoxGeo);
                        const mesh = new ctx.gfx.InstancedMesh(geo, def.materials, positions.length);
                        // Отключаем castShadow у чанковых блоков мира — исключаем удвоение draw calls в shadow pass
                        mesh.castShadow = false;
                        mesh.receiveShadow = true;
                        positions.forEach(([x, y, z], index) => {
                            const key = ctx.keyOf(x, y, z);
                            ctx.blockDummy.position.set(x, def.isThinLayer ? y - 0.43 : y, z);
                            if (type === 'torch') ctx.blockDummy.position.y = y - 0.175;
                            else if (type === 'door') ctx.blockDummy.position.y = y + 0.5;
                            else if (type === 'bed') { ctx.blockDummy.position.y = y - 0.225; ctx.blockDummy.position.z = z + 0.5; }
                            ctx.blockDummy.scale.set(1, 1, 1);
                            ctx.blockDummy.rotation.set(0, 0, 0);
                            ctx.blockDummy.updateMatrix();
                            mesh.setMatrixAt(index, ctx.blockDummy.matrix);
                            ctx.blockInstanceMap.set(key, { mesh, idx: index, chunkKey });
                            chunkKeys.add(key);
                        });
                        mesh.instanceMatrix.needsUpdate = true;
                        ctx.scene.add(mesh);
                        chunkMeshes.push(mesh);
                    });
                    ctx.chunkInstanceGroups.set(chunkKey, { meshes: chunkMeshes, keys: chunkKeys });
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
                    // Выгружаем очень далёкие чанки из worldMap, чтобы память и число блоков не росли бесконечно
                    const evictRadius = ctx.RENDER_CHUNKS_RADIUS + 2;
                    ctx.chunkBlockIndex.forEach((keys, key) => {
                        if (ctx.chunkInstanceGroups.has(key)) return;
                        const [cx, cz] = key.split(',').map(Number);
                        if (Math.abs(cx - pcx) <= evictRadius && Math.abs(cz - pcz) <= evictRadius) return;
                        keys.forEach((blockKey) => ctx.worldMap.delete(blockKey));
                        ctx.chunkBlockIndex.delete(key);
                        ctx.generatedChunks.delete(key);
                    });
                }

                ctx.rebuildWorldInstances = function rebuildWorldInstances() {
                    const _t0 = performance.now();
                    if (!ctx._startingChunksPreloaded) {
                        ctx._startingChunksPreloaded = true;
                        const r = ctx.RENDER_CHUNKS_RADIUS;
                        for (let cx = -r; cx <= r; cx++) {
                            for (let cz = -r; cz <= r; cz++) {
                                ctx.generateChunk(cx, cz);
                            }
                        }
                    }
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

                    const dummyPos = new ctx.gfx.Vector3();
                    const dummyUpAxis = new ctx.gfx.Vector3(0, 1, 0);
                    const dummyQuat = new ctx.gfx.Quaternion();
                    const dummyScale = new ctx.gfx.Vector3(1, 1, 1);
                    const mat4 = new ctx.gfx.Matrix4();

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
                                const mMesh = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(w, h, d), def.materials);
                                mMesh.position.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
                                mMesh.castShadow = true;
                                mMesh.receiveShadow = true;
                                ctx.scene.add(mMesh);
                                window._mergedMonitors.push(mMesh);
                            });
                            return;
                        }

                        let geo = def.isThinLayer ? ctx.snowLayerGeo : ctx.unitBoxGeo;
                        if (type === 'torch') geo = torchGeo;
                        else if (type === 'camera_block') geo = camGeo;
                        else if (type === 'door') geo = doorGeo;
                        else if (type === 'bed') geo = bedGeo;

                        const im = new ctx.gfx.InstancedMesh(geo, def.materials, list.length);
                        im.castShadow = true;
                        im.receiveShadow = false;
                        if (type === 'door') ctx.doorIndexMap.clear();
                        for (let i = 0; i < list.length; i++) {
                            const [bx, by, bz] = list[i];
                            let xPos = bx;
                            let yPos = def.isThinLayer ? (by - 0.43) : by;
                            let zPos = bz;
                            dummyQuat.x = 0; dummyQuat.y = 0; dummyQuat.z = 0; dummyQuat.w = 1;
                            if (type === 'torch') yPos = by - 0.175;
                            else if (type === 'door') {
                                yPos = by + 0.5;
                                if (ctx.openDoors.has(ctx.keyOf(bx, by, bz))) {
                                    dummyQuat.setFromAxisAngle(dummyUpAxis, Math.PI * 0.5);
                                    xPos = bx - 0.41;
                                    zPos = bz + 0.41;
                                }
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

                ctx.isSolidBlockAt = function isSolidBlockAt(x, y, z) {
                    const bx = Math.floor(x + 0.5);
                    const by = Math.floor(y + 0.5);
                    const bz = Math.floor(z + 0.5);
                    const t = ctx.worldMap.get(ctx.keyOf(bx, by, bz));
                    if (t === 'door' && ctx.openDoors.has(ctx.keyOf(bx, by, bz))) return false;
                    if (!t && ctx.worldMap.get(ctx.keyOf(bx, by - 1, bz)) === 'door' && !ctx.openDoors.has(ctx.keyOf(bx, by - 1, bz))) return true;
                    return !!t && t !== 'snow' && t !== 'torch';
                }

                ctx.checkPlayerCollision = function checkPlayerCollision(nx, ny, nz) {
                    const hw = 0.28;
                    const heights = [0.05, 0.5, 0.9, 1.65];
                    for (let h of heights) {
                        if (
                            ctx.isSolidBlockAt(nx - hw, ny + h, nz - hw) ||
                            ctx.isSolidBlockAt(nx + hw, ny + h, nz - hw) ||
                            ctx.isSolidBlockAt(nx - hw, ny + h, nz + hw) ||
                            ctx.isSolidBlockAt(nx + hw, ny + h, nz + hw)
                        ) {
                            return true;
                        }
                    }
                    return false;
                }
    }
}
