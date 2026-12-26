/**
 * =============================================================================
 * МЕНЕДЖЕР ЭФФЕКТОВ, ЗВУКОВ И УВЕДОМЛЕНИЙ (EffectsManager)
 * =============================================================================
 * Отвечает за объект игрока, тосты, облачка крика, проигрывание аудио, конфетти и генерацию/очистку снежного покрова.
 * =============================================================================
 */

export class EffectsManager {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.player = {
                    pos: new ctx.THREE.Vector3(0, 3.5, 0),
                    vel: new ctx.THREE.Vector3(0, 0, 0),
                    yaw: 0,
                    pitch: -0.08,
                    onGround: false,
                    stepPhase: 0
                };

                ctx.toastBanner = document.getElementById('toast-banner');
                ctx.toastText = document.getElementById('toast-text');
                ctx.toastTimer = null;

                ctx.showToast = function showToast(msg) {
                    if (!ctx.toastText || !ctx.toastBanner) return;
                    ctx.toastText.textContent = msg;
                    ctx.toastBanner.style.opacity = '1';
                    if (ctx.toastTimer) clearTimeout(ctx.toastTimer);
                    ctx.toastTimer = setTimeout(() => {
                        ctx.toastBanner.style.opacity = '0';
                    }, 1800);
                }
                window.showGameToast = ctx.showToast;

                ctx.shoutBubble = document.getElementById('shout-bubble');
                ctx.shoutBubbleText = document.getElementById('shout-bubble-text');
                ctx.shoutPhrasesInput = document.getElementById('input-shout-phrases');

                ctx.hideShoutBubble = function hideShoutBubble() {
                    ctx.shoutTimeLeft = 0;
                    if (ctx.shoutBubble) {
                        ctx.shoutBubble.style.opacity = '0';
                        ctx.shoutBubble.style.display = 'none';
                    }
                    if (ctx.carriedEntity && ctx.carriedEntity.rig && ctx.carriedEntity.rig.setMouthShouting) {
                        ctx.carriedEntity.rig.setMouthShouting(false);
                    }
                }

                if (ctx.shoutBubble) {
                    ctx.shoutBubble.onclick = (e) => {
                        e.stopPropagation();
                        ctx.hideShoutBubble();
                    };
                }

                ctx.triggerCharacterShout = function triggerCharacterShout() {
                    if (!ctx.carriedEntity) {
                        ctx.hideShoutBubble();
                        return;
                    }
                    const raw = (ctx.shoutPhrasesInput ? ctx.shoutPhrasesInput.value : '').trim();
                    const lines = raw.split('\n').map((s) => s.trim()).filter(Boolean);
                    const phrase = lines.length > 0
                        ? lines[Math.floor(Math.random() * lines.length)]
                        : 'Урааа! Снежный покров стелется! ❄️';
                    const speaker = ctx.carriedEntity.name || 'Персонаж';
                    ctx.shoutBubbleText.textContent = `${speaker}: «${phrase}»`;
                    ctx.shoutTimeLeft = 2.4;
                    ctx.shoutBubble.style.display = 'block';
                    ctx.shoutBubble.style.opacity = '1';
                    if (ctx.carriedEntity.rig && ctx.carriedEntity.rig.setMouthShouting) {
                        ctx.carriedEntity.rig.setMouthShouting(true);
                    }
                    if (typeof ctx.mpBroadcast === 'function' && ctx.mp && ctx.mp.connected) {
                        ctx.mpBroadcast({ type: 'shout', netId: ctx.carriedEntity.netId, text: ctx.shoutBubbleText.textContent });
                    }
                    ctx.playShoutSound2();
                }

                ctx.confettiGeo = new ctx.THREE.BoxGeometry(0.08, 0.08, 0.03);
                ctx.confettiMat = new ctx.THREE.MeshBasicMaterial({ color: 0xffffff });

