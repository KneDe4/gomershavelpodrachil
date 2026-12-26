/**
 * =============================================================================
 * СИНХРОНИЗАЦИЯ НАСТРОЕК ТЕЛА И ТРЯСКИ (SettingsSync)
 * =============================================================================
 * Отвечает за синхронизацию всех ползунков в настройках, редакторе и окне девочек, а также рассылку настроек по сети.
 * =============================================================================
 */

export class SettingsSync {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.syncBustAndWaistUI = function syncBustAndWaistUI() {
                    const bStr = `${ctx.animeBustScale.toFixed(2)}x`;
                    const wStr = `${ctx.animeWaistScale.toFixed(2)}x`;
                    document.getElementById('val-anime-bust').textContent = bStr;
                    document.getElementById('val-editor-bust').textContent = bStr;
                    document.getElementById('val-girls-bust').textContent = bStr;
                    document.getElementById('slider-anime-bust').value = String(ctx.animeBustScale);
                    document.getElementById('slider-editor-bust').value = String(ctx.animeBustScale);
                    document.getElementById('slider-girls-bust').value = String(ctx.animeBustScale);

                    document.getElementById('val-anime-waist').textContent = wStr;
                    document.getElementById('val-editor-waist').textContent = wStr;
                    document.getElementById('val-girls-waist').textContent = wStr;
                    document.getElementById('slider-anime-waist').value = String(ctx.animeWaistScale);
                    document.getElementById('slider-editor-waist').value = String(ctx.animeWaistScale);
                    document.getElementById('slider-girls-waist').value = String(ctx.animeWaistScale);

