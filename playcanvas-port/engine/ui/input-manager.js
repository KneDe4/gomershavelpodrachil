/**
 * =============================================================================
 * МЕНЕДЖЕР ВВОДА (КЛАВИАТУРА, МЫШЬ, ТАЧ-УПРАВЛЕНИЕ) (InputManager)
 * =============================================================================
 * Отвечает за захват мыши (Pointer Lock), мобильный D-pad, автовыбор режима ПК/телефон и единый обработчик горячих клавиш.
 * =============================================================================
 */

export class InputManager {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.pointerLockStatusEl = document.getElementById('pointer-lock-status');

                ctx.isPointerLocked = function isPointerLocked() {
                    return document.pointerLockElement === ctx.canvas;
                }

                ctx.updatePointerLockStatusUI = function updatePointerLockStatusUI() {
                    if (!ctx.pointerLockStatusEl) return;
                    if (ctx.isPointerLocked()) {
                        ctx.pointerLockStatusEl.textContent = '🔒 Мышь захвачена (Esc / L)';
                        ctx.pointerLockStatusEl.classList.remove('text-sky-300');
                        ctx.pointerLockStatusEl.classList.add('text-emerald-300', 'border-emerald-400/50');
                    } else {
                        ctx.pointerLockStatusEl.textContent = '🔓 Мышь свободна (клик / L)';
                        ctx.pointerLockStatusEl.classList.remove('text-emerald-300', 'border-emerald-400/50');
                        ctx.pointerLockStatusEl.classList.add('text-sky-300');
                    }
                }

                document.addEventListener('pointerlockchange', ctx.updatePointerLockStatusUI);

                ctx.tryRequestPointerLock = function tryRequestPointerLock() {
                    if (ctx.isEditorOpen || !ctx.invModal.classList.contains('hidden') || !ctx.settingsModal.classList.contains('hidden') || !ctx.girlsModal.classList.contains('hidden')) return;
                    try {
                        if (ctx.canvas.requestPointerLock && !ctx.isPointerLocked()) {
                            const res = ctx.canvas.requestPointerLock();
                            if (res && typeof res.catch === 'function') res.catch(() => {});
                        }
                    } catch (_) {}
                }

                ctx.exitPointerLockSafe = function exitPointerLockSafe() {
                    try {
                        if (document.exitPointerLock && ctx.isPointerLocked()) document.exitPointerLock();
                    } catch (_) {}
                    ctx.updatePointerLockStatusUI();
                }
                ctx.touchDpadEl = document.getElementById('touch-dpad');
                ctx.touchActionGridEl = document.getElementById('touch-action-grid');
                ctx.pcControlsHintEl = document.getElementById('pc-controls-hint');
                ctx.valUiModeEl = document.getElementById('val-ui-mode');
                ctx.btnUiAuto = document.getElementById('btn-ui-auto');
                ctx.btnUiPc = document.getElementById('btn-ui-pc');
                ctx.btnUiMobile = document.getElementById('btn-ui-mobile');

