/**
 * =============================================================================
 * ГЛАВНЫЙ ИГРОВОЙ ЦИКЛ (PHYSICS & RENDER LOOP) (GameLoop)
 * =============================================================================
 * Отвечает за прогрев сцены, главный цикл animate(), физику игрока, анимацию девочек и 3-й руки, FPS-счётчик и рендер.
 * =============================================================================
 */

export class GameLoop {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.fpsDisplay = document.getElementById('fps-display');
                ctx.coordsDisplay = document.getElementById('coords-display');
                ctx.lastTime = performance.now();
                ctx.frames = 0;
                ctx.fpsTimer = 0;
                ctx._lastPerfLogAt = 0;
                ctx._perfWorstMs = 0;
                ctx._perfWorstChunksMs = 0;
                ctx._perfWorstJsMs = 0;
                ctx.animate = function animate(now) {
                    if (window._engineInstanceId !== ctx.myEngineId) return;
                    window._activeAnimFrameId = ctx.activeAnimFrameId = requestAnimationFrame(ctx.animate);
                    const _pStart = performance.now();
                    const _frameGapMs = _pStart - ctx.lastTime;
                    const dt = Math.min(0.05, Math.max(0.001, _frameGapMs / 1000));
                    ctx.lastTime = _pStart;

                    ctx.frames++;
                    ctx.fpsTimer += dt;
                    if (ctx.mp.connected && now - ctx.mp.lastSend > 33) {
                        ctx.mp.lastSend = now;
                        const pd={id:ctx.mp.playerId,nick:ctx.myNick,x:ctx.player.pos.x,y:ctx.player.pos.y,z:ctx.player.pos.z,yaw:ctx.player.yaw,step:ctx.player.stepPhase,skin:ctx.playerSkinConfig,heldItem:(ctx.hotbar&&ctx.hotbar[ctx.activeSlot])||null,emote:ctx.activeEmote||null,carrying:!!(ctx.carriedEntity||ctx.coShakingEntity),shaking:ctx.shakeMode!=='none',shakePhase: ctx.shakePhase,shakeMode: ctx.shakeMode,carriedNetId:ctx.carriedEntity?ctx.carriedEntity.netId:null,thirdArmAngle:ctx.playerRig&&ctx.playerRig.thirdArmPivot?ctx.playerRig.thirdArmPivot.rotation.x:0,thirdArmScaleZ:ctx.playerRig&&ctx.playerRig.thirdArmPivot?ctx.playerRig.thirdArmPivot.scale.z:1,thirdArmMeshLen:ctx.playerRig&&ctx.playerRig.thirdArmMesh?ctx.playerRig.thirdArmMesh.scale.y:1,thirdArmTipVisible:ctx.playerRig&&ctx.playerRig.thirdArmTip?ctx.playerRig.thirdArmTip.visible:true,stroking:ctx.strokeArmMode&&!ctx.safeMode,strokePos:ctx.strokeArmPos,thirdArmY:ctx.thirdArmOffsetY,thirdArmLen:ctx.thirdArmLength};
                        ctx.mpBroadcast({type:'player',player:pd});
                        if(ctx.carriedEntity){
                            const isShaking = ctx.shakeMode !== 'none';
                            const jiggleWave = isShaking ? Math.sin(ctx.shakePhase - 0.65) * Math.min(1.4, 0.55 + ctx.mgBoostMult * 0.25) : 0;
                            const waistWave = isShaking ? Math.sin(ctx.shakePhase - 0.35) * Math.min(1.2, 0.4 + ctx.mgBoostMult * 0.2) : 0;
                            ctx.mpBroadcast({
                                type:'entitypos',
                                netId:ctx.carriedEntity.netId,
                                x:ctx.carriedEntity.pos.x,
                                y:ctx.carriedEntity.pos.y,
                                z:ctx.carriedEntity.pos.z,
                                yaw:ctx.carriedEntity.yaw,
                                rotX:ctx.carriedEntity.rig.root.rotation.x,
                                rotY:ctx.carriedEntity.rig.root.rotation.y,
                                rotZ:ctx.carriedEntity.rig.root.rotation.z,
                                jiggleWave,
                                waistWave,
                                bustScale:ctx.animeBustScale,
                                waistScale:ctx.animeWaistScale,
                                rakActive: ctx.shakeMode === 'rak',
                                rakTime: (window._rakFbxData && window._rakFbxData.mixer) ? window._rakFbxData.mixer.time : 0,
                                buttSpread: window._buttSpread || 0
                            });
                        }
                    }
                    if (ctx.fpsTimer >= 0.5) {
                        const currentFps = Math.round(ctx.frames / ctx.fpsTimer);
                        if (ctx.fpsDisplay) ctx.fpsDisplay.textContent = String(currentFps);
                        ctx.frames = 0;
                        ctx.fpsTimer = 0;
                        if (ctx.coordsDisplay) ctx.coordsDisplay.textContent = `${Math.round(ctx.player.pos.x)},${Math.round(ctx.player.pos.y)},${Math.round(ctx.player.pos.z)}`;
                    }

                    if (ctx.worldDirty) {
                        if (!ctx.worldReady) ctx.rebuildWorldInstances();
                        else ctx.scheduleBlockSceneRebuild();
                    }

                    // Во время 3-секундной загрузки мира игрок и персонажи заморожены
                    if (window.isWorldLoading) {
                        if (!window._burgerRockets) window._burgerRockets = [];
                    if (!window._spawnBurgerRocket) {
                        const playBurgerLaunchSfx = () => {
                            try {
                                const AC = window.AudioContext || window.webkitAudioContext;
                                if (!AC) return;
                                const ac = window._burgerSfxAc || (window._burgerSfxAc = new AC());
                                if (ac.state === 'suspended') ac.resume().catch(() => {});
                                const t = ac.currentTime;
                                const osc = ac.createOscillator();
                                const gain = ac.createGain();
                                osc.type = 'triangle';
                                osc.frequency.setValueAtTime(240, t);
                                osc.frequency.exponentialRampToValueAtTime(68, t + 0.16);
                                gain.gain.setValueAtTime(0.28, t);
                                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
                                osc.connect(gain); gain.connect(ac.destination);
                                osc.start(t); osc.stop(t + 0.19);
                            } catch (_) {}
                        };
                        window._spawnBurgerRocket = (forcedOrigin = null, forcedVel = null, fromNet = false) => {
                            playBurgerLaunchSfx();
                            const dir = new ctx.THREE.Vector3();
                            let origin;
                            let vel;
                            if (forcedOrigin && forcedVel) {
                                origin = new ctx.THREE.Vector3(forcedOrigin.x, forcedOrigin.y, forcedOrigin.z);
                                vel = new ctx.THREE.Vector3(forcedVel.x, forcedVel.y, forcedVel.z);
                            } else {
                                ctx.camera.getWorldDirection(dir).normalize();
                                origin = ctx.camera.position.clone().addScaledVector(dir, 1.0);
                                vel = dir.clone().multiplyScalar(24);
                                if (ctx.mp && ctx.mp.connected && typeof ctx.mpBroadcast === 'function') {
                                    ctx.mpBroadcast({
                                        type: 'burgerRocket',
                                        x: origin.x, y: origin.y, z: origin.z,
                                        vx: vel.x, vy: vel.y, vz: vel.z
                                    });
                                }
                            }
                            const bg = new ctx.THREE.Group();
                            const bunMat = new ctx.THREE.MeshLambertMaterial({ color: 0xf59e0b });
                            const pattyMat = new ctx.THREE.MeshLambertMaterial({ color: 0x78350f });
                            const letMat = new ctx.THREE.MeshLambertMaterial({ color: 0x22c55e });
                            const b1 = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.24, 0.22, 0.09, 10), bunMat);
                            b1.position.y = -0.09;
                            const pat = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.25, 0.25, 0.08, 10), pattyMat);
                            const letM = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.26, 0.26, 0.05, 10), letMat);
                            letM.position.y = 0.06;
                            const b2 = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.24, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), bunMat);
                            b2.position.y = 0.08;
                            bg.add(b1, pat, letM, b2);
                            bg.position.copy(origin);
                            ctx.scene.add(bg);
                            window._burgerRockets.push({ mesh: bg, vel, life: 4.0, fromNet: !!fromNet });
                        };
                    }
                    if (window._burgerRockets.length) {
                        for (let i = window._burgerRockets.length - 1; i >= 0; i--) {
                            const r = window._burgerRockets[i];
                            r.life -= dt;
                            r.vel.y -= 3.2 * dt;
                            r.mesh.position.addScaledVector(r.vel, dt);
                            r.mesh.rotation.y += dt * 8;
                            r.mesh.rotation.x += dt * 4;
                            const p = r.mesh.position;
                            const gx = Math.floor(p.x + 0.5), gy = Math.floor(p.y), gz = Math.floor(p.z + 0.5);

                            let hitRemoteId = null;
                            if (ctx.mp && ctx.mp.remotes) {
                                ctx.mp.remotes.forEach((rec, pid) => {
                                    if (!hitRemoteId && rec && rec.rig && rec.rig.root && rec.rig.root.position.distanceTo(p) < 1.35) {
                                        hitRemoteId = pid;
                                    }
                                });
                            }
                            let hitEntityIdx = -1;
                            if (ctx.entities) {
                                for (let ei = 0; ei < ctx.entities.length; ei++) {
                                    const ent = ctx.entities[ei];
                                    if (ent && ent.pos && Math.hypot(ent.pos.x - p.x, ent.pos.z - p.z) < 1.25 && Math.abs((ent.pos.y + 0.9) - p.y) < 1.4) {
                                        hitEntityIdx = ei;
                                        break;
                                    }
                                }
                            }
                            let hitBoss = false;
                            if (!r.fromNet && ctx.boss && ctx.boss.state === 'fight' && ctx.boss.pos && typeof ctx.damageBoss === 'function') {
                                const bCenterY = ctx.boss.pos.y + 2.2;
                                if (Math.hypot(p.x - ctx.boss.pos.x, p.z - ctx.boss.pos.z) < 2.2 && Math.abs(p.y - bCenterY) < 2.6) {
                                    hitBoss = true;
                                }
                            }
                            const hitGround = (ctx.worldMap && ctx.keyOf && ctx.worldMap.has(ctx.keyOf(gx, gy, gz))) || p.y <= 0.1;

                            if (hitRemoteId || hitEntityIdx !== -1 || hitBoss || hitGround || r.life <= 0) {
                                if (!r.fromNet && typeof ctx.explodeTnt === 'function') {
                                    ctx.explodeTnt(gx, gy, gz);
                                } else if (r.fromNet) {
                                    if (typeof ctx.playTntSound === 'function') ctx.playTntSound('boom');
                                    if (typeof ctx.spawnConfettiBurst === 'function') ctx.spawnConfettiBurst(24, new ctx.THREE.Vector3(gx, gy + 0.5, gz), false);
                                }
                                if (hitBoss && typeof ctx.damageBoss === 'function') {
                                    ctx.damageBoss(35, false);
                                }
                                // Убиваем задетых игроков и персонажей (включая прямое попадание и радиус взрыва)
                                if (!r.fromNet && ctx.mp && ctx.mp.connected && typeof ctx.mpBroadcast === 'function') {
                                    if (hitRemoteId) ctx.mpBroadcast({ type: 'burgerKill', targetId: hitRemoteId });
                                    if (ctx.mp.remotes) {
                                        ctx.mp.remotes.forEach((rec, pid) => {
                                            if (pid !== hitRemoteId && rec && rec.rig && rec.rig.root && rec.rig.root.position.distanceTo(p) < 3.4) {
                                                ctx.mpBroadcast({ type: 'burgerKill', targetId: pid });
                                            }
                                        });
                                    }
                                }
                                if (ctx.entities) {
                                    for (let ei = ctx.entities.length - 1; ei >= 0; ei--) {
                                        const ent = ctx.entities[ei];
                                        if (ei === hitEntityIdx || (ent && ent.pos && ent.pos.distanceTo(p) < 3.4)) {
                                            if (ctx.carriedEntity === ent) ctx.carriedEntity = null;
                                            if (ent.rig && ent.rig.root) ctx.scene.remove(ent.rig.root);
                                            ctx.entities.splice(ei, 1);
                                            if (typeof ctx.updateEntityCounter === 'function') ctx.updateEntityCounter();
                                        }
                                    }
                                }
                                ctx.scene.remove(r.mesh);
                                window._burgerRockets.splice(i, 1);
                            }
                        }
                    }
                    if (!window._snowBullets) window._snowBullets = [];
                    if (!window._spawnSnowBullet) {
                        window._spawnSnowBullet = () => {
                            const dir = new ctx.THREE.Vector3();
                            ctx.camera.getWorldDirection(dir).normalize();
                            const origin = ctx.camera.position.clone().addScaledVector(dir, 0.9);
                            const geo = new ctx.THREE.SphereGeometry(0.16, 10, 8);
                            const mat = new ctx.THREE.MeshBasicMaterial({ color: 0xf8fafc });
                            const mesh = new ctx.THREE.Mesh(geo, mat);
                            mesh.position.copy(origin);
                            ctx.scene.add(mesh);
                            window._snowBullets.push({
                                mesh,
                                vel: dir.multiplyScalar(22),
                                life: 3.0
                            });
                        };
                    }
                    if (window._snowBullets.length) {
                        const snowMat = new ctx.THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 });
                        const snowGeo = new ctx.THREE.BoxGeometry(0.95, 0.08, 0.95);
                        for (let i = window._snowBullets.length - 1; i >= 0; i--) {
                            const b = window._snowBullets[i];
                            b.life -= dt;
                            b.vel.y -= 9.5 * dt;
                            b.mesh.position.addScaledVector(b.vel, dt);
                            const p = b.mesh.position;
                            const gx = Math.floor(p.x + 0.5), gy = Math.floor(p.y), gz = Math.floor(p.z + 0.5);
                            let hitPlayer = false;
                            if (typeof remotePlayers !== 'undefined' && remotePlayers && remotePlayers.forEach) {
                                remotePlayers.forEach((rec) => {
                                    if (!hitPlayer && rec && rec.rig && rec.rig.root && rec.rig.root.position.distanceTo(p) < 1.2) {
                                        hitPlayer = true;
                                    }
                                });
                            }
                            if (hitPlayer) {
                                if (typeof window.triggerSnowSplash === 'function') window.triggerSnowSplash(2.5);
                                ctx.scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                                continue;
                            }
                            if (ctx.boss && ctx.boss.state === 'fight' && ctx.boss.pos && typeof ctx.damageBoss === 'function') {
                                const bCenterY = ctx.boss.pos.y + 2.2;
                                if (Math.hypot(p.x - ctx.boss.pos.x, p.z - ctx.boss.pos.z) < 2.1 && Math.abs(p.y - bCenterY) < 2.6) {
                                    ctx.damageBoss(10, false);
                                    ctx.scene.remove(b.mesh);
                                    window._snowBullets.splice(i, 1);
                                    continue;
                                }
                            }
                            const hitGround = (ctx.worldMap && ctx.keyOf && ctx.worldMap.has(ctx.keyOf(gx, gy, gz))) || (typeof getBlockData === 'function' && getBlockData(gx, gy, gz)) || p.y <= 0.1;
                            if (hitGround || b.life <= 0) {
                                if (hitGround && typeof ctx.setBlockData === 'function' && ctx.worldMap && ctx.keyOf) {
                                    for (let dx = -1; dx <= 1; dx++) {
                                        for (let dz = -1; dz <= 1; dz++) {
                                            const px = gx + dx;
                                            const pz = gz + dz;
                                            let py = null;
                                            for (let sy = gy + 2; sy >= gy - 2; sy--) {
                                                const bt = ctx.worldMap.get(ctx.keyOf(px, sy, pz));
                                                if (bt && bt !== 'snow') { py = sy; break; }
                                            }
                                            if (py !== null) {
                                                const topType = ctx.worldMap.get(ctx.keyOf(px, py, pz));
                                                if (topType === 'grow_soil') {
                                                    ctx.setBlockData(px, py, pz, 'wet_grow_soil');
                                                } else if (topType !== 'wet_grow_soil' && !ctx.worldMap.has(ctx.keyOf(px, py + 1, pz))) {
                                                    ctx.setBlockData(px, py + 1, pz, 'snow');
                                                }
                                            }
                                        }
                                    }
                                }
                                ctx.scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                            }
                        }
                    }
                    // Рост посаженной лунной травы на увлажнённой почве под фитолампой
                    if (ctx.growingHerbs && ctx.growingHerbs.size > 0) {
                        ctx.growingHerbs.forEach((hg, hk) => {
                            const cur = ctx.worldMap && ctx.worldMap.get(hk);
                            const soil = ctx.worldMap && ctx.worldMap.get(ctx.keyOf(hg.x, hg.y - 1, hg.z));
                            if (!cur || (cur !== 'herb_sprout_1' && cur !== 'herb_sprout_2') || soil !== 'wet_grow_soil') {
                                ctx.growingHerbs.delete(hk);
                                return;
                            }
                            const elapsed = now - hg.plantedAt;
                            if (hg.stage === 1 && elapsed >= 6000) {
                                hg.stage = 2;
                                ctx.setBlockData(hg.x, hg.y, hg.z, 'herb_sprout_2');
                            } else if (hg.stage === 2 && elapsed >= 12000) {
                                ctx.setBlockData(hg.x, hg.y, hg.z, 'herb_plant');
                                ctx.growingHerbs.delete(hk);
                            }
                        });
                    }
                    // Музыка колонки у ларька (единый Audio-инстанс, макс. громкость 40%; пропадает если сломать колонку) и подсказка диалога
                    if (ctx.herbStalls && ctx.herbStalls.length > 0 && ctx.player && ctx.player.pos) {
                        let nearStall = null;
                        let closestDist = Infinity;
                        for (let i = 0; i < ctx.herbStalls.length; i++) {
                            const st = ctx.herbStalls[i];
                            const d = Math.hypot(ctx.player.pos.x - st.cx, ctx.player.pos.z - st.cz);
                            const sx = typeof st.speakerX === 'number' ? st.speakerX : (st.cx + 2);
                            const sy = typeof st.speakerY === 'number' ? st.speakerY : st.y;
                            const sz = typeof st.speakerZ === 'number' ? st.speakerZ : (st.cz + 1);
                            const hasSpeaker = !!(ctx.worldMap && ctx.keyOf && ctx.worldMap.get(ctx.keyOf(sx, sy, sz)) === 'jukebox');
                            if (hasSpeaker && d < closestDist) closestDist = d;
                            if (d < 4.6 && Math.abs(ctx.player.pos.y - st.y) < 4) nearStall = st;
                        }
                        if (closestDist < 28) {
                            if (!window._herbStallAudio) {
                                window._herbStallAudio = new Audio('https://knede4.github.io/izibridhi.mp3');
                                window._herbStallAudio.loop = true;
                                window._herbStallAudio.crossOrigin = 'anonymous';
                            }
                            window._herbStallAudio.volume = Math.max(0, Math.min(0.40, 0.40 * (1 - closestDist / 28)));
                            if (window._herbStallAudio.paused && !window._herbStallAudioBlocked) {
                                window._herbStallAudio.play().catch(() => { window._herbStallAudioBlocked = true; });
                            }
                        } else if (window._herbStallAudio && !window._herbStallAudio.paused) {
                            window._herbStallAudio.volume = 0;
                            window._herbStallAudio.pause();
                        }
                        const dWrap = document.getElementById('dealer-prompt-wrap');
                        if (dWrap) {
                            if (nearStall && !ctx.carriedEntity) {
                                const goldN = typeof ctx.countInventoryItem === 'function' ? ctx.countInventoryItem('gold_ore') : 0;
                                const dTxt = document.getElementById('dealer-prompt-text');
                                if (dTxt) {
                                    dTxt.textContent = goldN >= 5
                                        ? `🧔 Мужик: Накопил? (${goldN}/5 руды) — купи 1 порошок!`
                                        : `🧔 Мужик у ларька (Золотой руды: ${goldN}/5)`;
                                }
                                dWrap.classList.remove('hidden');
                            } else {
                                dWrap.classList.add('hidden');
                            }
                        }
                    }
                    // Обновляем громкость, 3D-стерео панораму и вылетающие ноты активных проигрывателей в радиусе 30 блоков
                    if (ctx.jukeboxes && ctx.jukeboxes.size > 0 && ctx.player && ctx.player.pos) {
                        const masterVol = typeof window._jukeboxVolume === 'number' ? window._jukeboxVolume : 0.75;
                        const rx = Math.cos(ctx.player.yaw);
                        const rz = -Math.sin(ctx.player.yaw);
                        if (!window._jukeboxNoteSprites && ctx.scene && typeof ctx.THREE.Sprite === 'function') {
                            const cols = ['#f472b6', '#38bdf8', '#facc15', '#4ade80'];
                            const syms = ['♪', '♫'];
                            window._jukeboxNoteMats = cols.map((col, idx) => {
                                const c = document.createElement('canvas'); c.width = 64; c.height = 64;
                                const g = c.getContext('2d');
                                g.font = 'bold 48px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
                                g.strokeStyle = '#0f172a'; g.lineWidth = 6; g.strokeText(syms[idx % 2], 32, 34);
                                g.fillStyle = col; g.fillText(syms[idx % 2], 32, 34);
                                const tex = new ctx.THREE.CanvasTexture(c);
                                return tex;
                            });
                            window._jukeboxNoteSprites = [];
                        }
                        ctx.jukeboxes.forEach((jb) => {
                            if (!jb || !jb.audio) return;
                            const dx = jb.x - ctx.player.pos.x;
                            const dy = jb.y - ctx.player.pos.y;
                            const dz = jb.z - ctx.player.pos.z;
                            const d = Math.hypot(dx, dy, dz);
                            const vol = d >= 30 ? 0 : Math.max(0, Math.min(1, masterVol * (1 - d / 30)));
                            if (jb.gainNode) jb.gainNode.gain.value = vol;
                            else jb.audio.volume = vol;
                            if (jb.panner) {
                                const horiz = Math.hypot(dx, dz);
                                const pan = horiz > 0.25 ? Math.max(-1, Math.min(1, (dx * rx + dz * rz) / horiz)) : 0;
                                jb.panner.pan.value = pan;
                            }
                            if (window._jukeboxNoteMats && ctx.scene && !jb.audio.paused && d < 35) {
                                // Анимация проигрывателя строго под реальный высокий/резкий бас трека
                                let bass = 0, mid = 0;
                                if (window._jukeboxAudioCtx && window._jukeboxAudioCtx.state === 'suspended') {
                                    window._jukeboxAudioCtx.resume().catch(() => {});
                                }
                                if (jb.analyser && jb.freqData) {
                                    jb.analyser.getByteFrequencyData(jb.freqData);
                                    const avg = (from, to) => {
                                        let s = 0;
                                        for (let i = from; i <= to && i < jb.freqData.length; i++) s += jb.freqData[i];
                                        return s / Math.max(1, to - from + 1) / 255;
                                    };
                                    bass = avg(0, 4);
                                    mid = avg(5, 16);
                                }
                                const prevBass = jb._prevBass || 0;
                                const bassDelta = bass - prevBass;
                                const highThresh = typeof window._jbHighThresh === 'number' ? window._jbHighThresh : 0.58;
                                const sharpDelta = typeof window._jbSharpDelta === 'number' ? window._jbSharpDelta : 0.07;
                                const jumpHigh = typeof window._jbJumpHigh === 'number' ? window._jbJumpHigh : 2.6;
                                const jumpSharp = typeof window._jbJumpSharp === 'number' ? window._jbJumpSharp : 3.5;
                                const isSharpBass = bassDelta > sharpDelta && bass > 0.30;
                                const isHighBass = bass > highThresh;
                                if (jb._y <= 0.01 && (isSharpBass || isHighBass)) {
                                    jb._vel = isSharpBass ? (jumpSharp + bass * 1.4) : (jumpHigh + bass * 1.2);
                                } else if (jb._y > 0.04 && isSharpBass) {
                                    // Если резкий бас бьёт в воздухе — резко притягивает обратно к земле
                                    jb._vel = Math.min(jb._vel, -(jumpSharp + 1.0));
                                }
                                jb._prevBass = bass;
                                jb._vel -= 22.0 * dt;
                                jb._y += jb._vel * dt;
                                if (jb._y <= 0) {
                                    if (jb._vel < -0.9) jb._squash = Math.min(0.36, Math.abs(jb._vel) / 11);
                                    jb._y = 0;
                                    jb._vel = 0;
                                }
                                jb._squash = Math.max(0, (jb._squash || 0) - dt * 3.2);
                                const jMesh = ctx.dynamicBlockMeshes && jb.key ? ctx.dynamicBlockMeshes.get(jb.key) : null;
                                if (jMesh) {
                                    const sx = 1 + jb._squash * 0.60 - (jb._y > 0.03 ? 0.09 : 0) + (bass > 0.45 ? bass * 0.08 : 0);
                                    const sy = 1 - jb._squash * 0.50 + (jb._y > 0.03 ? 0.15 : 0) + (mid > 0.4 ? mid * 0.05 : 0);
                                    jMesh.scale.set(sx, sy, sx);
                                    jMesh.position.y = jb.y + jb._y + (sy - 1) * 0.5;
                                    jMesh.rotation.z = jb._y > 0.02 ? Math.sin(now * 0.012) * (0.04 + bass * 0.10) : 0;
                                }
                                jb._noteCd = (jb._noteCd || 0) - dt;
                                if (jb._noteCd <= 0) {
                                    jb._noteCd = 0.42;
                                    const tex = window._jukeboxNoteMats[Math.floor(Math.random() * window._jukeboxNoteMats.length)];
                                    const sp = new ctx.THREE.Sprite(new ctx.THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 1, depthWrite: false }));
                                    sp.position.set(jb.x + (Math.random() - 0.5) * 0.45, jb.y + 0.65, jb.z + (Math.random() - 0.5) * 0.45);
                                    sp.scale.set(0.42, 0.42, 1);
                                    ctx.scene.add(sp);
                                    window._jukeboxNoteSprites.push({ sp, life: 1.4, maxLife: 1.4, vx: (Math.random() - 0.5) * 0.35, vz: (Math.random() - 0.5) * 0.35 });
                                }
                            }
                        });
                    }
                    if (window._jukeboxNoteSprites && window._jukeboxNoteSprites.length > 0 && ctx.scene) {
                        for (let i = window._jukeboxNoteSprites.length - 1; i >= 0; i--) {
                            const n = window._jukeboxNoteSprites[i];
                            n.life -= dt;
                            if (n.life <= 0) {
                                ctx.scene.remove(n.sp);
                                if (n.sp.material) n.sp.material.dispose();
                                window._jukeboxNoteSprites.splice(i, 1);
                            } else {
                                n.sp.position.y += dt * 0.95;
                                n.sp.position.x += n.vx * dt;
                                n.sp.position.z += n.vz * dt;
                                n.sp.material.opacity = Math.max(0, n.life / n.maxLife);
                            }
                        }
                    }
                    if (ctx.bossScreenShake > 0) {
                        ctx.bossScreenShake = Math.max(0, ctx.bossScreenShake - dt);
                        const amp = Math.min(0.65, ctx.bossScreenShake * 0.55);
                        const sx = (Math.random() - 0.5) * amp;
                        const sy = (Math.random() - 0.5) * amp;
                        const sz = (Math.random() - 0.5) * amp;
                        ctx.camera.position.x += sx;
                        ctx.camera.position.y += sy;
                        ctx.camera.position.z += sz;
                        ctx.renderer.render(ctx.scene, ctx.camera);
                        ctx.camera.position.x -= sx;
                        ctx.camera.position.y -= sy;
                        ctx.camera.position.z -= sz;
                    } else {
                        ctx.renderer.render(ctx.scene, ctx.camera);
                    }
                        return;
                    }

                    // Движение игрока и динамическая подгрузка чанков открытого мира
                    if (!ctx.isEditorOpen && !window._freecam) {
                        if (ctx.potionActiveUntil > now) {
                            ctx.potionJitterTime += dt;
                            const jitter = Math.sin(ctx.potionJitterTime * 7.3) * Math.sin(ctx.potionJitterTime * 2.1);
                            ctx.player.yaw += jitter * dt * 0.045;
                            ctx.potionButtGroup.visible = true;
                            ctx.potionEffectElapsed += dt;
                            for (let i = 0; i < ctx.potionButts.length; i++) {
                                const b = ctx.potionButts[i];
                                const c = b.cfg;
                                c.t += dt;
                                if (c.t < 0) {
                                    b.pair.visible = false;
                                    continue;
                                }
                                if (c.t >= c.dur) {
                                    c.t = -(0.8 + Math.random() * 2.2);
                                    ctx.resetPotionButtFlight(b);
                                    b.pair.visible = false;
                                    continue;
                                }
                                const u = c.t / c.dur;
                                let fade = 1;
                                if (u < 0.12) fade = u / 0.12;
                                else if (u > 0.86) fade = (1 - u) / 0.14;
                                fade = fade * fade * (3 - 2 * fade);
                                b.pair.visible = fade > 0.01;
                                if (!b.pair.visible) continue;
                                b.mat.opacity = fade * 0.88;
                                const px = c.sx + (c.ex - c.sx) * u;
                                const py = c.sy + (c.ey - c.sy) * u + Math.sin(u * Math.PI * c.waveFreq) * c.waveAmp;
                                const jig = Math.sin(ctx.potionEffectElapsed * 8.5 + i * 1.7) * 0.10;
                                b.pair.position.set(px, py, c.z);
                                b.pair.rotation.set(
                                    c.rx + Math.sin(u * Math.PI * 2) * 0.22,
                                    c.ry + Math.cos(u * Math.PI * 2) * 0.35,
                                    c.rz + Math.sin(ctx.potionEffectElapsed * 3.4 + i) * 0.14
                                );
                                b.pair.scale.set(c.s * (1 + jig), c.s * (1 - jig * 0.7), c.s * (1 + jig * 0.5));
                                const lobeWave = Math.sin(ctx.potionEffectElapsed * 9.5 + i) * 0.02;
                                b.left.position.y = -0.02 + lobeWave;
                                b.right.position.y = -0.02 - lobeWave;
                            }
                            if (now - ctx.lastEffectsHudUpdate > 250) {
                                ctx.lastEffectsHudUpdate = now;
                                ctx.updateActiveEffectsHud(now);
                            }
                            if (now >= ctx.potionNextSoundAt) {
                                ctx.potionNextSoundAt = now + 3000 + Math.random() * 3500;
                                ctx.playPotionEffectSound();
                            }
                        } else if (ctx.potionActiveUntil > 0) {
                            ctx.potionActiveUntil = 0;
                            ctx.potionNextSoundAt = 0;
                            ctx.potionButtGroup.visible = false;
                            ctx.potionOverlay?.classList.add('hidden');
                            document.body.classList.remove('potion-active');
                            ctx.updateActiveEffectsHud(now);
                            if (!ctx.potionToastWasShown) { ctx.showToast('Эффект зелья закончился.'); ctx.potionToastWasShown = true; }
                        }
                        const _pChunks0 = performance.now();
                        ctx.ensureChunksAround(ctx.player.pos.x, ctx.player.pos.z);
                        const _pChunksMs = performance.now() - _pChunks0;
                        if (_pChunksMs > ctx._perfWorstChunksMs) ctx._perfWorstChunksMs = _pChunksMs;
                        if (_frameGapMs > ctx._perfWorstMs) ctx._perfWorstMs = _frameGapMs;
                        const _pJsMs = performance.now() - _pStart;
                        if (_pJsMs > ctx._perfWorstJsMs) ctx._perfWorstJsMs = _pJsMs;
                        if (window._perfLogEnabled !== false && (_pStart - ctx._lastPerfLogAt > 1500)) {
                            ctx._lastPerfLogAt = _pStart;
                            const info = ctx.renderer && ctx.renderer.info ? ctx.renderer.info : null;
                            const payload = {
                                frameMs: +ctx._perfWorstMs.toFixed(1),
                                jsMs: +ctx._perfWorstJsMs.toFixed(1),
                                chunksMs: +ctx._perfWorstChunksMs.toFixed(1),
                                drawCalls: info && info.render ? info.render.calls : '?',
                                tris: info && info.render ? info.render.triangles : '?',
                                geoms: info && info.memory ? info.memory.geometries : '?',
                                textures: info && info.memory ? info.memory.textures : '?',
                                entities: ctx.entities ? ctx.entities.length : 0,
                                blocks: ctx.worldMap ? ctx.worldMap.size : 0
                            };
                            if (window.gameLogTag) window.gameLogTag('info', 'PERF', 'Статистика отрисовки', payload);
                            else console.log('[PERF]', payload);
                            ctx._perfWorstMs = 0;
                            ctx._perfWorstChunksMs = 0;
                            ctx._perfWorstJsMs = 0;
                        }
                        const speed = 5.6;
                        const joy = window.__joyAnalog;
                        let moveF = (joy && (Math.abs(joy.x) > 0.01 || Math.abs(joy.y) > 0.01))
                            ? -joy.y
                            : ((ctx.moveState.forward ? 1 : 0) - (ctx.moveState.backward ? 1 : 0));
                        let moveR = (joy && (Math.abs(joy.x) > 0.01 || Math.abs(joy.y) > 0.01))
                            ? joy.x
                            : ((ctx.moveState.right ? 1 : 0) - (ctx.moveState.left ? 1 : 0));
                        const moveLen = Math.hypot(moveF, moveR);
                        if (moveLen > 1) { moveF /= moveLen; moveR /= moveLen; }

                        const sinY = Math.sin(ctx.player.yaw);
                        const cosY = Math.cos(ctx.player.yaw);
                        const targetVx = (-sinY * moveF + cosY * moveR) * speed;
                        const targetVz = (-cosY * moveF - sinY * moveR) * speed;

                        const isMovingInput = Math.hypot(targetVx, targetVz) > 0.05;
                        const accelRate = isMovingInput ? 14.0 : 12.0;
                        const velAlpha = 1 - Math.exp(-accelRate * dt);
                        ctx.player.vel.x += (targetVx - ctx.player.vel.x) * velAlpha;
                        ctx.player.vel.z += (targetVz - ctx.player.vel.z) * velAlpha;
                        let vx = Math.abs(ctx.player.vel.x) < 0.01 ? 0 : ctx.player.vel.x;
                        let vz = Math.abs(ctx.player.vel.z) < 0.01 ? 0 : ctx.player.vel.z;

                        if ((ctx.carriedEntity && ctx.shakeMode !== 'none') || ctx.coShakingEntity || ctx.isBossCutscene) {
                            vx = 0;
                            vz = 0;
                            ctx.player.vel.set(0, 0, 0);
                        }

                        if (ctx.coShakingEntity) {
                            if (ctx.shakeMode !== 'none') {
                                ctx.shakePhase += dt * 13.5 * ctx.shakeSpeedMult * ctx.mgBoostMult;
                            }
                            const carrierRec = ctx.mp.remotes.get(ctx.coShakingEntity.netCarriedBy);
                            if (carrierRec && carrierRec.data) {
                                const c = carrierRec.data;
                                const dx = ctx.coShakingEntity.pos.x - c.x;
                                const dz = ctx.coShakingEntity.pos.z - c.z;
                                const len = Math.hypot(dx, dz) || 1;
                                ctx.player.pos.x = ctx.coShakingEntity.pos.x + (dx / len) * 0.92;
                                ctx.player.pos.z = ctx.coShakingEntity.pos.z + (dz / len) * 0.92;
                                ctx.player.pos.y = c.y;
                                ctx.player.yaw = c.yaw + Math.PI;
                            }
                            if (ctx.mp.connected && now - ctx.mp.lastSend > 80) {
                                ctx.mpBroadcast({ type: 'co-shake', netId: ctx.coShakingEntity.netId, active: true, mode: ctx.shakeMode });
                            }
                        }

                        const inBkModel = !!(ctx.isInsideBurgerKingBounds && ctx.isInsideBurgerKingBounds(ctx.player.pos.x, ctx.player.pos.z));
                        const isCeilingWedged = !ctx.checkPlayerCollision(ctx.player.pos.x, ctx.player.pos.y, ctx.player.pos.z, false, true)
                            && ctx.checkPlayerCollision(ctx.player.pos.x, ctx.player.pos.y, ctx.player.pos.z, false, false);
                        if (!ctx.checkPlayerCollision(ctx.player.pos.x + vx * dt, ctx.player.pos.y, ctx.player.pos.z, false, isCeilingWedged)) {
                            ctx.player.pos.x += vx * dt;
                        } else if (ctx.player.onGround && inBkModel && !ctx.checkPlayerCollision(ctx.player.pos.x + vx * dt, ctx.player.pos.y + 0.32, ctx.player.pos.z, false, isCeilingWedged)) {
                            ctx.player.pos.x += vx * dt;
                            ctx.player.pos.y += 0.30;
                        } else if (ctx.player.onGround && !inBkModel && !ctx.checkPlayerCollision(ctx.player.pos.x + vx * dt, ctx.player.pos.y + 0.55, ctx.player.pos.z, false, isCeilingWedged)) {
                            ctx.player.pos.x += vx * dt;
                            ctx.player.pos.y += 0.52;
                        }
                        if (!ctx.checkPlayerCollision(ctx.player.pos.x, ctx.player.pos.y, ctx.player.pos.z + vz * dt, false, isCeilingWedged)) {
                            ctx.player.pos.z += vz * dt;
                        } else if (ctx.player.onGround && inBkModel && !ctx.checkPlayerCollision(ctx.player.pos.x, ctx.player.pos.y + 0.32, ctx.player.pos.z + vz * dt, false, isCeilingWedged)) {
                            ctx.player.pos.z += vz * dt;
                            ctx.player.pos.y += 0.30;
                        } else if (ctx.player.onGround && !inBkModel && !ctx.checkPlayerCollision(ctx.player.pos.x, ctx.player.pos.y + 0.55, ctx.player.pos.z + vz * dt, false, isCeilingWedged)) {
                            ctx.player.pos.z += vz * dt;
                            ctx.player.pos.y += 0.52;
                        }

                        ctx.player.pos.x = Math.max(-ctx.WORLD_HALF + 2, Math.min(ctx.WORLD_HALF - 2, ctx.player.pos.x));
                        ctx.player.pos.z = Math.max(-ctx.WORLD_HALF + 2, Math.min(ctx.WORLD_HALF - 2, ctx.player.pos.z));

                        if (Math.hypot(vx, vz) > 0.1) {
                            ctx.player.stepPhase += dt * 9.5;
                        } else {
                            ctx.player.stepPhase = 0;
                        }

                        if (ctx.autoJump && ctx.player.onGround && (vx !== 0 || vz !== 0)) {
                            const blockedAhead = ctx.checkPlayerCollision(ctx.player.pos.x + vx * dt, ctx.player.pos.y, ctx.player.pos.z + vz * dt);
                            const clearAbove = !ctx.checkPlayerCollision(ctx.player.pos.x + vx * dt, ctx.player.pos.y + 1.05, ctx.player.pos.z + vz * dt);
                            if (blockedAhead && clearAbove) {
                                ctx.player.vel.y = 7.4;
                                ctx.player.onGround = false;
                            }
                        }
                        if (ctx.isBossCutscene) {
                            ctx.player.vel.y = 0;
                            ctx.player.onGround = true;
                        } else if (window._flyMode) {
                            ctx.player.vel.y = ctx.moveState.jump ? 7.0 : (window._shiftHeld ? -7.0 : 0);
                            ctx.player.pos.y += ctx.player.vel.y * dt;
                            ctx.player.onGround = false;
                        } else {
                            if (ctx.moveState.jump && ctx.player.onGround) {
                                ctx.player.vel.y = 7.4;
                                ctx.player.onGround = false;
                            }

                            ctx.player.vel.y -= 20.0 * dt;
                            const ny = ctx.player.pos.y + ctx.player.vel.y * dt;
                            if (ctx.checkPlayerCollision(ctx.player.pos.x, ny, ctx.player.pos.z, true)) {
                                if (ctx.player.vel.y < 0) ctx.player.onGround = true;
                                ctx.player.vel.y = 0;
                            } else {
                                ctx.player.pos.y = ny;
                                ctx.player.onGround = false;
                            }
                        }
                        if (ctx.player.pos.y < -26.5) {
                            ctx.player.pos.y = -26.5;
                            ctx.player.vel.y = 0;
                            ctx.player.onGround = true;
                        }
                        let hasRoof = false;
                        for (let ry = 2; ry <= 12; ry++) {
                            if (ctx.isSolidBlockAt(ctx.player.pos.x, ctx.player.pos.y + ry, ctx.player.pos.z)) { hasRoof = true; break; }
                        }
                        let nearLight = false;
                        if (hasRoof) {
                            const px = Math.round(ctx.player.pos.x), py = Math.round(ctx.player.pos.y), pz = Math.round(ctx.player.pos.z);
                            for (let dx = -5; dx <= 5 && !nearLight; dx++) {
                                for (let dy = -3; dy <= 4 && !nearLight; dy++) {
                                    for (let dz = -5; dz <= 5; dz++) {
                                        const bt = ctx.worldMap.get(ctx.keyOf(px + dx, py + dy, pz + dz));
                                        if (bt === 'torch' || bt === 'lamp') { nearLight = true; break; }
                                    }
                                }
                            }
                        }
                        const targetAmb = (hasRoof && !nearLight) ? 0.10 : 0.18;
                        const targetDir = (hasRoof && !nearLight) ? 0.12 : 1.05;
                        ctx.ambientLight.intensity += (targetAmb - ctx.ambientLight.intensity) * Math.min(1, dt * 6);
                        ctx.dirLight.intensity += (targetDir - ctx.dirLight.intensity) * Math.min(1, dt * 6);
                        if (ctx.dirLight.castShadow && ctx.dirLight.target && ctx.player && ctx.player.pos) {
                            ctx.dirLight.target.position.set(ctx.player.pos.x, ctx.player.pos.y, ctx.player.pos.z);
                            ctx.dirLight.position.set(ctx.player.pos.x + 16, ctx.player.pos.y + 28, ctx.player.pos.z + 12);
                        }
                    }

                    if (!ctx.ensureWalkFbx) {
                        const loadScriptOnce = (src) => new Promise((res, rej) => {
                            if (document.querySelector(`script[src="${src}"]`)) return res();
                            const s = document.createElement('script');
                            s.src = src;
                            s.onload = () => res();
                            s.onerror = rej;
                            document.head.appendChild(s);
                        });
                        ctx.ensureWalkFbx = () => {
                            if (window._walkFbxLoading || window._walkFbxReady) return;
                            window._walkFbxLoading = true;
                            window._walkFbxAnims = window._walkFbxAnims || {};
                            window._walkFbxPoses = window._walkFbxPoses || {};
                            const loadBoth = () => {
                                const THREE_REF = (window.THREE && window.THREE.FBXLoader) ? window.THREE : ctx.THREE;
                                if (!THREE_REF || !THREE_REF.FBXLoader) { window._walkFbxLoading = false; return; }
                                const loader = new THREE_REF.FBXLoader();
                                const loadOne = (key, url) => {
                                    loader.load(url, (fbx) => {
                                        const mixer = new THREE_REF.AnimationMixer(fbx);
                                        const clip = fbx.animations && fbx.animations[0];
                                        if (clip) {
                                            const action = mixer.clipAction(clip);
                                            action.setLoop(THREE_REF.LoopRepeat, Infinity);
                                            action.play();
                                        }
                                        const mb = {};
                                        fbx.traverse((o) => {
                                            if (o.isBone && o.name) {
                                                const short = o.name.replace(/^mixamorig:/i, '').replace(/^mixamorig_/i, '');
                                                mb[short] = o;
                                            }
                                        });
                                        window._walkFbxAnims[key] = { fbx, mixer, bones: mb };
                                        window._walkFbxReady = true;
                                    }, undefined, (e) => console.warn('[WALK FBX]', key, e));
                                };
                                loadOne('walk2', '/emotes/walk2.fbx');
                                loadOne('walk3', '/emotes/walk3.fbx');
                            };
                            if ((window.THREE && window.THREE.FBXLoader) || ctx.THREE.FBXLoader) {
                                loadBoth();
                            } else {
                                loadScriptOnce('/emotes/fflate.min.js')
                                    .then(() => loadScriptOnce('/emotes/FBXLoader.js'))
                                    .then(loadBoth)
                                    .catch(() => { window._walkFbxLoading = false; });
                            }
                        };
                        ctx.ensureWalkFbx();
                    }
                    if (window._walkFbxAnims) {
                        const THREE_REF = window.THREE || ctx.THREE;
                        if (!window._wkV0) {
                            window._wkV0 = new THREE_REF.Vector3();
                            window._wkV1 = new THREE_REF.Vector3();
                            window._wkV2 = new THREE_REF.Vector3();
                        }
                        const v0 = window._wkV0, v1 = window._wkV1, v2 = window._wkV2;
                        for (const key of ['walk2', 'walk3']) {
                            const anim = window._walkFbxAnims[key];
                            if (!anim || !anim.mixer) continue;
                            anim.mixer.update(dt);
                            anim.fbx.updateMatrixWorld(true);
                            const b = anim.bones;
                            const limbAng = (bA, bB, bC) => {
                                if (!bA || !bB) return { pitch: 0, roll: 0, bend: 0 };
                                bA.getWorldPosition(v0);
                                bB.getWorldPosition(v1);
                                const dx = v1.x - v0.x, dy = v1.y - v0.y, dz = v1.z - v0.z;
                                const pitch = Math.atan2(dz, -dy);
                                const roll = Math.atan2(dx, -dy);
                                let bend = 0;
                                if (bC) {
                                    bC.getWorldPosition(v2);
                                    const sdx = v2.x - v1.x, sdy = v2.y - v1.y, sdz = v2.z - v1.z;
                                    const sPitch = Math.atan2(sdz, -sdy);
                                    bend = Math.max(0, pitch - sPitch);
                                }
                                return { pitch, roll, bend };
                            };
                            const lLeg = limbAng(b.LeftUpLeg, b.LeftLeg, b.LeftFoot);
                            const rLeg = limbAng(b.RightUpLeg, b.RightLeg, b.RightFoot);
                            const lArm = limbAng(b.LeftArm, b.LeftForeArm, b.LeftHand);
                            const rArm = limbAng(b.RightArm, b.RightForeArm, b.RightHand);
                            window._walkFbxPoses[key] = {
                                legL: { x: lLeg.pitch, z: lLeg.roll * 0.4, shin: lLeg.bend },
                                legR: { x: rLeg.pitch, z: rLeg.roll * 0.4, shin: rLeg.bend },
                                armL: { x: lArm.pitch, z: lArm.roll * 0.35, fore: Math.max(0, lArm.bend) },
                                armR: { x: rArm.pitch, z: rArm.roll * 0.35, fore: Math.max(0, rArm.bend) }
                            };
                        }
                    }

                    // Прямая загрузка /emotes/rak.fbx через THREE.FBXLoader
                    if (!ctx.ensureRakFbx) {
                        const loadScriptOnce = (src) => new Promise((res, rej) => {
                            if (document.querySelector(`script[src="${src}"]`)) return res();
                            const s = document.createElement('script');
                            s.src = src;
                            s.onload = () => res();
                            s.onerror = rej;
                            document.head.appendChild(s);
                        });
                        ctx.ensureRakFbx = () => {
                            if (window._rakFbxData || window._rakFbxLoading) return;
                            window._rakFbxLoading = true;
                            const startLoad = () => {
                                const THREE_REF = (window.THREE && window.THREE.FBXLoader) ? window.THREE : ctx.THREE;
                                if (!THREE_REF || !THREE_REF.FBXLoader) { window._rakFbxLoading = false; return; }
                                new THREE_REF.FBXLoader().load('/emotes/rak.fbx', (fbx) => {
                                    const mixer = new THREE_REF.AnimationMixer(fbx);
                                    const clip = fbx.animations && fbx.animations[0];
                                    if (clip) {
                                        const action = mixer.clipAction(clip);
                                        action.setLoop(THREE_REF.LoopRepeat, Infinity);
                                        action.play();
                                    }
                                    const bones = {};
                                    const addBone = (k, obj) => { if (k && !bones[k]) bones[k] = obj; };
                                    fbx.traverse((o) => {
                                        if (o.isBone && o.name) {
                                            addBone(o.name, o);
                                            addBone(o.name.replace(/\./g, ''), o);
                                            addBone(o.name.replace(/_\d+$/, '').replace(/\./g, ''), o);
                                        }
                                    });
                                    let hipsMeanZ = 0, hipsScaleZ = 0.65;
                                    if (clip && clip.tracks) {
                                        const posTrack = clip.tracks.find((tr) => /^Hips.*\.position$/i.test(tr.name));
                                        if (posTrack && posTrack.values && posTrack.values.length >= 6) {
                                            let mn = Infinity, mx = -Infinity, sum = 0, cnt = 0;
                                            for (let vi = 2; vi < posTrack.values.length; vi += 3) {
                                                const zv = posTrack.values[vi];
                                                if (zv < mn) mn = zv;
                                                if (zv > mx) mx = zv;
                                                sum += zv;
                                                cnt++;
                                            }
                                            if (cnt > 0 && mx - mn > 1e-4) {
                                                hipsMeanZ = sum / cnt;
                                                hipsScaleZ = 0.35 / (mx - mn);
                                            }
                                        }
                                    }
                                    window._rakFbxData = { fbx, mixer, bones, hipsMeanZ, hipsScaleZ };
                                    window._rakFbxLoading = false;
                                }, undefined, (err) => {
                                    console.error('[RAK FBX] load error:', err);
                                    window._rakFbxLoading = false;
                                });
                            };
                            const hasFbxLoader = (window.THREE && window.THREE.FBXLoader) || (ctx.THREE && ctx.THREE.FBXLoader);
                            if (hasFbxLoader) {
                                startLoad();
                            } else {
                                loadScriptOnce('/emotes/fflate.min.js')
                                    .then(() => loadScriptOnce('/emotes/FBXLoader.js'))
                                    .then(startLoad)
                                    .catch((e) => { console.error('[RAK FBX] script load error:', e); window._rakFbxLoading = false; });
                            }
                        };
                    }

                    if (typeof ctx.updateBossSystem === 'function') {
                        ctx.updateBossSystem(dt);
                    }
                    // Система эмоций-танцев по лёгкому emotes.json
                    if (!window._emotesLoading && !window._emotesData) {
                        window._emotesLoading = true;
                        fetch('/emotes/emotes.json?v=5').then(r => r.ok ? r.json() : null).then(d => {
                            window._emotesData = d || {};
                            const loadBananaEmote = () => {
                                const TR = window.THREE || ctx.THREE;
                                if (!TR || typeof TR.FBXLoader !== 'function') {
                                    setTimeout(loadBananaEmote, 250);
                                    return;
                                }
                                new TR.FBXLoader().load('/emotes/banana.fbx', (fbx) => {
                                    const clips = (fbx && fbx.animations) || [];
                                    if (!clips.length) return;
                                    const bMap = {};
                                    fbx.traverse((o) => {
                                        if (o.isBone && o.name) bMap[o.name.toLowerCase()] = o;
                                    });
                                    const bHips = bMap.pelvis || bMap.hips;
                                    const bHead = bMap.head;
                                    const bLArm = bMap.upperarm_l || bMap.leftarm;
                                    const bRArm = bMap.upperarm_r || bMap.rightarm;
                                    const bLForeArm = bMap.lowerarm_l || bMap.leftforearm || bMap.forearm_l;
                                    const bRForeArm = bMap.lowerarm_r || bMap.rightforearm || bMap.forearm_r;
                                    const bLLeg = bMap.thigh_l || bMap.leftupleg;
                                    const bRLeg = bMap.thigh_r || bMap.rightupleg;
                                    const bLKnee = bMap.calf_l || bMap.leftleg || bMap.shin_l;
                                    const bRKnee = bMap.calf_r || bMap.rightleg || bMap.shin_r;
                                    fbx.updateMatrixWorld(true);
                                    const restQ = {};
                                    const qW = (b) => { const q = new TR.Quaternion(); if (b) b.getWorldQuaternion(q); return q; };
                                    if (bHips) restQ.hips = qW(bHips).invert();
                                    if (bHead) restQ.head = qW(bHead).invert();
                                    if (bLArm) restQ.lArm = qW(bLArm).invert();
                                    if (bRArm) restQ.rArm = qW(bRArm).invert();
                                    if (bLForeArm) restQ.lForeArm = qW(bLForeArm).invert();
                                    if (bRForeArm) restQ.rForeArm = qW(bRForeArm).invert();
                                    if (bLLeg) restQ.lLeg = qW(bLLeg).invert();
                                    if (bRLeg) restQ.rLeg = qW(bRLeg).invert();
                                    if (bLKnee) restQ.lKnee = qW(bLKnee).invert();
                                    if (bRKnee) restQ.rKnee = qW(bRKnee).invert();
                                    const restY = bHips ? bHips.getWorldPosition(new TR.Vector3()).y : 0;
                                    const fps = 30;
                                    const vTmp = new TR.Vector3();
                                    const deltaQ = (b, invQ) => {
                                        if (!b || !invQ) return new TR.Quaternion();
                                        return qW(b).multiply(invQ);
                                    };
                                    const arrFromQ = (q) => [+q.x.toFixed(4), +q.y.toFixed(4), +q.z.toFixed(4), +q.w.toFixed(4)];
                                    const localDeltaArr = (parentDelta, childB, childInvQ) => {
                                        if (!childB || !childInvQ) return [0, 0, 0, 1];
                                        const q = parentDelta.clone().invert().multiply(deltaQ(childB, childInvQ));
                                        return arrFromQ(q);
                                    };
                                    clips.forEach((clip, ci) => {
                                        const mixer = new TR.AnimationMixer(fbx);
                                        const act = mixer.clipAction(clip);
                                        act.play();
                                        const count = Math.max(1, Math.round(clip.duration * fps));
                                        const frames = [];
                                        for (let fi = 0; fi < count; fi++) {
                                            mixer.setTime(fi / fps);
                                            fbx.updateMatrixWorld(true);
                                            const dyRaw = bHips ? ((bHips.getWorldPosition(vTmp).y - restY) / 100) : 0;
                                            const qLArm = deltaQ(bLArm, restQ.lArm);
                                            const qRArm = deltaQ(bRArm, restQ.rArm);
                                            const qLLeg = deltaQ(bLLeg, restQ.lLeg);
                                            const qRLeg = deltaQ(bRLeg, restQ.rLeg);
                                            frames.push({
                                                dy: Math.max(-0.18, Math.min(0.20, +dyRaw.toFixed(4))),
                                                hips: arrFromQ(deltaQ(bHips, restQ.hips)),
                                                head: arrFromQ(deltaQ(bHead, restQ.head)),
                                                lArm: arrFromQ(qLArm),
                                                rArm: arrFromQ(qRArm),
                                                lForeArm: localDeltaArr(qLArm, bLForeArm, restQ.lForeArm),
                                                rForeArm: localDeltaArr(qRArm, bRForeArm, restQ.rForeArm),
                                                lLeg: arrFromQ(qLLeg),
                                                rLeg: arrFromQ(qRLeg),
                                                lKnee: localDeltaArr(qLLeg, bLKnee, restQ.lKnee),
                                                rKnee: localDeltaArr(qRLeg, bRKnee, restQ.rKnee)
                                            });
                                        }
                                        act.stop();
                                        mixer.uncacheClip(clip);
                                        window._emotesData['banana' + (ci + 1)] = { fps, frames };
                                    });
                                }, undefined, () => {});
                            };
                            loadBananaEmote();
                        }).catch(() => {});
                    }
                    if (!ctx.applyEmoteToRig) {
                        ctx.resetRigEmotePose = (rig, isLocalPlayer) => {
                            if (!rig) return;
                            if (rig.bodyPivot) {
                                rig.bodyPivot.rotation.set(0, 0, 0);
                                rig.bodyPivot.position.y = (isLocalPlayer && ctx.playerSkinConfig?.silhouette !== 'female') ? 1.22 : 0.9;
                            }
                            if (rig.torsoGroup) rig.torsoGroup.rotation.set(0, 0, 0);
                            if (rig.headGroup) rig.headGroup.rotation.set(0, 0, 0);
                            if (rig.leftLegPivot) rig.leftLegPivot.rotation.set(0, 0, 0);
                            if (rig.rightLegPivot) rig.rightLegPivot.rotation.set(0, 0, 0);
                            if (rig.leftKneePivot) rig.leftKneePivot.rotation.set(0, 0, 0);
                            if (rig.rightKneePivot) rig.rightKneePivot.rotation.set(0, 0, 0);
                            if (rig.leftArmPivot) { rig.leftArmPivot.rotation.set(0, 0, 0); rig.leftArmPivot.scale.y = 1; }
                            if (rig.rightArmPivot) { rig.rightArmPivot.rotation.set(0, 0, 0); rig.rightArmPivot.scale.y = 1; }
                            if (rig.leftElbowPivot) rig.leftElbowPivot.rotation.set(0, 0, 0);
                            if (rig.rightElbowPivot) rig.rightElbowPivot.rotation.set(0, 0, 0);
                            rig._rakDz = 0;
                            rig._rakBoobX = 0;
                            rig._rakButtX = 0;
                            rig._rakHairX = 0;
                        };
                        ctx.applyEmoteToRig = (rig, emoteKey, elapsedSec, isLocalPlayer) => {
                            const em = window._emotesData && window._emotesData[emoteKey];
                            if (!em || !em.frames || !em.frames.length || !rig) return;
                            const total = em.frames.length;
                            const fPos = ((elapsedSec * em.fps) % total + total) % total;
                            const i0 = Math.floor(fPos);
                            const i1 = (i0 + 1) % total;
                            const a = fPos - i0;
                            const f0 = em.frames[i0], f1 = em.frames[i1];
                            if (!window._emQ0) { window._emQ0 = new ctx.THREE.Quaternion(); window._emQ1 = new ctx.THREE.Quaternion(); }
                            const slerpQ = (obj, q0, q1) => {
                                if (!obj || !q0 || !q1 || q0.length < 4 || q1.length < 4) return;
                                window._emQ0.set(q0[0], q0[1], q0[2], q0[3]);
                                window._emQ1.set(q1[0], q1[1], q1[2], q1[3]);
                                obj.quaternion.copy(window._emQ0).slerp(window._emQ1, a);
                            };
                            if (rig.bodyPivot && !(ctx.shakeMode === 'rak' && ctx.carriedEntity && ctx.carriedEntity.rig === rig)) {
                                const baseY = (isLocalPlayer && ctx.playerSkinConfig?.silhouette !== 'female') ? 1.22 : 0.9;
                                const dyOff = Math.max(-0.18, Math.min(0.20, f0.dy + (f1.dy - f0.dy) * a));
                                rig.bodyPivot.position.y = baseY + dyOff;
                                slerpQ(rig.bodyPivot, f0.hips, f1.hips);
                            }
                            slerpQ(rig.headGroup, f0.head, f1.head);
                            slerpQ(rig.leftArmPivot, f0.lArm, f1.lArm);
                            slerpQ(rig.rightArmPivot, f0.rArm, f1.rArm);
                            slerpQ(rig.leftLegPivot, f0.lLeg, f1.lLeg);
                            slerpQ(rig.rightLegPivot, f0.rLeg, f1.rLeg);
                            if (f0.lForeArm && f1.lForeArm) {
                                slerpQ(rig.leftElbowPivot, f0.lForeArm, f1.lForeArm);
                                slerpQ(rig.rightElbowPivot, f0.rForeArm, f1.rForeArm);
                            } else {
                                const dyCrouch = Math.max(0, -(f0.dy || 0));
                                if (rig.leftElbowPivot) rig.leftElbowPivot.rotation.set(-0.28 - dyCrouch * 1.4, 0, 0);
                                if (rig.rightElbowPivot) rig.rightElbowPivot.rotation.set(-0.28 - dyCrouch * 1.4, 0, 0);
                            }
                            if (f0.lKnee && f1.lKnee) {
                                slerpQ(rig.leftKneePivot, f0.lKnee, f1.lKnee);
                                slerpQ(rig.rightKneePivot, f0.rKnee, f1.rKnee);
                            } else {
                                const dyCrouch = Math.max(0, -(f0.dy || 0));
                                const lLift = rig.leftLegPivot ? Math.max(0, -rig.leftLegPivot.rotation.x) : 0;
                                const rLift = rig.rightLegPivot ? Math.max(0, -rig.rightLegPivot.rotation.x) : 0;
                                if (rig.leftKneePivot) rig.leftKneePivot.rotation.set(Math.min(1.3, 0.10 + dyCrouch * 3.5 + lLift * 0.55), 0, 0);
                                if (rig.rightKneePivot) rig.rightKneePivot.rotation.set(Math.min(1.3, 0.10 + dyCrouch * 3.5 + rLift * 0.55), 0, 0);
                            }
                            const lerpVal = (k) => (f0[k] || 0) + ((f1[k] || 0) - (f0[k] || 0)) * a;
                            rig._rakDz = lerpVal('dz');
                            rig._rakBoobX = lerpVal('boobX');
                            rig._rakButtX = lerpVal('buttX');
                            rig._rakHairX = lerpVal('hairX');
                        };
                        ctx.startPlayerEmote = (emoteKey) => {
                            if (ctx.activeEmote === emoteKey) return;
                            if (!ctx.activeEmote && typeof ctx._preEmoteCamMode !== 'number') {
                                ctx._preEmoteCamMode = ctx.cameraMode;
                            }
                            if (ctx.cameraMode === 0) {
                                ctx.cameraMode = 2;
                                if (typeof ctx.updateCameraVisibility === 'function') ctx.updateCameraVisibility();
                            }
                            ctx.activeEmote = emoteKey;
                            ctx.emoteStartAt = performance.now();
                        };
                        ctx.stopPlayerEmote = () => {
                            if (!ctx.activeEmote) return;
                            ctx.activeEmote = null;
                            ctx.resetRigEmotePose(ctx.playerRig, true);
                            if (typeof ctx._preEmoteCamMode === 'number') {
                                ctx.cameraMode = ctx._preEmoteCamMode;
                                ctx._preEmoteCamMode = null;
                                if (typeof ctx.updateCameraVisibility === 'function') ctx.updateCameraVisibility();
                            }
                        };
                    }
                    if (ctx.activeEmote && (ctx.moveState.forward || ctx.moveState.backward || ctx.moveState.left || ctx.moveState.right || ctx.moveState.jump)) {
                        ctx.stopPlayerEmote();
                    }

                    if (ctx.isSittingOnToilet) {
                        if (ctx.moveState.forward || ctx.moveState.backward || ctx.moveState.left || ctx.moveState.right || ctx.moveState.jump) {
                            ctx.isSittingOnToilet = false;
                            ctx._toiletSeatPos = null;
                            ctx.player.pos.y += 0.85;
                            if (ctx.playerRig) ctx.resetRigEmotePose(ctx.playerRig, true);
                        } else if (ctx._toiletSeatPos) {
                            ctx.player.pos.set(ctx._toiletSeatPos.x, ctx._toiletSeatPos.y, ctx._toiletSeatPos.z);
                            ctx.player.vel.set(0, 0, 0);
                        }
                    }
                    // Анимация игрока (включая движения рук при тряске персонажа/овечки)
                    if (ctx.playerRig) {
                        ctx.playerRig.root.position.copy(ctx.player.pos);
                        ctx.playerRig.root.rotation.y = ctx.isEditorOpen ? ctx.editorPreviewYaw : (ctx.player.yaw + Math.PI);

                        if (ctx.isSittingOnToilet && !ctx.carriedEntity && !ctx.isEditorOpen) {
                            ctx.playerRig.leftLegPivot.rotation.set(-Math.PI * 0.48, 0, 0);
                            ctx.playerRig.rightLegPivot.rotation.set(-Math.PI * 0.48, 0, 0);
                            if (ctx.playerRig.leftKneePivot) ctx.playerRig.leftKneePivot.rotation.x = Math.PI * 0.46;
                            if (ctx.playerRig.rightKneePivot) ctx.playerRig.rightKneePivot.rotation.x = Math.PI * 0.46;
                            if (ctx.playerRig.leftElbowPivot) ctx.playerRig.leftElbowPivot.rotation.x = -0.35;
                            if (ctx.playerRig.rightElbowPivot) ctx.playerRig.rightElbowPivot.rotation.x = -0.35;
                            if (ctx.playerRig.bodyPivot) {
                                ctx.playerRig.bodyPivot.position.y = (ctx.playerSkinConfig?.silhouette !== 'female') ? 0.78 : 0.52;
                            }
                        } else if (ctx.activeEmote && !ctx.carriedEntity && !ctx.isEditorOpen) {
                            ctx.applyEmoteToRig(ctx.playerRig, ctx.activeEmote, (now - (ctx.emoteStartAt || now)) / 1000, true);
                        } else {
                            const legSwing = Math.sin(ctx.player.stepPhase) * 0.55;
                            ctx.playerRig.leftLegPivot.rotation.x = legSwing;
                            ctx.playerRig.rightLegPivot.rotation.x = -legSwing;
                            if (ctx.playerRig.leftKneePivot) {
                                ctx.playerRig.leftKneePivot.rotation.x = !ctx.player.onGround
                                    ? 0.55
                                    : Math.max(0.04, Math.max(0, -legSwing) * 0.85 + Math.abs(legSwing) * 0.14);
                            }
                            if (ctx.playerRig.rightKneePivot) {
                                ctx.playerRig.rightKneePivot.rotation.x = !ctx.player.onGround
                                    ? 0.35
                                    : Math.max(0.04, Math.max(0, legSwing) * 0.85 + Math.abs(legSwing) * 0.14);
                            }
                        }
                        if (typeof ctx.playerRig.updateGlbBones === 'function') {
                            ctx.playerRig.updateGlbBones(dt);
                        }

                        if (ctx.carriedEntity && !ctx.isEditorOpen) {
                            const tgtA = ctx.carriedEntity.rig && (ctx.carriedEntity.rig.leftArmTrigger || ctx.carriedEntity.rig.leftHand);
                            const tgtB = ctx.carriedEntity.rig && (ctx.carriedEntity.rig.rightArmTrigger || ctx.carriedEntity.rig.rightHand);
                            if (tgtA && tgtB && ctx.playerRig.leftArmPivot.parent && ctx.playerRig.rightArmPivot.parent) {
                                ctx.carriedEntity.rig.root.updateMatrixWorld(true);
                                ctx.playerRig.root.updateMatrixWorld(true);
                                const _wA = new ctx.THREE.Vector3(), _wB = new ctx.THREE.Vector3();
                                tgtA.getWorldPosition(_wA);
                                tgtB.getWorldPosition(_wB);
                                const _lParent = ctx.playerRig.leftArmPivot.parent;
                                const _pA = _lParent.worldToLocal(_wA.clone());
                                const _pB = _lParent.worldToLocal(_wB.clone());
                                // Pair player's left/right arm with whichever of her hands is on that side
                                // so arms never cross awkwardly when rotating the held character.
                                const targetForLeft = _pA.x >= _pB.x ? _wA : _wB;
                                const targetForRight = _pA.x >= _pB.x ? _wB : _wA;
                                const aimArm = (pivot, worldTarget) => {
                                    const parent = pivot.parent;
                                    const localTgt = parent.worldToLocal(worldTarget.clone());
                                    const dx = localTgt.x - pivot.position.x;
                                    const dy = localTgt.y - pivot.position.y;
                                    const dz = Math.max(0.2, localTgt.z - pivot.position.z);
                                    const dist = Math.hypot(dx, dy, dz);
                                    if (dist < 0.01) return;
                                    const nx = dx / dist, ny = dy / dist, nz = dz / dist;
                                    const rz = Math.asin(Math.max(-0.55, Math.min(0.55, nx)));
                                    const rx = Math.atan2(-nz, -ny);
                                    pivot.rotation.order = 'XYZ';
                                    pivot.rotation.set(rx, 0, rz);
                                    pivot.scale.y = Math.max(0.85, Math.min(2.2, dist / 0.56));
                                };
                                aimArm(ctx.playerRig.leftArmPivot, targetForLeft);
                                aimArm(ctx.playerRig.rightArmPivot, targetForRight);
                            } else if (ctx.shakeMode !== 'none') {
                                const wave = Math.sin(ctx.shakePhase);
                                if (ctx.shakeMode === 'fb') {
                                    ctx.playerRig.leftArmPivot.rotation.set(-1.32 - wave * 0.38, 0, -0.14);
                                    ctx.playerRig.rightArmPivot.rotation.set(-1.32 - wave * 0.38, 0, 0.14);
                                } else {
                                    ctx.playerRig.leftArmPivot.rotation.set(-1.36 + wave * 0.34, 0, -0.14);
                                    ctx.playerRig.rightArmPivot.rotation.set(-1.36 + wave * 0.34, 0, 0.14);
                                }
                                ctx.playerRig.leftArmPivot.scale.y = 1;
                                ctx.playerRig.rightArmPivot.scale.y = 1;
                            } else {
                                ctx.playerRig.leftArmPivot.rotation.set(-1.15, 0, -0.12);
                                ctx.playerRig.rightArmPivot.rotation.set(-1.15, 0, 0.12);
                                ctx.playerRig.leftArmPivot.scale.y = 1;
                                ctx.playerRig.rightArmPivot.scale.y = 1;
                            }
                        } else if (!ctx.activeEmote) {
                            const legSwing = Math.sin(ctx.player.stepPhase) * 0.55;
                            ctx.playerRig.leftArmPivot.rotation.z = 0;
                            ctx.playerRig.rightArmPivot.rotation.z = 0;
                            if (ctx.carriedEntity || ctx.coShakingEntity) {
                                ctx.playerRig.leftArmPivot.rotation.set(-0.85, 0, -0.14);
                                ctx.playerRig.rightArmPivot.rotation.set(-0.85, 0, 0.14);
                            } else {
                                ctx.playerRig.leftArmPivot.scale.y = 1;
                                ctx.playerRig.rightArmPivot.scale.y = 1;
                                if (ctx.armSwingTimer > 0) {
                                    ctx.armSwingTimer -= dt;
                                    ctx.playerRig.leftArmPivot.rotation.x = -1.2 * Math.sin((ctx.armSwingTimer / 0.24) * Math.PI);
                                    if (ctx.playerRig.leftElbowPivot) ctx.playerRig.leftElbowPivot.rotation.x = -0.45;
                                } else {
                                    ctx.playerRig.leftArmPivot.rotation.x = -legSwing * 0.45 - 0.15;
                                    if (ctx.playerRig.leftElbowPivot) {
                                        ctx.playerRig.leftElbowPivot.rotation.x = -0.14 - Math.max(0, -ctx.playerRig.leftArmPivot.rotation.x) * 0.55;
                                    }
                                }
                                ctx.playerRig.rightArmPivot.rotation.x = legSwing * 0.45;
                                if (ctx.playerRig.rightElbowPivot) {
                                    ctx.playerRig.rightElbowPivot.rotation.x = -0.14 - Math.max(0, -ctx.playerRig.rightArmPivot.rotation.x) * 0.55;
                                }
                            }
                        }
                    }

                    // Прогулка овечек и аниме-персонажей по рельефу открытого мира
                    for (let i = 0; i < ctx.entities.length; i++) {
                        const ent = ctx.entities[i];
                        if (ent.kind === 'anime' && ent.rig && ent.rig.root) {
                            const isHeldEnt = (ent === ctx.carriedEntity || ent === ctx.coShakingEntity);
                            const isAsuna = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka|Ичиносе Асуна|Вильгельмина|Далви|Синдерелла|Какудате Карин|Асуна \(форма\)|Сирена|Эксия|Хаясэ Юка/i.test(ent.presetKey || (ent.config && ent.config.glbUrl) || ent.name || '');
                            let targetScale = 1.00;
                            if (isAsuna) {
                                const defAsuna = typeof window._girlWorldScale === 'number' ? window._girlWorldScale : 0.30;
                                targetScale = isHeldEnt
                                    ? (typeof window._girlHeldScale === 'number' ? window._girlHeldScale : 0.45)
                                    : defAsuna;
                            }
                            if (Math.abs(ent.rig.root.scale.x - targetScale) > 0.001) {
                                ent.rig.root.scale.x = targetScale;
                                ent.rig.root.scale.y = targetScale;
                                ent.rig.root.scale.z = targetScale;
                            }
                        }
                        if (ctx.debugLevitate && ent.kind === 'anime' && ent !== ctx.carriedEntity) {
                            const baseG = ctx.getSurfaceY(ent.pos.x, ent.pos.z);
                            ent.pos.y = baseG + ctx.debugLiftY;
                            ent.yaw += dt * ctx.debugSpinSpeed;
                            ent.rig.root.rotation.order = 'YXZ';
                            ent.rig.root.rotation.set((ctx.debugRotX * Math.PI) / 180, ent.yaw + (ctx.debugRotY * Math.PI) / 180, (ctx.debugRotZ * Math.PI) / 180);
                            continue;
                        }
                        if (ent.rig && ent.rig.catTailPivot) {
                            ent.rig.catTailPivot.rotation.y = Math.sin(now * 0.005 + i) * 0.35;
                        }
                        if (ent === ctx.carriedEntity || ent.netCarriedBy || ctx.mp.connected) continue;

                        ent.walkTimer -= dt;
                        if (ent.walkTimer <= 0) {
                            ent.walkTimer = 1.8 + Math.random() * 2.5;
                            ent.isMoving = Math.random() < 0.72;
                            ent.yaw += (Math.random() - 0.5) * 2.2;
                        }

                        if (ent.isMoving) {
                            const spd = ent.kind === 'sheep' ? 1.25 : 1.55;
                            const nx = ent.pos.x + Math.sin(ent.yaw) * spd * dt;
                            const nz = ent.pos.z + Math.cos(ent.yaw) * spd * dt;
                            let targetY = ctx.getStepSurfaceY
                                ? ctx.getStepSurfaceY(nx, nz, ent.pos.y, 1.0)
                                : ctx.getSurfaceY(nx, nz);
                            if (targetY === null && ctx.getSurfaceY) {
                                const curSurf = ctx.getSurfaceY(ent.pos.x, ent.pos.z);
                                if (curSurf > ent.pos.y + 0.5) ent.pos.y = curSurf;
                                targetY = ctx.getStepSurfaceY(nx, nz, ent.pos.y, 1.0);
                            }
                            if (
                                targetY !== null &&
                                Math.abs(nx) < ctx.WORLD_HALF - 3 &&
                                Math.abs(nz) < ctx.WORLD_HALF - 3 &&
                                targetY - ent.pos.y <= 1.05 &&
                                ent.pos.y - targetY <= 3.0
                            ) {
                                ent.pos.x = nx;
                                ent.pos.z = nz;
                                ent.pos.y += (targetY - ent.pos.y) * Math.min(1, dt * 10);
                                ent.stepPhase += dt * 7;
                            } else {
                                ent.yaw += Math.PI * 0.65;
                                ent.walkTimer = Math.max(ent.walkTimer, 0.35);
                            }
                        }

                        ent.rig.root.rotation.y = ent.yaw;
                        const sw = ent.isMoving ? Math.sin(ent.stepPhase) * 0.45 : 0;
                        if (ent.kind === 'sheep') {
                            ent.rig.legs[0].rotation.x = sw;
                            ent.rig.legs[1].rotation.x = -sw;
                            ent.rig.legs[2].rotation.x = -sw;
                            ent.rig.legs[3].rotation.x = sw;
                        } else {
                            ent.rig.leftLegPivot.rotation.x = sw;
                            ent.rig.rightLegPivot.rotation.x = -sw;
                            ent.rig.leftArmPivot.rotation.x = -sw * 0.5;
                            ent.rig.rightArmPivot.rotation.x = sw * 0.5;
                            if (ent.rig.leftKneePivot) ent.rig.leftKneePivot.rotation.x = ent.isMoving ? Math.max(0.04, Math.max(0, -sw) * 0.85) : 0.04;
                            if (ent.rig.rightKneePivot) ent.rig.rightKneePivot.rotation.x = ent.isMoving ? Math.max(0.04, Math.max(0, sw) * 0.85) : 0.04;
                            if (ent.rig.leftElbowPivot) ent.rig.leftElbowPivot.rotation.x = ent.isMoving ? (-0.14 - Math.max(0, sw * 0.5) * 0.55) : -0.12;
                            if (ent.rig.rightElbowPivot) ent.rig.rightElbowPivot.rotation.x = ent.isMoving ? (-0.14 - Math.max(0, -sw * 0.5) * 0.55) : -0.12;
                        }
                    }

                    // Удерживаемый персонаж / овечка + анимация груди и талии при тряске
                    if (ctx.carriedEntity) {
                        const forwardVec = new ctx.THREE.Vector3(-Math.sin(ctx.player.yaw), 0, -Math.cos(ctx.player.yaw));
                        let shakeOffsetZ = 0;
                        let shakeOffsetY = 0;

                        const effectiveShakeMode = ctx.shakeMode !== 'none' ? ctx.shakeMode : (ctx.coShakeActive ? ctx.coShakeMode : 'none');
                        const shakeDirSign = (ctx.shakeMode === 'none' && ctx.coShakeActive && ctx.coShakeMode !== 'none') ? -1 : 1;
                        if (typeof ctx.heldBlockMesh !== 'undefined' && ctx.heldBlockMesh) {
                            if (effectiveShakeMode !== 'none' || ctx.climaxState.active) ctx.heldBlockMesh.visible = false;
                        }
                        if (ctx.climaxState.active) {
                            ctx.climaxState.timer += dt;
                            if (ctx.climaxState.timer < 1.8) {
                                const burst = Math.sin(ctx.climaxState.timer * 14) > 0 ? 2.2 : 0.22;
                                ctx.shakePhase += dt * 13.5 * ctx.shakeSpeedMult * burst;
                                if (effectiveShakeMode === 'fb') shakeOffsetZ = Math.sin(ctx.shakePhase) * 0.26 * shakeDirSign;
                                else shakeOffsetY = Math.sin(ctx.shakePhase) * 0.24 * shakeDirSign;
                            } else if (ctx.climaxState.timer < 4.0) {
                                shakeOffsetZ = -0.15;
                                shakeOffsetY = 0;
                                ctx.climaxState.confettiTimer -= dt;
                                if (ctx.climaxState.confettiTimer <= 0) {
                                    ctx.climaxState.confettiTimer = 0.35;
                                    ctx.spawnConfettiBurst(22);
                                }
                            } else {
                                const targetGirl = ctx.carriedEntity;
                                ctx.climaxState.active = false;
                                ctx.climaxState.timer = 0;
                                ctx.shakeDuration = 0;
                                ctx.setShakeMode('none');
                                if (ctx.carriedEntity) ctx.toggleCarryEntity();
                                if (targetGirl && targetGirl.kind === 'anime' && targetGirl.rig && targetGirl.rig.bellyMesh) {
                                    targetGirl.rig.bellyMesh.visible = true;
                                    setTimeout(() => {
                                        if (targetGirl.rig && targetGirl.rig.bellyMesh) targetGirl.rig.bellyMesh.visible = false;
                                        const mini = ctx.spawnAnimeCharacter(targetGirl.presetKey, targetGirl.pos.x + 1.0, targetGirl.pos.z + 1.0);
                                        if (mini && mini.rig && mini.rig.root) {
                                            mini.rig.root.scale.set(0.45, 0.45, 0.45);
                                            mini.netId = 'spawn-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
                                            if (typeof ctx.THREE.Sprite === 'function' && typeof ctx.THREE.SpriteMaterial === 'function') {
                                                const c = document.createElement('canvas'); c.width = 320; c.height = 64;
                                                const drawChildNick = () => {
                                                    const c2d = c.getContext('2d');
                                                    c2d.clearRect(0, 0, 320, 64);
                                                    c2d.fillStyle = 'rgba(15,23,42,0.75)'; c2d.fillRect(0, 12, 320, 40);
                                                    c2d.fillStyle = '#fde047'; c2d.font = 'bold 22px Inter, sans-serif'; c2d.textAlign = 'center';
                                                    c2d.fillText(`Ребенок: ${ctx.myNick}`, 160, 40);
                                                };
                                                drawChildNick();
                                                const tex = new ctx.THREE.CanvasTexture(c);
                                                const sp = new ctx.THREE.Sprite(new ctx.THREE.SpriteMaterial({ map: tex, transparent: true }));
                                                sp.position.set(0, 2.35, 0);
                                                sp.scale.set(1.6, 0.35, 1);
                                                mini.rig.root.add(sp);
                                                const nickSync = setInterval(() => {
                                                    if (!mini.rig.root.parent) { clearInterval(nickSync); return; }
                                                    drawChildNick();
                                                    tex.needsUpdate = true;
                                                }, 1000);
                                            }
                                            setTimeout(() => {
                                                if (mini.rig && mini.rig.root) mini.rig.root.scale.set(1, 1, 1);
                                            }, 60000);
                                        }
                                    }, 30000);
                                }
                            }
                        } else if (effectiveShakeMode === 'rak') {
                            // Режим ']' (rak): прямая анимация из /emotes/rak.fbx без тряски, звуков и мини-игры
                            shakeOffsetZ = 0;
                            shakeOffsetY = 0;
                            if (typeof ctx.ensureRakFbx === 'function') ctx.ensureRakFbx();
                            if (window._rakFbxData && window._rakFbxData.mixer) {
                                window._rakFbxData.mixer.update(dt);
                                const hBone = window._rakFbxData.bones['Hips_02'] || window._rakFbxData.bones['Hips'];
                                if (hBone && ctx.carriedEntity && ctx.carriedEntity.rig) {
                                    ctx.carriedEntity.rig._rakDz = (hBone.position.z - window._rakFbxData.hipsMeanZ) * (window._rakFbxData.hipsScaleZ || 0.65);
                                    if (typeof ctx.carriedEntity.rig.applyRakPose === 'function') {
                                        ctx.carriedEntity.rig.applyRakPose();
                                    }
                                }
                            }
                        } else if (effectiveShakeMode !== 'none') {
                            const coBoost = (ctx.shakeMode !== 'none' && ctx.coShakeActive && ctx.coShakeMode !== 'none') ? 1.35 : 1.0;
                            const totalSpeed = 13.5 * ctx.shakeSpeedMult * ctx.mgBoostMult * coBoost;
                            ctx.shakePhase += dt * totalSpeed;
                            ctx.shakeDuration += dt * ctx.mgBoostMult * coBoost * 0.5;

                            const shakeCycle = Math.floor((ctx.shakePhase + Math.PI * 0.5) / (Math.PI * 2));
                            if (shakeCycle !== window._lastShakeSoundCycle) {
                                window._lastShakeSoundCycle = shakeCycle;
                                ctx.playRandomShakeAudio();
                            }
                            const _stCfg = (typeof window._getStudioModeCfg === 'function') ? window._getStudioModeCfg(effectiveShakeMode) : null;
                            const _stKind = (_stCfg && _stCfg.kind && _stCfg.kind !== 'default') ? _stCfg.kind : effectiveShakeMode;
                            const _stAmp = (_stCfg && typeof _stCfg.amp === 'number') ? _stCfg.amp : 0.22;
                            if (_stKind === 'circle') {
                                shakeOffsetZ = Math.cos(ctx.shakePhase) * _stAmp * shakeDirSign;
                                shakeOffsetY = Math.sin(ctx.shakePhase) * _stAmp * 0.85 * shakeDirSign;
                            } else if (_stKind === 'bounce') {
                                shakeOffsetY = Math.abs(Math.sin(ctx.shakePhase)) * _stAmp * 1.15 * shakeDirSign;
                                shakeOffsetZ = Math.sin(ctx.shakePhase) * _stAmp * 0.25 * shakeDirSign;
                            } else if (_stKind === 'fb') {
                                shakeOffsetZ = Math.sin(ctx.shakePhase) * (_stCfg && _stCfg.kind !== 'default' ? _stAmp : 0.24) * shakeDirSign;
                                if (ctx.carriedEntity && ctx.carriedEntity.rig) {
                                    if (ctx.carriedEntity.rig.leftArmPivot) ctx.carriedEntity.rig.leftArmPivot.rotation.set(-0.15, 0, -0.18);
                                    if (ctx.carriedEntity.rig.rightArmPivot) ctx.carriedEntity.rig.rightArmPivot.rotation.set(-0.15, 0, 0.18);
                                }
                            } else if (_stKind === 'ud' || _stKind === 'ud2') {
                                shakeOffsetY = Math.sin(ctx.shakePhase) * (_stCfg && _stCfg.kind !== 'default' ? _stAmp : 0.22) * shakeDirSign;
                                if (ctx.playerRig && ctx.playerRig.thirdArmPivot) {
                                    let targetDeg = ctx.thirdArmUdAngleDeg;
                                    // In H (ud) mode, stretch a trigger from chest to butt so the 3rd arm leans at -70°
                                    // and smoothly deflects back to slide along the body surface.
                                    if ((effectiveShakeMode === 'ud' || effectiveShakeMode === 'ud2') && ctx.carriedEntity && ctx.carriedEntity.rig && ctx.playerRig.thirdArmTip) {
                                        const cr = ctx.carriedEntity.rig;
                                        const pL = new ctx.THREE.Vector3(), pR = new ctx.THREE.Vector3();
                                        const chestPt = new ctx.THREE.Vector3(), buttPt = new ctx.THREE.Vector3();
                                        let hasChest = false, hasButt = false;
                                        if (cr.leftBreast && cr.rightBreast) {
                                            cr.leftBreast.getWorldPosition(pL);
                                            cr.rightBreast.getWorldPosition(pR);
                                            chestPt.addVectors(pL, pR).multiplyScalar(0.5);
                                            hasChest = true;
                                        }
                                        if (cr.leftButt && cr.rightButt) {
                                            cr.leftButt.getWorldPosition(pL);
                                            cr.rightButt.getWorldPosition(pR);
                                            buttPt.addVectors(pL, pR).multiplyScalar(0.5);
                                            hasButt = true;
                                        }
                                        if (hasChest && hasButt) {
                                            // Apply user Y/Z offsets in player-facing space and optional tilt angle
                                            const fwd = new ctx.THREE.Vector3(-Math.sin(ctx.player.yaw), 0, -Math.cos(ctx.player.yaw));
                                            const right = new ctx.THREE.Vector3(Math.cos(ctx.player.yaw), 0, -Math.sin(ctx.player.yaw));
                                            const isUdTrigAsuna = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka|Ичиносе Асуна|Вильгельмина|Далви|Синдерелла|Какудате Карин|Асуна \(форма\)|Сирена|Эксия|Хаясэ Юка/i.test(ctx.carriedEntity.presetKey || (ctx.carriedEntity.config && ctx.carriedEntity.config.glbUrl) || ctx.carriedEntity.name || '');
                                            const curUdOffY = isUdTrigAsuna ? (effectiveShakeMode === 'ud2' ? -0.09 : 0.41) : ctx.udTriggerOffY;
                                            const curUdOffZ = isUdTrigAsuna ? -0.24 : ctx.udTriggerOffZ;
                                            const curUdRad = isUdTrigAsuna ? 0.20 : (ctx.udTriggerRadius || 0.24);
                                            const curUdAng = isUdTrigAsuna ? -34 : ctx.udTriggerAngleDeg;
                                            chestPt.y += curUdOffY;
                                            buttPt.y += curUdOffY;
                                            chestPt.addScaledVector(fwd, curUdOffZ);
                                            buttPt.addScaledVector(fwd, curUdOffZ);
                                            if (curUdAng) {
                                                const midRot = new ctx.THREE.Vector3().addVectors(chestPt, buttPt).multiplyScalar(0.5);
                                                const qRot = new ctx.THREE.Quaternion().setFromAxisAngle(right, (curUdAng * Math.PI) / 180);
                                                chestPt.sub(midRot).applyQuaternion(qRot).add(midRot);
                                                buttPt.sub(midRot).applyQuaternion(qRot).add(midRot);
                                            }
                                            const triggerR = Math.max(0.05, curUdRad);
                                            // Closest distance between 3rd arm shaft [a, b] and chest-to-butt trigger [c, d]
                                            const a = new ctx.THREE.Vector3(); ctx.playerRig.thirdArmPivot.getWorldPosition(a);
                                            const b = new ctx.THREE.Vector3(); ctx.playerRig.thirdArmTip.getWorldPosition(b);
                                            const ab = b.clone().sub(a);
                                            const cd = buttPt.clone().sub(chestPt);
                                            const segLen = Math.max(0.05, cd.length());
                                            let minDist = Infinity;
                                            for (let s = 0; s <= 5; s++) {
                                                const pt = a.clone().addScaledVector(ab, 0.3 + s * 0.14);
                                                const ap = pt.clone().sub(chestPt);
                                                const denom = cd.lengthSq() || 1;
                                                const t = Math.max(0, Math.min(1, ap.dot(cd) / denom));
                                                const closest = chestPt.clone().addScaledVector(cd, t);
                                                const dist = pt.distanceTo(closest);
                                                if (dist < minDist) minDist = dist;
                                            }
                                            const isTouching = minDist < triggerR;
                                            if (window._udSlideAngleDeg === undefined) window._udSlideAngleDeg = -70;
                                            // Exact binary search solver: find the tightest angle in [-85°, -30°]
                                            // that stays just outside the trigger surface (zero clipping, zero overshoot, any speed).
                                            const aCur = new ctx.THREE.Vector3(), bCur = new ctx.THREE.Vector3(), abCur = new ctx.THREE.Vector3();
                                            const tmpPt = new ctx.THREE.Vector3(), tmpAp = new ctx.THREE.Vector3(), tmpCl = new ctx.THREE.Vector3();
                                            const denomCd = cd.lengthSq() || 1;
                                            const evalDistAtDeg = (deg) => {
                                                ctx.playerRig.thirdArmPivot.rotation.x = (deg * Math.PI) / 180;
                                                ctx.playerRig.thirdArmPivot.updateMatrixWorld(true);
                                                ctx.playerRig.thirdArmPivot.getWorldPosition(aCur);
                                                ctx.playerRig.thirdArmTip.getWorldPosition(bCur);
                                                abCur.subVectors(bCur, aCur);
                                                let dBest = Infinity;
                                                for (let s = 0; s <= 5; s++) {
                                                    tmpPt.copy(aCur).addScaledVector(abCur, 0.30 + s * 0.14);
                                                    tmpAp.subVectors(tmpPt, chestPt);
                                                    const t = Math.max(0, Math.min(1, tmpAp.dot(cd) / denomCd));
                                                    tmpCl.copy(chestPt).addScaledVector(cd, t);
                                                    const ds = tmpPt.distanceTo(tmpCl);
                                                    if (ds < dBest) dBest = ds;
                                                }
                                                return dBest;
                                            };
                                            let lo = -85, hi = -30;
                                            let solvedDeg = -85;
                                            if (evalDistAtDeg(lo) >= triggerR) {
                                                solvedDeg = lo; // already clear at -85°
                                            } else if (evalDistAtDeg(hi) < triggerR) {
                                                solvedDeg = hi; // clamp at -30°
                                            } else {
                                                for (let it = 0; it < 7; it++) {
                                                    const mid = (lo + hi) * 0.5;
                                                    if (evalDistAtDeg(mid) < triggerR) lo = mid;
                                                    else hi = mid;
                                                }
                                                solvedDeg = hi;
                                            }
                                            // Tiny smooth follow without overshoot (fast enough to never clip)
                                            const k = Math.min(1, dt * 36);
                                            const nextDeg = solvedDeg > window._udSlideAngleDeg
                                                ? solvedDeg // push out immediately so it NEVER clips inside the body
                                                : window._udSlideAngleDeg + (solvedDeg - window._udSlideAngleDeg) * k;
                                            window._udSlideAngleDeg = Math.max(-85, Math.min(-30, nextDeg));
                                            // Visible debug cylinder for the chest-to-butt trigger
                                            if (!window._udTriggerMesh) {
                                                const tg = new ctx.THREE.CylinderGeometry(1, 1, 1, 16, 1, false);
                                                const tm = new ctx.THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.30, depthTest: false, wireframe: false });
                                                window._udTriggerMesh = new ctx.THREE.Mesh(tg, tm);
                                                window._udTriggerMesh.renderOrder = 998;
                                                ctx.scene.add(window._udTriggerMesh);
                                            }
                                            window._udTriggerMesh.visible = !!ctx.udTriggerVisible;
                                            if (ctx.udTriggerVisible) {
                                                const mid = new ctx.THREE.Vector3().addVectors(chestPt, buttPt).multiplyScalar(0.5);
                                                window._udTriggerMesh.position.copy(mid);
                                                window._udTriggerMesh.scale.set(triggerR, segLen, triggerR);
                                                const dir = cd.clone().normalize();
                                                window._udTriggerMesh.quaternion.setFromUnitVectors(new ctx.THREE.Vector3(0, 1, 0), dir);
                                                window._udTriggerMesh.material.color.setHex(isTouching ? 0xff4d94 : 0x00e5ff);
                                            }
                                        } else if (window._udTriggerMesh) {
                                            window._udTriggerMesh.visible = false;
                                        }
                                        if (window._udSlideAngleDeg === undefined) window._udSlideAngleDeg = -70;
                                        ctx.playerRig.thirdArmPivot.rotation.x = (window._udSlideAngleDeg * Math.PI) / 180;
                                    } else {
                                        if (window._udTriggerMesh) window._udTriggerMesh.visible = false;
                                        ctx.playerRig.thirdArmPivot.rotation.x = (targetDeg * Math.PI) / 180;
                                        // In J (ud2) mode ONLY: shrink the 3rd arm when it hits the butt trigger so it doesn't poke through
                                        if (effectiveShakeMode === 'ud2' && ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.leftButt && ctx.carriedEntity.rig.rightButt && ctx.playerRig.thirdArmMesh && ctx.playerRig.thirdArmTip) {
                                            const bL = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.leftButt.getWorldPosition(bL);
                                            const bR = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.rightButt.getWorldPosition(bR);
                                            const buttMid = new ctx.THREE.Vector3().addVectors(bL, bR).multiplyScalar(0.5);
                                            const base3 = new ctx.THREE.Vector3(); ctx.playerRig.thirdArmPivot.getWorldPosition(base3);
                                            const distButt = base3.distanceTo(buttMid);
                                            const baseLen = Math.max(0.4, ctx.thirdArmLength || 1.0);
                                            // Trigger sits slightly deeper inside the butt (+0.07)
                                            const clampedLen = Math.max(0.22, Math.min(baseLen, (distButt + 0.07) / 0.56));
                                            ctx.playerRig.thirdArmMesh.scale.set(1, clampedLen, 1);
                                            ctx.playerRig.thirdArmMesh.position.set(0, 0, 0.28 * clampedLen);
                                            ctx.playerRig.thirdArmTip.position.set(0, 0, 0.56 * clampedLen);
                                            // Hide the tip sphere while tucked inside, show it again when pulled out
                                            ctx.playerRig.thirdArmTip.visible = clampedLen >= baseLen - 0.015;
                                        }
                                    }
                                }
                            }

                            if (effectiveShakeMode === 'ud2' && ctx.carriedEntity && ctx.carriedEntity.rig) {
                                const t = Math.min(1, ctx.shakeDuration / 0.8);
                                const armAng = 0.35 - t * 1.75 + Math.sin(ctx.shakePhase) * 0.25;
                                if (ctx.carriedEntity.rig.leftArmPivot) ctx.carriedEntity.rig.leftArmPivot.rotation.x = armAng;
                                if (ctx.carriedEntity.rig.rightArmPivot) ctx.carriedEntity.rig.rightArmPivot.rotation.x = armAng;
                            }
                            if (ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.headGroup) {
                                ctx.carriedEntity.rig.headGroup.children.forEach((ch) => {
                                    if (ch.name === 'pupil' || ch.position.z > 0.22) {
                                        if (ch._baseY === undefined) ch._baseY = ch.position.y;
                                        ch.position.y = ch._baseY + 0.015;
                                    }
                                });
                            }
                            // Инерционная физика/анимация груди и талии с запаздыванием фазы
                            if (ctx.carriedEntity.rig && ctx.carriedEntity.rig.updateProportions) {
                                const jiggleWave = Math.sin(ctx.shakePhase - 0.65) * Math.min(1.4, 0.55 + ctx.mgBoostMult * 0.25);
                                const waistWave = Math.sin(ctx.shakePhase - 0.35) * Math.min(1.2, 0.4 + ctx.mgBoostMult * 0.2);
                                ctx.carriedEntity.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, jiggleWave, waistWave, typeof ctx.animeButtScale !== 'undefined' ? ctx.animeButtScale : 1);
                            }

                            ctx.mgCursorPos += ctx.mgCursorDir * dt * 88;
                            if (ctx.mgCursorPos >= 96) { ctx.mgCursorPos = 96; ctx.mgCursorDir = -1; }
                            if (ctx.mgCursorPos <= 4) { ctx.mgCursorPos = 4; ctx.mgCursorDir = 1; }
                            ctx.mgCursorEl.style.left = `${ctx.mgCursorPos}%`;

                            if (ctx.mgBoostMult >= 2.5 && !ctx.climaxState.active) {
                                ctx.climaxState.active = true;
                                ctx.climaxState.timer = 0;
                                ctx.climaxState.confettiTimer = 0;
                                ctx.spawnConfettiBurst(24);
                                ctx.triggerCharacterShout();
                                if (typeof window.playClimaxFinishSound === 'function') window.playClimaxFinishSound();
                            }
                            const pct = Math.min(100, Math.round((ctx.shakeDuration / 3.2) * 100));
                            ctx.shakeProgressBar.style.width = `${pct}%`;
                            ctx.shakeProgressPct.textContent = `${pct}%`;

                            if (ctx.shakeDuration >= 3.2) {
                                ctx.shakeDuration = 0;
                                ctx.spawnConfettiBurst(18);
                                ctx.playRandomShakeAudio();
                                ctx.triggerCharacterShout();
                                if (typeof window.chargeSnowBlaster === 'function') window.chargeSnowBlaster();
                            }
                        } else {
                            ctx.shakeProgressBar.style.width = '0%';
                            ctx.shakeProgressPct.textContent = '0%';
                            if (ctx.carriedEntity.rig && ctx.carriedEntity.rig.updateProportions) {
                                ctx.carriedEntity.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0);
                            }
                        }

                        const _heldIdent = String(ctx.carriedEntity.presetKey || (ctx.carriedEntity.config && ctx.carriedEntity.config.glbUrl) || ctx.carriedEntity.name || '');
                        const _heldGlbKeys = ['ichinose_asuna','wilhelmina','dalvi','cinderella','kakudate_karin','asuna_school','siren','exia','hayase_yuuka','prinz_eugen','nieko','custom_girl'];
                        let _glbKey = ctx.carriedEntity.presetKey || '';
                        if (!_heldGlbKeys.includes(_glbKey)) {
                            _glbKey = _heldGlbKeys.find((k) => _heldIdent.toLowerCase().includes(k)) || '';
                        }
                        const _modeKey = effectiveShakeMode === 'ud' ? 'ud' : (effectiveShakeMode === 'ud2' ? 'ud2' : 'fb');
                        const _customGlbOff = (_glbKey && window._glbCharOffsets && window._glbCharOffsets[_glbKey] && window._glbCharOffsets[_glbKey][_modeKey]) || null;
                        const isHeldAsunaPos = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka|Ичиносе Асуна|Вильгельмина|Далви|Синдерелла|Какудате Карин|Асуна \(форма\)|Сирена|Эксия|Хаясэ Юка/i.test(_heldIdent);
                        let asunaOffY = ctx.heldOffsetY;
                        let asunaOffZ = ctx.heldOffsetZ;
                        if (effectiveShakeMode === 'rak') {
                            asunaOffY = typeof window._rakOffsetY === 'number' ? window._rakOffsetY : 0;
                            asunaOffZ = (typeof window._rakDist === 'number' ? window._rakDist : 0) + (ctx.carriedEntity.rig._rakDz || 0);
                        } else if (_customGlbOff) {
                            asunaOffY = _customGlbOff.y;
                            asunaOffZ = _customGlbOff.z;
                        } else if (isHeldAsunaPos && effectiveShakeMode === 'ud') {
                            asunaOffY = -0.85;
                            asunaOffZ = 0.85;
                        } else if (isHeldAsunaPos && effectiveShakeMode === 'ud2') {
                            asunaOffY = -0.60;
                            asunaOffZ = 1.00;
                        } else if (isHeldAsunaPos) {
                            asunaOffY = 0.15;
                            asunaOffZ = 0.20;
                        } else if (!ctx.carriedEntity.rig || !ctx.carriedEntity.rig.isGlb) {
                            asunaOffY = -0.35;
                            asunaOffZ = 0.10;
                        }
                        const baseDist = (ctx.carriedEntity.rig && ctx.carriedEntity.rig.isGlb ? -1.20 : 0.86) + asunaOffZ + shakeOffsetZ;
                        const baseHeight = ctx.player.pos.y + 0.52 + asunaOffY + shakeOffsetY;
                        ctx.carriedEntity.pos.set(
                            ctx.player.pos.x + forwardVec.x * baseDist,
                            baseHeight,
                            ctx.player.pos.z + forwardVec.z * baseDist
                        );

                        ctx.carriedEntity.rig.root.rotation.order = 'YXZ';
                        const rakRotXDeg = (effectiveShakeMode === 'rak' && typeof window._rakRotX === 'number') ? window._rakRotX : 0;
                        ctx.carriedEntity.rig.root.rotation.set(
                            (ctx.heldRotDegX + rakRotXDeg) * Math.PI / 180,
                            ctx.player.yaw + Math.PI + (ctx.heldRotDegY * Math.PI / 180),
                            ctx.heldRotDegZ * Math.PI / 180
                        );
                        if (ctx.carriedEntity.kind === 'anime' && ctx.carriedEntity.rig && ctx.carriedEntity.rig.root) {
                            const isHeldAsuna = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka|Ичиносе Асуна|Вильгельмина|Далви|Синдерелла|Какудате Карин|Асуна \(форма\)|Сирена|Эксия|Хаясэ Юка/i.test(ctx.carriedEntity.presetKey || (ctx.carriedEntity.config && ctx.carriedEntity.config.glbUrl) || ctx.carriedEntity.name || '');
                            const finalHeldScale = isHeldAsuna
                                ? (typeof window._girlHeldScale === 'number' ? window._girlHeldScale : 0.45)
                                : ctx.heldGirlScale;
                            ctx.carriedEntity.rig.root.scale.setScalar(finalHeldScale);
                            if (typeof window._deformButtForRig === 'function') {
                                window._deformButtForRig(ctx.carriedEntity.rig, ctx.playerRig);
                            }
                            if (effectiveShakeMode !== 'ud' && effectiveShakeMode !== 'ud2' && effectiveShakeMode !== 'rak' && ctx.playerRig && ctx.playerRig.leftArmPivot && ctx.playerRig.rightArmPivot) {
                                const trigA = ctx.carriedEntity.rig.leftArmTrigger || ctx.carriedEntity.rig.leftHand;
                                const trigB = ctx.carriedEntity.rig.rightArmTrigger || ctx.carriedEntity.rig.rightHand;
                                if (trigA && trigB) {
                                    ctx.carriedEntity.rig.root.updateMatrixWorld(true);
                                    ctx.playerRig.root.updateMatrixWorld(true);
                                    const wA = new ctx.THREE.Vector3(); trigA.getWorldPosition(wA);
                                    const wB = new ctx.THREE.Vector3(); trigB.getWorldPosition(wB);
                                    const pParent = ctx.playerRig.leftArmPivot.parent;
                                    const lA = pParent ? pParent.worldToLocal(wA.clone()) : wA;
                                    const lB = pParent ? pParent.worldToLocal(wB.clone()) : wB;
                                    const lh = lA.x >= lB.x ? wA : wB;
                                    const rh = lA.x >= lB.x ? wB : wA;
                                    const ls = new ctx.THREE.Vector3(); ctx.playerRig.leftArmPivot.getWorldPosition(ls);
                                    const rs = new ctx.THREE.Vector3(); ctx.playerRig.rightArmPivot.getWorldPosition(rs);
                                    if (!(ctx.patTimer > 0 && ctx.patSide === 'left')) {
                                        ctx.playerRig.leftArmPivot.lookAt(lh);
                                        ctx.playerRig.leftArmPivot.rotateX(-Math.PI * 0.5);
                                        ctx.playerRig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(lh) / 0.50));
                                    }
                                    if (!(ctx.patTimer > 0 && ctx.patSide === 'right')) {
                                        ctx.playerRig.rightArmPivot.lookAt(rh);
                                        ctx.playerRig.rightArmPivot.rotateX(-Math.PI * 0.5);
                                        ctx.playerRig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(rh) / 0.50));
                                    }
                                } else if (effectiveShakeMode === 'fb' && ctx.carriedEntity.rig.leftArmPivot && ctx.carriedEntity.rig.rightArmPivot) {
                                    // Ноги как у овцы на земле, руки отведены назад чтобы игрок мог их держать
                                    if (ctx.carriedEntity.rig.leftLegPivot) ctx.carriedEntity.rig.leftLegPivot.rotation.set(-Math.PI * 0.5, 0, -0.08);
                                    if (ctx.carriedEntity.rig.rightLegPivot) ctx.carriedEntity.rig.rightLegPivot.rotation.set(-Math.PI * 0.5, 0, 0.08);
                                    ctx.carriedEntity.rig.leftArmPivot.rotation.set(0.75, 0, -0.18);
                                    ctx.carriedEntity.rig.rightArmPivot.rotation.set(0.75, 0, 0.18);
                                    const lh = new ctx.THREE.Vector3(0, -0.45, 0).applyMatrix4(ctx.carriedEntity.rig.leftArmPivot.matrixWorld);
                                    const rh = new ctx.THREE.Vector3(0, -0.45, 0).applyMatrix4(ctx.carriedEntity.rig.rightArmPivot.matrixWorld);
                                    const ls = new ctx.THREE.Vector3(); ctx.playerRig.leftArmPivot.getWorldPosition(ls);
                                    const rs = new ctx.THREE.Vector3(); ctx.playerRig.rightArmPivot.getWorldPosition(rs);
                                    if (!(ctx.patTimer > 0 && ctx.patSide === 'left')) {
                                        ctx.playerRig.leftArmPivot.lookAt(lh);
                                        ctx.playerRig.leftArmPivot.rotateX(-Math.PI * 0.5);
                                        ctx.playerRig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(lh) / 0.50));
                                    }
                                    if (!(ctx.patTimer > 0 && ctx.patSide === 'right')) {
                                        ctx.playerRig.rightArmPivot.lookAt(rh);
                                        ctx.playerRig.rightArmPivot.rotateX(-Math.PI * 0.5);
                                        ctx.playerRig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(rh) / 0.50));
                                    }
                                } else {
                                    ctx.playerRig.leftArmPivot.scale.y = 1;
                                    ctx.playerRig.rightArmPivot.scale.y = 1;
                                    ctx.playerRig.leftArmPivot.rotation.set(-0.85, 0, -0.14);
                                    ctx.playerRig.rightArmPivot.rotation.set(-0.85, 0, 0.14);
                                }
                                if (effectiveShakeMode === 'fb' && ctx.patTimer > 0) {
                                    ctx.patTimer -= dt;
                                }
                            } else if (effectiveShakeMode === 'ud' && ctx.playerRig && ctx.playerRig.leftArmPivot && ctx.playerRig.rightArmPivot && ctx.carriedEntity.rig.leftButt && ctx.carriedEntity.rig.rightButt) {
                                // Hold her gently by the sides of her waist/torso
                                const lb = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.leftButt.getWorldPosition(lb);
                                const rb = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.rightButt.getWorldPosition(rb);
                                const waistMid = new ctx.THREE.Vector3().addVectors(lb, rb).multiplyScalar(0.5);
                                if (ctx.carriedEntity.rig.leftBreast && ctx.carriedEntity.rig.rightBreast) {
                                    const bL = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.leftBreast.getWorldPosition(bL);
                                    const bR = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.rightBreast.getWorldPosition(bR);
                                    const chestMid = new ctx.THREE.Vector3().addVectors(bL, bR).multiplyScalar(0.5);
                                    waistMid.lerp(chestMid, 0.42);
                                }
                                const pRight = new ctx.THREE.Vector3(Math.cos(ctx.player.yaw), 0, -Math.sin(ctx.player.yaw));
                                const tgtL = waistMid.clone().addScaledVector(pRight, -0.22);
                                const tgtR = waistMid.clone().addScaledVector(pRight, 0.22);
                                const ls = new ctx.THREE.Vector3(); ctx.playerRig.leftArmPivot.getWorldPosition(ls);
                                const rs = new ctx.THREE.Vector3(); ctx.playerRig.rightArmPivot.getWorldPosition(rs);
                                if (!(ctx.patTimer > 0 && ctx.patSide === 'left')) {
                                    ctx.playerRig.leftArmPivot.lookAt(tgtL);
                                    ctx.playerRig.leftArmPivot.rotateX(-Math.PI * 0.5);
                                    ctx.playerRig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(tgtL) / 0.50));
                                }
                                if (!(ctx.patTimer > 0 && ctx.patSide === 'right')) {
                                    ctx.playerRig.rightArmPivot.lookAt(tgtR);
                                    ctx.playerRig.rightArmPivot.rotateX(-Math.PI * 0.5);
                                    ctx.playerRig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(tgtR) / 0.50));
                                }
                            } else if ((effectiveShakeMode === 'ud2' || effectiveShakeMode === 'rak') && ctx.playerRig && ctx.playerRig.leftArmPivot && ctx.playerRig.rightArmPivot && ctx.carriedEntity.rig.leftButt && ctx.carriedEntity.rig.rightButt) {
                                const lb = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.leftButt.getWorldPosition(lb);
                                const rb = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.rightButt.getWorldPosition(rb);
                                let tgtLeft = rb, tgtRight = lb;
                                if (effectiveShakeMode === 'rak' && ctx.playerRig.leftArmPivot.parent) {
                                    const pParent = ctx.playerRig.leftArmPivot.parent;
                                    const lLoc = pParent.worldToLocal(lb.clone());
                                    const rLoc = pParent.worldToLocal(rb.clone());
                                    tgtLeft = lLoc.x >= rLoc.x ? lb : rb;
                                    tgtRight = lLoc.x >= rLoc.x ? rb : lb;
                                }
                                const ls = new ctx.THREE.Vector3(); ctx.playerRig.leftArmPivot.getWorldPosition(ls);
                                const rs = new ctx.THREE.Vector3(); ctx.playerRig.rightArmPivot.getWorldPosition(rs);
                                if (!(ctx.patTimer > 0 && ctx.patSide === 'left')) {
                                    ctx.playerRig.leftArmPivot.lookAt(tgtLeft);
                                    ctx.playerRig.leftArmPivot.rotateX(-Math.PI * 0.5);
                                    ctx.playerRig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(tgtLeft) / 0.50));
                                }
                                if (!(ctx.patTimer > 0 && ctx.patSide === 'right')) {
                                    ctx.playerRig.rightArmPivot.lookAt(tgtRight);
                                    ctx.playerRig.rightArmPivot.rotateX(-Math.PI * 0.5);
                                    ctx.playerRig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(tgtRight) / 0.50));
                                }
                            }
                            if (ctx.patTimer > 0 && ctx.playerRig) {
                                if (effectiveShakeMode !== 'fb') ctx.patTimer -= dt;
                                const prog = 1 - Math.max(0, ctx.patTimer / 0.24);
                                // Немного вперёд и вбок (0..0.40), затем удар внутрь к центру (0.40..1.0)
                                const swing = -0.55 - prog * 0.30;
                                const sideSign = ctx.patSide === 'left' ? 1 : -1;
                                const sideSwing = prog < 0.40
                                    ? sideSign * (prog / 0.40) * 0.65
                                    : sideSign * (1 - (prog - 0.40) / 0.60) * 0.65;
                                const patPivot = ctx.patSide === 'left' ? ctx.playerRig.leftArmPivot : ctx.playerRig.rightArmPivot;
                                if (patPivot) {
                                    patPivot.scale.y = 1.0;
                                    patPivot.rotation.set(swing, 0, sideSwing);
                                }
                                if (prog >= 0.80) {
                                    if (!ctx.patHitPlayed) {
                                        ctx.patHitPlayed = true;
                                        ctx.cheekJiggleTimer = 0.75;
                                        ctx.cheekJiggleSide = ctx.patSide;
                                        ctx.playPatSound();
                                    }
                                }
                            }
                            if (ctx.cheekJiggleTimer > 0 && ctx.carriedEntity && ctx.carriedEntity.rig) {
                                ctx.cheekJiggleTimer = Math.max(0, ctx.cheekJiggleTimer - dt);
                                const elap = 0.75 - ctx.cheekJiggleTimer;
                                const wave = Math.exp(-elap * 4.5) * Math.sin(elap * 28) * 0.45;
                                const cheek = ctx.cheekJiggleSide === 'left' ? ctx.carriedEntity.rig.leftButt : ctx.carriedEntity.rig.rightButt;
                                if (cheek) {
                                    cheek.scale.set(ctx.animeButtScale * (1 + wave * 0.22), ctx.animeButtScale * (1 - wave * 0.35), ctx.animeButtScale * (1 + wave * 0.35));
                                }
                            }
                            if (effectiveShakeMode !== 'none') ctx.bustJiggleTimer = 0.85;
                            else if (ctx.bustJiggleTimer > 0 && ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.updateProportions) {
                                ctx.bustJiggleTimer = Math.max(0, ctx.bustJiggleTimer - dt);
                                const elap = 0.85 - ctx.bustJiggleTimer;
                                const bWave = Math.exp(-elap * 3.8) * Math.sin(elap * 22) * 0.55;
                                ctx.carriedEntity.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, bWave, 0);
                            }
                        }
                        if ((effectiveShakeMode === 'fb' || effectiveShakeMode === 'ud2' || effectiveShakeMode === 'rak') && ctx.playerRig && ctx.playerRig.thirdArmPivot && ctx.playerRig.thirdArmTip) {
                            const maxLen = Math.max(0.4, ctx.thirdArmLength);
                            if (effectiveShakeMode === 'rak' && ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.leftButt && ctx.carriedEntity.rig.rightButt && ctx.playerRig.thirdArmMesh) {
                                const bL = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.leftButt.getWorldPosition(bL);
                                const bR = new ctx.THREE.Vector3(); ctx.carriedEntity.rig.rightButt.getWorldPosition(bR);
                                const buttMid = new ctx.THREE.Vector3().addVectors(bL, bR).multiplyScalar(0.5);
                                const base3 = new ctx.THREE.Vector3(); ctx.playerRig.thirdArmPivot.getWorldPosition(base3);
                                const distButt = base3.distanceTo(buttMid);
                                const clampedLen = Math.max(0.22, Math.min(maxLen, (distButt + 0.07) / 0.56));
                                ctx.playerRig.thirdArmMesh.scale.set(1, clampedLen, 1);
                                ctx.playerRig.thirdArmMesh.position.set(0, 0, 0.28 * clampedLen);
                                ctx.playerRig.thirdArmTip.position.set(0, 0, 0.56 * clampedLen);
                                ctx.playerRig.thirdArmTip.visible = clampedLen >= maxLen - 0.015;
                            }
                            const tipPos = new ctx.THREE.Vector3();
                            ctx.playerRig.thirdArmTip.getWorldPosition(tipPos);
                            if (ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.torsoGroup) {
                                if (ctx.trigDebugMesh.parent !== ctx.carriedEntity.rig.torsoGroup) ctx.carriedEntity.rig.torsoGroup.add(ctx.trigDebugMesh);
                                ctx.trigDebugMesh.position.set(ctx.trigX, ctx.trigY, ctx.trigZ);
                            } else {
                                if (!ctx.trigDebugMesh.parent) ctx.scene.add(ctx.trigDebugMesh);
                                ctx.trigDebugMesh.position.copy(ctx.carriedEntity.pos).add(new ctx.THREE.Vector3(ctx.trigX, ctx.trigY, ctx.trigZ));
                            }
                            const trigWorld = new ctx.THREE.Vector3();
                            ctx.trigDebugMesh.getWorldPosition(trigWorld);
                            ctx.trigDebugMesh.visible = false;
                            if (tipPos.distanceTo(trigWorld) < ctx.trigRadius) {
                                ctx.playerRig.thirdArmPivot.scale.z = Math.max(0.1, ctx.playerRig.thirdArmPivot.scale.z - Math.min(0.25, dt * 6.0));
                                window._buttSpread = Math.min(0.045, (ctx.trigRadius - tipPos.distanceTo(trigWorld)) * 0.25);
                            } else {
                                ctx.playerRig.thirdArmPivot.scale.z = Math.min(maxLen, ctx.playerRig.thirdArmPivot.scale.z + Math.min(0.25, dt * 6.0));
                                window._buttSpread = 0;
                            }
                        } else {
                            ctx.trigDebugMesh.visible = false;
                            window._buttSpread = 0;
                        }
                    } else if (ctx.playerRig && ctx.playerRig.thirdArmPivot) {
                        ctx.playerRig.thirdArmPivot.visible = !ctx.safeMode && ctx.thirdArmVisible;
                        ctx.playerRig.thirdArmPivot.scale.z = Math.max(0.4, ctx.thirdArmLength);
                    }
                    if (ctx.playerRig && ctx.playerRig.thirdArmPivot && ctx.safeMode) {
                        ctx.playerRig.thirdArmPivot.visible = false;
                    }
                    if (ctx.strokeArmMode && !ctx.safeMode && !ctx.isEditorOpen && ctx.playerRig && ctx.playerRig.rightArmPivot && ctx.playerRig.thirdArmPivot && ctx.playerRig.thirdArmTip) {
                        const strokeSlowFactor = ctx.strokeClimaxTriggered ? Math.max(0.05, ctx.strokeClimaxTimer / 2.6) : 1.0;
                        ctx.strokePhase += dt * 10.5 * ctx.shakeSpeedMult * ctx.mgBoostMult * strokeSlowFactor;
                        ctx.strokeArmPos = 0.5 + 0.5 * Math.sin(ctx.strokePhase);

                        if (!(ctx.carriedEntity && ctx.shakeMode !== 'none')) {
                            ctx.mgCursorPos += ctx.mgCursorDir * dt * 88;
                            if (ctx.mgCursorPos >= 96) { ctx.mgCursorPos = 96; ctx.mgCursorDir = -1; }
                            if (ctx.mgCursorPos <= 4) { ctx.mgCursorPos = 4; ctx.mgCursorDir = 1; }
                            ctx.mgCursorEl.style.left = `${ctx.mgCursorPos}%`;
                            const strokePct = Math.min(100, Math.max(0, Math.round(((ctx.mgBoostMult - 1.0) / 2.1) * 100)));
                            ctx.shakeProgressBar.style.width = `${strokePct}%`;
                            ctx.shakeProgressPct.textContent = `${strokePct}%`;
                        }

                        if (ctx.strokeClimaxTriggered) {
                            ctx.strokeClimaxTimer -= dt;
                            if (ctx.strokeClimaxTimer > 0 && Math.random() < dt * 3.5) {
                                ctx.spawnConfettiBurst(26);
                                ctx.spawnHeavySnowInFront(10, 5);
                            }
                            if (ctx.strokeClimaxTimer <= 0) {
                                ctx.toggleStrokeArmMode(false);
                            }
                        }

                        if (ctx.strokeArmMode) {
                            ctx.poseRightArmToThirdArm(ctx.playerRig, ctx.strokeArmPos);
                        }
                    }

                    // Частицы белого конфетти
                    for (let i = ctx.confettiParticles.length - 1; i >= 0; i--) {
                        const p = ctx.confettiParticles[i];
                        p.life -= dt;
                        p.vel.y -= 7.5 * dt;
                        p.mesh.position.addScaledVector(p.vel, dt);
                        p.mesh.rotation.x += 5 * dt;
                        p.mesh.rotation.y += 6 * dt;
                        if (p.life <= 0 || p.mesh.position.y < 3.52) {
                            ctx.scene.remove(p.mesh);
                            ctx.confettiParticles.splice(i, 1);
                        }
                    }

                    // Обновление камеры (Редактор / 1-е / 3-е / 2-е лицо) без лишних аллокаций и с экспоненциальным сглаживанием
                    if (!window._camScratch) {
                        window._camScratch = {
                            lookAt: new ctx.THREE.Vector3(),
                            fwd: new ctx.THREE.Vector3(),
                            right: new ctx.THREE.Vector3(),
                            dir: new ctx.THREE.Vector3(),
                            target: new ctx.THREE.Vector3(),
                            smoothPos: new ctx.THREE.Vector3(ctx.player.pos.x, ctx.player.pos.y + 1.56, ctx.player.pos.z),
                            headWorld: new ctx.THREE.Vector3(),
                            euler: new ctx.THREE.Euler(0, 0, 0, 'YXZ'),
                            init: false
                        };
                    }
                    const isUdCamShake = !!(ctx.carriedEntity || ctx.coShakingEntity) && (ctx.shakeMode === 'ud' || ctx.shakeMode === 'ud2' || (ctx.coShakeActive && (ctx.coShakeMode === 'ud' || ctx.coShakeMode === 'ud2')));
                    const isHlapPlayerSkin = !!(ctx.playerSkinConfig && (ctx.playerSkinConfig.isHlapetenSkin || /hlapeten\.glb/i.test(ctx.playerSkinConfig.glbUrl || '')));
                    const hlapCamH = isHlapPlayerSkin ? (typeof window._hlapCamHeightOffset === 'number' ? window._hlapCamHeightOffset : 0.15) : 0;
                    const camHeightOff = (isUdCamShake ? (typeof window._camHeightOffset === 'number' ? window._camHeightOffset : 0.40) : 0) + hlapCamH;
                    const camZOff = isUdCamShake ? (typeof window._camZOffset === 'number' ? window._camZOffset : -0.15) : 0;
                    const camThirdDist = Math.max(0.8, (typeof window._camThirdDist === 'number' ? window._camThirdDist : 3.6) - camZOff);
                    if (typeof window._camFov === 'number' && Math.abs(ctx.camera.fov - window._camFov) > 0.2) {
                        ctx.camera.fov = window._camFov;
                        ctx.camera.updateProjectionMatrix();
                    }
                    // Визуальный 3D-круг-триггер точки камеры 1-го лица (виден в 3-м лице или при включённой галочке)
                    if (ctx.scene) {
                        if (!window._camTriggerMesh) {
                            const tg = new ctx.THREE.Group();
                            const sph = new ctx.THREE.Mesh(
                                new ctx.THREE.SphereGeometry(0.14, 16, 12),
                                new ctx.THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.45, depthTest: false })
                            );
                            const ring = new ctx.THREE.Mesh(
                                new ctx.THREE.RingGeometry(0.18, 0.23, 24),
                                new ctx.THREE.MeshBasicMaterial({ color: 0x10b981, side: ctx.THREE.DoubleSide, transparent: true, opacity: 0.9, depthTest: false })
                            );
                            const dirDot = new ctx.THREE.Mesh(
                                new ctx.THREE.CylinderGeometry(0.025, 0.025, 0.45, 8),
                                new ctx.THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85, depthTest: false })
                            );
                            dirDot.rotation.x = Math.PI * 0.5;
                            dirDot.position.z = -0.25;
                            tg.add(sph, ring, dirDot);
                            tg.renderOrder = 999;
                            ctx.scene.add(tg);
                            window._camTriggerMesh = tg;
                        }
                        const showCamTrig = !!window._camTriggerVisible && (ctx.cameraMode !== 0 || ctx.isEditorOpen || window._freecam);
                        window._camTriggerMesh.visible = showCamTrig;
                        if (showCamTrig) {
                            const eyeFwd = 0.16 + camZOff;
                            window._camTriggerMesh.position.set(
                                ctx.player.pos.x - Math.sin(ctx.player.yaw) * eyeFwd,
                                ctx.player.pos.y + 1.56 + camHeightOff,
                                ctx.player.pos.z - Math.cos(ctx.player.yaw) * eyeFwd
                            );
                            window._camTriggerMesh.rotation.set(ctx.player.pitch, ctx.player.yaw, 0, 'YXZ');
                        }
                    }
                    const _cs = window._camScratch;
                    if (!_cs.init) {
                        _cs.smoothPos.copy(ctx.camera.position);
                        _cs.init = true;
                    }
                    if (ctx.isEditorOpen) {
                        _cs.lookAt.set(ctx.player.pos.x, ctx.player.pos.y + 1.0, ctx.player.pos.z);
                        const camDist = 2.7;
                        _cs.target.set(
                            ctx.player.pos.x - Math.sin(ctx.player.yaw) * camDist - Math.cos(ctx.player.yaw) * 0.45,
                            ctx.player.pos.y + 1.25,
                            ctx.player.pos.z - Math.cos(ctx.player.yaw) * camDist + Math.sin(ctx.player.yaw) * 0.45
                        );
                        ctx.camera.position.lerp(_cs.target, 1 - Math.exp(-12 * dt));
                        ctx.camera.lookAt(_cs.lookAt);
                    } else if (window._freecam && window._freecamPos) {
                        const fSpd = (window._freecamFast ? 18.0 : 7.5) * dt;
                        const fMoveF = (ctx.moveState.forward ? 1 : 0) - (ctx.moveState.backward ? 1 : 0);
                        const fMoveR = (ctx.moveState.right ? 1 : 0) - (ctx.moveState.left ? 1 : 0);
                        const fMoveU = (window._freecamUp ? 1 : 0) - (window._freecamDown ? 1 : 0);
                        _cs.euler.set(window._freecamPitch, window._freecamYaw, 0, 'YXZ');
                        _cs.fwd.set(0, 0, -1).applyEuler(_cs.euler);
                        _cs.euler.set(0, window._freecamYaw, 0, 'YXZ');
                        _cs.right.set(1, 0, 0).applyEuler(_cs.euler);
                        window._freecamPos.addScaledVector(_cs.fwd, fMoveF * fSpd);
                        window._freecamPos.addScaledVector(_cs.right, fMoveR * fSpd);
                        window._freecamPos.y += fMoveU * fSpd;
                        ctx.camera.position.copy(window._freecamPos);
                        ctx.camera.rotation.set(window._freecamPitch, window._freecamYaw, 0, 'YXZ');
                    } else if (ctx.isBossCutscene && ctx.bossCutsceneCam) {
                        if (Math.abs(ctx.camera.near - 0.22) > 0.01) {
                            ctx.camera.near = 0.22;
                            ctx.camera.updateProjectionMatrix();
                        }
                        ctx.camera.position.lerp(ctx.bossCutsceneCam.pos, 1 - Math.exp(-8 * dt));
                        ctx.camera.lookAt(ctx.bossCutsceneCam.lookAt);
                    } else if (ctx.cameraMode === 0) {
                        if (Math.abs(ctx.camera.near - 0.05) > 0.005) {
                            ctx.camera.near = 0.05;
                            ctx.camera.updateProjectionMatrix();
                        }
                        if (typeof window._camSmoothY !== 'number' || Math.abs(ctx.player.pos.y - window._camSmoothY) > 2.8) {
                            window._camSmoothY = ctx.player.pos.y;
                        } else {
                            window._camSmoothY += (ctx.player.pos.y - window._camSmoothY) * (1 - Math.exp(-24 * dt));
                        }
                        let eyeFwd = Math.min(0.10, 0.10 + camZOff);
                        const potionSway = ctx.potionActiveUntil > now ? Math.sin(ctx.potionJitterTime * 2.4) * 0.11 : 0;
                        const eyeY = window._camSmoothY + 1.56 + camHeightOff + potionSway;
                        let camX = ctx.player.pos.x - Math.sin(ctx.player.yaw) * eyeFwd + potionSway * Math.cos(ctx.player.yaw);
                        let camZ = ctx.player.pos.z - Math.cos(ctx.player.yaw) * eyeFwd - potionSway * Math.sin(ctx.player.yaw);
                        // Не даём камере проваливаться внутрь стены, если игрок упёрся в блок
                        if (typeof ctx.isSolidBlockAt === 'function') {
                            const probeDist = eyeFwd + 0.09;
                            const px = ctx.player.pos.x - Math.sin(ctx.player.yaw) * probeDist;
                            const pz = ctx.player.pos.z - Math.cos(ctx.player.yaw) * probeDist;
                            if (ctx.isSolidBlockAt(px, eyeY, pz) || ctx.isSolidBlockAt(camX, eyeY, camZ)) {
                                camX = ctx.player.pos.x;
                                camZ = ctx.player.pos.z;
                            }
                        }
                        ctx.camera.position.set(
                            camX,
                            window._camSmoothY + 1.56 + camHeightOff + potionSway,
                            camZ
                        );
                        ctx.camera.rotation.set(ctx.player.pitch, ctx.player.yaw, 0, 'YXZ');
                    } else if (ctx.cameraMode === 1) {
                        if (Math.abs(ctx.camera.near - 0.1) > 0.01) {
                            ctx.camera.near = 0.1;
                            ctx.camera.updateProjectionMatrix();
                        }
                        _cs.dir.set(Math.sin(ctx.player.yaw), -Math.sin(ctx.player.pitch) * 0.65, Math.cos(ctx.player.yaw)).normalize();
                        _cs.target.set(ctx.player.pos.x, ctx.player.pos.y + 1.55 + camHeightOff, ctx.player.pos.z).addScaledVector(_cs.dir, camThirdDist);
                        _cs.target.y = Math.max(3.8, _cs.target.y);
                        ctx.camera.position.lerp(_cs.target, 1 - Math.exp(-18 * dt));
                        _cs.lookAt.set(ctx.player.pos.x, ctx.player.pos.y + 1.15 + camHeightOff * 0.6, ctx.player.pos.z);
                        ctx.camera.lookAt(_cs.lookAt);
                    } else {
                        if (Math.abs(ctx.camera.near - 0.1) > 0.01) {
                            ctx.camera.near = 0.1;
                            ctx.camera.updateProjectionMatrix();
                        }
                        _cs.dir.set(-Math.sin(ctx.player.yaw), Math.sin(ctx.player.pitch) * 0.55 + 0.12, -Math.cos(ctx.player.yaw)).normalize();
                        let safeDist = camThirdDist;
                        for (let d = 0.6; d <= camThirdDist; d += 0.3) {
                            const tx = ctx.player.pos.x + _cs.dir.x * d;
                            const ty = ctx.player.pos.y + 1.35 + camHeightOff + _cs.dir.y * d;
                            const tz = ctx.player.pos.z + _cs.dir.z * d;
                            if (ctx.isSolidBlockAt(tx, ty, tz)) {
                                safeDist = Math.max(1.1, d - 0.35);
                                break;
                            }
                        }
                        _cs.target.set(
                            ctx.player.pos.x + _cs.dir.x * safeDist,
                            Math.max(3.85, ctx.player.pos.y + 1.35 + camHeightOff + _cs.dir.y * safeDist),
                            ctx.player.pos.z + _cs.dir.z * safeDist
                        );
                        ctx.camera.position.lerp(_cs.target, 1 - Math.exp(-18 * dt));
                        _cs.lookAt.set(ctx.player.pos.x, ctx.player.pos.y + 1.1 + camHeightOff * 0.6, ctx.player.pos.z);
                        ctx.camera.lookAt(_cs.lookAt);
                    }

                    // Таймер и экранные координаты облачка крика
                    if (ctx.shoutTimeLeft > 0 && !ctx.isEditorOpen) {
                        ctx.shoutTimeLeft -= dt;
                        if (ctx.shoutTimeLeft <= 0) {
                            ctx.hideShoutBubble();
                        } else {
                            const shoutTarget = ctx.carriedEntity || ctx.coShakingEntity || ctx.entities.find(x => x.netCarriedBy);
                            if (shoutTarget) {
                                _cs.headWorld.set(shoutTarget.pos.x, shoutTarget.pos.y + 1.05, shoutTarget.pos.z);
                                _cs.headWorld.project(ctx.camera);
                                if (_cs.headWorld.z < 1) {
                                    const sx = (_cs.headWorld.x * 0.5 + 0.5) * window.innerWidth;
                                    const sy = (-_cs.headWorld.y * 0.5 + 0.5) * window.innerHeight;
                                    ctx.shoutBubble.style.left = `${Math.max(105, Math.min(window.innerWidth - 105, sx))}px`;
                                    ctx.shoutBubble.style.top = `${Math.max(58, Math.min(window.innerHeight - 60, sy))}px`;
                                    ctx.shoutBubble.style.opacity = ctx.shoutTimeLeft < 0.35 ? String(Math.max(0, ctx.shoutTimeLeft / 0.35)) : '1';
                                } else {
                                    ctx.shoutBubble.style.opacity = '0';
                                }
                            } else {
                                ctx.shoutBubble.style.left = `${window.innerWidth / 2}px`;
                                ctx.shoutBubble.style.top = `120px`;
                            }
                        }
                    } else if (ctx.shoutBubble && ctx.shoutBubble.style.display !== 'none') {
                        ctx.hideShoutBubble();
                    }

                    ctx.camRenderFrame++;
                    if (ctx.camRenderFrame % 6 === 0 && !ctx.isEditorOpen) {
                        let targetCh = ctx.activeMonitorChannel || 1;
                        let hasMonitor = false;
                        for (const [k, v] of ctx.worldMap.entries()) {
                            if (v === 'monitor') { hasMonitor = true; break; }
                        }
                        let activeCamKey = null;
                        for (const [k, v] of ctx.worldMap.entries()) {
                            if (v === 'camera_block' && (ctx.blockChannels.get(k) || 1) === targetCh) { activeCamKey = k; break; }
                        }
                        if (hasMonitor && !activeCamKey && !ctx.camRenderTarget) {
                            ctx.monCtx.fillStyle = '#0f172a';
                            ctx.monCtx.fillRect(0, 0, 128, 128);
                            ctx.monCtx.fillStyle = '#ef4444';
                            ctx.monCtx.font = 'bold 12px monospace';
                            ctx.monCtx.fillText(`NO CAM CH:${targetCh}`, 14, 66);
                            ctx.monFallbackTex.needsUpdate = true;
                            if (ctx.BLOCK_TYPES.monitor && ctx.BLOCK_TYPES.monitor.materials) {
                                ctx.BLOCK_TYPES.monitor.materials.forEach((mat) => {
                                    if (mat.map !== ctx.monFallbackTex) { mat.map = ctx.monFallbackTex; mat.needsUpdate = true; }
                                });
                            }
                        } else if (hasMonitor && activeCamKey) {
                            const [cx, cy, cz] = activeCamKey.split(',').map(Number);
                            const dir = ctx.cameraDirs.get(activeCamKey) || 0;
                            if (ctx.camRenderTarget) {
                                const lookOffsets = [[0, 0, -5], [5, 0, 0], [0, 0, 5], [-5, 0, 0], [0, 5, -0.1], [0, -5, -0.1]];
                                const [lx, ly, lz] = lookOffsets[dir];
                                ctx.securityCam.position.set(cx, cy + 0.2, cz);
                                ctx.securityCam.lookAt(cx + lx, cy + ly, cz + lz);
                                const camInst = ctx.instancedGroups['camera_block'];
                                if (camInst) camInst.visible = false;
                                ctx.renderer.setRenderTarget(ctx.camRenderTarget);
                                ctx.renderer.render(ctx.scene, ctx.securityCam);
                                ctx.renderer.setRenderTarget(null);
                                if (camInst) camInst.visible = true;
                            } else {
                                ctx.monCtx.fillStyle = '#0f172a';
                                ctx.monCtx.fillRect(0, 0, 128, 128);
                                ctx.monCtx.fillStyle = '#38bdf8';
                                ctx.monCtx.font = 'bold 11px monospace';
                                ctx.monCtx.fillText(`CAM CH:${targetCh} D:${dir}`, 8, 16);
                                ctx.monCtx.strokeStyle = '#1e293b';
                                ctx.monCtx.strokeRect(4, 4, 120, 120);
                                ctx.entities.forEach((e) => {
                                    const dx = e.pos.x - cx, dz = e.pos.z - cz;
                                    if (Math.abs(dx) < 16 && Math.abs(dz) < 16) {
                                        ctx.monCtx.fillStyle = e.kind === 'anime' ? '#f472b6' : '#f8fafc';
                                        ctx.monCtx.fillRect(64 + dx * 3.5, 64 + dz * 3.5, 5, 5);
                                    }
                                });
                                ctx.monCtx.fillStyle = '#22c55e';
                                ctx.monCtx.fillRect(64 + (ctx.player.pos.x - cx) * 3.5, 64 + (ctx.player.pos.z - cz) * 3.5, 5, 5);
                                ctx.monFallbackTex.needsUpdate = true;
                            }
                            const texOut = ctx.camRenderTarget ? ctx.camRenderTarget.texture : ctx.monFallbackTex;
                            if (ctx.BLOCK_TYPES.monitor && ctx.BLOCK_TYPES.monitor.materials) {
                                ctx.BLOCK_TYPES.monitor.materials.forEach((mat) => {
                                    if (mat.map !== texOut) {
                                        mat.map = texOut;
                                        mat.needsUpdate = true;
                                    }
                                });
                            }
                        }
                    }
                    const grabBtnEl = document.getElementById('btn-grab-sheep');
                    const rotBtnEl = document.getElementById('btn-rotate-held');
                    const fbBtnEl = document.getElementById('btn-shake-fb');
                    const udBtnEl = document.getElementById('btn-shake-ud');
                    const ud2BtnEl = document.getElementById('btn-shake-ud2');
                    const rakBtnEl = document.getElementById('btn-shake-rak');
                    const patBtnEl = document.getElementById('btn-pat-k');
                    const strokeBtnEl = document.getElementById('btn-stroke-arm');
                    if (strokeBtnEl) strokeBtnEl.style.display = !ctx.safeMode ? '' : 'none';
                    if (ctx.safeMode && ctx.strokeArmMode) {
                        ctx.strokeArmMode = false;
                        ctx.updateStrokeArmUI();
                    }
                    const isHolding = !!(ctx.carriedEntity || ctx.coShakingEntity);
                    let nearEntity = false;
                    if (!isHolding) {
                        for (let i = 0; i < ctx.entities.length; i++) {
                            if (!ctx.safeMode && ctx.entities[i].pos.distanceTo(ctx.player.pos) < 4.4) { nearEntity = true; break; }
                        }
                    }
                    if (grabBtnEl) grabBtnEl.style.display = (isHolding || nearEntity) ? '' : 'none';
                    [rotBtnEl, fbBtnEl, udBtnEl, ud2BtnEl, rakBtnEl, patBtnEl].forEach((b) => { if (b) b.style.display = isHolding ? '' : 'none'; });
                    const remoteAlpha = 1 - Math.exp(-12 * dt);
                    ctx.mp.remotes.forEach((rec) => {
                        if (rec.targetPos) rec.rig.root.position.lerp(rec.targetPos, remoteAlpha);
                        if (typeof rec.targetYaw === 'number') {
                            let dYaw = rec.targetYaw - rec.rig.root.rotation.y;
                            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
                            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
                            rec.rig.root.rotation.y += dYaw * remoteAlpha;
                        }
                        if (rec.data && rec.data.emote && typeof ctx.applyEmoteToRig === 'function') {
                            rec._wasEmoting = true;
                            ctx.applyEmoteToRig(rec.rig, rec.data.emote, now / 1000, false);
                        } else {
                            if (rec._wasEmoting && typeof ctx.resetRigEmotePose === 'function') {
                                rec._wasEmoting = false;
                                ctx.resetRigEmotePose(rec.rig, false);
                            }
                            if (rec.data && rec.data.stroking && !ctx.safeMode) {
                                ctx.poseRightArmToThirdArm(rec.rig, typeof rec.data.strokePos === 'number' ? rec.data.strokePos : 0.5);
                            }
                        }
                    });
                    if (!window._burgerRockets) window._burgerRockets = [];
                    if (!window._spawnBurgerRocket) {
                        const playBurgerLaunchSfx = () => {
                            try {
                                const AC = window.AudioContext || window.webkitAudioContext;
                                if (!AC) return;
                                const ac = window._burgerSfxAc || (window._burgerSfxAc = new AC());
                                if (ac.state === 'suspended') ac.resume().catch(() => {});
                                const t = ac.currentTime;
                                const osc = ac.createOscillator();
                                const gain = ac.createGain();
                                osc.type = 'triangle';
                                osc.frequency.setValueAtTime(240, t);
                                osc.frequency.exponentialRampToValueAtTime(68, t + 0.16);
                                gain.gain.setValueAtTime(0.28, t);
                                gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
                                osc.connect(gain); gain.connect(ac.destination);
                                osc.start(t); osc.stop(t + 0.19);
                            } catch (_) {}
                        };
                        window._spawnBurgerRocket = (forcedOrigin = null, forcedVel = null, fromNet = false) => {
                            playBurgerLaunchSfx();
                            const dir = new ctx.THREE.Vector3();
                            let origin;
                            let vel;
                            if (forcedOrigin && forcedVel) {
                                origin = new ctx.THREE.Vector3(forcedOrigin.x, forcedOrigin.y, forcedOrigin.z);
                                vel = new ctx.THREE.Vector3(forcedVel.x, forcedVel.y, forcedVel.z);
                            } else {
                                ctx.camera.getWorldDirection(dir).normalize();
                                origin = ctx.camera.position.clone().addScaledVector(dir, 1.0);
                                vel = dir.clone().multiplyScalar(24);
                                if (ctx.mp && ctx.mp.connected && typeof ctx.mpBroadcast === 'function') {
                                    ctx.mpBroadcast({
                                        type: 'burgerRocket',
                                        x: origin.x, y: origin.y, z: origin.z,
                                        vx: vel.x, vy: vel.y, vz: vel.z
                                    });
                                }
                            }
                            const bg = new ctx.THREE.Group();
                            const bunMat = new ctx.THREE.MeshLambertMaterial({ color: 0xf59e0b });
                            const pattyMat = new ctx.THREE.MeshLambertMaterial({ color: 0x78350f });
                            const letMat = new ctx.THREE.MeshLambertMaterial({ color: 0x22c55e });
                            const b1 = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.24, 0.22, 0.09, 10), bunMat);
                            b1.position.y = -0.09;
                            const pat = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.25, 0.25, 0.08, 10), pattyMat);
                            const letM = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.26, 0.26, 0.05, 10), letMat);
                            letM.position.y = 0.06;
                            const b2 = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.24, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), bunMat);
                            b2.position.y = 0.08;
                            bg.add(b1, pat, letM, b2);
                            bg.position.copy(origin);
                            ctx.scene.add(bg);
                            window._burgerRockets.push({ mesh: bg, vel, life: 4.0, fromNet: !!fromNet });
                        };
                    }
                    if (window._burgerRockets.length) {
                        for (let i = window._burgerRockets.length - 1; i >= 0; i--) {
                            const r = window._burgerRockets[i];
                            r.life -= dt;
                            r.vel.y -= 3.2 * dt;
                            r.mesh.position.addScaledVector(r.vel, dt);
                            r.mesh.rotation.y += dt * 8;
                            r.mesh.rotation.x += dt * 4;
                            const p = r.mesh.position;
                            const gx = Math.floor(p.x + 0.5), gy = Math.floor(p.y), gz = Math.floor(p.z + 0.5);

                            let hitRemoteId = null;
                            if (ctx.mp && ctx.mp.remotes) {
                                ctx.mp.remotes.forEach((rec, pid) => {
                                    if (!hitRemoteId && rec && rec.rig && rec.rig.root && rec.rig.root.position.distanceTo(p) < 1.35) {
                                        hitRemoteId = pid;
                                    }
                                });
                            }
                            let hitEntityIdx = -1;
                            if (ctx.entities) {
                                for (let ei = 0; ei < ctx.entities.length; ei++) {
                                    const ent = ctx.entities[ei];
                                    if (ent && ent.pos && Math.hypot(ent.pos.x - p.x, ent.pos.z - p.z) < 1.25 && Math.abs((ent.pos.y + 0.9) - p.y) < 1.4) {
                                        hitEntityIdx = ei;
                                        break;
                                    }
                                }
                            }
                            let hitBoss = false;
                            if (!r.fromNet && ctx.boss && ctx.boss.state === 'fight' && ctx.boss.pos && typeof ctx.damageBoss === 'function') {
                                const bCenterY = ctx.boss.pos.y + 2.2;
                                if (Math.hypot(p.x - ctx.boss.pos.x, p.z - ctx.boss.pos.z) < 2.2 && Math.abs(p.y - bCenterY) < 2.6) {
                                    hitBoss = true;
                                }
                            }
                            const hitGround = (ctx.worldMap && ctx.keyOf && ctx.worldMap.has(ctx.keyOf(gx, gy, gz))) || p.y <= 0.1;

                            if (hitRemoteId || hitEntityIdx !== -1 || hitBoss || hitGround || r.life <= 0) {
                                if (!r.fromNet && typeof ctx.explodeTnt === 'function') {
                                    ctx.explodeTnt(gx, gy, gz);
                                } else if (r.fromNet) {
                                    if (typeof ctx.playTntSound === 'function') ctx.playTntSound('boom');
                                    if (typeof ctx.spawnConfettiBurst === 'function') ctx.spawnConfettiBurst(24, new ctx.THREE.Vector3(gx, gy + 0.5, gz), false);
                                }
                                if (hitBoss && typeof ctx.damageBoss === 'function') {
                                    ctx.damageBoss(35, false);
                                }
                                // Убиваем задетых игроков и персонажей (включая прямое попадание и радиус взрыва)
                                if (!r.fromNet && ctx.mp && ctx.mp.connected && typeof ctx.mpBroadcast === 'function') {
                                    if (hitRemoteId) ctx.mpBroadcast({ type: 'burgerKill', targetId: hitRemoteId });
                                    if (ctx.mp.remotes) {
                                        ctx.mp.remotes.forEach((rec, pid) => {
                                            if (pid !== hitRemoteId && rec && rec.rig && rec.rig.root && rec.rig.root.position.distanceTo(p) < 3.4) {
                                                ctx.mpBroadcast({ type: 'burgerKill', targetId: pid });
                                            }
                                        });
                                    }
                                }
                                if (ctx.entities) {
                                    for (let ei = ctx.entities.length - 1; ei >= 0; ei--) {
                                        const ent = ctx.entities[ei];
                                        if (ei === hitEntityIdx || (ent && ent.pos && ent.pos.distanceTo(p) < 3.4)) {
                                            if (ctx.carriedEntity === ent) ctx.carriedEntity = null;
                                            if (ent.rig && ent.rig.root) ctx.scene.remove(ent.rig.root);
                                            ctx.entities.splice(ei, 1);
                                            if (typeof ctx.updateEntityCounter === 'function') ctx.updateEntityCounter();
                                        }
                                    }
                                }
                                ctx.scene.remove(r.mesh);
                                window._burgerRockets.splice(i, 1);
                            }
                        }
                    }
                    if (!window._snowBullets) window._snowBullets = [];
                    if (!window._spawnSnowBullet) {
                        window._spawnSnowBullet = () => {
                            const dir = new ctx.THREE.Vector3();
                            ctx.camera.getWorldDirection(dir).normalize();
                            const origin = ctx.camera.position.clone().addScaledVector(dir, 0.9);
                            const geo = new ctx.THREE.SphereGeometry(0.16, 10, 8);
                            const mat = new ctx.THREE.MeshBasicMaterial({ color: 0xf8fafc });
                            const mesh = new ctx.THREE.Mesh(geo, mat);
                            mesh.position.copy(origin);
                            ctx.scene.add(mesh);
                            window._snowBullets.push({
                                mesh,
                                vel: dir.multiplyScalar(22),
                                life: 3.0
                            });
                        };
                    }
                    if (window._snowBullets.length) {
                        const snowMat = new ctx.THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 });
                        const snowGeo = new ctx.THREE.BoxGeometry(0.95, 0.08, 0.95);
                        for (let i = window._snowBullets.length - 1; i >= 0; i--) {
                            const b = window._snowBullets[i];
                            b.life -= dt;
                            b.vel.y -= 9.5 * dt;
                            b.mesh.position.addScaledVector(b.vel, dt);
                            const p = b.mesh.position;
                            const gx = Math.floor(p.x + 0.5), gy = Math.floor(p.y), gz = Math.floor(p.z + 0.5);
                            let hitPlayer = false;
                            if (typeof remotePlayers !== 'undefined' && remotePlayers && remotePlayers.forEach) {
                                remotePlayers.forEach((rec) => {
                                    if (!hitPlayer && rec && rec.rig && rec.rig.root && rec.rig.root.position.distanceTo(p) < 1.2) {
                                        hitPlayer = true;
                                    }
                                });
                            }
                            if (hitPlayer) {
                                if (typeof window.triggerSnowSplash === 'function') window.triggerSnowSplash(2.5);
                                ctx.scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                                continue;
                            }
                            if (ctx.boss && ctx.boss.state === 'fight' && ctx.boss.pos && typeof ctx.damageBoss === 'function') {
                                const bCenterY = ctx.boss.pos.y + 2.2;
                                if (Math.hypot(p.x - ctx.boss.pos.x, p.z - ctx.boss.pos.z) < 2.1 && Math.abs(p.y - bCenterY) < 2.6) {
                                    ctx.damageBoss(10, false);
                                    ctx.scene.remove(b.mesh);
                                    window._snowBullets.splice(i, 1);
                                    continue;
                                }
                            }
                            const hitGround = (ctx.worldMap && ctx.keyOf && ctx.worldMap.has(ctx.keyOf(gx, gy, gz))) || (typeof getBlockData === 'function' && getBlockData(gx, gy, gz)) || p.y <= 0.1;
                            if (hitGround || b.life <= 0) {
                                if (hitGround && typeof ctx.setBlockData === 'function' && ctx.worldMap && ctx.keyOf) {
                                    for (let dx = -1; dx <= 1; dx++) {
                                        for (let dz = -1; dz <= 1; dz++) {
                                            const px = gx + dx;
                                            const pz = gz + dz;
                                            let py = null;
                                            for (let sy = gy + 2; sy >= gy - 2; sy--) {
                                                const bt = ctx.worldMap.get(ctx.keyOf(px, sy, pz));
                                                if (bt && bt !== 'snow') { py = sy; break; }
                                            }
                                            if (py !== null) {
                                                const topType = ctx.worldMap.get(ctx.keyOf(px, py, pz));
                                                if (topType === 'grow_soil') {
                                                    ctx.setBlockData(px, py, pz, 'wet_grow_soil');
                                                } else if (topType !== 'wet_grow_soil' && !ctx.worldMap.has(ctx.keyOf(px, py + 1, pz))) {
                                                    ctx.setBlockData(px, py + 1, pz, 'snow');
                                                }
                                            }
                                        }
                                    }
                                }
                                ctx.scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                            }
                        }
                    }
                    // Рост посаженной лунной травы на увлажнённой почве под фитолампой
                    if (ctx.growingHerbs && ctx.growingHerbs.size > 0) {
                        ctx.growingHerbs.forEach((hg, hk) => {
                            const cur = ctx.worldMap && ctx.worldMap.get(hk);
                            const soil = ctx.worldMap && ctx.worldMap.get(ctx.keyOf(hg.x, hg.y - 1, hg.z));
                            if (!cur || (cur !== 'herb_sprout_1' && cur !== 'herb_sprout_2') || soil !== 'wet_grow_soil') {
                                ctx.growingHerbs.delete(hk);
                                return;
                            }
                            const elapsed = now - hg.plantedAt;
                            if (hg.stage === 1 && elapsed >= 6000) {
                                hg.stage = 2;
                                ctx.setBlockData(hg.x, hg.y, hg.z, 'herb_sprout_2');
                            } else if (hg.stage === 2 && elapsed >= 12000) {
                                ctx.setBlockData(hg.x, hg.y, hg.z, 'herb_plant');
                                ctx.growingHerbs.delete(hk);
                            }
                        });
                    }
                    // Музыка колонки у ларька (единый Audio-инстанс, макс. громкость 40%; пропадает если сломать колонку) и подсказка диалога
                    if (ctx.herbStalls && ctx.herbStalls.length > 0 && ctx.player && ctx.player.pos) {
                        let nearStall = null;
                        let closestDist = Infinity;
                        for (let i = 0; i < ctx.herbStalls.length; i++) {
                            const st = ctx.herbStalls[i];
                            const d = Math.hypot(ctx.player.pos.x - st.cx, ctx.player.pos.z - st.cz);
                            const sx = typeof st.speakerX === 'number' ? st.speakerX : (st.cx + 2);
                            const sy = typeof st.speakerY === 'number' ? st.speakerY : st.y;
                            const sz = typeof st.speakerZ === 'number' ? st.speakerZ : (st.cz + 1);
                            const hasSpeaker = !!(ctx.worldMap && ctx.keyOf && ctx.worldMap.get(ctx.keyOf(sx, sy, sz)) === 'jukebox');
                            if (hasSpeaker && d < closestDist) closestDist = d;
                            if (d < 4.6 && Math.abs(ctx.player.pos.y - st.y) < 4) nearStall = st;
                        }
                        if (closestDist < 28) {
                            if (!window._herbStallAudio) {
                                window._herbStallAudio = new Audio('https://knede4.github.io/izibridhi.mp3');
                                window._herbStallAudio.loop = true;
                                window._herbStallAudio.crossOrigin = 'anonymous';
                            }
                            window._herbStallAudio.volume = Math.max(0, Math.min(0.40, 0.40 * (1 - closestDist / 28)));
                            if (window._herbStallAudio.paused && !window._herbStallAudioBlocked) {
                                window._herbStallAudio.play().catch(() => { window._herbStallAudioBlocked = true; });
                            }
                        } else if (window._herbStallAudio && !window._herbStallAudio.paused) {
                            window._herbStallAudio.volume = 0;
                            window._herbStallAudio.pause();
                        }
                        const dWrap = document.getElementById('dealer-prompt-wrap');
                        if (dWrap) {
                            if (nearStall && !ctx.carriedEntity) {
                                const goldN = typeof ctx.countInventoryItem === 'function' ? ctx.countInventoryItem('gold_ore') : 0;
                                const dTxt = document.getElementById('dealer-prompt-text');
                                if (dTxt) {
                                    dTxt.textContent = goldN >= 5
                                        ? `🧔 Мужик: Накопил? (${goldN}/5 руды) — купи 1 порошок!`
                                        : `🧔 Мужик у ларька (Золотой руды: ${goldN}/5)`;
                                }
                                dWrap.classList.remove('hidden');
                            } else {
                                dWrap.classList.add('hidden');
                            }
                        }
                    }
                    // Обновляем громкость, 3D-стерео панораму и вылетающие ноты активных проигрывателей в радиусе 30 блоков
                    if (ctx.jukeboxes && ctx.jukeboxes.size > 0 && ctx.player && ctx.player.pos) {
                        const masterVol = typeof window._jukeboxVolume === 'number' ? window._jukeboxVolume : 0.75;
                        const rx = Math.cos(ctx.player.yaw);
                        const rz = -Math.sin(ctx.player.yaw);
                        if (!window._jukeboxNoteSprites && ctx.scene && typeof ctx.THREE.Sprite === 'function') {
                            const cols = ['#f472b6', '#38bdf8', '#facc15', '#4ade80'];
                            const syms = ['♪', '♫'];
                            window._jukeboxNoteMats = cols.map((col, idx) => {
                                const c = document.createElement('canvas'); c.width = 64; c.height = 64;
                                const g = c.getContext('2d');
                                g.font = 'bold 48px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
                                g.strokeStyle = '#0f172a'; g.lineWidth = 6; g.strokeText(syms[idx % 2], 32, 34);
                                g.fillStyle = col; g.fillText(syms[idx % 2], 32, 34);
                                const tex = new ctx.THREE.CanvasTexture(c);
                                return tex;
                            });
                            window._jukeboxNoteSprites = [];
                        }
                        ctx.jukeboxes.forEach((jb) => {
                            if (!jb || !jb.audio) return;
                            const dx = jb.x - ctx.player.pos.x;
                            const dy = jb.y - ctx.player.pos.y;
                            const dz = jb.z - ctx.player.pos.z;
                            const d = Math.hypot(dx, dy, dz);
                            const vol = d >= 30 ? 0 : Math.max(0, Math.min(1, masterVol * (1 - d / 30)));
                            if (jb.gainNode) jb.gainNode.gain.value = vol;
                            else jb.audio.volume = vol;
                            if (jb.panner) {
                                const horiz = Math.hypot(dx, dz);
                                const pan = horiz > 0.25 ? Math.max(-1, Math.min(1, (dx * rx + dz * rz) / horiz)) : 0;
                                jb.panner.pan.value = pan;
                            }
                            if (window._jukeboxNoteMats && ctx.scene && !jb.audio.paused && d < 35) {
                                // Анимация проигрывателя строго под реальный высокий/резкий бас трека
                                let bass = 0, mid = 0;
                                if (window._jukeboxAudioCtx && window._jukeboxAudioCtx.state === 'suspended') {
                                    window._jukeboxAudioCtx.resume().catch(() => {});
                                }
                                if (jb.analyser && jb.freqData) {
                                    jb.analyser.getByteFrequencyData(jb.freqData);
                                    const avg = (from, to) => {
                                        let s = 0;
                                        for (let i = from; i <= to && i < jb.freqData.length; i++) s += jb.freqData[i];
                                        return s / Math.max(1, to - from + 1) / 255;
                                    };
                                    bass = avg(0, 4);
                                    mid = avg(5, 16);
                                }
                                const prevBass = jb._prevBass || 0;
                                const bassDelta = bass - prevBass;
                                const highThresh = typeof window._jbHighThresh === 'number' ? window._jbHighThresh : 0.58;
                                const sharpDelta = typeof window._jbSharpDelta === 'number' ? window._jbSharpDelta : 0.07;
                                const jumpHigh = typeof window._jbJumpHigh === 'number' ? window._jbJumpHigh : 2.6;
                                const jumpSharp = typeof window._jbJumpSharp === 'number' ? window._jbJumpSharp : 3.5;
                                const isSharpBass = bassDelta > sharpDelta && bass > 0.30;
                                const isHighBass = bass > highThresh;
                                if (jb._y <= 0.01 && (isSharpBass || isHighBass)) {
                                    jb._vel = isSharpBass ? (jumpSharp + bass * 1.4) : (jumpHigh + bass * 1.2);
                                } else if (jb._y > 0.04 && isSharpBass) {
                                    // Если резкий бас бьёт в воздухе — резко притягивает обратно к земле
                                    jb._vel = Math.min(jb._vel, -(jumpSharp + 1.0));
                                }
                                jb._prevBass = bass;
                                jb._vel -= 22.0 * dt;
                                jb._y += jb._vel * dt;
                                if (jb._y <= 0) {
                                    if (jb._vel < -0.9) jb._squash = Math.min(0.36, Math.abs(jb._vel) / 11);
                                    jb._y = 0;
                                    jb._vel = 0;
                                }
                                jb._squash = Math.max(0, (jb._squash || 0) - dt * 3.2);
                                const jMesh = ctx.dynamicBlockMeshes && jb.key ? ctx.dynamicBlockMeshes.get(jb.key) : null;
                                if (jMesh) {
                                    const sx = 1 + jb._squash * 0.60 - (jb._y > 0.03 ? 0.09 : 0) + (bass > 0.45 ? bass * 0.08 : 0);
                                    const sy = 1 - jb._squash * 0.50 + (jb._y > 0.03 ? 0.15 : 0) + (mid > 0.4 ? mid * 0.05 : 0);
                                    jMesh.scale.set(sx, sy, sx);
                                    jMesh.position.y = jb.y + jb._y + (sy - 1) * 0.5;
                                    jMesh.rotation.z = jb._y > 0.02 ? Math.sin(now * 0.012) * (0.04 + bass * 0.10) : 0;
                                }
                                jb._noteCd = (jb._noteCd || 0) - dt;
                                if (jb._noteCd <= 0) {
                                    jb._noteCd = 0.42;
                                    const tex = window._jukeboxNoteMats[Math.floor(Math.random() * window._jukeboxNoteMats.length)];
                                    const sp = new ctx.THREE.Sprite(new ctx.THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 1, depthWrite: false }));
                                    sp.position.set(jb.x + (Math.random() - 0.5) * 0.45, jb.y + 0.65, jb.z + (Math.random() - 0.5) * 0.45);
                                    sp.scale.set(0.42, 0.42, 1);
                                    ctx.scene.add(sp);
                                    window._jukeboxNoteSprites.push({ sp, life: 1.4, maxLife: 1.4, vx: (Math.random() - 0.5) * 0.35, vz: (Math.random() - 0.5) * 0.35 });
                                }
                            }
                        });
                    }
                    if (window._jukeboxNoteSprites && window._jukeboxNoteSprites.length > 0 && ctx.scene) {
                        for (let i = window._jukeboxNoteSprites.length - 1; i >= 0; i--) {
                            const n = window._jukeboxNoteSprites[i];
                            n.life -= dt;
                            if (n.life <= 0) {
                                ctx.scene.remove(n.sp);
                                if (n.sp.material) n.sp.material.dispose();
                                window._jukeboxNoteSprites.splice(i, 1);
                            } else {
                                n.sp.position.y += dt * 0.95;
                                n.sp.position.x += n.vx * dt;
                                n.sp.position.z += n.vz * dt;
                                n.sp.material.opacity = Math.max(0, n.life / n.maxLife);
                            }
                        }
                    }
                    if (ctx.bossScreenShake > 0) {
                        ctx.bossScreenShake = Math.max(0, ctx.bossScreenShake - dt);
                        const amp = Math.min(0.65, ctx.bossScreenShake * 0.55);
                        const sx = (Math.random() - 0.5) * amp;
                        const sy = (Math.random() - 0.5) * amp;
                        const sz = (Math.random() - 0.5) * amp;
                        ctx.camera.position.x += sx;
                        ctx.camera.position.y += sy;
                        ctx.camera.position.z += sz;
                        ctx.renderer.render(ctx.scene, ctx.camera);
                        ctx.camera.position.x -= sx;
                        ctx.camera.position.y -= sy;
                        ctx.camera.position.z -= sz;
                    } else {
                        ctx.renderer.render(ctx.scene, ctx.camera);
                    }
                };

                // Тёмный экран предзагрузки + прогрев шейдеров/текстур на 360°, чтобы не лагало при вращении камеры
                (function runPreloadWarmup() {
                    let overlay = document.getElementById('preload-warmup-overlay');
                    if (!overlay) {
                        overlay = document.createElement('div');
                        overlay.id = 'preload-warmup-overlay';
                        overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#07090f;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#e2e8f0;font-family:Inter,system-ui,sans-serif;transition:opacity 0.35s ease;touch-action:none;';
                        overlay.innerHTML = '<div style="font-size:18px;font-weight:700;letter-spacing:0.02em;">Загрузка мира...</div>' +
                            '<div style="width:min(260px,70vw);height:6px;background:rgba(255,255,255,0.12);border-radius:999px;overflow:hidden;">' +
                            '<div id="preload-warmup-bar" style="width:8%;height:100%;background:linear-gradient(90deg,#38bdf8,#818cf8);border-radius:999px;transition:width 0.15s ease;"></div></div>' +
                            '<div id="preload-warmup-text" style="font-size:12px;color:#94a3b8;">Подготовка сцены и текстур...</div>';
                        document.body.appendChild(overlay);
                    }
                    const bar = document.getElementById('preload-warmup-bar');
                    const txt = document.getElementById('preload-warmup-text');
                    window.isWorldLoading = true;
                    ctx.hideLoadingScreen();

                    const angles = [
                        { y: 0, p: 0, label: 'Прогрев сцены (1/6)...' },
                        { y: Math.PI * 0.5, p: 0, label: 'Прогрев сцены (2/6)...' },
                        { y: Math.PI, p: 0, label: 'Прогрев сцены (3/6)...' },
                        { y: Math.PI * 1.5, p: 0, label: 'Прогрев сцены (4/6)...' },
                        { y: 0, p: -0.45, label: 'Компиляция шейдеров (5/6)...' },
                        { y: 0, p: 0.45, label: 'Финальная подготовка (6/6)...' }
                    ];
                    const savedYaw = ctx.camera.rotation.y;
                    const savedPitch = ctx.camera.rotation.x;
                    let step = 0;

                    if (typeof ctx.ensureChunksAround === 'function') {
                        try { ctx.ensureChunksAround(ctx.player.pos.x, ctx.player.pos.z); } catch (_) {}
                    }
                    if (typeof ctx.renderer.compile === 'function') {
                        try { ctx.renderer.compile(ctx.scene, ctx.camera); } catch (_) {}
                    }

                    const nextWarmupStep = () => {
                        if (step < angles.length) {
                            const a = angles[step];
                            ctx.camera.rotation.set(a.p, a.y, 0, 'YXZ');
                            try { ctx.renderer.render(ctx.scene, ctx.camera); } catch (_) {}
                            step++;
                            if (bar) bar.style.width = `${Math.round((step / angles.length) * 100)}%`;
                            if (txt) txt.textContent = a.label;
                            requestAnimationFrame(nextWarmupStep);
                        } else {
                            ctx.camera.rotation.set(savedPitch, savedYaw, 0, 'YXZ');
                            window.isWorldLoading = false;
                            if (overlay) {
                                overlay.style.opacity = '0';
                                setTimeout(() => { if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 380);
                            }
                            ctx.activeAnimFrameId = requestAnimationFrame(ctx.animate);
                        }
                    };
                    requestAnimationFrame(nextWarmupStep);
                })();
    }
}
