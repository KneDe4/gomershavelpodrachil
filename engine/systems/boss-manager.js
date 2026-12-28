/**
 * =============================================================================
 * БОСС-ФАЙТ «ХЛЭПЭТЭН» (BossManager)
 * =============================================================================
 * Управляет бродячим боссом Хлэпэтэн в мире, триггером катсцены на клавишу F,
 * выезжающей из-под земли неразрушимой ареной, музыкой boss_ost.mp3,
 * 3 фазами (300 -> 200 -> 100 HP), атаками (задавливание, прыжок-волна,
 * лазеры из глаз), HUD здоровья сверху/слева, кнопками ударов и MP-синхронизацией.
 * =============================================================================
 */

export class BossManager {
    constructor(ctx) {
        this.ctx = ctx;
    }

    init() {
        const ctx = this.ctx;
        const THREE = ctx.THREE;

        const activeSfxSet = new Set();
        const playBossSfx = (name, vol = 0.8) => {
            try {
                const a = new Audio(`/sounds/boss/${name}.mp3`);
                a.volume = Math.max(0, Math.min(1, vol));
                activeSfxSet.add(a);
                a.onended = () => activeSfxSet.delete(a);
                a.play().catch(() => { activeSfxSet.delete(a); });
                return a;
            } catch (_) {
                return null;
            }
        };
        let activeLaserAudio = null;
        const stopLaserSfx = () => {
            if (activeLaserAudio) {
                try {
                    activeLaserAudio.pause();
                    activeLaserAudio.currentTime = 0;
                    activeSfxSet.delete(activeLaserAudio);
                } catch (_) {}
                activeLaserAudio = null;
            }
        };
        const playDistantLaserSfx = () => {
            stopLaserSfx();
            try {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) {
                    const fb = playBossSfx('laser', 1.0);
                    if (fb) { fb.loop = true; activeLaserAudio = fb; }
                    return;
                }
                const ac = window._bossLaserAc || (window._bossLaserAc = new AC());
                if (ac.state === 'suspended') ac.resume().catch(() => {});
                const a = new Audio('/sounds/boss/laser.mp3?v=2');
                a.loop = true;
                a.volume = 1.0;
                activeLaserAudio = a;
                activeSfxSet.add(a);
                a.onended = () => {
                    activeSfxSet.delete(a);
                    if (activeLaserAudio === a) activeLaserAudio = null;
                };
                const src = ac.createMediaElementSource(a);
                const lp = ac.createBiquadFilter();
                lp.type = 'lowpass';
                lp.frequency.value = 8000;
                const dry = ac.createGain();
                dry.gain.value = 1.75;
                const delay = ac.createDelay(1.0);
                delay.delayTime.value = 0.14;
                const echoGain = ac.createGain();
                echoGain.gain.value = 0.35;
                const pan = ac.createStereoPanner();
                if (ctx.player && ctx.player.pos && bossState.pos) {
                    const dx = bossState.pos.x - ctx.player.pos.x;
                    const dz = bossState.pos.z - ctx.player.pos.z;
                    const rightX = Math.cos(ctx.player.yaw || 0);
                    const rightZ = -Math.sin(ctx.player.yaw || 0);
                    const len = Math.max(1, Math.hypot(dx, dz));
                    pan.pan.value = Math.max(-0.9, Math.min(0.9, (dx * rightX + dz * rightZ) / len));
                }
                src.connect(lp);
                lp.connect(dry);
                dry.connect(pan);
                lp.connect(delay);
                delay.connect(echoGain);
                echoGain.connect(pan);
                pan.connect(ac.destination);
                a.play().catch(() => {
                    activeSfxSet.delete(a);
                    if (activeLaserAudio === a) activeLaserAudio = null;
                });
            } catch (_) {
                const fb = playBossSfx('laser', 1.0);
                if (fb) { fb.loop = true; activeLaserAudio = fb; }
            }
        };
        ctx.playBossSfx = playBossSfx;

        const bossState = {
            state: 'roam', // 'roam' | 'cutscene' | 'fight' | 'dead'
            hp: 300,
            maxHp: 300,
            phase: 1,
            playerHp: 100,
            playerMaxHp: 100,
            lastPlayerDamageAt: 0,
            playerRegenTimer: 0,
            blockingUntil: 0,
            punchCdUntil: 0,
            heavyCdUntil: 0,
            blockCdUntil: 0,
            playerDeadUntil: 0,
            localDead: false,
            closeKnockCd: 0,
            knockbackVx: 0,
            knockbackVz: 0,
            knockbackTimer: 0,
            pos: new THREE.Vector3(24, 3.5, -22),
            homeX: 24,
            homeY: 3.5,
            homeZ: -22,
            spawnedInBk: false,
            standDelay: 0,
            velY: 0,
            yaw: 0,
            walkPhase: 0,
            aiTimer: 1.5,
            isMoving: true,
            cutsceneTimer: 0,
            cutsceneDur: 4.8,
            arenaCenterX: 14,
            arenaCenterZ: 12,
            arenaStartY: -10,
            arenaTargetY: 10,
            arenaY: -10,
            arenaRadius: 17,
            attackCd: 2.2,
            jumping: false,
            jumpVelY: 0,
            laserCharge: 0,
            laserCooldown: 0,
            laserHitCd: 0,
            laserTarget: new THREE.Vector3(),
            waves: [],
            lasers: [],
            lightningZones: [],
            lightningBolts: [],
            ostAudio: null,
            rig: null,
            arenaGroup: null,
            hudEl: null,
            hitFlash: 0,
            respawnTimer: 0
        };
        ctx.boss = bossState;

        // Создание UI босса: сверху полоска Хлэпэтэна, слева игрока, снизу кнопки ударов
        const ensureBossHud = () => {
            if (bossState.hudEl) return bossState.hudEl;
            const wrap = document.createElement('div');
            wrap.id = 'boss-hud-overlay';
            wrap.style.cssText = 'display:none;position:fixed;inset:0;pointer-events:none;z-index:65;font-family:Inter,system-ui,sans-serif;';
            wrap.innerHTML = `
                <div style="position:fixed;top:14px;left:50%;transform:translateX(-50%);width:min(520px,88vw);background:rgba(9,11,16,0.86);border:1.5px solid rgba(239,68,68,0.65);border-radius:12px;padding:8px 14px;box-shadow:0 10px 30px rgba(0,0,0,0.65);">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
                        <span style="font-weight:900;font-size:14px;letter-spacing:0.08em;color:#fca5a5;">⚔️ ХЛЭПЭТЭН</span>
                        <span id="boss-phase-label" style="font-size:11px;font-weight:800;color:#fde047;">ФАЗА 1 • 300 / 300 HP</span>
                    </div>
                    <div style="height:12px;background:rgba(255,255,255,0.1);border-radius:999px;overflow:hidden;">
                        <div id="boss-hp-fill" style="width:100%;height:100%;background:linear-gradient(90deg,#dc2626,#f97316);transition:width 0.14s ease;"></div>
                    </div>
                </div>
                <div style="position:fixed;left:16px;top:50%;transform:translateY(-50%);width:176px;background:rgba(9,11,16,0.86);border:1.5px solid rgba(56,189,248,0.55);border-radius:12px;padding:10px 12px;box-shadow:0 8px 24px rgba(0,0,0,0.55);">
                    <div style="font-size:11px;font-weight:800;color:#7dd3fc;margin-bottom:4px;">❤️ ИГРОК</div>
                    <div id="boss-player-hp-text" style="font-size:13px;font-weight:800;color:#f8fafc;margin-bottom:5px;">100 / 100</div>
                    <div style="height:10px;background:rgba(255,255,255,0.1);border-radius:999px;overflow:hidden;">
                        <div id="boss-player-hp-fill" style="width:100%;height:100%;background:linear-gradient(90deg,#22c55e,#4ade80);transition:width 0.14s ease;"></div>
                    </div>
                </div>
                <div id="boss-action-bar" style="position:fixed;bottom:92px;left:50%;transform:translateX(-50%);display:flex;gap:10px;pointer-events:auto;">
                    <button id="btn-boss-punch" type="button" style="padding:10px 16px;border-radius:12px;border:1.5px solid rgba(250,204,21,0.7);background:rgba(15,23,42,0.92);color:#fef08a;font-weight:800;font-size:13px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,0.5);">👊 Удар [G]</button>
                    <button id="btn-boss-heavy" type="button" style="padding:10px 16px;border-radius:12px;border:1.5px solid rgba(244,63,94,0.75);background:rgba(69,10,10,0.92);color:#fecdd3;font-weight:800;font-size:13px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,0.5);">⚡ Мощный удар [H]</button>
                    <button id="btn-boss-block" type="button" style="padding:10px 14px;border-radius:12px;border:1.5px solid rgba(56,189,248,0.7);background:rgba(12,74,110,0.92);color:#bae6fd;font-weight:800;font-size:13px;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,0.5);">🛡️ Блок [B]</button>
                </div>
            `;
            document.body.appendChild(wrap);
            bossState.hudEl = wrap;
            document.getElementById('btn-boss-punch').onclick = () => ctx.bossPlayerMelee(10, false);
            document.getElementById('btn-boss-heavy').onclick = () => ctx.bossPlayerMelee(18, true);
            document.getElementById('btn-boss-block').onclick = () => ctx.bossPlayerBlock();
            return wrap;
        };

        const updateBossHud = () => {
            const hud = ensureBossHud();
            const show = bossState.state === 'fight' && !bossState.localDead;
            hud.style.display = show ? 'block' : 'none';
            if (!show) return;
            const hpPct = Math.max(0, Math.min(100, (bossState.hp / bossState.maxHp) * 100));
            const pPct = Math.max(0, Math.min(100, (bossState.playerHp / bossState.playerMaxHp) * 100));
            const fill = document.getElementById('boss-hp-fill');
            const phaseLbl = document.getElementById('boss-phase-label');
            const pFill = document.getElementById('boss-player-hp-fill');
            const pText = document.getElementById('boss-player-hp-text');
            if (fill) {
                fill.style.width = `${hpPct}%`;
                fill.style.background = bossState.phase === 3
                    ? 'linear-gradient(90deg,#9333ea,#ef4444)'
                    : (bossState.phase === 2 ? 'linear-gradient(90deg,#ea580c,#ef4444)' : 'linear-gradient(90deg,#dc2626,#f97316)');
            }
            if (phaseLbl) {
                const phTxt = bossState.phase === 3 ? 'ФИНАЛЬНАЯ СТАДИЯ' : `ФАЗА ${bossState.phase}`;
                phaseLbl.textContent = `${phTxt} • ${Math.max(0, Math.ceil(bossState.hp))} / ${bossState.maxHp} HP`;
            }
            if (pFill) pFill.style.width = `${pPct}%`;
            if (pText) pText.textContent = `${Math.max(0, Math.ceil(bossState.playerHp))} / ${bossState.playerMaxHp}`;
            const now = performance.now();
            const btnP = document.getElementById('btn-boss-punch');
            const btnH = document.getElementById('btn-boss-heavy');
            const btnB = document.getElementById('btn-boss-block');
            const kb = window._pcKeybinds || {};
            const fmt = window._formatKeyCode || ((c) => (c || '').replace(/^Key/, ''));
            if (btnP) {
                const rem = Math.max(0, (bossState.punchCdUntil - now) / 1000);
                btnP.textContent = rem > 0.05 ? `👊 Удар (${rem.toFixed(1)}с)` : `👊 Удар [${fmt(kb.bossPunch || 'KeyG')}]`;
                btnP.style.opacity = rem > 0.05 ? '0.55' : '1';
            }
            if (btnH) {
                const rem = Math.max(0, (bossState.heavyCdUntil - now) / 1000);
                btnH.textContent = rem > 0.05 ? `⚡ Мощный (${rem.toFixed(1)}с)` : `⚡ Мощный удар [${fmt(kb.bossHeavy || 'KeyH')}]`;
                btnH.style.opacity = rem > 0.05 ? '0.55' : '1';
            }
            if (btnB) {
                const rem = Math.max(0, (bossState.blockCdUntil - now) / 1000);
                btnB.textContent = rem > 0.05 ? `🛡️ Блок (${rem.toFixed(1)}с)` : `🛡️ Блок [${fmt(kb.bossBlock || 'KeyB')}]`;
                btnB.style.opacity = rem > 0.05 ? '0.55' : '1';
            }
        };

