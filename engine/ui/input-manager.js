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

                const breakBtnEl = document.getElementById('btn-break');
                if (breakBtnEl) {
                    let breakHoldTimer = null;
                    let breakHoldInterval = null;
                    const stopBreakHold = () => {
                        if (breakHoldTimer) { clearTimeout(breakHoldTimer); breakHoldTimer = null; }
                        if (breakHoldInterval) { clearInterval(breakHoldInterval); breakHoldInterval = null; }
                    };
                    breakBtnEl.ontouchstart = (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        ctx.lastTouchAt = Date.now();
                        ctx.handleBreakAction();
                        stopBreakHold();
                        breakHoldTimer = setTimeout(() => {
                            breakHoldInterval = setInterval(() => ctx.handleBreakAction(), 500);
                        }, 550);
                    };
                    breakBtnEl.ontouchend = (e) => { e.preventDefault(); e.stopPropagation(); ctx.lastTouchAt = Date.now(); stopBreakHold(); };
                    breakBtnEl.ontouchcancel = (e) => { e.preventDefault(); e.stopPropagation(); stopBreakHold(); };
                    breakBtnEl.onclick = (e) => {
                        e.stopPropagation();
                        if (Date.now() - (ctx.lastTouchAt || 0) < 500) return;
                        ctx.handleBreakAction();
                    };
                }
                const placeBtnEl = document.getElementById('btn-place');
                if (placeBtnEl) {
                    placeBtnEl.ontouchstart = (e) => { e.preventDefault(); e.stopPropagation(); ctx.lastTouchAt = Date.now(); ctx.handlePlaceAction(); };
                    placeBtnEl.onclick = (e) => {
                        e.stopPropagation();
                        if (Date.now() - (ctx.lastTouchAt || 0) < 500) return;
                        ctx.handlePlaceAction();
                    };
                }

                ctx.lookTouchId = null;
                ctx.lastLookX = 0;
                ctx.lastLookY = 0;
                ctx.touchMovedDist = 0;
                ctx.touchHoldTriggered = false;
                ctx.touchHoldTimer = null;
                ctx.touchBreakInterval = null;
                ctx.lastTouchAt = 0;
                ctx.isMouseDragging = false;
                ctx.mouseMovedDist = 0;

                const clearCanvasTouchHold = () => {
                    if (ctx.touchHoldTimer) { clearTimeout(ctx.touchHoldTimer); ctx.touchHoldTimer = null; }
                    if (ctx.touchBreakInterval) { clearInterval(ctx.touchBreakInterval); ctx.touchBreakInterval = null; }
                };

                ctx.canvas.oncontextmenu = (e) => e.preventDefault();
                ctx.canvas.ontouchstart = (e) => {
                    if (e.cancelable) e.preventDefault();
                    ctx.lastTouchAt = Date.now();
                    if (ctx.lookTouchId !== null) return;
                    const t = e.changedTouches[0];
                    ctx.lookTouchId = t.identifier;
                    ctx.lastLookX = t.clientX;
                    ctx.lastLookY = t.clientY;
                    ctx.touchMovedDist = 0;
                    ctx.touchHoldTriggered = false;
                    clearCanvasTouchHold();
                    if (!ctx.isEditorOpen) {
                        ctx.touchHoldTimer = setTimeout(() => {
                            if (ctx.lookTouchId === t.identifier && ctx.touchMovedDist < 12) {
                                ctx.touchHoldTriggered = true;
                                ctx.handleBreakAction();
                                ctx.touchBreakInterval = setInterval(() => {
                                    if (ctx.lookTouchId === t.identifier && ctx.touchMovedDist < 12) {
                                        ctx.handleBreakAction();
                                    } else {
                                        clearCanvasTouchHold();
                                    }
                                }, 500);
                            }
                        }, 450);
                    }
                };
                ctx.canvas.ontouchmove = (e) => {
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        const t = e.changedTouches[i];
                        if (t.identifier === ctx.lookTouchId) {
                            const dx = t.clientX - ctx.lastLookX;
                            const dy = t.clientY - ctx.lastLookY;
                            ctx.lastLookX = t.clientX;
                            ctx.lastLookY = t.clientY;
                            ctx.touchMovedDist += Math.hypot(dx, dy);
                            if (ctx.touchMovedDist >= 12) clearCanvasTouchHold();
                            if (ctx.isEditorOpen) ctx.editorPreviewYaw += dx * 0.012;
                            else {
                                ctx.player.yaw -= dx * 0.0055;
                                ctx.player.pitch = Math.max(-1.42, Math.min(1.42, ctx.player.pitch - dy * 0.0055));
                            }
                        }
                    }
                };
                const endCanvasTouch = (e) => {
                    if (e.cancelable) e.preventDefault();
                    ctx.lastTouchAt = Date.now();
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        if (e.changedTouches[i].identifier === ctx.lookTouchId) {
                            clearCanvasTouchHold();
                            const wasTap = !ctx.touchHoldTriggered && ctx.touchMovedDist < 12;
                            ctx.lookTouchId = null;
                            if (wasTap && !ctx.isEditorOpen) {
                                ctx.handlePlaceAction();
                            }
                        }
                    }
                    if (e.touches && e.touches.length === 0) {
                        clearCanvasTouchHold();
                        ctx.lookTouchId = null;
                    }
                };
                ctx.canvas.ontouchend = endCanvasTouch;
                ctx.canvas.ontouchcancel = endCanvasTouch;

                ctx.canvas.onmousedown = (e) => {
                    if (Date.now() - (ctx.lastTouchAt || 0) < 500) return;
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
                    if (Date.now() - (ctx.lastTouchAt || 0) < 500) { ctx.isMouseDragging = false; return; }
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

                    if (window._isRebindingKey) return;
                    const kb = (action, def) => (window._pcKeybinds && window._pcKeybinds[action]) || def;
                    if (e.code === kb('forward', 'KeyW') || e.code === 'ArrowUp') ctx.moveState.forward = true;
                    if (e.code === kb('backward', 'KeyS') || e.code === 'ArrowDown') ctx.moveState.backward = true;
                    if (e.code === kb('left', 'KeyA') || e.code === 'ArrowLeft') ctx.moveState.left = true;
                    if (e.code === kb('right', 'KeyD') || e.code === 'ArrowRight') ctx.moveState.right = true;
                    if (e.code === kb('freecam', 'F4')) {
                        e.preventDefault();
                        window._freecam = !window._freecam;
                        if (window._freecam) {
                            if (!window._freecamPos) window._freecamPos = new ctx.THREE.Vector3();
                            window._freecamPos.copy(ctx.camera.position);
                            const _fe = new ctx.THREE.Euler().setFromQuaternion(ctx.camera.quaternion, 'YXZ');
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
                    if (e.code === kb('jump', 'Space')) {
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
                        if (e.code === kb('mgLeft', 'KeyZ')) { e.preventDefault(); ctx.triggerMinigameHit(0); return; }
                        if (e.code === kb('mgMid', 'KeyX')) { e.preventDefault(); ctx.triggerMinigameHit(1); return; }
                        if (e.code === kb('mgRight', 'KeyC')) { e.preventDefault(); ctx.triggerMinigameHit(2); return; }
                    }

                    if (e.code === kb('camera', 'KeyV') || e.code === 'F5') { e.preventDefault(); ctx.cycleCameraMode(); }
                    if (e.code === kb('carry', 'KeyF')) {
                        if (!ctx.carriedEntity && typeof ctx.getNearbyHerbStall === 'function' && ctx.getNearbyHerbStall()) {
                            window.talkToHerbDealer?.();
                        } else {
                            ctx.toggleCarryEntity();
                        }
                    }
                    if (e.code === kb('pointerLock', 'KeyL')) {
                        if (ctx.isPointerLocked()) ctx.exitPointerLockSafe();
                        else ctx.tryRequestPointerLock();
                    }
                    if (e.code === kb('flipHeld', 'KeyR')) ctx.toggleHeldFlip180();
                    if (e.code === kb('strokeArm', 'KeyU')) ctx.toggleStrokeArmMode();
                    if (e.code === kb('shakeFb', 'KeyG')) ctx.setShakeMode('fb');
                    if (e.code === kb('shakeUd', 'KeyH')) {
                        if (!ctx.carriedEntity && typeof ctx.getNearbyHerbStall === 'function' && ctx.getNearbyHerbStall()) {
                            window.buyFromHerbDealer?.();
                        } else {
                            ctx.setShakeMode('ud');
                        }
                    }
                    if (e.code === kb('editor', 'KeyB')) {
                        ctx.exitPointerLockSafe();
                        if (ctx.isEditorOpen) ctx.closeCharacterEditor();
                        else ctx.openCharacterEditor();
                    }
                    if (e.code === kb('girls', 'KeyK')) {
                        ctx.exitPointerLockSafe();
                        if (ctx.girlsModal.classList.contains('hidden')) ctx.openModal(ctx.girlsModal);
                        else ctx.closeAllModals();
                    }
                    if (e.code === kb('settings', 'KeyO') || e.code === 'Tab') {
                        e.preventDefault();
                        ctx.exitPointerLockSafe();
                        if (ctx.settingsModal.classList.contains('hidden')) ctx.openModal(ctx.settingsModal);
                        else ctx.closeAllModals();
                    }
                    if (e.code === kb('inventory', 'KeyE')) {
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
                    const kb = (action, def) => (window._pcKeybinds && window._pcKeybinds[action]) || def;
                    if (e.code === kb('forward', 'KeyW') || e.code === 'ArrowUp') ctx.moveState.forward = false;
                    if (e.code === kb('backward', 'KeyS') || e.code === 'ArrowDown') ctx.moveState.backward = false;
                    if (e.code === kb('left', 'KeyA') || e.code === 'ArrowLeft') ctx.moveState.left = false;
                    if (e.code === kb('right', 'KeyD') || e.code === 'ArrowRight') ctx.moveState.right = false;
                    if (e.code === kb('jump', 'Space')) { ctx.moveState.jump = false; window._freecamUp = false; }
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._freecamDown = false;
                    if (e.code === 'ControlLeft' || e.code === 'ControlRight') window._freecamFast = false;
                    if (e.code === kb('emote', 'KeyQ') && qHoldOpen && emoteModal) {
                        qHoldOpen = false;
                        if (!hoveredEmote && emoteMouseX && emoteMouseY) {
                            const elAt = document.elementFromPoint(emoteMouseX, emoteMouseY);
                            const btnAt = elAt && elAt.closest ? elAt.closest('.emote-choice-btn') : null;
                            if (btnAt) hoveredEmote = btnAt.dataset.emote || null;
                        }
                        emoteModal.classList.add('hidden');
                        if (hoveredEmote && typeof ctx.startPlayerEmote === 'function') {
                            ctx.startPlayerEmote(hoveredEmote);
                        }
                        hoveredEmote = null;
                    }
                };

                // Первичная сборка модели игрока и UI
                ctx.rebuildPlayerRig();

                // Колесо эмоций при зажатии Q
                const emoteModal = document.getElementById('emote-wheel-modal');
                let hoveredEmote = null;
                let qHoldOpen = false;
                let emoteMouseX = 0, emoteMouseY = 0;
                window.addEventListener('mousemove', (ev) => { emoteMouseX = ev.clientX; emoteMouseY = ev.clientY; }, { passive: true });
                if (emoteModal) {
                    emoteModal.querySelectorAll('.emote-choice-btn').forEach((btn) => {
                        btn.addEventListener('mouseenter', () => { hoveredEmote = btn.dataset.emote || null; });
                        btn.addEventListener('mouseleave', () => { if (hoveredEmote === btn.dataset.emote) hoveredEmote = null; });
                        const pickEmote = (ev) => {
                            ev.stopPropagation();
                            const em = btn.dataset.emote;
                            emoteModal.classList.add('hidden');
                            qHoldOpen = false;
                            hoveredEmote = null;
                            if (em && typeof ctx.startPlayerEmote === 'function') ctx.startPlayerEmote(em);
                        };
                        btn.addEventListener('click', pickEmote);
                    });
                    const cancelBtn = document.getElementById('btn-emote-cancel');
                    if (cancelBtn) cancelBtn.onclick = () => { emoteModal.classList.add('hidden'); qHoldOpen = false; hoveredEmote = null; };
                }

                // Единый обработчик горячих клавиш (исправлен дубликат rotateTargetCamera / keydown)
                window.addEventListener('keydown', (e) => {
                    if (window._isRebindingKey) return;
                    const kb = (action, def) => (window._pcKeybinds && window._pcKeybinds[action]) || def;
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._shiftHeld = true;
                    const tag = document.activeElement?.tagName;
                    const typing = tag === 'TEXTAREA' || tag === 'INPUT';
                    if (typing) return;

                    if (e.code === kb('emote', 'KeyQ') && !e.repeat && !ctx.isEditorOpen && !window.isWorldLoading && emoteModal) {
                        e.preventDefault();
                        hoveredEmote = null;
                        qHoldOpen = true;
                        emoteModal.classList.remove('hidden');
                        if (document.pointerLockElement && typeof document.exitPointerLock === 'function') {
                            try { document.exitPointerLock(); } catch (_) {}
                        }
                        return;
                    }

                    if (e.code === kb('interact', 'KeyT') && !ctx.isEditorOpen && !window.isWorldLoading) {
                        try { ctx.interactTargetBlock(); } catch (_) {}
                    }
                    if (e.code === kb('flipHeld', 'KeyR') && !ctx.isEditorOpen && !window.isWorldLoading) {
                        try { ctx.rotateTargetCamera(); } catch (_) {}
                    }
                    if (e.code === kb('shakeUd2', 'KeyJ') && !ctx.isEditorOpen) {
                        ctx.setShakeMode('ud2');
                    }
                    if (e.code === kb('shakeRak', 'BracketRight') && !ctx.isEditorOpen) {
                        ctx.setShakeMode('rak');
                    }
                    if (e.code === kb('pat', 'KeyN') && (ctx.carriedEntity || ctx.coShakingEntity)) {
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
                    if (e.code === kb('blackout', 'KeyP') || e.code === 'Quote' || e.key === 'э' || e.key === 'Э' || e.key === "'" || e.key === '"' || e.key === 'з' || e.key === 'З' || e.key === 'p' || e.key === 'P') {
                        const bo = document.getElementById('blackout-overlay');
                        if (bo) bo.style.display = bo.style.display === 'none' ? 'block' : 'none';
                    }
                });
    }
}