                ctx.SHAKE_AUDIO_URLS = [
 
					
                 
					'sounds/clip_007.mp3',
					'sounds/clip_009.mp3',
					'sounds/clip_007.mp3',
					'sounds/clip_009.mp3',
					'sounds/clip_007.mp3',
					'sounds/clip_009.mp3',
					'sounds/clip_007.mp3',
					'sounds/clip_009.mp3',
					'sounds/sound2.mp3',
					

					

					
					
				
					
                ];
                ctx.audioCache = new Map();
                ctx.playAudioAt = function playAudioAt(url, vol = 0.7, broadcastNet = true) {
                    if (!url || window._soundMuted) return;
                    try {
                        let base = ctx.audioCache.get(url);
                        if (!base) {
                            base = new Audio(url);
                            base.preload = 'auto';
                            ctx.audioCache.set(url, base);
                        }
                        const a = base.cloneNode();
                        a.volume = Math.max(0, Math.min(1, vol));
                        a.play().catch(() => {});
                    } catch (e) {}
                    if (broadcastNet && typeof ctx.mpBroadcast === 'function' && ctx.mp && ctx.mp.connected) {
                        ctx.mpBroadcast({ type: 'sound', url, x: ctx.player.pos.x, y: ctx.player.pos.y, z: ctx.player.pos.z });
                    }
                }
                ctx.playRandomShakeAudio = function playRandomShakeAudio() {
                    const cycleUrls = ctx.SHAKE_AUDIO_URLS.filter((u) => !String(u).toLowerCase().includes('sound2'));
                    if (!cycleUrls.length) return;
                    const url = cycleUrls[Math.floor(Math.random() * cycleUrls.length)];
                    ctx.playAudioAt(url, 0.7, true);
                }
                ctx.playShoutSound2 = function playShoutSound2() {
                    if (Math.random() >= 0.7) return;
                    const s2Urls = ctx.SHAKE_AUDIO_URLS.filter((u) => String(u).toLowerCase().includes('sound2'));
                    if (!s2Urls.length) return;
                    const url = s2Urls[Math.floor(Math.random() * s2Urls.length)];
                    ctx.playAudioAt(url, 0.75, true);
                }
                ctx.spawnConfettiBurst = function spawnConfettiBurst(count = 18, originOverride = null, fromNet = false, yawOverride = null) {
                    const origin = originOverride ? originOverride.clone() : new ctx.THREE.Vector3(ctx.player.pos.x, ctx.player.pos.y + 1.0, ctx.player.pos.z);
                    if (!originOverride && ctx.playerRig && ctx.playerRig.thirdArmTip) {
                        ctx.playerRig.thirdArmTip.getWorldPosition(origin);
                    }
                    const yawUse = typeof yawOverride === 'number' ? yawOverride : ctx.player.yaw;
                    if (!fromNet && typeof ctx.mpBroadcast === 'function' && ctx.mp && ctx.mp.connected) {
                        ctx.mpBroadcast({ type: 'confetti', x: origin.x, y: origin.y, z: origin.z, count, yaw: yawUse });
                    }
                    for (let i = 0; i < count; i++) {
                        const m = new ctx.THREE.Mesh(ctx.confettiGeo, ctx.confettiMat);
                        m.position.copy(origin);
                        ctx.scene.add(m);
                        const fwdX = -Math.sin(yawUse);
                        const fwdZ = -Math.cos(yawUse);
                        const spread = (Math.random() - 0.5) * 0.14;
                        const spd = 7.5 + Math.random() * 4.0;
                        ctx.confettiParticles.push({
                            mesh: m,
                            vel: new ctx.THREE.Vector3((fwdX + spread) * spd, 2.2 + Math.random() * 1.4, (fwdZ + spread) * spd),
                            life: 2.2 + Math.random() * 0.8
                        });
                    }
                    const cx = Math.round(origin.x);
                    const cz = Math.round(origin.z);
                    for (let dx = -1; dx <= 1; dx++) {
                        for (let dz = -1; dz <= 1; dz++) {
                            if (Math.random() < 0.72) {
                                const sx = cx + dx;
                                const sz = cz + dz;
                                if (ctx.worldMap.has(ctx.keyOf(sx, 3, sz)) && !ctx.worldMap.has(ctx.keyOf(sx, 4, sz))) {
                                    ctx.setBlockData(sx, 4, sz, 'snow');
                                }
                            }
                        }
                    }
                }

                ctx.spawnHeavySnowInFront = function spawnHeavySnowInFront(maxDist = 10, halfWidth = 5) {
                    const fwdX = -Math.sin(ctx.player.yaw);
                    const fwdZ = -Math.cos(ctx.player.yaw);
                    const rightX = Math.cos(ctx.player.yaw);
                    const rightZ = -Math.sin(ctx.player.yaw);
                    const seen = new Set();
                    for (let d = 1; d <= maxDist; d += 0.75) {
                        for (let s = -halfWidth; s <= halfWidth; s += 0.75) {
                            const sx = Math.round(ctx.player.pos.x + fwdX * d + rightX * s);
                            const sz = Math.round(ctx.player.pos.z + fwdZ * d + rightZ * s);
                            const k2 = `${sx},${sz}`;
                            if (seen.has(k2)) continue;
                            seen.add(k2);
                            for (let y = 24; y >= 1; y--) {
                                const t = ctx.worldMap.get(ctx.keyOf(sx, y, sz));
                                if (t && t !== 'snow') {
                                    if (!ctx.worldMap.has(ctx.keyOf(sx, y + 1, sz))) {
                                        ctx.setBlockData(sx, y + 1, sz, 'snow');
                                    }
                                    break;
                                }
                            }
                        }
                    }
                }

                ctx.clearSnowLayer = function clearSnowLayer() {
                    let removed = 0;
                    ctx.worldMap.forEach((type, k) => {
                        if (type === 'snow') {
                            ctx.worldMap.delete(k);
                            ctx.unindexWorldBlockKey(k);
                            removed++;
                        }
                    });
                    if (removed > 0) ctx.worldDirty = true;
                    ctx.showToast(`🧹 Убран снежный покров (${removed} шт.)`);
                }

                ctx.btnClearSnow = document.getElementById('btn-clear-snow');
                if (ctx.btnClearSnow) ctx.btnClearSnow.onclick = ctx.clearSnowLayer;
                ctx.btnQuickClearSnow = document.getElementById('btn-quick-clear-snow');
                if (ctx.btnQuickClearSnow) ctx.btnQuickClearSnow.onclick = (e) => { e.stopPropagation(); ctx.clearSnowLayer(); };
    }
}