                ctx.isTouchCapableDevice = function isTouchCapableDevice() {
                    return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.innerWidth < 768);
                }

                ctx.applyInterfaceMode = function applyInterfaceMode() {
                    const effectiveMobile = ctx.uiModePreference === 'mobile'
                        ? true
                        : (ctx.uiModePreference === 'pc' ? false : ctx.isTouchCapableDevice());

                    if (effectiveMobile) {
                        ctx.touchDpadEl.classList.remove('hidden');
                        ctx.touchActionGridEl.classList.remove('hidden');
                        ctx.pcControlsHintEl.classList.add('hidden');
                    } else {
                        ctx.touchDpadEl.classList.add('hidden');
                        ctx.touchActionGridEl.classList.add('hidden');
                        ctx.pcControlsHintEl.classList.remove('hidden');
                    }

                    if (ctx.valUiModeEl) {
                        ctx.valUiModeEl.textContent = ctx.uiModePreference === 'auto'
                            ? `Авто (${effectiveMobile ? 'Телефон' : 'ПК'})`
                            : (ctx.uiModePreference === 'pc' ? 'ПК' : 'Телефон');
                    }

                    [
                        [ctx.btnUiAuto, ctx.uiModePreference === 'auto'],
                        [ctx.btnUiPc, ctx.uiModePreference === 'pc'],
                        [ctx.btnUiMobile, ctx.uiModePreference === 'mobile']
                    ].forEach(([btn, active]) => {
                        if (!btn) return;
                        if (active) btn.classList.add('border-emerald-400', 'bg-emerald-900/70');
                        else btn.classList.remove('border-emerald-400', 'bg-emerald-900/70');
                    });
                }

                ctx.btnUiAuto.onclick = () => { ctx.uiModePreference = 'auto'; ctx.applyInterfaceMode(); };
                ctx.btnUiPc.onclick = () => { ctx.uiModePreference = 'pc'; ctx.applyInterfaceMode(); };
                ctx.btnUiMobile.onclick = () => { ctx.uiModePreference = 'mobile'; ctx.applyInterfaceMode(); };
                ctx.applyInterfaceMode();

                ctx.dpadButtons = {
                    forward: document.getElementById('dpad-up'),
                    backward: document.getElementById('dpad-down'),
                    left: document.getElementById('dpad-left'),
                    right: document.getElementById('dpad-right')
                };

                ctx.setDpadDirection = function setDpadDirection(dirKey) {
                    ctx.moveState.forward = dirKey === 'forward';
                    ctx.moveState.backward = dirKey === 'backward';
                    ctx.moveState.left = dirKey === 'left';
                    ctx.moveState.right = dirKey === 'right';
                    Object.keys(ctx.dpadButtons).forEach((k) => {
                        if (!ctx.dpadButtons[k]) return;
                        if (k === dirKey) ctx.dpadButtons[k].classList.add('pressed');
                        else ctx.dpadButtons[k].classList.remove('pressed');
                    });
                }

                ctx.updateDpadFromTouch = function updateDpadFromTouch(clientX, clientY) {
                    const rect = ctx.touchDpadEl.getBoundingClientRect();
                    const cx = rect.left + rect.width * 0.5;
                    const cy = rect.top + rect.height * 0.5;
                    const dx = clientX - cx;
                    const dy = clientY - cy;
                    if (Math.hypot(dx, dy) < 10) {
                        ctx.setDpadDirection(null);
                        return;
                    }
                    if (Math.abs(dx) > Math.abs(dy)) ctx.setDpadDirection(dx > 0 ? 'right' : 'left');
                    else ctx.setDpadDirection(dy > 0 ? 'backward' : 'forward');
                }

                ctx.dpadTouchId = null;
                ctx.touchDpadEl.ontouchstart = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const t = e.changedTouches[0];
                    ctx.dpadTouchId = t.identifier;
                    ctx.updateDpadFromTouch(t.clientX, t.clientY);
                };
                ctx.touchDpadEl.ontouchmove = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        if (e.changedTouches[i].identifier === ctx.dpadTouchId) {
                            ctx.updateDpadFromTouch(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
                        }
                    }
                };
                ctx.endDpadTouch = (e) => {
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        if (e.changedTouches[i].identifier === ctx.dpadTouchId) {
                            ctx.dpadTouchId = null;
                            ctx.setDpadDirection(null);
                        }
                    }
                };
                ctx.touchDpadEl.ontouchend = ctx.endDpadTouch;
                ctx.touchDpadEl.ontouchcancel = ctx.endDpadTouch;

                Object.keys(ctx.dpadButtons).forEach((dirKey) => {
                    const btn = ctx.dpadButtons[dirKey];
                    if (!btn) return;
                    btn.onmousedown = (e) => { e.stopPropagation(); ctx.setDpadDirection(dirKey); };
                    btn.onmouseup = (e) => { e.stopPropagation(); ctx.setDpadDirection(null); };
                    btn.onmouseleave = () => { if (ctx.dpadTouchId === null) ctx.setDpadDirection(null); };
                });

                ctx.jumpBtnEl = document.getElementById('btn-jump');
                if (ctx.jumpBtnEl) {
                    const pressJump = (e) => { e.preventDefault(); e.stopPropagation(); ctx.jumpBtnEl.classList.add('pressed'); ctx.moveState.jump = true; };
                    const releaseJump = (e) => { e.preventDefault(); e.stopPropagation(); ctx.jumpBtnEl.classList.remove('pressed'); ctx.moveState.jump = false; };
                    ctx.jumpBtnEl.ontouchstart = pressJump;
                    ctx.jumpBtnEl.ontouchend = releaseJump;
                    ctx.jumpBtnEl.ontouchcancel = releaseJump;
                    ctx.jumpBtnEl.onmousedown = pressJump;
                    ctx.jumpBtnEl.onmouseup = releaseJump;
                    ctx.jumpBtnEl.onmouseleave = releaseJump;
                }

                document.getElementById('btn-break').onclick = (e) => { e.stopPropagation(); ctx.handleBreakAction(); };
                document.getElementById('btn-place').onclick = (e) => { e.stopPropagation(); ctx.handlePlaceAction(); };

                ctx.lookTouchId = null;
                ctx.lastLookX = 0;
                ctx.lastLookY = 0;
                ctx.isMouseDragging = false;
                ctx.mouseMovedDist = 0;

                ctx.canvas.oncontextmenu = (e) => e.preventDefault();
                ctx.canvas.ontouchstart = (e) => {
                    if (ctx.lookTouchId !== null) return;
                    const t = e.changedTouches[0];
                    ctx.lookTouchId = t.identifier;
                    ctx.lastLookX = t.clientX;
                    ctx.lastLookY = t.clientY;
                };
                ctx.canvas.ontouchmove = (e) => {
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        const t = e.changedTouches[i];
                        if (t.identifier === ctx.lookTouchId) {
                            const dx = t.clientX - ctx.lastLookX;
                            const dy = t.clientY - ctx.lastLookY;
                            ctx.lastLookX = t.clientX;
                            ctx.lastLookY = t.clientY;
                            if (ctx.isEditorOpen) ctx.editorPreviewYaw += dx * 0.012;
                            else {
                                ctx.player.yaw -= dx * 0.0055;
                                ctx.player.pitch = Math.max(-1.42, Math.min(1.42, ctx.player.pitch - dy * 0.0055));
                            }
                        }
                    }
                };
                ctx.canvas.ontouchend = (e) => {
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        if (e.changedTouches[i].identifier === ctx.lookTouchId) ctx.lookTouchId = null;
                    }
                };

                ctx.canvas.onmousedown = (e) => {
                    if (ctx.isPointerLocked()) {
                        if (e.button === 0) ctx.handleBreakAction();
                        else if (e.button === 2) ctx.handlePlaceAction();
                        else if (e.button === 1) { e.preventDefault(); ctx.toggleCarryEntity(); }
                        return;
                    }
                    ctx.isMouseDragging = true;
                    ctx.lastLookX = e.clientX;
                    ctx.lastLookY = e.clientY;
                    ctx.mouseMovedDist = 0;
                    if (e.button === 0 && !ctx.isEditorOpen) ctx.tryRequestPointerLock();
                };

                window.onmousemove = (e) => {
                    if (ctx.isPointerLocked()) {
                        if (window._freecam) {
                            window._freecamYaw -= (e.movementX || 0) * 0.0024;
                            window._freecamPitch = Math.max(-1.52, Math.min(1.52, window._freecamPitch - (e.movementY || 0) * 0.0024));
                        } else {
                            ctx.player.yaw -= (e.movementX || 0) * 0.0024;
                            ctx.player.pitch = Math.max(-1.42, Math.min(1.42, ctx.player.pitch - (e.movementY || 0) * 0.0024));
                        }
                        return;
                    }
                    if (!ctx.isMouseDragging) return;
                    const dx = e.clientX - ctx.lastLookX;
                    const dy = e.clientY - ctx.lastLookY;
                    ctx.lastLookX = e.clientX;
                    ctx.lastLookY = e.clientY;
                    ctx.mouseMovedDist += Math.hypot(dx, dy);
                    if (ctx.isEditorOpen) ctx.editorPreviewYaw += dx * 0.012;
                    else if (window._freecam) {
                        window._freecamYaw -= dx * 0.0045;
                        window._freecamPitch = Math.max(-1.52, Math.min(1.52, window._freecamPitch - dy * 0.0045));
                    } else {
                        ctx.player.yaw -= dx * 0.0045;
                        ctx.player.pitch = Math.max(-1.42, Math.min(1.42, ctx.player.pitch - dy * 0.0045));
                    }
                };

                window.onmouseup = (e) => {
                    if (!ctx.isPointerLocked() && ctx.isMouseDragging && ctx.mouseMovedDist < 6 && !ctx.isEditorOpen) {
                        if (e.button === 0) ctx.handleBreakAction();
                        else if (e.button === 2) ctx.handlePlaceAction();
                    }
                    ctx.isMouseDragging = false;
                };

                window.onwheel = (e) => {
                    if (ctx.isEditorOpen || !ctx.invModal.classList.contains('hidden') || !ctx.settingsModal.classList.contains('hidden') || !ctx.girlsModal.classList.contains('hidden')) return;
                    const dir = e.deltaY > 0 ? 1 : -1;
                    ctx.activeSlot = (ctx.activeSlot + dir + ctx.hotbar.length) % ctx.hotbar.length;
                    ctx.renderHotbar();
                };

                window.onkeydown = (e) => {
                    const activeTag = document.activeElement ? document.activeElement.tagName : '';
                    if (activeTag === 'TEXTAREA' || activeTag === 'INPUT') {
                        if (e.code === 'Escape') {
                            document.activeElement.blur();
                            ctx.closeAllModals();
                        }
                        return;
                    }

                    if (typeof window.isMainMenuOpen === 'function' && window.isMainMenuOpen() && !ctx.isEditorOpen) {
                        if (e.code === 'Escape') ctx.closeAllModals();
                        return;
                    }
                    if (ctx.isEditorOpen) {
                        if (e.code === 'Escape') {
                            ctx.closeCharacterEditor();
                        }
                        return;
                    }

                    if (e.code === 'KeyW' || e.code === 'ArrowUp') ctx.moveState.forward = true;
                    if (e.code === 'KeyS' || e.code === 'ArrowDown') ctx.moveState.backward = true;
                    if (e.code === 'KeyA' || e.code === 'ArrowLeft') ctx.moveState.left = true;
                    if (e.code === 'KeyD' || e.code === 'ArrowRight') ctx.moveState.right = true;
                    if (e.code === 'F4') {
                        e.preventDefault();
                        window._freecam = !window._freecam;
                        if (window._freecam) {
                            if (!window._freecamPos) window._freecamPos = new ctx.gfx.Vector3();
                            window._freecamPos.copy(ctx.camera.position);
                            const _fe = new ctx.gfx.Euler().setFromQuaternion(ctx.camera.quaternion, 'YXZ');
                            window._freecamYaw = _fe.y;
                            window._freecamPitch = Math.max(-1.52, Math.min(1.52, _fe.x));
                            window._freecamUp = false;
                            window._freecamDown = false;
                            window._freecamFast = false;
                            if (typeof ctx.showToast === 'function') ctx.showToast('🎥 Фрикам ВКЛ (WASD, Space/Shift вверх-вниз, Ctrl — быстро, F4 — выход)');
                        } else {
                            if (typeof ctx.showToast === 'function') ctx.showToast('🎥 Фрикам ВЫКЛ');
                        }
                        return;
                    }
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._freecamDown = true;
                    if (e.code === 'ControlLeft' || e.code === 'ControlRight') window._freecamFast = true;
                    if (e.code === 'Space') {
                        if (window._freecam) {
                            e.preventDefault();
                            window._freecamUp = true;
                        } else if (((ctx.shakeMode !== 'none' && ctx.carriedEntity) || (ctx.strokeArmMode && !ctx.safeMode)) && !ctx.isEditorOpen) {
                            e.preventDefault();
                            ctx.triggerMinigameHit(ctx.mgActiveBtnIndex);
                        } else {
                            ctx.moveState.jump = true;
                        }
                    }

                    if (((ctx.shakeMode !== 'none' && ctx.carriedEntity) || (ctx.strokeArmMode && !ctx.safeMode)) && !ctx.isEditorOpen) {
                        if (e.code === 'KeyZ') { e.preventDefault(); ctx.triggerMinigameHit(0); return; }
                        if (e.code === 'KeyX') { e.preventDefault(); ctx.triggerMinigameHit(1); return; }
                        if (e.code === 'KeyC') { e.preventDefault(); ctx.triggerMinigameHit(2); return; }
                    }

                    if (e.code === 'KeyV' || e.code === 'F5') { e.preventDefault(); ctx.cycleCameraMode(); }
                    if (e.code === 'KeyF') ctx.toggleCarryEntity();
                    if (e.code === 'KeyL') {
                        if (ctx.isPointerLocked()) ctx.exitPointerLockSafe();
                        else ctx.tryRequestPointerLock();
                    }
                    if (e.code === 'KeyR') ctx.toggleHeldFlip180();
                    if (e.code === 'KeyU') ctx.toggleStrokeArmMode();
                    if (e.code === 'KeyG') ctx.setShakeMode('fb');
                    if (e.code === 'KeyH') ctx.setShakeMode('ud');
                    if (e.code === 'KeyB') {
                        ctx.exitPointerLockSafe();
                        if (ctx.isEditorOpen) ctx.closeCharacterEditor();
                        else ctx.openCharacterEditor();
                    }
                    if (e.code === 'KeyK') {
                        ctx.exitPointerLockSafe();
                        if (ctx.girlsModal.classList.contains('hidden')) ctx.openModal(ctx.girlsModal);
                        else ctx.closeAllModals();
                    }
                    if (e.code === 'KeyO' || e.code === 'Tab') {
                        e.preventDefault();
                        ctx.exitPointerLockSafe();
                        if (ctx.settingsModal.classList.contains('hidden')) ctx.openModal(ctx.settingsModal);
                        else ctx.closeAllModals();
                    }
                    if (e.code === 'KeyE') {
                        ctx.exitPointerLockSafe();
                        if (ctx.invModal.classList.contains('hidden')) ctx.openModal(ctx.invModal);
                        else ctx.closeAllModals();
                    }
                    if (e.code === 'Escape') {
                        ctx.closeCharacterEditor();
                        ctx.closeAllModals();
                    }
                    if (e.key >= '1' && e.key <= '7') {
                        ctx.activeSlot = parseInt(e.key, 10) - 1;
                        ctx.renderHotbar();
                    }
                };

                window.onkeyup = (e) => {
                    if (e.code === 'KeyW' || e.code === 'ArrowUp') ctx.moveState.forward = false;
                    if (e.code === 'KeyS' || e.code === 'ArrowDown') ctx.moveState.backward = false;
                    if (e.code === 'KeyA' || e.code === 'ArrowLeft') ctx.moveState.left = false;
                    if (e.code === 'KeyD' || e.code === 'ArrowRight') ctx.moveState.right = false;
                    if (e.code === 'Space') { ctx.moveState.jump = false; window._freecamUp = false; }
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._freecamDown = false;
                    if (e.code === 'ControlLeft' || e.code === 'ControlRight') window._freecamFast = false;
                };

                // Первичная сборка модели игрока и UI
                ctx.rebuildPlayerRig();

                // Единый обработчик горячих клавиш (исправлен дубликат rotateTargetCamera / keydown)
                window.addEventListener('keydown', (e) => {
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._shiftHeld = true;
                    const tag = document.activeElement?.tagName;
                    const typing = tag === 'TEXTAREA' || tag === 'INPUT';
                    if (typing) return;

                    if (e.code === 'KeyT' && !ctx.isEditorOpen && !window.isWorldLoading) {
                        try { ctx.interactTargetBlock(); } catch (_) {}
                    }
                    if (e.code === 'KeyR' && !ctx.isEditorOpen && !window.isWorldLoading) {
                        try { ctx.rotateTargetCamera(); } catch (_) {}
                    }
                    if (e.code === 'KeyJ' && !ctx.isEditorOpen) {
                        ctx.setShakeMode('ud2');
                    }
                    if (e.code === 'KeyN' && (ctx.carriedEntity || ctx.coShakingEntity)) {
                        e.preventDefault();
                        ctx.triggerPat();
                        return;
                    }
                    if (e.code === 'KeyL') {
                        ctx.debugLevitate = !ctx.debugLevitate;
                        ctx.showToast(ctx.debugLevitate ? '🛸 Дебаг (L): девочки зафиксированы в воздухе' : '🛸 Дебаг (L): выключен');
                    }
                    if (e.code === 'KeyI' && ctx.mp && ctx.mp.connected) {
                        ctx.mpBroadcast({ type: 'kickAll' });
                        ctx.showToast('👢 Все остальные игроки кикнуты с сервера');
                    }
                    if (e.code === 'Quote' || e.code === 'KeyP' || e.key === 'э' || e.key === 'Э' || e.key === "'" || e.key === '"' || e.key === 'з' || e.key === 'З' || e.key === 'p' || e.key === 'P') {
                        const bo = document.getElementById('blackout-overlay');
                        if (bo) bo.style.display = bo.style.display === 'none' ? 'block' : 'none';
                    }
                });
    }
}
