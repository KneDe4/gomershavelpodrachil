/**
 * =============================================================================
 * СИСТЕМА ВЗАИМОДЕЙСТВИЙ, ПОЗ И МИНИ-ИГРЫ (InteractionSystem)
 * =============================================================================
 * Отвечает за сейф-мод, взятие/тряску/позу овечки, шлепок, гладить, переключение камеры и ритм-мини-игру.
 * =============================================================================
 */

export class InteractionSystem {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.applySafeMode = function applySafeMode() {
                    if (ctx.playerRig && ctx.playerRig.thirdArmPivot) ctx.playerRig.thirdArmPivot.visible = !ctx.safeMode && ctx.thirdArmVisible;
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
                    ctx.mp.remotes.forEach((rec) => {
                        if (rec.rig && rec.rig.thirdArmPivot) rec.rig.thirdArmPivot.visible = !ctx.safeMode;
                    });
                    ctx.entities.forEach((e) => {
                        if (e.kind === 'anime' && e.rig && e.rig.root) e.rig.root.visible = !ctx.safeMode;
                    });
                    if (ctx.btnSafeMode) ctx.btnSafeMode.style.background = ctx.safeMode ? '#059669' : '';
                }
                window.toggleSafeMode = () => {
                    ctx.safeMode = !ctx.safeMode;
                    ctx.applySafeMode();
                    const hudBtn = document.getElementById('btn-safe-mode-hud');
                    if (hudBtn) hudBtn.style.background = ctx.safeMode ? '#059669' : '';
                    ctx.showToast(ctx.safeMode ? '🛡️ Сейф-мод включён' : '🛡️ Сейф-мод выключен');
                };
                if (ctx.btnSafeMode) ctx.btnSafeMode.onclick = window.toggleSafeMode;
                ctx.updateStrokeArmUI = function updateStrokeArmUI() {
                    const btn = document.getElementById('btn-stroke-arm');
                    const lbl = document.getElementById('stroke-arm-label');
                    if (btn) {
                        btn.style.background = ctx.strokeArmMode ? 'linear-gradient(180deg, rgba(236, 72, 153, 0.88) 0%, rgba(190, 24, 93, 0.94) 100%)' : '';
                        btn.style.borderColor = ctx.strokeArmMode ? '#f9a8d4' : '';
                    }
                    if (lbl) lbl.textContent = ctx.strokeArmMode ? 'Глажу' : 'Гладить';
                }
                ctx.toggleStrokeArmMode = function toggleStrokeArmMode(forceState) {
                    if (ctx.safeMode) {
                        ctx.strokeArmMode = false;
                        ctx.updateStrokeArmUI();
                        if (typeof ctx.updateMinigameHUDVisibility === 'function') ctx.updateMinigameHUDVisibility();
                        return;
                    }
                    ctx.strokeArmMode = typeof forceState === 'boolean' ? forceState : !ctx.strokeArmMode;
                    ctx.strokeClimaxTriggered = false;
                    ctx.strokeClimaxTimer = 0;
                    if (ctx.strokeArmMode) {
                        if (ctx.shakeMode === 'none') {
                            ctx.mgBoostMult = 1.0;
                            ctx.mgCombo = 1;
                            ctx.mgActiveBtnIndex = Math.floor(Math.random() * 3);
                        }
                        if (typeof ctx.mgSpeedBadge !== 'undefined' && ctx.mgSpeedBadge) ctx.mgSpeedBadge.textContent = `⚡${ctx.mgBoostMult.toFixed(1)}x`;
                        if (typeof ctx.mgComboBadge !== 'undefined' && ctx.mgComboBadge) ctx.mgComboBadge.textContent = `x${ctx.mgCombo}`;
                        ctx.showToast('🫳 Глажу 3-ю руку! Попадайте в ритм до 3.1x!');
                    } else {
                        if (ctx.shakeMode === 'none') ctx.mgBoostMult = 1.0;
                        ctx.showToast('🫳 Режим гладить выключен');
                    }
                    ctx.updateStrokeArmUI();
                    if (typeof ctx.updateMinigameHUDVisibility === 'function') ctx.updateMinigameHUDVisibility();
                }
                window.toggleStrokeArmMode = ctx.toggleStrokeArmMode;
                ctx.playPatSound = function playPatSound() {
                    try {
                        const ctx = new (window.AudioContext || window.webkitAudioContext)();
                        const osc = ctx.createOscillator();
                        const gain = ctx.createGain();
                        osc.type = 'triangle';
                        osc.frequency.setValueAtTime(160, ctx.currentTime);
                        osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.08);
                        gain.gain.setValueAtTime(0.35, ctx.currentTime);
                        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.09);
                        osc.connect(gain); gain.connect(ctx.destination);
                        osc.start(); osc.stop(ctx.currentTime + 0.09);
                    } catch (e) {}
                    if (typeof ctx.playRandomShakeAudio === 'function') ctx.playRandomShakeAudio();
                }
                ctx.triggerPat = function triggerPat() {
                    if (!ctx.carriedEntity && !ctx.coShakingEntity) return;
                    ctx.patTimer = 0.24;
                    ctx.patHitPlayed = false;
                    ctx.patSide = Math.random() < 0.5 ? 'left' : 'right';
                }
                window.triggerPat = ctx.triggerPat;
                ctx.setEntitySheepPose = function setEntitySheepPose(ent, active) {
                    if (!ent || ent.kind !== 'anime') return;
                    const r = ent.rig;
                    if (active) {
                        r.bodyPivot.position.set(0, 0.58, 0);
                        r.bodyPivot.rotation.set(Math.PI * 0.5, 0, 0);
                        r.headGroup.position.set(0, 0.56, 0.08);
                        r.headGroup.rotation.set(-Math.PI * 0.42, 0, 0);
                        r.leftArmPivot.position.set(0.195, 0.24, 0.04);
                        r.leftArmPivot.rotation.set(-0.15, 0, -0.18);
                        r.rightArmPivot.position.set(-0.195, 0.24, 0.04);
                        r.rightArmPivot.rotation.set(-0.15, 0, 0.18);
                        r.leftLegPivot.position.set(0.075, -0.30, 0.04);
                        r.leftLegPivot.rotation.set(-Math.PI * 0.5, 0, 0);
                        r.rightLegPivot.position.set(-0.075, -0.30, 0.04);
                        r.rightLegPivot.rotation.set(-Math.PI * 0.5, 0, 0);
                    } else {
                        r.bodyPivot.position.set(0, 0.9, 0);
                        r.bodyPivot.rotation.set(0, 0, 0);
                        r.headGroup.position.set(0, 0.58, 0);
                        r.headGroup.rotation.set(0, 0, 0);
                        const armX = r.isFemale ? 0.215 : 0.265;
                        r.leftArmPivot.position.set(armX, r.isFemale ? 0.26 : 0.27, 0);
                        r.leftArmPivot.rotation.set(0, 0, 0);
                        r.rightArmPivot.position.set(-armX, r.isFemale ? 0.26 : 0.27, 0);
                        r.rightArmPivot.rotation.set(0, 0, 0);
                        r.leftLegPivot.position.set(0.098, -0.31, 0);
                        r.leftLegPivot.rotation.set(0, 0, 0);
                        r.rightLegPivot.position.set(-0.098, -0.31, 0);
                        r.rightLegPivot.rotation.set(0, 0, 0);
                    }
                }

                ctx.grabSheepLabel = document.getElementById('grab-sheep-label');
                ctx.grabSheepIcon = document.getElementById('grab-sheep-icon');
                ctx.btnGrabSheep = document.getElementById('btn-grab-sheep');
                ctx.btnShakeFb = document.getElementById('btn-shake-fb');
                ctx.btnShakeUd = document.getElementById('btn-shake-ud');
                ctx.btnShakeUd2 = document.getElementById('btn-shake-ud2');
                if (ctx.btnShakeUd2) ctx.btnShakeUd2.onclick = () => ctx.setShakeMode('ud2');
                ctx.btnShakeRak = document.getElementById('btn-shake-rak');
                ctx.shakeRakLabel = document.getElementById('shake-rak-label');
                if (ctx.btnShakeRak) ctx.btnShakeRak.onclick = (e) => { e.stopPropagation(); ctx.setShakeMode('rak'); };
                ctx.shakeFbLabel = document.getElementById('shake-fb-label');
                ctx.shakeUdLabel = document.getElementById('shake-ud-label');
                ctx.shakeProgressWrap = document.getElementById('shake-progress-wrap');
                ctx.shakeProgressBar = document.getElementById('shake-progress-bar');
                ctx.shakeProgressPct = document.getElementById('shake-progress-pct');

                ctx.minigameHud = document.getElementById('shake-minigame-hud');
                ctx.mgCursorEl = document.getElementById('mg-cursor');
                ctx.mgSpeedBadge = document.getElementById('mg-speed-badge');
                ctx.mgComboBadge = document.getElementById('mg-combo-badge');
                ctx.mgScoreBadge = document.getElementById('mg-score-badge');
                ctx.mgButtons = [
                    document.getElementById('btn-mg-1'),
                    document.getElementById('btn-mg-2'),
                    document.getElementById('btn-mg-3')
                ];

                ctx.highlightActiveMinigameButton = function highlightActiveMinigameButton() {
                    ctx.mgButtons.forEach((btn, i) => {
                        if (!btn) return;
                        if (i === ctx.mgActiveBtnIndex) {
                            btn.classList.add('border-lime-300', 'bg-emerald-700/90', 'shadow-[0_0_12px_rgba(74,222,128,0.75)]');
                        } else {
                            btn.classList.remove('border-lime-300', 'bg-emerald-700/90', 'shadow-[0_0_12px_rgba(74,222,128,0.75)]');
                        }
                    });
                }

                ctx.updateMinigameHUDVisibility = function updateMinigameHUDVisibility() {
                    if (((ctx.carriedEntity && ctx.shakeMode !== 'none') || (ctx.strokeArmMode && !ctx.safeMode)) && !ctx.isEditorOpen) {
                        ctx.minigameHud.classList.remove('hidden');
                        ctx.shakeProgressWrap.classList.remove('hidden');
                        ctx.highlightActiveMinigameButton();
                    } else {
                        ctx.minigameHud.classList.add('hidden');
                        ctx.shakeProgressWrap.classList.add('hidden');
                    }
                }

                ctx.triggerMinigameHit = function triggerMinigameHit(btnIdx) {
                    if ((!ctx.carriedEntity || ctx.shakeMode === 'none') && (!ctx.strokeArmMode || ctx.safeMode)) return;
                    const inGreenZone = ctx.mgCursorPos >= 34 && ctx.mgCursorPos <= 66;
                    const rightButton = btnIdx === ctx.mgActiveBtnIndex;

                    if (inGreenZone && rightButton) {
                        ctx.mgCombo = Math.min(12, ctx.mgCombo + 1);
                        ctx.mgScore += 10 * ctx.mgCombo;
                        ctx.mgBoostMult = Math.min(3.5, ctx.mgBoostMult + 0.35);
                        ctx.shakeDuration += 0.95;
                        ctx.showToast(`🔥 СУПЕР-РИТМ! Ускорение ${ctx.mgBoostMult.toFixed(1)}x`);
                    } else if (inGreenZone || rightButton) {
                        ctx.mgScore += 5;
                        ctx.mgBoostMult = Math.min(3.5, ctx.mgBoostMult + 0.15);
                        ctx.shakeDuration += 0.45;
                    } else {
                        ctx.mgCombo = 1;
                        ctx.mgBoostMult = Math.max(1.0, ctx.mgBoostMult - 0.25);
                    }

                    if (ctx.strokeArmMode && ctx.mgBoostMult >= 3.1) {
                        if (!ctx.strokeClimaxTriggered) {
                            ctx.strokeClimaxTriggered = true;
                            ctx.strokeClimaxTimer = 2.6;
                            ctx.spawnConfettiBurst(65);
                            ctx.spawnHeavySnowInFront(10, 5);
                            if (typeof window.playClimaxFinishSound === 'function') window.playClimaxFinishSound();
                            else if (typeof ctx.playRandomShakeAudio === 'function') ctx.playRandomShakeAudio();
                            ctx.showToast('❄️🎉 3.1x! Конфетти и море снега!');
                        } else if (inGreenZone && rightButton) {
                            ctx.spawnConfettiBurst(35);
                            ctx.spawnHeavySnowInFront(8, 4);
                        }
                    }

                    ctx.mgActiveBtnIndex = (ctx.mgActiveBtnIndex + 1 + Math.floor(Math.random() * 2)) % 3;
                    ctx.highlightActiveMinigameButton();
                    ctx.mgSpeedBadge.textContent = `⚡${ctx.mgBoostMult.toFixed(1)}x`;
                    ctx.mgComboBadge.textContent = `x${ctx.mgCombo}`;
                    ctx.mgScoreBadge.textContent = `${ctx.mgScore}`;
                }

                ctx.mgButtons.forEach((btn, i) => {
                    if (!btn) return;
                    btn.onclick = (e) => {
                        e.stopPropagation();
                        ctx.triggerMinigameHit(i);
                    };
                });

                ctx.updateShakeButtonsUI = function updateShakeButtonsUI() {
                    if (ctx.shakeMode === 'fb') {
                        ctx.shakeFbLabel.textContent = 'Вперёд: ВКЛ';
                        ctx.btnShakeFb.classList.add('border-fuchsia-300', 'bg-fuchsia-700/90', 'shadow-[0_0_12px_rgba(232,121,249,0.65)]');
                    } else {
                        ctx.shakeFbLabel.textContent = 'Вперёд';
                        ctx.btnShakeFb.classList.remove('border-fuchsia-300', 'bg-fuchsia-700/90', 'shadow-[0_0_12px_rgba(232,121,249,0.65)]');
                    }

                    if (ctx.shakeMode !== 'ud' && ctx.shakeMode !== 'ud2' && window._udTriggerMesh) {
                        window._udTriggerMesh.visible = false;
                    }
                    if (ctx.shakeMode !== 'ud2' && ctx.shakeMode !== 'rak' && typeof ctx.applyThirdArmSettings === 'function') {
                        ctx.applyThirdArmSettings();
                    }
                    if (ctx.shakeMode === 'ud') {
                        ctx.shakeUdLabel.textContent = 'Вверх: ВКЛ';
                        ctx.btnShakeUd.classList.add('border-violet-300', 'bg-violet-700/90', 'shadow-[0_0_12px_rgba(167,139,250,0.65)]');
                    } else {
                        ctx.shakeUdLabel.textContent = 'Вверх';
                        ctx.btnShakeUd.classList.remove('border-violet-300', 'bg-violet-700/90', 'shadow-[0_0_12px_rgba(167,139,250,0.65)]');
                    }
                    if (ctx.btnShakeRak) {
                        if (ctx.shakeMode === 'rak') {
                            if (ctx.shakeRakLabel) ctx.shakeRakLabel.textContent = 'рАК: ВКЛ';
                            ctx.btnShakeRak.classList.add('border-fuchsia-300', 'bg-fuchsia-700/90', 'shadow-[0_0_12px_rgba(232,121,249,0.65)]');
                        } else {
                            if (ctx.shakeRakLabel) ctx.shakeRakLabel.textContent = 'рАК';
                            ctx.btnShakeRak.classList.remove('border-fuchsia-300', 'bg-fuchsia-700/90', 'shadow-[0_0_12px_rgba(232,121,249,0.65)]');
                        }
                    }
                    ctx.updateMinigameHUDVisibility();
                }

                ctx.toggleCarryEntity = function toggleCarryEntity() {
                    if (ctx.carriedEntity) {
                        ctx.hideShoutBubble();
                        ctx.setEntitySheepPose(ctx.carriedEntity, false);
                        if (ctx.carriedEntity.rig) {
                            ['leftBreast', 'rightBreast', 'leftButt', 'rightButt'].forEach((k) => {
                                const obj = ctx.carriedEntity.rig[k];
                                if (obj && obj.userData._basePos) obj.position.copy(obj.userData._basePos);
                                if (obj && obj.userData._baseScale) obj.scale.copy(obj.userData._baseScale);
                            });
                        }
                        if (ctx.carriedEntity.rig && typeof ctx.carriedEntity.rig.updateProportions === 'function') {
                            ctx.carriedEntity.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, typeof ctx.animeButtScale !== 'undefined' ? ctx.animeButtScale : 1);
                        }
                        ctx.carriedEntity.rig.root.rotation.set(0, ctx.carriedEntity.yaw, 0);
                        if (ctx.carriedEntity.kind === 'anime' && ctx.carriedEntity.rig && ctx.carriedEntity.rig.root) ctx.carriedEntity.rig.root.scale.setScalar(1.0);
                        if (ctx.carriedEntity.rig && typeof window._deformButtForRig === 'function') window._deformButtForRig(ctx.carriedEntity.rig, null);
                        ctx.carriedEntity.pos.y = 3.5;
                        ctx.showToast(`🤲 Отпущен(а): ${ctx.carriedEntity.name}`);
                        ctx.carriedEntity = null;
                        ctx.shakeMode = 'none';
                        ctx.shakeDuration = 0;
                        ctx.mgBoostMult = 1.0;
                        ctx.grabSheepLabel.textContent = 'Взять';
                        ctx.grabSheepIcon.textContent = '🤲';
                        ctx.btnGrabSheep.classList.remove('border-amber-400', 'bg-amber-900/80');
                        ctx.updateShakeButtonsUI();
                        return;
                    }

                    if (ctx.boss && ctx.boss.pos) {
                        const bDist = Math.hypot(ctx.boss.pos.x - ctx.player.pos.x, ctx.boss.pos.z - ctx.player.pos.z);
                        if (ctx.boss.state === 'roam' && bDist < 7.0) {
                            if (typeof ctx.startBossCutscene === 'function') ctx.startBossCutscene(false);
                            return;
                        }
                        if (ctx.boss.state === 'fight' && typeof ctx.bossPlayerMelee === 'function') {
                            ctx.bossPlayerMelee(10, false);
                            return;
                        }
                    }

                    let best = null;
                    let bestDist = 4.4;
                    ctx.entities.forEach((ent) => {
                        const d = ent.pos.distanceTo(ctx.player.pos);
                        if (d < bestDist) {
                            bestDist = d;
                            best = ent;
                        }
                    });

                    if (!best) {
                        ctx.showToast('Подойдите ближе к овечке или аниме-персонажу!');
                        return;
                    }

                    ctx.carriedEntity = best;
                    ctx.setEntitySheepPose(ctx.carriedEntity, true);
                    ctx.grabSheepLabel.textContent = 'Отпустить';
                    ctx.grabSheepIcon.textContent = '⬇️';
                    ctx.btnGrabSheep.classList.add('border-amber-400', 'bg-amber-900/80');
                    ctx.showToast(`🤲 Взяли: ${ctx.carriedEntity.name}! Нажмите «Вперёд» или «Вверх»`);
                    ctx.updateMinigameHUDVisibility();
                }

                ctx.savedPreUdState = null;
                ctx.setShakeMode = function setShakeMode(mode) {
                    if (!ctx.carriedEntity && !ctx.coShakingEntity) {
                        ctx.showToast('Сначала возьмите персонажа или овечку кнопкой «🤲 Взять» (F)!');
                        return;
                    }
                    const prevMode = ctx.shakeMode;
                    if (ctx.shakeMode === mode) {
                        ctx.shakeMode = 'none';
                        ctx.shakeDuration = 0;
                        ctx.mgBoostMult = 1.0;
                        const entToReset = ctx.carriedEntity || ctx.coShakingEntity;
                        if (entToReset && entToReset.rig && typeof entToReset.rig.updateProportions === 'function') {
                            entToReset.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, typeof ctx.animeButtScale !== 'undefined' ? ctx.animeButtScale : 1);
                        }
                        if (entToReset && entToReset.rig) {
                            ['leftBreast', 'rightBreast', 'leftButt', 'rightButt'].forEach((k) => {
                                const obj = entToReset.rig[k];
                                if (obj && obj.userData._basePos) obj.position.copy(obj.userData._basePos);
                                if (obj && obj.userData._baseScale) obj.scale.copy(obj.userData._baseScale);
                            });
                            if (entToReset.rig.headGroup) entToReset.rig.headGroup.rotation.set(0, 0, 0);
                            if (entToReset.rig.torsoGroup) entToReset.rig.torsoGroup.rotation.set(0, 0, 0);
                            if (entToReset.rig.leftArmPivot) entToReset.rig.leftArmPivot.rotation.set(0, 0, 0);
                            if (entToReset.rig.rightArmPivot) entToReset.rig.rightArmPivot.rotation.set(0, 0, 0);
                            if (entToReset.rig.leftLegPivot) entToReset.rig.leftLegPivot.rotation.set(0, 0, 0);
                            if (entToReset.rig.rightLegPivot) entToReset.rig.rightLegPivot.rotation.set(0, 0, 0);
                            entToReset.rig._rakDz = 0;
                            entToReset.rig._rakBoobX = 0;
                            entToReset.rig._rakButtX = 0;
                            entToReset.rig._rakHairX = 0;
                        }
                    } else {
                        ctx.shakeMode = mode;
                        ctx.shakeDuration = 0;
                        ctx.mgBoostMult = 1.0;
                    }
                    if ((ctx.shakeMode === 'ud' || ctx.shakeMode === 'ud2') && prevMode !== 'ud' && prevMode !== 'ud2') {
                        ctx.savedPreUdState = { heldOffsetY: ctx.heldOffsetY, heldOffsetZ: ctx.heldOffsetZ, heldRotDegX: ctx.heldRotDegX, heldRotDegY: ctx.heldRotDegY, heldRotDegZ: ctx.heldRotDegZ, thirdArmOffsetY: ctx.thirdArmOffsetY, thirdArmUdAngleDeg: ctx.thirdArmUdAngleDeg, shakeSpeedMult: ctx.shakeSpeedMult };
                    }
                    if (ctx.shakeMode !== 'ud' && ctx.shakeMode !== 'ud2' && window._udTriggerMesh) {
                        window._udTriggerMesh.visible = false;
                    }
                    if (ctx.shakeMode !== 'ud2' && ctx.shakeMode !== 'rak' && typeof ctx.applyThirdArmSettings === 'function') {
                        ctx.applyThirdArmSettings();
                    }
                    if (ctx.shakeMode === 'ud') {
                        ctx.heldOffsetY = -0.80;
                        ctx.heldOffsetZ = 0.60;
                        ctx.heldRotDegZ = 0;
                        ctx.heldRotDegX = -110;
                        ctx.heldRotDegY = -180;
                        ctx.thirdArmOffsetY = -0.40;
                        ctx.thirdArmUdAngleDeg = -70;
                        window._udSlideAngleDeg = -70;
                        if (ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.headGroup) {
                            ctx.carriedEntity.rig.headGroup.rotation.set(-0.25, 0, 0);
                            ctx.carriedEntity.rig.headGroup.position.z = -0.05;
                        }
                        if (ctx.playerRig && ctx.playerRig.thirdArmPivot) {
                            ctx.playerRig.thirdArmPivot.position.y = 0.08 + ctx.thirdArmOffsetY;
                            ctx.playerRig.thirdArmPivot.rotation.x = (ctx.thirdArmUdAngleDeg * Math.PI) / 180;
                        }
                    } else if (ctx.shakeMode === 'ud2') {
                        ctx.heldOffsetY = -0.50;
                        ctx.heldOffsetZ = 0.45;
                        ctx.heldRotDegZ = 180;
                        ctx.heldRotDegX = -70;
                        ctx.heldRotDegY = 0;
                        ctx.thirdArmOffsetY = -0.40;
                        ctx.thirdArmLength = 1.00;
                        ctx.thirdArmUdAngleDeg = -60;
                        if (ctx.playerRig && ctx.playerRig.thirdArmPivot) {
                            ctx.playerRig.thirdArmPivot.position.y = 0.08 + ctx.thirdArmOffsetY;
                            ctx.playerRig.thirdArmPivot.rotation.x = (ctx.thirdArmUdAngleDeg * Math.PI) / 180;
                        }
                        if (ctx.carriedEntity && ctx.carriedEntity.rig) {
                            const r = ctx.carriedEntity.rig;
                            if (r.skirtGroup) r.skirtGroup.visible = false;
                            if (r.hipsMesh) r.hipsMesh.visible = false;
                            if (r.headGroup) r.headGroup.rotation.set(0, 0, 0);
                            if (r.leftArmPivot) r.leftArmPivot.rotation.set(0.35, 0, 0);
                            if (r.rightArmPivot) r.rightArmPivot.rotation.set(0.35, 0, 0);
                            if (r.leftLegPivot) {
                                r.leftLegPivot.position.set(0.105, -0.30, 0.04);
                                r.leftLegPivot.rotation.set(-Math.PI * 0.5, 0, 0);
                            }
                            if (r.rightLegPivot) {
                                r.rightLegPivot.position.set(-0.105, -0.30, 0.04);
                                r.rightLegPivot.rotation.set(-Math.PI * 0.5, 0, 0);
                            }
                        }
                    } else if (ctx.savedPreUdState) {
                        ctx.heldOffsetY = ctx.savedPreUdState.heldOffsetY;
                        ctx.heldOffsetZ = ctx.savedPreUdState.heldOffsetZ;
                        ctx.heldRotDegX = ctx.savedPreUdState.heldRotDegX;
                        ctx.heldRotDegY = ctx.savedPreUdState.heldRotDegY;
                        ctx.heldRotDegZ = ctx.savedPreUdState.heldRotDegZ;
                        ctx.thirdArmOffsetY = ctx.savedPreUdState.thirdArmOffsetY;
                        ctx.thirdArmUdAngleDeg = ctx.savedPreUdState.thirdArmUdAngleDeg;
                        ctx.shakeSpeedMult = ctx.savedPreUdState.shakeSpeedMult;
                        ctx.savedPreUdState = null;
                        if (ctx.playerRig && ctx.playerRig.thirdArmPivot) {
                            ctx.playerRig.thirdArmPivot.position.y = 0.08 + ctx.thirdArmOffsetY;
                            ctx.playerRig.thirdArmPivot.rotation.x = 0;
                        }
                        if (ctx.carriedEntity && ctx.carriedEntity.rig) {
                            if (ctx.carriedEntity.rig.hipsMesh) ctx.carriedEntity.rig.hipsMesh.visible = true;
                            ctx.setEntitySheepPose(ctx.carriedEntity, true);
                        }
                    }
                    ctx.mgCombo = 1;
                    ctx.mgActiveBtnIndex = Math.floor(Math.random() * 3);
                    ctx.updateShakeButtonsUI();
                }

                ctx.toggleHeldFlip180 = function toggleHeldFlip180() {
                    ctx.heldRotDegY = ctx.heldRotDegY >= 90 || ctx.heldRotDegY <= -90 ? 0 : 180;
                    const slY = document.getElementById('slider-held-rot-y');
                    const valY = document.getElementById('val-held-rot-y');
                    if (slY) slY.value = String(ctx.heldRotDegY);
                    if (valY) valY.textContent = `${ctx.heldRotDegY}°`;
                    ctx.showToast(`🔄 Разворот персонажа в руках: ${ctx.heldRotDegY}°`);
                }

                ctx.btnGrabSheep.onclick = (e) => { e.stopPropagation(); ctx.toggleCarryEntity(); };
                ctx.btnShakeFb.onclick = (e) => { e.stopPropagation(); ctx.setShakeMode('fb'); };
                ctx.btnShakeUd.onclick = (e) => { e.stopPropagation(); ctx.setShakeMode('ud'); };
                document.getElementById('btn-rotate-held').onclick = (e) => { e.stopPropagation(); ctx.toggleHeldFlip180(); };
                ctx.btnStrokeArm = document.getElementById('btn-stroke-arm');
                if (ctx.btnStrokeArm) ctx.btnStrokeArm.onclick = (e) => { e.stopPropagation(); ctx.toggleStrokeArmMode(); };

                // Переключение режимов камеры (1-е / 3-е / 2-е лицо)
                ctx.CAMERA_LABELS = ['1-е лицо', '3-е лицо', '2-е лицо'];
                ctx.cameraModeLabel = document.getElementById('camera-mode-label');

                ctx.cycleCameraMode = function cycleCameraMode() {
                    ctx.cameraMode = (ctx.cameraMode + 1) % 3;
                    if (ctx.cameraModeLabel) ctx.cameraModeLabel.textContent = ctx.CAMERA_LABELS[ctx.cameraMode];
                    ctx.updateCameraVisibility();
                    ctx.showToast(`🎥 Камера: ${ctx.CAMERA_LABELS[ctx.cameraMode]}`);
                }

                document.getElementById('btn-camera-mode').onclick = (e) => {
                    e.stopPropagation();
                    ctx.cycleCameraMode();
                };
                ctx.poseRightArmToThirdArm = function poseRightArmToThirdArm(rig, pos01) {
                    if (!rig || !rig.root || !rig.rightArmPivot || !rig.thirdArmPivot || !rig.thirdArmTip) return;
                    rig.thirdArmPivot.visible = true;
                    rig.root.updateMatrixWorld(true);
                    const baseWorld = new ctx.THREE.Vector3();
                    const tipWorld = new ctx.THREE.Vector3();
                    rig.thirdArmPivot.getWorldPosition(baseWorld);
                    rig.thirdArmTip.getWorldPosition(tipWorld);
                    const t = 0.14 + Math.max(0, Math.min(1, pos01)) * 0.80;
                    const targetWorld = new ctx.THREE.Vector3().lerpVectors(baseWorld, tipWorld, t);
                    const rs = new ctx.THREE.Vector3();
                    rig.rightArmPivot.getWorldPosition(rs);
                    rig.rightArmPivot.lookAt(targetWorld);
                    rig.rightArmPivot.rotateX(-Math.PI * 0.5);
                    rig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(targetWorld) / 0.50));
                }

                window._deformButtForRig = function (rig, pRig) {
                    if (!rig || !rig.leftButt || !rig.rightButt) return;
                    const has3rd = !!(pRig && pRig.thirdArmPivot && pRig.thirdArmTip && pRig.thirdArmPivot.visible);
                    const bMode = (typeof ctx.animeButtDeformMode !== 'undefined' ? ctx.animeButtDeformMode : 'dent');
                    let segA = null, segB = null;
                    if (has3rd) {
                        segA = new ctx.THREE.Vector3(); pRig.thirdArmPivot.getWorldPosition(segA);
                        segB = new ctx.THREE.Vector3(); pRig.thirdArmTip.getWorldPosition(segB);
                    }
                    // Compute closest distance from the 3rd arm segment to a cheek sphere center (local space)
                    const getContactFactor = (mesh) => {
                        if (!has3rd || !mesh || !mesh.isMesh) return 0;
                        const a = mesh.worldToLocal(segA.clone());
                        const b = mesh.worldToLocal(segB.clone());
                        const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
                        const abLenSq = abx * abx + aby * aby + abz * abz || 1;
                        let t = (-a.x * abx - a.y * aby - a.z * abz) / abLenSq;
                        if (t < 0) t = 0; else if (t > 1) t = 1;
                        const cx = a.x + abx * t, cy = a.y + aby * t, cz = a.z + abz * t;
                        const dist = Math.hypot(cx, cy, cz);
                        // Live trigger distance from settings
                        const contactR = (typeof ctx.buttDeformTrigger !== 'undefined' ? ctx.buttDeformTrigger : 0.18);
                        if (dist >= contactR) return 0;
                        return Math.min(1, (contactR - dist) / Math.max(0.03, contactR * 0.42));
                    };
                    const contactL = getContactFactor(rig.leftButt);
                    const contactR = getContactFactor(rig.rightButt);
                    const contactAmt = Math.max(contactL, contactR);
                    const rTime = performance.now() * 0.014;
                    const targetSpread = (bMode === 'spread' && contactAmt > 0)
                        ? contactAmt * (0.085 + 0.012 * Math.sin(rTime * 0.7))
                        : 0;
                    const prevSpread = window._buttSpread || 0;
                    window._buttSpread = prevSpread + (targetSpread - prevSpread) * 0.32;
                    if (Math.abs(window._buttSpread - prevSpread) > 0.0005 && typeof rig.updateProportions === 'function') {
                        rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                    }
                    const deformMesh = (mesh, innerSign, cAmt) => {
                        if (!mesh || !mesh.isMesh) return;
                        const geo = mesh.geometry;
                        const orig = geo && geo.userData && geo.userData._origPos;
                        if (!orig) return;
                        const pos = geo.attributes.position.array;
                        let changed = false;
                        if (cAmt <= 0.001) {
                            for (let i = 0; i < orig.length; i++) {
                                const d = orig[i] - pos[i];
                                if (Math.abs(d) > 0.0004) {
                                    pos[i] += d * 0.35;
                                    changed = true;
                                } else if (d !== 0) {
                                    pos[i] = orig[i];
                                    changed = true;
                                }
                            }
                            if (changed) geo.attributes.position.needsUpdate = true;
                            return;
                        }
                        const a = mesh.worldToLocal(segA.clone());
                        const b = mesh.worldToLocal(segB.clone());
                        const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
                        const abLenSq = abx * abx + aby * aby + abz * abz || 1;
                        const dStr = (typeof ctx.buttDeformStrength !== 'undefined' ? ctx.buttDeformStrength : 1.0);
                        const dRad = (typeof ctx.buttDeformRadius !== 'undefined' ? ctx.buttDeformRadius : 0.16);
                        const dWrap = (typeof ctx.buttDeformWrap !== 'undefined' ? ctx.buttDeformWrap : 1.0);
                        const influenceR = dRad * (bMode === 'deep' ? 1.10 : (bMode === 'spread' ? 1.18 : 1.0));
                        const maxDent = (bMode === 'deep' ? 0.095 : (bMode === 'spread' ? 0.09 : (bMode === 'bulge' ? 0.078 : (bMode === 'ripple' ? 0.078 : 0.068)))) * cAmt * dStr;
                        for (let i = 0; i < orig.length; i += 3) {
                            const ox = orig[i], oy = orig[i + 1], oz = orig[i + 2];
                            let t = ((ox - a.x) * abx + (oy - a.y) * aby + (oz - a.z) * abz) / abLenSq;
                            if (t < 0) t = 0; else if (t > 1) t = 1;
                            const cx = a.x + abx * t, cy = a.y + aby * t, cz = a.z + abz * t;
                            const dx = ox - cx, dy = oy - cy, dz = oz - cz;
                            const d = Math.hypot(dx, dy, dz);
                            let tx = ox, ty = oy, tz = oz;
                            // innerSign = -1 for left cheek (inner face at x < 0), +1 for right cheek (inner face at x > 0)
                            if (d < influenceR) {
                                const w = 1 - d / influenceR;
                                const push = w * w * maxDent;
                                const invD = d > 0.0001 ? 1 / d : 0;
                                // Shared jelly-wrap factor from above/below the 3rd arm
                                const absDy = Math.abs(dy);
                                const band = Math.max(0, Math.min(1, absDy / 0.055));
                                const wrapIn = Math.sin(band * Math.PI) * w * 0.042 * cAmt * dWrap;
                                const wrapY = (dy > 0 ? -1 : 1) * Math.sin(band * Math.PI) * w * 0.026 * cAmt * dWrap;
                                if (bMode === 'spread') {
                                    const midSpread = (1 - band * 0.85) * push * 1.15;
                                    const wobble = Math.sin(rTime * 1.15 - d * 28.0) * 0.006 * w * cAmt * dStr;
                                    tx = ox - innerSign * (midSpread - wrapIn) + wobble;
                                    ty = oy + wrapY;
                                    tz = oz + (oz < 0 ? -0.022 : 0.016) * w * cAmt * dStr;
                                } else if (bMode === 'bulge') {
                                    tx = ox + (dx * invD * 0.65 - innerSign * 0.90) * push + innerSign * wrapIn * 0.45;
                                    ty = oy + dy * invD * 0.35 * push + wrapY * 0.45;
                                    tz = oz - Math.abs(oz) * 0.45 * w * maxDent;
                                } else if (bMode === 'deep') {
                                    tx = ox + (dx * invD * 0.45 - innerSign * 0.95) * push + innerSign * wrapIn * 0.55;
                                    ty = oy + dy * invD * 0.30 * push + wrapY * 0.55;
                                    tz = oz + dz * invD * 0.50 * push;
                                } else if (bMode === 'ripple') {
                                    const rip = 0.50 + 0.50 * Math.sin(rTime * 1.4 - d * 42.0);
                                    tx = ox + (dx * invD * 0.55 - innerSign * 0.85) * push * rip + innerSign * wrapIn * 0.35;
                                    ty = oy + dy * invD * 0.35 * push * rip + wrapY * 0.35;
                                    tz = oz + dz * invD * 0.65 * push * rip;
                                } else {
                                    // dent (default)
                                    tx = ox + (dx * invD * 0.55 - innerSign * 0.85) * push + innerSign * wrapIn * 0.40;
                                    ty = oy + dy * invD * 0.25 * push + wrapY * 0.40;
                                    tz = oz + dz * invD * 0.42 * push;
                                }
                            }
                            if (Math.abs(tx - pos[i]) > 0.0003 || Math.abs(ty - pos[i + 1]) > 0.0003 || Math.abs(tz - pos[i + 2]) > 0.0003) {
                                pos[i] += (tx - pos[i]) * 0.52;
                                pos[i + 1] += (ty - pos[i + 1]) * 0.52;
                                pos[i + 2] += (tz - pos[i + 2]) * 0.52;
                                changed = true;
                            }
                        }
                        if (changed) geo.attributes.position.needsUpdate = true;
                    };
                    deformMesh(rig.leftButt, -1, contactL);
                    deformMesh(rig.rightButt, 1, contactR);
                };

                window._activeShakeModeRef = () => (typeof ctx.shakeMode !== 'undefined' ? ctx.shakeMode : 'none');
                window._heldRigRef = () => (typeof ctx.carriedEntity !== 'undefined' && ctx.carriedEntity ? ctx.carriedEntity.rig : null);
                window._applyGlbFilterToAll = () => {
                    if (typeof ctx.entities === 'undefined' || !Array.isArray(ctx.entities)) return;
                    ctx.entities.forEach((ent) => {
                        if (ent && ent.rig && ent.rig.isGlb && ent.rig.bodyPivot && typeof window._applyGlbMeshFilter === 'function') {
                            window._applyGlbMeshFilter(ent.rig.bodyPivot);
                        }
                    });
                };
                window._applyGlbSkinColorToAll = (hex) => {
                    if (typeof ctx.entities === 'undefined' || !Array.isArray(ctx.entities)) return;
                    ctx.entities.forEach((ent) => {
                        const r = ent && ent.rig;
                        if (!r || !r.isGlb) return;
                        ['leftBreast', 'rightBreast', 'leftButt', 'rightButt'].forEach((k) => {
                            if (r[k] && r[k].material && r[k].material.color) {
                                r[k].material.color.set(hex);
                                r[k].material.needsUpdate = true;
                            }
                        });
                    });
                };
                window._triggerShakeModeByStudio = (m) => { if (typeof ctx.setShakeMode === 'function') ctx.setShakeMode(m); };

    }
}