        // Загрузка GLTFLoader + /models/hlapeten.glb (скелетная модель с текстурами и анимацией mixamo.com)
        const ensureGltfLoaderForBoss = () => new Promise((resolve) => {
            const TR = window.THREE || THREE;
            if (TR && typeof TR.GLTFLoader === 'function') return resolve(true);
            const urls = [
                'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js',
                'https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js'
            ];
            const tryNext = (i) => {
                if (i >= urls.length) return resolve(false);
                const s = document.createElement('script');
                s.src = urls[i];
                s.crossOrigin = 'anonymous';
                s.onload = () => resolve(!!((window.THREE || THREE).GLTFLoader));
                s.onerror = () => tryNext(i + 1);
                document.head.appendChild(s);
            };
            tryNext(0);
        });

        const ensureBossWalk4Fbx = () => {
            if (window._bossWalk4Data || window._bossWalk4Loading) return;
            window._bossWalk4Loading = true;
            const loadWalk4 = () => {
                const TR = (window.THREE && window.THREE.FBXLoader) ? window.THREE : THREE;
                if (!TR || !TR.FBXLoader) { window._bossWalk4Loading = false; return; }
                new TR.FBXLoader().load('/emotes/walk4.fbx', (fbx) => {
                    const mixer = new TR.AnimationMixer(fbx);
                    const clip = fbx.animations && fbx.animations[0];
                    if (clip) {
                        const act = mixer.clipAction(clip);
                        act.setLoop(TR.LoopRepeat, Infinity);
                        act.play();
                    }
                    const bones = {};
                    fbx.traverse((o) => {
                        if (o.isBone && o.name) {
                            bones[o.name.replace(/^mixamorig:/i, '').replace(/^mixamorig_/i, '')] = o;
                        }
                    });
                    window._bossWalk4Data = { fbx, mixer, bones };
                    window._bossWalk4Loading = false;
                }, undefined, () => { window._bossWalk4Loading = false; });
            };
            const TR = window.THREE || THREE;
            if (TR && TR.FBXLoader) loadWalk4();
            else {
                const loadSc = (src) => new Promise((res, rej) => {
                    if (document.querySelector(`script[src="${src}"]`)) return res();
                    const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc);
                });
                loadSc('/emotes/fflate.min.js').then(() => loadSc('/emotes/FBXLoader.js')).then(loadWalk4).catch(() => { window._bossWalk4Loading = false; });
            }
        };

        // Постройка 3D-рига Хлэпэтэна (в мире обычный, на арене гигантский)
        const spawnBossRig = () => {
            if (bossState.rig && bossState.rig.root) {
                ctx.scene.remove(bossState.rig.root);
            }
            const bossCfg = {
                name: 'Хлэпэтэн',
                silhouette: 'male',
                skinColor: '#cbd5e1',
                hairColor: '#09090b',
                shirtColor: '#18181b',
                pantsColor: '#090b10',
                eyeColor: '#ef4444',
                hairStyle: 'spiky'
            };
            const rig = ctx.buildHumanoidRig(bossCfg, { isPlayer: false });
            rig.root.visible = !!bossState.spawnedInBk;

            // Триггеры глаз (зафиксированные координаты)
            if (typeof THREE.SphereGeometry === 'function' && typeof THREE.MeshBasicMaterial === 'function') {
                const trigGeo = new THREE.SphereGeometry(0.085, 12, 12);
                const trigMat = new THREE.MeshBasicMaterial({ color: 0xff2244, wireframe: false });
                const trigL = new THREE.Mesh(trigGeo, trigMat);
                const trigR = new THREE.Mesh(trigGeo, trigMat);
                trigL.position.set(0.00, 1.56, -0.02);
                trigR.position.set(0.00, 1.56, -0.02);
                trigL.visible = false;
                trigR.visible = false;
                rig.root.add(trigL, trigR);
                rig._bossEyeTrigL = trigL;
                rig._bossEyeTrigR = trigR;
            }

            // Загрузка скелетной модели /models/hlapeten.glb (текстуры) + анимации ходьбы из /models/hlapeten.fbx
            ensureGltfLoaderForBoss().then((ok) => {
                const TR = window.THREE || THREE;
                if (!ok || !TR || typeof TR.GLTFLoader !== 'function') return;
                new TR.GLTFLoader().load('/models/hlapeten.glb?v=2&nocache=1', (gltf) => {
                    const obj = gltf.scene;
                    obj.traverse((ch) => {
                        if (ch.name && ch.name.includes(':')) ch.name = ch.name.replace(/:/g, '');
                        if (ch.isMesh) {
                            const srcMats = Array.isArray(ch.material) ? ch.material : [ch.material];
                            const conv = srcMats.map((m) => {
                                const hasMap = !!(m && m.map);
                                if (hasMap && TR.sRGBEncoding) m.map.encoding = TR.sRGBEncoding;
                                return new TR.MeshLambertMaterial({
                                    map: hasMap ? m.map : null,
                                    emissive: hasMap ? new TR.Color(0xffffff) : new TR.Color(0x000000),
                                    emissiveMap: hasMap ? m.map : null,
                                    emissiveIntensity: hasMap ? 0.45 : 0,
                                    color: new TR.Color(0xffffff),
                                    vertexColors: !hasMap && !!(ch.geometry && ch.geometry.attributes && ch.geometry.attributes.color),
                                    skinning: !!ch.isSkinnedMesh,
                                    side: TR.DoubleSide
                                });
                            });
                            ch.material = Array.isArray(ch.material) ? conv : conv[0];
                            if (ch.geometry && !ch.geometry.attributes.normal) ch.geometry.computeVertexNormals();
                            ch.castShadow = true;
                            ch.receiveShadow = true;
                        }
                    });
                    const mixer = new TR.AnimationMixer(obj);
                    obj.scale.setScalar(0.95);
                    obj.position.set(0, 0, 0);
                    obj.updateMatrixWorld(true);
                    rig._bossFbxMixer = mixer;
                    if (rig.bodyPivot) {
                        rig.bodyPivot.children.forEach((c) => { c.visible = false; });
                        rig.bodyPivot.position.set(0, 0.95, 0);
                        rig.bodyPivot.rotation.set(-110 * Math.PI / 180, 0, 0);
                        rig.bodyPivot.add(obj);
                    }

                    // Подгружаем клип ходьбы из /models/hlapeten.fbx (32 кадра) и применяем на скелет GLB
                    const loadWalkClip = () => {
                        const T2 = window.THREE || TR;
                        if (!T2 || typeof T2.FBXLoader !== 'function') return;
                        new T2.FBXLoader().load('/models/hlapeten.fbx', (fbx) => {
                            const fClip = fbx.animations && fbx.animations[0];
                            if (!fClip) return;
                            const qTracks = fClip.tracks
                                .filter((tr) => tr.name && tr.name.endsWith('.quaternion'))
                                .map((tr) => {
                                    const cloned = tr.clone();
                                    cloned.name = cloned.name.replace(/:/g, '');
                                    return cloned;
                                });
                            if (qTracks.length > 0) {
                                const walkClip = new T2.AnimationClip('bossWalk', fClip.duration, qTracks);
                                const act = mixer.clipAction(walkClip);
                                act.setLoop(T2.LoopRepeat, Infinity);
                                act.play();
                                rig._bossFbxAction = act;
                                mixer.update(0.05);
                            }
                        });
                    };
                    if (TR && typeof TR.FBXLoader === 'function') {
                        loadWalkClip();
                    } else {
                        const loadSc = (src) => new Promise((res, rej) => {
                            if (document.querySelector(`script[src="${src}"]`)) return res();
                            const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc);
                        });
                        loadSc('/emotes/fflate.min.js')
                            .then(() => loadSc('/emotes/FBXLoader.js'))
                            .then(loadWalkClip)
                            .catch(() => {});
                    }
                }, undefined, (err) => { console.warn('[BOSS GLB] load err:', err); });
            });
            if (typeof THREE.Sprite === 'function' && typeof THREE.SpriteMaterial === 'function') {
                const c = document.createElement('canvas');
                c.width = 256; c.height = 56;
                const g = c.getContext('2d');
                g.fillStyle = 'rgba(15,23,42,0.82)';
                g.fillRect(0, 8, 256, 40);
                g.strokeStyle = '#ef4444';
                g.lineWidth = 3;
                g.strokeRect(2, 10, 252, 36);
                g.fillStyle = '#fca5a5';
                g.font = 'bold 24px Inter, sans-serif';
                g.textAlign = 'center';
                g.fillText('Хлэпэтэн', 128, 36);
                const tex = new THREE.CanvasTexture(c);
                const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
                sp.position.set(0, 2.55, 0);
                sp.scale.set(1.9, 0.42, 1);
                rig.root.add(sp);
            }
            bossState.pos.y = ctx.getSurfaceY ? ctx.getSurfaceY(bossState.pos.x, bossState.pos.z) : 3.5;
            rig.root.position.copy(bossState.pos);
            rig.root.visible = true;
            ctx.scene.add(rig.root);
            bossState.rig = rig;
        };
        spawnBossRig();

        // Постройка чёрной арены с небесной раскраской и неразрушимыми границами
        const buildArenaMesh = (cx, cz) => {
            if (bossState.arenaGroup) {
                ctx.scene.remove(bossState.arenaGroup);
            }
            const grp = new THREE.Group();
            const R = bossState.arenaRadius;

            // Текстура чёрного камня с небесно-голубыми/неоновыми прожилками
            const c = document.createElement('canvas');
            c.width = 256; c.height = 256;
            const g = c.getContext('2d');
            g.fillStyle = '#090b10';
            g.fillRect(0, 0, 256, 256);
            const skyGrad = g.createLinearGradient(0, 0, 256, 256);
            skyGrad.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
            skyGrad.addColorStop(0.5, 'rgba(14, 165, 233, 0.14)');
            skyGrad.addColorStop(1, 'rgba(168, 85, 247, 0.35)');
            g.fillStyle = skyGrad;
            g.fillRect(0, 0, 256, 256);
            g.strokeStyle = 'rgba(125, 211, 252, 0.45)';
            g.lineWidth = 4;
            g.strokeRect(4, 4, 248, 248);
            g.strokeStyle = 'rgba(56, 189, 248, 0.2)';
            g.lineWidth = 2;
            for (let p = 32; p < 256; p += 32) {
                g.beginPath(); g.moveTo(p, 0); g.lineTo(p, 256); g.stroke();
                g.beginPath(); g.moveTo(0, p); g.lineTo(256, p); g.stroke();
            }
            const tex = new THREE.CanvasTexture(c);
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set(8, 8);

            const floorMat = new THREE.MeshLambertMaterial({ map: tex });
            const floorGeo = new THREE.BoxGeometry(R * 2, 2.0, R * 2);
            const floorMesh = new THREE.Mesh(floorGeo, floorMat);
            floorMesh.position.set(0, -1.0, 0);
            floorMesh.receiveShadow = true;
            grp.add(floorMesh);

            // Небесный неоновый бортик и неразрушимые границы по периметру
            const rimMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 });
            const wallMat = new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.18, side: THREE.DoubleSide });
            const wallH = 6.5;
            const walls = [
                { x: 0, z: -R, w: R * 2, d: 0.4 },
                { x: 0, z: R, w: R * 2, d: 0.4 },
                { x: -R, z: 0, w: 0.4, d: R * 2 },
                { x: R, z: 0, w: 0.4, d: R * 2 }
            ];
            walls.forEach((wl) => {
                const rim = new THREE.Mesh(new THREE.BoxGeometry(wl.w, 0.45, wl.d), rimMat);
                rim.position.set(wl.x, 0.22, wl.z);
                grp.add(rim);
                const barrier = new THREE.Mesh(new THREE.BoxGeometry(wl.w, wallH, wl.d), wallMat);
                barrier.position.set(wl.x, wallH * 0.5, wl.z);
                grp.add(barrier);
            });
            // Угловые небесно-чёрные колонны
            const colGeo = new THREE.BoxGeometry(1.4, 9, 1.4);
            const colMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
            [[-R, -R], [R, -R], [-R, R], [R, R]].forEach(([px, pz]) => {
                const col = new THREE.Mesh(colGeo, colMat);
                col.position.set(px, 4.0, pz);
                grp.add(col);
            });

            grp.position.set(cx, bossState.arenaY, cz);
            ctx.scene.add(grp);
            bossState.arenaGroup = grp;
        };

        const stopBossOst = () => {
            if (bossState.ostAudio) {
                try { bossState.ostAudio.pause(); bossState.ostAudio.src = ''; } catch (_) {}
                bossState.ostAudio = null;
            }
        };

        const startBossOst = () => {
            stopBossOst();
            try {
                const a = new Audio('/sounds/boss/boss_ost.mp3');
                a.loop = true;
                a.volume = 0.55;
                a.play().catch(() => {});
                bossState.ostAudio = a;
            } catch (_) {}
        };

        // Запуск катсцены и арены (вызывается по F на Хлэпэтэне или по сети)
        ctx.startBossCutscene = (fromNet = false, netData = null) => {
            if (bossState.state !== 'roam') return;
            if (!fromNet) {
                playBossSfx('hit', 0.9);
                setTimeout(() => playBossSfx('laugh', 0.85), 250);
            }
            const cx = netData ? netData.cx : Math.round(bossState.pos.x);
            const cz = netData ? netData.cz : Math.round(bossState.pos.z);
            const baseY = netData ? netData.baseY : Math.max(3, Math.round(ctx.getSurfaceY(cx, cz)));

            bossState.state = 'cutscene';
            bossState.localDead = false;
            bossState.hp = 300;
            bossState.phase = 1;
            bossState.playerHp = 100;
            bossState.cutsceneTimer = 0;
            bossState.baseY = baseY;
            bossState.arenaCenterX = cx;
            bossState.arenaCenterZ = cz;
            bossState.arenaStartY = baseY - 12;
            bossState.arenaTargetY = baseY + 14;
            bossState.arenaY = bossState.arenaStartY;
            bossState.waves = [];
            bossState.lasers = [];
            bossState.attackCd = 2.0;
            bossState.noHitTimer = 0;
            bossState.healRemaining = 0;
            bossState.healTickTimer = 0;

            ctx.isBossCutscene = true;
            ctx.bossCutsceneCam = {
                pos: new THREE.Vector3(cx + Math.sin(-0.35) * 24, baseY + 5.5, cz + Math.cos(-0.35) * 24),
                lookAt: new THREE.Vector3(cx, baseY + 1.2, cz - 1.5)
            };

            buildArenaMesh(cx, cz);
            playBossSfx('arena_rise', 0.85);
            ctx.showToast('⚔️ Хлэпэтэн пробуждается! Арена поднимается из-под земли!');

            if (!fromNet && ctx.mp && ctx.mp.connected && typeof ctx.mpBroadcast === 'function') {
                ctx.mpBroadcast({ type: 'bossStart', cx, cz, baseY });
            }
        };

        ctx.tryStartBossByChat = (text) => {
            if (bossState.state !== 'roam' || !ctx.player || !ctx.player.pos || !bossState.pos) return false;
            const norm = String(text || '').toLowerCase().replace(/[^а-яёa-z]/gi, '');
            if (!norm.includes('тыжирный')) return false;
            const dx = ctx.player.pos.x - bossState.pos.x;
            const dy = ctx.player.pos.y - bossState.pos.y;
            const dz = ctx.player.pos.z - bossState.pos.z;
            if (Math.hypot(dx, dz) <= 7.0 && Math.abs(dy) <= 7.0) {
                ctx.startBossCutscene(false);
                return true;
            }
            return false;
        };

        const awardBurgerLauncher = () => {
            if (!ctx.hotbar || !ctx.hotbarCounts) return;
            let idx = ctx.hotbar.indexOf('burger_launcher');
            if (idx === -1) idx = ctx.hotbar.indexOf(null);
            if (idx === -1) idx = ctx.activeSlot || 0;
            ctx.hotbar[idx] = 'burger_launcher';
            ctx.hotbarCounts[idx] = 100;
            if (typeof ctx.renderHotbar === 'function') ctx.renderHotbar();
            if (typeof ctx.updateFirstPersonHeldBlock === 'function') ctx.updateFirstPersonHeldBlock();
            ctx.showToast('🍔 Получен Бургеромёт (100 зарядов)!');
        };
        ctx.awardBurgerLauncher = awardBurgerLauncher;

        const unlockBossSkin = () => {
            if (bossState.localDead) return;
            try {
                const already = localStorage.getItem('pilaksasa_boss_skin_unlocked_v1') === '1';
                localStorage.setItem('pilaksasa_boss_skin_unlocked_v1', '1');
                if (typeof ctx.initCharacterEditorUI === 'function') ctx.initCharacterEditorUI();
                if (!already) ctx.showToast('🏆 Открыт скин Хлэпэтэна! Открой [B], чтобы надеть его!');
            } catch (_) {}
            awardBurgerLauncher();
        };

        ctx.killLocalPlayerFromHit = () => {
            const now = performance.now();
            if (now < bossState.playerDeadUntil) return;
            bossState.playerDeadUntil = now + 4600;
            stopAllSoundsForDeath();
            showYouDiedScreen();
            bossState.playerHp = 100;
            if (ctx.player && ctx.player.pos) {
                const sy = ctx.getSurfaceY ? ctx.getSurfaceY(0, 0) : 3.5;
                ctx.player.pos.set(0, sy + 1.5, 0);
                ctx.player.vel.set(0, 0, 0);
            }
        };

        // Нанесение урона боссу (от пуль снегопулемёта или ближнего боя)
        ctx.damageBoss = (amount, fromNet = false) => {
            if (bossState.state !== 'fight' || bossState.localDead) return;
            bossState.noHitTimer = 0;
            bossState.healRemaining = 0;
            bossState.healTickTimer = 0;
            bossState.hp = Math.max(0, bossState.hp - amount);
            bossState.hitFlash = 0.22;
            playBossSfx('hit', 0.75);

            // Проверка смены стадий: 200 HP -> Фаза 2, 100 HP -> Финальная стадия
            if (bossState.hp <= 200 && bossState.phase < 2 && bossState.hp > 0) {
                bossState.phase = 2;
                playBossSfx('phase', 0.9);
                setTimeout(() => spawnRoarWaves(), 220);
                ctx.showToast('🔥 ФАЗА 2! Хлэпэтэн в ярости — берегитесь лазеров из глаз!');
            }
            if (bossState.hp <= 100 && bossState.phase < 3 && bossState.hp > 0) {
                bossState.phase = 3;
                playBossSfx('phase', 0.95);
                setTimeout(() => spawnRoarWaves(), 220);
                ctx.showToast('💀 ФИНАЛЬНАЯ СТАДИЯ! Хлэпэтэн на пределе сил!');
            }

            if (bossState.hp <= 0) {
                bossState.state = 'dead';
                bossState.respawnTimer = 18;
                bossState.deathAnimTimer = 0;
                bossState.shards = [];
                stopLaserSfx();
                stopBossOst();
                playBossSfx('death', 0.95);
                unlockBossSkin();
                if (typeof ctx.spawnConfettiBurst === 'function') {
                    ctx.spawnConfettiBurst(40, bossState.pos.clone().add(new THREE.Vector3(0, 2, 0)), false);
                }
                const shardGeo = new THREE.TetrahedronGeometry(0.42, 0);
                const shardMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.82, side: THREE.DoubleSide });
                for (let si = 0; si < 55; si++) {
                    const ang = (si / 55) * Math.PI * 2 + Math.random() * 0.5;
                    const rad = 7 + Math.random() * 9;
                    const h = 0.5 + Math.random() * 8;
                    const sm = new THREE.Mesh(shardGeo, shardMat);
                    sm.position.set(bossState.pos.x + Math.cos(ang) * rad, bossState.pos.y + h, bossState.pos.z + Math.sin(ang) * rad);
                    sm.scale.set(0.6 + Math.random() * 1.1, 1.4 + Math.random() * 1.2, 0.25);
                    sm.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
                    ctx.scene.add(sm);
                    bossState.shards.push({
                        mesh: sm,
                        offX: (Math.random() - 0.5) * 2.2,
                        offY: 0.6 + Math.random() * 3.4,
                        offZ: (Math.random() - 0.5) * 2.2,
                        spinX: (Math.random() - 0.5) * 10,
                        spinY: (Math.random() - 0.5) * 10
                    });
                }
                ctx.showToast('🏆 ПОБЕДА! Хлэпэтэн повержен!');
                updateBossHud();
                setTimeout(() => {
                    if (bossState.arenaGroup) {
                        ctx.scene.remove(bossState.arenaGroup);
                        bossState.arenaGroup = null;
                    }
                    if (bossState.shards && bossState.shards.length) {
                        bossState.shards.forEach((sh) => ctx.scene.remove(sh.mesh));
                        bossState.shards = [];
                    }
                    if (bossState.waves && bossState.waves.length) {
                        bossState.waves.forEach((w) => ctx.scene.remove(w.mesh));
                        bossState.waves = [];
                    }
                    if (bossState.lasers && bossState.lasers.length) {
                        bossState.lasers.forEach((l) => ctx.scene.remove(l.mesh));
                        bossState.lasers = [];
                    }
                    stopLaserSfx();
                    clearLaserTelegraphs();
                    if (bossState.rig && bossState.rig.root) {
                        bossState.rig.root.visible = false;
                    }
                    ctx.bossArena = null;
                    if (ctx.player && ctx.player.pos) {
                        ctx.player.pos.y = ctx.getSurfaceY(ctx.player.pos.x, ctx.player.pos.z) + 0.5;
                    }
                }, 4200);
            } else {
                updateBossHud();
            }

            if (!fromNet && ctx.mp && ctx.mp.connected && typeof ctx.mpBroadcast === 'function') {
                ctx.mpBroadcast({ type: 'bossDmg', amount, hp: bossState.hp });
            }
        };

        ctx.bossPlayerMelee = (dmg = 10, isHeavy = false) => {
            if (bossState.state !== 'fight' || performance.now() < bossState.playerDeadUntil) return;
            const now = performance.now();
            if (isHeavy && now < bossState.heavyCdUntil) {
                ctx.showToast('⏳ Мощный удар на перезарядке...');
                return;
            }
            if (!isHeavy && now < bossState.punchCdUntil) {
                return;
            }
            if (ctx.triggerArmSwing) ctx.triggerArmSwing();
            const d = ctx.player.pos.distanceTo(bossState.pos);
            if (d > 6.2) {
                ctx.showToast('Подойдите ближе к Хлэпэтэну для удара!');
                return;
            }
            if (isHeavy) bossState.heavyCdUntil = now + 2400;
            else bossState.punchCdUntil = now + 850;
            playBossSfx('punch', 0.85);
            ctx.damageBoss(dmg, false);
        };

        ctx.bossPlayerBlock = () => {
            if (bossState.state !== 'fight' || performance.now() < bossState.playerDeadUntil) return;
            const now = performance.now();
            if (now < bossState.blockCdUntil) return;
            bossState.blockingUntil = now + 1500;
            bossState.blockCdUntil = now + 3000;
            ctx.showToast('🛡️ Блок активен (1.5с)');
            updateBossHud();
        };

        // Горячие клавиши ударов во время боя с боссом (с поддержкой переназначения)
        window.addEventListener('keydown', (e) => {
            if (window._isRebindingKey) return;
            if (bossState.state !== 'fight') return;
            if (/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '')) return;
            const kb = window._pcKeybinds || {};
            if (e.code === (kb.bossPunch || 'KeyG')) ctx.bossPlayerMelee(10, false);
            else if (e.code === (kb.bossHeavy || 'KeyH')) ctx.bossPlayerMelee(18, true);
            else if (e.code === (kb.bossBlock || 'KeyB')) ctx.bossPlayerBlock();
        });

        const stopAllSoundsForDeath = () => {
            stopBossOst();
            activeSfxSet.forEach((a) => { try { a.pause(); a.src = ''; } catch (_) {} });
            activeSfxSet.clear();
            if (ctx.jukeboxes) {
                ctx.jukeboxes.forEach((jb) => { if (jb && jb.audio) { try { jb.audio.pause(); } catch (_) {} } });
            }
            if (window._menuMusicAudio) {
                try { window._menuMusicAudio.pause(); } catch (_) {}
            }
        };

        const showYouDiedScreen = () => {
            let ov = document.getElementById('boss-you-died-overlay');
            if (!ov) {
                ov = document.createElement('div');
                ov.id = 'boss-you-died-overlay';
                ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:#000;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity 0.45s ease;pointer-events:auto;';
                ov.innerHTML = '<div style="font-family:Georgia,serif;font-size:clamp(46px,9vw,108px);font-weight:700;letter-spacing:0.18em;color:#b91c1c;text-shadow:0 0 32px rgba(220,38,38,0.65);user-select:none;">YOU DIED</div>';
                document.body.appendChild(ov);
            }
            ov.style.display = 'flex';
            requestAnimationFrame(() => { ov.style.opacity = '1'; });
            try {
                const a = new Audio('/sounds/boss/you_died.mp3');
                a.volume = 1.0;
                a.play().catch(() => {});
            } catch (_) {}
            setTimeout(() => {
                ov.style.opacity = '0';
                setTimeout(() => {
                    ov.style.display = 'none';
                }, 450);
            }, 4300);
        };

        const damageLocalPlayer = (dmg) => {
            if (bossState.state !== 'fight' || bossState.localDead || performance.now() < bossState.playerDeadUntil) return;
            const now = performance.now();
            bossState.lastPlayerDamageAt = now;
            bossState.playerRegenTimer = 0;
            const actual = now < bossState.blockingUntil ? Math.ceil(dmg * 0.3) : dmg;
            bossState.playerHp = Math.max(0, bossState.playerHp - actual);
            if (bossState.playerHp <= 0) {
                bossState.playerDeadUntil = now + 4600;
                stopAllSoundsForDeath();
                showYouDiedScreen();
                bossState.playerHp = 100;
                if (ctx.player && ctx.player.pos) {
                    const sy = ctx.getSurfaceY ? ctx.getSurfaceY(0, 0) : 3.5;
                    ctx.player.pos.set(0, sy + 1.5, 0);
                    ctx.player.vel.y = 0;
                }
                const hasOtherPlayers = !!(ctx.mp && ctx.mp.connected && ctx.mp.remotes && ctx.mp.remotes.size > 0);
                if (hasOtherPlayers) {
                    bossState.localDead = true;
                    if (typeof ctx.mpBroadcast === 'function') {
                        ctx.mpBroadcast({ type: 'bossPlayerDied' });
                    }
                } else {
                    if (ctx.mp && ctx.mp.connected && typeof ctx.mpBroadcast === 'function') {
                        ctx.mpBroadcast({ type: 'bossPlayerDied' });
                    }
                    bossState.state = 'roam';
                    bossState.hp = 300;
                    bossState.phase = 1;
                    bossState.localDead = false;
                    bossState.jumping = false;
                    bossState.laserCharge = 0;
                    if (bossState.arenaGroup) { ctx.scene.remove(bossState.arenaGroup); bossState.arenaGroup = null; }
                    ctx.bossArena = null;
                    bossState.waves.forEach((w) => ctx.scene.remove(w.mesh));
                    bossState.waves = [];
                    bossState.lasers.forEach((l) => ctx.scene.remove(l.mesh));
                    bossState.lasers = [];
                    stopLaserSfx();
                    const rx = typeof bossState.homeX === 'number' ? bossState.homeX : 24;
                    const rz = typeof bossState.homeZ === 'number' ? bossState.homeZ : -22;
                    const ry = typeof bossState.homeY === 'number' ? bossState.homeY : (ctx.getSurfaceY ? ctx.getSurfaceY(rx, rz) : 3.5);
                    bossState.pos.set(rx, ry, rz);
                    bossState.vel.set(0, 0, 0);
                    if (bossState.rig && bossState.rig.root) {
                        bossState.rig.root.position.copy(bossState.pos);
                        bossState.rig.root.scale.setScalar(1.0);
                    }
                }
            } else {
                playBossSfx('hit', 0.65);
            }
            updateBossHud();
        };

        const spawnRoarWaves = () => {
            if (bossState.state !== 'fight' && bossState.state !== 'cutscene') return;
            playBossSfx(Math.random() < 0.35 ? 'scream' : 'roar', 0.95);
            ctx.bossScreenShake = Math.max(ctx.bossScreenShake || 0, 1.5);
            for (let ri = 0; ri < 3; ri++) {
                setTimeout(() => {
                    if (bossState.state !== 'fight' && bossState.state !== 'cutscene') return;
                    const ringGeo = new THREE.RingGeometry(0.7, 1.45, 36);
                    ringGeo.rotateX(-Math.PI * 0.5);
                    const col = bossState.phase === 3 ? 0xe879f9 : (bossState.phase === 2 ? 0xf97316 : 0xfacc15);
                    const ringMat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, transparent: true, opacity: 0.88 });
                    const mesh = new THREE.Mesh(ringGeo, ringMat);
                    mesh.position.set(bossState.pos.x, bossState.pos.y + 3.2, bossState.pos.z);
                    ctx.scene.add(mesh);
                    bossState.waves.push({
                        mesh,
                        origin: new THREE.Vector3(bossState.pos.x, bossState.pos.y + 3.2, bossState.pos.z),
                        radius: 0.8,
                        speed: 17.5,
                        hitLocal: true, // визуальные звуковые волны рёва
                        isRoarWave: true
                    });
                }, ri * 220);
            }
        };

        const spawnShockwave = () => {
            const ringGeo = new THREE.RingGeometry(0.6, 1.35, 36);
            ringGeo.rotateX(-Math.PI * 0.5);
            const ringMat = new THREE.MeshBasicMaterial({ color: bossState.phase === 3 ? 0xc026d3 : 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
            const mesh = new THREE.Mesh(ringGeo, ringMat);
            mesh.position.set(bossState.pos.x, bossState.arenaTargetY + 0.12, bossState.pos.z);
            ctx.scene.add(mesh);
            bossState.waves.push({
                mesh,
                origin: new THREE.Vector3(bossState.pos.x, bossState.arenaTargetY, bossState.pos.z),
                radius: 0.8,
                speed: bossState.phase === 3 ? 13.5 : 10.5,
                hitLocal: false
            });
        };

        const clearLaserTelegraphs = () => {
            if (bossState.laserTelegraphs && bossState.laserTelegraphs.length) {
                bossState.laserTelegraphs.forEach((m) => ctx.scene.remove(m));
            }
            bossState.laserTelegraphs = [];
        };

        const playLightningSfx = () => {
            try {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return;
                const ac = window._bossLaserAc || (window._bossLaserAc = new AC());
                if (ac.state === 'suspended') ac.resume().catch(() => {});
                const t = ac.currentTime;
                const osc = ac.createOscillator();
                const gain = ac.createGain();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(320, t);
                osc.frequency.exponentialRampToValueAtTime(48, t + 0.35);
                gain.gain.setValueAtTime(0.32, t);
                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
                osc.connect(gain); gain.connect(ac.destination);
                osc.start(t); osc.stop(t + 0.40);
            } catch (_) {}
        };

        const clearLightningEffects = () => {
            if (bossState.lightningZones && bossState.lightningZones.length) {
                bossState.lightningZones.forEach((z) => {
                    if (z.ring) ctx.scene.remove(z.ring);
                    if (z.fill) ctx.scene.remove(z.fill);
                    if (z.beam) ctx.scene.remove(z.beam);
                });
            }
            bossState.lightningZones = [];
            if (bossState.lightningBolts && bossState.lightningBolts.length) {
                bossState.lightningBolts.forEach((b) => ctx.scene.remove(b.mesh));
            }
            bossState.lightningBolts = [];
        };

        const startLightningAttack = (forcedStrikes = null, forcedDur = null) => {
            playBossSfx('sky_laser', 0.95);
            const radius = 2.0;
            const dur = typeof forcedDur === 'number'
                ? forcedDur
                : (bossState.phase === 3 ? 0.95 : (bossState.phase === 2 ? 1.15 : 1.35));
            const maxR = Math.max(2, (bossState.arenaRadius || 17) - 2.2);
            let strikes = forcedStrikes;
            if (!Array.isArray(strikes)) {
                const count = bossState.phase === 3 ? 3 : (bossState.phase === 2 ? 2 : 1);
                strikes = [];
                const px = (ctx.player && ctx.player.pos) ? ctx.player.pos.x : bossState.arenaCenterX;
                const pz = (ctx.player && ctx.player.pos) ? ctx.player.pos.z : bossState.arenaCenterZ;
                for (let s = 0; s < count; s++) {
                    const ox = s === 0 ? 0 : (Math.random() - 0.5) * 9.0;
                    const oz = s === 0 ? 0 : (Math.random() - 0.5) * 9.0;
                    const sx = Math.max(bossState.arenaCenterX - maxR, Math.min(bossState.arenaCenterX + maxR, px + ox));
                    const sz = Math.max(bossState.arenaCenterZ - maxR, Math.min(bossState.arenaCenterZ + maxR, pz + oz));
                    strikes.push({ x: sx, z: sz });
                }
            }
            const ay = bossState.arenaTargetY + 0.14;
            strikes.forEach((pt) => {
                const ringGeo = new THREE.RingGeometry(radius - 0.18, radius + 0.08, 36);
                ringGeo.rotateX(-Math.PI * 0.5);
                const ringMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
                const ring = new THREE.Mesh(ringGeo, ringMat);
                ring.position.set(pt.x, ay, pt.z);
                ctx.scene.add(ring);

                const fillGeo = new THREE.CircleGeometry(radius, 32);
                fillGeo.rotateX(-Math.PI * 0.5);
                const fillMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide, transparent: true, opacity: 0.38 });
                const fill = new THREE.Mesh(fillGeo, fillMat);
                fill.position.set(pt.x, ay + 0.02, pt.z);
                fill.scale.setScalar(0.05);
                ctx.scene.add(fill);

                const beamGeo = new THREE.CylinderGeometry(0.06, 0.06, 22, 6);
                const beamMat = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.45 });
                const beam = new THREE.Mesh(beamGeo, beamMat);
                beam.position.set(pt.x, ay + 11, pt.z);
                ctx.scene.add(beam);

                bossState.lightningZones.push({
                    x: pt.x,
                    z: pt.z,
                    radius,
                    timer: dur,
                    dur,
                    ring,
                    fill,
                    beam
                });
            });
        };

        const spawnLightningStrike = (x, z, radius = 2.0) => {
            ctx.bossScreenShake = Math.max(ctx.bossScreenShake || 0, 0.85);
            const ay = bossState.arenaTargetY;
            const grp = new THREE.Group();
            const beamH = 34;

            // Огромный неоновый голубой треугольный луч с неба (3 грани)
            const outerTriGeo = new THREE.CylinderGeometry(radius * 0.95, radius * 0.95, beamH, 3);
            const outerTriMat = new THREE.MeshBasicMaterial({ color: 0x00d9ff, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
            const outerTri = new THREE.Mesh(outerTriGeo, outerTriMat);
            outerTri.position.set(x, ay + beamH * 0.5, z);
            grp.add(outerTri);

            const innerTriGeo = new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, beamH, 3);
            const innerTriMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.96, side: THREE.DoubleSide });
            const innerTri = new THREE.Mesh(innerTriGeo, innerTriMat);
            innerTri.position.set(x, ay + beamH * 0.5, z);
            grp.add(innerTri);

            const flashGeo = new THREE.CircleGeometry(radius * 1.1, 32);
            flashGeo.rotateX(-Math.PI * 0.5);
            const flashMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
            const flash = new THREE.Mesh(flashGeo, flashMat);
            flash.position.set(x, ay + 0.16, z);
            grp.add(flash);

            ctx.scene.add(grp);
            bossState.lightningBolts.push({ mesh: grp, life: 0.45, maxLife: 0.45 });

            if (!bossState.localDead && ctx.player && ctx.player.pos && performance.now() >= bossState.playerDeadUntil) {
                const pd = Math.hypot(ctx.player.pos.x - x, ctx.player.pos.z - z);
                if (pd <= radius && ctx.player.pos.y < ay + 4.0) {
                    damageLocalPlayer(bossState.phase === 3 ? 28 : 22);
                }
            }
        };

        const getBossEyeOrigins = () => {
            const rig = bossState.rig;
            if (rig && rig._bossEyeTrigL && rig._bossEyeTrigR && rig.root) {
                rig.root.updateMatrixWorld(true);
                const oL = new THREE.Vector3();
                const oR = new THREE.Vector3();
                rig._bossEyeTrigL.getWorldPosition(oL);
                rig._bossEyeTrigR.getWorldPosition(oR);
                return [oL, oR];
            }
            const startY = bossState.pos.y + 4.0;
            const eyeOff = 0.35;
            const rightX = Math.cos(bossState.yaw) * eyeOff;
            const rightZ = -Math.sin(bossState.yaw) * eyeOff;
            return [
                new THREE.Vector3(bossState.pos.x - rightX, startY, bossState.pos.z - rightZ),
                new THREE.Vector3(bossState.pos.x + rightX, startY, bossState.pos.z + rightZ)
            ];
        };

        const LASER_RANGE = 42;

        const orientBeamMesh = (mesh, orig, dir, dist = LASER_RANGE) => {
            const endPt = orig.clone().addScaledVector(dir, dist);
            mesh.position.copy(orig).add(endPt).multiplyScalar(0.5);
            mesh.lookAt(endPt);
        };

        const createBeamGroup = (outerColor, coreColor) => {
            const group = new THREE.Group();
            const outerGeo = new THREE.CylinderGeometry(0.20, 0.28, LASER_RANGE, 10);
            outerGeo.rotateX(Math.PI * 0.5);
            const outerMat = new THREE.MeshBasicMaterial({
                color: outerColor,
                transparent: true,
                opacity: 0.55,
                depthWrite: false
            });
            group.add(new THREE.Mesh(outerGeo, outerMat));

            const coreGeo = new THREE.CylinderGeometry(0.075, 0.105, LASER_RANGE, 8);
            coreGeo.rotateX(Math.PI * 0.5);
            const coreMat = new THREE.MeshBasicMaterial({
                color: coreColor,
                transparent: true,
                opacity: 0.96
            });
            group.add(new THREE.Mesh(coreGeo, coreMat));
            return group;
        };

        const startLaserTelegraph = (forcedAim = null, forcedCharge = null) => {
            clearLaserTelegraphs();
            const aimNow = forcedAim
                ? new THREE.Vector3(forcedAim.x, forcedAim.y, forcedAim.z)
                : ((ctx.player && ctx.player.pos)
                    ? ctx.player.pos.clone().add(new THREE.Vector3(0, 0.55, 0))
                    : bossState.pos.clone());
            bossState.laserTarget.copy(aimNow);
            bossState.laserCharge = typeof forcedCharge === 'number'
                ? forcedCharge
                : (bossState.phase === 3 ? 0.55 : (bossState.phase === 2 ? 0.80 : 1.05));

            const origins = getBossEyeOrigins();
            origins.forEach((orig) => {
                const dx = aimNow.x - orig.x;
                const dz = aimNow.z - orig.z;
                const dy = aimNow.y - orig.y;
                const horiz = Math.max(0.5, Math.hypot(dx, dz));
                const yaw = Math.atan2(dx, dz);
                const pitch = Math.atan2(dy, horiz);
                const cp = Math.cos(pitch);
                const dir = new THREE.Vector3(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
                const tGeo = new THREE.CylinderGeometry(0.055, 0.075, LASER_RANGE, 8);
                tGeo.rotateX(Math.PI * 0.5);
                const tMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.78 });
                const tMesh = new THREE.Mesh(tGeo, tMat);
                orientBeamMesh(tMesh, orig, dir, LASER_RANGE);
                ctx.scene.add(tMesh);
                bossState.laserTelegraphs.push(tMesh);
            });
        };

        const fireEyeLasers = (forcedAim = null, forcedSweepDir = null, forcedSweepSpeed = null) => {
            clearLaserTelegraphs();
            if (!bossState.localDead) playDistantLaserSfx();
            ctx.bossScreenShake = Math.max(ctx.bossScreenShake || 0, 0.55);
            const origins = getBossEyeOrigins();
            const aimNow = forcedAim ? new THREE.Vector3(forcedAim.x, forcedAim.y, forcedAim.z) : bossState.laserTarget.clone();
            const sweepDir = typeof forcedSweepDir === 'number' ? forcedSweepDir : (Math.random() < 0.5 ? 1 : -1);
            const sweepSpeed = typeof forcedSweepSpeed === 'number'
                ? forcedSweepSpeed
                : (bossState.phase === 3 ? 1.60 : (bossState.phase === 2 ? 1.30 : 1.00));
            const sweepOffset = bossState.phase === 3 ? 0.50 : (bossState.phase === 2 ? 0.46 : 0.42);
            const life = bossState.phase === 3 ? 1.35 : (bossState.phase === 2 ? 1.25 : 1.15);
            const outerColor = bossState.phase === 3 ? 0xe11d48 : 0xff1e1e;
            const coreColor = bossState.phase === 3 ? 0xfef08a : 0xffffff;

            origins.forEach((orig, idx) => {
                const dx0 = aimNow.x - orig.x;
                const dz0 = aimNow.z - orig.z;
                const dy0 = aimNow.y - orig.y;
                const horiz0 = Math.max(0.5, Math.hypot(dx0, dz0));
                const baseYaw = Math.atan2(dx0, dz0) - sweepDir * sweepOffset;
                const pitch = Math.atan2(dy0, horiz0);

                const beam = createBeamGroup(outerColor, coreColor);
                ctx.scene.add(beam);
                bossState.lasers.push({
                    mesh: beam,
                    eyeIndex: idx,
                    orig: orig.clone(),
                    angleYaw: baseYaw,
                    pitch,
                    sweepDir,
                    sweepSpeed,
                    life,
                    maxLife: life
                });
            });
        };

        const animateBossRig = (isMoving, walkPhase, dt = 0.016) => {
            const rig = bossState.rig;
            if (!rig) return;
            if (rig._bossFbxMixer) {
                if (rig.bodyPivot) {
                    rig.bodyPivot.position.set(0, 0.95, 0);
                    rig.bodyPivot.rotation.set(-110 * Math.PI / 180, 0, 0);
                }
                if (isMoving) {
                    rig._bossFbxMixer.update(dt);
                } else if (rig._bossFbxAction) {
                    rig._bossFbxMixer.setTime(0);
                }
                return;
            }
            if (rig._bossObjPivot) {
                // Анимация ходьбы /emotes/walk4.fbx для OBJ-модели (покачивание, шаг, наклон)
                if (isMoving && window._bossWalk4Data && window._bossWalk4Data.mixer) {
                    window._bossWalk4Data.mixer.update(dt);
                    const b = window._bossWalk4Data.bones;
                    let stride = Math.sin(walkPhase) * 0.08;
                    let bob = Math.abs(Math.cos(walkPhase)) * 0.06;
                    if (b && b.LeftUpLeg && b.RightUpLeg) {
                        const vL = new THREE.Vector3(); b.LeftUpLeg.getWorldPosition(vL);
                        const vR = new THREE.Vector3(); b.RightUpLeg.getWorldPosition(vR);
                        stride = (vL.z - vR.z) * 0.25;
                    }
                    if (b && b.Hips) {
                        bob = Math.abs(b.Hips.position.y % 0.15) * 0.45;
                    }
                    rig._bossObjPivot.position.y = bob;
                    rig._bossObjPivot.rotation.set(0.06, stride * 0.5, stride * 0.35);
                } else if (isMoving) {
                    rig._bossObjPivot.position.y = Math.abs(Math.cos(walkPhase)) * 0.06;
                    rig._bossObjPivot.rotation.set(0.05, Math.sin(walkPhase) * 0.08, Math.sin(walkPhase) * 0.05);
                } else {
                    rig._bossObjPivot.position.y = 0;
                    rig._bossObjPivot.rotation.set(0, 0, 0);
                }
                return;
            }
            if (typeof rig.updateRig === 'function') {
                rig.updateRig({ speed: isMoving ? 1 : 0, walkPhase });
                return;
            }
            const sw = isMoving ? Math.sin(walkPhase) * 0.55 : 0;
            if (rig.leftLegPivot) rig.leftLegPivot.rotation.x = sw;
            if (rig.rightLegPivot) rig.rightLegPivot.rotation.x = -sw;
            if (rig.leftArmPivot) rig.leftArmPivot.rotation.x = -sw * 0.7;
            if (rig.rightArmPivot) rig.rightArmPivot.rotation.x = sw * 0.7;
        };

        ctx.applyServerBossSync = (b) => {
            if (!b) return;
            const prevState = bossState.state;
            bossState.state = b.state;
            bossState.hp = b.hp;
            bossState.phase = b.phase;
            bossState.yaw = b.yaw;
            bossState.walkPhase = b.walkPhase;
            bossState.isMoving = b.isMoving;
            bossState.arenaCenterX = b.arenaCenterX;
            bossState.arenaCenterZ = b.arenaCenterZ;
            bossState.arenaStartY = b.arenaStartY;
            bossState.arenaTargetY = b.arenaTargetY;
            bossState.arenaY = b.arenaY;
            bossState.cutsceneTimer = b.cutsceneTimer;
            if (typeof b.bkSpawned === 'boolean') bossState.spawnedInBk = b.bkSpawned;
            if (typeof b.bkX === 'number') bossState.homeX = b.bkX;
            if (typeof b.bkY === 'number') bossState.homeY = b.bkY;
            if (typeof b.bkZ === 'number') bossState.homeZ = b.bkZ;
            bossState.pos.set(b.x, b.y, b.z);
            if (bossState.rig && bossState.rig.root && b.state === 'roam') {
                bossState.rig.root.visible = !!bossState.spawnedInBk;
            }
            if (ctx.mp && ctx.mp.playerId && Array.isArray(b.deadPlayers) && b.deadPlayers.includes(ctx.mp.playerId)) {
                bossState.localDead = true;
            }
            if ((b.state === 'cutscene' || b.state === 'fight') && !bossState.arenaGroup) {
                buildArenaMesh(b.arenaCenterX, b.arenaCenterZ);
            }
            if (bossState.arenaGroup) bossState.arenaGroup.position.y = b.arenaY;
            if (bossState.localDead) {
                ctx.bossArena = null;
                ctx.isBossCutscene = false;
                ctx.bossCutsceneCam = null;
                stopBossOst();
                stopLaserSfx();
                updateBossHud();
            } else if (prevState !== 'fight' && b.state === 'fight') {
                ctx.bossArena = { cx: b.arenaCenterX, cz: b.arenaCenterZ, y: b.arenaTargetY, r: bossState.arenaRadius };
                startBossOst();
                updateBossHud();
            }
            if (prevState !== 'dead' && b.state === 'dead' && !bossState.localDead) {
                unlockBossSkin();
            }
            if (b.state === 'roam' && (bossState.arenaGroup || prevState !== 'roam' || bossState.localDead)) {
                if (bossState.arenaGroup) { ctx.scene.remove(bossState.arenaGroup); bossState.arenaGroup = null; }
                ctx.bossArena = null;
                ctx.isBossCutscene = false;
                ctx.bossCutsceneCam = null;
                if (bossState.waves && bossState.waves.length) {
                    bossState.waves.forEach((w) => ctx.scene.remove(w.mesh));
                    bossState.waves = [];
                }
                if (bossState.lasers && bossState.lasers.length) {
                    bossState.lasers.forEach((l) => ctx.scene.remove(l.mesh));
                    bossState.lasers = [];
                }
                clearLaserTelegraphs();
                clearLightningEffects();
                stopLaserSfx();
                stopBossOst();
                bossState.localDead = false;
                updateBossHud();
            }
        };

        ctx.applyServerBossEvent = (ev) => {
            if (!ev) return;
            if (ev.kind === 'reset') {
                bossState.state = 'roam';
                bossState.hp = 300;
                bossState.phase = 1;
                bossState.localDead = false;
                bossState.jumping = false;
                bossState.laserCharge = 0;
                ctx.isBossCutscene = false;
                ctx.bossCutsceneCam = null;
                if (bossState.arenaGroup) { ctx.scene.remove(bossState.arenaGroup); bossState.arenaGroup = null; }
                ctx.bossArena = null;
                if (bossState.waves && bossState.waves.length) {
                    bossState.waves.forEach((w) => ctx.scene.remove(w.mesh));
                    bossState.waves = [];
                }
                if (bossState.lasers && bossState.lasers.length) {
                    bossState.lasers.forEach((l) => ctx.scene.remove(l.mesh));
                    bossState.lasers = [];
                }
                clearLaserTelegraphs();
                clearLightningEffects();
                stopLaserSfx();
                stopBossOst();
                updateBossHud();
                return;
            }
            if (bossState.localDead) return;
            if (ev.kind === 'knockback' && ev.targetId === (ctx.mp && ctx.mp.playerId)) {
                bossState.knockbackVx = ev.nx * 36;
                bossState.knockbackVz = ev.nz * 36;
                bossState.knockbackTimer = 0.55;
                if (ctx.player && ctx.player.vel) { ctx.player.vel.y = 8.5; ctx.player.onGround = false; }
                ctx.bossScreenShake = Math.max(ctx.bossScreenShake || 0, 0.45);
                playBossSfx('stomp', 0.9);
                damageLocalPlayer(ev.dmg || 10);
            } else if (ev.kind === 'jumpLand') {
                playBossSfx('jump_stomp', 0.95);
                ctx.bossScreenShake = Math.max(ctx.bossScreenShake || 0, 1.35);
                spawnShockwave();
            } else if (ev.kind === 'laserTelegraph') {
                startLaserTelegraph(ev.aim, ev.chargeDur);
            } else if (ev.kind === 'laserFire') {
                fireEyeLasers(ev.aim, ev.sweepDir, ev.sweepSpeed);
            } else if (ev.kind === 'lightningTelegraph') {
                startLightningAttack(ev.strikes, ev.dur);
            } else if (ev.kind === 'roar') {
                spawnRoarWaves();
            }
        };

        // Главный цикл обновления босса (вызывается из game-loop.js каждый кадр)
        ctx.updateBossSystem = (dt) => {
            if (!bossState.rig || !bossState.rig.root) return;

            if (bossState.state === 'dead') {
                bossState.deathAnimTimer = (bossState.deathAnimTimer || 0) + dt;
                if (bossState.shards && bossState.shards.length) {
                    const t = bossState.deathAnimTimer;
                    if (t >= 1.5 && t < 4.0) {
                        bossState.pos.y -= 10.5 * dt;
                        bossState.rig.root.position.copy(bossState.pos);
                        bossState.rig.root.rotation.y += dt * 4.5;
                        bossState.rig.root.scale.setScalar(Math.max(0.1, 2.6 * (1 - (t - 1.5) / 2.5)));
                    }
                    for (let si = 0; si < bossState.shards.length; si++) {
                        const sh = bossState.shards[si];
                        sh.mesh.rotation.x += sh.spinX * dt;
                        sh.mesh.rotation.y += sh.spinY * dt;
                        sh.mesh.position.x += (bossState.pos.x + sh.offX - sh.mesh.position.x) * Math.min(1, dt * 5.5);
                        sh.mesh.position.y += (bossState.pos.y + sh.offY - sh.mesh.position.y) * Math.min(1, dt * 5.5);
                        sh.mesh.position.z += (bossState.pos.z + sh.offZ - sh.mesh.position.z) * Math.min(1, dt * 5.5);
                    }
                    if (t >= 4.0) {
                        bossState.shards.forEach((sh) => ctx.scene.remove(sh.mesh));
                        bossState.shards = [];
                        bossState.rig.root.visible = false;
                    }
                }
                bossState.respawnTimer -= dt;
                if (bossState.respawnTimer <= 0) {
                    bossState.state = 'roam';
                    bossState.hp = 300;
                    bossState.phase = 1;
                    bossState.spawnedInBk = false;
                    bossState.rig.root.scale.setScalar(1.0);
                    bossState.rig.root.visible = false;
                }
                return;
            }

            if (bossState.state === 'roam') {
                const isMp = !!(ctx.mp && ctx.mp.connected);
                if (!bossState.spawnedInBk) {
                    bossState.rig.root.visible = false;
                    if (ctx.player && ctx.player.pos && Array.isArray(ctx.burgerKingSpawns)) {
                        for (let i = 0; i < ctx.burgerKingSpawns.length; i++) {
                            const bk = ctx.burgerKingSpawns[i];
                            if (Math.hypot(ctx.player.pos.x - bk.x, ctx.player.pos.z - bk.z) <= 34) {
                                bossState.spawnedInBk = true;
                                bossState.homeX = bk.x;
                                bossState.homeY = bk.y;
                                bossState.homeZ = bk.z;
                                bossState.standDelay = 2.5;
                                bossState.isMoving = false;
                                bossState.pos.set(bk.x, bk.y, bk.z);
                                bossState.rig.root.visible = true;
                                if (isMp && typeof ctx.mpBroadcast === 'function') {
                                    ctx.mpBroadcast({ type: 'bossSpawnBk', x: bk.x, y: bk.y, z: bk.z });
                                }
                                break;
                            }
                        }
                    }
                    return;
                }
                bossState.rig.root.visible = true;
                if (!isMp) {
                    bossState.pos.y = bossState.homeY;
                    if (bossState.standDelay > 0) {
                        bossState.standDelay -= dt;
                        bossState.isMoving = false;
                    } else {
                        bossState.aiTimer -= dt;
                        if (bossState.aiTimer <= 0) {
                            bossState.isMoving = Math.random() < 0.72;
                            bossState.yaw += (Math.random() - 0.5) * 2.2;
                            bossState.aiTimer = 1.4 + Math.random() * 2.2;
                        }
                        if (bossState.isMoving) {
                            const spd = 1.6;
                            const nx = bossState.pos.x + Math.sin(bossState.yaw) * spd * dt;
                            const nz = bossState.pos.z + Math.cos(bossState.yaw) * spd * dt;
                            const blocked = ctx.isSolidBlockAt(nx, bossState.homeY + 0.25, nz)
                                || ctx.isSolidBlockAt(nx, bossState.homeY + 0.9, nz)
                                || ctx.isSolidBlockAt(nx, bossState.homeY + 1.6, nz);
                            if (Math.abs(nx - bossState.homeX) < 5.5 && Math.abs(nz - bossState.homeZ) < 5.5 && !blocked) {
                                bossState.pos.x = nx;
                                bossState.pos.z = nz;
                                bossState.walkPhase += dt * 7;
                            } else {
                                bossState.yaw += Math.PI * 0.6;
                            }
                        }
                    }
                    bossState.pos.y = bossState.homeY;
                }
                bossState.rig.root.position.copy(bossState.pos);
                bossState.rig.root.rotation.y = bossState.yaw;
                bossState.rig.root.scale.setScalar(1.0);
                animateBossRig(bossState.isMoving, bossState.walkPhase, dt);
                return;
            }

            if (bossState.state === 'cutscene') {
                bossState.cutsceneTimer += dt;
                const t = Math.min(1, bossState.cutsceneTimer / bossState.cutsceneDur);
                const ease = t * t * (3 - 2 * t);
                bossState.arenaY = bossState.arenaStartY + (bossState.arenaTargetY - bossState.arenaStartY) * ease;
                if (bossState.arenaGroup) bossState.arenaGroup.position.y = bossState.arenaY;

                const cx = bossState.arenaCenterX;
                const cz = bossState.arenaCenterZ;
                const baseY = typeof bossState.baseY === 'number' ? bossState.baseY : (bossState.arenaTargetY - 14);

                if (!bossState.localDead) {
                    ctx.isBossCutscene = true;
                    // Игроки стоят в ряд на земле и не могут двигаться; когда платформа доезжает до них — подхватывает вверх
                    const allIds = [];
                    if (ctx.mp && ctx.mp.playerId) allIds.push(ctx.mp.playerId);
                    else allIds.push('local');
                    if (ctx.mp && ctx.mp.remotes) {
                        ctx.mp.remotes.forEach((_, pid) => allIds.push(pid));
                    }
                    allIds.sort();
                    const myIdx = Math.max(0, allIds.indexOf((ctx.mp && ctx.mp.playerId) || 'local'));
                    const spacing = 2.2;
                    const offsetX = (myIdx - (allIds.length - 1) * 0.5) * spacing;
                    const standY = Math.max(baseY, bossState.arenaY) + 0.05;
                    if (ctx.player && ctx.player.pos) {
                        ctx.player.pos.set(cx + offsetX, standY, cz + 9);
                        ctx.player.vel.set(0, 0, 0);
                        ctx.player.yaw = 0; // смотрит на -Z (на платформу и Хлэпэтэна)
                        ctx.player.pitch = 0.08;
                    }
                } else {
                    ctx.isBossCutscene = false;
                    ctx.bossCutsceneCam = null;
                }

                // Хлэпэтэн привязан к платформе и выезжает вместе с ней
                bossState.pos.set(cx, bossState.arenaY, cz - 9);
                bossState.yaw = 0; // лицом на +Z (к игрокам)
                bossState.rig.root.position.copy(bossState.pos);
                bossState.rig.root.rotation.y = 0;
                const growScale = 1.0 + 1.6 * Math.max(0, (t - 0.35) / 0.65);
                bossState.rig.root.scale.setScalar(growScale);
                animateBossRig(false, 0);

                if (!bossState.localDead) {
                    // Кинематографическая камера издалека следит за платформой и игроками
                    const camAngle = -0.35 + t * 0.55;
                    const camDist = 24;
                    const camX = cx + Math.sin(camAngle) * camDist;
                    const camZ = cz + Math.cos(camAngle) * camDist;
                    const camY = Math.max(baseY + 5.5, bossState.arenaY + 8.5);
                    const lookY = Math.max(baseY + 1.2, bossState.arenaY + 2.0);
                    if (!ctx.bossCutsceneCam) {
                        ctx.bossCutsceneCam = { pos: new THREE.Vector3(), lookAt: new THREE.Vector3() };
                    }
                    ctx.bossCutsceneCam.pos.set(camX, camY, camZ);
                    ctx.bossCutsceneCam.lookAt.set(cx, lookY, cz - 1.5);
                }

                if (bossState.cutsceneTimer >= bossState.cutsceneDur) {
                    bossState.state = 'fight';
                    ctx.isBossCutscene = false;
                    ctx.bossCutsceneCam = null;
                    bossState.rig.root.scale.setScalar(2.6);
                    if (!bossState.localDead) {
                        ctx.bossArena = {
                            cx, cz,
                            y: bossState.arenaTargetY,
                            r: bossState.arenaRadius
                        };
                        playBossSfx('roar', 0.9);
                        startBossOst();
                    }
                    updateBossHud();
                }
                return;
            }
            ctx.isBossCutscene = false;
            ctx.bossCutsceneCam = null;

            if (bossState.state === 'fight') {
                const isMpFightNow = !!(ctx.mp && ctx.mp.connected);
                // Уменьшенная регенерация HP игрока: 1 HP каждые 0.8 сек после 5 сек без урона
                const nowMs = performance.now();
                if (!bossState.localDead && nowMs >= bossState.playerDeadUntil && bossState.playerHp < bossState.playerMaxHp) {
                    if (nowMs - (bossState.lastPlayerDamageAt || 0) >= 5000) {
                        bossState.playerRegenTimer += dt;
                        while (bossState.playerRegenTimer >= 0.8) {
                            bossState.playerRegenTimer -= 0.8;
                            bossState.playerHp = Math.min(bossState.playerMaxHp, bossState.playerHp + 1);
                        }
                    } else {
                        bossState.playerRegenTimer = 0;
                    }
                } else {
                    bossState.playerRegenTimer = 0;
                }

                // Хил босса в одиночной игре: если босса не били 10 секунд — хил по 5 HP/сек в течение 10 секунд
                if (!isMpFightNow && bossState.hp > 0 && bossState.hp < bossState.maxHp) {
                    if ((bossState.healRemaining || 0) <= 0) {
                        bossState.noHitTimer = (bossState.noHitTimer || 0) + dt;
                        if (bossState.noHitTimer >= 10) {
                            bossState.healRemaining = 10;
                            bossState.healTickTimer = 1.0;
                            ctx.showToast('💚 Хлэпэтэн восстанавливает здоровье (+5 HP/сек, 10 сек)!');
                        }
                    } else {
                        bossState.healRemaining -= dt;
                        bossState.healTickTimer = (bossState.healTickTimer || 0) + dt;
                        while (bossState.healTickTimer >= 1.0 && bossState.healRemaining >= -0.05) {
                            bossState.healTickTimer -= 1.0;
                            bossState.hp = Math.min(bossState.maxHp, bossState.hp + 5);
                        }
                        if (bossState.healRemaining <= 0) {
                            bossState.healRemaining = 0;
                            bossState.noHitTimer = 0;
                        }
                    }
                }

                // Плавный сильный отброс игрока в конец арены, если подошёл слишком близко
                if (bossState.closeKnockCd > 0) bossState.closeKnockCd -= dt;
                if (bossState.knockbackTimer > 0 && !bossState.localDead && ctx.player && ctx.player.pos) {
                    bossState.knockbackTimer = Math.max(0, bossState.knockbackTimer - dt);
                    ctx.player.pos.x += bossState.knockbackVx * dt;
                    ctx.player.pos.z += bossState.knockbackVz * dt;
                    bossState.knockbackVx *= Math.max(0, 1 - dt * 2.2);
                    bossState.knockbackVz *= Math.max(0, 1 - dt * 2.2);
                }
                // Ограничение игрока границами арены, если он ещё в бою (не погиб)
                if (!bossState.localDead && ctx.player && ctx.player.pos) {
                    const maxR = bossState.arenaRadius - 0.8;
                    ctx.player.pos.x = Math.max(bossState.arenaCenterX - maxR, Math.min(bossState.arenaCenterX + maxR, ctx.player.pos.x));
                    ctx.player.pos.z = Math.max(bossState.arenaCenterZ - maxR, Math.min(bossState.arenaCenterZ + maxR, ctx.player.pos.z));
                    if (ctx.player.pos.y < bossState.arenaTargetY) {
                        ctx.player.pos.y = bossState.arenaTargetY;
                        ctx.player.vel.y = 0;
                        ctx.player.onGround = true;
                    }
                }

                const isMpFight = !!(ctx.mp && ctx.mp.connected);
                // Преследование игрока и атаки (в мультиплеере управляется сервером)
                const toPlayer = ctx.player.pos.clone().sub(bossState.pos);
                toPlayer.y = 0;
                const dist = toPlayer.length();
                if (!isMpFight) {
                    if (dist > 0.1) {
                        bossState.yaw = Math.atan2(toPlayer.x, toPlayer.z);
                    }

                    // Если игрок подошёл слишком близко — мощный отброс в конец арены!
                    if (!bossState.localDead && dist < 3.1 && bossState.closeKnockCd <= 0 && !bossState.jumping) {
                        bossState.closeKnockCd = 1.6;
                        const nx = dist > 0.01 ? (toPlayer.x / dist) : Math.sin(bossState.yaw);
                        const nz = dist > 0.01 ? (toPlayer.z / dist) : Math.cos(bossState.yaw);
                        bossState.knockbackVx = nx * 36;
                        bossState.knockbackVz = nz * 36;
                        bossState.knockbackTimer = 0.55;
                        ctx.player.vel.y = 8.5;
                        ctx.player.onGround = false;
                        ctx.bossScreenShake = Math.max(ctx.bossScreenShake || 0, 0.45);
                        playBossSfx('stomp', 0.9);
                        damageLocalPlayer(bossState.phase === 3 ? 16 : 10);
                    }

                    const moveSpd = bossState.phase === 3 ? 4.6 : (bossState.phase === 2 ? 3.6 : 2.7);
                    const canMove = dist > 2.2 && !bossState.jumping && bossState.laserCharge <= 0 && bossState.lasers.length === 0;
                    if (canMove) {
                        bossState.pos.x += (toPlayer.x / dist) * moveSpd * dt;
                        bossState.pos.z += (toPlayer.z / dist) * moveSpd * dt;
                        bossState.walkPhase += dt * moveSpd * 2.2;
                    }

                    // Прыжок-волна
                    if (bossState.jumping) {
                        bossState.jumpVelY -= 24 * dt;
                        bossState.pos.y += bossState.jumpVelY * dt;
                        if (bossState.pos.y <= bossState.arenaTargetY) {
                            bossState.pos.y = bossState.arenaTargetY;
                            bossState.jumping = false;
                            bossState.jumpVelY = 0;
                            playBossSfx('jump_stomp', 0.95);
                            ctx.bossScreenShake = Math.max(ctx.bossScreenShake || 0, 1.35);
                            spawnShockwave();
                        }
                    } else {
                        bossState.pos.y = bossState.arenaTargetY;
                    }
                }

                // Заряд и мигание лазера из глаз (все фазы; чем выше фаза — тем быстрее)
                if (bossState.laserCharge > 0) {
                    bossState.laserCharge -= dt;
                    if (!isMpFight && bossState.laserCharge > 0.35 && ctx.player && ctx.player.pos) {
                        const trackGoal = ctx.player.pos.clone().add(new THREE.Vector3(0, 0.55, 0));
                        const trackRate = Math.min(1, dt * (bossState.phase === 3 ? 5.5 : (bossState.phase === 2 ? 4.5 : 3.5)));
                        bossState.laserTarget.lerp(trackGoal, trackRate);
                    }
                    if (bossState.laserTelegraphs && bossState.laserTelegraphs.length) {
                        const origins = getBossEyeOrigins();
                        const locked = bossState.laserCharge <= 0.35;
                        const blinkRate = locked ? 42 : (bossState.phase === 3 ? 30 : (bossState.phase === 2 ? 22 : 14));
                        const vis = Math.floor(bossState.laserCharge * blinkRate) % 2 === 0;
                        bossState.laserTelegraphs.forEach((m, idx) => {
                            const orig = origins[idx] || origins[0];
                            const dx = bossState.laserTarget.x - orig.x;
                            const dz = bossState.laserTarget.z - orig.z;
                            const dy = bossState.laserTarget.y - orig.y;
                            const horiz = Math.max(0.5, Math.hypot(dx, dz));
                            const yaw = Math.atan2(dx, dz);
                            const pitch = Math.atan2(dy, horiz);
                            const cp = Math.cos(pitch);
                            const dir = new THREE.Vector3(Math.sin(yaw) * cp, Math.sin(pitch), Math.cos(yaw) * cp);
                            orientBeamMesh(m, orig, dir, LASER_RANGE);
                            m.material.color.setHex(locked ? 0xff4500 : 0xfef08a);
                            m.visible = vis;
                        });
                    }
                    if (bossState.laserCharge <= 0) {
                        if (!isMpFight) fireEyeLasers();
                        else clearLaserTelegraphs();
                    }
                }

                // Выбор следующей атаки босса (в одиночной игре)
                if (bossState.laserCooldown > 0) bossState.laserCooldown -= dt;
                if (!isMpFight) {
                    bossState.attackCd -= dt;
                    if (bossState.attackCd <= 0 && !bossState.jumping && bossState.laserCharge <= 0 && bossState.lasers.length === 0) {
                        const roll = Math.random();
                        if (dist < 3.4 && roll < 0.30) {
                            // Задавливание вблизи
                            playBossSfx('stomp', 0.85);
                            damageLocalPlayer(bossState.phase === 3 ? 18 : 13);
                            if (dist > 0.01) {
                                ctx.player.pos.x += (toPlayer.x / dist) * 3.0;
                                ctx.player.pos.z += (toPlayer.z / dist) * 3.0;
                            }
                            bossState.attackCd = bossState.phase === 3 ? 1.5 : 2.1;
                        } else if (roll < 0.52 && bossState.laserCooldown <= 0) {
                            // Лазеры из глаз (с защитой от спама)
                            startLaserTelegraph();
                            bossState.laserCooldown = bossState.phase === 3 ? 4.5 : (bossState.phase === 2 ? 5.5 : 6.5);
                            bossState.attackCd = bossState.phase === 3 ? 1.6 : (bossState.phase === 2 ? 2.1 : 2.6);
                        } else if (roll < 0.74) {
                            // Удар молнией с неба в радиус 2 блока (с телеграфом места и времени)
                            startLightningAttack();
                            bossState.attackCd = bossState.phase === 3 ? 1.7 : 2.4;
                        } else if (roll < 0.88) {
                            // Прыжок + ударная волна (нужно подпрыгнуть!)
                            bossState.jumping = true;
                            bossState.jumpVelY = 10.5;
                            bossState.attackCd = bossState.phase === 3 ? 2.0 : 2.8;
                        } else {
                            // Редкий яростный рёв с волнами и долгой тряской экрана
                            spawnRoarWaves();
                            bossState.attackCd = bossState.phase === 3 ? 1.8 : 2.5;
                        }
                    }
                }

                // Обновление зон предупреждения и ударов молнии с неба
                for (let i = bossState.lightningZones.length - 1; i >= 0; i--) {
                    const lz = bossState.lightningZones[i];
                    lz.timer -= dt;
                    const prog = Math.max(0.05, Math.min(1, 1 - lz.timer / lz.dur));
                    if (lz.fill) lz.fill.scale.setScalar(prog);
                    if (lz.ring) {
                        lz.ring.material.color.setHex(lz.timer < 0.25 ? 0xfef08a : 0x38bdf8);
                    }
                    if (lz.beam) {
                        lz.beam.material.opacity = 0.25 + 0.55 * prog;
                    }
                    if (lz.timer <= 0) {
                        if (lz.ring) ctx.scene.remove(lz.ring);
                        if (lz.fill) ctx.scene.remove(lz.fill);
                        if (lz.beam) ctx.scene.remove(lz.beam);
                        bossState.lightningZones.splice(i, 1);
                        spawnLightningStrike(lz.x, lz.z, lz.radius);
                    }
                }
                for (let i = bossState.lightningBolts.length - 1; i >= 0; i--) {
                    const lb = bossState.lightningBolts[i];
                    lb.life -= dt;
                    const alpha = Math.max(0, lb.life / lb.maxLife);
                    lb.mesh.traverse((ch) => { if (ch.material) ch.material.opacity = alpha; });
                    if (lb.life <= 0) {
                        ctx.scene.remove(lb.mesh);
                        bossState.lightningBolts.splice(i, 1);
                    }
                }

                // Обновление ударных волн (проверка прыжка игрока)
                for (let i = bossState.waves.length - 1; i >= 0; i--) {
                    const w = bossState.waves[i];
                    w.radius += w.speed * dt;
                    w.mesh.scale.setScalar(w.radius);
                    w.mesh.material.opacity = Math.max(0, 1 - w.radius / (bossState.arenaRadius * 1.4));
                    if (!w.hitLocal && !bossState.localDead && ctx.player && ctx.player.pos) {
                        const pd = Math.hypot(ctx.player.pos.x - w.origin.x, ctx.player.pos.z - w.origin.z);
                        if (Math.abs(pd - w.radius) < 1.15) {
                            w.hitLocal = true;
                            if (ctx.player.pos.y - bossState.arenaTargetY < 0.75) {
                                damageLocalPlayer(bossState.phase === 3 ? 22 : 16);
                            }
                        }
                    }
                    if (w.radius > bossState.arenaRadius * 1.4) {
                        ctx.scene.remove(w.mesh);
                        bossState.waves.splice(i, 1);
                    }
                }

                // Обновление движущихся (подметающих) лучей лазера
                if (bossState.laserHitCd > 0) bossState.laserHitCd -= dt;
                const liveOrigins = bossState.lasers.length ? getBossEyeOrigins() : null;
                for (let i = bossState.lasers.length - 1; i >= 0; i--) {
                    const l = bossState.lasers[i];
                    l.life -= dt;
                    if (liveOrigins && liveOrigins[l.eyeIndex]) {
                        l.orig.copy(liveOrigins[l.eyeIndex]);
                    }
                    if (l.orig) {
                        l.angleYaw += l.sweepDir * l.sweepSpeed * dt;
                        const cp = Math.cos(l.pitch);
                        const dir = new THREE.Vector3(Math.sin(l.angleYaw) * cp, Math.sin(l.pitch), Math.cos(l.angleYaw) * cp);
                        orientBeamMesh(l.mesh, l.orig, dir, LASER_RANGE);
                        if (!bossState.localDead && bossState.laserHitCd <= 0 && ctx.player && ctx.player.pos && performance.now() >= bossState.playerDeadUntil) {
                            const pMid = ctx.player.pos.clone().add(new THREE.Vector3(0, 0.55, 0));
                            const ap = pMid.clone().sub(l.orig);
                            const proj = Math.max(0, Math.min(LASER_RANGE, ap.dot(dir)));
                            const closest = l.orig.clone().addScaledVector(dir, proj);
                            if (pMid.distanceTo(closest) < 0.72) {
                                bossState.laserHitCd = 0.55;
                                ctx.bossScreenShake = Math.max(ctx.bossScreenShake || 0, 0.25);
                                damageLocalPlayer(bossState.phase === 3 ? 18 : (bossState.phase === 2 ? 15 : 12));
                            }
                        }
                    }
                    if (l.life <= 0) {
                        ctx.scene.remove(l.mesh);
                        bossState.lasers.splice(i, 1);
                        if (bossState.lasers.length === 0) stopLaserSfx();
                    }
                }

                if (bossState.hitFlash > 0) bossState.hitFlash = Math.max(0, bossState.hitFlash - dt);
                updateBossHud();
                bossState.rig.root.position.copy(bossState.pos);
                bossState.rig.root.rotation.y = bossState.yaw;
                bossState.rig.root.scale.setScalar(2.6);
                animateBossRig(dist > 2.2 && !bossState.jumping && bossState.laserCharge <= 0 && bossState.lasers.length === 0, bossState.walkPhase, dt);
            }
        };
    }
}