                    ctx.registeredFemaleMeshes.forEach((r) => r.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale));
                    if (ctx.playerRig && ctx.playerRig.isFemale) {
                        ctx.playerRig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                    }
                    if (typeof ctx.mp !== 'undefined' && ctx.mp.remotes) {
                        ctx.mp.remotes.forEach((rec) => {
                            if (rec.rig && rec.rig.isFemale && rec.rig.updateProportions) {
                                rec.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                            }
                        });
                    }
                    if (typeof ctx.carriedEntity !== 'undefined' && ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.updateProportions) {
                        ctx.carriedEntity.rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                    }
                }

                ctx._lastSharedSend = 0;
                ctx.getSharedBodyAndShakeSettings = function getSharedBodyAndShakeSettings() {
                    return {
                        bust: ctx.animeBustScale,
                        waist: ctx.animeWaistScale,
                        butt: ctx.animeButtScale,
                        buttX: ctx.animeButtX,
                        buttY: ctx.animeButtY,
                        buttZ: ctx.animeButtZ,
                        bustJiggle: ctx.animeBustJiggleMult,
                        buttJiggle: ctx.animeButtJiggleMult,
                        shakeSpeed: ctx.shakeSpeedMult
                    };
                }
                ctx.broadcastSharedSettings = function broadcastSharedSettings(force = false) {
                    if (typeof ctx.mp === 'undefined' || !ctx.mp || !ctx.mp.connected || typeof ctx.mpBroadcast !== 'function') return;
                    const nowMs = performance.now();
                    if (!force && nowMs - ctx._lastSharedSend < 45) return;
                    ctx._lastSharedSend = nowMs;
                    ctx.mpBroadcast({ type: 'sharedSettings', settings: ctx.getSharedBodyAndShakeSettings() });
                }
                ctx.applySharedBodyAndShakeSettings = function applySharedBodyAndShakeSettings(s, broadcast = false) {
                    if (!s || typeof s !== 'object') return;
                    if (typeof s.bust === 'number') ctx.animeBustScale = s.bust;
                    if (typeof s.waist === 'number') ctx.animeWaistScale = s.waist;
                    if (typeof s.butt === 'number') ctx.animeButtScale = s.butt;
                    if (typeof s.buttX === 'number') ctx.animeButtX = s.buttX;
                    if (typeof s.buttY === 'number') ctx.animeButtY = s.buttY;
                    if (typeof s.buttZ === 'number') ctx.animeButtZ = s.buttZ;
                    if (typeof s.bustJiggle === 'number') ctx.animeBustJiggleMult = s.bustJiggle;
                    if (typeof s.buttJiggle === 'number') ctx.animeButtJiggleMult = s.buttJiggle;
                    if (typeof s.shakeSpeed === 'number') ctx.shakeSpeedMult = s.shakeSpeed;

                    const setSliderVal = (id, valId, val, fmt) => {
                        const sl = document.getElementById(id);
                        const lbl = document.getElementById(valId);
                        if (sl) sl.value = String(val);
                        if (lbl) lbl.textContent = fmt(val);
                    };
                    setSliderVal('slider-anime-butt', 'val-anime-butt', ctx.animeButtScale, (v) => v.toFixed(2));
                    setSliderVal('slider-anime-butt-x', 'val-anime-butt-x', ctx.animeButtX, (v) => v.toFixed(2));
                    setSliderVal('slider-anime-butt-y', 'val-anime-butt-y', ctx.animeButtY, (v) => v.toFixed(2));
                    setSliderVal('slider-anime-butt-z', 'val-anime-butt-z', ctx.animeButtZ, (v) => v.toFixed(2));
                    setSliderVal('slider-bust-jiggle', 'val-bust-jiggle', ctx.animeBustJiggleMult, (v) => v.toFixed(2));
                    setSliderVal('slider-butt-jiggle', 'val-butt-jiggle', ctx.animeButtJiggleMult, (v) => v.toFixed(2));
                    setSliderVal('slider-shake-speed', 'val-shake-speed', ctx.shakeSpeedMult, (v) => `${v.toFixed(1)}x`);
                    ctx.syncBustAndWaistUI();
                    if (broadcast) ctx.broadcastSharedSettings(true);
                }

                document.getElementById('slider-anime-bust').oninput = (e) => { ctx.animeBustScale = parseFloat(e.target.value); ctx.syncBustAndWaistUI(); ctx.broadcastSharedSettings(); };
                document.getElementById('slider-editor-bust').oninput = (e) => { ctx.animeBustScale = parseFloat(e.target.value); ctx.syncBustAndWaistUI(); ctx.broadcastSharedSettings(); };
                document.getElementById('slider-girls-bust').oninput = (e) => { ctx.animeBustScale = parseFloat(e.target.value); ctx.syncBustAndWaistUI(); ctx.broadcastSharedSettings(); };
                document.getElementById('slider-anime-waist').oninput = (e) => { ctx.animeWaistScale = parseFloat(e.target.value); ctx.syncBustAndWaistUI(); ctx.broadcastSharedSettings(); };
                document.getElementById('slider-editor-waist').oninput = (e) => { ctx.animeWaistScale = parseFloat(e.target.value); ctx.syncBustAndWaistUI(); ctx.broadcastSharedSettings(); };
                document.getElementById('slider-girls-waist').oninput = (e) => { ctx.animeWaistScale = parseFloat(e.target.value); ctx.syncBustAndWaistUI(); ctx.broadcastSharedSettings(); };

                // Позиция и поворот персонажа в руках
                document.getElementById('slider-sheep-y').oninput = (e) => {
                    ctx.heldOffsetY = parseFloat(e.target.value);
                    document.getElementById('val-sheep-y').textContent = ctx.heldOffsetY.toFixed(2);
                };
                document.getElementById('slider-sheep-z').oninput = (e) => {
                    ctx.heldOffsetZ = parseFloat(e.target.value);
                    document.getElementById('val-sheep-z').textContent = `${ctx.heldOffsetZ >= 0 ? '+' : ''}${ctx.heldOffsetZ.toFixed(2)}`;
                };
                document.getElementById('slider-held-rot-z').oninput = (e) => {
                    ctx.heldRotDegZ = parseInt(e.target.value, 10);
                    document.getElementById('val-held-rot-z').textContent = `${ctx.heldRotDegZ}°`;
                };
                document.getElementById('slider-held-rot-x').oninput = (e) => {
                    ctx.heldRotDegX = parseInt(e.target.value, 10);
                    document.getElementById('val-held-rot-x').textContent = `${ctx.heldRotDegX}°`;
                };
                document.getElementById('slider-held-rot-y').oninput = (e) => {
                    ctx.heldRotDegY = parseInt(e.target.value, 10);
                    document.getElementById('val-held-rot-y').textContent = `${ctx.heldRotDegY}°`;
                };
                document.getElementById('btn-reset-held-rot').onclick = () => {
                    ctx.heldRotDegX = 0; ctx.heldRotDegY = 0; ctx.heldRotDegZ = 0;
                    document.getElementById('slider-held-rot-x').value = '0';
                    document.getElementById('slider-held-rot-y').value = '0';
                    document.getElementById('slider-held-rot-z').value = '0';
                    document.getElementById('val-held-rot-x').textContent = '0°';
                    document.getElementById('val-held-rot-y').textContent = '0°';
                    document.getElementById('val-held-rot-z').textContent = '0°';
                };

                // Высота, длина и видимость 3-й руки
                document.getElementById('slider-arm-y').oninput = (e) => {
                    ctx.thirdArmOffsetY = parseFloat(e.target.value);
                    document.getElementById('val-arm-y').textContent = ctx.thirdArmOffsetY.toFixed(2);
                    ctx.applyThirdArmSettings();
                };
                document.getElementById('slider-arm-len').oninput = (e) => {
                    ctx.thirdArmLength = parseFloat(e.target.value);
                    document.getElementById('val-arm-len').textContent = `${ctx.thirdArmLength.toFixed(2)}x`;
                    ctx.applyThirdArmSettings();
                };
                document.getElementById('slider-shake-speed').oninput = (e) => {
                    ctx.shakeSpeedMult = parseFloat(e.target.value);
                    document.getElementById('val-shake-speed').textContent = `${ctx.shakeSpeedMult.toFixed(1)}x`;
                    ctx.broadcastSharedSettings();
                };
                ctx.btnToggleArm = document.getElementById('btn-toggle-arm');
                ctx.btnToggleArm.onclick = () => {
                    ctx.thirdArmVisible = !ctx.thirdArmVisible;
                    ctx.btnToggleArm.textContent = `👁️ 3-я рука: ${ctx.thirdArmVisible ? 'ВКЛ' : 'ВЫКЛ'}`;
                    ctx.applyThirdArmSettings();
                };
    }
}
