/**
 * =============================================================================
 * ВЗАИМОДЕЙСТВИЕ С ВОКСЕЛЯМИ (РЕЙКАСТ) (VoxelInteraction)
 * =============================================================================
 * Отвечает за луч прицела (raycastVoxel), анимацию взмаха руки, ломание/установку блоков и спавн из яиц.
 * =============================================================================
 */

export class VoxelInteraction {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.raycastVoxel = ctx.createVoxelRaycaster({ THREE: ctx.THREE, player: ctx.player, worldMap: ctx.worldMap, keyOf: ctx.keyOf, isWorldReady: () => ctx.worldReady });

                ctx.triggerArmSwing = function triggerArmSwing() {
                    ctx.armSwingTimer = 0.24;
                }

                ctx.handleBreakAction = function handleBreakAction() {
                    ctx.triggerArmSwing();
                    const eye = new ctx.THREE.Vector3(ctx.player.pos.x, ctx.player.pos.y + 1.4, ctx.player.pos.z);
                    const dir = new ctx.THREE.Vector3(0, 0, -1).applyEuler(new ctx.THREE.Euler(ctx.player.pitch, ctx.player.yaw, 0, 'YXZ')).normalize();
                    for (let i = 0; i < ctx.entities.length; i++) {
                        const ent = ctx.entities[i];
                        if (ent.kind === 'anime' && ent.rig && ent.rig.root) {
                            const isHeldEnt = (ent === ctx.carriedEntity || ent === ctx.coShakingEntity);
                            const targetScale = ctx.girlsConfig.getTargetScale(ent, isHeldEnt);
                            if (Math.abs(ent.rig.root.scale.x - targetScale) > 0.001) {
                                ent.rig.root.scale.x = targetScale;
                                ent.rig.root.scale.y = targetScale;
                                ent.rig.root.scale.z = targetScale;
                            }
                        }
                        if (ent === ctx.carriedEntity) continue;
                        const toEnt = ent.pos.clone().add(new ctx.THREE.Vector3(0, 0.9, 0)).sub(eye);
                        const dist = toEnt.length();
                        if (dist < 3.6 && toEnt.normalize().dot(dir) > 0.88) {
                            ctx.showToast(`👋 ${ent.name}: Привет! Нажми «🤲 Взять» (F)!`);
                            return;
                        }
                    }

                    const hit = ctx.raycastVoxel(5.5);
                    if (hit && hit.by > -27 && hit.type !== 'bedrock' && !(ctx.BLOCK_TYPES[hit.type] && ctx.BLOCK_TYPES[hit.type].unbreakable)) {
                        const brokenType = hit.type;
                        if (brokenType === 'gold_ore') {
                            ctx.removeBlockData(hit.bx, hit.by, hit.bz);
                            ctx.showToast('🧨 Золотую руду можно добыть только взрывом динамита!');
                            return;
                        }
                        ctx.removeBlockData(hit.bx, hit.by, hit.bz);
                        if (brokenType === 'herb_sprout_1' || brokenType === 'herb_sprout_2') {
                            ctx.addItemToInventory?.('herb_seed', 1);
                            ctx.showToast('Собрано семя лунной травы.');
                        } else if (brokenType && ctx.BLOCK_TYPES[brokenType] && typeof ctx.addItemToInventory === 'function') {
                            ctx.addItemToInventory(brokenType, 1);
                            if (brokenType === 'herb_plant') {
                                ctx.addItemToInventory('herb_seed', Math.random() < 0.45 ? 2 : 1);
                                ctx.showToast('Собрана лунная трава и семена!');
                            }
                        }
                    }
                }

