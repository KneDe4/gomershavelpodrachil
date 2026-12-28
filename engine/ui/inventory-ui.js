/**
 * =============================================================================
 * ИНВЕНТАРЬ, ХОТБАР, МОДАЛКИ И РЕДАКТОР ПЕРСОНАЖА (InventoryUI)
 * =============================================================================
 * Отвечает за отрисовку хотбара, инвентаря (выживание/творчество), разделение стаков, модальные окна и редактор персонажа.
 * =============================================================================
 */

export class InventoryUI {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.hotbarSlotsEl = document.getElementById('hotbar-slots');
                ctx.invModal = document.getElementById('inv-modal');
                ctx.invGridEl = document.getElementById('inv-grid');
                ctx.invTabSurvival = document.getElementById('inv-tab-survival');
                ctx.invTabCreative = document.getElementById('inv-tab-creative');
                ctx.invPanelSurvival = document.getElementById('inv-panel-survival');
                ctx.invPanelCreative = document.getElementById('inv-panel-creative');
                ctx.invHotbarPreview = document.getElementById('inv-hotbar-preview');
                ctx.invStorageGrid = document.getElementById('inv-storage-grid');
                ctx.invSplitBar = document.getElementById('inv-split-bar');
                ctx.invSplitRange = document.getElementById('inv-split-range');
                ctx.invSplitValue = document.getElementById('inv-split-value');
                ctx.invSplitCancel = document.getElementById('inv-split-cancel');
                ctx.invPlayerCanvas = document.getElementById('inv-player-canvas');
                ctx.MAX_STACK = 64;
                ctx.addItemToInventory = function addItemToInventory(itemId, amount = 1) {
                    if (!itemId || !ctx.BLOCK_TYPES[itemId] || amount <= 0) return false;
                    let remaining = amount;
                    // Сначала докидываем в существующие неполные стаки (хотбар -> 3x9)
                    for (let i = 0; i < ctx.hotbar.length && remaining > 0; i++) {
                        if (ctx.hotbar[i] === itemId) {
                            const cur = ctx.hotbarCounts[i] > 0 ? ctx.hotbarCounts[i] : 0;
                            const free = ctx.MAX_STACK - cur;
                            if (free > 0) {
                                const add = Math.min(free, remaining);
                                ctx.hotbarCounts[i] = cur + add;
                                remaining -= add;
                            }
                        }
                    }
                    for (let i = 0; i < ctx.invStorage.length && remaining > 0; i++) {
                        const e = ctx.invStorage[i];
                        if (e && e.id === itemId && e.count < ctx.MAX_STACK) {
                            const add = Math.min(ctx.MAX_STACK - e.count, remaining);
                            e.count += add;
                            remaining -= add;
                        }
                    }
                    // Потом в первый пустой слот (хотбар -> 3x9)
                    for (let i = 0; i < ctx.hotbar.length && remaining > 0; i++) {
                        if (!ctx.hotbar[i]) {
                            const add = Math.min(ctx.MAX_STACK, remaining);
                            ctx.hotbar[i] = itemId;
                            ctx.hotbarCounts[i] = add;
                            remaining -= add;
                        }
                    }
                    for (let i = 0; i < ctx.invStorage.length && remaining > 0; i++) {
                        if (!ctx.invStorage[i]) {
                            const add = Math.min(ctx.MAX_STACK, remaining);
                            ctx.invStorage[i] = { id: itemId, count: add };
                            remaining -= add;
                        }
                    }
                    if (remaining < amount) {
                        window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Предмет добавлен в инвентарь', { item: itemId, added: amount - remaining, overflow: remaining });
                        ctx.renderHotbar();
                    } else {
                        window.gameLogTag?.('warn', 'ИНВЕНТАРЬ', 'Инвентарь полон — предмет не поместился', { item: itemId });
                    }
                    return remaining === 0;
                }
                ctx.renderInvPlayerPreview = () => {
                    if (!ctx.invPlayerCanvas) return;
                    const g2d = ctx.invPlayerCanvas.getContext('2d');
                    if (!g2d) return;
                    const cfg = (typeof ctx.playerSkinConfig === 'object' && ctx.playerSkinConfig) ? ctx.playerSkinConfig : {};
                    const skin = cfg.skin || '#f0c2a0';
                    const shirt = cfg.shirt || '#38bdf8';
                    const pants = cfg.pants || '#1e3a8a';
                    const hair = cfg.hair || '#4a2f1d';
                    g2d.clearRect(0, 0, ctx.invPlayerCanvas.width, ctx.invPlayerCanvas.height);
                    // Мягкая подложка
                    const g = g2d.createLinearGradient(0, 0, 0, 96);
                    g.addColorStop(0, 'rgba(56,189,248,0.16)');
                    g.addColorStop(1, 'rgba(30,41,59,0.28)');
                    g2d.fillStyle = g;
                    g2d.fillRect(0, 0, 72, 96);
                    // Ноги
                    g2d.fillStyle = pants;
                    g2d.fillRect(24, 58, 10, 28);
                    g2d.fillRect(38, 58, 10, 28);
                    // Руки
                    g2d.fillStyle = skin;
                    g2d.fillRect(14, 34, 8, 24);
                    g2d.fillRect(50, 34, 8, 24);
                    // Торс
                    g2d.fillStyle = shirt;
                    g2d.fillRect(23, 32, 26, 26);
                    // Голова
                    g2d.fillStyle = skin;
                    g2d.fillRect(25, 10, 22, 22);
                    // Волосы
                    g2d.fillStyle = hair;
                    g2d.fillRect(25, 10, 22, 7);
                    // Глаза
                    g2d.fillStyle = '#0f172a';
                    g2d.fillRect(30, 20, 3, 3);
                    g2d.fillRect(39, 20, 3, 3);
                };
                ctx.invStorage = Array.from({ length: 27 }, () => null);
                ctx.hotbarCounts = Array.from({ length: 9 }, () => 64);
                ctx.invSelectedSlot = null;
                ctx.invLongPressTimer = null;
                ctx.invLongPressTriggered = false;
                ctx.getSlotEntry = (area, idx) => {
                    if (area === 'hotbar') {
                        const id = ctx.hotbar[idx];
                        if (!id) return null;
                        if (!(ctx.hotbarCounts[idx] > 0)) ctx.hotbarCounts[idx] = 64;
                        return { id, count: ctx.hotbarCounts[idx] };
                    }
                    return ctx.invStorage[idx] || null;
                };
                ctx.setSlotEntry = (area, idx, entry) => {
                    if (area === 'hotbar') {
                        if (!entry || entry.count <= 0) {
                            ctx.hotbar[idx] = null;
                            ctx.hotbarCounts[idx] = 0;
                        } else {
                            ctx.hotbar[idx] = entry.id;
                            ctx.hotbarCounts[idx] = entry.count;
                        }
                    } else {
                        ctx.invStorage[idx] = (entry && entry.count > 0) ? { id: entry.id, count: entry.count } : null;
                    }
                };
                ctx.hideSplitBar = () => {
                    ctx.invSplitBar?.classList.add('hidden');
                };
                ctx.showSplitBar = (area, idx) => {
                    const entry = ctx.getSlotEntry(area, idx);
                    if (!entry || entry.count <= 1 || !ctx.invSplitBar || !ctx.invSplitRange || !ctx.invSplitValue) return;
                    const half = Math.max(1, Math.floor(entry.count / 2));
                    ctx.invSelectedSlot = { area, idx, splitCount: half };
                    ctx.invSplitRange.min = '1';
                    ctx.invSplitRange.max = String(entry.count);
                    ctx.invSplitRange.value = String(half);
                    ctx.invSplitValue.textContent = `${half}/${entry.count}`;
                    ctx.invSplitBar.classList.remove('hidden');
                    ctx.renderInvStorage();
                    ctx.renderHotbar();
                };
                ctx.invSplitRange?.addEventListener('input', () => {
                    if (!ctx.invSelectedSlot) return;
                    const entry = ctx.getSlotEntry(ctx.invSelectedSlot.area, ctx.invSelectedSlot.idx);
                    if (!entry) return;
                    const val = Math.max(1, Math.min(entry.count, parseInt(ctx.invSplitRange.value, 10) || 1));
                    ctx.invSelectedSlot.splitCount = val;
                    if (ctx.invSplitValue) ctx.invSplitValue.textContent = `${val}/${entry.count}`;
                });
                ctx.invSplitCancel?.addEventListener('click', () => {
                    if (ctx.invSelectedSlot) ctx.invSelectedSlot.splitCount = null;
                    ctx.hideSplitBar();
                    ctx.invSelectedSlot = null;
                    ctx.renderInvStorage();
                    ctx.renderHotbar();
                });
                ctx.handleInvSlotTap = (area, idx) => {
                    const tapped = ctx.getSlotEntry(area, idx);
                    if (!ctx.invSelectedSlot) {
                        if (!tapped) {
                            if (area === 'hotbar') { ctx.activeSlot = idx; ctx.renderHotbar(); }
                            return;
                        }
                        ctx.invSelectedSlot = { area, idx, splitCount: null };
                        if (area === 'hotbar') ctx.activeSlot = idx;
                        ctx.hideSplitBar();
                        ctx.renderInvStorage();
                        ctx.renderHotbar();
                        return;
                    }
                    const src = ctx.invSelectedSlot;
                    if (src.area === area && src.idx === idx) {
                        ctx.invSelectedSlot = null;
                        ctx.hideSplitBar();
                        ctx.renderInvStorage();
                        ctx.renderHotbar();
                        return;
                    }
                    const srcEntry = ctx.getSlotEntry(src.area, src.idx);
                    if (!srcEntry) {
                        ctx.invSelectedSlot = null;
                        ctx.hideSplitBar();
                        ctx.renderInvStorage();
                        ctx.renderHotbar();
                        return;
                    }
                    const moveCount = (src.splitCount && src.splitCount > 0 && src.splitCount < srcEntry.count)
                        ? src.splitCount
                        : srcEntry.count;
                    if (!tapped) {
                        const clampedMove = Math.min(ctx.MAX_STACK, moveCount);
                        ctx.setSlotEntry(area, idx, { id: srcEntry.id, count: clampedMove });
                        const rem = srcEntry.count - clampedMove;
                        ctx.setSlotEntry(src.area, src.idx, rem > 0 ? { id: srcEntry.id, count: rem } : null);
                        window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Перенесён предмет в пустой слот', { item: srcEntry.id, count: clampedMove, from: src.area, to: area });
                    } else if (tapped.id === srcEntry.id) {
                        const freeSpace = ctx.MAX_STACK - tapped.count;
                        if (freeSpace <= 0) {
                            window.gameLogTag?.('warn', 'ИНВЕНТАРЬ', 'Слот заполнен (лимит 64), перенос отменён', { item: tapped.id, slot: idx });
                            window.showGameToast?.('В этом слоте уже максимум (64).');
                        } else {
                            const add = Math.min(moveCount, freeSpace);
                            ctx.setSlotEntry(area, idx, { id: tapped.id, count: tapped.count + add });
                            const rem = srcEntry.count - add;
                            ctx.setSlotEntry(src.area, src.idx, rem > 0 ? { id: srcEntry.id, count: rem } : null);
                            window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Объединение стаков (лимит 64)', { item: tapped.id, moved: add, targetCount: tapped.count + add, remainder: rem });
                        }
                    } else {
                        ctx.setSlotEntry(area, idx, { id: srcEntry.id, count: Math.min(ctx.MAX_STACK, srcEntry.count) });
                        ctx.setSlotEntry(src.area, src.idx, { id: tapped.id, count: Math.min(ctx.MAX_STACK, tapped.count) });
                        window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Обмен слотов', { a: srcEntry.id, b: tapped.id });
                    }
                    if (area === 'hotbar') ctx.activeSlot = idx;
                    ctx.invSelectedSlot = null;
                    ctx.hideSplitBar();
                    ctx.renderInvStorage();
                    ctx.renderHotbar();
                };
                ctx.invItemActionsEl = document.getElementById('inv-item-actions');
                ctx.hideInvItemActions = () => {
                    ctx.invItemActionsEl?.classList.add('hidden');
                };
                ctx.showInvItemActions = (anchorEl, area, idx) => {
                    const entry = ctx.getSlotEntry(area, idx);
                    const menu = ctx.invItemActionsEl;
                    if (!entry || !menu) return;
                    const def = ctx.BLOCK_TYPES[entry.id];
                    menu.innerHTML = '';
                    const title = document.createElement('div');
                    title.className = 'px-2 py-1 text-[10px] font-bold text-slate-300 border-b border-white/10 truncate';
                    title.textContent = `${def ? def.name : entry.id} ×${entry.count}`;
                    menu.appendChild(title);

                    const addActionBtn = (label, cls, onClick) => {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.className = `mc-btn w-full h-7 px-2 rounded-lg text-[11px] font-semibold justify-start gap-1.5 ${cls}`;
                        b.textContent = label;
                        b.onclick = (ev) => {
                            ev.stopPropagation();
                            ctx.hideInvItemActions();
                            onClick();
                        };
                        menu.appendChild(b);
                    };

                    if (entry.id === 'white_powder') {
                        addActionBtn('✨ Съесть', '!border-fuchsia-400/50 text-fuchsia-200', () => {
                            const cur = ctx.getSlotEntry(area, idx);
                            if (!cur || cur.id !== 'white_powder') return;
                            const rem = cur.count - 1;
                            ctx.setSlotEntry(area, idx, rem > 0 ? { id: 'white_powder', count: rem } : null);
                            if (typeof ctx.activateWhitePowderEffect === 'function') ctx.activateWhitePowderEffect();
                            ctx.renderInvStorage?.();
                            ctx.renderHotbar?.();
                            if (ctx.brewModal && !ctx.brewModal.classList.contains('hidden') && typeof ctx.renderBrewModal === 'function') ctx.renderBrewModal();
                        });
                    }
                    if (entry.count > 1) {
                        addActionBtn('➗ Разделить', 'text-amber-200', () => {
                            if (ctx.brewModal && !ctx.brewModal.classList.contains('hidden')) {
                                // Быстрое деление пополам в свободный слот, если открыта варочная стойка
                                const half = Math.floor(entry.count / 2);
                                const emptyIdx = ctx.invStorage.findIndex((s) => !s);
                                if (emptyIdx >= 0 && half > 0) {
                                    ctx.setSlotEntry(area, idx, { id: entry.id, count: entry.count - half });
                                    ctx.setSlotEntry('storage', emptyIdx, { id: entry.id, count: half });
                                    ctx.renderInvStorage?.();
                                    ctx.renderHotbar?.();
                                    ctx.renderBrewModal?.();
                                }
                            } else {
                                ctx.showSplitBar(area, idx);
                            }
                        });
                    }
                    addActionBtn('🗑 Выбросить 1', 'text-rose-200', () => {
                        const cur = ctx.getSlotEntry(area, idx);
                        if (!cur) return;
                        const rem = cur.count - 1;
                        ctx.setSlotEntry(area, idx, rem > 0 ? { id: cur.id, count: rem } : null);
                        ctx.renderInvStorage?.();
                        ctx.renderHotbar?.();
                        if (ctx.brewModal && !ctx.brewModal.classList.contains('hidden') && typeof ctx.renderBrewModal === 'function') ctx.renderBrewModal();
                    });

                    menu.classList.remove('hidden');
                    const rect = anchorEl.getBoundingClientRect();
                    const mw = 160;
                    const mh = menu.offsetHeight || 110;
                    const left = Math.max(8, Math.min(window.innerWidth - mw - 8, rect.left));
                    const top = rect.top - mh - 6 >= 8 ? rect.top - mh - 6 : Math.min(window.innerHeight - mh - 8, rect.bottom + 6);
                    menu.style.left = `${left}px`;
                    menu.style.top = `${top}px`;
                };
                document.addEventListener('pointerdown', (e) => {
                    if (ctx.invItemActionsEl && !ctx.invItemActionsEl.classList.contains('hidden') && !ctx.invItemActionsEl.contains(e.target)) {
                        ctx.hideInvItemActions();
                    }
                });
                ctx.bindInvSlotEvents = (el, area, idx) => {
                    el.addEventListener('pointerdown', () => {
                        ctx.invLongPressTriggered = false;
                        clearTimeout(ctx.invLongPressTimer);
                        ctx.invLongPressTimer = setTimeout(() => {
                            ctx.invLongPressTriggered = true;
                            ctx.showInvItemActions(el, area, idx);
                        }, 380);
                    });
                    el.addEventListener('contextmenu', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        ctx.showInvItemActions(el, area, idx);
                    });
                    const clearLP = () => clearTimeout(ctx.invLongPressTimer);
                    el.addEventListener('pointerup', clearLP);
                    el.addEventListener('pointerleave', clearLP);
                    el.addEventListener('pointercancel', clearLP);
                    el.addEventListener('click', (e) => {
                        e.stopPropagation();
                        if (ctx.invLongPressTriggered) { ctx.invLongPressTriggered = false; return; }
                        ctx.hideInvItemActions();
                        ctx.handleInvSlotTap(area, idx);
                    });
                };
                ctx.renderInvStorage = function renderInvStorage() {
                    if (!ctx.invStorageGrid) return;
                    ctx.invStorageGrid.innerHTML = '';
                    for (let i = 0; i < 27; i++) {
                        const entry = ctx.invStorage[i];
                        const def = entry ? ctx.BLOCK_TYPES[entry.id] : null;
                        const isSel = ctx.invSelectedSlot && ctx.invSelectedSlot.area === 'storage' && ctx.invSelectedSlot.idx === i;
                        const slot = document.createElement('button');
                        slot.type = 'button';
                        slot.className = `hotbar-slot aspect-square w-full rounded-md flex flex-col items-center justify-center relative ${isSel ? 'active ring-2 ring-yellow-300' : ''}`;
                        if (def) {
                            slot.innerHTML = `<img src="${def.icon}" alt="${def.name}" class="w-5 h-5 sm:w-6 sm:h-6 rounded-sm" style="image-rendering: pixelated;"><span class="absolute bottom-0 right-0.5 text-[8px] font-bold text-white drop-shadow">${entry.count}</span>`;
                        }
                        ctx.bindInvSlotEvents(slot, 'storage', i);
                        ctx.invStorageGrid.appendChild(slot);
                    }
                }
                ctx.setInvTab = (tab) => {
                    const isCreative = tab === 'creative';
                    ctx.invPanelSurvival?.classList.toggle('hidden', isCreative);
                    ctx.invPanelCreative?.classList.toggle('hidden', !isCreative);
                    ctx.invTabSurvival?.classList.toggle('opacity-75', isCreative);
                    ctx.invTabCreative?.classList.toggle('opacity-75', !isCreative);
                    ctx.invTabSurvival?.classList.toggle('border-yellow-400/70', !isCreative);
                    ctx.invTabCreative?.classList.toggle('border-yellow-400/70', isCreative);
                };
                ctx.invTabSurvival?.addEventListener('click', () => ctx.setInvTab('survival'));
                ctx.invTabCreative?.addEventListener('click', () => ctx.setInvTab('creative'));
                ctx.settingsModal = document.getElementById('settings-modal');
                ctx.girlsModal = document.getElementById('girls-modal');
                ctx.editorPanel = document.getElementById('editor-panel');

                ctx.closeAllModals = function closeAllModals() {
                    ctx.invModal.classList.add('hidden');
                    ctx.settingsModal.classList.add('hidden');
                    ctx.settingsModal.style.display = 'none';
                    if (ctx.brewModal) ctx.brewModal.classList.add('hidden');
                    if (ctx.grinderModal) ctx.grinderModal.classList.add('hidden');
                    if (ctx.girlsModal) ctx.girlsModal.classList.add('hidden');
                    if (typeof ctx.hideInvItemActions === 'function') ctx.hideInvItemActions();
                }

                ctx.openModal = function openModal(el) {
                    ctx.exitPointerLockSafe();
                    ctx.closeAllModals();
                    el.classList.remove('hidden');
                    if (el === ctx.settingsModal || el.style.display === 'none') el.style.display = 'flex';
                }

                ctx.editorGridHelper = null;
                ctx.openCharacterEditor = function openCharacterEditor() {
                    ctx.exitPointerLockSafe();
                    ctx.closeAllModals();
                    ctx.hideShoutBubble();
                    ctx.isEditorOpen = true;
                    ctx.editorPreviewYaw = ctx.player.yaw + Math.PI;
                    if (!ctx.editorGridHelper && typeof ctx.THREE !== 'undefined' && ctx.scene) {
                        ctx.editorGridHelper = new ctx.THREE.GridHelper(18, 18, 0x94a3b8, 0x475569);
                        ctx.scene.add(ctx.editorGridHelper);
                    }
                    if (ctx.editorGridHelper) {
                        ctx.editorGridHelper.position.set(ctx.player.pos.x, ctx.player.pos.y, ctx.player.pos.z);
                        ctx.editorGridHelper.visible = true;
                    }
                    if (ctx.scene) {
                        ctx.scene._savedBg = ctx.scene.background;
                        ctx.scene.background = new ctx.THREE.Color(0x222733);
                    }
                    if (typeof worldGroup !== 'undefined' && worldGroup) worldGroup.visible = false;
                    if (typeof ctx.entities !== 'undefined') ctx.entities.forEach((e) => { if (e.rig && e.rig.root) e.rig.root.visible = false; });
                    if (typeof ctx.heldBlockMesh !== 'undefined' && ctx.heldBlockMesh) ctx.heldBlockMesh.visible = false;
                    ['hud-top', 'hud-bottom', 'hotbar-wrap', 'touch-dpad', 'touch-actions', 'pc-controls-hint', 'crosshair'].forEach((id) => {
                        const el = document.getElementById(id);
                        if (el) el.style.display = 'none';
                    });
                    ctx.editorPanel.style.zIndex = '110';
                    ctx.editorPanel.classList.remove('hidden');
                    ctx.updateCameraVisibility();
                    ctx.updateMinigameHUDVisibility();
                }

                ctx.closeCharacterEditor = function closeCharacterEditor() {
                    if (!ctx.isEditorOpen) return;
                    ctx.isEditorOpen = false;
                    if (ctx.editorGridHelper) ctx.editorGridHelper.visible = false;
                    if (ctx.scene && ctx.scene._savedBg !== undefined) ctx.scene.background = ctx.scene._savedBg;
                    if (typeof worldGroup !== 'undefined' && worldGroup) worldGroup.visible = true;
                    if (typeof ctx.entities !== 'undefined') ctx.entities.forEach((e) => { if (e.rig && e.rig.root) e.rig.root.visible = !ctx.safeMode; });
                    ['hud-top', 'hud-bottom', 'hotbar-wrap', 'touch-dpad', 'touch-actions', 'pc-controls-hint', 'crosshair'].forEach((id) => {
                        const el = document.getElementById(id);
                        if (el) el.style.display = '';
                    });
                    if (typeof ctx.updateFirstPersonHeldBlock === 'function') ctx.updateFirstPersonHeldBlock();
                    ctx.editorPanel.classList.add('hidden');
                    ctx.updateCameraVisibility();
                    ctx.updateMinigameHUDVisibility();
                    if (typeof window.onEditorClosedFromMenu === 'function') window.onEditorClosedFromMenu();
                }

                window.openGirlsModal = () => ctx.openModal(ctx.girlsModal);
                window.openSettingsModal = () => ctx.openModal(ctx.settingsModal);
                window.openEditorModal = () => ctx.openCharacterEditor();
                window.clearSnowAction = () => ctx.clearSnowLayer();
                ctx.bindClick = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
                ctx.bindClick('btn-open-inv', (e) => { e.stopPropagation(); ctx.openModal(ctx.invModal); });
                ctx.bindClick('btn-close-inv', ctx.closeAllModals);
                ctx.bindClick('btn-open-settings', (e) => { e.stopPropagation(); ctx.openModal(ctx.settingsModal); });
                ctx.bindClick('btn-close-settings', ctx.closeAllModals);
                ctx.bindClick('btn-done-settings', ctx.closeAllModals);
                ctx.bindClick('btn-open-girls', (e) => { e.stopPropagation(); ctx.openModal(ctx.girlsModal); });
                ctx.bindClick('btn-close-girls', ctx.closeAllModals);
                ctx.bindClick('btn-done-girls', ctx.closeAllModals);
                ctx.bindClick('btn-open-editor', (e) => { e.stopPropagation(); ctx.openCharacterEditor(); });
                ctx.bindClick('btn-close-editor', ctx.closeCharacterEditor);

                ctx.invModal.onclick = (e) => { if (e.target === ctx.invModal) ctx.closeAllModals(); };
                ctx.settingsModal.onclick = (e) => { if (e.target === ctx.settingsModal) ctx.closeAllModals(); };
                ctx.girlsModal.onclick = (e) => { if (e.target === ctx.girlsModal) ctx.closeAllModals(); };

                ctx.renderHotbar = function renderHotbar() {
                    ctx.hotbarSlotsEl.innerHTML = '';
                    ctx.hotbar.forEach((itemId, idx) => {
                        const def = itemId ? ctx.BLOCK_TYPES[itemId] : null;
                        const slot = document.createElement('button');
                        slot.className = `hotbar-slot w-9 h-9 rounded-lg flex flex-col items-center justify-center relative ${idx === ctx.activeSlot ? 'active' : ''}`;
                        if (def) {
                            const cnt = itemId === 'snow_blaster' ? 1 : (ctx.hotbarCounts[idx] > 0 ? ctx.hotbarCounts[idx] : 64);
                            slot.innerHTML = `
                                <img src="${def.icon}" alt="${def.name}" class="w-6 h-6 rounded-sm" style="image-rendering: pixelated;">
                                <span class="absolute top-0 left-1 text-[8px] font-bold text-white/65">${idx + 1}</span>
                                <span class="absolute bottom-0 right-0.5 text-[8px] font-bold text-white drop-shadow">${cnt}</span>
                            `;
                        } else {
                            slot.innerHTML = `<span class="absolute top-0 left-1 text-[8px] font-bold text-white/40">${idx + 1}</span>`;
                        }
                        slot.onclick = (e) => {
                            e.stopPropagation();
                            ctx.activeSlot = idx;
                            ctx.renderHotbar();
                        };
                        ctx.hotbarSlotsEl.appendChild(slot);
                    });
                    if (ctx.invHotbarPreview) {
                        ctx.invHotbarPreview.innerHTML = '';
                        ctx.hotbar.forEach((itemId, idx) => {
                            const def = itemId ? ctx.BLOCK_TYPES[itemId] : null;
                            const isSel = ctx.invSelectedSlot && ctx.invSelectedSlot.area === 'hotbar' && ctx.invSelectedSlot.idx === idx;
                            const cnt = def ? (itemId === 'snow_blaster' ? 1 : (ctx.hotbarCounts[idx] > 0 ? ctx.hotbarCounts[idx] : 64)) : 0;
                            const slot = document.createElement('button');
                            slot.type = 'button';
                            slot.className = `hotbar-slot w-9 h-9 rounded-lg flex flex-col items-center justify-center relative ${idx === ctx.activeSlot ? 'active' : ''} ${isSel ? 'ring-2 ring-yellow-300' : ''}`;
                            if (def) {
                                slot.innerHTML = `<img src="${def.icon}" alt="${def.name}" class="w-6 h-6 rounded-sm" style="image-rendering: pixelated;"><span class="absolute top-0 left-1 text-[8px] font-bold text-white/65">${idx + 1}</span><span class="absolute bottom-0 right-0.5 text-[8px] font-bold text-white drop-shadow">${cnt}</span>`;
                            } else {
                                slot.innerHTML = `<span class="absolute top-0 left-1 text-[8px] font-bold text-white/40">${idx + 1}</span>`;
                            }
                            ctx.bindInvSlotEvents(slot, 'hotbar', idx);
                            ctx.invHotbarPreview.appendChild(slot);
                        });
                    }
                    ctx.renderInvStorage();
                    ctx.renderInvPlayerPreview();
                    ctx.updateFirstPersonHeldBlock();
                }

                ctx.renderInventory = function renderInventory() {
                    ctx.invGridEl.innerHTML = '';
                    Object.keys(ctx.BLOCK_TYPES).filter((itemId) => itemId !== 'herb_plant' && itemId !== 'white_powder' && itemId !== 'bedrock' && !ctx.BLOCK_TYPES[itemId]?.notInCreative).forEach((itemId) => {
                        const def = ctx.BLOCK_TYPES[itemId];
                        const btn = document.createElement('button');
                        btn.dataset.itemId = itemId;
                        btn.className = 'mc-btn p-2.5 rounded-xl flex flex-col items-center gap-1.5 text-center';
                        btn.innerHTML = `
                            <img src="${def.icon}" alt="${def.name}" class="w-9 h-9 rounded" style="image-rendering: pixelated;">
                            <span class="text-[11px] font-bold leading-tight">${def.name}</span>
                        `;
                        btn.onclick = () => {
                            ctx.hotbar[ctx.activeSlot] = itemId;
                            ctx.hotbarCounts[ctx.activeSlot] = itemId === 'snow_blaster' ? 1 : ctx.MAX_STACK;
                            window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Взят предмет из творческой вкладки', { item: itemId, slot: ctx.activeSlot + 1, count: ctx.hotbarCounts[ctx.activeSlot] });
                            ctx.renderHotbar();
                            ctx.closeAllModals();
                            ctx.showToast(`Выбрано: ${def.name}`);
                        };
                        ctx.invGridEl.appendChild(btn);
                    });
                    ['herb_plant', 'brewing_stand', 'white_powder'].forEach((itemId) => {
                        const def = ctx.BLOCK_TYPES[itemId];
                        const btn = document.createElement('button');
                        btn.dataset.itemId = itemId;
                        btn.className = 'mc-btn p-2.5 rounded-xl flex flex-col items-center gap-1.5 text-center';
                        btn.innerHTML = `<img src="${def.icon}" alt="${def.name}" class="w-9 h-9 rounded" style="image-rendering:pixelated"><span class="text-[11px] font-bold leading-tight">${def.name}${itemId === 'white_powder' ? ` (${ctx.herbBackpack.powder})` : ''}</span>`;
                        btn.onclick = () => {
                            if (itemId === 'white_powder' && ctx.herbBackpack.powder <= 0) { ctx.showToast('Сначала свари порошок на стойке.'); return; }
                            ctx.hotbar[ctx.activeSlot] = itemId;
                            ctx.hotbarCounts[ctx.activeSlot] = itemId === 'white_powder' ? Math.min(ctx.MAX_STACK, ctx.herbBackpack.powder) : ctx.MAX_STACK;
                            window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Взят особый предмет из творческой вкладки', { item: itemId, slot: ctx.activeSlot + 1, count: ctx.hotbarCounts[ctx.activeSlot] });
                            ctx.renderHotbar();
                            ctx.closeAllModals();
                            ctx.showToast(itemId === 'white_powder' ? `В рюкзаке порошка: ${ctx.herbBackpack.powder}` : `Выбрано: ${def.name}`);
                        };
                        ctx.invGridEl.appendChild(btn);
                    });
                }

                ctx.btnSilMale = document.getElementById('btn-sil-male');
                ctx.btnSilFemale = document.getElementById('btn-sil-female');

                ctx.updateEditorSilhouetteUI = function updateEditorSilhouetteUI() {
                    if (!ctx.btnSilMale || !ctx.btnSilFemale) return;
                    if (ctx.playerSkinConfig.silhouette === 'female') {
                        ctx.btnSilFemale.classList.add('border-pink-400', 'bg-pink-800/80');
                        ctx.btnSilMale.classList.remove('border-pink-400', 'bg-pink-800/80');
                    } else {
                        ctx.btnSilMale.classList.add('border-pink-400', 'bg-pink-800/80');
                        ctx.btnSilFemale.classList.remove('border-pink-400', 'bg-pink-800/80');
                    }
                }

                ctx.initCharacterEditorUI = function initCharacterEditorUI() {
                    const presetsEl = document.getElementById('editor-presets');
                    presetsEl.innerHTML = '';
                    const applyPresetSkin = (p) => {
                        delete ctx.playerSkinConfig.glbUrl;
                        delete ctx.playerSkinConfig.isHlapetenSkin;
                        Object.assign(ctx.playerSkinConfig, p);
                        ctx.rebuildPlayerRig();
                        ctx.updateEditorSilhouetteUI();
                        ctx.showToast(`Образ: ${p.name}`);
                    };
                    Object.keys(ctx.PRESETS).forEach((k) => {
                        const p = ctx.PRESETS[k];
                        const btn = document.createElement('button');
                        btn.className = 'mc-btn py-1.5 px-1.5 rounded-lg text-[10px] font-bold truncate';
                        btn.textContent = p.name;
                        btn.onclick = () => applyPresetSkin(p);
                        presetsEl.appendChild(btn);
                    });
                    let hasBossSkin = false;
                    try { hasBossSkin = localStorage.getItem('pilaksasa_boss_skin_unlocked_v1') === '1'; } catch (_) {}
                    if (hasBossSkin) {
                        const bBtn = document.createElement('button');
                        bBtn.className = 'mc-btn py-1.5 px-1.5 rounded-lg text-[10px] font-bold truncate border border-rose-400/70 text-rose-200';
                        bBtn.textContent = '🏆 Хлэпэтэн';
                        bBtn.onclick = () => applyPresetSkin({
                            name: 'Хлэпэтэн',
                            silhouette: 'male',
                            outfit: 'suit',
                            skinColor: '#7c533e',
                            hairColor: '#1f2937',
                            eyeColor: '#dc2626',
                            shirtColor: '#e2e8f0',
                            pantsColor: '#111827',
                            hairStyle: 'short',
                            glbUrl: 'models/hlapeten.glb?v=2',
                            isHlapetenSkin: true
                        });
                        presetsEl.appendChild(bBtn);
                    }

                    ctx.btnSilMale.onclick = () => {
                        ctx.playerSkinConfig.silhouette = 'male';
                        ctx.rebuildPlayerRig();
                        ctx.updateEditorSilhouetteUI();
                    };
                    ctx.btnSilFemale.onclick = () => {
                        ctx.playerSkinConfig.silhouette = 'female';
                        ctx.rebuildPlayerRig();
                        ctx.updateEditorSilhouetteUI();
                    };

                    const makeColorDots = (containerId, colors, prop) => {
                        const el = document.getElementById(containerId);
                        el.innerHTML = '';
                        colors.forEach((hex) => {
                            const dot = document.createElement('button');
                            dot.className = 'w-6 h-6 rounded-full border-2 border-white/50 shadow';
                            dot.style.backgroundColor = hex;
                            dot.onclick = () => {
                                ctx.playerSkinConfig[prop] = hex;
                                ctx.rebuildPlayerRig();
                            };
                            el.appendChild(dot);
                        });
                    };

                    makeColorDots('editor-skin-colors', ['#4b2e1b', '#7c4a2d', '#c68642', '#f5cfa8', '#ffe4d6', '#ffebe2'], 'skin');
                    makeColorDots('editor-hair-colors', ['#18181b', '#7f1d1d', '#facc15', '#22d3ee', '#f472b6', '#60a5fa', '#ea580c', '#f8fafc'], 'hairColor');
                    makeColorDots('editor-shirt-colors', ['#f8fafc', '#f97316', '#10b981', '#fbcfe8', '#e11d48', '#1e293b', '#dc2626', '#3b82f6'], 'shirtColor');
                    makeColorDots('editor-pants-colors', ['#1e293b', '#ea580c', '#be185d', '#0f172a', '#881337', '#334155', '#f8fafc'], 'pantsColor');
                    makeColorDots('editor-arm-colors', ['#f472b6', '#ec4899', '#38bdf8', '#facc15', '#4ade80', '#a855f7', '#4b2e1b'], 'armColor');

                    const makeChoiceBtns = (containerId, items, prop) => {
                        const el = document.getElementById(containerId);
                        el.innerHTML = '';
                        items.forEach(([val, label]) => {
                            const b = document.createElement('button');
                            b.className = 'mc-btn py-1.5 px-1 rounded-lg text-[10px] font-bold';
                            b.textContent = label;
                            b.onclick = () => {
                                ctx.playerSkinConfig[prop] = val;
                                ctx.rebuildPlayerRig();
                            };
                            el.appendChild(b);
                        });
                    };

                    makeChoiceBtns('editor-hair-styles', [
                        ['bald', 'Лысый'],
                        ['spiky', 'Шипы'],
                        ['twintails', 'Хвостики'],
                        ['long', 'Длинные'],
                        ['bob', 'Каре']
                    ], 'hairStyle');

                    makeChoiceBtns('editor-eye-styles', [
                        ['classic', 'Классика'],
                        ['anime', 'Аниме-глаза']
                    ], 'eyeStyle');

                    makeChoiceBtns('editor-accessories', [
                        ['none', 'Нет'],
                        ['beard', 'Бородка'],
                        ['headband', 'Повязка'],
                        ['cat_ears', 'Ушки'],
                        ['ribbon', 'Бантик'],
                        ['blindfold', 'Маска']
                    ], 'accessory');

                    makeChoiceBtns('editor-outfit-styles', [
                        ['tshirt', 'Футболка'],
                        ['sailor', 'Матроска'],
                        ['swimsuit', '🏖️ Купальник'],
                        ['haori', 'Хаори'],
                        ['dress', 'Платье'],
                        ['sport', 'Спорт']
                    ], 'outfit');
                }
    }
}
