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
                        const pd={id:ctx.mp.playerId,nick:ctx.myNick,x:ctx.player.pos.x,y:ctx.player.pos.y,z:ctx.player.pos.z,yaw:ctx.player.yaw,step:ctx.player.stepPhase,skin:ctx.playerSkinConfig,carrying:!!(ctx.carriedEntity||ctx.coShakingEntity),shaking:ctx.shakeMode!=='none',shakePhase: ctx.shakePhase,shakeMode: ctx.shakeMode,carriedNetId:ctx.carriedEntity?ctx.carriedEntity.netId:null,thirdArmAngle:ctx.playerRig&&ctx.playerRig.thirdArmPivot?ctx.playerRig.thirdArmPivot.rotation.x:0,thirdArmScaleZ:ctx.playerRig&&ctx.playerRig.thirdArmPivot?ctx.playerRig.thirdArmPivot.scale.z:1,stroking:ctx.strokeArmMode&&!ctx.safeMode,strokePos:ctx.strokeArmPos,thirdArmY:ctx.thirdArmOffsetY,thirdArmLen:ctx.thirdArmLength};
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
                                waistScale:ctx.animeWaistScale
                            });
                        }
                    }
                    if (ctx.fpsTimer >= 0.5) {
                        const currentFps = Math.round(ctx.frames / ctx.fpsTimer);
                        if (ctx.fpsDisplay) ctx.fpsDisplay.textContent = String(currentFps);
                        if (typeof ctx.recordAdaptiveFps === 'function') ctx.recordAdaptiveFps(currentFps);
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
                        if (!window._snowBullets) window._snowBullets = [];
                    if (!window._spawnSnowBullet) {
                        window._spawnSnowBullet = () => {
                            const dir = new ctx.gfx.Vector3();
                            ctx.camera.getWorldDirection(dir).normalize();
                            const origin = ctx.camera.position.clone().addScaledVector(dir, 0.9);
                            const geo = new ctx.gfx.SphereGeometry(0.16, 10, 8);
                            const mat = new ctx.gfx.MeshBasicMaterial({ color: 0xf8fafc });
                            const mesh = new ctx.gfx.Mesh(geo, mat);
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
                        const snowMat = new ctx.gfx.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 });
                        const snowGeo = new ctx.gfx.BoxGeometry(0.95, 0.08, 0.95);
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
                            const hitGround = (typeof getBlockData === 'function' && getBlockData(gx, gy, gz)) || p.y <= 0.1;
                            if (hitGround || b.life <= 0) {
                                if (hitGround) {
                                    const patch = new ctx.gfx.Mesh(snowGeo, snowMat);
                                    patch.position.set(gx, Math.max(0.05, gy + 1.04), gz);
                                    ctx.scene.add(patch);
                                    if (!window._snowPatches) window._snowPatches = [];
                                    window._snowPatches.push(patch);
                                    if (window._snowPatches.length > 140) {
                                        const old = window._snowPatches.shift();
                                        ctx.scene.remove(old);
                                    }
                                }
                                ctx.scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                            }
                        }
                    }
                    ctx.renderer.render(ctx.scene, ctx.camera);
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
                        if (window._perfLogEnabled !== false && (_frameGapMs > 50 || _pChunksMs > 10) && (_pStart - ctx._lastPerfLogAt > 1000)) {
                            ctx._lastPerfLogAt = _pStart;
                            const stats = ctx.app && ctx.app.stats && ctx.app.stats.frame ? ctx.app.stats.frame : {};
                            const dc = stats.drawCalls ?? (ctx.app && ctx.app.stats && ctx.app.stats.drawCalls && ctx.app.stats.drawCalls.total) ?? '?';
                            const tris = stats.triangles ?? (ctx.app && ctx.app.stats && ctx.app.stats.drawCalls && ctx.app.stats.drawCalls.triangles) ?? '?';
                            const payload = {
                                frameMs: +ctx._perfWorstMs.toFixed(1),
                                jsMs: +ctx._perfWorstJsMs.toFixed(1),
                                chunksMs: +ctx._perfWorstChunksMs.toFixed(1),
                                drawCalls: dc,
                                tris,
                                entities: ctx.entities ? ctx.entities.length : 0,
                                blocks: ctx.worldMap ? ctx.worldMap.size : 0
                            };
                            if (window.gameLogTag) window.gameLogTag('warn', 'PERF', 'Просадка/фриз кадра', payload);
                            else console.warn('[PERF]', payload);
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

                        if ((ctx.carriedEntity && ctx.shakeMode !== 'none') || ctx.coShakingEntity) {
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

                        if (!ctx.checkPlayerCollision(ctx.player.pos.x + vx * dt, ctx.player.pos.y, ctx.player.pos.z)) {
                            ctx.player.pos.x += vx * dt;
                        } else if (!ctx.checkPlayerCollision(ctx.player.pos.x + vx * dt, ctx.player.pos.y + 1.05, ctx.player.pos.z)) {
                            // Автошаг на холмы высотой 1 блок в открытом мире
                            ctx.player.pos.x += vx * dt;
                            ctx.player.pos.y += 1.02;
                        }
                        if (!ctx.checkPlayerCollision(ctx.player.pos.x, ctx.player.pos.y, ctx.player.pos.z + vz * dt)) {
                            ctx.player.pos.z += vz * dt;
                        } else if (!ctx.checkPlayerCollision(ctx.player.pos.x, ctx.player.pos.y + 1.05, ctx.player.pos.z + vz * dt)) {
                            ctx.player.pos.z += vz * dt;
                            ctx.player.pos.y += 1.02;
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
                        if (window._flyMode) {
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
                            if (ctx.checkPlayerCollision(ctx.player.pos.x, ny, ctx.player.pos.z)) {
                                if (ctx.player.vel.y < 0) ctx.player.onGround = true;
                                ctx.player.vel.y = 0;
                            } else {
                                ctx.player.pos.y = ny;
                                ctx.player.onGround = false;
                            }
                        }
                        if (ctx.player.pos.y < -35) {
                            ctx.player.pos.y = 5.0;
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

                    // Анимация игрока (включая движения рук при тряске персонажа/овечки)
                    if (ctx.playerRig) {
                        ctx.playerRig.root.position.copy(ctx.player.pos);
                        ctx.playerRig.root.rotation.y = ctx.isEditorOpen ? ctx.editorPreviewYaw : (ctx.player.yaw + Math.PI);

                        const legSwing = Math.sin(ctx.player.stepPhase) * 0.55;
                        ctx.playerRig.leftLegPivot.rotation.x = legSwing;
                        ctx.playerRig.rightLegPivot.rotation.x = -legSwing;

                        if (ctx.carriedEntity && !ctx.isEditorOpen) {
                            const tgtA = ctx.carriedEntity.rig && (ctx.carriedEntity.rig.leftArmTrigger || ctx.carriedEntity.rig.leftHand);
                            const tgtB = ctx.carriedEntity.rig && (ctx.carriedEntity.rig.rightArmTrigger || ctx.carriedEntity.rig.rightHand);
                            if (tgtA && tgtB && ctx.playerRig.leftArmPivot.parent && ctx.playerRig.rightArmPivot.parent) {
                                ctx.carriedEntity.rig.root.updateMatrixWorld(true);
                                ctx.playerRig.root.updateMatrixWorld(true);
                                const _wA = new ctx.gfx.Vector3(), _wB = new ctx.gfx.Vector3();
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
                        } else {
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
                                } else {
                                    ctx.playerRig.leftArmPivot.rotation.x = -legSwing * 0.45 - 0.15;
                                }
                                ctx.playerRig.rightArmPivot.rotation.x = legSwing * 0.45;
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
                                    ? (typeof window._girlHeldScale === 'number' ? window._girlHeldScale : defAsuna)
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
                            const targetY = ctx.getSurfaceY(nx, nz);
                            if (Math.abs(nx) < ctx.WORLD_HALF - 3 && Math.abs(nz) < ctx.WORLD_HALF - 3 && Math.abs(targetY - ent.pos.y) <= 1.2) {
                                ent.pos.x = nx;
                                ent.pos.z = nz;
                                ent.pos.y += (targetY - ent.pos.y) * Math.min(1, dt * 10);
                                ent.stepPhase += dt * 7;
                            } else {
                                ent.yaw += Math.PI * 0.6;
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
                        }
                    }

                    // Удерживаемый персонаж / овечка + анимация груди и талии при тряске
                    if (ctx.carriedEntity) {
                        const forwardVec = new ctx.gfx.Vector3(-Math.sin(ctx.player.yaw), 0, -Math.cos(ctx.player.yaw));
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
                                            if (typeof ctx.gfx.Sprite === 'function' && typeof ctx.gfx.SpriteMaterial === 'function') {
                                                const c = document.createElement('canvas'); c.width = 320; c.height = 64;
                                                const drawChildNick = () => {
                                                    const c2d = c.getContext('2d');
                                                    c2d.clearRect(0, 0, 320, 64);
                                                    c2d.fillStyle = 'rgba(15,23,42,0.75)'; c2d.fillRect(0, 12, 320, 40);
                                                    c2d.fillStyle = '#fde047'; c2d.font = 'bold 22px Inter, sans-serif'; c2d.textAlign = 'center';
                                                    c2d.fillText(`Ребенок: ${ctx.myNick}`, 160, 40);
                                                };
                                                drawChildNick();
                                                const tex = new ctx.gfx.CanvasTexture(c);
                                                const sp = new ctx.gfx.Sprite(new ctx.gfx.SpriteMaterial({ map: tex, transparent: true }));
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
                                        const pL = new ctx.gfx.Vector3(), pR = new ctx.gfx.Vector3();
                                        const chestPt = new ctx.gfx.Vector3(), buttPt = new ctx.gfx.Vector3();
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
                                            const fwd = new ctx.gfx.Vector3(-Math.sin(ctx.player.yaw), 0, -Math.cos(ctx.player.yaw));
                                            const right = new ctx.gfx.Vector3(Math.cos(ctx.player.yaw), 0, -Math.sin(ctx.player.yaw));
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
                                                const midRot = new ctx.gfx.Vector3().addVectors(chestPt, buttPt).multiplyScalar(0.5);
                                                const qRot = new ctx.gfx.Quaternion().setFromAxisAngle(right, (curUdAng * Math.PI) / 180);
                                                chestPt.sub(midRot).applyQuaternion(qRot).add(midRot);
                                                buttPt.sub(midRot).applyQuaternion(qRot).add(midRot);
                                            }
                                            const triggerR = Math.max(0.05, curUdRad);
                                            // Closest distance between 3rd arm shaft [a, b] and chest-to-butt trigger [c, d]
                                            const a = new ctx.gfx.Vector3(); ctx.playerRig.thirdArmPivot.getWorldPosition(a);
                                            const b = new ctx.gfx.Vector3(); ctx.playerRig.thirdArmTip.getWorldPosition(b);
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
                                            const aCur = new ctx.gfx.Vector3(), bCur = new ctx.gfx.Vector3(), abCur = new ctx.gfx.Vector3();
                                            const tmpPt = new ctx.gfx.Vector3(), tmpAp = new ctx.gfx.Vector3(), tmpCl = new ctx.gfx.Vector3();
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
                                                const tg = new ctx.gfx.CylinderGeometry(1, 1, 1, 16, 1, false);
                                                const tm = new ctx.gfx.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.30, depthTest: false, wireframe: false });
                                                window._udTriggerMesh = new ctx.gfx.Mesh(tg, tm);
                                                window._udTriggerMesh.renderOrder = 998;
                                                ctx.scene.add(window._udTriggerMesh);
                                            }
                                            window._udTriggerMesh.visible = !!ctx.udTriggerVisible;
                                            if (ctx.udTriggerVisible) {
                                                const mid = new ctx.gfx.Vector3().addVectors(chestPt, buttPt).multiplyScalar(0.5);
                                                window._udTriggerMesh.position.copy(mid);
                                                window._udTriggerMesh.scale.set(triggerR, segLen, triggerR);
                                                const dir = cd.clone().normalize();
                                                window._udTriggerMesh.quaternion.setFromUnitVectors(new ctx.gfx.Vector3(0, 1, 0), dir);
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
                                            const bL = new ctx.gfx.Vector3(); ctx.carriedEntity.rig.leftButt.getWorldPosition(bL);
                                            const bR = new ctx.gfx.Vector3(); ctx.carriedEntity.rig.rightButt.getWorldPosition(bR);
                                            const buttMid = new ctx.gfx.Vector3().addVectors(bL, bR).multiplyScalar(0.5);
                                            const base3 = new ctx.gfx.Vector3(); ctx.playerRig.thirdArmPivot.getWorldPosition(base3);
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
                        if (_customGlbOff) {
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
                        ctx.carriedEntity.rig.root.rotation.set(
                            ctx.heldRotDegX * Math.PI / 180,
                            ctx.player.yaw + Math.PI + (ctx.heldRotDegY * Math.PI / 180),
                            ctx.heldRotDegZ * Math.PI / 180
                        );
                        if (ctx.carriedEntity.kind === 'anime' && ctx.carriedEntity.rig && ctx.carriedEntity.rig.root) {
                            const isHeldAsuna = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka|Ичиносе Асуна|Вильгельмина|Далви|Синдерелла|Какудате Карин|Асуна \(форма\)|Сирена|Эксия|Хаясэ Юка/i.test(ctx.carriedEntity.presetKey || (ctx.carriedEntity.config && ctx.carriedEntity.config.glbUrl) || ctx.carriedEntity.name || '');
                            const finalHeldScale = isHeldAsuna
                                ? (typeof window._girlHeldScale === 'number' ? window._girlHeldScale : 0.30)
                                : ctx.heldGirlScale;
                            ctx.carriedEntity.rig.root.scale.setScalar(finalHeldScale);
                            if (typeof window._deformButtForRig === 'function') {
                                window._deformButtForRig(ctx.carriedEntity.rig, ctx.playerRig);
                            }
                            if (effectiveShakeMode !== 'ud' && effectiveShakeMode !== 'ud2' && ctx.playerRig && ctx.playerRig.leftArmPivot && ctx.playerRig.rightArmPivot) {
                                const trigA = ctx.carriedEntity.rig.leftArmTrigger || ctx.carriedEntity.rig.leftHand;
                                const trigB = ctx.carriedEntity.rig.rightArmTrigger || ctx.carriedEntity.rig.rightHand;
                                if (trigA && trigB) {
                                    ctx.carriedEntity.rig.root.updateMatrixWorld(true);
                                    ctx.playerRig.root.updateMatrixWorld(true);
                                    const wA = new ctx.gfx.Vector3(); trigA.getWorldPosition(wA);
                                    const wB = new ctx.gfx.Vector3(); trigB.getWorldPosition(wB);
                                    const pParent = ctx.playerRig.leftArmPivot.parent;
                                    const lA = pParent ? pParent.worldToLocal(wA.clone()) : wA;
                                    const lB = pParent ? pParent.worldToLocal(wB.clone()) : wB;
                                    const lh = lA.x >= lB.x ? wA : wB;
                                    const rh = lA.x >= lB.x ? wB : wA;
                                    const ls = new ctx.gfx.Vector3(); ctx.playerRig.leftArmPivot.getWorldPosition(ls);
                                    const rs = new ctx.gfx.Vector3(); ctx.playerRig.rightArmPivot.getWorldPosition(rs);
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
                                    const lh = new ctx.gfx.Vector3(0, -0.45, 0).applyMatrix4(ctx.carriedEntity.rig.leftArmPivot.matrixWorld);
                                    const rh = new ctx.gfx.Vector3(0, -0.45, 0).applyMatrix4(ctx.carriedEntity.rig.rightArmPivot.matrixWorld);
                                    const ls = new ctx.gfx.Vector3(); ctx.playerRig.leftArmPivot.getWorldPosition(ls);
                                    const rs = new ctx.gfx.Vector3(); ctx.playerRig.rightArmPivot.getWorldPosition(rs);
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
                                const lb = new ctx.gfx.Vector3(); ctx.carriedEntity.rig.leftButt.getWorldPosition(lb);
                                const rb = new ctx.gfx.Vector3(); ctx.carriedEntity.rig.rightButt.getWorldPosition(rb);
                                const waistMid = new ctx.gfx.Vector3().addVectors(lb, rb).multiplyScalar(0.5);
                                if (ctx.carriedEntity.rig.leftBreast && ctx.carriedEntity.rig.rightBreast) {
                                    const bL = new ctx.gfx.Vector3(); ctx.carriedEntity.rig.leftBreast.getWorldPosition(bL);
                                    const bR = new ctx.gfx.Vector3(); ctx.carriedEntity.rig.rightBreast.getWorldPosition(bR);
                                    const chestMid = new ctx.gfx.Vector3().addVectors(bL, bR).multiplyScalar(0.5);
                                    waistMid.lerp(chestMid, 0.42);
                                }
                                const pRight = new ctx.gfx.Vector3(Math.cos(ctx.player.yaw), 0, -Math.sin(ctx.player.yaw));
                                const tgtL = waistMid.clone().addScaledVector(pRight, -0.22);
                                const tgtR = waistMid.clone().addScaledVector(pRight, 0.22);
                                const ls = new ctx.gfx.Vector3(); ctx.playerRig.leftArmPivot.getWorldPosition(ls);
                                const rs = new ctx.gfx.Vector3(); ctx.playerRig.rightArmPivot.getWorldPosition(rs);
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
                            } else if (effectiveShakeMode === 'ud2' && ctx.playerRig && ctx.playerRig.leftArmPivot && ctx.playerRig.rightArmPivot && ctx.carriedEntity.rig.leftButt && ctx.carriedEntity.rig.rightButt) {
                                const lb = new ctx.gfx.Vector3(); ctx.carriedEntity.rig.leftButt.getWorldPosition(lb);
                                const rb = new ctx.gfx.Vector3(); ctx.carriedEntity.rig.rightButt.getWorldPosition(rb);
                                const ls = new ctx.gfx.Vector3(); ctx.playerRig.leftArmPivot.getWorldPosition(ls);
                                const rs = new ctx.gfx.Vector3(); ctx.playerRig.rightArmPivot.getWorldPosition(rs);
                                if (!(ctx.patTimer > 0 && ctx.patSide === 'left')) {
                                    ctx.playerRig.leftArmPivot.lookAt(rb);
                                    ctx.playerRig.leftArmPivot.rotateX(-Math.PI * 0.5);
                                    ctx.playerRig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(rb) / 0.50));
                                }
                                if (!(ctx.patTimer > 0 && ctx.patSide === 'right')) {
                                    ctx.playerRig.rightArmPivot.lookAt(lb);
                                    ctx.playerRig.rightArmPivot.rotateX(-Math.PI * 0.5);
                                    ctx.playerRig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(lb) / 0.50));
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
                        if ((effectiveShakeMode === 'fb' || effectiveShakeMode === 'ud2') && ctx.playerRig && ctx.playerRig.thirdArmPivot && ctx.playerRig.thirdArmTip) {
                            const maxLen = Math.max(0.4, ctx.thirdArmLength);
                            const tipPos = new ctx.gfx.Vector3();
                            ctx.playerRig.thirdArmTip.getWorldPosition(tipPos);
                            if (ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.torsoGroup) {
                                if (ctx.trigDebugMesh.parent !== ctx.carriedEntity.rig.torsoGroup) ctx.carriedEntity.rig.torsoGroup.add(ctx.trigDebugMesh);
                                ctx.trigDebugMesh.position.set(ctx.trigX, ctx.trigY, ctx.trigZ);
                            } else {
                                if (!ctx.trigDebugMesh.parent) ctx.scene.add(ctx.trigDebugMesh);
                                ctx.trigDebugMesh.position.copy(ctx.carriedEntity.pos).add(new ctx.gfx.Vector3(ctx.trigX, ctx.trigY, ctx.trigZ));
                            }
                            const trigWorld = new ctx.gfx.Vector3();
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
                            lookAt: new ctx.gfx.Vector3(),
                            fwd: new ctx.gfx.Vector3(),
                            right: new ctx.gfx.Vector3(),
                            dir: new ctx.gfx.Vector3(),
                            target: new ctx.gfx.Vector3(),
                            smoothPos: new ctx.gfx.Vector3(ctx.player.pos.x, ctx.player.pos.y + 1.56, ctx.player.pos.z),
                            headWorld: new ctx.gfx.Vector3(),
                            euler: new ctx.gfx.Euler(0, 0, 0, 'YXZ'),
                            init: false
                        };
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
                    } else if (ctx.cameraMode === 0) {
                        const eyeFwd = 0.16;
                        if (window._camSmoothY === undefined) window._camSmoothY = ctx.player.pos.y;
                        window._camSmoothY += (ctx.player.pos.y - window._camSmoothY) * (1 - Math.exp(-16 * dt));
                        const potionSway = ctx.potionActiveUntil > now ? Math.sin(ctx.potionJitterTime * 2.4) * 0.11 : 0;
                        ctx.camera.position.set(
                            ctx.player.pos.x - Math.sin(ctx.player.yaw) * eyeFwd + potionSway * Math.cos(ctx.player.yaw),
                            window._camSmoothY + 1.56 + potionSway,
                            ctx.player.pos.z - Math.cos(ctx.player.yaw) * eyeFwd - potionSway * Math.sin(ctx.player.yaw)
                        );
                        ctx.camera.rotation.set(ctx.player.pitch, ctx.player.yaw, 0, 'YXZ');
                    } else if (ctx.cameraMode === 1) {
                        _cs.dir.set(Math.sin(ctx.player.yaw), -Math.sin(ctx.player.pitch) * 0.65, Math.cos(ctx.player.yaw)).normalize();
                        _cs.target.set(ctx.player.pos.x, ctx.player.pos.y + 1.55, ctx.player.pos.z).addScaledVector(_cs.dir, 3.6);
                        _cs.target.y = Math.max(3.8, _cs.target.y);
                        ctx.camera.position.lerp(_cs.target, 1 - Math.exp(-14 * dt));
                        _cs.lookAt.set(ctx.player.pos.x, ctx.player.pos.y + 1.15, ctx.player.pos.z);
                        ctx.camera.lookAt(_cs.lookAt);
                    } else {
                        _cs.dir.set(-Math.sin(ctx.player.yaw), Math.sin(ctx.player.pitch) * 0.55 + 0.12, -Math.cos(ctx.player.yaw)).normalize();
                        let safeDist = 3.6;
                        for (let d = 0.6; d <= 3.6; d += 0.3) {
                            const tx = ctx.player.pos.x + _cs.dir.x * d;
                            const ty = ctx.player.pos.y + 1.35 + _cs.dir.y * d;
                            const tz = ctx.player.pos.z + _cs.dir.z * d;
                            if (ctx.isSolidBlockAt(tx, ty, tz)) {
                                safeDist = Math.max(1.1, d - 0.35);
                                break;
                            }
                        }
                        _cs.target.set(
                            ctx.player.pos.x + _cs.dir.x * safeDist,
                            Math.max(3.85, ctx.player.pos.y + 1.35 + _cs.dir.y * safeDist),
                            ctx.player.pos.z + _cs.dir.z * safeDist
                        );
                        ctx.camera.position.lerp(_cs.target, 1 - Math.exp(-14 * dt));
                        _cs.lookAt.set(ctx.player.pos.x, ctx.player.pos.y + 1.1, ctx.player.pos.z);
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
                    [rotBtnEl, fbBtnEl, udBtnEl, ud2BtnEl, patBtnEl].forEach((b) => { if (b) b.style.display = isHolding ? '' : 'none'; });
                    const remoteAlpha = 1 - Math.exp(-12 * dt);
                    ctx.mp.remotes.forEach((rec) => {
                        if (rec.targetPos) rec.rig.root.position.lerp(rec.targetPos, remoteAlpha);
                        if (typeof rec.targetYaw === 'number') {
                            let dYaw = rec.targetYaw - rec.rig.root.rotation.y;
                            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
                            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
                            rec.rig.root.rotation.y += dYaw * remoteAlpha;
                        }
                        if (rec.data && rec.data.stroking && !ctx.safeMode) {
                            ctx.poseRightArmToThirdArm(rec.rig, typeof rec.data.strokePos === 'number' ? rec.data.strokePos : 0.5);
                        }
                    });
                    if (!window._snowBullets) window._snowBullets = [];
                    if (!window._spawnSnowBullet) {
                        window._spawnSnowBullet = () => {
                            const dir = new ctx.gfx.Vector3();
                            ctx.camera.getWorldDirection(dir).normalize();
                            const origin = ctx.camera.position.clone().addScaledVector(dir, 0.9);
                            const geo = new ctx.gfx.SphereGeometry(0.16, 10, 8);
                            const mat = new ctx.gfx.MeshBasicMaterial({ color: 0xf8fafc });
                            const mesh = new ctx.gfx.Mesh(geo, mat);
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
                        const snowMat = new ctx.gfx.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 });
                        const snowGeo = new ctx.gfx.BoxGeometry(0.95, 0.08, 0.95);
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
                            const hitGround = (typeof getBlockData === 'function' && getBlockData(gx, gy, gz)) || p.y <= 0.1;
                            if (hitGround || b.life <= 0) {
                                if (hitGround) {
                                    const patch = new ctx.gfx.Mesh(snowGeo, snowMat);
                                    patch.position.set(gx, Math.max(0.05, gy + 1.04), gz);
                                    ctx.scene.add(patch);
                                    if (!window._snowPatches) window._snowPatches = [];
                                    window._snowPatches.push(patch);
                                    if (window._snowPatches.length > 140) {
                                        const old = window._snowPatches.shift();
                                        ctx.scene.remove(old);
                                    }
                                }
                                ctx.scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                            }
                        }
                    }
                    ctx.renderer.render(ctx.scene, ctx.camera);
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