                ctx.handlePlaceAction = function handlePlaceAction() {
                    ctx.triggerArmSwing();
                    const itemId = ctx.hotbar[ctx.activeSlot];
                    if (!itemId) {
                        window.gameLogTag?.('warn', 'ИНВЕНТАРЬ', 'Попытка поставить из пустого слота', { slot: ctx.activeSlot + 1 });
                        return;
                    }
                    if (!(ctx.hotbarCounts[ctx.activeSlot] > 0)) ctx.hotbarCounts[ctx.activeSlot] = 64;
                    const def = ctx.BLOCK_TYPES[itemId];
                    const hit = ctx.raycastVoxel(5.5);

                    const consumeActiveSlot = () => {
                        ctx.hotbarCounts[ctx.activeSlot] = Math.max(0, (ctx.hotbarCounts[ctx.activeSlot] || 1) - 1);
                        if (ctx.hotbarCounts[ctx.activeSlot] <= 0) {
                            ctx.hotbar[ctx.activeSlot] = null;
                            window.gameLogTag?.('warn', 'ИНВЕНТАРЬ', 'Стек закончился — слот очищен', { item: itemId, slot: ctx.activeSlot + 1 });
                            ctx.showToast('Предметы закончились — возьмите из вкладки «Творчество»');
                        }
                        ctx.renderHotbar();
                    };

                    if (itemId === 'snow_blaster') {
                        if (typeof window.fireSnowBlaster === 'function') window.fireSnowBlaster();
                        return;
                    }
                    if (itemId === 'burger_launcher') {
                        if ((ctx.hotbarCounts[ctx.activeSlot] || 0) <= 0) return;
                        ctx.hotbarCounts[ctx.activeSlot] = Math.max(0, (ctx.hotbarCounts[ctx.activeSlot] || 0) - 1);
                        if (ctx.hotbarCounts[ctx.activeSlot] <= 0) {
                            ctx.hotbar[ctx.activeSlot] = null;
                            ctx.showToast('🍔 Бургеромёт разряжен!');
                        }
                        ctx.renderHotbar();
                        if (typeof ctx.updateFirstPersonHeldBlock === 'function') ctx.updateFirstPersonHeldBlock();
                        if (typeof window._spawnBurgerRocket === 'function') window._spawnBurgerRocket();
                        return;
                    }
                    if (itemId === 'white_powder') {
                        ctx.drinkWhitePowder();
                        return;
                    }
                    if (itemId === 'herb_plant' || itemId === 'brewing_stand' || itemId === 'grinder') {
                        if (hit) {
                            ctx.setBlockData(hit.px, hit.py, hit.pz, itemId);
                            consumeActiveSlot();
                        }
                        return;
                    }
                    if (itemId === 'herb_seed') {
                        if (!hit) return;
                        if (hit.type === 'grow_soil') {
                            ctx.showToast('❄️ Сначала полей почву из снегомёта!');
                            return;
                        }
                        if (hit.type !== 'wet_grow_soil') {
                            ctx.showToast('🌱 Семя можно посадить только на увлажнённую Спец. почву!');
                            return;
                        }
                        if (ctx.worldMap.get(ctx.keyOf(hit.bx, hit.by + 1, hit.bz))) return;
                        let hasLamp = false;
                        for (let dx = -4; dx <= 4 && !hasLamp; dx++) {
                            for (let dz = -4; dz <= 4 && !hasLamp; dz++) {
                                for (let dy = -1; dy <= 6; dy++) {
                                    if (ctx.worldMap.get(ctx.keyOf(hit.bx + dx, hit.by + 1 + dy, hit.bz + dz)) === 'grow_lamp') {
                                        hasLamp = true;
                                        break;
                                    }
                                }
                            }
                        }
                        if (!hasLamp) {
                            ctx.showToast('💡 Поставь сверху/рядом Фитолампу для роста!');
                            return;
                        }
                        ctx.setBlockData(hit.bx, hit.by + 1, hit.bz, 'herb_sprout_1');
                        if (!ctx.growingHerbs) ctx.growingHerbs = new Map();
                        ctx.growingHerbs.set(ctx.keyOf(hit.bx, hit.by + 1, hit.bz), {
                            x: hit.bx, y: hit.by + 1, z: hit.bz,
                            plantedAt: performance.now(),
                            stage: 1
                        });
                        consumeActiveSlot();
                        ctx.showToast('🌱 Семя посажено! Скоро вырастет трава.');
                        return;
                    }

                    if (def && def.isSpawnEgg) {
                        const sx = hit ? hit.px : Math.round(ctx.player.pos.x - Math.sin(ctx.player.yaw) * 2);
                        const sz = hit ? hit.pz : Math.round(ctx.player.pos.z - Math.cos(ctx.player.yaw) * 2);
                        if (def.spawnPreset) {
                            const spawned = ctx.spawnAnimeCharacter(def.spawnPreset, sx, sz);
                            if (spawned) { spawned.netId = 'spawn-' + Date.now() + '-' + Math.floor(Math.random()*9999); ctx.mpBroadcast({type:'spawn', entity: ctx.serializeEntity(spawned)}); }
                            ctx.showToast('🥚 Появилась ' + (spawned ? spawned.name : 'девочка') + '!');
                        } else {
                            ctx.spawnSheep(sx, sz);
                            const spawned = ctx.entities[ctx.entities.length - 1];
                            spawned.netId = 'spawn-' + Date.now() + '-' + Math.floor(Math.random()*9999);
                            ctx.mpBroadcast({type:'spawn', entity: ctx.serializeEntity(spawned)});
                            ctx.showToast('🐑 Появилась новая овечка!');
                        }
                        consumeActiveSlot();
                        return;
                    }

                    if (hit) {
                        const hitBlockType = ctx.worldMap.get(ctx.keyOf(hit.bx, hit.by, hit.bz));
                        let tx = hit.px, ty = hit.py, tz = hit.pz;
                        if (hitBlockType === 'snow' && itemId !== 'snow') {
                            tx = hit.bx; ty = hit.by; tz = hit.bz;
                        }
                        const tk = ctx.keyOf(tx, ty, tz);
                        if (ctx.worldMap.get(tk) === 'snow' && itemId !== 'snow') {
                            ctx.removeBlockData(tx, ty, tz);
                        }
                        const rotSteps = ((Math.round(ctx.player.yaw / (Math.PI * 0.5)) % 4) + 4) % 4;
                        if (ctx.blockRotations) ctx.blockRotations.set(tk, rotSteps);
                        ctx.setBlockData(tx, ty, tz, itemId);
                        if (ctx.mp && ctx.mp.connected && rotSteps) ctx.mpBroadcast({ type: 'blockMeta', key: tk, rot: rotSteps });
                        consumeActiveSlot();
                    }
                }
    }
}
