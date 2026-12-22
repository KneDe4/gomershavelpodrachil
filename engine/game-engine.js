import { createSoftware3DShim } from './software-renderer.js';
import { FEMALE_BODY_PARTS_CFG, PRESETS, FEMALE_BODY_JSON, CUSTOM_BODY_JSON, CUSTOM_CHARACTER_JSON } from './character-data.js';
import { createVoxelRaycaster } from './voxel-raycast.js';
import { createBlockIndex } from './block-index.js';

export function initializeGameEngine() {
window.FEMALE_BODY_JSON = FEMALE_BODY_JSON;
window.CUSTOM_BODY_JSON = CUSTOM_BODY_JSON;
window.CUSTOM_CHARACTER_JSON = CUSTOM_CHARACTER_JSON;
(function () {
            const loadingScreen = document.getElementById('loading-screen');
            const engineBadge = document.getElementById('engine-badge');

            function hideLoadingScreen() {
                if (!loadingScreen || loadingScreen.style.display === 'none') return;
                loadingScreen.style.opacity = '0';
                loadingScreen.style.pointerEvents = 'none';
                setTimeout(() => {
                    loadingScreen.style.display = 'none';
                }, 180);
            }

            // Жёсткий аварийный таймер: экран загрузки НИКОГДА не висит дольше 400 мс
            setTimeout(hideLoadingScreen, 400);

            // =====================================================================
            // ВСТРОЕННЫЙ 3D SOFTWARE CANVAS-РЕНДЕРЕР (СТАРТУЕТ ЗА < 50 МС БЕЗ CDN)
            // =====================================================================


            if (!window.THREE) {
                window.THREE = createSoftware3DShim();
            }

            // =====================================================================
            // ОСНОВНАЯ ФУНКЦИЯ СБОРКИ 3D-СЦЕНЫ И ИГРОВОГО МИРА
            // =====================================================================
            let activeAnimFrameId = null;

            function startGameEngine() {
                const myEngineId = (window._engineInstanceId = (window._engineInstanceId || 0) + 1);
                if (window._activeAnimFrameId) {
                    cancelAnimationFrame(window._activeAnimFrameId);
                    window._activeAnimFrameId = 0;
                }
                if (activeAnimFrameId !== null) {
                    cancelAnimationFrame(activeAnimFrameId);
                    activeAnimFrameId = null;
                }

                // Создаём свежий canvas при переключении контекста (2D -> WebGL)
                const oldCanvas = document.getElementById('game-canvas');
                const canvas = document.createElement('canvas');
                canvas.id = 'game-canvas';
                oldCanvas.parentNode.replaceChild(canvas, oldCanvas);

                const isWebGLMode = !window.THREE.isSoftwareShim;
                if (engineBadge) {
                    engineBadge.textContent = isWebGLMode ? 'WebGL' : '3D-Lite';
                }

                // Состояние игры
                let worldDirty = true;
                let worldReady = false;
                let blockSceneRebuildScheduled = false;
                const blockInstanceMap = new Map();
                const dynamicBlockMeshes = new Map();
                const _zeroMat4 = new THREE.Matrix4();
                _zeroMat4.makeScale(0, 0, 0);
                let animeBustScale = 0.90;
                let animeBustX = 0.00;
                let animeBustY = 0.03;
                let animeBustZ = -0.02;
                let animeWaistScale = 0.72;
                let animeButtScale = 1.20;
                let animeButtX = 0.00;
                let animeButtY = 0.00;
                let animeButtZ = 0.07;
                let animeBustJiggleMult = 0.70;
                let animeButtJiggleMult = 0.30;
                let animeBustDeformMode = 'classic';
                let animeButtDeformMode = 'dent';
                let buttDeformTrigger = 0.18;
                let buttDeformStrength = 0.55;
                let buttDeformRadius = 0.06;
                let buttDeformWrap = 2.50;
                let udTriggerOffY = 0.41;
                let udTriggerOffZ = -0.24;
                let udTriggerRadius = 0.20;
                let udTriggerAngleDeg = -34;
                let udTriggerVisible = false;
                window._calcBustScale = (b, bj, sideSign) => {
                    const mode = animeBustDeformMode || 'classic';
                    const t = performance.now() * 0.014;
                    if (mode === 'bounce') {
                        const up = Math.abs(bj);
                        return [b * (1 + up * 0.14), b * (1 - up * 0.30 + bj * 0.22), b * (1 + up * 0.28)];
                    }
                    if (mode === 'wave') {
                        const w = bj * sideSign;
                        return [b * (1 + w * 0.32), b * (1 - Math.abs(bj) * 0.18), b * (1 - w * 0.28 + Math.sin(t + sideSign) * 0.03 * Math.abs(bj))];
                    }
                    if (mode === 'soft') {
                        const s1 = Math.sin(t) * 0.06 * Math.abs(bj) + bj * 0.32;
                        const s2 = Math.cos(t * 1.15) * 0.05 * Math.abs(bj) - bj * 0.24;
                        return [b * (1 + s1 * 0.45), b * (1 + s2), b * (1 + s1)];
                    }
                    if (mode === 'squash') {
                        return [b * (1 + Math.abs(bj) * 0.30), b * (1 - bj * 0.48), b * (1 + bj * 0.52)];
                    }
                    // classic
                    return [b, b * (1 - bj * 0.28), b * (1 + bj * 0.28)];
                };
                let heldGirlScale = 1.20;
                let autoJump = false;
                let safeMode = false;
                const btnSafeMode = document.getElementById('btn-safe-mode');
                function applySafeMode() {
                    if (playerRig && playerRig.thirdArmPivot) playerRig.thirdArmPivot.visible = !safeMode && thirdArmVisible;
                    const grabBtnEl = document.getElementById('btn-grab-sheep');
                    const rotBtnEl = document.getElementById('btn-rotate-held');
                    const fbBtnEl = document.getElementById('btn-shake-fb');
                    const udBtnEl = document.getElementById('btn-shake-ud');
                    const ud2BtnEl = document.getElementById('btn-shake-ud2');
                    const patBtnEl = document.getElementById('btn-pat-k');
                    const strokeBtnEl = document.getElementById('btn-stroke-arm');
                    if (strokeBtnEl) strokeBtnEl.style.display = !safeMode ? '' : 'none';
                    if (safeMode && strokeArmMode) {
                        strokeArmMode = false;
                        updateStrokeArmUI();
                    }
                    const isHolding = !!(carriedEntity || coShakingEntity);
                    let nearEntity = false;
                    if (!isHolding) {
                        for (let i = 0; i < entities.length; i++) {
                            if (!safeMode && entities[i].pos.distanceTo(player.pos) < 4.4) { nearEntity = true; break; }
                        }
                    }
                    if (grabBtnEl) grabBtnEl.style.display = (isHolding || nearEntity) ? '' : 'none';
                    [rotBtnEl, fbBtnEl, udBtnEl, ud2BtnEl, patBtnEl].forEach((b) => { if (b) b.style.display = isHolding ? '' : 'none'; });
                    mp.remotes.forEach((rec) => {
                        if (rec.rig && rec.rig.thirdArmPivot) rec.rig.thirdArmPivot.visible = !safeMode;
                    });
                    entities.forEach((e) => {
                        if (e.kind === 'anime' && e.rig && e.rig.root) e.rig.root.visible = !safeMode;
                    });
                    if (btnSafeMode) btnSafeMode.style.background = safeMode ? '#059669' : '';
                }
                window.toggleSafeMode = () => {
                    safeMode = !safeMode;
                    applySafeMode();
                    const hudBtn = document.getElementById('btn-safe-mode-hud');
                    if (hudBtn) hudBtn.style.background = safeMode ? '#059669' : '';
                    showToast(safeMode ? '🛡️ Сейф-мод включён' : '🛡️ Сейф-мод выключен');
                };
                if (btnSafeMode) btnSafeMode.onclick = window.toggleSafeMode;
                let debugLevitate = false;
                let debugLiftY = 0.8;
                let debugSpinSpeed = 0.0;
                let debugRotX = 0, debugRotY = 0, debugRotZ = 0;
                let trigX = 0.0, trigY = -0.06, trigZ = -0.15, trigRadius = 0.25;
                const trigDebugGeo = new THREE.SphereGeometry(0.08, 16, 12);
                const trigDebugMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.75 });
                const trigDebugMesh = new THREE.Mesh(trigDebugGeo, trigDebugMat);
                trigDebugMesh.visible = false;
                let cameraMode = 0;
                let carriedEntity = null;
                let coShakingEntity = null;
                let coShakeActive = false;
                let coShakeMode = 'none';
                let shakeMode = 'none';
                let shakeDuration = 0;
                let shakePhase = 0;
                let shakeSpeedMult = 1.0;
                let climaxState = { active: false, timer: 0, confettiTimer: 0 };
                let heldOffsetY = -0.60;
                let heldOffsetZ = 0.70;
                let heldRotDegX = 0;
                let heldRotDegY = 0;
                let heldRotDegZ = 0;
                let thirdArmOffsetY = -0.30;
                let thirdArmLength = 1.0;
                let thirdArmUdAngleDeg = 0;
                let thirdArmVisible = true;
                let strokeArmMode = false;
                let strokeArmPos = 0.5;
                let strokePhase = 0;
                let strokeClimaxTriggered = false;
                let strokeClimaxTimer = 0;
                function updateStrokeArmUI() {
                    const btn = document.getElementById('btn-stroke-arm');
                    const lbl = document.getElementById('stroke-arm-label');
                    if (btn) {
                        btn.style.background = strokeArmMode ? 'linear-gradient(180deg, rgba(236, 72, 153, 0.88) 0%, rgba(190, 24, 93, 0.94) 100%)' : '';
                        btn.style.borderColor = strokeArmMode ? '#f9a8d4' : '';
                    }
                    if (lbl) lbl.textContent = strokeArmMode ? 'Глажу' : 'Гладить';
                }
                function toggleStrokeArmMode(forceState) {
                    if (safeMode) {
                        strokeArmMode = false;
                        updateStrokeArmUI();
                        if (typeof updateMinigameHUDVisibility === 'function') updateMinigameHUDVisibility();
                        return;
                    }
                    strokeArmMode = typeof forceState === 'boolean' ? forceState : !strokeArmMode;
                    strokeClimaxTriggered = false;
                    strokeClimaxTimer = 0;
                    if (strokeArmMode) {
                        if (shakeMode === 'none') {
                            mgBoostMult = 1.0;
                            mgCombo = 1;
                            mgActiveBtnIndex = Math.floor(Math.random() * 3);
                        }
                        if (typeof mgSpeedBadge !== 'undefined' && mgSpeedBadge) mgSpeedBadge.textContent = `⚡${mgBoostMult.toFixed(1)}x`;
                        if (typeof mgComboBadge !== 'undefined' && mgComboBadge) mgComboBadge.textContent = `x${mgCombo}`;
                        showToast('🫳 Глажу 3-ю руку! Попадайте в ритм до 3.1x!');
                    } else {
                        if (shakeMode === 'none') mgBoostMult = 1.0;
                        showToast('🫳 Режим гладить выключен');
                    }
                    updateStrokeArmUI();
                    if (typeof updateMinigameHUDVisibility === 'function') updateMinigameHUDVisibility();
                }
                window.toggleStrokeArmMode = toggleStrokeArmMode;
                let isEditorOpen = false;
                let editorPreviewYaw = 0;
                let armSwingTimer = 0;
                let patTimer = 0;
                let patSide = 'right';
                let patHitPlayed = false;
                let cheekJiggleTimer = 0;
                let cheekJiggleSide = 'right';
                let bustJiggleTimer = 0;
                function playPatSound() {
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
                    if (typeof playRandomShakeAudio === 'function') playRandomShakeAudio();
                }
                function triggerPat() {
                    if (!carriedEntity && !coShakingEntity) return;
                    patTimer = 0.24;
                    patHitPlayed = false;
                    patSide = Math.random() < 0.5 ? 'left' : 'right';
                }
                window.triggerPat = triggerPat;
                let shoutTimeLeft = 0;
                let uiModePreference = 'auto';

                // Мини-игра ритм-тряски
                let mgCursorPos = 50;
                let mgCursorDir = 1;
                let mgCombo = 1;
                let mgScore = 0;
                let mgBoostMult = 1.0;
                let mgActiveBtnIndex = 1;

                const moveState = { forward: false, backward: false, left: false, right: false, jump: false };
                const entities = [];
                const registeredFemaleMeshes = [];
                const confettiParticles = [];

                // Автоопределение мобильного и слабого устройства + пресеты графики
                const isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
                const mobileGraphics = isTouchDevice || window.innerWidth < 768;
                const isWeakDevice = mobileGraphics && (
                    (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
                    (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
                    window.innerWidth <= 420
                );
                let savedQuality = null;
                try { savedQuality = localStorage.getItem('pilaksasa_quality'); } catch (_) {}
                const initialQuality = savedQuality || (isWeakDevice ? 'low' : (mobileGraphics ? 'medium' : 'high'));

                // Инициализация сцены, камеры и рендерера
                window.gameLogTag?.('info', 'МОДУЛЬ', 'Инициализация 3D-сцены, камеры и рендерера...');
                const scene = new THREE.Scene();
                scene.background = new THREE.Color(0x78c4ff);
                scene.fog = new THREE.Fog(0x78c4ff, initialQuality === 'low' ? 14 : (initialQuality === 'medium' ? 18 : 22), initialQuality === 'low' ? 36 : (initialQuality === 'medium' ? 44 : 54));
                window.gameLogTag?.('info', 'СЦЕНА', 'Создана сцена THREE.Scene с фоном и туманом', { fogNear: scene.fog.near, fogFar: scene.fog.far });

                const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, initialQuality === 'low' ? 58 : (initialQuality === 'medium' ? 76 : 100));
                window.gameLogTag?.('info', 'КАМЕРА', 'Создана PerspectiveCamera', { fov: 72, aspect: +(window.innerWidth / Math.max(1, window.innerHeight)).toFixed(2), near: 0.1, far: camera.far });
                const renderer = new THREE.WebGLRenderer({
                    canvas,
                    antialias: false,
                    powerPreference: 'high-performance',
                    failIfMajorPerformanceCaveat: false
                });
                const qualityPixelRatio = (q) => q === 'low' ? 1.25 : (q === 'medium' ? 1.5 : 1.75);
                renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualityPixelRatio(initialQuality)));
                renderer.setSize(window.innerWidth, window.innerHeight);
                if (window.gameLog) window.gameLog('info', 'Графика настроена', { device: mobileGraphics ? 'mobile' : 'desktop', quality: initialQuality, pixelRatio: renderer.getPixelRatio(), viewport: `${innerWidth}x${innerHeight}`, renderer: renderer.capabilities?.isWebGL2 ? 'WebGL2' : 'WebGL' });

                let resizeFrame = 0;
                window.onresize = () => {
                    cancelAnimationFrame(resizeFrame);
                    resizeFrame = requestAnimationFrame(() => {
                        camera.aspect = window.innerWidth / window.innerHeight;
                        camera.updateProjectionMatrix();
                        renderer.setSize(window.innerWidth, window.innerHeight);
                        if (window.gameLog) window.gameLog('debug', 'Размер экрана изменён', { width: innerWidth, height: innerHeight });
                    });
                };

                // Освещение (сбалансированный свет, чтобы тени были хорошо видны)
                const ambientLight = new THREE.AmbientLight(0xffffff, 0.18);
                const hemiLight = new THREE.HemisphereLight(0xcfe8ff, 0x2f3b1e, 0.24);
                const dirLight = new THREE.DirectionalLight(0xfff8e6, 1.05);
                window.gameLogTag?.('info', 'СВЕТ', 'Созданы источники света (Ambient, Hemisphere, Directional)');
                dirLight.position.set(16, 28, 12);
                const applyGraphicsQuality = (preset) => {
                    const q = (preset === 'low' || preset === 'medium' || preset === 'high') ? preset : (isWeakDevice ? 'low' : (mobileGraphics ? 'medium' : 'high'));
                    window._graphicsQuality = q;
                    try { localStorage.setItem('pilaksasa_quality', q); } catch (_) {}
                    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualityPixelRatio(q)));
                    if (scene.fog) {
                        scene.fog.near = q === 'low' ? 14 : (q === 'medium' ? 18 : 22);
                        scene.fog.far = q === 'low' ? 36 : (q === 'medium' ? 44 : 54);
                    }
                    camera.far = q === 'low' ? 58 : (q === 'medium' ? 76 : 100);
                    camera.updateProjectionMatrix();
                    const shadowsOn = q !== 'low';
                    dirLight.castShadow = shadowsOn;
                    if (renderer.shadowMap) {
                        renderer.shadowMap.enabled = shadowsOn;
                        renderer.shadowMap.type = (q === 'high' && THREE.PCFSoftShadowMap) ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
                    }
                    if (dirLight.shadow) {
                        const mapRes = q === 'high' ? 1024 : 512;
                        if (dirLight.shadow.mapSize.width !== mapRes) {
                            dirLight.shadow.mapSize.width = mapRes;
                            dirLight.shadow.mapSize.height = mapRes;
                            if (dirLight.shadow.map) { dirLight.shadow.map.dispose(); dirLight.shadow.map = null; }
                        }
                    }
                    renderer.setSize(window.innerWidth, window.innerHeight);
                };
                window.setGraphicsQuality = applyGraphicsQuality;
                dirLight.castShadow = initialQuality !== 'low';
                if (dirLight.shadow) {
                    const initMapRes = initialQuality === 'high' ? 1024 : 512;
                    dirLight.shadow.mapSize.width = initMapRes;
                    dirLight.shadow.mapSize.height = initMapRes;
                    dirLight.shadow.camera.near = 1;
                    dirLight.shadow.camera.far = 90;
                    const sBound = 32;
                    dirLight.shadow.camera.left = -sBound;
                    dirLight.shadow.camera.right = sBound;
                    dirLight.shadow.camera.top = sBound;
                    dirLight.shadow.camera.bottom = -sBound;
                    dirLight.shadow.bias = -0.0006;
                    dirLight.shadow.normalBias = 0.03;
                }
                if (renderer.shadowMap) {
                    renderer.shadowMap.enabled = initialQuality !== 'low';
                    renderer.shadowMap.type = (initialQuality === 'high' && THREE.PCFSoftShadowMap) ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
                }
                window._graphicsQuality = initialQuality;
                scene.add(ambientLight, hemiLight, dirLight);
                if (dirLight.target) scene.add(dirLight.target);

                // =================================================================
                // ПИКСЕЛЬНЫЕ ТЕКСТУРЫ И ТИПЫ БЛОКОВ / ХОТБАР
                // =================================================================
                function makePixelTexture(baseHex, accentHex, mode = 'noise') {
                    const c = document.createElement('canvas');
                    c.width = 16;
                    c.height = 16;
                    const ctx = c.getContext('2d');
                    ctx.fillStyle = baseHex;
                    ctx.fillRect(0, 0, 16, 16);
                    for (let y = 0; y < 16; y++) {
                        for (let x = 0; x < 16; x++) {
                            const h = ((x * 37 + y * 17) % 11);
                            if (mode === 'grass_side') {
                                if (y < 4 || (y === 4 && h % 2 === 0)) {
                                    ctx.fillStyle = '#4ade80';
                                    ctx.fillRect(x, y, 1, 1);
                                } else if (h < 3) {
                                    ctx.fillStyle = accentHex;
                                    ctx.fillRect(x, y, 1, 1);
                                }
                            } else if (mode === 'planks') {
                                if (y % 4 === 0) {
                                    ctx.fillStyle = accentHex;
                                    ctx.fillRect(x, y, 1, 1);
                                } else if (h < 2) {
                                    ctx.fillStyle = 'rgba(255,255,255,0.12)';
                                    ctx.fillRect(x, y, 1, 1);
                                }
                            } else if (h < 4) {
                                ctx.fillStyle = accentHex;
                                ctx.fillRect(x, y, 1, 1);
                            }
                        }
                    }
                    const tex = new THREE.CanvasTexture(c);
                    tex.magFilter = THREE.NearestFilter;
                    tex.minFilter = THREE.NearestFilter;
                                        return { tex, dataUrl: c.toDataURL() };
                }

                function createBlockMaterials(topHex, topAcc, sideHex, sideAcc, mode = 'noise') {
                    const top = makePixelTexture(topHex, topAcc, mode);
                    const side = makePixelTexture(sideHex, sideAcc, mode === 'grass_side' ? 'grass_side' : mode);
                    const matTop = new THREE.MeshLambertMaterial({ color: topHex, map: top.tex });
                    const matSide = new THREE.MeshLambertMaterial({ color: sideHex, map: side.tex });
                                        return {
                        materials: [matSide, matSide, matTop, matSide, matSide, matSide],
                        icon: top.dataUrl
                    };
                }

                const grassRes = createBlockMaterials('#4ade80', '#22c55e', '#854d0e', '#713f12', 'grass_side');
                const dirtRes = createBlockMaterials('#854d0e', '#713f12', '#854d0e', '#713f12');
                const stoneRes = createBlockMaterials('#94a3b8', '#64748b', '#94a3b8', '#64748b');
                const woodRes = createBlockMaterials('#a16207', '#713f12', '#78350f', '#451a03', 'planks');
                const planksRes = createBlockMaterials('#d97706', '#b45309', '#d97706', '#b45309', 'planks');
                const leavesRes = createBlockMaterials('#22c55e', '#15803d', '#22c55e', '#15803d');
                const pinkRes = createBlockMaterials('#f472b6', '#db2777', '#f472b6', '#db2777');
                const snowRes = createBlockMaterials('#ffffff', '#e0f2fe', '#f8fafc', '#bae6fd');
                function createCameraBlockMaterials() {
                    const makeTex = (drawFn) => {
                        const c = document.createElement('canvas');
                        c.width = 64;
                        c.height = 64;
                        const ctx = c.getContext('2d');
                        drawFn(ctx);
                        const tex = new THREE.CanvasTexture(c);
                        if (THREE.NearestFilter) { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; }
                        return tex;
                    };
                    // Лицевая сторона: объектив + блик + красный индикатор REC
                    const frontTex = makeTex((ctx) => {
                        ctx.fillStyle = '#334155'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#1e293b'; ctx.fillRect(4, 4, 56, 56);
                        ctx.fillStyle = '#475569'; ctx.fillRect(6, 6, 52, 4); ctx.fillRect(6, 54, 52, 4);
                        // Кольцо объектива
                        ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(32, 34, 19, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.arc(32, 34, 16, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(32, 34, 13, 0, Math.PI * 2); ctx.fill();
                        // Линза с отражением
                        const lg = ctx.createRadialGradient(28, 30, 2, 32, 34, 12);
                        lg.addColorStop(0, '#7dd3fc'); lg.addColorStop(0.45, '#0284c7'); lg.addColorStop(1, '#082f49');
                        ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(32, 34, 11, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(27, 29, 3.2, 0, Math.PI * 2); ctx.fill();
                        // Красный светодиод REC
                        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(50, 14, 4, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = '#fecaca'; ctx.beginPath(); ctx.arc(49, 13, 1.4, 0, Math.PI * 2); ctx.fill();
                    });
                    // Боковая сторона: корпус + прорези охлаждения
                    const sideTex = makeTex((ctx) => {
                        ctx.fillStyle = '#475569'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#334155'; ctx.fillRect(0, 0, 64, 8); ctx.fillRect(0, 56, 64, 8);
                        ctx.fillStyle = '#64748b'; ctx.fillRect(4, 12, 56, 4);
                        ctx.fillStyle = '#1e293b';
                        for (let i = 0; i < 4; i++) ctx.fillRect(14, 24 + i * 7, 28, 3);
                        ctx.fillStyle = '#ef4444'; ctx.fillRect(48, 18, 8, 5);
                        ctx.fillStyle = '#94a3b8'; ctx.fillRect(6, 48, 4, 4); ctx.fillRect(54, 48, 4, 4);
                    });
                    // Верх / низ: металл с заклёпками
                    const topTex = makeTex((ctx) => {
                        ctx.fillStyle = '#475569'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#334155'; ctx.fillRect(4, 4, 56, 56);
                        ctx.fillStyle = '#64748b'; ctx.fillRect(6, 6, 52, 52);
                        ctx.fillStyle = '#1e293b';
                        [[12,12],[52,12],[12,52],[52,52]].forEach(([x,y]) => { ctx.fillRect(x-2, y-2, 4, 4); });
                    });
                    // Задняя сторона: крепление и разъём
                    const backTex = makeTex((ctx) => {
                        ctx.fillStyle = '#334155'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#1e293b'; ctx.fillRect(16, 16, 32, 32);
                        ctx.fillStyle = '#475569'; ctx.fillRect(20, 20, 24, 24);
                        ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(32, 32, 7, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = '#38bdf8'; ctx.fillRect(28, 48, 8, 4);
                    });
                    const sideMat = new THREE.MeshLambertMaterial({ map: sideTex });
                    const topMat = new THREE.MeshLambertMaterial({ map: topTex });
                    const frontMat = new THREE.MeshLambertMaterial({ map: frontTex });
                    const backMat = new THREE.MeshLambertMaterial({ map: backTex });
                    const icon = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='2' y='21' width='5' height='8' rx='1' fill='%23475569' stroke='%230f172a' stroke-width='1'/%3E%3Cpath d='M7 24h5v-4' fill='none' stroke='%2364748b' stroke-width='2.5' stroke-linecap='round'/%3E%3Crect x='6' y='8' width='20' height='14' rx='3' fill='%23475569' stroke='%230f172a' stroke-width='1.4'/%3E%3Crect x='8' y='10' width='16' height='10' rx='2' fill='%231e293b'/%3E%3Ccircle cx='16' cy='15' r='5.5' fill='%230284c7' stroke='%2394a3b8' stroke-width='1.5'/%3E%3Ccircle cx='16' cy='15' r='2.8' fill='%23082f49'/%3E%3Ccircle cx='14.3' cy='13.3' r='1.3' fill='%23e0f2fe'/%3E%3Ccircle cx='23' cy='11' r='1.8' fill='%23ef4444'/%3E%3Crect x='26' y='11' width='4' height='8' rx='1' fill='%23334155' stroke='%230f172a' stroke-width='1'/%3E%3C/svg%3E`;
                    return { materials: [sideMat, sideMat, topMat, topMat, frontMat, backMat], icon };
                }
                const camRes = createCameraBlockMaterials();
                const monRes = (function () {
                    const base = createBlockMaterials('#334155', '#38bdf8', '#475569', '#7dd3fc');
                    const makeTex = (drawFn) => {
                        const c = document.createElement('canvas');
                        c.width = 64; c.height = 64;
                        const ctx = c.getContext('2d');
                        drawFn(ctx);
                        const tex = new THREE.CanvasTexture(c);
                        if (THREE.NearestFilter) { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; }
                        return tex;
                    };
                    const sideTex = makeTex((ctx) => {
                        ctx.fillStyle = '#475569'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#64748b'; ctx.fillRect(4, 4, 56, 56);
                        ctx.fillStyle = '#334155';
                        for (let i = 0; i < 5; i++) ctx.fillRect(10, 14 + i * 8, 44, 3);
                        ctx.fillStyle = '#22c55e'; ctx.fillRect(48, 52, 6, 4);
                    });
                    const icon = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='3' y='4' width='26' height='19' rx='2.5' fill='%23334155' stroke='%230f172a' stroke-width='1.5'/%3E%3Crect x='5.5' y='6.5' width='21' height='13' rx='1' fill='%230284c7'/%3E%3Crect x='7' y='8' width='8' height='3' rx='0.8' fill='%237dd3fc' opacity='0.7'/%3E%3Ccircle cx='23' cy='9.5' r='1.5' fill='%23ef4444'/%3E%3Cpath d='M7 16l4-3 3 2.5 5-4 6 4.5v2H7z' fill='%23082f49' opacity='0.55'/%3E%3Crect x='13' y='23' width='6' height='4' fill='%23475569' stroke='%230f172a' stroke-width='1'/%3E%3Crect x='9' y='26.5' width='14' height='2.5' rx='1' fill='%23334155' stroke='%230f172a' stroke-width='1'/%3E%3C/svg%3E`;
                    const sideMat = new THREE.MeshLambertMaterial({ map: sideTex, emissive: 0x1e293b, emissiveIntensity: 0.25 });
                    return { materials: [sideMat, sideMat, sideMat, sideMat, base.materials[4], sideMat], icon };
                })();
                const torchRes = createBlockMaterials('#facc15', '#f97316', '#92400e', '#fef08a');
                const tntRes = createBlockMaterials('#ef4444', '#f8fafc', '#dc2626', '#1e293b');
                const flintRes = makePixelTexture('#64748b', '#f97316');
                const doorRes = (function () {
                    const c = document.createElement('canvas');
                    c.width = 64;
                    c.height = 128;
                    const ctx = c.getContext('2d');
                    // Основной дубовый фон двери
                    ctx.fillStyle = '#92400e'; ctx.fillRect(0, 0, 64, 128);
                    // Рамка по периметру
                    ctx.fillStyle = '#78350f';
                    ctx.fillRect(0, 0, 64, 6); ctx.fillRect(0, 122, 64, 6);
                    ctx.fillRect(0, 0, 6, 128); ctx.fillRect(58, 0, 6, 128);
                    ctx.fillRect(0, 61, 64, 6);
                    // Вертикальные волокна дерева
                    ctx.fillStyle = '#b45309';
                    for (let x = 8; x < 56; x += 6) ctx.fillRect(x, 6, 2, 116);
                    // Верхнее окошко (4 секции как в Minecraft)
                    ctx.fillStyle = '#451a03'; ctx.fillRect(12, 12, 40, 42);
                    ctx.fillStyle = '#bae6fd';
                    ctx.fillRect(15, 15, 15, 16); ctx.fillRect(34, 15, 15, 16);
                    ctx.fillRect(15, 35, 15, 16); ctx.fillRect(34, 35, 15, 16);
                    // Нижние филёнки
                    ctx.fillStyle = '#78350f'; ctx.fillRect(12, 74, 40, 40);
                    ctx.fillStyle = '#a16207'; ctx.fillRect(15, 77, 34, 34);
                    // Петли слева и ручка справа
                    ctx.fillStyle = '#334155';
                    ctx.fillRect(2, 22, 6, 10); ctx.fillRect(2, 92, 6, 10);
                    ctx.fillStyle = '#fbbf24'; ctx.fillRect(48, 60, 7, 10);
                    ctx.fillStyle = '#f59e0b'; ctx.fillRect(50, 62, 3, 6);
                    const tex = new THREE.CanvasTexture(c);
                    if (THREE.NearestFilter) { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; }
                    const doorMat = new THREE.MeshLambertMaterial({ map: tex });
                    const edgeMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
                    const icon = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='8' y='2' width='16' height='28' rx='1' fill='%2392400e' stroke='%23451a03' stroke-width='1.5'/%3E%3Crect x='11' y='5' width='10' height='10' fill='%23bae6fd' stroke='%23451a03' stroke-width='1'/%3E%3Cline x1='16' y1='5' x2='16' y2='15' stroke='%23451a03' stroke-width='1.2'/%3E%3Cline x1='11' y1='10' x2='21' y2='10' stroke='%23451a03' stroke-width='1.2'/%3E%3Crect x='11' y='18' width='10' height='9' fill='%2378350f' stroke='%23451a03' stroke-width='1'/%3E%3Crect x='20' y='15' width='2.5' height='3' fill='%23fbbf24'/%3E%3C/svg%3E`;
                    return { materials: [edgeMat, edgeMat, edgeMat, edgeMat, doorMat, doorMat], icon };
                })();
                const bedRes = createBlockMaterials('#e11d48', '#f43f5e', '#f8fafc', '#cbd5e1');
                const brickRes = createBlockMaterials('#b91c1c', '#991b1b', '#e2e8f0', '#cbd5e1');
                const glassRes = createBlockMaterials('#bae6fd', '#e0f2fe', '#7dd3fc', '#bae6fd');
                const goldRes = createBlockMaterials('#facc15', '#eab308', '#fef08a', '#ca8a04');
                const diamondRes = createBlockMaterials('#22d3ee', '#06b6d4', '#a5f3fc', '#0891b2');
                const obsidianRes = createBlockMaterials('#1e1b4b', '#0f172a', '#312e81', '#020617');
                const lampRes = createBlockMaterials('#fef08a', '#fde047', '#f59e0b', '#d97706');
                const bookshelfRes = createBlockMaterials('#78350f', '#451a03', '#b45309', '#f59e0b', 'planks');
                const neonPinkRes = createBlockMaterials('#ec4899', '#f472b6', '#db2777', '#be185d');
                const neonCyanRes = createBlockMaterials('#06b6d4', '#22d3ee', '#0891b2', '#0e7490');
                const whiteConcreteRes = createBlockMaterials('#f8fafc', '#e2e8f0', '#f1f5f9', '#cbd5e1');
                const blackConcreteRes = createBlockMaterials('#18181b', '#27272a', '#09090b', '#3f3f46');
                const eggRes = makePixelTexture('#fce7f3', '#ec4899');

                const makeEggIcon = (base, spot) => {
                    const b = encodeURIComponent(base);
                    const s = encodeURIComponent(spot);
                    return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M16 3C10 3 6 11 6 19c0 6 4 10 10 10s10-4 10-10C26 11 22 3 16 3z' fill='${b}' stroke='%230f172a' stroke-width='1.8'/%3E%3Ccircle cx='12' cy='14' r='2.6' fill='${s}'/%3E%3Ccircle cx='19' cy='11' r='1.8' fill='${s}'/%3E%3Ccircle cx='20' cy='20' r='3' fill='${s}'/%3E%3Ccircle cx='11' cy='22' r='2' fill='${s}'/%3E%3Ccircle cx='16' cy='18' r='1.5' fill='${s}'/%3E%3Cellipse cx='12' cy='9' rx='1.6' ry='3' fill='%23ffffff' opacity='0.45' transform='rotate(-18 12 9)'/%3E%3C/svg%3E`;
                };

                const BLOCK_TYPES = {
                    herb_plant: { name: 'Лунная трава', materials: null, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' shape-rendering='crispEdges'%3E%3Cdefs%3E%3ClinearGradient id='hg' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%236ee7b7'/%3E%3Cstop offset='1' stop-color='%23047857'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect x='14' y='20' width='4' height='10' fill='%2378350f'/%3E%3Crect x='15' y='20' width='2' height='10' fill='%2392400e'/%3E%3Cpath d='M15 21C7 22 4 14 7 9C11 9 14 13 15 17Z' fill='url(%23hg)' stroke='%23064e3b' stroke-width='1.2'/%3E%3Cpath d='M17 21C25 22 28 14 25 9C21 9 18 13 17 17Z' fill='url(%23hg)' stroke='%23064e3b' stroke-width='1.2'/%3E%3Cpath d='M16 19C10 13 11 4 16 3C21 4 22 13 16 19Z' fill='%2334d399' stroke='%23064e3b' stroke-width='1.2'/%3E%3Crect x='15' y='6' width='2' height='9' fill='%23a7f3d0'/%3E%3Ccircle cx='8' cy='11' r='1.4' fill='%23e0f2fe'/%3E%3Ccircle cx='24' cy='12' r='1.2' fill='%23c4b5fd'/%3E%3Ccircle cx='16' cy='4' r='1.3' fill='%23fef08a'/%3E%3C/svg%3E` },
                    brewing_stand: { name: 'Варочная стойка', materials: null, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='3' y='26' width='26' height='4' rx='1' fill='%2364748b' stroke='%231e293b' stroke-width='1.2'/%3E%3Crect x='5' y='24' width='6' height='4' fill='%2394a3b8'/%3E%3Crect x='21' y='24' width='6' height='4' fill='%2394a3b8'/%3E%3Crect x='14' y='4' width='4' height='22' fill='%23f59e0b' stroke='%2378350f' stroke-width='1'/%3E%3Crect x='15' y='5' width='1.5' height='20' fill='%23fef08a'/%3E%3Crect x='12' y='3' width='8' height='3' rx='1' fill='%23475569'/%3E%3Cpath d='M14 11H6v5M18 11h8v5' fill='none' stroke='%23fbbf24' stroke-width='2' stroke-linecap='round'/%3E%3Crect x='4' y='16' width='6' height='7' rx='2' fill='%23e0f2fe' stroke='%23334155' stroke-width='1'/%3E%3Crect x='5' y='19' width='4' height='3.2' rx='1' fill='%23a855f7'/%3E%3Crect x='22' y='16' width='6' height='7' rx='2' fill='%23e0f2fe' stroke='%23334155' stroke-width='1'/%3E%3Crect x='23' y='19' width='4' height='3.2' rx='1' fill='%2306b6d4'/%3E%3Crect x='13' y='18' width='6' height='7' rx='2' fill='%23e0f2fe' stroke='%23334155' stroke-width='1'/%3E%3Crect x='14' y='21' width='4' height='3.2' rx='1' fill='%23f472b6'/%3E%3C/svg%3E` },
                    white_powder: { name: 'Белый порошок', isTool: true, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cdefs%3E%3ClinearGradient id='pg' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%23ffffff'/%3E%3Cstop offset='.55' stop-color='%23ede9fe'/%3E%3Cstop offset='1' stop-color='%23a78bfa'/%3E%3C/linearGradient%3E%3ClinearGradient id='gg' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%23e0f2fe' stop-opacity='.85'/%3E%3Cstop offset='1' stop-color='%2364748b' stop-opacity='.55'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect x='12' y='3' width='8' height='4' rx='1' fill='%23b45309' stroke='%2378350f' stroke-width='1'/%3E%3Crect x='11' y='7' width='10' height='4' rx='1' fill='url(%23gg)' stroke='%23cbd5e1' stroke-width='1.2'/%3E%3Cpath d='M11 11L6 20C5 23 6.5 28 11 28H21C25.5 28 27 23 26 20L21 11Z' fill='url(%23gg)' stroke='%23e2e8f0' stroke-width='1.4'/%3E%3Cpath d='M8 21C9 18 12 19 16 18C20 17 23 18 24 21L23 25.5C22 26.5 21 26.5 16 26.5C11 26.5 10 26.5 9 25.5Z' fill='url(%23pg)'/%3E%3Ccircle cx='13' cy='21' r='1.2' fill='%23ffffff'/%3E%3Ccircle cx='19' cy='23' r='1.1' fill='%23ffffff'/%3E%3Ccircle cx='16' cy='20' r='1' fill='%23c4b5fd'/%3E%3Cpath d='M9 19L12 13' stroke='%23ffffff' stroke-width='1.5' stroke-linecap='round' opacity='.7'/%3E%3Ccircle cx='24' cy='9' r='1.3' fill='%23f5f3ff'/%3E%3Ccircle cx='8' cy='11' r='1' fill='%23ddd6fe'/%3E%3C/svg%3E` },
                    grass: { name: 'Дёрн', materials: grassRes.materials, icon: grassRes.icon },
                    dirt: { name: 'Земля', materials: dirtRes.materials, icon: dirtRes.icon },
                    stone: { name: 'Камень', materials: stoneRes.materials, icon: stoneRes.icon },
                    wood: { name: 'Бревно', materials: woodRes.materials, icon: woodRes.icon },
                    planks: { name: 'Доски', materials: planksRes.materials, icon: planksRes.icon },
                    leaves: { name: 'Листва', materials: leavesRes.materials, icon: leavesRes.icon },
                    pink: { name: 'Розовый блок', materials: pinkRes.materials, icon: pinkRes.icon },
                    snow: { name: 'Снежный покров', materials: snowRes.materials, icon: snowRes.icon, isThinLayer: true },
                    camera_block: { name: 'Камера', materials: camRes.materials, icon: camRes.icon },
                    monitor: { name: 'Монитор', materials: monRes.materials, icon: monRes.icon },
                    door: { name: 'Дверь', materials: doorRes.materials, icon: doorRes.icon },
                    bed: { name: 'Кровать', materials: bedRes.materials, icon: bedRes.icon },
                    brick: { name: 'Кирпич', materials: brickRes.materials, icon: brickRes.icon },
                    glass: { name: 'Стекло', materials: glassRes.materials, icon: glassRes.icon },
                    gold: { name: 'Золото', materials: goldRes.materials, icon: goldRes.icon },
                    diamond: { name: 'Алмаз', materials: diamondRes.materials, icon: diamondRes.icon },
                    obsidian: { name: 'Обсидиан', materials: obsidianRes.materials, icon: obsidianRes.icon },
                    lamp: { name: 'Лампа', materials: lampRes.materials, icon: lampRes.icon },
                    bookshelf: { name: 'Книжная полка', materials: bookshelfRes.materials, icon: bookshelfRes.icon },
                    neon_pink: { name: 'Неон розовый', materials: neonPinkRes.materials, icon: neonPinkRes.icon },
                    neon_cyan: { name: 'Неон голубой', materials: neonCyanRes.materials, icon: neonCyanRes.icon },
                    white_concrete: { name: 'Белый бетон', materials: whiteConcreteRes.materials, icon: whiteConcreteRes.icon },
                    black_concrete: { name: 'Чёрный бетон', materials: blackConcreteRes.materials, icon: blackConcreteRes.icon },
                    torch: { name: 'Факел', materials: torchRes.materials, icon: torchRes.icon },
                    tnt: { name: 'Динамит', materials: tntRes.materials, icon: tntRes.icon },
                    flint_and_steel: { name: 'Огниво', isTool: true, icon: flintRes.dataUrl },
                    sheep_egg: { name: 'Яйцо овечки', isSpawnEgg: true, icon: makeEggIcon('#f8fafc', '#f472b6') },
                    miku_egg: { name: 'Яйцо Мику', isSpawnEgg: true, spawnPreset: 'miku', icon: makeEggIcon('#67e8f9', '#0891b2') },
                    neko_egg: { name: 'Яйцо Неко', isSpawnEgg: true, spawnPreset: 'neko', icon: makeEggIcon('#f9a8d4', '#db2777') },
                    sakura_egg: { name: 'Яйцо Сакуры', isSpawnEgg: true, spawnPreset: 'sakura', icon: makeEggIcon('#fda4af', '#e11d48') },
                    rem_egg: { name: 'Яйцо Рем', isSpawnEgg: true, spawnPreset: 'rem', icon: makeEggIcon('#93c5fd', '#2563eb') },
                    asuka_egg: { name: 'Яйцо Аски', isSpawnEgg: true, spawnPreset: 'asuka', icon: makeEggIcon('#fb923c', '#c2410c') },
                    nezuko_egg: { name: 'Яйцо Незуко', isSpawnEgg: true, spawnPreset: 'nezuko', icon: makeEggIcon('#f9a8d4', '#9d174d') },
                    zero_two_egg: { name: 'Яйцо Zero Two', isSpawnEgg: true, spawnPreset: 'zerotwo', icon: makeEggIcon('#fda4af', '#be123c') },
                    shinobu_egg: { name: 'Яйцо Шинобу', isSpawnEgg: true, spawnPreset: 'shinobu', icon: makeEggIcon('#c4b5fd', '#7c3aed') },
                    yor_egg: { name: 'Яйцо Ёр', isSpawnEgg: true, spawnPreset: 'yor', icon: makeEggIcon('#fca5a5', '#991b1b') },
                    makima_egg: { name: 'Яйцо Макимы', isSpawnEgg: true, spawnPreset: 'makima', icon: makeEggIcon('#fca5a5', '#b91c1c') },
                    hinata_egg: { name: 'Яйцо Хинаты', isSpawnEgg: true, spawnPreset: 'hinata', icon: makeEggIcon('#c4b5fd', '#4338ca') },
                    megumin_egg: { name: 'Яйцо Мегумин', isSpawnEgg: true, spawnPreset: 'megumin', icon: makeEggIcon('#fca5a5', '#7f1d1d') },
                    bartender_egg: { name: 'Яйцо Розалин', isSpawnEgg: true, spawnPreset: 'bartender_girl', icon: makeEggIcon('#f472b6', '#27272a') },
                    mitsuri_egg: { name: 'Яйцо Мицури', isSpawnEgg: true, spawnPreset: 'mitsuri', icon: makeEggIcon('#f472b6', '#4ade80') },
                    custom_girl_egg: { name: 'Яйцо Нового персонажа', isSpawnEgg: true, spawnPreset: 'custom_girl', icon: makeEggIcon('#f472b6', '#60a5fa') },
                    nieko_egg: { name: 'Яйцо Нико (Nieko)', isSpawnEgg: true, spawnPreset: 'nieko', icon: makeEggIcon('#f9a8d4', '#a855f7') },
                    prinz_eugen_egg: { name: 'Яйцо Принц Ойген', isSpawnEgg: true, spawnPreset: 'prinz_eugen', icon: makeEggIcon('#e2e8f0', '#dc2626') },
                    ichinose_asuna_egg: { name: 'Яйцо Ичиносе Асуны', isSpawnEgg: true, spawnPreset: 'ichinose_asuna', icon: makeEggIcon('#f8fafc', '#38bdf8') },
                    wilhelmina_egg: { name: 'Яйцо Вильгельмины', isSpawnEgg: true, spawnPreset: 'wilhelmina', icon: makeEggIcon('#e2e8f0', '#f59e0b') },
                    dalvi_egg: { name: 'Яйцо Далви', isSpawnEgg: true, spawnPreset: 'dalvi', icon: makeEggIcon('#f8fafc', '#a855f7') },
                    cinderella_egg: { name: 'Яйцо Синдереллы', isSpawnEgg: true, spawnPreset: 'cinderella', icon: makeEggIcon('#f8fafc', '#ef4444') },
                    kakudate_karin_egg: { name: 'Яйцо Какудате Карин', isSpawnEgg: true, spawnPreset: 'kakudate_karin', icon: makeEggIcon('#1f2937', '#f59e0b') },
                    asuna_school_egg: { name: 'Яйцо Асуны (форма)', isSpawnEgg: true, spawnPreset: 'asuna_school', icon: makeEggIcon('#f8fafc', '#38bdf8') },
                    siren_egg: { name: 'Яйцо Сирены', isSpawnEgg: true, spawnPreset: 'siren', icon: makeEggIcon('#38bdf8', '#06b6d4') },
                    exia_egg: { name: 'Яйцо Эксии', isSpawnEgg: true, spawnPreset: 'exia', icon: makeEggIcon('#e2e8f0', '#f43f5e') },
                    hayase_yuuka_egg: { name: 'Яйцо Хаясэ Юки', isSpawnEgg: true, spawnPreset: 'hayase_yuuka', icon: makeEggIcon('#1e3a8a', '#a855f7') },
                    snow_blaster: { name: 'Снегопулемёт', isWeapon: true, icon: "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="6" y="22" width="38" height="16" rx="5" fill="#38bdf8" stroke="#e0f2fe" stroke-width="3"/><rect x="40" y="25" width="18" height="10" rx="3" fill="#e0f2fe" stroke="#0284c7" stroke-width="2"/><rect x="14" y="38" width="10" height="16" rx="3" fill="#0f172a" stroke="#7dd3fc" stroke-width="2"/><circle cx="22" cy="18" r="6" fill="#e0f2fe" stroke="#38bdf8" stroke-width="2"/><circle cx="34" cy="18" r="5" fill="#bae6fd" stroke="#0284c7" stroke-width="2"/></svg>') }
                };

                const hotbar = ['grass', 'planks', 'stone', 'camera_block', 'monitor', 'door', 'bed', 'pink', 'sheep_egg'];
                hotbar[8] = 'brewing_stand';
                const herbBackpack = { herb: 0, powder: 0, ingredientLoaded: false };
                const herbCountEl = document.getElementById('herb-count');
                const powderCountEl = document.getElementById('powder-count');
                const herbPackButton = document.getElementById('btn-herb-pack');
                const potionOverlay = document.getElementById('potion-overlay');
                const activeEffectsHud = document.getElementById('active-effects-hud');
                const invPlayerEffects = document.getElementById('inv-player-effects');
                const invPlayerNick = document.getElementById('inv-player-nick');
                let lastEffectsHudUpdate = 0;
                const formatEffectTime = (ms) => {
                    const sec = Math.max(0, Math.ceil(ms / 1000));
                    const m = Math.floor(sec / 60);
                    const s = sec % 60;
                    return `${m}:${String(s).padStart(2, '0')}`;
                };
                const updateActiveEffectsHud = (now) => {
                    const remaining = potionActiveUntil > now ? potionActiveUntil - now : 0;
                    if (invPlayerNick && typeof myNick === 'string' && myNick) invPlayerNick.textContent = myNick;
                    if (remaining > 0) {
                        const txt = formatEffectTime(remaining);
                        if (activeEffectsHud) {
                            activeEffectsHud.classList.remove('hidden');
                            activeEffectsHud.innerHTML = `<div class="px-2.5 py-1 rounded-lg bg-purple-950/80 border border-purple-300/35 text-purple-100 text-[11px] font-semibold flex items-center gap-1.5 shadow-lg"><span>🌙</span><span>Лунный туман</span><span class="tabular-nums text-purple-200/90">${txt}</span></div>`;
                        }
                        if (invPlayerEffects) invPlayerEffects.textContent = `🌙 Лунный туман ${txt}`;
                    } else {
                        if (activeEffectsHud && !activeEffectsHud.classList.contains('hidden')) {
                            activeEffectsHud.classList.add('hidden');
                            activeEffectsHud.innerHTML = '';
                        }
                        if (invPlayerEffects) invPlayerEffects.textContent = '';
                    }
                };
                const brewModal = document.getElementById('brew-modal');
                let potionActiveUntil = 0;
                let potionNextSoundAt = 0;
                const potionButtGroup = new THREE.Group();
                potionButtGroup.visible = false;
                camera.add(potionButtGroup);
                if (!camera.parent) scene.add(camera);
                const potionButtGeo = new THREE.SphereGeometry(0.115, 14, 10);
                let potionEffectElapsed = 0;
                const potionSound1Url = '/sounds/sound1.mp3';
                const playPotionEffectSound = () => {
                    if (Math.random() < 0.35) {
                        try {
                            const s = new Audio(potionSound1Url);
                            s.volume = 0.7;
                            s.play().catch(() => {});
                        } catch (_) {}
                    } else if (typeof playRandomShakeAudio === 'function') {
                        playRandomShakeAudio();
                    }
                };
                const getPotionFrustum = (dist) => {
                    const halfH = Math.tan(((camera.fov || 72) * Math.PI) / 360) * dist;
                    const aspect = (window.innerWidth || 1) / Math.max(1, window.innerHeight || 1);
                    return { halfW: halfH * aspect, halfH };
                };
                const resetPotionButtFlight = (b) => {
                    const c = b.cfg;
                    const dist = 2.0 + Math.random() * 0.9;
                    const { halfW, halfH } = getPotionFrustum(dist);
                    const margin = 0.42;
                    const side = Math.floor(Math.random() * 4);
                    if (side === 0) { c.sx = -halfW - margin; c.sy = (Math.random() * 2 - 1) * halfH * 0.85; c.ex = halfW + margin; c.ey = (Math.random() * 2 - 1) * halfH * 0.85; }
                    else if (side === 1) { c.sx = halfW + margin; c.sy = (Math.random() * 2 - 1) * halfH * 0.85; c.ex = -halfW - margin; c.ey = (Math.random() * 2 - 1) * halfH * 0.85; }
                    else if (side === 2) { c.sx = (Math.random() * 2 - 1) * halfW * 0.85; c.sy = -halfH - margin; c.ex = (Math.random() * 2 - 1) * halfW * 0.85; c.ey = halfH + margin; }
                    else { c.sx = (Math.random() * 2 - 1) * halfW * 0.85; c.sy = halfH + margin; c.ex = (Math.random() * 2 - 1) * halfW * 0.85; c.ey = -halfH - margin; }
                    c.z = -dist;
                    c.s = 0.24 + Math.random() * 0.30;
                    c.rx = (Math.random() - 0.5) * 0.5;
                    c.ry = (Math.random() - 0.5) * 0.9;
                    c.rz = (Math.random() - 0.5) * 0.7;
                    c.dur = 7.5 + Math.random() * 4.5;
                    c.waveAmp = 0.14 + Math.random() * 0.18;
                    c.waveFreq = 1.4 + Math.random() * 1.2;
                };
                const potionButts = [0.6, 2.2, 4.0, 5.8, 7.6].map((startDelay) => {
                    const mat = new THREE.MeshPhongMaterial({ color: 0xf0c2a0, shininess: 14, specular: 0x1a1a1a, transparent: true, opacity: 0, depthWrite: false });
                    const pair = new THREE.Group();
                    const left = new THREE.Mesh(potionButtGeo, mat);
                    const right = new THREE.Mesh(potionButtGeo, mat);
                    left.position.set(0.085, -0.02, 0);
                    right.position.set(-0.085, -0.02, 0);
                    pair.add(left, right);
                    pair.visible = false;
                    potionButtGroup.add(pair);
                    const b = { pair, left, right, mat, cfg: { startDelay, t: -startDelay, active: false, sx: 0, sy: 0, ex: 0, ey: 0, z: -2.4, s: 0.3, rx: 0, ry: 0, rz: 0, dur: 9, waveAmp: 0.16, waveFreq: 1.8 } };
                    resetPotionButtFlight(b);
                    return b;
                });
                let potionJitterTime = 0;
                let herbPickupSuppressed = false;
                let potionToastWasShown = false;
                const herbBackpackStorageKey = 'pilaksasa-herb-backpack-v1';
                try {
                    const savedBackpack = JSON.parse(localStorage.getItem(herbBackpackStorageKey) || 'null');
                    if (savedBackpack) {
                        herbBackpack.herb = Math.max(0, savedBackpack.herb | 0);
                        herbBackpack.powder = Math.max(0, savedBackpack.powder | 0);
                    }
                } catch (e) {}
                const updateHerbBackpack = () => {
                    if (herbCountEl) herbCountEl.textContent = String(herbBackpack.herb);
                    if (powderCountEl) powderCountEl.textContent = String(herbBackpack.powder);
                    const inventoryGrid = document.getElementById('inv-grid');
                    if (inventoryGrid) {
                        const powderLabel = Array.from(inventoryGrid.querySelectorAll('button')).find((button) => button.dataset.itemId === 'white_powder')?.querySelector('span');
                        if (powderLabel) powderLabel.textContent = `${BLOCK_TYPES.white_powder.name} (${herbBackpack.powder})`;
                    }
                    const slot = document.getElementById('brew-herb-slot');
                    if (slot) slot.innerHTML = herbBackpack.ingredientLoaded ? `<span>🌿</span><span>Загружено</span>` : `<span>🌿 ${herbBackpack.herb}</span><span>Лунная трава</span>`;
                    try { localStorage.setItem(herbBackpackStorageKey, JSON.stringify({ herb: herbBackpack.herb, powder: herbBackpack.powder })); } catch (e) {}
                };
                function openBrewingStand() {
                    if (!brewModal) return;
                    exitPointerLockSafe();
                    closeAllModals();
                    updateHerbBackpack();
                    brewModal.classList.remove('hidden');
                }
                document.getElementById('btn-close-brew')?.addEventListener('click', () => brewModal?.classList.add('hidden'));
                brewModal?.addEventListener('click', (event) => { if (event.target === brewModal) brewModal.classList.add('hidden'); });
                document.getElementById('brew-herb-slot')?.addEventListener('click', () => {
                    if (!herbBackpack.ingredientLoaded && herbBackpack.herb > 0) {
                        herbBackpack.herb--;
                        herbBackpack.ingredientLoaded = true;
                        updateHerbBackpack();
                    }
                });
                document.getElementById('btn-brew')?.addEventListener('click', () => {
                    if (!herbBackpack.ingredientLoaded) { window.showGameToast?.('Сначала положи лунную траву в слот.'); return; }
                    herbBackpack.ingredientLoaded = false;
                    herbBackpack.powder++;
                    if (typeof addItemToInventory === 'function') addItemToInventory('white_powder', 1);
                    updateHerbBackpack();
                    window.showGameToast?.('Получен белый порошок.');
                });
                herbPackButton?.addEventListener('click', () => {
                    drinkWhitePowder();
                });
                function drinkWhitePowder() {
                    if (herbBackpack.powder <= 0) { window.showGameToast?.('В рюкзаке нет белого порошка.'); return false; }
                    herbBackpack.powder--;
                    potionActiveUntil = performance.now() + 6 * 60 * 1000;
                    potionNextSoundAt = performance.now() + 1500;
                    potionEffectElapsed = 0;
                    for (let i = 0; i < potionButts.length; i++) {
                        const b = potionButts[i];
                        b.cfg.t = -b.cfg.startDelay;
                        b.pair.visible = false;
                        b.mat.opacity = 0;
                        resetPotionButtFlight(b);
                    }
                    potionToastWasShown = false;
                    potionButtGroup.visible = true;
                    potionOverlay?.classList.remove('hidden');
                    document.body.classList.add('potion-active');
                    playPotionEffectSound();
                    updateHerbBackpack();
                    window.showGameToast?.('Зелье выпито: эффект лунного тумана на 6 минут.');
                    return true;
                }
                window.gameLogTag?.('info', 'ЗЕЛЬЕ', 'Система 3D-эффектов зелья инициализирована', { count: potionButts.length });
                updateHerbBackpack();
                if (typeof THREE.TextureLoader === 'function') {
                    const mcLoader = new THREE.TextureLoader();
                    const loadMcMat = (file, tint, isAlpha = false) => {
                        const tex = mcLoader.load('/textures/block/' + file);
                        if (THREE.NearestFilter) { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; }
                        const opts = { map: tex };
                        if (tint) opts.color = tint;
                        if (isAlpha) { opts.transparent = true; opts.alphaTest = 0.2; }
                        return new THREE.MeshLambertMaterial(opts);
                    };
                    const applyMcBlockTex = (key, topFile, sideFile, botFile, tintTop, tintSide, isAlpha = false) => {
                        const def = BLOCK_TYPES[key];
                        if (!def || !def.materials) return;
                        const topM = loadMcMat(topFile, tintTop, isAlpha);
                        const sideM = loadMcMat(sideFile || topFile, tintSide, isAlpha);
                        const botM = loadMcMat(botFile || topFile, null, isAlpha);
                        def.materials = [sideM, sideM, topM, botM, sideM, sideM];
                        def.icon = '/textures/block/' + (sideFile || topFile);
                    };
                    applyMcBlockTex('grass', 'grass_block_top.png', 'grass_block_side.png', 'dirt.png', '#5cb85c');
                    applyMcBlockTex('dirt', 'dirt.png');
                    applyMcBlockTex('stone', 'stone.png');
                    applyMcBlockTex('wood', 'oak_log_top.png', 'oak_log.png', 'oak_log_top.png');
                    applyMcBlockTex('planks', 'oak_planks.png');
                    applyMcBlockTex('leaves', 'oak_leaves.png', 'oak_leaves.png', 'oak_leaves.png', '#4caf50', '#4caf50', true);
                    applyMcBlockTex('snow', 'snow.png');
                    applyMcBlockTex('brick', 'bricks.png');
                    applyMcBlockTex('glass', 'glass.png', 'glass.png', 'glass.png', null, null, true);
                    applyMcBlockTex('gold', 'gold_block.png');
                    applyMcBlockTex('diamond', 'diamond_block.png');
                    applyMcBlockTex('obsidian', 'obsidian.png');
                    applyMcBlockTex('lamp', 'glowstone.png');
                    applyMcBlockTex('bookshelf', 'oak_planks.png', 'bookshelf.png', 'oak_planks.png');
                    applyMcBlockTex('door', 'oak_door_top.png', 'oak_door_top.png', 'oak_door_top.png', null, null, true);
                    applyMcBlockTex('bed', 'red_wool.png', 'oak_planks.png', 'oak_planks.png');
                    applyMcBlockTex('torch', 'torch.png', 'torch.png', 'torch.png', null, null, true);
                    applyMcBlockTex('tnt', 'tnt_top.png', 'tnt_side.png', 'tnt_bottom.png');
                    applyMcBlockTex('white_concrete', 'white_concrete.png');
                    applyMcBlockTex('black_concrete', 'black_concrete.png');
                }
                let activeSlot = 0;

                // =================================================================
                // ОТКРЫТЫЙ МИР С ДИНАМИЧЕСКИМИ ЧАНКАМИ (-80 .. +80)
                // =================================================================
                const WORLD_HALF = 2000;
                const CHUNK_SIZE = 16;
                const RENDER_CHUNKS_RADIUS = (('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.innerWidth < 768) ? 2 : 3;
                const worldMap = new Map();
                const blockChannels = new Map();
                const cameraDirs = new Map();
                const openDoors = new Set();
                const doorAngles = new Map();
                const doorIndexMap = new Map();
                let isOnBed = false;
                if (typeof THREE.Vector2 !== 'function') THREE.Vector2 = class { constructor(x = 0, y = 0) { this.x = x; this.y = y; } };
                if (typeof THREE.LatheGeometry !== 'function') THREE.LatheGeometry = class extends THREE.CylinderGeometry { constructor() { super(0.18, 0.22, 0.26, 20); } };
                if (typeof THREE.CatmullRomCurve3 !== 'function') THREE.CatmullRomCurve3 = class { constructor(pts) { this.points = pts || []; } };
                if (typeof THREE.TubeGeometry !== 'function') THREE.TubeGeometry = class extends THREE.BoxGeometry { constructor() { super(0.01, 0.01, 0.01); } };
                const camRenderTarget = (typeof THREE.WebGLRenderTarget === 'function') ? new THREE.WebGLRenderTarget(256, 256) : null;
                const monCanvas = document.createElement('canvas');
                monCanvas.width = 128; monCanvas.height = 128;
                const monCtx = monCanvas.getContext('2d');
                const monFallbackTex = new THREE.CanvasTexture(monCanvas);
                if (THREE.NearestFilter) { monFallbackTex.magFilter = THREE.NearestFilter; monFallbackTex.minFilter = THREE.NearestFilter; }
                if (BLOCK_TYPES.monitor && BLOCK_TYPES.monitor.materials) {
                    BLOCK_TYPES.monitor.materials.forEach((m) => { m.map = monFallbackTex; m.needsUpdate = true; });
                }
                const securityCam = new THREE.PerspectiveCamera(75, 1, 0.2, 80);
                let camRenderFrame = 0;

                let activeMonitorChannel = 1;
                function playTntSound(type) {
                    try {
                        const ctx = new (window.AudioContext || window.webkitAudioContext)();
                        const osc = ctx.createOscillator();
                        const gain = ctx.createGain();
                        if (type === 'fuse') {
                            osc.type = 'sawtooth';
                            osc.frequency.setValueAtTime(420, ctx.currentTime);
                            osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.25);
                            gain.gain.setValueAtTime(0.18, ctx.currentTime);
                            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.25);
                            osc.connect(gain); gain.connect(ctx.destination);
                            osc.start(); osc.stop(ctx.currentTime + 0.25);
                        } else {
                            osc.type = 'triangle';
                            osc.frequency.setValueAtTime(120, ctx.currentTime);
                            osc.frequency.exponentialRampToValueAtTime(28, ctx.currentTime + 0.45);
                            gain.gain.setValueAtTime(0.55, ctx.currentTime);
                            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);
                            osc.connect(gain); gain.connect(ctx.destination);
                            osc.start(); osc.stop(ctx.currentTime + 0.45);
                        }
                    } catch (e) {}
                }
                function igniteTnt(bx, by, bz, delay = 2000, vx = 0, vy = 0, vz = 0) {
                    const k = keyOf(bx, by, bz);
                    if (worldMap.get(k) === 'tnt') removeBlockData(bx, by, bz);
                    playTntSound('fuse');
                    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
                    const tntMesh = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.02, 1.02), BLOCK_TYPES.tnt.materials);
                    tntMesh.position.set(bx, by, bz);
                    scene.add(tntMesh);
                    let elapsed = 0;
                    const stepMs = 50;
                    const timer = setInterval(() => {
                        elapsed += stepMs;
                        tntMesh.position.x += vx * 0.05;
                        tntMesh.position.z += vz * 0.05;
                        vy -= 18 * 0.05;
                        const nextY = tntMesh.position.y + vy * 0.05;
                        if (vy <= 0 && isSolidBlockAt(tntMesh.position.x, nextY - 0.52, tntMesh.position.z)) {
                            vy = 0; vx *= 0.6; vz *= 0.6;
                        } else {
                            tntMesh.position.y = nextY;
                        }
                        const flashOn = Math.floor(elapsed / 140) % 2 === 0;
                        tntMesh.material = flashOn ? flashMat : BLOCK_TYPES.tnt.materials;
                        const s = flashOn ? 1.06 : 1.0;
                        tntMesh.scale.set(s, s, s);
                        if (elapsed >= delay) {
                            clearInterval(timer);
                            const ex = Math.round(tntMesh.position.x);
                            const ey = Math.round(tntMesh.position.y);
                            const ez = Math.round(tntMesh.position.z);
                            scene.remove(tntMesh);
                            explodeTnt(ex, ey, ez);
                        }
                    }, stepMs);
                }
                function explodeTnt(ex, ey, ez) {
                    playTntSound('boom');
                    if (typeof spawnConfettiBurst === 'function') spawnConfettiBurst(24, new THREE.Vector3(ex, ey + 0.5, ez), false);
                    for (let dx = -2; dx <= 2; dx++) {
                        for (let dy = -2; dy <= 2; dy++) {
                            for (let dz = -2; dz <= 2; dz++) {
                                if (dx * dx + dy * dy + dz * dz <= 6 && ey + dy >= -30) {
                                    const nk = keyOf(ex + dx, ey + dy, ez + dz);
                                    const bt = worldMap.get(nk);
                                    if (bt === 'tnt') {
                                        if (Math.random() < 0.45) {
                                            igniteTnt(ex + dx, ey + dy, ez + dz, 950, dx * 2.6, 5.5, dz * 2.6);
                                        } else {
                                            setTimeout(() => igniteTnt(ex + dx, ey + dy, ez + dz, 80), 40);
                                        }
                                    } else if (bt) {
                                        removeBlockData(ex + dx, ey + dy, ez + dz);
                                    }
                                }
                            }
                        }
                    }
                }
                function interactTargetBlock() {
                    if (typeof player === 'undefined' || !worldReady) return;
                    const hit = raycastVoxel(6.0);
                    if (!hit) return;
                    let k = keyOf(hit.bx, hit.by, hit.bz);
                    let t = worldMap.get(k);
                    if (!t && worldMap.get(keyOf(hit.bx, hit.by - 1, hit.bz)) === 'door') {
                        hit.by -= 1;
                        k = keyOf(hit.bx, hit.by, hit.bz);
                        t = 'door';
                    }
                    if (t === 'brewing_stand') {
                        openBrewingStand();
                    } else if (t === 'camera_block' || t === 'monitor') {
                        const nextCh = ((blockChannels.get(k) || 1) % 4) + 1;
                        blockChannels.set(k, nextCh);
                        if (t === 'monitor') {
                            activeMonitorChannel = nextCh;
                            // Flood-fill all connected monitors in multi-block structure
                            const queue = [[hit.bx, hit.by, hit.bz]];
                            const visited = new Set([k]);
                            const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
                            while (queue.length > 0) {
                                const [cx, cy, cz] = queue.shift();
                                dirs.forEach(([dx, dy, dz]) => {
                                    const nk = keyOf(cx + dx, cy + dy, cz + dz);
                                    if (!visited.has(nk) && worldMap.get(nk) === 'monitor') {
                                        visited.add(nk);
                                        blockChannels.set(nk, nextCh);
                                        if (mp && mp.connected) mpBroadcast({ type: 'blockMeta', key: nk, channel: nextCh });
                                        queue.push([cx + dx, cy + dy, cz + dz]);
                                    }
                                });
                            }
                            if (mp && mp.connected) mpBroadcast({ type: 'blockMeta', key: k, channel: nextCh });
                            showToast(`🖥️ Монитор (${visited.size} бл.): Канал ${nextCh}`);
                        } else {
                            if (mp && mp.connected) mpBroadcast({ type: 'blockMeta', key: k, channel: nextCh });
                            showToast(`📹 Камера: Канал ${nextCh}`);
                        }
                    } else if (t === 'door') {
                        const opening = !openDoors.has(k);
                        if (opening) {
                            openDoors.add(k);
                            showToast('🚪 Дверь открыта');
                        } else {
                            openDoors.delete(k);
                            showToast('🚪 Дверь закрыта');
                        }
                        try {
                            const ctx = new (window.AudioContext || window.webkitAudioContext)();
                            const osc = ctx.createOscillator();
                            const gain = ctx.createGain();
                            osc.type = 'square';
                            osc.frequency.setValueAtTime(opening ? 190 : 240, ctx.currentTime);
                            osc.frequency.exponentialRampToValueAtTime(opening ? 260 : 140, ctx.currentTime + 0.08);
                            gain.gain.setValueAtTime(0.18, ctx.currentTime);
                            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.09);
                            osc.connect(gain); gain.connect(ctx.destination);
                            osc.start(); osc.stop(ctx.currentTime + 0.09);
                        } catch (e) {}
                        const doorRec = blockInstanceMap.get(k);
                        if (doorRec && doorRec.type === 'door' && instancedGroups.door) {
                            const dQuat = new THREE.Quaternion();
                            let dx = hit.bx, dy = hit.by + 0.5, dz = hit.bz;
                            if (opening) {
                                dQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI * 0.5);
                                dx = hit.bx - 0.41;
                                dz = hit.bz + 0.41;
                            }
                            const dMat = new THREE.Matrix4().compose(new THREE.Vector3(dx, dy, dz), dQuat, new THREE.Vector3(1, 1, 1));
                            instancedGroups.door.setMatrixAt(doorRec.idx, dMat);
                            instancedGroups.door.instanceMatrix.needsUpdate = true;
                        } else {
                            worldDirty = true;
                        }
                    } else if (t === 'tnt') {
                        igniteTnt(hit.bx, hit.by, hit.bz, 2000);
                        showToast('🧨 Динамит подожжён!');
                    } else if (t === 'bed') {
                        isOnBed = !isOnBed;
                        if (isOnBed) {
                            player.pos.set(hit.bx, hit.by + 0.65, hit.bz);
                            player.vel.set(0, 0, 0);
                            showToast('🛏️ Вы легли на кровать (нажмите T чтобы встать)');
                        } else {
                            player.pos.y += 0.5;
                            showToast('🛏️ Вы встали с кровати');
                        }
                    }
                }
                window.interactTargetBlock = interactTargetBlock;
                function rotateTargetCamera() {
                    const hit = raycastVoxel(6.0);
                    if (hit && worldMap.get(keyOf(hit.bx, hit.by, hit.bz)) === 'camera_block') {
                        const k = keyOf(hit.bx, hit.by, hit.bz);
                        const nextDir = ((cameraDirs.get(k) || 0) + 1) % 6;
                        cameraDirs.set(k, nextDir);
                        if (mp && mp.connected) mpBroadcast({ type: 'blockMeta', key: k, dir: nextDir });
                        const names = ['Север (-Z)', 'Восток (+X)', 'Юг (+Z)', 'Запад (-X)', 'Вверх (+Y)', 'Вниз (-Y)'];
                        showToast(`📹 Поворот камеры: ${names[nextDir]}`);
                    } else {
                        showToast('Наведите прицел на блок камеры!');
                    }
                }
                window.rotateTargetCamera = rotateTargetCamera;
                window.addEventListener('keydown', (e) => {
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._shiftHeld = true;
                    if (e.code === 'KeyT' && !isEditorOpen && !window.isWorldLoading && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
                        try { interactTargetBlock(); } catch (_) {}
                    }
                    if (e.code === 'KeyR' && !isEditorOpen && !window.isWorldLoading && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
                        let hit = null;
                        try { hit = raycastVoxel(6.0); } catch (_) { return; }
                        if (hit && worldMap.get(keyOf(hit.bx, hit.by, hit.bz)) === 'camera_block') {
                            const k = keyOf(hit.bx, hit.by, hit.bz);
                            const nextDir = ((cameraDirs.get(k) || 0) + 1) % 4;
                            cameraDirs.set(k, nextDir);
                            const names = ['Север (-Z)', 'Восток (+X)', 'Юг (+Z)', 'Запад (-X)'];
                            showToast(`📹 Поворот камеры: ${names[nextDir]}`);
                        }
                    }
                });
                const generatedChunks = new Set();
                const { chunkBlockIndex, keyOf, indexWorldBlock, unindexWorldBlock, unindexWorldBlockKey } = createBlockIndex(worldMap, CHUNK_SIZE);
                const chunkLoadQueue = [];
                const queuedChunks = new Set();
                const chunkInstanceGroups = new Map();
                let lastChunkLoadAt = -Infinity;
                const instancedGroups = {};
                const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
                const snowLayerGeo = new THREE.BoxGeometry(1, 0.14, 1);
                const chunkGeometries = {
                    torch: new THREE.BoxGeometry(0.75, 0.75, 0.75),
                    camera_block: new THREE.BoxGeometry(0.42, 0.36, 0.55),
                    door: new THREE.BoxGeometry(1, 2, 0.18),
                    bed: new THREE.BoxGeometry(1, 0.55, 2),
                    herb_plant: new THREE.Group(),
                    brewing_stand: new THREE.Group()
                };
                const herbGeoLeaf = new THREE.BoxGeometry(0.14, 0.62, 0.1);
                const herbGeoStem = new THREE.BoxGeometry(0.12, 0.48, 0.12);
                const herbPlantMaterial = new THREE.MeshLambertMaterial({ color: 0x48a66a });
                const herbStemMaterial = new THREE.MeshLambertMaterial({ color: 0x73502d });
                const standMaterial = new THREE.MeshLambertMaterial({ color: 0x815b36 });
                const standMetalMaterial = new THREE.MeshLambertMaterial({ color: 0x9ca3af });
                const herbPlantPrototype = chunkGeometries.herb_plant;
                const herbStem = new THREE.Mesh(herbGeoStem, herbStemMaterial);
                herbStem.position.y = 0.18;
                herbPlantPrototype.add(herbStem);
                [-0.28, 0.02, 0.3].forEach((angle, index) => {
                    const leaf = new THREE.Mesh(herbGeoLeaf, herbPlantMaterial);
                    leaf.position.set(Math.sin(angle) * 0.18, 0.28 + (index === 1 ? 0.1 : 0), Math.cos(angle) * 0.18);
                    leaf.rotation.z = angle < 0 ? -0.5 : 0.5;
                    leaf.rotation.y = angle;
                    herbPlantPrototype.add(leaf);
                });
                const standPrototype = chunkGeometries.brewing_stand;
                const standStoneMat = new THREE.MeshLambertMaterial({ color: 0x6b7280 });
                const standBlazeMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b, emissive: 0xb45309, emissiveIntensity: 0.45 });
                const standArmMat = new THREE.MeshLambertMaterial({ color: 0xfbbf24 });
                const standCapMat = new THREE.MeshLambertMaterial({ color: 0x374151 });
                const standGlassMat = new THREE.MeshLambertMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.55 });
                const standBasePlate = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.18), standStoneMat);
                standBasePlate.position.set(0, -0.46, 0);
                standPrototype.add(standBasePlate);
                // 3 каменные ножки как в Minecraft
                [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].forEach((ang, idx) => {
                    const fx = Math.cos(ang) * 0.25;
                    const fz = Math.sin(ang) * 0.25;
                    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.28), standStoneMat);
                    foot.position.set(fx, -0.45, fz);
                    standPrototype.add(foot);
                    // Лапка-перемычка к центру
                    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.24), standCapMat);
                    bridge.position.set(fx * 0.5, -0.42, fz * 0.5);
                    bridge.rotation.y = Math.atan2(fx, fz);
                    standPrototype.add(bridge);
                    // Кронштейн для зелья
                    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.26), standArmMat);
                    arm.position.set(fx * 0.52, 0.16, fz * 0.52);
                    arm.rotation.y = Math.atan2(fx, fz);
                    standPrototype.add(arm);
                    // Держатель сверху бутылочки
                    const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 0.04), standArmMat);
                    hanger.position.set(fx * 0.92, 0.09, fz * 0.92);
                    standPrototype.add(hanger);
                    // Стеклянная бутылочка с зельем
                    const bottleColors = [0xa855f7, 0x06b6d4, 0xf472b6];
                    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), standGlassMat);
                    neck.position.set(fx * 0.92, -0.02, fz * 0.92);
                    const flask = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 0.18), standGlassMat);
                    flask.position.set(fx * 0.92, -0.16, fz * 0.92);
                    const liquid = new THREE.Mesh(
                        new THREE.BoxGeometry(0.14, 0.11, 0.14),
                        new THREE.MeshLambertMaterial({ color: bottleColors[idx], emissive: bottleColors[idx], emissiveIntensity: 0.35 })
                    );
                    liquid.position.set(fx * 0.92, -0.19, fz * 0.92);
                    standPrototype.add(neck, flask, liquid);
                });
                // Центральный стержень ифрита (Blaze Rod) + верхушка
                const standRod = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.78, 0.1), standBlazeMat);
                standRod.position.set(0, -0.03, 0);
                const standCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.07, 0.18), standCapMat);
                standCap.position.set(0, 0.37, 0);
                standPrototype.add(standRod, standCap);
                const blockDummy = new THREE.Object3D();
                let lastPlayerChunkKey = '';

                function removeInstancedMesh(mesh) {
                    if (mesh && typeof mesh.dispose === 'function') mesh.dispose();
                    scene.remove(mesh);
                }

                function isBuriedTerrainBlock(x, y, z, type) {
                    if (type !== 'stone' && type !== 'dirt' && type !== 'grass') return false;
                    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
                    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
                    if (localX === 0 || localX === CHUNK_SIZE - 1 || localZ === 0 || localZ === CHUNK_SIZE - 1) return false;
                    const isTerrain = (block) => block === 'stone' || block === 'dirt' || block === 'grass';
                    return isTerrain(worldMap.get(keyOf(x + 1, y, z)))
                        && isTerrain(worldMap.get(keyOf(x - 1, y, z)))
                        && isTerrain(worldMap.get(keyOf(x, y + 1, z)))
                        && isTerrain(worldMap.get(keyOf(x, y - 1, z)))
                        && isTerrain(worldMap.get(keyOf(x, y, z + 1)))
                        && isTerrain(worldMap.get(keyOf(x, y, z - 1)));
                }

                function removeBlockVisualOnly(x, y, z) {
                    const k = keyOf(x, y, z);
                    const dyn = dynamicBlockMeshes.get(k);
                    if (dyn) { scene.remove(dyn); dynamicBlockMeshes.delete(k); }
                    const rec = blockInstanceMap.get(k);
                    if (rec && rec.mesh) {
                        rec.mesh.setMatrixAt(rec.idx, _zeroMat4);
                        rec.mesh.instanceMatrix.needsUpdate = true;
                        blockInstanceMap.delete(k);
                    } else if (rec && instancedGroups[rec.type]) {
                        instancedGroups[rec.type].setMatrixAt(rec.idx, _zeroMat4);
                        instancedGroups[rec.type].instanceMatrix.needsUpdate = true;
                        blockInstanceMap.delete(k);
                    }
                }

                function addBlockVisual(x, y, z, type) {
                    const def = BLOCK_TYPES[type];
                    if (!def || (!def.materials && type !== 'herb_plant' && type !== 'brewing_stand') || type === 'monitor') return false;
                    if (type === 'herb_plant' || type === 'brewing_stand') {
                        if (!dynamicBlockMeshes.has(keyOf(x, y, z))) {
                            const proto = chunkGeometries[type];
                            if (!proto || typeof proto.clone !== 'function') return false;
                            const mesh = proto.clone();
                            mesh.position.set(x, type === 'brewing_stand' ? y : (y - 0.5), z);
                            scene.add(mesh);
                            dynamicBlockMeshes.set(keyOf(x, y, z), mesh);
                        }
                        return true;
                    }
                    let geo = def.isThinLayer ? snowLayerGeo : unitBoxGeo;
                    let yPos = def.isThinLayer ? (y - 0.43) : y;
                    let zPos = z;
                    if (type === 'torch') { geo = chunkGeometries.torch; yPos = y - 0.175; }
                    else if (type === 'camera_block') { geo = chunkGeometries.camera_block; }
                    else if (type === 'door') { geo = chunkGeometries.door; yPos = y + 0.5; }
                    else if (type === 'bed') { geo = chunkGeometries.bed; yPos = y - 0.225; zPos = z + 0.5; }
                    const mesh = new THREE.Mesh(geo, def.materials);
                    mesh.position.set(x, yPos, zPos);
                    scene.add(mesh);
                    dynamicBlockMeshes.set(keyOf(x, y, z), mesh);
                    return true;
                }

                function setBlockData(x, y, z, type) {
                    if (Math.abs(x) > WORLD_HALF || Math.abs(z) > WORLD_HALF || y < -30 || y > 300) return;
                    const k = keyOf(x, y, z);
                    const had = worldMap.has(k);
                    indexWorldBlock(x, y, z, type);
                    if (!worldReady) { worldDirty = true; return; }
                    if (had) removeBlockVisualOnly(x, y, z);
                    if (!addBlockVisual(x, y, z, type)) worldDirty = true;
                }

                function removeBlockData(x, y, z) {
                    const k = keyOf(x, y, z);
                    const prev = worldMap.get(k);
                    if (prev === 'herb_plant' && !herbPickupSuppressed) {
                        herbBackpack.herb++;
                        if (typeof addItemToInventory === 'function') addItemToInventory('herb_plant', 1);
                        updateHerbBackpack();
                    }
                    if (worldMap.delete(k)) {
                        unindexWorldBlock(x, y, z);
                        if (!worldReady || prev === 'monitor') { worldDirty = true; return; }
                        removeBlockVisualOnly(x, y, z);
                        [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].forEach(([dx,dy,dz]) => {
                            const nx=x+dx, ny=y+dy, nz=z+dz, neighborKey=keyOf(nx,ny,nz), neighborType=worldMap.get(neighborKey);
                            if ((neighborType==='stone'||neighborType==='dirt'||neighborType==='grass')
                                && !isBuriedTerrainBlock(nx,ny,nz,neighborType)
                                && !blockInstanceMap.has(neighborKey) && !dynamicBlockMeshes.has(neighborKey)) {
                                addBlockVisual(nx,ny,nz,neighborType);
                            }
                        });
                    }
                }

                function getTerrainHeight(x, z) {
                    // В центре (вокруг спавна и загона) ровная поляна y = 3, дальше — плавные холмы
                    const distFromCenter = Math.hypot(x, z);
                    if (distFromCenter < 15) return 3;
                    const blend = Math.min(1, (distFromCenter - 15) / 14);
                    const hill = Math.sin(x * 0.11) * Math.cos(z * 0.11) * 2.4 + Math.sin((x + z) * 0.06) * 1.6;
                    return Math.max(2, Math.round(3 + hill * blend));
                }

                function getSurfaceY(x, z) {
                    const bx = Math.round(x);
                    const bz = Math.round(z);
                    for (let y = 24; y >= 1; y--) {
                        const t = worldMap.get(keyOf(bx, y, bz));
                        if (t && t !== 'snow' && t !== 'leaves') return y + 0.5;
                    }
                    return 3.5;
                }

                function generateChunk(cx, cz) {
                    const cKey = `${cx},${cz}`;
                    if (generatedChunks.has(cKey)) return false;
                    generatedChunks.add(cKey);

                    const startX = cx * CHUNK_SIZE;
                    const startZ = cz * CHUNK_SIZE;
                    for (let x = startX; x < startX + CHUNK_SIZE; x++) {
                        for (let z = startZ; z < startZ + CHUNK_SIZE; z++) {
                            if (Math.abs(x) > WORLD_HALF || Math.abs(z) > WORLD_HALF) continue;
                            const topY = getTerrainHeight(x, z);
                            indexWorldBlock(x, 0, z, 'stone');
                            for (let y = 1; y < topY; y++) {
                                indexWorldBlock(x, y, z, y < topY - 1 ? 'stone' : 'dirt');
                            }
                            const isBeach = topY === 2 && Math.hypot(x, z) > 18;
                            indexWorldBlock(x, topY, z, isBeach ? 'planks' : 'grass');

                            const herbHash = Math.abs((x * 83492791) ^ (z * 297121507)) % 211;
                            if (herbHash === 19 && Math.hypot(x, z) > 12 && !isBeach) indexWorldBlock(x, topY + 1, z, 'herb_plant');

                            // Процедурные деревья в открытом мире
                            const hash = Math.abs((x * 73856093) ^ (z * 19349663)) % 197;
                            if (hash === 7 && Math.hypot(x, z) > 10 && !isBeach) {
                                for (let ty = topY + 1; ty <= topY + 4; ty++) {
                                    indexWorldBlock(x, ty, z, 'wood');
                                }
                                for (let lx = x - 2; lx <= x + 2; lx++) {
                                    for (let lz = z - 2; lz <= z + 2; lz++) {
                                        for (let ly = topY + 4; ly <= topY + 6; ly++) {
                                            if (Math.abs(lx - x) + Math.abs(lz - z) + (ly - (topY + 4)) <= 3) {
                                                if (!(lx === x && lz === z && ly === topY + 4)) {
                                                    const lk = keyOf(lx, ly, lz);
                                                    if (!worldMap.has(lk)) indexWorldBlock(lx, ly, lz, 'leaves');
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    return true;
                }

                function ensureChunksAround(px, pz) {
                    const pcx = Math.floor(px / CHUNK_SIZE);
                    const pcz = Math.floor(pz / CHUNK_SIZE);
                    const ck = `${pcx},${pcz}`;
                    if (ck !== lastPlayerChunkKey) {
                        lastPlayerChunkKey = ck;
                        unloadChunksOutside(px, pz);
                        // Удаляем устаревшие задания, сохраняя актуальные уже сгенерированные чанки.
                        const active = [];
                        chunkLoadQueue.forEach((job) => {
                            if (Math.abs(job.cx - pcx) <= RENDER_CHUNKS_RADIUS && Math.abs(job.cz - pcz) <= RENDER_CHUNKS_RADIUS) active.push(job);
                            else queuedChunks.delete(job.key);
                        });
                        chunkLoadQueue.length = 0;
                        active.sort((a, b) => (Math.abs(a.cx - pcx) + Math.abs(a.cz - pcz)) - (Math.abs(b.cx - pcx) + Math.abs(b.cz - pcz)));
                        chunkLoadQueue.push(...active);
                        // Сначала ближние к игроку чанки, дальние добавляются постепенно.
                        const radius = RENDER_CHUNKS_RADIUS;
                        for (let ring = 0; ring <= radius; ring++) {
                            for (let dx = -radius; dx <= radius; dx++) {
                                for (let dz = -radius; dz <= radius; dz++) {
                                    if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
                                    const cx = pcx + dx, cz = pcz + dz;
                                    const key = `${cx},${cz}`;
                                    const needsGeometry = !generatedChunks.has(key) || (worldReady && !chunkInstanceGroups.has(key));
                                    if (needsGeometry && !queuedChunks.has(key)) {
                                        chunkLoadQueue.push({ cx, cz, key });
                                        queuedChunks.add(key);
                                    }
                                }
                            }
                        }
                    }
                    // По одному чанку за вызов: генерация не блокирует кадр целой областью.
                    const loadInterval = (('ontouchstart' in window) || navigator.maxTouchPoints > 0) ? 100 : 60;
                    if (performance.now() - lastChunkLoadAt < loadInterval) return;
                    const currentX = Math.floor(px / CHUNK_SIZE);
                    const currentZ = Math.floor(pz / CHUNK_SIZE);
                    while (chunkLoadQueue.length) {
                        const job = chunkLoadQueue.shift();
                        queuedChunks.delete(job.key);
                        if (Math.abs(job.cx - currentX) > RENDER_CHUNKS_RADIUS || Math.abs(job.cz - currentZ) > RENDER_CHUNKS_RADIUS) continue;
                        const generatedNow = generateChunk(job.cx, job.cz);
                        if (worldReady && (generatedNow || !chunkInstanceGroups.has(job.key))) addChunkInstances(job.cx, job.cz);
                        lastChunkLoadAt = performance.now();
                        break;
                    }
                }

                function scheduleBlockSceneRebuild() {
                    worldDirty = true;
                    if (!worldReady || blockSceneRebuildScheduled) return;
                    blockSceneRebuildScheduled = true;
                    requestAnimationFrame(() => {
                        blockSceneRebuildScheduled = false;
                        if (worldDirty) rebuildWorldInstances();
                    });
                }

                function addChunkInstances(cx, cz) {
                    const startX = cx * CHUNK_SIZE;
                    const startZ = cz * CHUNK_SIZE;
                    const endX = startX + CHUNK_SIZE;
                    const endZ = startZ + CHUNK_SIZE;
                    const chunkKey = `${cx},${cz}`;
                    const cells = [];
                    const chunkKeys = new Set();
                    const chunkMeshes = [];
                    const indexedKeys = chunkBlockIndex.get(chunkKey);
                    if (indexedKeys) indexedKeys.forEach((key) => {
                        const type = worldMap.get(key);
                        if (!type) return;
                        const [x, y, z] = key.split(',').map(Number);
                        if (type === 'herb_plant' || type === 'brewing_stand') {
                            if (!blockInstanceMap.has(key) && !dynamicBlockMeshes.has(key)) addBlockVisual(x, y, z, type);
                            return;
                        }
                        if (!isBuriedTerrainBlock(x, y, z, type) && !blockInstanceMap.has(key) && !dynamicBlockMeshes.has(key)) cells.push([type, x, y, z]);
                    });
                    if (!cells.length) {
                        chunkInstanceGroups.set(chunkKey, { meshes: chunkMeshes, keys: chunkKeys });
                        return;
                    }
                    const batches = {};
                    cells.forEach(([type, x, y, z]) => {
                        const def = BLOCK_TYPES[type];
                        if (!def?.materials || type === 'monitor') return;
                        if (!batches[type]) batches[type] = [];
                        batches[type].push([x, y, z]);
                    });
                    Object.entries(batches).forEach(([type, positions]) => {
                        const def = BLOCK_TYPES[type];
                        const geo = chunkGeometries[type] || (def.isThinLayer ? snowLayerGeo : unitBoxGeo);
                        const mesh = new THREE.InstancedMesh(geo, def.materials, positions.length);
                        mesh.castShadow = true;
                        mesh.receiveShadow = false;
                        positions.forEach(([x, y, z], index) => {
                            const key = keyOf(x, y, z);
                            blockDummy.position.set(x, def.isThinLayer ? y - 0.43 : y, z);
                            if (type === 'torch') blockDummy.position.y = y - 0.175;
                            else if (type === 'door') blockDummy.position.y = y + 0.5;
                            else if (type === 'bed') { blockDummy.position.y = y - 0.225; blockDummy.position.z = z + 0.5; }
                            blockDummy.scale.set(1, 1, 1);
                            blockDummy.rotation.set(0, 0, 0);
                            blockDummy.updateMatrix();
                            mesh.setMatrixAt(index, blockDummy.matrix);
                            blockInstanceMap.set(key, { mesh, idx: index, chunkKey });
                            chunkKeys.add(key);
                        });
                        mesh.instanceMatrix.needsUpdate = true;
                        scene.add(mesh);
                        chunkMeshes.push(mesh);
                    });
                    chunkInstanceGroups.set(chunkKey, { meshes: chunkMeshes, keys: chunkKeys });
                }

                function unloadChunksOutside(px, pz) {
                    const pcx = Math.floor(px / CHUNK_SIZE);
                    const pcz = Math.floor(pz / CHUNK_SIZE);
                    chunkInstanceGroups.forEach((chunk, key) => {
                        const [cx, cz] = key.split(',').map(Number);
                        if (Math.abs(cx - pcx) <= RENDER_CHUNKS_RADIUS && Math.abs(cz - pcz) <= RENDER_CHUNKS_RADIUS) return;
                        chunk.meshes.forEach(removeInstancedMesh);
                        const indexedKeys = chunkBlockIndex.get(key);
                        if (indexedKeys) indexedKeys.forEach((blockKey) => {
                            const dynamicMesh = dynamicBlockMeshes.get(blockKey);
                            if (dynamicMesh) {
                                scene.remove(dynamicMesh);
                                dynamicBlockMeshes.delete(blockKey);
                            }
                            const rec = blockInstanceMap.get(blockKey);
                            if (rec && rec.chunkKey === key) blockInstanceMap.delete(blockKey);
                        });
                        chunkInstanceGroups.delete(key);
                    });
                }

                function rebuildWorldInstances() {
                    const _t0 = performance.now();
                    Object.keys(instancedGroups).forEach((t) => {
                        removeInstancedMesh(instancedGroups[t]);
                        delete instancedGroups[t];
                    });
                    chunkInstanceGroups.forEach((chunk) => chunk.meshes.forEach(removeInstancedMesh));
                    chunkInstanceGroups.clear();
                    blockInstanceMap.clear();

                    const buckets = {};
                    const pcx = Math.floor(player.pos.x / CHUNK_SIZE);
                    const pcz = Math.floor(player.pos.z / CHUNK_SIZE);
                    const maxBlockDist = (RENDER_CHUNKS_RADIUS + 1) * CHUNK_SIZE;

                    worldMap.forEach((type, k) => {
                        const parts = k.split(',');
                        const bx = parseInt(parts[0], 10);
                        const by = parseInt(parts[1], 10);
                        const bz = parseInt(parts[2], 10);
                        if (Math.abs(bx - pcx * CHUNK_SIZE) > maxBlockDist || Math.abs(bz - pcz * CHUNK_SIZE) > maxBlockDist || isBuriedTerrainBlock(bx, by, bz, type)) return;
                        if (!buckets[type]) buckets[type] = [];
                        buckets[type].push([bx, by, bz]);
                    });

                    const dummyPos = new THREE.Vector3();
                    const dummyUpAxis = new THREE.Vector3(0, 1, 0);
                    const dummyQuat = new THREE.Quaternion();
                    const dummyScale = new THREE.Vector3(1, 1, 1);
                    const mat4 = new THREE.Matrix4();

                    const torchGeo = chunkGeometries.torch;
                    const camGeo = chunkGeometries.camera_block;
                    const doorGeo = chunkGeometries.door;
                    const bedGeo = chunkGeometries.bed;
                    if (window._mergedMonitors) {
                        window._mergedMonitors.forEach((m) => scene.remove(m));
                    }
                    window._mergedMonitors = [];
                    blockInstanceMap.clear();
                    dynamicBlockMeshes.forEach((m) => scene.remove(m));
                    dynamicBlockMeshes.clear();

                    Object.keys(buckets).forEach((type) => {
                        const list = buckets[type];
                        const def = BLOCK_TYPES[type];
                        if (!def || !def.materials || list.length === 0) return;
                        if (type === 'monitor') {
                            const monSet = new Set(list.map(([x, y, z]) => keyOf(x, y, z)));
                            const vis = new Set();
                            const dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
                            list.forEach(([sx, sy, sz]) => {
                                const sk = keyOf(sx, sy, sz);
                                if (vis.has(sk)) return;
                                vis.add(sk);
                                const q = [[sx, sy, sz]];
                                let minX = sx, maxX = sx, minY = sy, maxY = sy, minZ = sz, maxZ = sz;
                                while (q.length > 0) {
                                    const [cx, cy, cz] = q.shift();
                                    minX = Math.min(minX, cx); maxX = Math.max(maxX, cx);
                                    minY = Math.min(minY, cy); maxY = Math.max(maxY, cy);
                                    minZ = Math.min(minZ, cz); maxZ = Math.max(maxZ, cz);
                                    dirs.forEach(([dx, dy, dz]) => {
                                        const nk = keyOf(cx + dx, cy + dy, cz + dz);
                                        if (monSet.has(nk) && !vis.has(nk)) { vis.add(nk); q.push([cx + dx, cy + dy, cz + dz]); }
                                    });
                                }
                                const w = maxX - minX + 1, h = maxY - minY + 1, d = maxZ - minZ + 1;
                                const mMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), def.materials);
                                mMesh.position.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
                                mMesh.castShadow = true;
                                mMesh.receiveShadow = true;
                                scene.add(mMesh);
                                window._mergedMonitors.push(mMesh);
                            });
                            return;
                        }

                        let geo = def.isThinLayer ? snowLayerGeo : unitBoxGeo;
                        if (type === 'torch') geo = torchGeo;
                        else if (type === 'camera_block') geo = camGeo;
                        else if (type === 'door') geo = doorGeo;
                        else if (type === 'bed') geo = bedGeo;

                        const im = new THREE.InstancedMesh(geo, def.materials, list.length);
                        im.castShadow = true;
                        im.receiveShadow = false;
                        if (type === 'door') doorIndexMap.clear();
                        for (let i = 0; i < list.length; i++) {
                            const [bx, by, bz] = list[i];
                            let xPos = bx;
                            let yPos = def.isThinLayer ? (by - 0.43) : by;
                            let zPos = bz;
                            dummyQuat.x = 0; dummyQuat.y = 0; dummyQuat.z = 0; dummyQuat.w = 1;
                            if (type === 'torch') yPos = by - 0.175;
                            else if (type === 'door') {
                                yPos = by + 0.5;
                                if (openDoors.has(keyOf(bx, by, bz))) {
                                    dummyQuat.setFromAxisAngle(dummyUpAxis, Math.PI * 0.5);
                                    xPos = bx - 0.41;
                                    zPos = bz + 0.41;
                                }
                            }
                            else if (type === 'bed') { yPos = by - 0.225; zPos = bz + 0.5; }
                            dummyPos.set(xPos, yPos, zPos);
                            mat4.compose(dummyPos, dummyQuat, dummyScale);
                            im.setMatrixAt(i, mat4);
                            blockInstanceMap.set(keyOf(bx, by, bz), { type, idx: i });
                        }
                        im.instanceMatrix.needsUpdate = true;
                        scene.add(im);
                        instancedGroups[type] = im;
                    });

                    worldDirty = false;
                    worldReady = true;
                    const _summary = Object.keys(buckets).map((k) => `${k}:${buckets[k].length}`).join(', ');
                    console.warn(`[RENDER] rebuildWorldInstances за ${(performance.now() - _t0).toFixed(1)}ms | блоков: ${_summary}`);
                }

                // Первичная генерация центральных чанков открытого мира
                for (let cx = -2; cx <= 2; cx++) {
                    for (let cz = -2; cz <= 2; cz++) {
                        generateChunk(cx, cz);
                    }
                }

                // Загон для овечек
                for (let x = 6; x <= 12; x++) {
                    setBlockData(x, 4, -8, 'planks');
                    if (x !== 9) setBlockData(x, 4, -2, 'planks');
                }
                for (let z = -8; z <= -2; z++) {
                    setBlockData(6, 4, z, 'planks');
                    setBlockData(12, 4, z, 'planks');
                }

                // =================================================================
                // ПРЕСЕТЫ ПЕРСОНАЖЕЙ (ЛЫСЫЙ МУЖИК + АНИМЕ-ГЕРОИ И 12 ДЕВОЧЕК)
                // =================================================================
                // Конфиг дополнительных/кастомных 3D-деталей тела девочки (можно добавлять свои объекты)
const playerSkinConfig = Object.assign({}, PRESETS.bald_man);

                // =================================================================
                // СБОРКА ДЕТАЛИЗИРОВАННОЙ 3D-МОДЕЛИ ПЕРСОНАЖА
                // =================================================================

                console.warn('[FEMALE_BODY_JSON] Загружен в startGameEngine');


                function buildHumanoidRig(cfg, options = {}) {
                    const isPlayer = !!options.isPlayer;
                    const root = new THREE.Group();
                    if (cfg && cfg.glbUrl) {
                        const bodyPivot = new THREE.Group();
                        const torsoGroup = new THREE.Group();
                        const headGroup = new THREE.Group();
                        const leftArmPivot = new THREE.Group();
                        const rightArmPivot = new THREE.Group();
                        const leftLegPivot = new THREE.Group();
                        const rightLegPivot = new THREE.Group();
                        const leftArmTrigger = new THREE.Object3D();
                        const rightArmTrigger = new THREE.Object3D();
                        leftArmTrigger.name = 'GLB_LeftHandTrigger';
                        rightArmTrigger.name = 'GLB_RightHandTrigger';
                        const glbChestAnchor = new THREE.Group();
                        const glbHipsAnchor = new THREE.Group();
                        const _defaultGlbSkin = (window._glbSkinColorOverride) || (cfg && cfg.skinColor) || '#f2dfd8';
                        const glbSkinMat = new THREE.MeshPhongMaterial({ color: _defaultGlbSkin, shininess: 14, specular: 0x1a1a1a });
                        glbSkinMat.userData._isGlbSkinMat = true;
                        const glbSphere = new THREE.SphereGeometry(0.115, 22, 16);
                        const glbLeftBreast = new THREE.Mesh(glbSphere, glbSkinMat);
                        const glbRightBreast = new THREE.Mesh(glbSphere, glbSkinMat);
                        const glbLeftButtGeo = glbSphere.clone();
                        const glbRightButtGeo = glbSphere.clone();
                        glbLeftButtGeo.userData._origPos = new Float32Array(glbLeftButtGeo.attributes.position.array);
                        glbRightButtGeo.userData._origPos = new Float32Array(glbRightButtGeo.attributes.position.array);
                        const glbLeftButt = new THREE.Mesh(glbLeftButtGeo, glbSkinMat);
                        const glbRightButt = new THREE.Mesh(glbRightButtGeo, glbSkinMat);
                        glbLeftBreast.position.set(0.085, 0.08, 0.11);
                        glbRightBreast.position.set(-0.085, 0.08, 0.11);
                        glbLeftButt.position.set(0.085, -0.02, -0.10);
                        glbRightButt.position.set(-0.085, -0.02, -0.10);
                        glbLeftBreast.visible = true;
                        glbRightBreast.visible = true;
                        glbLeftButt.visible = true;
                        glbRightButt.visible = true;
                        [glbLeftBreast, glbRightBreast, glbLeftButt, glbRightButt].forEach((m) => {
                            m.castShadow = true;
                            m.receiveShadow = true;
                            m.userData._basePos = m.position.clone();
                            m.userData._baseScale = m.scale.clone();
                        });
                        glbChestAnchor.add(glbLeftBreast, glbRightBreast);
                        glbHipsAnchor.add(glbLeftButt, glbRightButt);
                        window.gameLogTag?.('info', 'КОСТИ', 'Риг персонажа и 3D-модель собраны', { hasGlb: true });
                torsoGroup.add(glbChestAnchor, glbHipsAnchor);
                        bodyPivot.add(torsoGroup, headGroup, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot);
                        root.add(bodyPivot);
                        const bones = {};
                        const boneBaseRot = {};
                        const boneBaseQuat = {};
                        const boneParentWorldQuat = {};
                        const boneBaseScale = {};
                        const fingerBones = [];
                        let faceMorphMesh = null;
                        let glbWalkSwing = 0;
                        const _qTmp = new THREE.Quaternion();
                        const _qParentInv = new THREE.Quaternion();
                        const _qDelta = new THREE.Quaternion();
                        const _eTmp = new THREE.Euler(0, 0, 0, 'XYZ');
                        const _vTmp = new THREE.Vector3();
                        // Apply a rotation defined in character/model space (X=pitch, Y=yaw, Z=roll)
                        // on top of the bone's rest orientation, independent of Blender bone roll.
                        const applyCharSpaceRot = (key, rx, ry, rz) => {
                            const b = bones[key];
                            const q0 = boneBaseQuat[key];
                            const qp = boneParentWorldQuat[key];
                            if (!b || !q0 || !qp) return;
                            _eTmp.set(rx, ry, rz, 'XYZ');
                            _qDelta.setFromEuler(_eTmp);
                            _qParentInv.copy(qp).invert();
                            _qTmp.copy(_qParentInv).multiply(_qDelta).multiply(qp).multiply(q0);
                            b.quaternion.copy(_qTmp);
                        };
                        const rigObj = {
                            root,
                            bodyPivot,
                            torsoGroup,
                            headGroup,
                            leftArmPivot,
                            rightArmPivot,
                            leftLegPivot,
                            rightLegPivot,
                            leftArmTrigger,
                            rightArmTrigger,
                            leftHand: leftArmTrigger,
                            rightHand: rightArmTrigger,
                            isFemale: true,
                            isGlb: true,
                            leftBreast: glbLeftBreast,
                            rightBreast: glbRightBreast,
                            leftButt: glbLeftButt,
                            rightButt: glbRightButt,
                            shoutMouth: null,
                            normalMouth: null,
                            updateProportions(bust = 1, waist = 1, jiggle = 0, waistFlex = 0, butt = (typeof animeButtScale !== 'undefined' ? animeButtScale : 1)) {
                                const b = Math.max(0.01, bust || 1);
                                const j = jiggle || 0;
                                glbLeftBreast.visible = b > 0.02;
                                glbRightBreast.visible = b > 0.02;
                                const sL = window._calcBustScale ? window._calcBustScale(b, j, 1) : [b, b * (1 - j * 0.25), b * (1 + j * 0.25)];
                                const sR = window._calcBustScale ? window._calcBustScale(b, j, -1) : [b, b * (1 - j * 0.25), b * (1 + j * 0.25)];
                                glbLeftBreast.scale.set(sL[0], sL[1], sL[2]);
                                glbRightBreast.scale.set(sR[0], sR[1], sR[2]);
                                const bsx = (typeof animeBustX !== 'undefined' ? animeBustX : 0);
                                const bsy = (typeof animeBustY !== 'undefined' ? animeBustY : 0);
                                const bsz = (typeof animeBustZ !== 'undefined' ? animeBustZ : 0);
                                glbLeftBreast.position.set(0.085 + bsx, 0.08 + bsy, 0.11 + bsz);
                                glbRightBreast.position.set(-(0.085 + bsx), 0.08 + bsy, 0.11 + bsz);
                                const bt = Math.max(0, butt ?? 1);
                                const bj = j * (typeof animeButtJiggleMult !== 'undefined' ? animeButtJiggleMult : 1);
                                glbLeftButt.visible = bt > 0.02;
                                glbRightButt.visible = bt > 0.02;
                                const s = Math.max(0.01, bt);
                                glbLeftButt.scale.set(s * (1 + Math.abs(bj) * 0.14), s * (1 - bj * 0.35), s * (1 + bj * 0.35));
                                glbRightButt.scale.set(s * (1 + Math.abs(bj) * 0.14), s * (1 - bj * 0.35), s * (1 + bj * 0.35));
                                const isHeldNow = bodyPivot.rotation.x > 0.5;
                                const glbUrlStr = (cfg && cfg.glbUrl) || '';
                                const charKey = /prinz_eugen/i.test(glbUrlStr) ? 'prinz_eugen' : (/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test(glbUrlStr) ? 'ichinose_asuna' : (/nieko/i.test(glbUrlStr) ? 'nieko' : null));
                                const bodyCfgs = window.CHARACTER_BODY_HOLD_CONFIGS || (window.CHARACTER_BODY_HOLD_CONFIGS = {
                                    nieko: {
                                        scale: 1.18,
                                        butt: { x: 0.01, y: 0.00, z: 0.08 },
                                        buttHeld: { x: 0.01, y: 0.00, z: 0.08 }
                                    },
                                    prinz_eugen: {
                                        scale: 0.85,
                                        butt: { x: 0.01, y: 0.07, z: 0.07 },
                                        buttHeld: { x: 0.03, y: 0.06, z: 0.13 }
                                    },
                                    ichinose_asuna: {
                                        scale: 1.0,
                                        butt: { x: 0.01, y: 0.07, z: 0.07 },
                                        buttHeld: { x: 0.03, y: 0.06, z: 0.13 }
                                    }
                                });
                                const charCfg = charKey ? bodyCfgs[charKey] : null;
                                const useCustomButt = !!window._buttSlidersTouched;
                                const buttSrc = charCfg && !useCustomButt ? (isHeldNow ? charCfg.buttHeld : charCfg.butt) : null;
                                const bx = (buttSrc ? buttSrc.x : (isHeldNow ? (typeof animeButtX !== 'undefined' ? animeButtX : 0.03) : 0.01)) + (window._buttSpread || 0);
                                const by = buttSrc ? buttSrc.y : (isHeldNow ? (typeof animeButtY !== 'undefined' ? animeButtY : 0.06) : 0.07);
                                const bz = buttSrc ? buttSrc.z : (isHeldNow ? (typeof animeButtZ !== 'undefined' ? animeButtZ : 0.13) : 0.07);
                                const zOff = -(0.095 + 0.032 * Math.min(bt, 6) + bj * 0.045) + bz;
                                const xOff = 0.085 + 0.014 * Math.min(bt, 5) + bx + Math.abs(bj) * 0.02;
                                const yOff = -0.02 + by + bj * 0.045;
                                glbLeftButt.position.set(xOff, yOff, zOff);
                                glbRightButt.position.set(-xOff, yOff, zOff);
                            },
                            updateRig(state) {
                                const walk = state?.walkPhase ?? 0;
                                const spd = Math.min(1, state?.speed ?? 0);
                                glbWalkSwing = Math.sin(walk) * 0.5 * spd;
                                if (bones.hips) {
                                    bodyPivot.position.y = Math.abs(Math.cos(walk)) * 0.025 * spd;
                                }
                                const isHeldScale = bodyPivot.rotation.x > 0.5;
                                const targetGirlScale = isHeldScale
                                    ? (typeof window._girlHeldScale === 'number' ? window._girlHeldScale : (typeof window._girlWorldScale === 'number' ? window._girlWorldScale : 1))
                                    : (typeof window._girlWorldScale === 'number' ? window._girlWorldScale : 1);
                                if (root && Math.abs(root.scale.x - targetGirlScale) > 0.001) {
                                    root.scale.setScalar(targetGirlScale);
                                }
                            }
                        };
                        const startGlbLoad = () => {
                            if (typeof THREE.GLTFLoader !== 'function') {
                                const sc = document.createElement('script');
                                sc.src = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js';
                                sc.onload = startGlbLoad;
                                sc.onerror = () => console.warn('[GLB_MODEL] Не удалось загрузить GLTFLoader.js');
                                document.head.appendChild(sc);
                                return;
                            }
                            const gltfLoader = new THREE.GLTFLoader();
                            const _onGlbLoaded = (gltf) => {
                                const model = gltf.scene;
                                model.rotation.x = 0;
                                const glbUrlLoad = (cfg && cfg.glbUrl) || '';
                                const charKeyLoad = /prinz_eugen/i.test(glbUrlLoad) ? 'prinz_eugen' : (/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test(glbUrlLoad) ? 'ichinose_asuna' : (/nieko/i.test(glbUrlLoad) ? 'nieko' : null));
                                const charScale = charKeyLoad && window.CHARACTER_BODY_HOLD_CONFIGS && window.CHARACTER_BODY_HOLD_CONFIGS[charKeyLoad]
                                    ? window.CHARACTER_BODY_HOLD_CONFIGS[charKeyLoad].scale
                                    : (/prinz_eugen/i.test(glbUrlLoad) ? 0.85 : 1.18);
                                model.scale.setScalar(charScale);
                                model.position.set(0, -0.08, 0);
                                model.updateMatrixWorld(true);
                                model.traverse((o) => {
                                    if (o.isMesh) {
                                        const mats = Array.isArray(o.material) ? o.material : [o.material];
                                        const isOutline = mats.some((m) => m && /outline/i.test(m.name || '')) || /outline/i.test(o.name || '');
                                        if (isOutline) {
                                            o.visible = false;
                                            return;
                                        }
                                        o.castShadow = true;
                                        o.receiveShadow = true;
                                        o.frustumCulled = false;
                                        const convMats = mats.map((m) => {
                                            if (!m) return m;
                                            // Convert KHR_materials_unlit (MeshBasicMaterial) so the character receives real shadows & lighting
                                            if (m.isMeshBasicMaterial) {
                                                const nm = new THREE.MeshLambertMaterial({
                                                    name: m.name || '',
                                                    color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
                                                    map: m.map || null,
                                                    transparent: !!m.transparent,
                                                    opacity: m.opacity !== undefined ? m.opacity : 1,
                                                    alphaTest: m.alphaTest || 0,
                                                    side: THREE.DoubleSide,
                                                    skinning: !!o.isSkinnedMesh,
                                                    morphTargets: !!(o.morphTargetInfluences && o.morphTargetInfluences.length)
                                                });
                                                return nm;
                                            }
                                            m.side = THREE.DoubleSide;
                                            return m;
                                        });
                                        o.material = Array.isArray(o.material) ? convMats : convMats[0];
                                        if (o.morphTargetInfluences && o.morphTargetInfluences.length >= 120 && !faceMorphMesh) {
                                            faceMorphMesh = o;
                                        }
                                    }
                                    if (o.isBone) {
                                        const n = o.name;
                                        const saveBone = (key) => {
                                            bones[key] = o;
                                            boneBaseRot[key] = o.rotation.clone();
                                            boneBaseQuat[key] = o.quaternion.clone();
                                            const pq = new THREE.Quaternion();
                                            if (o.parent) o.parent.getWorldQuaternion(pq);
                                            boneParentWorldQuat[key] = pq;
                                        };
                                        if (/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') && /^BackHair/i.test(n)) {
                                            o.scale.set(1.0, 0.38, 0.38);
                                        }
                                        if (/^(Hips|J_Bip_C_Hips)/i.test(n) && !bones.hips) { saveBone('hips'); boneBaseScale.hips = o.scale.clone(); }
                                        else if (/^(Chest|J_Bip_C_UpperChest|J_Bip_C_Chest)/i.test(n) && !bones.chest) saveBone('chest');
                                        else if (/^(Head_|J_Bip_C_Head_\d+$)/i.test(n) && !bones.head) saveBone('head');
                                        else if (/^(LeftEye_|J_Adj_L_FaceEye_\d+$|Eye[._]?L_)/i.test(n) && !bones.eyeL) saveBone('eyeL');
                                        else if (/^(RightEye_|J_Adj_R_FaceEye_\d+$|Eye[._]?R_)/i.test(n) && !bones.eyeR) saveBone('eyeR');
                                        else if (/^(Upper_arm_L|J_Bip_L_UpperArm_\d+$|Arm[._]?L_)/i.test(n) && !bones.armL) saveBone('armL');
                                        else if (/^(Upper_arm_R|J_Bip_R_UpperArm_\d+$|Arm[._]?R_)/i.test(n) && !bones.armR) saveBone('armR');
                                        else if (/^(Lower_arm_L_|J_Bip_L_LowerArm_\d+$|Elbow[._]?L_)/i.test(n) && !bones.foreL) saveBone('foreL');
                                        else if (/^(Lower_arm_R_|J_Bip_R_LowerArm_\d+$|Elbow[._]?R_)/i.test(n) && !bones.foreR) saveBone('foreR');
                                        else if ((/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') ? /^Leg[._]?L_/i : /^(Upper_leg_L|J_Bip_L_UpperLeg_\d+$|Thigh[._]?L_)/i).test(n) && !bones.legL) saveBone('legL');
                                        else if ((/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') ? /^Leg[._]?R_/i : /^(Upper_leg_R|J_Bip_R_UpperLeg_\d+$|Thigh[._]?R_)/i).test(n) && !bones.legR) saveBone('legR');
                                        else if ((/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') ? /^Knee[._]?L_/i : /^(lower_leg_L_|J_Bip_L_LowerLeg_\d+$|Leg[._]?L_)/i).test(n) && !bones.shinL) saveBone('shinL');
                                        else if ((/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') ? /^Knee[._]?R_/i : /^(lower_leg_R_|J_Bip_R_LowerLeg_\d+$|Leg[._]?R_)/i).test(n) && !bones.shinR) saveBone('shinR');
                                        else if (/^(Oppi_L_|J_Sec_L_Bust1_|Boob\.?L_(?!end))/i.test(n) && !bones.oppiL) { bones.oppiL = o; boneBaseScale.oppiL = o.scale.clone(); }
                                        else if (/^(Oppi_R_|J_Sec_R_Bust1_|Boob\.?R_(?!end))/i.test(n) && !bones.oppiR) { bones.oppiR = o; boneBaseScale.oppiR = o.scale.clone(); }
                                        else if (/^Butt\.?L_(?!end)/i.test(n) && !bones.buttL) { bones.buttL = o; boneBaseScale.buttL = o.scale.clone(); }
                                        else if (/^Butt\.?R_(?!end)/i.test(n) && !bones.buttR) { bones.buttR = o; boneBaseScale.buttR = o.scale.clone(); }
                                        else if (/^(Hand_L_|J_Bip_L_Hand_\d+$|Wrist[._]?L_)/i.test(n) && !bones.handL) { saveBone('handL'); leftArmTrigger.position.set(0, 0.05, 0); o.add(leftArmTrigger); }
                                        else if (/^(Hand_R_|J_Bip_R_Hand_\d+$|Wrist[._]?R_)/i.test(n) && !bones.handR) { saveBone('handR'); rightArmTrigger.position.set(0, 0.05, 0); o.add(rightArmTrigger); }
                                        else if (/^(Thumb|Index|Middle|Ring|Little)\s+(Proximal|Intermediate|Distal)\.[LR]/i.test(n)) {
                                            fingerBones.push({
                                                bone: o,
                                                restQuat: o.quaternion.clone(),
                                                isThumb: /^Thumb/i.test(n),
                                                isProximal: /Proximal/i.test(n),
                                                isLeft: /\.L/i.test(n)
                                            });
                                        } else if (/^J_Bip_([LR])_(Thumb|Index|Middle|Ring|Little)([123])_\d+$/i.test(n)) {
                                            const mF = n.match(/^J_Bip_([LR])_(Thumb|Index|Middle|Ring|Little)([123])_\d+$/i);
                                            fingerBones.push({
                                                bone: o,
                                                restQuat: o.quaternion.clone(),
                                                isThumb: mF[2] === 'Thumb',
                                                isProximal: mF[3] === '1',
                                                isLeft: mF[1] === 'L'
                                            });
                                        }
                                    }
                                });
                                // In bent-over/carry pose, raise arms high UP (-Z) and back toward the player (-Y).
                                // In standing pose, keep arms naturally lowered along the torso.
                                const armRestUp = 1.42;
                                const armRestDown = 1.32;
                                let firstMesh = null;
                                model.traverse((o) => { if (o.isMesh && o.visible && !firstMesh) firstMesh = o; });
                                if (firstMesh) {
                                    firstMesh.onBeforeRender = () => {
                                        const cl = (v, m = 1.55) => Math.max(-m, Math.min(m, v || 0));
                                        // Keep breast/butt anchors aligned to bone positions in torsoGroup local space
                                        // so Hips_04's ~180° Y rotation does NOT flip the butt to the front.
                                        if (bones.chest) {
                                            bones.chest.getWorldPosition(_vTmp);
                                            torsoGroup.worldToLocal(_vTmp);
                                            glbChestAnchor.position.copy(_vTmp);
                                        }
                                        if (bones.hips) {
                                            bones.hips.getWorldPosition(_vTmp);
                                            torsoGroup.worldToLocal(_vTmp);
                                            glbHipsAnchor.position.copy(_vTmp);
                                        }
                                        if (bones.head) {
                                            applyCharSpaceRot(
                                                'head',
                                                cl(rigObj.headGroup.rotation.x, 1.35),
                                                cl(rigObj.headGroup.rotation.y, 1.2),
                                                cl(rigObj.headGroup.rotation.z, 0.8)
                                            );
                                        }
                                        const isBentPose = rigObj.bodyPivot.rotation.x > 0.5;
                                        if (isBentPose) {
                                            const isUdHug = (typeof shakeMode !== 'undefined' && shakeMode === 'ud' && typeof carriedEntity !== 'undefined' && carriedEntity && carriedEntity.rig === rigObj);
                                            const isUd2Pose = (typeof shakeMode !== 'undefined' && shakeMode === 'ud2' && typeof carriedEntity !== 'undefined' && carriedEntity && carriedEntity.rig === rigObj);
                                            if (isUdHug || isUd2Pose) {
                                                // In H (ud) & J (ud2) modes: legs wrapped behind player's back, arms hug with bent elbows
                                                applyCharSpaceRot('legL', cl(rigObj.leftLegPivot.rotation.x, 1.55), 0, isUd2Pose ? 0.25 : 0.28);
                                                applyCharSpaceRot('legR', cl(rigObj.rightLegPivot.rotation.x, 1.55), 0, isUd2Pose ? -0.25 : -0.28);
                                                if (bones.shinL) applyCharSpaceRot('shinL', isUd2Pose ? 1.78 : 1.68, 0, isUd2Pose ? -0.58 : -0.52);
                                                if (bones.shinR) applyCharSpaceRot('shinR', isUd2Pose ? 1.78 : 1.68, 0, isUd2Pose ? 0.58 : 0.52);
                                                // In J mode, arms slightly lower than H mode; elbows bent identically
                                                const aPitch = isUd2Pose ? 0.95 : 1.06;
                                                const aRoll = isUd2Pose ? 0.72 : 0.76;
                                                applyCharSpaceRot('armL', aPitch, -0.32, aRoll);
                                                applyCharSpaceRot('armR', aPitch, 0.32, -aRoll);
                                                if (bones.foreL) applyCharSpaceRot('foreL', 0.38, -1.44, 0.16);
                                                if (bones.foreR) applyCharSpaceRot('foreR', 0.38, 1.44, -0.16);
                                            } else {
                                                // Kneeling pose: thighs spread outward to the sides, shins bent back on the ground
                                                applyCharSpaceRot('legL', cl(rigObj.leftLegPivot.rotation.x, 1.55), 0, 0.48);
                                                applyCharSpaceRot('legR', cl(rigObj.rightLegPivot.rotation.x, 1.55), 0, -0.48);
                                                if (bones.shinL) applyCharSpaceRot('shinL', 1.48, 0, 0.22);
                                                if (bones.shinR) applyCharSpaceRot('shinR', 1.48, 0, -0.22);
                                                if (bones.foreL) applyCharSpaceRot('foreL', 0, 0, 0);
                                                if (bones.foreR) applyCharSpaceRot('foreR', 0, 0, 0);
                                                applyCharSpaceRot(
                                                    'armL',
                                                    -2.15 + cl(rigObj.leftArmPivot.rotation.x, 0.6),
                                                    0,
                                                    armRestUp + cl(rigObj.leftArmPivot.rotation.z, 0.25)
                                                );
                                                applyCharSpaceRot(
                                                    'armR',
                                                    -2.15 + cl(rigObj.rightArmPivot.rotation.x, 0.6),
                                                    0,
                                                    -armRestUp + cl(rigObj.rightArmPivot.rotation.z, 0.25)
                                                );
                                            }
                                            // Close hands into fists while held
                                            for (let fi = 0; fi < fingerBones.length; fi++) {
                                                const fb = fingerBones[fi];
                                                if (fb.isThumb) {
                                                    _eTmp.set(fb.isProximal ? -0.55 : -0.80, 0, fb.isLeft ? -0.35 : 0.35, 'XYZ');
                                                } else {
                                                    _eTmp.set(fb.isProximal ? -1.45 : -1.55, 0, 0, 'XYZ');
                                                }
                                                _qDelta.setFromEuler(_eTmp);
                                                fb.bone.quaternion.copy(fb.restQuat).multiply(_qDelta);
                                            }
                                        } else {
                                            applyCharSpaceRot('legL', cl(rigObj.leftLegPivot.rotation.x + glbWalkSwing, 1.55), 0, 0);
                                            applyCharSpaceRot('legR', cl(rigObj.rightLegPivot.rotation.x - glbWalkSwing, 1.55), 0, 0);
                                            if (bones.shinL) applyCharSpaceRot('shinL', 0, 0, 0);
                                            if (bones.shinR) applyCharSpaceRot('shinR', 0, 0, 0);
                                            // Nieko is already in a natural lowered rest pose (not flat T-pose like model_rigged.glb),
                                            // except her left forearm is artist-posed bent up across her chest — straighten it down to match the right arm.
                                            const isNiekoWalk = /nieko/i.test((cfg && cfg.glbUrl) || '');
                                            if (bones.foreL) applyCharSpaceRot('foreL', isNiekoWalk ? 1.05 : 0, isNiekoWalk ? -0.25 : 0, isNiekoWalk ? 0.35 : 0);
                                            if (bones.foreR) applyCharSpaceRot('foreR', 0, 0, 0);
                                            const curArmDown = isNiekoWalk ? 0 : armRestDown;
                                            applyCharSpaceRot(
                                                'armL',
                                                cl(rigObj.leftArmPivot.rotation.x + glbWalkSwing, 1.35),
                                                0,
                                                -curArmDown + cl(rigObj.leftArmPivot.rotation.z, 0.35)
                                            );
                                            applyCharSpaceRot(
                                                'armR',
                                                cl(rigObj.rightArmPivot.rotation.x - glbWalkSwing, 1.35),
                                                0,
                                                curArmDown + cl(rigObj.rightArmPivot.rotation.z, 0.35)
                                            );
                                            for (let fi = 0; fi < fingerBones.length; fi++) {
                                                fingerBones[fi].bone.quaternion.copy(fingerBones[fi].restQuat);
                                            }
                                        }
                                        // Panting mouth & blissful half-closed eyes while shaking
                                        const isShakingNow = (typeof shakeMode !== 'undefined' && shakeMode !== 'none' && typeof carriedEntity !== 'undefined' && carriedEntity && carriedEntity.rig === rigObj);
                                        if (faceMorphMesh && faceMorphMesh.morphTargetInfluences) {
                                            const mt = faceMorphMesh.morphTargetInfluences;
                                            if (isShakingNow) {
                                                const pt = (typeof shakePhase !== 'undefined' ? shakePhase : performance.now() * 0.008);
                                                const pant = 0.45 + 0.45 * (0.5 + 0.5 * Math.sin(pt * 0.95));
                                                if (mt.length > 88) mt[88] = pant;
                                                if (mt.length > 118) mt[118] = 0.62 + 0.16 * Math.sin(pt * 0.45);
                                                if (mt.length > 96) mt[96] = 0.22;
                                            } else {
                                                if (mt.length > 88) mt[88] *= 0.85;
                                                if (mt.length > 118) mt[118] *= 0.85;
                                                if (mt.length > 96) mt[96] *= 0.85;
                                            }
                                        }
                                        if (bones.eyeL) {
                                            applyCharSpaceRot('eyeL', isShakingNow ? -0.22 : 0, 0, 0);
                                        }
                                        if (bones.eyeR) {
                                            applyCharSpaceRot('eyeR', isShakingNow ? -0.22 : 0, 0, 0);
                                        }
                                        // Always-visible X-ray debug markers on bust/butt bones + strong visible jiggle
                                        const ensureBoneDot = (key, bone, colorHex) => {
                                            if (!/^(localhost|127\.0\.0\.1|::1|)$/i.test((typeof location !== 'undefined' && location.hostname) || '')) return;
                                            const host = (rigObj && rigObj.group) || model;
                                            if (!bone || !host) return;
                                            if (!host.userData) host.userData = {};
                                            let dot = host.userData['_jiggleDot_' + key];
                                            if (!dot) {
                                                dot = new THREE.Mesh(
                                                    new THREE.SphereGeometry(0.10, 14, 12),
                                                    new THREE.MeshBasicMaterial({ color: colorHex, depthTest: false, depthWrite: false, fog: false, transparent: true, opacity: 0.95 })
                                                );
                                                dot.renderOrder = 9999;
                                                dot.frustumCulled = false;
                                                host.add(dot);
                                                host.userData['_jiggleDot_' + key] = dot;
                                            }
                                            if (!ensureBoneDot._tmp) ensureBoneDot._tmp = new THREE.Vector3();
                                            bone.getWorldPosition(ensureBoneDot._tmp);
                                            host.worldToLocal(ensureBoneDot._tmp);
                                            dot.position.copy(ensureBoneDot._tmp);
                                        };
                                        const isPrinzJiggle = /prinz_eugen|ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '');
                                        if (isPrinzJiggle && ((bones.oppiL && boneBaseScale.oppiL) || (bones.oppiR && boneBaseScale.oppiR))) {
                                            ensureBoneDot('oppiL', bones.oppiL, 0x00e5ff);
                                            ensureBoneDot('oppiR', bones.oppiR, 0x00e5ff);
                                            const bMul = Math.max(0.4, Math.min(2.5, typeof animeBustScale !== 'undefined' ? animeBustScale : 1));
                                            const bjMul = typeof animeBustJiggleMult !== 'undefined' ? animeBustJiggleMult : 1;
                                            let jWave = 0;
                                            if (isShakingNow) {
                                                const pt = typeof shakePhase !== 'undefined' ? shakePhase : performance.now() * 0.016;
                                                jWave = Math.sin(pt - 0.45) * 0.72 * bjMul;
                                            } else if (Math.abs(glbWalkSwing) > 0.01) {
                                                jWave = glbWalkSwing * 0.35 * bjMul;
                                            }
                                            const jPhase = typeof shakePhase !== 'undefined' ? shakePhase : performance.now() * 0.016;
                                            const jUp = isShakingNow ? Math.sin(jPhase - 0.30) * 0.055 * bjMul : jWave * 0.030;
                                            if (bones.oppiL && boneBaseScale.oppiL) {
                                                const bs = boneBaseScale.oppiL;
                                                if (!bones.oppiL.userData._basePos) bones.oppiL.userData._basePos = bones.oppiL.position.clone();
                                                const bp = bones.oppiL.userData._basePos;
                                                bones.oppiL.position.set(bp.x, bp.y + jUp, bp.z);
                                                bones.oppiL.scale.set(bs.x * bMul, bs.y * bMul, bs.z * bMul);
                                            }
                                            if (bones.oppiR && boneBaseScale.oppiR) {
                                                const bs = boneBaseScale.oppiR;
                                                if (!bones.oppiR.userData._basePos) bones.oppiR.userData._basePos = bones.oppiR.position.clone();
                                                const bp = bones.oppiR.userData._basePos;
                                                bones.oppiR.position.set(bp.x, bp.y + jUp, bp.z);
                                                bones.oppiR.scale.set(bs.x * bMul, bs.y * bMul, bs.z * bMul);
                                            }
                                        }
                                        // Animate built-in GLB butt bones (Butt.L_*, Butt.R_*) if present
                                        if (isPrinzJiggle && ((bones.buttL && boneBaseScale.buttL) || (bones.buttR && boneBaseScale.buttR))) {
                                            ensureBoneDot('buttL', bones.buttL, 0xfde047);
                                            ensureBoneDot('buttR', bones.buttR, 0xfde047);
                                            if (bones.handL || bones.wristL) ensureBoneDot('handL', bones.handL || bones.wristL, 0x38bdf8);
                                            if (bones.handR || bones.wristR) ensureBoneDot('handR', bones.handR || bones.wristR, 0x38bdf8);
                                            const btMul = Math.max(0.4, Math.min(2.5, typeof animeButtScale !== 'undefined' ? animeButtScale : 1));
                                            const btjMul = typeof animeButtJiggleMult !== 'undefined' ? animeButtJiggleMult : 1;
                                            let btWave = 0;
                                            if (isShakingNow) {
                                                const pt = typeof shakePhase !== 'undefined' ? shakePhase : performance.now() * 0.016;
                                                btWave = Math.sin(pt - 0.65) * 0.82 * btjMul;
                                            } else if (Math.abs(glbWalkSwing) > 0.01) {
                                                btWave = glbWalkSwing * 0.40 * btjMul;
                                            }
                                            const btPhase = typeof shakePhase !== 'undefined' ? shakePhase : performance.now() * 0.016;
                                            const btPatAmt = (typeof patTimer !== 'undefined' && patTimer > 0) ? Math.sin((1 - Math.max(0, patTimer / 0.24)) * Math.PI * 3.0) * (patTimer / 0.24) : 0;
                                            const btPatL = (typeof patSide !== 'undefined' && patSide === 'left') ? btPatAmt : btPatAmt * 0.35;
                                            const btPatR = (typeof patSide !== 'undefined' && patSide === 'right') ? btPatAmt : btPatAmt * 0.35;
                                            const btFwd = (isShakingNow ? Math.sin(btPhase - 0.50) * 0.036 * btjMul : 0);
                                            const btSquash = btWave * 0.22;
                                            if (bones.buttL && boneBaseScale.buttL) {
                                                const bs = boneBaseScale.buttL;
                                                if (!bones.buttL.userData._basePos) bones.buttL.userData._basePos = bones.buttL.position.clone();
                                                const bp = bones.buttL.userData._basePos;
                                                bones.buttL.position.set(bp.x, bp.y + btWave * 0.032 + btPatL * 0.035, bp.z + btFwd + btPatL * 0.045);
                                                bones.buttL.scale.set(
                                                    bs.x * btMul * (1 + Math.abs(btSquash + btPatL * 0.45) * 0.40),
                                                    bs.y * btMul * Math.max(0.68, 1 - btSquash - btPatL * 0.25),
                                                    bs.z * btMul * Math.max(0.68, 1 + (btSquash + btPatL * 0.30) * 1.20)
                                                );
                                            }
                                            if (bones.buttR && boneBaseScale.buttR) {
                                                const bs = boneBaseScale.buttR;
                                                if (!bones.buttR.userData._basePos) bones.buttR.userData._basePos = bones.buttR.position.clone();
                                                const bp = bones.buttR.userData._basePos;
                                                bones.buttR.position.set(bp.x, bp.y + btWave * 0.032 + btPatR * 0.035, bp.z + btFwd + btPatR * 0.045);
                                                bones.buttR.scale.set(
                                                    bs.x * btMul * (1 + Math.abs(btSquash + btPatR * 0.45) * 0.40),
                                                    bs.y * btMul * Math.max(0.68, 1 - btSquash - btPatR * 0.25),
                                                    bs.z * btMul * Math.max(0.68, 1 + (btSquash + btPatR * 0.30) * 1.20)
                                                );
                                            }
                                        }
                                        // Default Nieko (2nd GLB) arm pose when grabbed (F) or in G-mode (fb); normal when walking
                                        const isNiekoGlb = /nieko/i.test((cfg && cfg.glbUrl) || '');
                                        const isHeldNiekoPose = (typeof carriedEntity !== 'undefined' && carriedEntity && carriedEntity.rig === rigObj && (typeof shakeMode === 'undefined' || shakeMode === 'none' || shakeMode === 'fb'));
                                        if (isNiekoGlb && isHeldNiekoPose) {
                                            const d2rN = Math.PI / 180;
                                            if (bones.armL) applyCharSpaceRot('armL', 96 * d2rN, 18 * d2rN, 0);
                                            if (bones.armR) applyCharSpaceRot('armR', 96 * d2rN, 31 * d2rN, 0);
                                            if (bones.foreL) applyCharSpaceRot('foreL', 26 * d2rN, 0, 0);
                                            if (bones.foreR) applyCharSpaceRot('foreR', -88 * d2rN, 0, 0);
                                        }
                                        // Default Ichinose Asuna arm pose when walking (not held) or held in G-mode (fb)
                                        const isAsunaGlb = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '');
                                        const isAsunaHeld = isBentPose || (typeof carriedEntity !== 'undefined' && carriedEntity && carriedEntity.rig === rigObj);
                                        const isAsunaHeldG = isAsunaHeld && (typeof shakeMode === 'undefined' || shakeMode === 'none' || shakeMode === 'fb');
                                        if (isAsunaGlb && !isAsunaHeld) {
                                            const d2rA = Math.PI / 180;
                                            const swingA = cl(rigObj.leftArmPivot.rotation.x, 0.55);
                                            if (bones.armL) applyCharSpaceRot('armL', (swingA * 48) * d2rA, 0, -45 * d2rA);
                                            if (bones.armR) applyCharSpaceRot('armR', (-swingA * 48) * d2rA, 0, 45 * d2rA);
                                            if (bones.foreL) applyCharSpaceRot('foreL', 0, 0, 0);
                                            if (bones.foreR) applyCharSpaceRot('foreR', 0, 0, 0);
                                        } else if (isAsunaGlb && isAsunaHeldG) {
                                            const d2rA = Math.PI / 180;
                                            if (bones.armL) applyCharSpaceRot('armL', 23 * d2rA, 0, -55 * d2rA);
                                            if (bones.armR) applyCharSpaceRot('armR', 23 * d2rA, 0, 55 * d2rA);
                                            if (bones.foreL) applyCharSpaceRot('foreL', 0, 0, 0);
                                            if (bones.foreR) applyCharSpaceRot('foreR', 0, 0, 0);
                                            if (bones.handL) applyCharSpaceRot('handL', 0, 0, 0);
                                            if (bones.handR) applyCharSpaceRot('handR', 0, 0, 0);
                                            const logBonesTable = () => {
                                                const r2d = 180 / Math.PI;
                                                const rows = {};
                                                Object.keys(bones).forEach((k) => {
                                                    const b = bones[k];
                                                    if (!b) return;
                                                    rows[k] = {
                                                        name: b.name,
                                                        rotX: Math.round(b.rotation.x * r2d),
                                                        rotY: Math.round(b.rotation.y * r2d),
                                                        rotZ: Math.round(b.rotation.z * r2d),
                                                        posX: +b.position.x.toFixed(3),
                                                        posY: +b.position.y.toFixed(3),
                                                        posZ: +b.position.z.toFixed(3)
                                                    };
                                                });
                                                console.log('[Asuna] Применена поза G (fb). Триггеры:', { x: 0.01, y: 0.30, z: -0.07 }, 'Позиция Y/Z:', { y: 0.10, z: 0.40 });
                                                console.table(rows);
                                            };
                                            window.bones = logBonesTable;
                                            if (!rigObj._asunaPoseLogged) {
                                                rigObj._asunaPoseLogged = true;
                                                logBonesTable();
                                            }
                                        }
                                        // Live independent left/right hand trigger offsets & optional debug marker
                                        if (isAsunaGlb) {
                                            leftArmTrigger.position.set(0.01, 0.30, -0.07);
                                            rightArmTrigger.position.set(0.01, 0.30, -0.07);
                                        } else {
                                            if (window._handTrigOffsetL) {
                                                leftArmTrigger.position.set(window._handTrigOffsetL.x, window._handTrigOffsetL.y, window._handTrigOffsetL.z);
                                            }
                                            if (window._handTrigOffsetR) {
                                                rightArmTrigger.position.set(window._handTrigOffsetR.x, window._handTrigOffsetR.y, window._handTrigOffsetR.z);
                                            }
                                        }
                                        if (window._handTrigVisible) {
                                            if (!leftArmTrigger.userData._dbg) {
                                                const sg = new THREE.SphereGeometry(0.045, 10, 8);
                                                const mL = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x00ff88, depthTest: false, transparent: true, opacity: 0.9 }));
                                                const mR = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xff3b9a, depthTest: false, transparent: true, opacity: 0.9 }));
                                                mL.renderOrder = 999; mR.renderOrder = 999;
                                                leftArmTrigger.add(mL); rightArmTrigger.add(mR);
                                                leftArmTrigger.userData._dbg = mL; rightArmTrigger.userData._dbg = mR;
                                            }
                                            leftArmTrigger.userData._dbg.visible = true;
                                            rightArmTrigger.userData._dbg.visible = true;
                                        } else if (leftArmTrigger.userData._dbg) {
                                            leftArmTrigger.userData._dbg.visible = false;
                                            rightArmTrigger.userData._dbg.visible = false;
                                        }
                                        // Apply live bone overrides from Settings bone sliders
                                        if (typeof window._getStudioBoneOverrides === 'function') {
                                            try {
                                                const ov = window._getStudioBoneOverrides(rigObj);
                                                if (ov) {
                                                    const d2r = Math.PI / 180;
                                                    const sig = JSON.stringify(ov);
                                                    const shouldLog = rigObj._lastBoneOvSig !== sig;
                                                    if (shouldLog) rigObj._lastBoneOvSig = sig;
                                                    Object.keys(ov).forEach((bk) => {
                                                        const r = ov[bk];
                                                        if (r && bones[bk] && (r[0] || r[1] || r[2])) {
                                                            applyCharSpaceRot(bk, r[0] * d2r, r[1] * d2r, r[2] * d2r);
                                                            if (shouldLog) {
                                                                console.log('[BoneEditor] Двигаю кость:', bk, '->', bones[bk].name, 'углы:', r);
                                                            }
                                                        }
                                                    });
                                                }
                                            } catch (e) {}
                                        }
                                    };
                                }
                                bodyPivot.add(model);
                                if (typeof window._applyGlbMeshFilter === 'function') {
                                    window._applyGlbMeshFilter(model);
                                }
                                if (typeof rigObj.updateProportions === 'function') {
                                    rigObj.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                                }
                                console.warn('[GLB_MODEL] Загружен:', cfg.glbUrl, 'bones:', Object.keys(bones));
                            };
                            const _onGlbErr = (err) => {
                                console.warn('[GLB_MODEL] Ошибка загрузки:', cfg.glbUrl, err);
                            };
                            const _glbKey = String(cfg.glbUrl || '').split('/').pop().split('?')[0].toLowerCase();
                            window._glbBlobUrls = window._glbBlobUrls || {};
                            if (window._glbBlobUrls[_glbKey]) {
                                console.log('[GLB Cache] HIT (RAM blob):', _glbKey);
                                gltfLoader.load(window._glbBlobUrls[_glbKey], _onGlbLoaded, undefined, _onGlbErr);
                            } else if (window.indexedDB) {
                                try {
                                    const _req = indexedDB.open('pilaksasa_glb_db_v1', 1);
                                    _req.onupgradeneeded = () => {
                                        const _db = _req.result;
                                        if (!_db.objectStoreNames.contains('models')) _db.createObjectStore('models');
                                    };
                                    _req.onsuccess = () => {
                                        const _db = _req.result;
                                        try {
                                            const _get = _db.transaction('models', 'readonly').objectStore('models').get(_glbKey);
                                            _get.onsuccess = () => {
                                                if (_get.result) {
                                                    const _bu = URL.createObjectURL(_get.result);
                                                    window._glbBlobUrls[_glbKey] = _bu;
                                                    console.log('[GLB Cache] HIT (IndexedDB):', _glbKey);
                                                    gltfLoader.load(_bu, _onGlbLoaded, undefined, _onGlbErr);
                                                } else {
                                                    console.log('[GLB Cache] MISS -> downloading:', _glbKey);
                                                    fetch(cfg.glbUrl).then((r) => r.blob()).then((b) => {
                                                        try { _db.transaction('models', 'readwrite').objectStore('models').put(b, _glbKey); } catch (e) {}
                                                        const _bu = URL.createObjectURL(b);
                                                        window._glbBlobUrls[_glbKey] = _bu;
                                                        gltfLoader.load(_bu, _onGlbLoaded, undefined, _onGlbErr);
                                                    }).catch(() => gltfLoader.load(cfg.glbUrl, _onGlbLoaded, undefined, _onGlbErr));
                                                }
                                            };
                                            _get.onerror = () => gltfLoader.load(cfg.glbUrl, _onGlbLoaded, undefined, _onGlbErr);
                                        } catch (e) { gltfLoader.load(cfg.glbUrl, _onGlbLoaded, undefined, _onGlbErr); }
                                    };
                                    _req.onerror = () => gltfLoader.load(cfg.glbUrl, _onGlbLoaded, undefined, _onGlbErr);
                                } catch (e) { gltfLoader.load(cfg.glbUrl, _onGlbLoaded, undefined, _onGlbErr); }
                            } else {
                                gltfLoader.load(cfg.glbUrl, _onGlbLoaded, undefined, _onGlbErr);
                            }
                        };
                        startGlbLoad();
                        if (typeof rigObj.updateProportions === 'function') {
                            rigObj.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                        }
                        return rigObj;
                    }
                    if (cfg && cfg.customJson && window.CUSTOM_CHARACTER_JSON) {
                        const data = window.CUSTOM_CHARACTER_JSON;
                        const bodyGroup = new THREE.Group();
                        const torsoGroup = new THREE.Group();
                        const headGroup = new THREE.Group();
                        const leftArmPivot = new THREE.Group();
                        const rightArmPivot = new THREE.Group();
                        const leftLegPivot = new THREE.Group();
                        const rightLegPivot = new THREE.Group();
                        const leftBreastGroup = new THREE.Group();
                        const rightBreastGroup = new THREE.Group();
                        const leftButtGroup = new THREE.Group();
                        const rightButtGroup = new THREE.Group();
                        headGroup.position.set(0, 1.32, 0);
                        leftArmPivot.position.set(0.18, 1.15, 0);
                        rightArmPivot.position.set(-0.18, 1.15, 0);
                        leftLegPivot.position.set(0.08, 0.72, 0);
                        rightLegPivot.position.set(-0.08, 0.72, 0);
                        leftBreastGroup.position.set(0.065, 1.0425, 0.075);
                        rightBreastGroup.position.set(-0.065, 1.0425, 0.075);
                        leftButtGroup.position.set(0.065, 0.76, -0.075);
                        rightButtGroup.position.set(-0.065, 0.76, -0.075);
                        torsoGroup.add(leftBreastGroup, rightBreastGroup, leftButtGroup, rightButtGroup);
                        bodyGroup.add(torsoGroup, headGroup, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot);
                        let mouthMesh = null;
                        const makeGeo = (p) => {
                            if (Array.isArray(p.customGeo) && p.customGeo.length >= 9) {
                                const g = new THREE.BufferGeometry();
                                g.setAttribute('position', new THREE.Float32BufferAttribute(p.customGeo, 3));
                                g.computeVertexNormals();
                                return g;
                            }
                            if (p.customGeo && p.customGeo.positions) {
                                const g = new THREE.BufferGeometry();
                                g.setAttribute('position', new THREE.Float32BufferAttribute(p.customGeo.positions, 3));
                                if (p.customGeo.normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(p.customGeo.normals, 3));
                                else g.computeVertexNormals();
                                if (p.customGeo.uvs) g.setAttribute('uv', new THREE.Float32BufferAttribute(p.customGeo.uvs, 2));
                                return g;
                            }
                            const gt = p.geoType || p.type || '';
                            if (gt === 'box' || gt === 'BoxGeometry') return new THREE.BoxGeometry(0.2, 0.2, 0.2);
                            if (gt === 'cylinder' || gt === 'CylinderGeometry') return new THREE.CylinderGeometry(0.1, 0.1, 0.3, 18);
                            if (gt === 'cone' || gt === 'ConeGeometry') return new THREE.ConeGeometry(0.12, 0.3, 18);
                            if (gt === 'capsule' || gt === 'CapsuleGeometry') return new THREE.CapsuleGeometry(0.09, 0.2, 8, 16);
                            if (gt === 'torus' || gt === 'TorusGeometry') return new THREE.TorusGeometry(0.12, 0.04, 12, 24);
                            return new THREE.SphereGeometry(0.14, 24, 18);
                        };
                        (data.parts || []).forEach((p) => {
                            const m = new THREE.Mesh(makeGeo(p), new THREE.MeshPhongMaterial({
                                color: p.color || '#f472b6',
                                shininess: 18,
                                specular: 0x222222,
                                side: THREE.DoubleSide
                            }));
                            if (p.pos) m.position.set(p.pos[0], p.pos[1], p.pos[2]);
                            if (p.rot) m.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
                            if (p.scale) m.scale.set(p.scale[0], p.scale[1], p.scale[2]);
                            m.castShadow = true;
                            m.receiveShadow = true;
                            if (p.name === 'cylinder_71') mouthMesh = m;
                            const px = p.pos?.[0] || 0, py = p.pos?.[1] || 0;
                            const isLeftBust = p.name === 'Грудь Л' || (p.roles && p.roles.includes('bust_l'));
                            const isRightBust = p.name === 'Грудь П' || (p.roles && p.roles.includes('bust_r'));
                            const isLeftButt = p.name === 'Попа Л' || (p.roles && p.roles.includes('butt_l'));
                            const isRightButt = p.name === 'Попа П' || (p.roles && p.roles.includes('butt_r'));
                            const isBustCopy = /^Грудь\s*П_копия/i.test(p.name || '');
                            let targetParent = torsoGroup;
                            if (isLeftBust || (isBustCopy && px > 0)) targetParent = leftBreastGroup;
                            else if (isRightBust || isBustCopy) targetParent = rightBreastGroup;
                            else if (isLeftButt) targetParent = leftButtGroup;
                            else if (isRightButt) targetParent = rightButtGroup;
                            else if (py >= 1.22) targetParent = headGroup;
                            else if (px > 0.14 && py >= 0.65 && py < 1.22) targetParent = leftArmPivot;
                            else if (px < -0.14 && py >= 0.65 && py < 1.22) targetParent = rightArmPivot;
                            else if (py < 0.72 && px >= 0) targetParent = leftLegPivot;
                            else if (py < 0.72 && px < 0) targetParent = rightLegPivot;
                            m.position.sub(targetParent.position);
                            targetParent.add(m);
                        });
                        root.add(bodyGroup);
                        return {
                            root,
                            bodyPivot: bodyGroup,
                            torsoGroup,
                            headGroup,
                            leftArmPivot,
                            rightArmPivot,
                            leftLegPivot,
                            rightLegPivot,
                            leftBreast: leftBreastGroup,
                            rightBreast: rightBreastGroup,
                            leftButt: leftButtGroup,
                            rightButt: rightButtGroup,
                            shoutMouth: mouthMesh,
                            normalMouth: mouthMesh,
                            updateProportions(bust = 1, waist = 1, jiggle = 0, waistFlex = 0, butt = (typeof animeButtScale !== 'undefined' ? animeButtScale : 1)) {
                                const b = Math.max(0.01, bust || 1);
                                const j = jiggle || 0;
                                leftBreastGroup.visible = b > 0.02;
                                rightBreastGroup.visible = b > 0.02;
                                leftBreastGroup.scale.set(b, b * (1 - j * 0.25), b * (1 + j * 0.25));
                                rightBreastGroup.scale.set(b, b * (1 - j * 0.25), b * (1 + j * 0.25));
                                const bsx = (typeof animeBustX !== 'undefined' ? animeBustX : 0);
                                const bsy = (typeof animeBustY !== 'undefined' ? animeBustY : 0);
                                const bsz = (typeof animeBustZ !== 'undefined' ? animeBustZ : 0);
                                leftBreastGroup.position.set(0.065 + bsx, 1.0425 + bsy, 0.075 + bsz);
                                rightBreastGroup.position.set(-0.065 - bsx, 1.0425 + bsy, 0.075 + bsz);
                                const bt = Math.max(0, butt ?? 1);
                                const bj = j * (typeof animeButtJiggleMult !== 'undefined' ? animeButtJiggleMult : 1);
                                leftButtGroup.visible = bt > 0.02;
                                rightButtGroup.visible = bt > 0.02;
                                const s = Math.max(0.01, bt);
                                leftButtGroup.scale.set(s * (1 + Math.abs(bj) * 0.14), s * (1 - bj * 0.35), s * (1 + bj * 0.35));
                                rightButtGroup.scale.set(s * (1 + Math.abs(bj) * 0.14), s * (1 - bj * 0.35), s * (1 + bj * 0.35));
                                const bx = (typeof animeButtX !== 'undefined' ? animeButtX : 0) + (window._buttSpread || 0);
                                const by = (typeof animeButtY !== 'undefined' ? animeButtY : 0);
                                const bz = (typeof animeButtZ !== 'undefined' ? animeButtZ : 0);
                                leftButtGroup.position.set(0.065 + bx, 0.76 + by, -0.075 + bz);
                                rightButtGroup.position.set(-0.065 - bx, 0.76 + by, -0.075 + bz);
                            },
                            updateRig(state) {
                                const isShouting = !!(state && state.isShouting);
                                if (mouthMesh) {
                                    if (!mouthMesh.userData._baseSY) mouthMesh.userData._baseSY = mouthMesh.scale.y;
                                    mouthMesh.scale.y = isShouting ? mouthMesh.userData._baseSY * 1.8 : mouthMesh.userData._baseSY;
                                }
                                const b = state?.breastScale ?? 1;
                                const sq = state?.breastSquish ?? 1;
                                leftBreastGroup.scale.set(b, b * sq, b * sq);
                                rightBreastGroup.scale.set(b, b * sq, b * sq);
                                const walk = state?.walkPhase ?? 0;
                                const spd = Math.min(1, state?.speed ?? 0);
                                const swing = Math.sin(walk) * 0.55 * spd;
                                leftArmPivot.rotation.x = swing;
                                rightArmPivot.rotation.x = -swing;
                                leftLegPivot.rotation.x = -swing;
                                rightLegPivot.rotation.x = swing;
                                torsoGroup.position.y = Math.abs(Math.cos(walk)) * 0.03 * spd;
                            }
                        };
                    }
                    // Гладкий материал с мягким бликом для плавных округлых форм тела
                    const mat = (hex, extra = {}) => {
                        if (THREE.MeshPhongMaterial && !THREE.isSoftwareShim) {
                            return new THREE.MeshPhongMaterial(Object.assign({
                                color: hex,
                                shininess: 18,
                                specular: 0x222222,
                                flatShading: false
                            }, extra));
                        }
                        return new THREE.MeshLambertMaterial(Object.assign({ color: hex }, extra));
                    };

                    const skinMat = mat(cfg.skin);
                    const hairMat = mat(cfg.hairColor);
                    const shirtMat = mat(cfg.shirtColor);
                    const pantsMat = mat(cfg.pantsColor);
                    const whiteMat = mat('#ffffff');
                    const darkMat = mat('#111827');
                    const eyeMat = mat(cfg.eyeColor || '#2563eb');
                    const blushMat = mat('#fda4af');
                    const lipMat = mat('#fb7185');
                    const goldMat = mat('#facc15');

                    const bodyPivot = new THREE.Group();
                    bodyPivot.position.set(0, 0.9, 0);
                    root.add(bodyPivot);

                    const torsoGroup = new THREE.Group();
                    bodyPivot.add(torsoGroup);

                    let leftBreast = null;
                    let rightBreast = null;
                    let leftButt = null;
                    let rightButt = null;
                    let bellyMesh = null;
                    let hipsMesh = null;
                    let waistMesh = null;
                    let beltMesh = null;
                    let skirtGroup = null;
                    let catTailPivot = null;
                    let normalMouth = null;
                    let shoutMouth = null;

                    if (cfg.silhouette === 'female') {
                        const isSwimsuit = cfg.outfit === 'swimsuit';
                        const upperTorsoMat = isSwimsuit ? skinMat : shirtMat;

                        // Гладкая изящная шея и мягкие округлые плечи (без угловатых квадратов)
                        const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.16, 24), skinMat);
                        neckMesh.position.set(0, 0.34, 0.005);
                        torsoGroup.add(neckMesh);

                        const clavicleCap = new THREE.Mesh(new THREE.SphereGeometry(0.155, 48, 36), upperTorsoMat);
                        clavicleCap.scale.set(1.16, 0.42, 0.72);
                        clavicleCap.position.set(0, 0.275, 0);
                        torsoGroup.add(clavicleCap);

                        // Плавная конусообразная грудная клетка (овальное сечение, сужается к талии)
                        const upperChest = new THREE.Mesh(new THREE.LatheGeometry([
                            new THREE.Vector2(0.105, 0.015),
                            new THREE.Vector2(0.132, 0.055),
                            new THREE.Vector2(0.158, 0.115),
                            new THREE.Vector2(0.181, 0.185),
                            new THREE.Vector2(0.174, 0.245),
                            new THREE.Vector2(0.145, 0.305),
                            new THREE.Vector2(0.092, 0.345)
                        ], 64), upperTorsoMat);
                        upperChest.scale.set(1.0, 1.0, 0.76);
                        torsoGroup.add(upperChest);

                        if (isSwimsuit) {
                            // Гладкий пляжный топ-бандо с аккуратными бретельками
                            const bikiniBand = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.146, 0.125, 28), shirtMat);
                            bikiniBand.scale.set(1.06, 1.0, 0.73);
                            bikiniBand.position.set(0, 0.145, 0.008);
                            const strapL = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.19, 12), shirtMat);
                            strapL.position.set(0.075, 0.26, 0.075);
                            strapL.rotation.set(-0.22, 0, -0.22);
                            const strapR = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.19, 12), shirtMat);
                            strapR.position.set(-0.075, 0.26, 0.075);
                            strapR.rotation.set(-0.22, 0, 0.22);
                            const bikiniKnot = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 12), whiteMat);
                            bikiniKnot.position.set(0, 0.145, 0.122);
                            torsoGroup.add(bikiniBand, strapL, strapR, bikiniKnot);
                        } else {
                            // Аккуратный матросский воротничок и бантик по форме груди
                            const collarRing = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.178, 0.075, 24), whiteMat);
                            collarRing.scale.set(1.08, 1.0, 0.74);
                            collarRing.position.set(0, 0.265, -0.005);
                            const bowCenter = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 12), pantsMat);
                            bowCenter.position.set(0, 0.215, 0.115);
                            const bowTailL = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.12, 12), pantsMat);
                            bowTailL.position.set(0.03, 0.16, 0.112);
                            bowTailL.rotation.z = 0.22;
                            const bowTailR = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.12, 12), pantsMat);
                            bowTailR.position.set(-0.03, 0.16, 0.112);
                            bowTailR.rotation.z = -0.22;
                            torsoGroup.add(collarRing, bowCenter, bowTailL, bowTailR);
                        }

                        // Гладкая песочная талия (плавный переход от грудной клетки к бёдрам)
                        waistMesh = new THREE.Group();
                        waistMesh.position.set(0, -0.08, 0);
                        const waistUpper = new THREE.Mesh(new THREE.SphereGeometry(0.125, 48, 36), upperTorsoMat);
                        waistUpper.scale.set(0.94, 0.72, 0.76);
                        waistUpper.position.set(0, 0.055, 0);
                        const waistLower = new THREE.Mesh(new THREE.SphereGeometry(0.155, 48, 36), upperTorsoMat);
                        waistLower.scale.set(1.0, 0.66, 0.78);
                        waistLower.position.set(0, -0.075, 0);
                        waistMesh.add(waistUpper, waistLower);
                        torsoGroup.add(waistMesh);

                        if (!isSwimsuit) {
                            beltMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.156, 0.055, 28), whiteMat);
                            beltMesh.scale.set(1.05, 1.0, 0.73);
                            beltMesh.position.set(0, -0.19, 0);
                            const buckle = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 12), goldMat);
                            buckle.scale.set(1.2, 0.9, 0.5);
                            buckle.position.set(0, 0, 0.115);
                            beltMesh.add(buckle);
                            torsoGroup.add(beltMesh);
                        }

                        // Гладкие округлые женственные бёдра и таз
                        hipsMesh = new THREE.Mesh(new THREE.SphereGeometry(0.205, 48, 36), skinMat);
                        hipsMesh.scale.set(0.95, 0.92, 0.68);
                        torsoGroup.scale.set(0.92, 1.05, 0.92);
                        hipsMesh.position.set(0, -0.27, 0);
                        torsoGroup.add(hipsMesh);

                        skirtGroup = new THREE.Group();
                        skirtGroup.visible = false;
                        skirtGroup.position.set(0, -0.30, 0);
                        if (isSwimsuit) {
                            // Гладкие плавки купальника с завязками
                            const swimBottom = new THREE.Mesh(new THREE.SphereGeometry(0.196, 26, 20), pantsMat);
                            swimBottom.scale.set(1.07, 0.62, 0.77);
                            swimBottom.position.set(0, 0.03, 0);
                            const tieL = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), whiteMat);
                            tieL.position.set(0.205, 0.05, 0);
                            const tieR = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), whiteMat);
                            tieR.position.set(-0.205, 0.05, 0);
                            skirtGroup.add(swimBottom, tieL, tieR);
                        } else if (cfg.outfit === 'sport' || cfg.outfit === 'casual') {
                            const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.195, 0.16, 28), pantsMat);
                            shorts.scale.set(1.06, 1.0, 0.76);
                            shorts.position.set(0, 0.02, 0);
                            const stripeS = new THREE.Mesh(new THREE.CylinderGeometry(0.196, 0.198, 0.028, 28), whiteMat);
                            stripeS.scale.set(1.06, 1.0, 0.76);
                            stripeS.position.set(0, -0.05, 0);
                            skirtGroup.add(shorts, stripeS);
                        } else {
                            // Гладкая расклешённая юбка (конус без квадратных углов)
                            const skirtMain = new THREE.Mesh(
                                new THREE.CylinderGeometry(0.162, 0.255, 0.23, 32, 1, false),
                                pantsMat
                            );
                            skirtMain.scale.set(1.05, 1.0, 0.78);
                            skirtMain.position.set(0, -0.02, 0);

                            const skirtFrill = new THREE.Mesh(
                                new THREE.CylinderGeometry(0.253, 0.268, 0.042, 32, 1, false),
                                whiteMat
                            );
                            skirtFrill.scale.set(1.05, 1.0, 0.78);
                            skirtFrill.position.set(0, -0.135, 0);
                            skirtGroup.add(skirtMain, skirtFrill);

                            if (cfg.outfit === 'maid') {
                                const apron = new THREE.Mesh(new THREE.CylinderGeometry(0.166, 0.245, 0.20, 20, 1, false, -0.75, 1.5), whiteMat);
                                apron.scale.set(1.06, 1.0, 0.80);
                                apron.position.set(0, -0.01, 0.005);
                                skirtGroup.add(apron);
                            }
                        }
                        torsoGroup.add(skirtGroup);

                        if (cfg.accessory === 'cat_ears') {
                            catTailPivot = new THREE.Group();
                            catTailPivot.position.set(0, -0.30, -0.14);
                            const tailSeg1 = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.26, 14), hairMat);
                            tailSeg1.position.set(0, 0.09, -0.09);
                            tailSeg1.rotation.x = -0.65;
                            const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 12), whiteMat);
                            tailTip.scale.set(1, 1.8, 1);
                            tailTip.position.set(0, 0.22, -0.18);
                            tailTip.rotation.x = -0.35;
                            catTailPivot.add(tailSeg1, tailTip);
                            torsoGroup.add(catTailPivot);
                        }

                        // Мягкая, гладкая сферическая грудь, органично переходящая в грудную клетку
                        const sphereGeo = new THREE.SphereGeometry(0.119, 48, 36);
                        leftBreast = new THREE.Mesh(sphereGeo, shirtMat);
                        rightBreast = new THREE.Mesh(sphereGeo, shirtMat);
                        const leftButtGeo = typeof sphereGeo.clone === 'function' ? sphereGeo.clone() : new THREE.SphereGeometry(0.119, 48, 36);
                        const rightButtGeo = typeof sphereGeo.clone === 'function' ? sphereGeo.clone() : new THREE.SphereGeometry(0.119, 48, 36);
                        if (leftButtGeo.attributes && leftButtGeo.attributes.position) {
                            leftButtGeo.userData = leftButtGeo.userData || {};
                            leftButtGeo.userData._origPos = new Float32Array(leftButtGeo.attributes.position.array);
                        }
                        if (rightButtGeo.attributes && rightButtGeo.attributes.position) {
                            rightButtGeo.userData = rightButtGeo.userData || {};
                            rightButtGeo.userData._origPos = new Float32Array(rightButtGeo.attributes.position.array);
                        }
                        leftButt = new THREE.Mesh(leftButtGeo, skinMat);
                        rightButt = new THREE.Mesh(rightButtGeo, skinMat);
                        bellyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.145, 24, 18), shirtMat);
                        bellyMesh.position.set(0, -0.08, 0.13);
                        bellyMesh.scale.set(1.05, 0.95, 1.15);
                        bellyMesh.visible = false;
                        const frontGrabPoint = new THREE.Object3D();
                        frontGrabPoint.position.set(0, -0.22, 0.16);
                        const backGrabPoint = new THREE.Object3D();
                        backGrabPoint.position.set(0, -0.22, -0.16);
                        torsoGroup.add(leftBreast, rightBreast, leftButt, rightButt, bellyMesh, frontGrabPoint, backGrabPoint);

                        // Дополнительная геометрия: аккуратные линии ключиц, швов и деталей одежды.
                        // Эти элементы следуют за телом и сохраняют индивидуальные цвета персонажа.
                        const detailMat = mat(isSwimsuit ? '#d9a18f' : '#f8fafc', {
                            shininess: 28,
                            specular: 0x333333
                        });
                        const seamMat = mat(isSwimsuit ? '#c98978' : '#cbd5e1');
                        const makeCurve = (points, material, radius) => {
                            const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[1], p[2])));
                            const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, radius, 8, false), material);
                            torsoGroup.add(mesh);
                            return mesh;
                        };

                        // Тонкие ключичные дуги над верхней частью торса.
                        if (isSwimsuit) {
                            makeCurve([[-0.125,0.275,0.102],[-0.085,0.292,0.112],[0,0.300,0.116],[0.085,0.292,0.112],[0.125,0.275,0.102]], detailMat, 0.0045);
                        } else {
                            // Декоративная центральная планка с маленькими пуговицами.
                            makeCurve([[0,0.285,0.126],[0,0.22,0.139],[0,0.15,0.132],[0,0.08,0.115]], seamMat, 0.004);
                            for (let i = 0; i < 3; i++) {
                                const button = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), goldMat);
                                button.position.set(0, 0.235 - i * 0.052, 0.139 - i * 0.006);
                                torsoGroup.add(button);
                            }
                        }

                        // Тонкая линия талии и декоративные складки на юбке.
                        makeCurve([[-0.145,-0.185,0.094],[-0.09,-0.205,0.112],[0,-0.212,0.116],[0.09,-0.205,0.112],[0.145,-0.185,0.094]], seamMat, 0.0035);
                        if (!isSwimsuit && cfg.outfit !== 'sport' && cfg.outfit !== 'casual') {
                            for (let i = -2; i <= 2; i++) {
                                const pleat = makeCurve([[i*0.045,-0.315,0.12],[i*0.055,-0.385,0.15],[i*0.075,-0.455,0.18]], detailMat, 0.003);
                                pleat.material = detailMat;
                            }
                        }

                        // HIGH-DENSITY BODY DETAIL: layered rounded forms + small geometric plates.
                        // Each primitive is a separate mesh so the silhouette reads as a finely-built 3D model.
                        const bodyDetailMat = mat(isSwimsuit ? cfg.skin : cfg.shirtColor);
                        const bodyAccentMat = mat(isSwimsuit ? '#e7b6a5' : '#e2e8f0');
                        const addEllipsoid = (parent, material, pos, scale, radius = 0.026, segW = 24, segH = 18) => {
                            const part = new THREE.Mesh(new THREE.SphereGeometry(radius, segW, segH), material);
                            part.position.set(pos[0], pos[1], pos[2]);
                            part.scale.set(scale[0], scale[1], scale[2]);
                            parent.add(part);
                            return part;
                        };
                        const addPlate = (parent, material, pos, size, rotationZ = 0) => {
                            const plate = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
                            plate.position.set(pos[0], pos[1], pos[2]);
                            plate.rotation.z = rotationZ;
                            parent.add(plate);
                            return plate;
                        };

                        // Shoulder caps and clavicle transition built from multiple overlapping high-resolution spheres.
                        for (const side of [-1, 1]) {
                            addEllipsoid(torsoGroup, upperTorsoMat, [side * 0.145, 0.265, 0.005], [1.0, 0.78, 0.76], 0.078, 40, 28);
                            addEllipsoid(torsoGroup, upperTorsoMat, [side * 0.105, 0.292, 0.071], [1.0, 0.36, 0.48], 0.045, 32, 22);
                            // Rib-cage contour segments on both sides.
                            for (let j = 0; j < 4; j++) {
                                const y = 0.205 - j * 0.043;
                                const x = side * (0.132 - j * 0.008);
                                addEllipsoid(torsoGroup, upperTorsoMat, [x, y, 0.045 - j * 0.002], [0.72, 0.34, 0.36], 0.033, 24, 16);
                            }
                            // Layered hip transition and pelvic side forms.
                            addEllipsoid(torsoGroup, pantsMat, [side * 0.145, -0.265, 0.025], [0.92, 0.82, 0.78], 0.082, 36, 24);
                            addEllipsoid(torsoGroup, pantsMat, [side * 0.168, -0.315, 0.014], [0.82, 0.64, 0.76], 0.058, 32, 20);
                        }

                        // Small abdominal/rib plates and waist details: a dense grid of rounded squares.
                        for (let row = 0; row < 3; row++) {
                            for (let col = -1; col <= 1; col++) {
                                const y = 0.015 - row * 0.047;
                                const x = col * 0.043;
                                addPlate(torsoGroup, isSwimsuit ? bodyAccentMat : seamMat,
                                    [x, y, 0.103 - Math.abs(col) * 0.006], [0.018, 0.026, 0.008], col * 0.10);
                            }
                        }
                        for (let i = 0; i < 9; i++) {
                            const a = (i / 8) * Math.PI;
                            const x = Math.cos(a) * 0.135;
                            const y = -0.16 - Math.sin(a) * 0.025;
                            addEllipsoid(torsoGroup, bodyAccentMat, [x, y, 0.082], [0.75, 0.8, 0.55], 0.012, 16, 12);
                        }

                        // Fine garment panel blocks and seam nodes add a visibly denser mesh-built finish.
                        if (!isSwimsuit) {
                            for (let side of [-1, 1]) {
                                for (let i = 0; i < 5; i++) {
                                    addPlate(torsoGroup, detailMat,
                                        [side * (0.105 + i * 0.004), 0.105 - i * 0.055, 0.105 - i * 0.004],
                                        [0.012, 0.024, 0.006], side * 0.16);
                                }
                            }
                        }
                    } else {
                        // Гладкий, аккуратный мужской торс (без резких углов и гипертрофированных мышц)
                        const neckMale = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.082, 0.14, 20), skinMat);
                        neckMale.position.set(0, 0.35, 0);
                        const torsoMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.175, 0.64, 24), shirtMat);
                        torsoMesh.scale.set(1.12, 1.0, 0.66);
                        torsoMesh.position.set(0, 0.01, 0);
                        const hipCapMale = new THREE.Mesh(new THREE.SphereGeometry(0.185, 22, 16), pantsMat);
                        hipCapMale.scale.set(1.10, 0.55, 0.68);
                        hipCapMale.position.set(0, -0.30, 0);
                        torsoGroup.add(neckMale, torsoMesh, hipCapMale);

                        if (cfg.outfit === 'haori') {
                            const stripe1 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.62, 0.23), darkMat);
                            stripe1.position.set(-0.12, 0.01, 0);
                            const stripe2 = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.62, 0.23), darkMat);
                            stripe2.position.set(0.12, 0.01, 0);
                            torsoGroup.add(stripe1, stripe2);
                        } else if (cfg.outfit === 'jacket') {
                            const zip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.62, 0.24), darkMat);
                            torsoGroup.add(zip);
                        }
                    }

                    // ГОЛОВА
                    const headGroup = new THREE.Group();
                    headGroup.position.set(0, 0.58, 0);
                    bodyPivot.add(headGroup);

                    const headMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), skinMat);
                    headGroup.add(headMesh);

                    if (cfg.eyeStyle === 'anime') {
                        [-0.115, 0.115].forEach((ex) => {
                            const sclera = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.12, 0.02), whiteMat);
                            sclera.position.set(ex, 0.01, 0.232);
                            const iris = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.102, 0.024), eyeMat);
                            iris.position.set(ex, 0.005, 0.235);
                            const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.052, 0.026), darkMat);
                            pupil.position.set(ex, 0.004, 0.237);
                            const shineBig = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.029), whiteMat);
                            shineBig.position.set(ex - 0.02, 0.034, 0.239);
                            const shineSmall = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.029), whiteMat);
                            shineSmall.position.set(ex + 0.02, -0.024, 0.239);
                            const lash = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.026, 0.027), darkMat);
                            lash.position.set(ex, 0.074, 0.237);
                            const brow = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.018, 0.022), hairMat);
                            brow.position.set(ex, 0.108, 0.235);
                            headGroup.add(sclera, iris, pupil, shineBig, shineSmall, lash, brow);
                        });
                    } else {
                        [-0.10, 0.10].forEach((ex) => {
                            const sclera = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.02), whiteMat);
                            sclera.position.set(ex, 0.02, 0.232);
                            const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.024), eyeMat);
                            pupil.position.set(ex, 0.02, 0.235);
                            headGroup.add(sclera, pupil);
                        });
                    }

                    if (cfg.silhouette === 'female') {
                        [-0.155, 0.155].forEach((bx) => {
                            const blush = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.03, 0.018), blushMat);
                            blush.position.set(bx, -0.068, 0.232);
                            headGroup.add(blush);
                        });

                        const nose = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.028, 0.022), blushMat);
                        nose.position.set(0, -0.042, 0.236);
                        headGroup.add(nose);

                        if (cfg.accessory !== 'bamboo') {
                            normalMouth = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.02, 0.02), lipMat);
                            normalMouth.position.set(0, -0.115, 0.234);

                            shoutMouth = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.056, 0.024), lipMat);
                            shoutMouth.position.set(0, -0.118, 0.235);
                            shoutMouth.visible = false;
                            headGroup.add(normalMouth, shoutMouth);
                        }
                    }

                    if (cfg.hairStyle !== 'bald') {
                        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.14, 0.51), hairMat);
                        cap.position.set(0, 0.22, 0);
                        const backHair = new THREE.Mesh(new THREE.BoxGeometry(0.51, 0.46, 0.12), hairMat);
                        backHair.position.set(0, 0.01, -0.22);
                        headGroup.add(cap, backHair);

                        [-0.16, -0.05, 0.06, 0.16].forEach((fx, idx) => {
                            const strandH = idx === 1 || idx === 2 ? 0.13 : 0.16;
                            const strand = new THREE.Mesh(new THREE.BoxGeometry(0.11, strandH, 0.065), hairMat);
                            strand.position.set(fx, 0.21 - strandH * 0.5, 0.238);
                            headGroup.add(strand);
                        });

                        if (cfg.silhouette === 'female') {
                            [-0.225, 0.225].forEach((sx) => {
                                const frontLock = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.46, 0.11), hairMat);
                                frontLock.position.set(sx, -0.04, 0.17);
                                headGroup.add(frontLock);
                            });
                        }

                        if (cfg.hairStyle === 'spiky') {
                            [-0.15, 0, 0.15].forEach((sx, idx) => {
                                const spike = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16 + (idx % 2) * 0.05, 0.14), hairMat);
                                spike.position.set(sx, 0.32, 0.04);
                                spike.rotation.x = 0.25;
                                headGroup.add(spike);
                            });
                        } else if (cfg.hairStyle === 'twintails') {
                            [-0.32, 0.32].forEach((tx) => {
                                const tie = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.15), mat('#f43f5e'));
                                tie.position.set(tx, 0.22, -0.05);
                                const tailUpper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.15), hairMat);
                                tailUpper.position.set(tx, 0.02, -0.06);
                                const tailLower = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.16), hairMat);
                                tailLower.position.set(tx * 1.04, -0.36, -0.08);
                                headGroup.add(tie, tailUpper, tailLower);
                            });
                        } else if (cfg.hairStyle === 'long') {
                            const longBack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.78, 0.13), hairMat);
                            longBack.position.set(0, -0.17, -0.22);
                            headGroup.add(longBack);
                            if (cfg.accessory === 'bamboo') {
                                const tips = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.16, 0.135), mat('#ea580c'));
                                tips.position.set(0, -0.50, -0.22);
                                headGroup.add(tips);
                            }
                        } else if (cfg.hairStyle === 'bob') {
                            [-0.245, 0.245].forEach((px) => {
                                const bobSide = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.36, 0.38), hairMat);
                                bobSide.position.set(px, 0.0, 0.02);
                                headGroup.add(bobSide);
                            });
                        }
                    }

                    // Аксессуары
                    if (cfg.accessory === 'beard') {
                        const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.04), darkMat);
                        mustache.position.set(0, -0.09, 0.24);
                        const chinBeard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.04), darkMat);
                        chinBeard.position.set(0, -0.17, 0.24);
                        headGroup.add(mustache, chinBeard);
                    } else if (cfg.accessory === 'headband') {
                        const band = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.08, 0.49), mat('#1e3a8a'));
                        band.position.set(0, 0.14, 0);
                        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.06, 0.04), mat('#cbd5e1'));
                        plate.position.set(0, 0.14, 0.25);
                        headGroup.add(band, plate);
                    } else if (cfg.accessory === 'cat_ears') {
                        [-0.15, 0.15].forEach((cx) => {
                            const earOuter = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.08), hairMat);
                            earOuter.position.set(cx, 0.32, 0.04);
                            const earInner = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.10, 0.03), blushMat);
                            earInner.position.set(cx, 0.31, 0.075);
                            headGroup.add(earOuter, earInner);
                        });
                    } else if (cfg.accessory === 'ribbon' || cfg.accessory === 'maid') {
                        const bow = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.09, 0.09), cfg.accessory === 'maid' ? whiteMat : mat('#ec4899'));
                        bow.position.set(0, 0.28, 0.07);
                        headGroup.add(bow);
                    } else if (cfg.accessory === 'clips') {
                        [-0.16, 0.16].forEach((cx) => {
                            const clip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.09), mat('#ef4444'));
                            clip.position.set(cx, 0.29, 0.06);
                            headGroup.add(clip);
                        });
                    } else if (cfg.accessory === 'blindfold') {
                        const bf = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.14, 0.49), darkMat);
                        bf.position.set(0, 0.03, 0.01);
                        headGroup.add(bf);
                    } else if (cfg.accessory === 'bamboo') {
                        const bamboo = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.06), mat('#22c55e'));
                        bamboo.position.set(0, -0.11, 0.25);
                        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.025, 0.48), mat('#f43f5e'));
                        strap.position.set(0, -0.11, 0.01);
                        headGroup.add(bamboo, strap);
                    } else if (cfg.accessory === 'horns') {
                        [-0.14, 0.14].forEach((hx) => {
                            const horn = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.07), mat('#ef4444'));
                            horn.position.set(hx, 0.31, 0.10);
                            horn.rotation.z = hx > 0 ? -0.25 : 0.25;
                            headGroup.add(horn);
                        });
                    } else if (cfg.accessory === 'butterfly') {
                        const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.04), mat('#a855f7'));
                        wingL.position.set(-0.20, 0.24, -0.18);
                        const wingR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.04), mat('#ec4899'));
                        wingR.position.set(0.20, 0.24, -0.18);
                        headGroup.add(wingL, wingR);
                    } else if (cfg.accessory === 'crown') {
                        const band = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.05, 0.49), goldMat);
                        band.position.set(0, 0.17, 0);
                        const spikeL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05), goldMat);
                        spikeL.position.set(-0.24, 0.25, 0.08);
                        const spikeR = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05), goldMat);
                        spikeR.position.set(0.24, 0.25, 0.08);
                        headGroup.add(band, spikeL, spikeR);
                    } else if (cfg.accessory === 'hat') {
                        const brim = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.76), mat('#7f1d1d'));
                        brim.position.set(0, 0.24, 0);
                        const cone = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.42), mat('#991b1b'));
                        cone.position.set(0, 0.38, 0);
                        headGroup.add(brim, cone);
                    }

                    // ОБЫЧНЫЕ РУКИ (ГЛАДКИЕ, ПЛАВНО СУЖАЮЩИЕСЯ ЦИЛИНДРЫ + ОКРУГЛЫЕ СУСТАВЫ И ЛАДОНИ)
                    const isSwimFemale = cfg.silhouette === 'female' && cfg.outfit === 'swimsuit';
                    const upperArmMat = isSwimFemale ? skinMat : shirtMat;

                    function buildSmoothArm(sideSign) {
                        const armPivot = new THREE.Group();
                        if (cfg.silhouette === 'female') {
                            armPivot.position.set(sideSign * 0.215, 0.26, 0);
                            const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.056, 48, 32), upperArmMat);
                            const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.043, 0.24, 48, 8), upperArmMat);
                            upperArm.position.set(0, -0.12, 0);
                            const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.043, 40, 28), skinMat);
                            elbowJoint.position.set(0, -0.24, 0);
                            const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.23, 48, 8), skinMat);
                            foreArm.position.set(0, -0.355, 0);
                            const handMesh = new THREE.Mesh(new THREE.SphereGeometry(0.036, 32, 24), skinMat);
                            handMesh.scale.set(0.75, 1.35, 0.95);
                            handMesh.position.set(0, -0.49, 0.005);
                            armPivot.add(shoulderJoint, upperArm, elbowJoint, foreArm, handMesh);
                            // Extra rounded segment meshes along the arm, plus tiny square knuckle details.
                            for (let k = 0; k < 4; k++) {
                                const bead = new THREE.Mesh(new THREE.SphereGeometry(0.022 - k * 0.002, 24, 18), skinMat);
                                bead.position.set(0, -0.285 - k * 0.052, 0.018);
                                bead.scale.set(0.82, 1.18, 0.72);
                                armPivot.add(bead);
                            }
                            for (let f = -1; f <= 1; f++) {
                                const knuckle = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.014, 0.012), skinMat);
                                knuckle.position.set(f * 0.014, -0.493, 0.029);
                                armPivot.add(knuckle);
                            }

                            if (!isSwimFemale) {
                                const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.048, 0.038, 20), whiteMat);
                                cuff.position.set(0, -0.235, 0);
                                armPivot.add(cuff);
                            }
                        } else {
                            armPivot.position.set(sideSign * 0.265, 0.27, 0);
                            const shoulderJoint = new THREE.Mesh(new THREE.SphereGeometry(0.078, 18, 14), upperArmMat);
                            const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.068, 0.25, 18), upperArmMat);
                            upperArm.position.set(0, -0.125, 0);
                            const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.056, 0.27, 18), skinMat);
                            foreArm.position.set(0, -0.38, 0);
                            const handMesh = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), skinMat);
                            handMesh.position.set(0, -0.53, 0);
                            armPivot.add(shoulderJoint, upperArm, foreArm, handMesh);
                        }
                        return armPivot;
                    }

                    const leftArmPivot = buildSmoothArm(1);
                    const rightArmPivot = buildSmoothArm(-1);
                    bodyPivot.add(leftArmPivot, rightArmPivot);

                    // НОГИ (ПЛАВНЫЕ, ИЗЯЩНЫЕ, БЕЗ РЕЗКИХ ГРАНЕЙ)
                    const leftLegPivot = new THREE.Group();
                    leftLegPivot.position.set(0.098, -0.31, 0);
                    const rightLegPivot = new THREE.Group();
                    rightLegPivot.position.set(-0.098, -0.31, 0);

                    if (cfg.silhouette === 'female') {
                        [leftLegPivot, rightLegPivot].forEach((lp) => {
                            const hipJoint = new THREE.Mesh(new THREE.SphereGeometry(0.084, 32, 24), skinMat);
                            const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.096, 0.062, 0.28, 40, 4), skinMat);
                            thigh.scale.set(1.08, 1.0, 1.0);
                            thigh.position.set(0, -0.14, 0);
                            const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.058, 32, 24), skinMat);
                            kneeJoint.position.set(0, -0.28, 0.004);

                            const calfMat = isSwimFemale ? skinMat : darkMat;
                            const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.038, 0.28, 36, 4), calfMat);
                            calf.position.set(0, -0.42, 0);
                            lp.add(hipJoint, thigh, kneeJoint, calf);
                            // Multiple overlapping high-resolution ellipsoids create a denser thigh and calf form.
                            for (let j = 0; j < 4; j++) {
                                const y = -0.075 - j * 0.052;
                                const r = 0.048 - j * 0.004;
                                const muscle = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), skinMat);
                                muscle.position.set(0, y, 0.012);
                                muscle.scale.set(1.0 + j * 0.025, 1.45, 0.78);
                                lp.add(muscle);
                            }
                            for (let j = 0; j < 3; j++) {
                                const shin = new THREE.Mesh(new THREE.SphereGeometry(0.026 - j * 0.003, 28, 20), calfMat);
                                shin.position.set(0, -0.345 - j * 0.064, 0.012);
                                shin.scale.set(0.82, 1.35, 0.76);
                                lp.add(shin);
                            }
                            // Tiny square panel/stitch elements on the footwear and legwear.
                            for (let f = -1; f <= 1; f++) {
                                const detail = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.018, 0.006), whiteMat);
                                detail.position.set(f * 0.018, -0.565, 0.061);
                                lp.add(detail);
                            }

                            if (!isSwimFemale) {
                                const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.060, 0.034, 24), whiteMat);
                                stripe.position.set(0, -0.295, 0);
                                lp.add(stripe);
                            }

                            const shoeColor = isSwimFemale ? shirtMat : mat('#be185d');
                            const shoeBody = new THREE.Mesh(new THREE.SphereGeometry(0.048, 18, 14), shoeColor);
                            shoeBody.scale.set(0.92, 0.72, 1.55);
                            shoeBody.position.set(0, -0.565, 0.022);
                            const sole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.022, 20), whiteMat);
                            sole.scale.set(0.95, 1.0, 1.55);
                            sole.position.set(0, -0.59, 0.022);
                            lp.add(shoeBody, sole);
                        });
                    } else {
                        [leftLegPivot, rightLegPivot].forEach((lp) => {
                            const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.60, 20), pantsMat);
                            legMesh.position.set(0, -0.30, 0);
                            const shoeMale = new THREE.Mesh(new THREE.SphereGeometry(0.076, 16, 12), darkMat);
                            shoeMale.scale.set(0.98, 0.65, 1.45);
                            shoeMale.position.set(0, -0.58, 0.025);
                            lp.add(legMesh, shoeMale);
                        });
                    }
                    bodyPivot.add(leftLegPivot, rightLegPivot);

                    // ЦЕНТРАЛЬНАЯ 3-Я РУКА НА ГРУДИ ИГРОКА
                    let thirdArmPivot = null;
                    let thirdArmMesh = null;
                    let thirdArmTip = null;
                    if (isPlayer) {
                        thirdArmPivot = new THREE.Group();
                        thirdArmPivot.position.set(0, 0.08 + thirdArmOffsetY, 0.13);
                        thirdArmMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.56, 20), mat(cfg.armColor || '#f472b6'));
                        thirdArmMesh.rotation.x = Math.PI * 0.5;
                        thirdArmMesh.position.set(0, 0, 0.28);
                        thirdArmTip = new THREE.Object3D();
                        thirdArmTip.position.set(0, 0, 0.56);
                        const thirdArmBall = new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 14), mat(cfg.armColor || '#f472b6'));
                        thirdArmTip.add(thirdArmBall);
                        thirdArmPivot.add(thirdArmMesh, thirdArmTip);
                        bodyPivot.add(thirdArmPivot);
                    }

                    const rig = {
                        root,
                        bodyPivot,
                        torsoGroup,
                        headGroup,
                        leftArmPivot,
                        rightArmPivot,
                        leftLegPivot,
                        rightLegPivot,
                        thirdArmPivot,
                        thirdArmMesh,
                        thirdArmTip,
                        leftBreast,
                        rightBreast,
                        leftButt,
                        rightButt,
                        bellyMesh,
                        hipsMesh,
                        skirtGroup,
                        waistMesh,
                        beltMesh,
                        skirtGroup,
                        catTailPivot,
                        normalMouth,
                        shoutMouth,
                        isFemale: cfg.silhouette === 'female',
                        isPlayer,
                        setMouthShouting(isShouting) {
                            if (this.normalMouth) this.normalMouth.visible = !isShouting;
                            if (this.shoutMouth) this.shoutMouth.visible = !!isShouting;
                        },
                        updateProportions(bustVal, waistVal, jiggleOffset = 0, waistFlex = 0, buttVal = animeButtScale) {
                            const activeJiggle = Math.abs(jiggleOffset) > 0.001 ? jiggleOffset : 0;
                            const activeWaistFlex = Math.abs(waistFlex) > 0.001 ? waistFlex : 0;
                            if (this.leftBreast && this.rightBreast) {
                                const b = Math.max(0, bustVal);
                                const bj = activeJiggle * animeBustJiggleMult;
                                this.leftBreast.visible = b > 0.02;
                                this.rightBreast.visible = b > 0.02;
                                const s = Math.max(0.01, b);
                                const squishY = 1 - bj * 0.28;
                                const squishZ = 1 + bj * 0.28;
                                const sL = window._calcBustScale ? window._calcBustScale(s, bj, 1) : [s, s * squishY, s * squishZ];
                                const sR = window._calcBustScale ? window._calcBustScale(s, bj, -1) : [s, s * squishY, s * squishZ];
                                this.leftBreast.scale.set(sL[0], sL[1], sL[2]);
                                this.rightBreast.scale.set(sR[0], sR[1], sR[2]);
                                const zOff = 0.092 + 0.052 * Math.min(b, 6) + bj * 0.035 + (typeof animeBustZ !== 'undefined' ? animeBustZ : 0);
                                const xOff = 0.092 + 0.016 * Math.min(b, 5) + (typeof animeBustX !== 'undefined' ? animeBustX : 0);
                                const yOff = 0.145 - 0.012 * Math.min(b, 6) + bj * 0.045 + (typeof animeBustY !== 'undefined' ? animeBustY : 0);
                                this.leftBreast.position.set(xOff, yOff, zOff);
                                this.rightBreast.position.set(-xOff, yOff, zOff);
                            }
                            if (this.leftButt && this.rightButt) {
                                const bt = Math.max(0, buttVal);
                                const btj = activeJiggle * animeButtJiggleMult;
                                this.leftButt.visible = bt > 0.02;
                                this.rightButt.visible = bt > 0.02;
                                const s = Math.max(0.01, bt);
                                const squishX = 1 + Math.abs(btj) * 0.14;
                                const squishY = 1 - btj * 0.35;
                                const squishZ = 1 + btj * 0.35;
                                this.leftButt.scale.set(s * squishX, s * squishY, s * squishZ);
                                this.rightButt.scale.set(s * squishX, s * squishY, s * squishZ);
                                const isHeldNow = this.bodyPivot ? this.bodyPivot.rotation.x > 0.5 : false;
                                const bx = isHeldNow ? animeButtX : 0.01;
                                const by = isHeldNow ? animeButtY : 0.09;
                                const bz = isHeldNow ? animeButtZ : 0.07;
                                const zOff = -(0.095 + 0.045 * Math.min(bt, 6) + btj * 0.065) + bz;
                                const xOff = 0.095 + 0.016 * Math.min(bt, 5) + bx + (window._buttSpread || 0) + Math.abs(btj) * 0.025;
                                const yOff = -0.22 + by + btj * 0.065;
                                this.leftButt.position.set(xOff, yOff, zOff);
                                this.rightButt.position.set(-xOff, yOff, zOff);
                            }
                            if (this.waistMesh) {
                                const w = Math.max(0.45, waistVal);
                                const wScale = (w / 0.72) * (1 + activeWaistFlex * 0.08);
                                this.waistMesh.scale.set(wScale, 1 - activeWaistFlex * 0.08, wScale * (1 + Math.abs(activeWaistFlex) * 0.14));
                                this.waistMesh.position.z = activeWaistFlex * 0.035;
                                if (this.beltMesh) this.beltMesh.visible = false;
                            }
                            if (this.pelvis) {
                                this.pelvis.visible = false;
                            }
                            if (this.headPivot && Math.abs(jiggleOffset) > 0.001) {
                                this.headPivot.rotation.set(0, 0, 0);
                            }
                            if (this.headGroup) {
                                this.headGroup.children.forEach((ch) => {
                                    if (ch.isMesh && ch.position.y > 0.1) ch.rotation.x = jiggleOffset * 0.06;
                                });
                            }
                        }
                    };

                    rig.updateProportions(animeBustScale, animeWaistScale);
                    if (rig.isFemale && !isPlayer) {
                        registeredFemaleMeshes.push(rig);
                    }
                    if (cfg && cfg.silhouette === 'female' && window.FEMALE_BODY_JSON) {
                        const fb = (cfg && cfg.bodyJsonKey && window[cfg.bodyJsonKey]) || window.FEMALE_BODY_JSON;
                        console.warn('[FEMALE_BODY_JSON] Применено для', cfg.name || 'female', 'extraParts:', fb.extraParts?.length || 0);
                        const isCustomFullBody = cfg.bodyJsonKey === 'CUSTOM_BODY_JSON';
                        if (isCustomFullBody) {
                            [torsoGroup, headGroup, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot].forEach((grp) => {
                                if (!grp) return;
                                grp.children.forEach((ch) => { if (ch.isMesh) ch.visible = false; });
                            });
                            if (hipsMesh) hipsMesh.visible = false;
                            torsoGroup.scale.set(1, 1, 1);
                            headGroup.scale.set(1, 1, 1);
                            leftArmPivot.scale.set(1, 1, 1);
                            rightArmPivot.scale.set(1, 1, 1);
                            leftLegPivot.scale.set(1, 1, 1);
                            rightLegPivot.scale.set(1, 1, 1);
                            if (Array.isArray(fb.extraParts)) {
                                const cLeftBreast = new THREE.Group();
                                const cRightBreast = new THREE.Group();
                                cLeftBreast.position.set(0.065, 0.1225, 0.075);
                                cRightBreast.position.set(-0.065, 0.1225, 0.075);
                                cLeftBreast.userData._basePos = cLeftBreast.position.clone();
                                cRightBreast.userData._basePos = cRightBreast.position.clone();
                                cLeftBreast.userData._baseScale = cLeftBreast.scale.clone();
                                cRightBreast.userData._baseScale = cRightBreast.scale.clone();
                                torsoGroup.add(cLeftBreast, cRightBreast);
                                rig.leftBreast = cLeftBreast;
                                rig.rightBreast = cRightBreast;
                                const cLeftArmTrig = new THREE.Object3D();
                                const cRightArmTrig = new THREE.Object3D();
                                cLeftArmTrig.position.set(0.26, -0.45, 0);
                                cRightArmTrig.position.set(-0.26, -0.45, 0);
                                leftArmPivot.add(cLeftArmTrig);
                                rightArmPivot.add(cRightArmTrig);
                                rig.leftArmTrigger = cLeftArmTrig;
                                rig.rightArmTrigger = cRightArmTrig;
                                rig.leftHand = cLeftArmTrig;
                                rig.rightHand = cRightArmTrig;
                                fb.extraParts.forEach((ep) => {
                                    let g;
                                    const gp = ep.geoParams;
                                    if (Array.isArray(ep.customGeo) && ep.customGeo.length >= 9) {
                                        g = new THREE.BufferGeometry();
                                        g.setAttribute('position', new THREE.Float32BufferAttribute(ep.customGeo, 3));
                                        g.computeVertexNormals();
                                    } else if (ep.type === 'box') {
                                        g = new THREE.BoxGeometry(gp?.width ?? 0.2, gp?.height ?? 0.2, gp?.depth ?? 0.2);
                                    } else if (ep.type === 'cylinder') {
                                        g = new THREE.CylinderGeometry(gp?.radiusTop ?? 0.1, gp?.radiusBottom ?? 0.1, gp?.height ?? 0.3, gp?.radialSegments ?? 18, gp?.heightSegments ?? 1, !!gp?.openEnded, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI * 2);
                                    } else if (ep.type === 'cone') {
                                        g = new THREE.ConeGeometry(gp?.radius ?? 0.12, gp?.height ?? 0.3, gp?.radialSegments ?? 18);
                                    } else if (ep.type === 'capsule') {
                                        g = new THREE.CapsuleGeometry(gp?.radius ?? 0.09, gp?.length ?? 0.2, gp?.capSegments ?? 8, gp?.radialSegments ?? 16);
                                    } else if (ep.type === 'torus') {
                                        g = new THREE.TorusGeometry(gp?.radius ?? 0.12, gp?.tube ?? 0.04, gp?.radialSegments ?? 12, gp?.tubularSegments ?? 24);
                                    } else {
                                        g = new THREE.SphereGeometry(gp?.radius ?? 0.14, gp?.widthSegments ?? 24, gp?.heightSegments ?? 18, gp?.phiStart ?? 0, gp?.phiLength ?? Math.PI * 2, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI);
                                    }
                                    const m = new THREE.MeshPhongMaterial({ color: ep.color || '#f472b6', shininess: 18, specular: 0x222222, side: THREE.DoubleSide });
                                    const mesh = new THREE.Mesh(g, m);
                                    const p = ep.pos || [0, 0, 0];
                                    const s = ep.scale || [1, 1, 1];
                                    mesh.position.set(p[0], p[1], p[2]);
                                    if (ep.rot) mesh.rotation.set(ep.rot[0], ep.rot[1], ep.rot[2]);
                                    mesh.scale.set(s[0], s[1], s[2]);
                                    mesh.castShadow = true;
                                    mesh.receiveShadow = true;
                                    const nm = ep.name || '';
                                    const isLeftB = nm === 'Грудь Л' || (ep.roles && ep.roles.includes('bust_l'));
                                    const isRightB = nm === 'Грудь П' || (ep.roles && ep.roles.includes('bust_r'));
                                    const isBCopy = /^Грудь\s*П_копия/i.test(nm);
                                    if (nm === 'cylinder_71') rig.shoutMouth = mesh;
                                    if (isLeftB || (isBCopy && p[0] > 0)) {
                                        mesh.position.sub(cLeftBreast.position);
                                        cLeftBreast.add(mesh);
                                    } else if (isRightB || isBCopy) {
                                        mesh.position.sub(cRightBreast.position);
                                        cRightBreast.add(mesh);
                                    } else if (p[1] >= 0.30) {
                                        mesh.position.sub(headGroup.position);
                                        headGroup.add(mesh);
                                    } else if (p[0] > 0.14 && p[1] >= -0.27 && p[1] < 0.30) {
                                        mesh.position.sub(leftArmPivot.position);
                                        leftArmPivot.add(mesh);
                                    } else if (p[0] < -0.14 && p[1] >= -0.27 && p[1] < 0.30) {
                                        mesh.position.sub(rightArmPivot.position);
                                        rightArmPivot.add(mesh);
                                    } else if (p[1] < -0.20 && p[0] >= 0) {
                                        mesh.position.sub(leftLegPivot.position);
                                        leftLegPivot.add(mesh);
                                    } else if (p[1] < -0.20 && p[0] < 0) {
                                        mesh.position.sub(rightLegPivot.position);
                                        rightLegPivot.add(mesh);
                                    } else {
                                        torsoGroup.add(mesh);
                                    }
                                });
                            }
                        } else {
                        if (fb.torso?.scale) torsoGroup.scale.set(...fb.torso.scale);
                        if (fb.hips?.scale && hipsMesh) hipsMesh.scale.set(...fb.hips.scale);
                        if (fb.hips?.pos && hipsMesh) hipsMesh.position.set(...fb.hips.pos);
                        if (fb.head?.scale && headGroup) headGroup.scale.set(...fb.head.scale);
                        if (fb.leftArm?.scale && leftArmPivot) leftArmPivot.scale.set(...fb.leftArm.scale);
                        if (fb.rightArm?.scale && rightArmPivot) rightArmPivot.scale.set(...fb.rightArm.scale);
                        if (fb.leftLeg?.scale && leftLegPivot) leftLegPivot.scale.set(...fb.leftLeg.scale);
                        if (fb.rightLeg?.scale && rightLegPivot) rightLegPivot.scale.set(...fb.rightLeg.scale);
                        if (Array.isArray(fb.extraParts)) {
                            fb.extraParts.forEach((ep) => {
                                let g;
                                const gp = ep.geoParams;
                                if (Array.isArray(ep.customGeo) && ep.customGeo.length >= 9) {
                                    g = new THREE.BufferGeometry();
                                    g.setAttribute('position', new THREE.Float32BufferAttribute(ep.customGeo, 3));
                                    g.computeVertexNormals();
                                } else if (ep.type === 'box') {
                                    g = new THREE.BoxGeometry(gp?.width ?? 0.2, gp?.height ?? 0.2, gp?.depth ?? 0.2);
                                } else if (ep.type === 'cylinder') {
                                    g = new THREE.CylinderGeometry(gp?.radiusTop ?? 0.1, gp?.radiusBottom ?? 0.1, gp?.height ?? 0.3, gp?.radialSegments ?? 18, gp?.heightSegments ?? 1, !!gp?.openEnded, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI * 2);
                                } else if (ep.type === 'cone') {
                                    g = new THREE.ConeGeometry(gp?.radius ?? 0.12, gp?.height ?? 0.3, gp?.radialSegments ?? 18);
                                } else if (ep.type === 'capsule') {
                                    g = new THREE.CapsuleGeometry(gp?.radius ?? 0.09, gp?.length ?? 0.2, gp?.capSegments ?? 8, gp?.radialSegments ?? 16);
                                } else if (ep.type === 'torus') {
                                    g = new THREE.TorusGeometry(gp?.radius ?? 0.12, gp?.tube ?? 0.04, gp?.radialSegments ?? 12, gp?.tubularSegments ?? 24);
                                } else {
                                    g = new THREE.SphereGeometry(gp?.radius ?? 0.14, gp?.widthSegments ?? 24, gp?.heightSegments ?? 18, gp?.phiStart ?? 0, gp?.phiLength ?? Math.PI * 2, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI);
                                }
                                const m = ep.color ? new THREE.MeshPhongMaterial({ color: ep.color, shininess: 18, specular: 0x222222, side: THREE.DoubleSide }) : (ep.mat === 'shirt' ? shirtMat : ep.mat === 'pants' ? pantsMat : ep.mat === 'skin' ? skinMat : new THREE.MeshLambertMaterial({ color: ep.mat || '#f5d0c5' }));
                                const mesh = new THREE.Mesh(g, m);
                                const p = ep.pos || [0, 0, 0];
                                const s = ep.scale || [1, 1, 1];
                                mesh.position.set(p[0], p[1], p[2]);
                                if (ep.rot) mesh.rotation.set(ep.rot[0], ep.rot[1], ep.rot[2]);
                                mesh.scale.set(s[0], s[1], s[2]);
                                torsoGroup.add(mesh);
                            });
                        }
                        }
                    }
                    return rig;
                }

                // =================================================================
                // СОЗДАНИЕ ИГРОКА И 3-Й РОЗОВОЙ РУКИ
                // =================================================================
                let playerRig = null;
                let heldBlockMesh = null;

                function applyThirdArmSettings() {
                    if (!playerRig || !playerRig.thirdArmPivot) return;
                    playerRig.thirdArmPivot.visible = thirdArmVisible;
                    playerRig.thirdArmPivot.position.set(0, 0.08 + thirdArmOffsetY, 0.13);
                    const len = Math.max(0.4, thirdArmLength);
                    playerRig.thirdArmMesh.scale.set(1, len, 1);
                    playerRig.thirdArmMesh.position.set(0, 0, 0.28 * len);
                    playerRig.thirdArmTip.position.set(0, 0, 0.56 * len);
                    playerRig.thirdArmTip.visible = true;
                }

                function updateFirstPersonHeldBlock() {
                    if (heldBlockMesh) heldBlockMesh.visible = false;
                    const isBlaster = hotbar[activeSlot] === 'snow_blaster';
                    if (playerRig && playerRig.rightArmPivot) {
                        if (!playerRig._snowBlasterMesh && isBlaster) {
                            const g = new THREE.Group();
                            const bodyMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.35, roughness: 0.35 });
                            const whiteMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.25 });
                            const gripMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
                            const tankMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x0284c7, emissiveIntensity: 0.35, transparent: true, opacity: 0.9 });
                            const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.44), bodyMat);
                            body.position.set(0, 0, 0.12);
                            const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.28, 10), whiteMat);
                            barrel.rotation.x = Math.PI * 0.5;
                            barrel.position.set(0, 0.02, 0.42);
                            const grip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 0.10), gripMat);
                            grip.position.set(0, -0.14, 0.0);
                            const tank1 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), tankMat);
                            tank1.position.set(0, 0.13, 0.06);
                            const tank2 = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), tankMat);
                            tank2.position.set(0, 0.12, 0.20);
                            g.add(body, barrel, grip, tank1, tank2);
                            g.position.set(0.0, -0.46, 0.22);
                            g.rotation.set(0.05, 0, 0);
                            playerRig.rightArmPivot.add(g);
                            playerRig._snowBlasterMesh = g;
                        }
                        if (playerRig._snowBlasterMesh) {
                            playerRig._snowBlasterMesh.visible = isBlaster;
                        }
                    }
                    window._snowBlasterActive = isBlaster;
                    if (typeof window._updateSnowBlasterUI === 'function') window._updateSnowBlasterUI();
                }

                function updateCameraVisibility() {
                    if (!playerRig) return;
                    if (cameraMode === 0 && !isEditorOpen) {
                        playerRig.headGroup.visible = false;
                        document.getElementById('crosshair').classList.remove('hidden');
                    } else {
                        playerRig.headGroup.visible = true;
                        document.getElementById('crosshair').classList.add('hidden');
                    }
                }

                function rebuildPlayerRig() {
                    if (playerRig) scene.remove(playerRig.root);
                    playerRig = buildHumanoidRig(playerSkinConfig, { isPlayer: true });
                    playerRig.root.scale.set(1.0, 1.30, 1.0);
                    scene.add(playerRig.root);

                    heldBlockMesh = new THREE.Mesh(
                        new THREE.BoxGeometry(0.24, 0.24, 0.24),
                        BLOCK_TYPES.grass.materials
                    );
                    heldBlockMesh.position.set(0, -0.52, 0.14);
                    playerRig.leftArmPivot.add(heldBlockMesh);

                    applyThirdArmSettings();
                    updateFirstPersonHeldBlock();
                    updateCameraVisibility();
                }

                // =================================================================
                // ОВЕЧКИ И 16 АНИМЕ-ПЕРСОНАЖЕЙ (ВКЛЮЧАЯ 12 ДЕВОЧЕК)
                // =================================================================
                function createSheepMesh() {
                    const group = new THREE.Group();
                    const woolMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
                    const skinMat = new THREE.MeshLambertMaterial({ color: 0xfecdd3 });
                    const darkMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });

                    const bodyPivot = new THREE.Group();
                    bodyPivot.position.set(0, 0.65, 0);
                    group.add(bodyPivot);

                    const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.68, 1.05), woolMat);
                    bodyPivot.add(body);

                    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.18), woolMat);
                    tail.position.set(0, 0.12, -0.58);
                    bodyPivot.add(tail);

                    const headGroup = new THREE.Group();
                    headGroup.position.set(0, 0.18, 0.62);
                    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.48), skinMat);
                    const woolHat = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.14, 0.50), woolMat);
                    woolHat.position.set(0, 0.22, -0.02);
                    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.03), darkMat);
                    eyeL.position.set(0.13, 0.04, 0.24);
                    const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.03), darkMat);
                    eyeR.position.set(-0.13, 0.04, 0.24);
                    headGroup.add(head, woolHat, eyeL, eyeR);
                    bodyPivot.add(headGroup);

                    const legGeo = new THREE.BoxGeometry(0.18, 0.46, 0.18);
                    const legs = [
                        [-0.22, -0.44, 0.32],
                        [0.22, -0.44, 0.32],
                        [-0.22, -0.44, -0.32],
                        [0.22, -0.44, -0.32]
                    ].map(([lx, ly, lz]) => {
                        const pivot = new THREE.Group();
                        pivot.position.set(lx, -0.25, lz);
                        const m = new THREE.Mesh(legGeo, skinMat);
                        m.position.set(0, -0.20, 0);
                        pivot.add(m);
                        bodyPivot.add(pivot);
                        return pivot;
                    });

                    if (typeof cfg !== 'undefined' && cfg && cfg.silhouette === 'female' && window.FEMALE_BODY_JSON) {
                        const fb = (cfg && cfg.bodyJsonKey && window[cfg.bodyJsonKey]) || window.FEMALE_BODY_JSON;
                        console.warn('[FEMALE_BODY_JSON] Применено для', cfg.name || 'female', 'extraParts:', fb.extraParts?.length || 0);
                        if (fb.torso?.scale) torsoGroup.scale.set(...fb.torso.scale);
                        if (fb.hips?.scale && hipsMesh) hipsMesh.scale.set(...fb.hips.scale);
                        if (fb.hips?.pos && hipsMesh) hipsMesh.position.set(...fb.hips.pos);
                        if (fb.head?.scale && headGroup) headGroup.scale.set(...fb.head.scale);
                        if (fb.leftArm?.scale && leftArmPivot) leftArmPivot.scale.set(...fb.leftArm.scale);
                        if (fb.rightArm?.scale && rightArmPivot) rightArmPivot.scale.set(...fb.rightArm.scale);
                        if (fb.leftLeg?.scale && leftLegPivot) leftLegPivot.scale.set(...fb.leftLeg.scale);
                        if (fb.rightLeg?.scale && rightLegPivot) rightLegPivot.scale.set(...fb.rightLeg.scale);
                        if (Array.isArray(fb.extraParts) && typeof torsoGroup !== 'undefined') {
                            fb.extraParts.forEach((ep) => {
                                let g;
                                const gp = ep.geoParams;
                                if (Array.isArray(ep.customGeo) && ep.customGeo.length >= 9) {
                                    g = new THREE.BufferGeometry();
                                    g.setAttribute('position', new THREE.Float32BufferAttribute(ep.customGeo, 3));
                                    g.computeVertexNormals();
                                } else if (ep.type === 'box') {
                                    g = new THREE.BoxGeometry(gp?.width ?? 0.2, gp?.height ?? 0.2, gp?.depth ?? 0.2);
                                } else if (ep.type === 'cylinder') {
                                    g = new THREE.CylinderGeometry(gp?.radiusTop ?? 0.1, gp?.radiusBottom ?? 0.1, gp?.height ?? 0.3, gp?.radialSegments ?? 18, gp?.heightSegments ?? 1, !!gp?.openEnded, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI * 2);
                                } else if (ep.type === 'cone') {
                                    g = new THREE.ConeGeometry(gp?.radius ?? 0.12, gp?.height ?? 0.3, gp?.radialSegments ?? 18);
                                } else if (ep.type === 'capsule') {
                                    g = new THREE.CapsuleGeometry(gp?.radius ?? 0.09, gp?.length ?? 0.2, gp?.capSegments ?? 8, gp?.radialSegments ?? 16);
                                } else if (ep.type === 'torus') {
                                    g = new THREE.TorusGeometry(gp?.radius ?? 0.12, gp?.tube ?? 0.04, gp?.radialSegments ?? 12, gp?.tubularSegments ?? 24);
                                } else {
                                    g = new THREE.SphereGeometry(gp?.radius ?? 0.14, gp?.widthSegments ?? 24, gp?.heightSegments ?? 18, gp?.phiStart ?? 0, gp?.phiLength ?? Math.PI * 2, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI);
                                }
                                const m = ep.color ? new THREE.MeshPhongMaterial({ color: ep.color, shininess: 18, specular: 0x222222, side: THREE.DoubleSide }) : (ep.mat === 'shirt' ? shirtMat : ep.mat === 'pants' ? pantsMat : ep.mat === 'skin' ? skinMat : new THREE.MeshLambertMaterial({ color: ep.mat || '#f5d0c5' }));
                                const mesh = new THREE.Mesh(g, m);
                                const p = ep.pos || [0, 0, 0];
                                const s = ep.scale || [1, 1, 1];
                                mesh.position.set(p[0], p[1], p[2]);
                                if (ep.rot) mesh.rotation.set(ep.rot[0], ep.rot[1], ep.rot[2]);
                                mesh.scale.set(s[0], s[1], s[2]);
                                torsoGroup.add(mesh);
                            });
                        }
                    }
                    return { root: group, bodyPivot, headGroup, legs };
                }

                function updateEntityCounter() {
                    const el = document.getElementById('sheep-count-display');
                    if (el) el.textContent = `👥${entities.length}`;
                }

                function spawnSheep(x, z) {
                    const meshRig = createSheepMesh();
                    meshRig.root.position.set(x, 3.5, z);
                    scene.add(meshRig.root);
                    entities.push({
                        kind: 'sheep',
                        netId: 'sheep-' + entities.length,
                        name: 'Овечка',
                        rig: meshRig,
                        pos: meshRig.root.position,
                        yaw: Math.random() * Math.PI * 2,
                        walkTimer: Math.random() * 4,
                        isMoving: true,
                        stepPhase: Math.random() * 6
                    });
                    updateEntityCounter();
                }

                function spawnAnimeCharacter(presetKey, x, z) {
                    const preset = PRESETS[presetKey];
                    if (!preset) return;
                    const configCopy = Object.assign({}, preset);
                    const rig = buildHumanoidRig(configCopy, { isPlayer: false });
                    rig.root.position.set(x, 3.5, z);
                    scene.add(rig.root);
                    const ent = {
                        kind: 'anime',
                        netId: 'anime-' + presetKey,
                        presetKey,
                        name: configCopy.name,
                        config: configCopy,
                        rig,
                        pos: rig.root.position,
                        yaw: Math.random() * Math.PI * 2,
                        walkTimer: Math.random() * 4,
                        isMoving: true,
                        stepPhase: Math.random() * 6
                    };
                    entities.push(ent);
                    updateEntityCounter();
                    return ent;
                }

                function rebuildAnimeEntity(ent) {
                    if (!ent || ent.kind !== 'anime') return;
                    const oldIdx = registeredFemaleMeshes.indexOf(ent.rig);
                    if (oldIdx !== -1) registeredFemaleMeshes.splice(oldIdx, 1);
                    const savedPos = ent.pos.clone();
                    const savedYaw = ent.yaw;
                    scene.remove(ent.rig.root);
                    const newRig = buildHumanoidRig(ent.config, { isPlayer: false });
                    newRig.root.position.copy(savedPos);
                    newRig.root.rotation.y = savedYaw;
                    scene.add(newRig.root);
                    ent.rig = newRig;
                    ent.pos = newRig.root.position;
                    if (carriedEntity === ent) {
                        setEntitySheepPose(ent, true);
                    }
                }

                spawnSheep(8, -5);
                spawnSheep(10, -6);
                spawnSheep(9, -4);
                spawnSheep(-4, 4);

                [
                    ['miku', -2.5, 3.2],
                    ['naruto', 3.0, 2.8],
                    ['neko', -4.2, -2.5],
                    ['tanjiro', 4.5, -2.0],
                    ['sakura', -1.5, -4.5],
                    ['zenitsu', 2.2, 5.5],
                    ['rem', -5.5, 1.5],
                    ['asuka', 5.2, 4.2],
                    ['gojo', -3.5, 6.2],
                    ['nezuko', 1.5, -6.0],
                    ['zerotwo', -6.2, -4.8],
                    ['shinobu', 6.0, -3.5],
                    ['yor', -2.2, 7.5],
                    ['makima', 3.8, 7.2],
                    ['hinata', -7.2, 3.8],
                    ['megumin', 6.8, 1.2]
                ].forEach(([key, ax, az]) => spawnAnimeCharacter(key, ax, az));

                // =================================================================
                // ИГРОК, УВЕДОМЛЕНИЯ, НЕ ЗАВИСАЮЩИЕ ОБЛАЧКА КРИКА И КОНФЕТТИ
                // =================================================================
                const player = {
                    pos: new THREE.Vector3(0, 3.5, 0),
                    vel: new THREE.Vector3(0, 0, 0),
                    yaw: 0,
                    pitch: -0.08,
                    onGround: false,
                    stepPhase: 0
                };

                const toastBanner = document.getElementById('toast-banner');
                const toastText = document.getElementById('toast-text');
                let toastTimer = null;

                function showToast(msg) {
                    if (!toastText || !toastBanner) return;
                    toastText.textContent = msg;
                    toastBanner.style.opacity = '1';
                    if (toastTimer) clearTimeout(toastTimer);
                    toastTimer = setTimeout(() => {
                        toastBanner.style.opacity = '0';
                    }, 1800);
                }
                window.showGameToast = showToast;

                const shoutBubble = document.getElementById('shout-bubble');
                const shoutBubbleText = document.getElementById('shout-bubble-text');
                const shoutPhrasesInput = document.getElementById('input-shout-phrases');

                function hideShoutBubble() {
                    shoutTimeLeft = 0;
                    if (shoutBubble) {
                        shoutBubble.style.opacity = '0';
                        shoutBubble.style.display = 'none';
                    }
                    if (carriedEntity && carriedEntity.rig && carriedEntity.rig.setMouthShouting) {
                        carriedEntity.rig.setMouthShouting(false);
                    }
                }

                if (shoutBubble) {
                    shoutBubble.onclick = (e) => {
                        e.stopPropagation();
                        hideShoutBubble();
                    };
                }

                function triggerCharacterShout() {
                    if (!carriedEntity) {
                        hideShoutBubble();
                        return;
                    }
                    const raw = (shoutPhrasesInput ? shoutPhrasesInput.value : '').trim();
                    const lines = raw.split('\n').map((s) => s.trim()).filter(Boolean);
                    const phrase = lines.length > 0
                        ? lines[Math.floor(Math.random() * lines.length)]
                        : 'Урааа! Снежный покров стелется! ❄️';
                    const speaker = carriedEntity.name || 'Персонаж';
                    shoutBubbleText.textContent = `${speaker}: «${phrase}»`;
                    shoutTimeLeft = 2.4;
                    shoutBubble.style.display = 'block';
                    shoutBubble.style.opacity = '1';
                    if (carriedEntity.rig && carriedEntity.rig.setMouthShouting) {
                        carriedEntity.rig.setMouthShouting(true);
                    }
                    if (typeof mpBroadcast === 'function' && mp && mp.connected) {
                        mpBroadcast({ type: 'shout', netId: carriedEntity.netId, text: shoutBubbleText.textContent });
                    }
                    playShoutSound2();
                }

                const confettiGeo = new THREE.BoxGeometry(0.08, 0.08, 0.03);
                const confettiMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

                const SHAKE_AUDIO_URLS = [
 
					
                 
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
                const audioCache = new Map();
                function playAudioAt(url, vol = 0.7, broadcastNet = true) {
                    if (!url || window._soundMuted) return;
                    try {
                        let base = audioCache.get(url);
                        if (!base) {
                            base = new Audio(url);
                            base.preload = 'auto';
                            audioCache.set(url, base);
                        }
                        const a = base.cloneNode();
                        a.volume = Math.max(0, Math.min(1, vol));
                        a.play().catch(() => {});
                    } catch (e) {}
                    if (broadcastNet && typeof mpBroadcast === 'function' && mp && mp.connected) {
                        mpBroadcast({ type: 'sound', url, x: player.pos.x, y: player.pos.y, z: player.pos.z });
                    }
                }
                function playRandomShakeAudio() {
                    const cycleUrls = SHAKE_AUDIO_URLS.filter((u) => !String(u).toLowerCase().includes('sound2'));
                    if (!cycleUrls.length) return;
                    const url = cycleUrls[Math.floor(Math.random() * cycleUrls.length)];
                    playAudioAt(url, 0.7, true);
                }
                function playShoutSound2() {
                    if (Math.random() >= 0.7) return;
                    const s2Urls = SHAKE_AUDIO_URLS.filter((u) => String(u).toLowerCase().includes('sound2'));
                    if (!s2Urls.length) return;
                    const url = s2Urls[Math.floor(Math.random() * s2Urls.length)];
                    playAudioAt(url, 0.75, true);
                }
                function spawnConfettiBurst(count = 18, originOverride = null, fromNet = false, yawOverride = null) {
                    const origin = originOverride ? originOverride.clone() : new THREE.Vector3(player.pos.x, player.pos.y + 1.0, player.pos.z);
                    if (!originOverride && playerRig && playerRig.thirdArmTip) {
                        playerRig.thirdArmTip.getWorldPosition(origin);
                    }
                    const yawUse = typeof yawOverride === 'number' ? yawOverride : player.yaw;
                    if (!fromNet && typeof mpBroadcast === 'function' && mp && mp.connected) {
                        mpBroadcast({ type: 'confetti', x: origin.x, y: origin.y, z: origin.z, count, yaw: yawUse });
                    }
                    for (let i = 0; i < count; i++) {
                        const m = new THREE.Mesh(confettiGeo, confettiMat);
                        m.position.copy(origin);
                        scene.add(m);
                        const fwdX = -Math.sin(yawUse);
                        const fwdZ = -Math.cos(yawUse);
                        const spread = (Math.random() - 0.5) * 0.14;
                        const spd = 7.5 + Math.random() * 4.0;
                        confettiParticles.push({
                            mesh: m,
                            vel: new THREE.Vector3((fwdX + spread) * spd, 2.2 + Math.random() * 1.4, (fwdZ + spread) * spd),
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
                                if (worldMap.has(keyOf(sx, 3, sz)) && !worldMap.has(keyOf(sx, 4, sz))) {
                                    setBlockData(sx, 4, sz, 'snow');
                                }
                            }
                        }
                    }
                }

                function spawnHeavySnowInFront(maxDist = 10, halfWidth = 5) {
                    const fwdX = -Math.sin(player.yaw);
                    const fwdZ = -Math.cos(player.yaw);
                    const rightX = Math.cos(player.yaw);
                    const rightZ = -Math.sin(player.yaw);
                    const seen = new Set();
                    for (let d = 1; d <= maxDist; d += 0.75) {
                        for (let s = -halfWidth; s <= halfWidth; s += 0.75) {
                            const sx = Math.round(player.pos.x + fwdX * d + rightX * s);
                            const sz = Math.round(player.pos.z + fwdZ * d + rightZ * s);
                            const k2 = `${sx},${sz}`;
                            if (seen.has(k2)) continue;
                            seen.add(k2);
                            for (let y = 24; y >= 1; y--) {
                                const t = worldMap.get(keyOf(sx, y, sz));
                                if (t && t !== 'snow') {
                                    if (!worldMap.has(keyOf(sx, y + 1, sz))) {
                                        setBlockData(sx, y + 1, sz, 'snow');
                                    }
                                    break;
                                }
                            }
                        }
                    }
                }

                function clearSnowLayer() {
                    let removed = 0;
                    worldMap.forEach((type, k) => {
                        if (type === 'snow') {
                            worldMap.delete(k);
                            unindexWorldBlockKey(k);
                            removed++;
                        }
                    });
                    if (removed > 0) worldDirty = true;
                    showToast(`🧹 Убран снежный покров (${removed} шт.)`);
                }

                const btnClearSnow = document.getElementById('btn-clear-snow');
                if (btnClearSnow) btnClearSnow.onclick = clearSnowLayer;
                const btnQuickClearSnow = document.getElementById('btn-quick-clear-snow');
                if (btnQuickClearSnow) btnQuickClearSnow.onclick = (e) => { e.stopPropagation(); clearSnowLayer(); };

                // =================================================================
                // ПОЗА ОВЕЧКИ, ВЗЯТИЕ, ТРЯСКА И 3 РИТМ-КНОПКИ
                // =================================================================
                function setEntitySheepPose(ent, active) {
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

                const grabSheepLabel = document.getElementById('grab-sheep-label');
                const grabSheepIcon = document.getElementById('grab-sheep-icon');
                const btnGrabSheep = document.getElementById('btn-grab-sheep');
                const btnShakeFb = document.getElementById('btn-shake-fb');
                const btnShakeUd = document.getElementById('btn-shake-ud');
                const btnShakeUd2 = document.getElementById('btn-shake-ud2');
                if (btnShakeUd2) btnShakeUd2.onclick = () => setShakeMode('ud2');
                function rotateTargetCamera() {
                    const hit = raycastVoxel(6.0);
                    if (hit && worldMap.get(keyOf(hit.bx, hit.by, hit.bz)) === 'camera_block') {
                        const k = keyOf(hit.bx, hit.by, hit.bz);
                        const nextDir = ((cameraDirs.get(k) || 0) + 1) % 6;
                        cameraDirs.set(k, nextDir);
                        if (mp && mp.connected) mpBroadcast({ type: 'blockMeta', key: k, dir: nextDir });
                        const names = ['Север (-Z)', 'Восток (+X)', 'Юг (+Z)', 'Запад (-X)', 'Вверх (+Y)', 'Вниз (-Y)'];
                        showToast(`📹 Поворот камеры: ${names[nextDir]}`);
                    } else {
                        showToast('Наведите прицел на блок камеры!');
                    }
                }
                window.rotateTargetCamera = rotateTargetCamera;
                window.addEventListener('keydown', (e) => {
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._shiftHeld = true;
                    if (e.code === 'KeyJ' && !isEditorOpen && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
                        setShakeMode('ud2');
                    }
                });
                const shakeFbLabel = document.getElementById('shake-fb-label');
                const shakeUdLabel = document.getElementById('shake-ud-label');
                const shakeProgressWrap = document.getElementById('shake-progress-wrap');
                const shakeProgressBar = document.getElementById('shake-progress-bar');
                const shakeProgressPct = document.getElementById('shake-progress-pct');

                const minigameHud = document.getElementById('shake-minigame-hud');
                const mgCursorEl = document.getElementById('mg-cursor');
                const mgSpeedBadge = document.getElementById('mg-speed-badge');
                const mgComboBadge = document.getElementById('mg-combo-badge');
                const mgScoreBadge = document.getElementById('mg-score-badge');
                const mgButtons = [
                    document.getElementById('btn-mg-1'),
                    document.getElementById('btn-mg-2'),
                    document.getElementById('btn-mg-3')
                ];

                function highlightActiveMinigameButton() {
                    mgButtons.forEach((btn, i) => {
                        if (!btn) return;
                        if (i === mgActiveBtnIndex) {
                            btn.classList.add('border-lime-300', 'bg-emerald-700/90', 'shadow-[0_0_12px_rgba(74,222,128,0.75)]');
                        } else {
                            btn.classList.remove('border-lime-300', 'bg-emerald-700/90', 'shadow-[0_0_12px_rgba(74,222,128,0.75)]');
                        }
                    });
                }

                function updateMinigameHUDVisibility() {
                    if (((carriedEntity && shakeMode !== 'none') || (strokeArmMode && !safeMode)) && !isEditorOpen) {
                        minigameHud.classList.remove('hidden');
                        shakeProgressWrap.classList.remove('hidden');
                        highlightActiveMinigameButton();
                    } else {
                        minigameHud.classList.add('hidden');
                        shakeProgressWrap.classList.add('hidden');
                    }
                }

                function triggerMinigameHit(btnIdx) {
                    if ((!carriedEntity || shakeMode === 'none') && (!strokeArmMode || safeMode)) return;
                    const inGreenZone = mgCursorPos >= 34 && mgCursorPos <= 66;
                    const rightButton = btnIdx === mgActiveBtnIndex;

                    if (inGreenZone && rightButton) {
                        mgCombo = Math.min(12, mgCombo + 1);
                        mgScore += 10 * mgCombo;
                        mgBoostMult = Math.min(3.5, mgBoostMult + 0.35);
                        shakeDuration += 0.95;
                        showToast(`🔥 СУПЕР-РИТМ! Ускорение ${mgBoostMult.toFixed(1)}x`);
                    } else if (inGreenZone || rightButton) {
                        mgScore += 5;
                        mgBoostMult = Math.min(3.5, mgBoostMult + 0.15);
                        shakeDuration += 0.45;
                    } else {
                        mgCombo = 1;
                        mgBoostMult = Math.max(1.0, mgBoostMult - 0.25);
                    }

                    if (strokeArmMode && mgBoostMult >= 3.1) {
                        if (!strokeClimaxTriggered) {
                            strokeClimaxTriggered = true;
                            strokeClimaxTimer = 2.6;
                            spawnConfettiBurst(65);
                            spawnHeavySnowInFront(10, 5);
                            if (typeof playRandomShakeAudio === 'function') playRandomShakeAudio();
                            showToast('❄️🎉 3.1x! Конфетти и море снега!');
                        } else if (inGreenZone && rightButton) {
                            spawnConfettiBurst(35);
                            spawnHeavySnowInFront(8, 4);
                        }
                    }

                    mgActiveBtnIndex = (mgActiveBtnIndex + 1 + Math.floor(Math.random() * 2)) % 3;
                    highlightActiveMinigameButton();
                    mgSpeedBadge.textContent = `⚡${mgBoostMult.toFixed(1)}x`;
                    mgComboBadge.textContent = `x${mgCombo}`;
                    mgScoreBadge.textContent = `${mgScore}`;
                }

                mgButtons.forEach((btn, i) => {
                    if (!btn) return;
                    btn.onclick = (e) => {
                        e.stopPropagation();
                        triggerMinigameHit(i);
                    };
                });

                function updateShakeButtonsUI() {
                    if (shakeMode === 'fb') {
                        shakeFbLabel.textContent = 'Вперёд: ВКЛ';
                        btnShakeFb.classList.add('border-fuchsia-300', 'bg-fuchsia-700/90', 'shadow-[0_0_12px_rgba(232,121,249,0.65)]');
                    } else {
                        shakeFbLabel.textContent = 'Вперёд';
                        btnShakeFb.classList.remove('border-fuchsia-300', 'bg-fuchsia-700/90', 'shadow-[0_0_12px_rgba(232,121,249,0.65)]');
                    }

                    if (shakeMode !== 'ud' && shakeMode !== 'ud2' && window._udTriggerMesh) {
                        window._udTriggerMesh.visible = false;
                    }
                    if (shakeMode !== 'ud2' && typeof applyThirdArmSettings === 'function') {
                        applyThirdArmSettings();
                    }
                    if (shakeMode === 'ud') {
                        shakeUdLabel.textContent = 'Вверх: ВКЛ';
                        btnShakeUd.classList.add('border-violet-300', 'bg-violet-700/90', 'shadow-[0_0_12px_rgba(167,139,250,0.65)]');
                    } else {
                        shakeUdLabel.textContent = 'Вверх';
                        btnShakeUd.classList.remove('border-violet-300', 'bg-violet-700/90', 'shadow-[0_0_12px_rgba(167,139,250,0.65)]');
                    }
                    updateMinigameHUDVisibility();
                }

                function toggleCarryEntity() {
                    if (carriedEntity) {
                        hideShoutBubble();
                        setEntitySheepPose(carriedEntity, false);
                        if (carriedEntity.rig) {
                            ['leftBreast', 'rightBreast', 'leftButt', 'rightButt'].forEach((k) => {
                                const obj = carriedEntity.rig[k];
                                if (obj && obj.userData._basePos) obj.position.copy(obj.userData._basePos);
                                if (obj && obj.userData._baseScale) obj.scale.copy(obj.userData._baseScale);
                            });
                        }
                        if (carriedEntity.rig && typeof carriedEntity.rig.updateProportions === 'function') {
                            carriedEntity.rig.updateProportions(animeBustScale, animeWaistScale, 0, 0, typeof animeButtScale !== 'undefined' ? animeButtScale : 1);
                        }
                        carriedEntity.rig.root.rotation.set(0, carriedEntity.yaw, 0);
                        if (carriedEntity.kind === 'anime' && carriedEntity.rig && carriedEntity.rig.root) carriedEntity.rig.root.scale.setScalar(1.0);
                        if (carriedEntity.rig && typeof window._deformButtForRig === 'function') window._deformButtForRig(carriedEntity.rig, null);
                        carriedEntity.pos.y = 3.5;
                        showToast(`🤲 Отпущен(а): ${carriedEntity.name}`);
                        carriedEntity = null;
                        shakeMode = 'none';
                        shakeDuration = 0;
                        mgBoostMult = 1.0;
                        grabSheepLabel.textContent = 'Взять';
                        grabSheepIcon.textContent = '🤲';
                        btnGrabSheep.classList.remove('border-amber-400', 'bg-amber-900/80');
                        updateShakeButtonsUI();
                        return;
                    }

                    let best = null;
                    let bestDist = 4.4;
                    entities.forEach((ent) => {
                        const d = ent.pos.distanceTo(player.pos);
                        if (d < bestDist) {
                            bestDist = d;
                            best = ent;
                        }
                    });

                    if (!best) {
                        showToast('Подойдите ближе к овечке или аниме-персонажу!');
                        return;
                    }

                    carriedEntity = best;
                    setEntitySheepPose(carriedEntity, true);
                    grabSheepLabel.textContent = 'Отпустить';
                    grabSheepIcon.textContent = '⬇️';
                    btnGrabSheep.classList.add('border-amber-400', 'bg-amber-900/80');
                    showToast(`🤲 Взяли: ${carriedEntity.name}! Нажмите «Вперёд» или «Вверх»`);
                    updateMinigameHUDVisibility();
                }

                let savedPreUdState = null;
                function setShakeMode(mode) {
                    if (!carriedEntity && !coShakingEntity) {
                        showToast('Сначала возьмите персонажа или овечку кнопкой «🤲 Взять» (F)!');
                        return;
                    }
                    const prevMode = shakeMode;
                    if (shakeMode === mode) {
                        shakeMode = 'none';
                        shakeDuration = 0;
                        mgBoostMult = 1.0;
                        const entToReset = carriedEntity || coShakingEntity;
                        if (entToReset && entToReset.rig && typeof entToReset.rig.updateProportions === 'function') {
                            entToReset.rig.updateProportions(animeBustScale, animeWaistScale, 0, 0, typeof animeButtScale !== 'undefined' ? animeButtScale : 1);
                        }
                        if (entToReset && entToReset.rig) {
                            ['leftBreast', 'rightBreast', 'leftButt', 'rightButt'].forEach((k) => {
                                const obj = entToReset.rig[k];
                                if (obj && obj.userData._basePos) obj.position.copy(obj.userData._basePos);
                                if (obj && obj.userData._baseScale) obj.scale.copy(obj.userData._baseScale);
                            });
                        }
                    } else {
                        shakeMode = mode;
                        shakeDuration = 0;
                        mgBoostMult = 1.0;
                    }
                    if ((shakeMode === 'ud' || shakeMode === 'ud2') && prevMode !== 'ud' && prevMode !== 'ud2') {
                        savedPreUdState = { heldOffsetY, heldOffsetZ, heldRotDegX, heldRotDegY, heldRotDegZ, thirdArmOffsetY, thirdArmUdAngleDeg, shakeSpeedMult };
                    }
                    if (shakeMode !== 'ud' && shakeMode !== 'ud2' && window._udTriggerMesh) {
                        window._udTriggerMesh.visible = false;
                    }
                    if (shakeMode !== 'ud2' && typeof applyThirdArmSettings === 'function') {
                        applyThirdArmSettings();
                    }
                    if (shakeMode === 'ud') {
                        heldOffsetY = -0.80;
                        heldOffsetZ = 0.60;
                        heldRotDegZ = 0;
                        heldRotDegX = -110;
                        heldRotDegY = -180;
                        thirdArmOffsetY = -0.40;
                        thirdArmUdAngleDeg = -70;
                        window._udSlideAngleDeg = -70;
                        if (carriedEntity && carriedEntity.rig && carriedEntity.rig.headGroup) {
                            carriedEntity.rig.headGroup.rotation.set(-0.25, 0, 0);
                            carriedEntity.rig.headGroup.position.z = -0.05;
                        }
                        if (playerRig && playerRig.thirdArmPivot) {
                            playerRig.thirdArmPivot.position.y = 0.08 + thirdArmOffsetY;
                            playerRig.thirdArmPivot.rotation.x = (thirdArmUdAngleDeg * Math.PI) / 180;
                        }
                    } else if (shakeMode === 'ud2') {
                        heldOffsetY = -0.50;
                        heldOffsetZ = 0.45;
                        heldRotDegZ = 180;
                        heldRotDegX = -70;
                        heldRotDegY = 0;
                        thirdArmOffsetY = -0.40;
                        thirdArmLength = 1.00;
                        thirdArmUdAngleDeg = -60;
                        if (playerRig && playerRig.thirdArmPivot) {
                            playerRig.thirdArmPivot.position.y = 0.08 + thirdArmOffsetY;
                            playerRig.thirdArmPivot.rotation.x = (thirdArmUdAngleDeg * Math.PI) / 180;
                        }
                        if (carriedEntity && carriedEntity.rig) {
                            const r = carriedEntity.rig;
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
                    } else if (savedPreUdState) {
                        heldOffsetY = savedPreUdState.heldOffsetY;
                        heldOffsetZ = savedPreUdState.heldOffsetZ;
                        heldRotDegX = savedPreUdState.heldRotDegX;
                        heldRotDegY = savedPreUdState.heldRotDegY;
                        heldRotDegZ = savedPreUdState.heldRotDegZ;
                        thirdArmOffsetY = savedPreUdState.thirdArmOffsetY;
                        thirdArmUdAngleDeg = savedPreUdState.thirdArmUdAngleDeg;
                        shakeSpeedMult = savedPreUdState.shakeSpeedMult;
                        savedPreUdState = null;
                        if (playerRig && playerRig.thirdArmPivot) {
                            playerRig.thirdArmPivot.position.y = 0.08 + thirdArmOffsetY;
                            playerRig.thirdArmPivot.rotation.x = 0;
                        }
                        if (carriedEntity && carriedEntity.rig) {
                            if (carriedEntity.rig.hipsMesh) carriedEntity.rig.hipsMesh.visible = true;
                            setEntitySheepPose(carriedEntity, true);
                        }
                    }
                    mgCombo = 1;
                    mgActiveBtnIndex = Math.floor(Math.random() * 3);
                    updateShakeButtonsUI();
                }

                function toggleHeldFlip180() {
                    heldRotDegY = heldRotDegY >= 90 || heldRotDegY <= -90 ? 0 : 180;
                    const slY = document.getElementById('slider-held-rot-y');
                    const valY = document.getElementById('val-held-rot-y');
                    if (slY) slY.value = String(heldRotDegY);
                    if (valY) valY.textContent = `${heldRotDegY}°`;
                    showToast(`🔄 Разворот персонажа в руках: ${heldRotDegY}°`);
                }

                btnGrabSheep.onclick = (e) => { e.stopPropagation(); toggleCarryEntity(); };
                btnShakeFb.onclick = (e) => { e.stopPropagation(); setShakeMode('fb'); };
                btnShakeUd.onclick = (e) => { e.stopPropagation(); setShakeMode('ud'); };
                document.getElementById('btn-rotate-held').onclick = (e) => { e.stopPropagation(); toggleHeldFlip180(); };
                const btnStrokeArm = document.getElementById('btn-stroke-arm');
                if (btnStrokeArm) btnStrokeArm.onclick = (e) => { e.stopPropagation(); toggleStrokeArmMode(); };

                // Переключение режимов камеры (1-е / 3-е / 2-е лицо)
                const CAMERA_LABELS = ['1-е лицо', '3-е лицо', '2-е лицо'];
                const cameraModeLabel = document.getElementById('camera-mode-label');

                function cycleCameraMode() {
                    cameraMode = (cameraMode + 1) % 3;
                    if (cameraModeLabel) cameraModeLabel.textContent = CAMERA_LABELS[cameraMode];
                    updateCameraVisibility();
                    showToast(`🎥 Камера: ${CAMERA_LABELS[cameraMode]}`);
                }

                document.getElementById('btn-camera-mode').onclick = (e) => {
                    e.stopPropagation();
                    cycleCameraMode();
                };

                // =================================================================
                // РЕЙКАСТ И ДЕЙСТВИЯ С БЛОКАМИ
                // =================================================================
                const raycastVoxel = createVoxelRaycaster({ THREE, player, worldMap, keyOf, isWorldReady: () => worldReady });

                function triggerArmSwing() {
                    armSwingTimer = 0.24;
                }

                function handleBreakAction() {
                    triggerArmSwing();
                    const eye = new THREE.Vector3(player.pos.x, player.pos.y + 1.4, player.pos.z);
                    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ')).normalize();
                    for (let i = 0; i < entities.length; i++) {
                        const ent = entities[i];
                        if (ent.kind === 'anime' && ent.rig && ent.rig.root) {
                            const isHeldEnt = (ent === carriedEntity || ent === coShakingEntity);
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
                        if (ent === carriedEntity) continue;
                        const toEnt = ent.pos.clone().add(new THREE.Vector3(0, 0.9, 0)).sub(eye);
                        const dist = toEnt.length();
                        if (dist < 3.6 && toEnt.normalize().dot(dir) > 0.88) {
                            showToast(`👋 ${ent.name}: Привет! Нажми «🤲 Взять» (F)!`);
                            return;
                        }
                    }

                    const hit = raycastVoxel(5.5);
                    if (hit && hit.by > 0) {
                        const brokenType = hit.type;
                        removeBlockData(hit.bx, hit.by, hit.bz);
                        if (brokenType && BLOCK_TYPES[brokenType] && typeof addItemToInventory === 'function') {
                            addItemToInventory(brokenType, 1);
                        }
                        if (brokenType === 'herb_plant') showToast('Собрана лунная трава.');
                    }
                }

                function handlePlaceAction() {
                    triggerArmSwing();
                    const itemId = hotbar[activeSlot];
                    if (!itemId) {
                        window.gameLogTag?.('warn', 'ИНВЕНТАРЬ', 'Попытка поставить из пустого слота', { slot: activeSlot + 1 });
                        return;
                    }
                    if (!(hotbarCounts[activeSlot] > 0)) hotbarCounts[activeSlot] = 64;
                    const def = BLOCK_TYPES[itemId];
                    const hit = raycastVoxel(5.5);

                    const consumeActiveSlot = () => {
                        hotbarCounts[activeSlot] = Math.max(0, (hotbarCounts[activeSlot] || 1) - 1);
                        if (hotbarCounts[activeSlot] <= 0) {
                            hotbar[activeSlot] = null;
                            window.gameLogTag?.('warn', 'ИНВЕНТАРЬ', 'Стек закончился — слот очищен', { item: itemId, slot: activeSlot + 1 });
                            showToast('Предметы закончились — возьмите из вкладки «Творчество»');
                        }
                        renderHotbar();
                    };

                    if (itemId === 'snow_blaster') {
                        if (typeof window.fireSnowBlaster === 'function') window.fireSnowBlaster();
                        return;
                    }
                    if (itemId === 'white_powder') {
                        drinkWhitePowder();
                        return;
                    }
                    if (itemId === 'herb_plant' || itemId === 'brewing_stand') {
                        if (hit) {
                            setBlockData(hit.px, hit.py, hit.pz, itemId);
                            consumeActiveSlot();
                        }
                        return;
                    }

                    if (def && def.isSpawnEgg) {
                        const sx = hit ? hit.px : Math.round(player.pos.x - Math.sin(player.yaw) * 2);
                        const sz = hit ? hit.pz : Math.round(player.pos.z - Math.cos(player.yaw) * 2);
                        if (def.spawnPreset) {
                            const spawned = spawnAnimeCharacter(def.spawnPreset, sx, sz);
                            if (spawned) { spawned.netId = 'spawn-' + Date.now() + '-' + Math.floor(Math.random()*9999); mpBroadcast({type:'spawn', entity: serializeEntity(spawned)}); }
                            showToast('🥚 Появилась ' + (spawned ? spawned.name : 'девочка') + '!');
                        } else {
                            spawnSheep(sx, sz);
                            const spawned = entities[entities.length - 1];
                            spawned.netId = 'spawn-' + Date.now() + '-' + Math.floor(Math.random()*9999);
                            mpBroadcast({type:'spawn', entity: serializeEntity(spawned)});
                            showToast('🐑 Появилась новая овечка!');
                        }
                        consumeActiveSlot();
                        return;
                    }

                    if (hit) {
                        setBlockData(hit.px, hit.py, hit.pz, itemId);
                        consumeActiveSlot();
                    }
                }

                // =================================================================
                // ХОТБАР, ИНВЕНТАРЬ, МОДАЛЬНЫЕ ОКНА И РЕДАКТОР ПЕРСОНАЖА
                // =================================================================
                const hotbarSlotsEl = document.getElementById('hotbar-slots');
                const invModal = document.getElementById('inv-modal');
                const invGridEl = document.getElementById('inv-grid');
                const invTabSurvival = document.getElementById('inv-tab-survival');
                const invTabCreative = document.getElementById('inv-tab-creative');
                const invPanelSurvival = document.getElementById('inv-panel-survival');
                const invPanelCreative = document.getElementById('inv-panel-creative');
                const invHotbarPreview = document.getElementById('inv-hotbar-preview');
                const invStorageGrid = document.getElementById('inv-storage-grid');
                const invSplitBar = document.getElementById('inv-split-bar');
                const invSplitRange = document.getElementById('inv-split-range');
                const invSplitValue = document.getElementById('inv-split-value');
                const invSplitCancel = document.getElementById('inv-split-cancel');
                const invPlayerCanvas = document.getElementById('inv-player-canvas');
                const MAX_STACK = 64;
                function addItemToInventory(itemId, amount = 1) {
                    if (!itemId || !BLOCK_TYPES[itemId] || amount <= 0) return false;
                    let remaining = amount;
                    // Сначала докидываем в существующие неполные стаки (хотбар -> 3x9)
                    for (let i = 0; i < hotbar.length && remaining > 0; i++) {
                        if (hotbar[i] === itemId) {
                            const cur = hotbarCounts[i] > 0 ? hotbarCounts[i] : 0;
                            const free = MAX_STACK - cur;
                            if (free > 0) {
                                const add = Math.min(free, remaining);
                                hotbarCounts[i] = cur + add;
                                remaining -= add;
                            }
                        }
                    }
                    for (let i = 0; i < invStorage.length && remaining > 0; i++) {
                        const e = invStorage[i];
                        if (e && e.id === itemId && e.count < MAX_STACK) {
                            const add = Math.min(MAX_STACK - e.count, remaining);
                            e.count += add;
                            remaining -= add;
                        }
                    }
                    // Потом в первый пустой слот (хотбар -> 3x9)
                    for (let i = 0; i < hotbar.length && remaining > 0; i++) {
                        if (!hotbar[i]) {
                            const add = Math.min(MAX_STACK, remaining);
                            hotbar[i] = itemId;
                            hotbarCounts[i] = add;
                            remaining -= add;
                        }
                    }
                    for (let i = 0; i < invStorage.length && remaining > 0; i++) {
                        if (!invStorage[i]) {
                            const add = Math.min(MAX_STACK, remaining);
                            invStorage[i] = { id: itemId, count: add };
                            remaining -= add;
                        }
                    }
                    if (remaining < amount) {
                        window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Предмет добавлен в инвентарь', { item: itemId, added: amount - remaining, overflow: remaining });
                        renderHotbar();
                    } else {
                        window.gameLogTag?.('warn', 'ИНВЕНТАРЬ', 'Инвентарь полон — предмет не поместился', { item: itemId });
                    }
                    return remaining === 0;
                }
                const renderInvPlayerPreview = () => {
                    if (!invPlayerCanvas) return;
                    const ctx = invPlayerCanvas.getContext('2d');
                    if (!ctx) return;
                    const cfg = (typeof playerSkinConfig === 'object' && playerSkinConfig) ? playerSkinConfig : {};
                    const skin = cfg.skin || '#f0c2a0';
                    const shirt = cfg.shirt || '#38bdf8';
                    const pants = cfg.pants || '#1e3a8a';
                    const hair = cfg.hair || '#4a2f1d';
                    ctx.clearRect(0, 0, invPlayerCanvas.width, invPlayerCanvas.height);
                    // Мягкая подложка
                    const g = ctx.createLinearGradient(0, 0, 0, 96);
                    g.addColorStop(0, 'rgba(56,189,248,0.16)');
                    g.addColorStop(1, 'rgba(30,41,59,0.28)');
                    ctx.fillStyle = g;
                    ctx.fillRect(0, 0, 72, 96);
                    // Ноги
                    ctx.fillStyle = pants;
                    ctx.fillRect(24, 58, 10, 28);
                    ctx.fillRect(38, 58, 10, 28);
                    // Руки
                    ctx.fillStyle = skin;
                    ctx.fillRect(14, 34, 8, 24);
                    ctx.fillRect(50, 34, 8, 24);
                    // Торс
                    ctx.fillStyle = shirt;
                    ctx.fillRect(23, 32, 26, 26);
                    // Голова
                    ctx.fillStyle = skin;
                    ctx.fillRect(25, 10, 22, 22);
                    // Волосы
                    ctx.fillStyle = hair;
                    ctx.fillRect(25, 10, 22, 7);
                    // Глаза
                    ctx.fillStyle = '#0f172a';
                    ctx.fillRect(30, 20, 3, 3);
                    ctx.fillRect(39, 20, 3, 3);
                };
                const invStorage = Array.from({ length: 27 }, () => null);
                const hotbarCounts = Array.from({ length: 9 }, () => 64);
                let invSelectedSlot = null;
                let invLongPressTimer = null;
                let invLongPressTriggered = false;
                const getSlotEntry = (area, idx) => {
                    if (area === 'hotbar') {
                        const id = hotbar[idx];
                        if (!id) return null;
                        if (!(hotbarCounts[idx] > 0)) hotbarCounts[idx] = 64;
                        return { id, count: hotbarCounts[idx] };
                    }
                    return invStorage[idx] || null;
                };
                const setSlotEntry = (area, idx, entry) => {
                    if (area === 'hotbar') {
                        if (!entry || entry.count <= 0) {
                            hotbar[idx] = null;
                            hotbarCounts[idx] = 0;
                        } else {
                            hotbar[idx] = entry.id;
                            hotbarCounts[idx] = entry.count;
                        }
                    } else {
                        invStorage[idx] = (entry && entry.count > 0) ? { id: entry.id, count: entry.count } : null;
                    }
                };
                const hideSplitBar = () => {
                    invSplitBar?.classList.add('hidden');
                };
                const showSplitBar = (area, idx) => {
                    const entry = getSlotEntry(area, idx);
                    if (!entry || entry.count <= 1 || !invSplitBar || !invSplitRange || !invSplitValue) return;
                    const half = Math.max(1, Math.floor(entry.count / 2));
                    invSelectedSlot = { area, idx, splitCount: half };
                    invSplitRange.min = '1';
                    invSplitRange.max = String(entry.count);
                    invSplitRange.value = String(half);
                    invSplitValue.textContent = `${half}/${entry.count}`;
                    invSplitBar.classList.remove('hidden');
                    renderInvStorage();
                    renderHotbar();
                };
                invSplitRange?.addEventListener('input', () => {
                    if (!invSelectedSlot) return;
                    const entry = getSlotEntry(invSelectedSlot.area, invSelectedSlot.idx);
                    if (!entry) return;
                    const val = Math.max(1, Math.min(entry.count, parseInt(invSplitRange.value, 10) || 1));
                    invSelectedSlot.splitCount = val;
                    if (invSplitValue) invSplitValue.textContent = `${val}/${entry.count}`;
                });
                invSplitCancel?.addEventListener('click', () => {
                    if (invSelectedSlot) invSelectedSlot.splitCount = null;
                    hideSplitBar();
                    invSelectedSlot = null;
                    renderInvStorage();
                    renderHotbar();
                });
                const handleInvSlotTap = (area, idx) => {
                    const tapped = getSlotEntry(area, idx);
                    if (!invSelectedSlot) {
                        if (!tapped) {
                            if (area === 'hotbar') { activeSlot = idx; renderHotbar(); }
                            return;
                        }
                        invSelectedSlot = { area, idx, splitCount: null };
                        if (area === 'hotbar') activeSlot = idx;
                        hideSplitBar();
                        renderInvStorage();
                        renderHotbar();
                        return;
                    }
                    const src = invSelectedSlot;
                    if (src.area === area && src.idx === idx) {
                        invSelectedSlot = null;
                        hideSplitBar();
                        renderInvStorage();
                        renderHotbar();
                        return;
                    }
                    const srcEntry = getSlotEntry(src.area, src.idx);
                    if (!srcEntry) {
                        invSelectedSlot = null;
                        hideSplitBar();
                        renderInvStorage();
                        renderHotbar();
                        return;
                    }
                    const moveCount = (src.splitCount && src.splitCount > 0 && src.splitCount < srcEntry.count)
                        ? src.splitCount
                        : srcEntry.count;
                    if (!tapped) {
                        const clampedMove = Math.min(MAX_STACK, moveCount);
                        setSlotEntry(area, idx, { id: srcEntry.id, count: clampedMove });
                        const rem = srcEntry.count - clampedMove;
                        setSlotEntry(src.area, src.idx, rem > 0 ? { id: srcEntry.id, count: rem } : null);
                        window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Перенесён предмет в пустой слот', { item: srcEntry.id, count: clampedMove, from: src.area, to: area });
                    } else if (tapped.id === srcEntry.id) {
                        const freeSpace = MAX_STACK - tapped.count;
                        if (freeSpace <= 0) {
                            window.gameLogTag?.('warn', 'ИНВЕНТАРЬ', 'Слот заполнен (лимит 64), перенос отменён', { item: tapped.id, slot: idx });
                            window.showGameToast?.('В этом слоте уже максимум (64).');
                        } else {
                            const add = Math.min(moveCount, freeSpace);
                            setSlotEntry(area, idx, { id: tapped.id, count: tapped.count + add });
                            const rem = srcEntry.count - add;
                            setSlotEntry(src.area, src.idx, rem > 0 ? { id: srcEntry.id, count: rem } : null);
                            window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Объединение стаков (лимит 64)', { item: tapped.id, moved: add, targetCount: tapped.count + add, remainder: rem });
                        }
                    } else {
                        setSlotEntry(area, idx, { id: srcEntry.id, count: Math.min(MAX_STACK, srcEntry.count) });
                        setSlotEntry(src.area, src.idx, { id: tapped.id, count: Math.min(MAX_STACK, tapped.count) });
                        window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Обмен слотов', { a: srcEntry.id, b: tapped.id });
                    }
                    if (area === 'hotbar') activeSlot = idx;
                    invSelectedSlot = null;
                    hideSplitBar();
                    renderInvStorage();
                    renderHotbar();
                };
                const bindInvSlotEvents = (el, area, idx) => {
                    el.addEventListener('pointerdown', () => {
                        invLongPressTriggered = false;
                        clearTimeout(invLongPressTimer);
                        invLongPressTimer = setTimeout(() => {
                            invLongPressTriggered = true;
                            showSplitBar(area, idx);
                        }, 420);
                    });
                    const clearLP = () => clearTimeout(invLongPressTimer);
                    el.addEventListener('pointerup', clearLP);
                    el.addEventListener('pointerleave', clearLP);
                    el.addEventListener('pointercancel', clearLP);
                    el.addEventListener('click', (e) => {
                        e.stopPropagation();
                        if (invLongPressTriggered) { invLongPressTriggered = false; return; }
                        handleInvSlotTap(area, idx);
                    });
                };
                function renderInvStorage() {
                    if (!invStorageGrid) return;
                    invStorageGrid.innerHTML = '';
                    for (let i = 0; i < 27; i++) {
                        const entry = invStorage[i];
                        const def = entry ? BLOCK_TYPES[entry.id] : null;
                        const isSel = invSelectedSlot && invSelectedSlot.area === 'storage' && invSelectedSlot.idx === i;
                        const slot = document.createElement('button');
                        slot.type = 'button';
                        slot.className = `hotbar-slot aspect-square w-full rounded-md flex flex-col items-center justify-center relative ${isSel ? 'active ring-2 ring-yellow-300' : ''}`;
                        if (def) {
                            slot.innerHTML = `<img src="${def.icon}" alt="${def.name}" class="w-5 h-5 sm:w-6 sm:h-6 rounded-sm" style="image-rendering: pixelated;"><span class="absolute bottom-0 right-0.5 text-[8px] font-bold text-white drop-shadow">${entry.count}</span>`;
                        }
                        bindInvSlotEvents(slot, 'storage', i);
                        invStorageGrid.appendChild(slot);
                    }
                }
                const setInvTab = (tab) => {
                    const isCreative = tab === 'creative';
                    invPanelSurvival?.classList.toggle('hidden', isCreative);
                    invPanelCreative?.classList.toggle('hidden', !isCreative);
                    invTabSurvival?.classList.toggle('opacity-75', isCreative);
                    invTabCreative?.classList.toggle('opacity-75', !isCreative);
                    invTabSurvival?.classList.toggle('border-yellow-400/70', !isCreative);
                    invTabCreative?.classList.toggle('border-yellow-400/70', isCreative);
                };
                invTabSurvival?.addEventListener('click', () => setInvTab('survival'));
                invTabCreative?.addEventListener('click', () => setInvTab('creative'));
                const settingsModal = document.getElementById('settings-modal');
                const girlsModal = document.getElementById('girls-modal');
                const editorPanel = document.getElementById('editor-panel');

                function closeAllModals() {
                    invModal.classList.add('hidden');
                    settingsModal.classList.add('hidden');
                    if (brewModal) brewModal.classList.add('hidden');
                    if (girlsModal) girlsModal.classList.add('hidden');
                }

                function openModal(el) {
                    exitPointerLockSafe();
                    closeAllModals();
                    el.classList.remove('hidden');
                }

                let editorGridHelper = null;
                function openCharacterEditor() {
                    exitPointerLockSafe();
                    closeAllModals();
                    hideShoutBubble();
                    isEditorOpen = true;
                    editorPreviewYaw = player.yaw + Math.PI;
                    if (!editorGridHelper && typeof THREE !== 'undefined' && scene) {
                        editorGridHelper = new THREE.GridHelper(18, 18, 0x94a3b8, 0x475569);
                        scene.add(editorGridHelper);
                    }
                    if (editorGridHelper) {
                        editorGridHelper.position.set(player.pos.x, player.pos.y, player.pos.z);
                        editorGridHelper.visible = true;
                    }
                    if (scene) {
                        scene._savedBg = scene.background;
                        scene.background = new THREE.Color(0x222733);
                    }
                    if (typeof worldGroup !== 'undefined' && worldGroup) worldGroup.visible = false;
                    if (typeof entities !== 'undefined') entities.forEach((e) => { if (e.rig && e.rig.root) e.rig.root.visible = false; });
                    if (typeof heldBlockMesh !== 'undefined' && heldBlockMesh) heldBlockMesh.visible = false;
                    ['hud-top', 'hud-bottom', 'hotbar-wrap', 'touch-dpad', 'touch-actions', 'pc-controls-hint', 'crosshair'].forEach((id) => {
                        const el = document.getElementById(id);
                        if (el) el.style.display = 'none';
                    });
                    editorPanel.style.zIndex = '110';
                    editorPanel.classList.remove('hidden');
                    updateCameraVisibility();
                    updateMinigameHUDVisibility();
                }

                function closeCharacterEditor() {
                    if (!isEditorOpen) return;
                    isEditorOpen = false;
                    if (editorGridHelper) editorGridHelper.visible = false;
                    if (scene && scene._savedBg !== undefined) scene.background = scene._savedBg;
                    if (typeof worldGroup !== 'undefined' && worldGroup) worldGroup.visible = true;
                    if (typeof entities !== 'undefined') entities.forEach((e) => { if (e.rig && e.rig.root) e.rig.root.visible = !safeMode; });
                    ['hud-top', 'hud-bottom', 'hotbar-wrap', 'touch-dpad', 'touch-actions', 'pc-controls-hint', 'crosshair'].forEach((id) => {
                        const el = document.getElementById(id);
                        if (el) el.style.display = '';
                    });
                    if (typeof updateFirstPersonHeldBlock === 'function') updateFirstPersonHeldBlock();
                    editorPanel.classList.add('hidden');
                    updateCameraVisibility();
                    updateMinigameHUDVisibility();
                    if (typeof window.onEditorClosedFromMenu === 'function') window.onEditorClosedFromMenu();
                }

                window.openGirlsModal = () => openModal(girlsModal);
                window.openSettingsModal = () => openModal(settingsModal);
                window.openEditorModal = () => openCharacterEditor();
                window.clearSnowAction = () => clearSnowLayer();
                const bindClick = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
                bindClick('btn-open-inv', (e) => { e.stopPropagation(); openModal(invModal); });
                bindClick('btn-close-inv', closeAllModals);
                bindClick('btn-open-settings', (e) => { e.stopPropagation(); openModal(settingsModal); });
                bindClick('btn-close-settings', closeAllModals);
                bindClick('btn-done-settings', closeAllModals);
                bindClick('btn-open-girls', (e) => { e.stopPropagation(); openModal(girlsModal); });
                bindClick('btn-close-girls', closeAllModals);
                bindClick('btn-done-girls', closeAllModals);
                bindClick('btn-open-editor', (e) => { e.stopPropagation(); openCharacterEditor(); });
                bindClick('btn-close-editor', closeCharacterEditor);

                invModal.onclick = (e) => { if (e.target === invModal) closeAllModals(); };
                settingsModal.onclick = (e) => { if (e.target === settingsModal) closeAllModals(); };
                girlsModal.onclick = (e) => { if (e.target === girlsModal) closeAllModals(); };

                function renderHotbar() {
                    hotbarSlotsEl.innerHTML = '';
                    hotbar.forEach((itemId, idx) => {
                        const def = itemId ? BLOCK_TYPES[itemId] : null;
                        const slot = document.createElement('button');
                        slot.className = `hotbar-slot w-9 h-9 rounded-lg flex flex-col items-center justify-center relative ${idx === activeSlot ? 'active' : ''}`;
                        if (def) {
                            const cnt = itemId === 'snow_blaster' ? 1 : (hotbarCounts[idx] > 0 ? hotbarCounts[idx] : 64);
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
                            activeSlot = idx;
                            renderHotbar();
                        };
                        hotbarSlotsEl.appendChild(slot);
                    });
                    if (invHotbarPreview) {
                        invHotbarPreview.innerHTML = '';
                        hotbar.forEach((itemId, idx) => {
                            const def = itemId ? BLOCK_TYPES[itemId] : null;
                            const isSel = invSelectedSlot && invSelectedSlot.area === 'hotbar' && invSelectedSlot.idx === idx;
                            const cnt = def ? (itemId === 'snow_blaster' ? 1 : (hotbarCounts[idx] > 0 ? hotbarCounts[idx] : 64)) : 0;
                            const slot = document.createElement('button');
                            slot.type = 'button';
                            slot.className = `hotbar-slot w-9 h-9 rounded-lg flex flex-col items-center justify-center relative ${idx === activeSlot ? 'active' : ''} ${isSel ? 'ring-2 ring-yellow-300' : ''}`;
                            if (def) {
                                slot.innerHTML = `<img src="${def.icon}" alt="${def.name}" class="w-6 h-6 rounded-sm" style="image-rendering: pixelated;"><span class="absolute top-0 left-1 text-[8px] font-bold text-white/65">${idx + 1}</span><span class="absolute bottom-0 right-0.5 text-[8px] font-bold text-white drop-shadow">${cnt}</span>`;
                            } else {
                                slot.innerHTML = `<span class="absolute top-0 left-1 text-[8px] font-bold text-white/40">${idx + 1}</span>`;
                            }
                            bindInvSlotEvents(slot, 'hotbar', idx);
                            invHotbarPreview.appendChild(slot);
                        });
                    }
                    renderInvStorage();
                    renderInvPlayerPreview();
                    updateFirstPersonHeldBlock();
                }

                function renderInventory() {
                    invGridEl.innerHTML = '';
                    Object.keys(BLOCK_TYPES).filter((itemId) => itemId !== 'herb_plant' && itemId !== 'white_powder').forEach((itemId) => {
                        const def = BLOCK_TYPES[itemId];
                        const btn = document.createElement('button');
                        btn.dataset.itemId = itemId;
                        btn.className = 'mc-btn p-2.5 rounded-xl flex flex-col items-center gap-1.5 text-center';
                        btn.innerHTML = `
                            <img src="${def.icon}" alt="${def.name}" class="w-9 h-9 rounded" style="image-rendering: pixelated;">
                            <span class="text-[11px] font-bold leading-tight">${def.name}</span>
                        `;
                        btn.onclick = () => {
                            hotbar[activeSlot] = itemId;
                            hotbarCounts[activeSlot] = itemId === 'snow_blaster' ? 1 : MAX_STACK;
                            window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Взят предмет из творческой вкладки', { item: itemId, slot: activeSlot + 1, count: hotbarCounts[activeSlot] });
                            renderHotbar();
                            closeAllModals();
                            showToast(`Выбрано: ${def.name}`);
                        };
                        invGridEl.appendChild(btn);
                    });
                    ['herb_plant', 'brewing_stand', 'white_powder'].forEach((itemId) => {
                        const def = BLOCK_TYPES[itemId];
                        const btn = document.createElement('button');
                        btn.dataset.itemId = itemId;
                        btn.className = 'mc-btn p-2.5 rounded-xl flex flex-col items-center gap-1.5 text-center';
                        btn.innerHTML = `<img src="${def.icon}" alt="${def.name}" class="w-9 h-9 rounded" style="image-rendering:pixelated"><span class="text-[11px] font-bold leading-tight">${def.name}${itemId === 'white_powder' ? ` (${herbBackpack.powder})` : ''}</span>`;
                        btn.onclick = () => {
                            if (itemId === 'white_powder' && herbBackpack.powder <= 0) { showToast('Сначала свари порошок на стойке.'); return; }
                            hotbar[activeSlot] = itemId;
                            hotbarCounts[activeSlot] = itemId === 'white_powder' ? Math.min(MAX_STACK, herbBackpack.powder) : MAX_STACK;
                            window.gameLogTag?.('info', 'ИНВЕНТАРЬ', 'Взят особый предмет из творческой вкладки', { item: itemId, slot: activeSlot + 1, count: hotbarCounts[activeSlot] });
                            renderHotbar();
                            closeAllModals();
                            showToast(itemId === 'white_powder' ? `В рюкзаке порошка: ${herbBackpack.powder}` : `Выбрано: ${def.name}`);
                        };
                        invGridEl.appendChild(btn);
                    });
                }

                const btnSilMale = document.getElementById('btn-sil-male');
                const btnSilFemale = document.getElementById('btn-sil-female');

                function updateEditorSilhouetteUI() {
                    if (!btnSilMale || !btnSilFemale) return;
                    if (playerSkinConfig.silhouette === 'female') {
                        btnSilFemale.classList.add('border-pink-400', 'bg-pink-800/80');
                        btnSilMale.classList.remove('border-pink-400', 'bg-pink-800/80');
                    } else {
                        btnSilMale.classList.add('border-pink-400', 'bg-pink-800/80');
                        btnSilFemale.classList.remove('border-pink-400', 'bg-pink-800/80');
                    }
                }

                function initCharacterEditorUI() {
                    const presetsEl = document.getElementById('editor-presets');
                    presetsEl.innerHTML = '';
                    Object.keys(PRESETS).forEach((k) => {
                        const p = PRESETS[k];
                        const btn = document.createElement('button');
                        btn.className = 'mc-btn py-1.5 px-1.5 rounded-lg text-[10px] font-bold truncate';
                        btn.textContent = p.name;
                        btn.onclick = () => {
                            Object.assign(playerSkinConfig, p);
                            rebuildPlayerRig();
                            updateEditorSilhouetteUI();
                            showToast(`Образ: ${p.name}`);
                        };
                        presetsEl.appendChild(btn);
                    });

                    btnSilMale.onclick = () => {
                        playerSkinConfig.silhouette = 'male';
                        rebuildPlayerRig();
                        updateEditorSilhouetteUI();
                    };
                    btnSilFemale.onclick = () => {
                        playerSkinConfig.silhouette = 'female';
                        rebuildPlayerRig();
                        updateEditorSilhouetteUI();
                    };

                    const makeColorDots = (containerId, colors, prop) => {
                        const el = document.getElementById(containerId);
                        el.innerHTML = '';
                        colors.forEach((hex) => {
                            const dot = document.createElement('button');
                            dot.className = 'w-6 h-6 rounded-full border-2 border-white/50 shadow';
                            dot.style.backgroundColor = hex;
                            dot.onclick = () => {
                                playerSkinConfig[prop] = hex;
                                rebuildPlayerRig();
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
                                playerSkinConfig[prop] = val;
                                rebuildPlayerRig();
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

                // =================================================================
                // ОКНО КАСТОМИЗАЦИИ АНИМЕ-ДЕВОЧЕК И ИХ СКИНОВ
                // =================================================================
                let selectedGirlEntity = null;

                function initGirlsCustomizationUI() {
                    const girlEntities = entities.filter((e) => e.kind === 'anime' && e.config && e.config.silhouette === 'female');
                    if (girlEntities.length > 0 && !selectedGirlEntity) {
                        selectedGirlEntity = girlEntities[0];
                    }

                    const selectorGrid = document.getElementById('girls-selector-grid');
                    const nameLabel = document.getElementById('selected-girl-name');
                    const outfitGrid = document.getElementById('girls-outfit-grid');

                    function renderGirlSelector() {
                        selectorGrid.innerHTML = '';
                        girlEntities.forEach((ent) => {
                            const btn = document.createElement('button');
                            const isSelected = ent === selectedGirlEntity;
                            btn.className = `mc-btn py-1.5 px-1.5 rounded-lg text-[10px] font-bold truncate ${isSelected ? 'border-fuchsia-400 bg-fuchsia-800/80' : ''}`;
                            btn.textContent = ent.name;
                            btn.onclick = () => {
                                selectedGirlEntity = ent;
                                if (nameLabel) nameLabel.textContent = ent.name;
                                renderGirlSelector();
                            };
                            selectorGrid.appendChild(btn);
                        });
                        if (selectedGirlEntity && nameLabel) {
                            nameLabel.textContent = selectedGirlEntity.name;
                        }
                    }

                    const outfitSkins = [
                        { label: '🏖️ Пляжный купальник', outfit: 'swimsuit', shirt: '#ec4899', pants: '#db2777' },
                        { label: '🎀 Школьная форма', outfit: 'sailor', shirt: '#f8fafc', pants: '#1e3a8a' },
                        { label: '👗 Повседневный стиль', outfit: 'casual', shirt: '#fbcfe8', pants: '#38bdf8' },
                        { label: '🏃 Спортивный костюм', outfit: 'sport', shirt: '#a855f7', pants: '#1e293b' },
                        { label: '🍰 Горничная / Лолита', outfit: 'maid', shirt: '#1e293b', pants: '#0f172a' },
                        { label: '⚔️ Боевой костюм', outfit: 'plugsuit', shirt: '#dc2626', pants: '#7f1d1d' },
                        { label: '🌸 Кимоно / Хаори', outfit: 'haori', shirt: '#f9a8d4', pants: '#881337' }
                    ];

                    outfitGrid.innerHTML = '';
                    outfitSkins.forEach((sk) => {
                        const btn = document.createElement('button');
                        btn.className = 'mc-btn py-1.5 px-2 rounded-lg text-[10px] font-bold text-left';
                        btn.textContent = sk.label;
                        btn.onclick = () => {
                            if (!selectedGirlEntity) return;
                            selectedGirlEntity.config.outfit = sk.outfit;
                            selectedGirlEntity.config.shirtColor = sk.shirt;
                            selectedGirlEntity.config.pantsColor = sk.pants;
                            rebuildAnimeEntity(selectedGirlEntity);
                            mpBroadcast({ type: 'skin', netId: selectedGirlEntity.netId, config: Object.assign({}, selectedGirlEntity.config) });
                            showToast(`${selectedGirlEntity.name}: ${sk.label}`);
                        };
                        outfitGrid.appendChild(btn);
                    });

                    const makeGirlDots = (id, palette, prop) => {
                        const el = document.getElementById(id);
                        if (!el) return;
                        el.innerHTML = '';
                        palette.forEach((hex) => {
                            const dot = document.createElement('button');
                            dot.className = 'w-6 h-6 rounded-full border-2 border-white/50 shadow';
                            dot.style.backgroundColor = hex;
                            dot.onclick = () => {
                                if (!selectedGirlEntity) return;
                                selectedGirlEntity.config[prop] = hex;
                                rebuildAnimeEntity(selectedGirlEntity);
                                mpBroadcast({ type: 'skin', netId: selectedGirlEntity.netId, config: Object.assign({}, selectedGirlEntity.config) });
                            };
                            el.appendChild(dot);
                        });
                    };

                    makeGirlDots('girls-shirt-colors', ['#ec4899', '#f8fafc', '#1e293b', '#dc2626', '#38bdf8', '#a855f7', '#facc15', '#10b981'], 'shirtColor');
                    makeGirlDots('girls-hair-colors', ['#22d3ee', '#f472b6', '#fb7185', '#60a5fa', '#ea580c', '#18181b', '#dc2626', '#facc15'], 'hairColor');
                    makeGirlDots('girls-eye-colors', ['#06b6d4', '#ec4899', '#22c55e', '#3b82f6', '#ef4444', '#a855f7', '#f59e0b'], 'eyeColor');

                    renderGirlSelector();
                }

                const pointerLockStatusEl = document.getElementById('pointer-lock-status');

                function isPointerLocked() {
                    return document.pointerLockElement === canvas;
                }

                function updatePointerLockStatusUI() {
                    if (!pointerLockStatusEl) return;
                    if (isPointerLocked()) {
                        pointerLockStatusEl.textContent = '🔒 Мышь захвачена (Esc / L)';
                        pointerLockStatusEl.classList.remove('text-sky-300');
                        pointerLockStatusEl.classList.add('text-emerald-300', 'border-emerald-400/50');
                    } else {
                        pointerLockStatusEl.textContent = '🔓 Мышь свободна (клик / L)';
                        pointerLockStatusEl.classList.remove('text-emerald-300', 'border-emerald-400/50');
                        pointerLockStatusEl.classList.add('text-sky-300');
                    }
                }

                document.addEventListener('pointerlockchange', updatePointerLockStatusUI);

                function tryRequestPointerLock() {
                    if (isEditorOpen || !invModal.classList.contains('hidden') || !settingsModal.classList.contains('hidden') || !girlsModal.classList.contains('hidden')) return;
                    try {
                        if (canvas.requestPointerLock && !isPointerLocked()) {
                            const res = canvas.requestPointerLock();
                            if (res && typeof res.catch === 'function') res.catch(() => {});
                        }
                    } catch (_) {}
                }

                function exitPointerLockSafe() {
                    try {
                        if (document.exitPointerLock && isPointerLocked()) document.exitPointerLock();
                    } catch (_) {}
                    updatePointerLockStatusUI();
                }

                // =================================================================
                // СИНХРОНИЗАЦИЯ ВСЕХ ПОЛЗУНКОВ НАСТРОЕК
                // =================================================================
                function syncBustAndWaistUI() {
                    const bStr = `${animeBustScale.toFixed(2)}x`;
                    const wStr = `${animeWaistScale.toFixed(2)}x`;
                    document.getElementById('val-anime-bust').textContent = bStr;
                    document.getElementById('val-editor-bust').textContent = bStr;
                    document.getElementById('val-girls-bust').textContent = bStr;
                    document.getElementById('slider-anime-bust').value = String(animeBustScale);
                    document.getElementById('slider-editor-bust').value = String(animeBustScale);
                    document.getElementById('slider-girls-bust').value = String(animeBustScale);

                    document.getElementById('val-anime-waist').textContent = wStr;
                    document.getElementById('val-editor-waist').textContent = wStr;
                    document.getElementById('val-girls-waist').textContent = wStr;
                    document.getElementById('slider-anime-waist').value = String(animeWaistScale);
                    document.getElementById('slider-editor-waist').value = String(animeWaistScale);
                    document.getElementById('slider-girls-waist').value = String(animeWaistScale);

                    registeredFemaleMeshes.forEach((r) => r.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale));
                    if (playerRig && playerRig.isFemale) {
                        playerRig.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                    }
                    if (typeof mp !== 'undefined' && mp.remotes) {
                        mp.remotes.forEach((rec) => {
                            if (rec.rig && rec.rig.isFemale && rec.rig.updateProportions) {
                                rec.rig.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                            }
                        });
                    }
                    if (typeof carriedEntity !== 'undefined' && carriedEntity && carriedEntity.rig && carriedEntity.rig.updateProportions) {
                        carriedEntity.rig.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                    }
                }

                let _lastSharedSend = 0;
                function getSharedBodyAndShakeSettings() {
                    return {
                        bust: animeBustScale,
                        waist: animeWaistScale,
                        butt: animeButtScale,
                        buttX: animeButtX,
                        buttY: animeButtY,
                        buttZ: animeButtZ,
                        bustJiggle: animeBustJiggleMult,
                        buttJiggle: animeButtJiggleMult,
                        shakeSpeed: shakeSpeedMult
                    };
                }
                function broadcastSharedSettings(force = false) {
                    if (typeof mp === 'undefined' || !mp || !mp.connected || typeof mpBroadcast !== 'function') return;
                    const nowMs = performance.now();
                    if (!force && nowMs - _lastSharedSend < 45) return;
                    _lastSharedSend = nowMs;
                    mpBroadcast({ type: 'sharedSettings', settings: getSharedBodyAndShakeSettings() });
                }
                function applySharedBodyAndShakeSettings(s, broadcast = false) {
                    if (!s || typeof s !== 'object') return;
                    if (typeof s.bust === 'number') animeBustScale = s.bust;
                    if (typeof s.waist === 'number') animeWaistScale = s.waist;
                    if (typeof s.butt === 'number') animeButtScale = s.butt;
                    if (typeof s.buttX === 'number') animeButtX = s.buttX;
                    if (typeof s.buttY === 'number') animeButtY = s.buttY;
                    if (typeof s.buttZ === 'number') animeButtZ = s.buttZ;
                    if (typeof s.bustJiggle === 'number') animeBustJiggleMult = s.bustJiggle;
                    if (typeof s.buttJiggle === 'number') animeButtJiggleMult = s.buttJiggle;
                    if (typeof s.shakeSpeed === 'number') shakeSpeedMult = s.shakeSpeed;

                    const setSliderVal = (id, valId, val, fmt) => {
                        const sl = document.getElementById(id);
                        const lbl = document.getElementById(valId);
                        if (sl) sl.value = String(val);
                        if (lbl) lbl.textContent = fmt(val);
                    };
                    setSliderVal('slider-anime-butt', 'val-anime-butt', animeButtScale, (v) => v.toFixed(2));
                    setSliderVal('slider-anime-butt-x', 'val-anime-butt-x', animeButtX, (v) => v.toFixed(2));
                    setSliderVal('slider-anime-butt-y', 'val-anime-butt-y', animeButtY, (v) => v.toFixed(2));
                    setSliderVal('slider-anime-butt-z', 'val-anime-butt-z', animeButtZ, (v) => v.toFixed(2));
                    setSliderVal('slider-bust-jiggle', 'val-bust-jiggle', animeBustJiggleMult, (v) => v.toFixed(2));
                    setSliderVal('slider-butt-jiggle', 'val-butt-jiggle', animeButtJiggleMult, (v) => v.toFixed(2));
                    setSliderVal('slider-shake-speed', 'val-shake-speed', shakeSpeedMult, (v) => `${v.toFixed(1)}x`);
                    syncBustAndWaistUI();
                    if (broadcast) broadcastSharedSettings(true);
                }

                document.getElementById('slider-anime-bust').oninput = (e) => { animeBustScale = parseFloat(e.target.value); syncBustAndWaistUI(); broadcastSharedSettings(); };
                document.getElementById('slider-editor-bust').oninput = (e) => { animeBustScale = parseFloat(e.target.value); syncBustAndWaistUI(); broadcastSharedSettings(); };
                document.getElementById('slider-girls-bust').oninput = (e) => { animeBustScale = parseFloat(e.target.value); syncBustAndWaistUI(); broadcastSharedSettings(); };
                document.getElementById('slider-anime-waist').oninput = (e) => { animeWaistScale = parseFloat(e.target.value); syncBustAndWaistUI(); broadcastSharedSettings(); };
                document.getElementById('slider-editor-waist').oninput = (e) => { animeWaistScale = parseFloat(e.target.value); syncBustAndWaistUI(); broadcastSharedSettings(); };
                document.getElementById('slider-girls-waist').oninput = (e) => { animeWaistScale = parseFloat(e.target.value); syncBustAndWaistUI(); broadcastSharedSettings(); };

                // Позиция и поворот персонажа в руках
                document.getElementById('slider-sheep-y').oninput = (e) => {
                    heldOffsetY = parseFloat(e.target.value);
                    document.getElementById('val-sheep-y').textContent = heldOffsetY.toFixed(2);
                };
                document.getElementById('slider-sheep-z').oninput = (e) => {
                    heldOffsetZ = parseFloat(e.target.value);
                    document.getElementById('val-sheep-z').textContent = `${heldOffsetZ >= 0 ? '+' : ''}${heldOffsetZ.toFixed(2)}`;
                };
                document.getElementById('slider-held-rot-z').oninput = (e) => {
                    heldRotDegZ = parseInt(e.target.value, 10);
                    document.getElementById('val-held-rot-z').textContent = `${heldRotDegZ}°`;
                };
                document.getElementById('slider-held-rot-x').oninput = (e) => {
                    heldRotDegX = parseInt(e.target.value, 10);
                    document.getElementById('val-held-rot-x').textContent = `${heldRotDegX}°`;
                };
                document.getElementById('slider-held-rot-y').oninput = (e) => {
                    heldRotDegY = parseInt(e.target.value, 10);
                    document.getElementById('val-held-rot-y').textContent = `${heldRotDegY}°`;
                };
                document.getElementById('btn-reset-held-rot').onclick = () => {
                    heldRotDegX = 0; heldRotDegY = 0; heldRotDegZ = 0;
                    document.getElementById('slider-held-rot-x').value = '0';
                    document.getElementById('slider-held-rot-y').value = '0';
                    document.getElementById('slider-held-rot-z').value = '0';
                    document.getElementById('val-held-rot-x').textContent = '0°';
                    document.getElementById('val-held-rot-y').textContent = '0°';
                    document.getElementById('val-held-rot-z').textContent = '0°';
                };

                // Высота, длина и видимость 3-й руки
                document.getElementById('slider-arm-y').oninput = (e) => {
                    thirdArmOffsetY = parseFloat(e.target.value);
                    document.getElementById('val-arm-y').textContent = thirdArmOffsetY.toFixed(2);
                    applyThirdArmSettings();
                };
                document.getElementById('slider-arm-len').oninput = (e) => {
                    thirdArmLength = parseFloat(e.target.value);
                    document.getElementById('val-arm-len').textContent = `${thirdArmLength.toFixed(2)}x`;
                    applyThirdArmSettings();
                };
                document.getElementById('slider-shake-speed').oninput = (e) => {
                    shakeSpeedMult = parseFloat(e.target.value);
                    document.getElementById('val-shake-speed').textContent = `${shakeSpeedMult.toFixed(1)}x`;
                    broadcastSharedSettings();
                };
                const btnToggleArm = document.getElementById('btn-toggle-arm');
                btnToggleArm.onclick = () => {
                    thirdArmVisible = !thirdArmVisible;
                    btnToggleArm.textContent = `👁️ 3-я рука: ${thirdArmVisible ? 'ВКЛ' : 'ВЫКЛ'}`;
                    applyThirdArmSettings();
                };

                // =================================================================
                // УПРАВЛЕНИЕ ДЛЯ ПК И ТЕЛЕФОНА
                // =================================================================
                const touchDpadEl = document.getElementById('touch-dpad');
                const touchActionGridEl = document.getElementById('touch-action-grid');
                const pcControlsHintEl = document.getElementById('pc-controls-hint');
                const valUiModeEl = document.getElementById('val-ui-mode');
                const btnUiAuto = document.getElementById('btn-ui-auto');
                const btnUiPc = document.getElementById('btn-ui-pc');
                const btnUiMobile = document.getElementById('btn-ui-mobile');

                function isTouchCapableDevice() {
                    return ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || (window.innerWidth < 768);
                }

                function applyInterfaceMode() {
                    const effectiveMobile = uiModePreference === 'mobile'
                        ? true
                        : (uiModePreference === 'pc' ? false : isTouchCapableDevice());

                    if (effectiveMobile) {
                        touchDpadEl.classList.remove('hidden');
                        touchActionGridEl.classList.remove('hidden');
                        pcControlsHintEl.classList.add('hidden');
                    } else {
                        touchDpadEl.classList.add('hidden');
                        touchActionGridEl.classList.add('hidden');
                        pcControlsHintEl.classList.remove('hidden');
                    }

                    if (valUiModeEl) {
                        valUiModeEl.textContent = uiModePreference === 'auto'
                            ? `Авто (${effectiveMobile ? 'Телефон' : 'ПК'})`
                            : (uiModePreference === 'pc' ? 'ПК' : 'Телефон');
                    }

                    [
                        [btnUiAuto, uiModePreference === 'auto'],
                        [btnUiPc, uiModePreference === 'pc'],
                        [btnUiMobile, uiModePreference === 'mobile']
                    ].forEach(([btn, active]) => {
                        if (!btn) return;
                        if (active) btn.classList.add('border-emerald-400', 'bg-emerald-900/70');
                        else btn.classList.remove('border-emerald-400', 'bg-emerald-900/70');
                    });
                }

                btnUiAuto.onclick = () => { uiModePreference = 'auto'; applyInterfaceMode(); };
                btnUiPc.onclick = () => { uiModePreference = 'pc'; applyInterfaceMode(); };
                btnUiMobile.onclick = () => { uiModePreference = 'mobile'; applyInterfaceMode(); };
                applyInterfaceMode();

                const dpadButtons = {
                    forward: document.getElementById('dpad-up'),
                    backward: document.getElementById('dpad-down'),
                    left: document.getElementById('dpad-left'),
                    right: document.getElementById('dpad-right')
                };

                function setDpadDirection(dirKey) {
                    moveState.forward = dirKey === 'forward';
                    moveState.backward = dirKey === 'backward';
                    moveState.left = dirKey === 'left';
                    moveState.right = dirKey === 'right';
                    Object.keys(dpadButtons).forEach((k) => {
                        if (!dpadButtons[k]) return;
                        if (k === dirKey) dpadButtons[k].classList.add('pressed');
                        else dpadButtons[k].classList.remove('pressed');
                    });
                }

                function updateDpadFromTouch(clientX, clientY) {
                    const rect = touchDpadEl.getBoundingClientRect();
                    const cx = rect.left + rect.width * 0.5;
                    const cy = rect.top + rect.height * 0.5;
                    const dx = clientX - cx;
                    const dy = clientY - cy;
                    if (Math.hypot(dx, dy) < 10) {
                        setDpadDirection(null);
                        return;
                    }
                    if (Math.abs(dx) > Math.abs(dy)) setDpadDirection(dx > 0 ? 'right' : 'left');
                    else setDpadDirection(dy > 0 ? 'backward' : 'forward');
                }

                let dpadTouchId = null;
                touchDpadEl.ontouchstart = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const t = e.changedTouches[0];
                    dpadTouchId = t.identifier;
                    updateDpadFromTouch(t.clientX, t.clientY);
                };
                touchDpadEl.ontouchmove = (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        if (e.changedTouches[i].identifier === dpadTouchId) {
                            updateDpadFromTouch(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
                        }
                    }
                };
                const endDpadTouch = (e) => {
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        if (e.changedTouches[i].identifier === dpadTouchId) {
                            dpadTouchId = null;
                            setDpadDirection(null);
                        }
                    }
                };
                touchDpadEl.ontouchend = endDpadTouch;
                touchDpadEl.ontouchcancel = endDpadTouch;

                Object.keys(dpadButtons).forEach((dirKey) => {
                    const btn = dpadButtons[dirKey];
                    if (!btn) return;
                    btn.onmousedown = (e) => { e.stopPropagation(); setDpadDirection(dirKey); };
                    btn.onmouseup = (e) => { e.stopPropagation(); setDpadDirection(null); };
                    btn.onmouseleave = () => { if (dpadTouchId === null) setDpadDirection(null); };
                });

                const jumpBtnEl = document.getElementById('btn-jump');
                if (jumpBtnEl) {
                    const pressJump = (e) => { e.preventDefault(); e.stopPropagation(); jumpBtnEl.classList.add('pressed'); moveState.jump = true; };
                    const releaseJump = (e) => { e.preventDefault(); e.stopPropagation(); jumpBtnEl.classList.remove('pressed'); moveState.jump = false; };
                    jumpBtnEl.ontouchstart = pressJump;
                    jumpBtnEl.ontouchend = releaseJump;
                    jumpBtnEl.ontouchcancel = releaseJump;
                    jumpBtnEl.onmousedown = pressJump;
                    jumpBtnEl.onmouseup = releaseJump;
                    jumpBtnEl.onmouseleave = releaseJump;
                }

                document.getElementById('btn-break').onclick = (e) => { e.stopPropagation(); handleBreakAction(); };
                document.getElementById('btn-place').onclick = (e) => { e.stopPropagation(); handlePlaceAction(); };

                let lookTouchId = null;
                let lastLookX = 0;
                let lastLookY = 0;
                let isMouseDragging = false;
                let mouseMovedDist = 0;

                canvas.oncontextmenu = (e) => e.preventDefault();
                canvas.ontouchstart = (e) => {
                    if (lookTouchId !== null) return;
                    const t = e.changedTouches[0];
                    lookTouchId = t.identifier;
                    lastLookX = t.clientX;
                    lastLookY = t.clientY;
                };
                canvas.ontouchmove = (e) => {
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        const t = e.changedTouches[i];
                        if (t.identifier === lookTouchId) {
                            const dx = t.clientX - lastLookX;
                            const dy = t.clientY - lastLookY;
                            lastLookX = t.clientX;
                            lastLookY = t.clientY;
                            if (isEditorOpen) editorPreviewYaw += dx * 0.012;
                            else {
                                player.yaw -= dx * 0.0055;
                                player.pitch = Math.max(-1.42, Math.min(1.42, player.pitch - dy * 0.0055));
                            }
                        }
                    }
                };
                canvas.ontouchend = (e) => {
                    for (let i = 0; i < e.changedTouches.length; i++) {
                        if (e.changedTouches[i].identifier === lookTouchId) lookTouchId = null;
                    }
                };

                canvas.onmousedown = (e) => {
                    if (isPointerLocked()) {
                        if (e.button === 0) handleBreakAction();
                        else if (e.button === 2) handlePlaceAction();
                        else if (e.button === 1) { e.preventDefault(); toggleCarryEntity(); }
                        return;
                    }
                    isMouseDragging = true;
                    lastLookX = e.clientX;
                    lastLookY = e.clientY;
                    mouseMovedDist = 0;
                    if (e.button === 0 && !isEditorOpen) tryRequestPointerLock();
                };

                window.onmousemove = (e) => {
                    if (isPointerLocked()) {
                        if (window._freecam) {
                            window._freecamYaw -= (e.movementX || 0) * 0.0024;
                            window._freecamPitch = Math.max(-1.52, Math.min(1.52, window._freecamPitch - (e.movementY || 0) * 0.0024));
                        } else {
                            player.yaw -= (e.movementX || 0) * 0.0024;
                            player.pitch = Math.max(-1.42, Math.min(1.42, player.pitch - (e.movementY || 0) * 0.0024));
                        }
                        return;
                    }
                    if (!isMouseDragging) return;
                    const dx = e.clientX - lastLookX;
                    const dy = e.clientY - lastLookY;
                    lastLookX = e.clientX;
                    lastLookY = e.clientY;
                    mouseMovedDist += Math.hypot(dx, dy);
                    if (isEditorOpen) editorPreviewYaw += dx * 0.012;
                    else if (window._freecam) {
                        window._freecamYaw -= dx * 0.0045;
                        window._freecamPitch = Math.max(-1.52, Math.min(1.52, window._freecamPitch - dy * 0.0045));
                    } else {
                        player.yaw -= dx * 0.0045;
                        player.pitch = Math.max(-1.42, Math.min(1.42, player.pitch - dy * 0.0045));
                    }
                };

                window.onmouseup = (e) => {
                    if (!isPointerLocked() && isMouseDragging && mouseMovedDist < 6 && !isEditorOpen) {
                        if (e.button === 0) handleBreakAction();
                        else if (e.button === 2) handlePlaceAction();
                    }
                    isMouseDragging = false;
                };

                window.onwheel = (e) => {
                    if (isEditorOpen || !invModal.classList.contains('hidden') || !settingsModal.classList.contains('hidden') || !girlsModal.classList.contains('hidden')) return;
                    const dir = e.deltaY > 0 ? 1 : -1;
                    activeSlot = (activeSlot + dir + hotbar.length) % hotbar.length;
                    renderHotbar();
                };

                window.onkeydown = (e) => {
                    const activeTag = document.activeElement ? document.activeElement.tagName : '';
                    if (activeTag === 'TEXTAREA' || activeTag === 'INPUT') {
                        if (e.code === 'Escape') {
                            document.activeElement.blur();
                            closeAllModals();
                        }
                        return;
                    }

                    if (typeof window.isMainMenuOpen === 'function' && window.isMainMenuOpen() && !isEditorOpen) {
                        if (e.code === 'Escape') closeAllModals();
                        return;
                    }
                    if (isEditorOpen) {
                        if (e.code === 'Escape') {
                            closeCharacterEditor();
                        }
                        return;
                    }

                    if (e.code === 'KeyW' || e.code === 'ArrowUp') moveState.forward = true;
                    if (e.code === 'KeyS' || e.code === 'ArrowDown') moveState.backward = true;
                    if (e.code === 'KeyA' || e.code === 'ArrowLeft') moveState.left = true;
                    if (e.code === 'KeyD' || e.code === 'ArrowRight') moveState.right = true;
                    if (e.code === 'F4') {
                        e.preventDefault();
                        window._freecam = !window._freecam;
                        if (window._freecam) {
                            if (!window._freecamPos) window._freecamPos = new THREE.Vector3();
                            window._freecamPos.copy(camera.position);
                            const _fe = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
                            window._freecamYaw = _fe.y;
                            window._freecamPitch = Math.max(-1.52, Math.min(1.52, _fe.x));
                            window._freecamUp = false;
                            window._freecamDown = false;
                            window._freecamFast = false;
                            if (typeof showToast === 'function') showToast('🎥 Фрикам ВКЛ (WASD, Space/Shift вверх-вниз, Ctrl — быстро, F4 — выход)');
                        } else {
                            if (typeof showToast === 'function') showToast('🎥 Фрикам ВЫКЛ');
                        }
                        return;
                    }
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._freecamDown = true;
                    if (e.code === 'ControlLeft' || e.code === 'ControlRight') window._freecamFast = true;
                    if (e.code === 'Space') {
                        if (window._freecam) {
                            e.preventDefault();
                            window._freecamUp = true;
                        } else if (((shakeMode !== 'none' && carriedEntity) || (strokeArmMode && !safeMode)) && !isEditorOpen) {
                            e.preventDefault();
                            triggerMinigameHit(mgActiveBtnIndex);
                        } else {
                            moveState.jump = true;
                        }
                    }

                    if (((shakeMode !== 'none' && carriedEntity) || (strokeArmMode && !safeMode)) && !isEditorOpen) {
                        if (e.code === 'KeyZ') { e.preventDefault(); triggerMinigameHit(0); return; }
                        if (e.code === 'KeyX') { e.preventDefault(); triggerMinigameHit(1); return; }
                        if (e.code === 'KeyC') { e.preventDefault(); triggerMinigameHit(2); return; }
                    }

                    if (e.code === 'KeyV' || e.code === 'F5') { e.preventDefault(); cycleCameraMode(); }
                    if (e.code === 'KeyF') toggleCarryEntity();
                    if (e.code === 'KeyL') {
                        if (isPointerLocked()) exitPointerLockSafe();
                        else tryRequestPointerLock();
                    }
                    if (e.code === 'KeyR') toggleHeldFlip180();
                    if (e.code === 'KeyU') toggleStrokeArmMode();
                    if (e.code === 'KeyG') setShakeMode('fb');
                    if (e.code === 'KeyH') setShakeMode('ud');
                    if (e.code === 'KeyB') {
                        exitPointerLockSafe();
                        if (isEditorOpen) closeCharacterEditor();
                        else openCharacterEditor();
                    }
                    if (e.code === 'KeyK') {
                        exitPointerLockSafe();
                        if (girlsModal.classList.contains('hidden')) openModal(girlsModal);
                        else closeAllModals();
                    }
                    if (e.code === 'KeyO' || e.code === 'Tab') {
                        e.preventDefault();
                        exitPointerLockSafe();
                        if (settingsModal.classList.contains('hidden')) openModal(settingsModal);
                        else closeAllModals();
                    }
                    if (e.code === 'KeyE') {
                        exitPointerLockSafe();
                        if (invModal.classList.contains('hidden')) openModal(invModal);
                        else closeAllModals();
                    }
                    if (e.code === 'Escape') {
                        closeCharacterEditor();
                        closeAllModals();
                    }
                    if (e.key >= '1' && e.key <= '7') {
                        activeSlot = parseInt(e.key, 10) - 1;
                        renderHotbar();
                    }
                };

                window.onkeyup = (e) => {
                    if (e.code === 'KeyW' || e.code === 'ArrowUp') moveState.forward = false;
                    if (e.code === 'KeyS' || e.code === 'ArrowDown') moveState.backward = false;
                    if (e.code === 'KeyA' || e.code === 'ArrowLeft') moveState.left = false;
                    if (e.code === 'KeyD' || e.code === 'ArrowRight') moveState.right = false;
                    if (e.code === 'Space') { moveState.jump = false; window._freecamUp = false; }
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._freecamDown = false;
                    if (e.code === 'ControlLeft' || e.code === 'ControlRight') window._freecamFast = false;
                };

                // Первичная сборка модели игрока и UI
                rebuildPlayerRig();
                renderHotbar();
                renderInventory();
                initCharacterEditorUI();

                initGirlsCustomizationUI();

                // ================================================================
                // SINGLE-SERVER WEBSOCKET MULTIPLAYER
                // Fast authoritative WebSocket relay for movement, world, and outfits
                // ================================================================
                const mp = { ws:null, connected:false, remotes:new Map(), lastSend:0, playerId:null, reconnectTimer:null };
                const mpStatus = document.getElementById('mp-status');
                const mpCount = document.getElementById('mp-count');
                function mpSetStatus(t){ if(mpStatus) mpStatus.textContent=t; }
                function mpBroadcast(msg){
                    if(!mp.ws || mp.ws.readyState!==1) return;
                    msg.from = mp.playerId;
                    try{ mp.ws.send(JSON.stringify(msg)); }catch(e){}
                }
                function serializeEntity(e){
                    return {netId:e.netId,kind:e.kind,presetKey:e.presetKey,name:e.name,config:e.config||null,
                        x:e.pos.x,y:e.pos.y,z:e.pos.z,yaw:e.yaw,carried:!!e.netCarriedBy,carrier:e.netCarriedBy||null,
                        stepPhase:e.stepPhase||0};
                }
                function ensureRemoteEntity(d){
                    let e=entities.find(x=>x.netId===d.netId);
                    if(!e){
                        if(d.kind==='anime') e=spawnAnimeCharacter(d.presetKey, d.x,d.z);
                        else { spawnSheep(d.x,d.z); e=entities[entities.length-1]; }
                        if(!e) return null;
                        e.netId=d.netId;
                    }
                    if(d.kind==='anime' && d.config && JSON.stringify(e.config)!==JSON.stringify(d.config)){
                        e.config=Object.assign({},d.config); rebuildAnimeEntity(e);
                    }
                    return e;
                }
                function applyMpMessage(m){
                    if(!m) return;
                    if(m.type==='welcome'){
                        mp.playerId=m.id;
                        mpSetStatus('Подключено ('+m.id+')');
                        if(mpCount) mpCount.textContent='Игроков: '+(m.count||1);
                        if(m.settings){
                            applySharedSettings(m.settings);
                        }
                        if(Array.isArray(m.blockMeta)){
                            m.blockMeta.forEach(([k, meta])=>{
                                if(meta && meta.channel) blockChannels.set(k, meta.channel);
                                if(meta && typeof meta.dir==='number') cameraDirs.set(k, meta.dir);
                            });
                        }
                        if(Array.isArray(m.blocks)){
                            m.blocks.forEach(([k,v])=>{
                                const [bx,by,bz]=k.split(',').map(Number);
                                if(v===null) originalRemoveBlockData(bx,by,bz);
                                else originalSetBlockData(bx,by,bz,v);
                            });
                        }
                        (m.entities||[]).forEach(d=>{
                            const e=ensureRemoteEntity(d); if(!e) return;
                            if(typeof d.x==='number') e.pos.set(d.x,d.y,d.z);
                            if(typeof d.yaw==='number') e.yaw=d.yaw;
                            e.netCarriedBy=d.carrier||null;
                            if(e.kind==='anime' && d.carried && !e._netPose){setEntitySheepPose(e,true);e._netPose=true;}
                            if(e.kind==='anime' && !d.carried && e._netPose){setEntitySheepPose(e,false);e._netPose=false;}
                        });
                        (m.girlSkins||[]).forEach(([netId,cfg])=>{
                            const e=entities.find(x=>x.netId===netId);
                            if(e && e.kind==='anime' && cfg){
                                e.config=Object.assign({},cfg);
                                rebuildAnimeEntity(e);
                            }
                        });
                        (m.players||[]).forEach(p=>updateRemotePlayer(p));
                        if(Array.isArray(m.chatHistory)){
                            const box = document.getElementById('chat-messages');
                            if(box){
                                box.innerHTML = '';
                                m.chatHistory.forEach((cm) => {
                                    const div = document.createElement('div');
                                    div.innerHTML = `<b style="color:#7dd3fc">${(cm.nick||'Игрок').replace(/</g,'&lt;')}:</b> ${(cm.text||'').replace(/</g,'&lt;')}`;
                                    box.appendChild(div);
                                });
                                box.scrollTop = box.scrollHeight;
                            }
                        }
                        if(!m.entities || m.entities.length===0){
                            mpBroadcast({type:'initEntities', entities:entities.map(serializeEntity)});
                        }
                        if((m.players||[]).length > 0){
                            mpBroadcast({type:'requestSharedSettings'});
                        }
                        return;
                    }
                    if(m.type==='count'){
                        if(mpCount) mpCount.textContent='Игроков: '+(m.count||1);
                        return;
                    }
                    if(m.type==='leave'){
                        const rec=mp.remotes.get(m.id);
                        if(rec){ scene.remove(rec.rig.root); mp.remotes.delete(m.id); }
                        return;
                    }
                    if(m.type==='chat'){
                        const box = document.getElementById('chat-messages');
                        if(box){
                            const div = document.createElement('div');
                            div.innerHTML = `<b style="color:#7dd3fc">${(m.nick||'Игрок').replace(/</g,'&lt;')}:</b> ${(m.text||'').replace(/</g,'&lt;')}`;
                            box.appendChild(div);
                            box.scrollTop = box.scrollHeight;
                        }
                        return;
                    }
                    if(m.from===mp.playerId) return;
                    if(m.type==='spawn'){
                        const e=ensureRemoteEntity(m.entity);
                        if(e){e.pos.set(m.entity.x,m.entity.y,m.entity.z);}
                        return;
                    }
                    if(m.type==='skin'){
                        const e=entities.find(x=>x.netId===m.netId);
                        if(e && e.kind==='anime' && m.config){e.config=Object.assign({},m.config);rebuildAnimeEntity(e);}
                        return;
                    }
                    if(m.type==='lock'){
                        const e=entities.find(x=>x.netId===m.netId);
                        if(e){
                            e.netCarriedBy=m.carrier||null;
                            if(m.carrier && e.kind==='anime'&&!e._netPose){setEntitySheepPose(e,true);e._netPose=true;}
                            if(!m.carrier){
                                if(e.kind==='anime'&&e._netPose){setEntitySheepPose(e,false);e._netPose=false;}
                                e.rig.root.rotation.set(0, e.yaw, 0);
                                if(e.rig && e.rig.updateProportions) e.rig.updateProportions(animeBustScale, animeWaistScale, 0, 0);
                                if(coShakingEntity === e){
                                    coShakingEntity = null;
                                    shakeMode = 'none';
                                    if(typeof shakeControls !== 'undefined') shakeControls.classList.add('hidden');
                                    if(typeof shakeMinigameHud !== 'undefined') shakeMinigameHud.classList.add('hidden');
                                }
                            }
                        }
                        return;
                    }
                    if(m.type==='lock-denied') showToast('Этот персонаж уже занят другим игроком!');
                    if(m.type==='entities' && Array.isArray(m.list)){
                        m.list.forEach(d=>{
                            const e=entities.find(x=>x.netId===d.netId);
                            if(!e || e===carriedEntity || e.netCarriedBy || debugLevitate) return;
                            const ty=getSurfaceY(d.x, d.z);
                            e.pos.set(d.x, ty, d.z);
                            e.yaw=d.yaw;
                            e.isMoving=d.isMoving;
                            e.stepPhase=d.stepPhase;
                            e.rig.root.rotation.y=e.yaw;
                            const sw=e.isMoving ? Math.sin(e.stepPhase)*0.45 : 0;
                            if(e.kind==='sheep'){
                                e.rig.legs[0].rotation.x=sw; e.rig.legs[1].rotation.x=-sw;
                                e.rig.legs[2].rotation.x=-sw; e.rig.legs[3].rotation.x=sw;
                            } else {
                                e.rig.leftLegPivot.rotation.x=sw; e.rig.rightLegPivot.rotation.x=-sw;
                                e.rig.leftArmPivot.rotation.x=-sw*0.5; e.rig.rightArmPivot.rotation.x=sw*0.5;
                            }
                        });
                        return;
                    }
                    if(m.type==='entitypos'){
                        const e=entities.find(x=>x.netId===m.netId);
                        if(e){
                            e.pos.set(m.x,m.y,m.z);
                            if(typeof m.yaw==='number') e.yaw=m.yaw;
                            if(typeof m.rotX==='number'){
                                e.rig.root.rotation.order='YXZ';
                                e.rig.root.rotation.set(m.rotX, m.rotY, m.rotZ);
                            }
                            if(e.rig && e.rig.updateProportions && typeof m.jiggleWave==='number'){
                                e.rig.updateProportions(m.bustScale||animeBustScale, m.waistScale||animeWaistScale, m.jiggleWave, m.waistWave||0);
                            }
                        }
                        return;
                    }
                    if(m.type==='player'){updateRemotePlayer(m.player);return;}
                    if(m.type==='settings' && m.settings){
                        applySharedSettings(m.settings);
                        return;
                    }
                    if(m.type==='blockMeta' && m.key){
                        if(m.channel) blockChannels.set(m.key, m.channel);
                        if(typeof m.dir==='number') cameraDirs.set(m.key, m.dir);
                        return;
                    }
                    if(m.type==='world'){
                        if(m.action==='set') originalSetBlockData(m.x,m.y,m.z,m.block);
                        if(m.action==='remove') originalRemoveBlockData(m.x,m.y,m.z);
                        return;
                    }
                    if(m.type==='sharedSettings' && m.settings){
                        applySharedBodyAndShakeSettings(m.settings, false);
                        return;
                    }
                    if(m.type==='requestSharedSettings'){
                        broadcastSharedSettings(true);
                        return;
                    }
                    if(m.type==='confetti'){
                        spawnConfettiBurst(m.count || 18, new THREE.Vector3(m.x, m.y, m.z), true, m.yaw);
                        return;
                    }
                    if(m.type==='co-shake'){
                        if(carriedEntity && carriedEntity.netId === m.netId){
                            coShakeActive = !!m.active;
                            coShakeMode = m.mode || 'none';
                        }
                        return;
                    }
                    if(m.type==='shout'){
                        shoutBubbleText.textContent = m.text || '';
                        shoutTimeLeft = 2.4;
                        shoutBubble.style.display = 'block';
                        shoutBubble.style.opacity = '1';
                        const e = entities.find(x => x.netId === m.netId);
                        if(e && e.rig && e.rig.setMouthShouting) e.rig.setMouthShouting(true);
                        return;
                    }
                    if(m.type==='chat'){
                        const box = document.getElementById('chat-messages');
                        if(box){
                            const div = document.createElement('div');
                            div.innerHTML = `<b style="color:#7dd3fc">${(m.nick||'Игрок').replace(/</g,'&lt;')}:</b> ${(m.text||'').replace(/</g,'&lt;')}`;
                            box.appendChild(div);
                            box.scrollTop = box.scrollHeight;
                        }
                        return;
                    }
                    if(m.type==='sound' && m.url){
                        const d = Math.hypot(player.pos.x - (m.x||0), player.pos.y - (m.y||0), player.pos.z - (m.z||0));
                        if(d < 14){
                            playAudioAt(m.url, Math.max(0.05, 0.7 * (1 - d / 14)), false);
                        }
                        return;
                    }
                }
                function updateRemotePlayer(data){
                    if(!data || data.id===mp.playerId) return;
                    let rec=mp.remotes.get(data.id);
                    if(!rec){
                        const cfg=Object.assign({},data.skin||PRESETS.bald_man);
                        const rig=buildHumanoidRig(cfg,{isPlayer:true});
                        scene.add(rig.root);
                        let nickSprite = null;
                        if(typeof THREE.Sprite === 'function' && typeof THREE.SpriteMaterial === 'function'){
                            const c = document.createElement('canvas'); c.width = 256; c.height = 64;
                            const ctx = c.getContext('2d');
                            ctx.fillStyle = 'rgba(15,23,42,0.75)'; ctx.fillRect(0, 12, 256, 40);
                            ctx.fillStyle = '#ffffff'; ctx.font = 'bold 26px Inter, sans-serif'; ctx.textAlign = 'center';
                            ctx.fillText(data.nick || 'Игрок', 128, 42);
                            const tex = new THREE.CanvasTexture(c);
                            nickSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
                            nickSprite.position.set(0, 2.35, 0);
                            nickSprite.scale.set(1.4, 0.35, 1);
                            rig.root.add(nickSprite);
                        }
                        rec={rig,data,nickSprite,lastNick:data.nick}; mp.remotes.set(data.id,rec);
                    }
                    if(rec.nickSprite && data.nick && data.nick !== rec.lastNick){
                        rec.lastNick = data.nick;
                        const c = document.createElement('canvas'); c.width = 256; c.height = 64;
                        const ctx = c.getContext('2d');
                        ctx.fillStyle = 'rgba(15,23,42,0.75)'; ctx.fillRect(0, 12, 256, 40);
                        ctx.fillStyle = '#ffffff'; ctx.font = 'bold 26px Inter, sans-serif'; ctx.textAlign = 'center';
                        ctx.fillText(data.nick, 128, 42);
                        rec.nickSprite.material.map = new THREE.CanvasTexture(c);
                        rec.nickSprite.material.needsUpdate = true;
                    }
                    if(data.skin && JSON.stringify(rec.data.skin)!==JSON.stringify(data.skin)){
                        scene.remove(rec.rig.root); rec.rig=buildHumanoidRig(Object.assign({},data.skin),{isPlayer:true});scene.add(rec.rig.root);
                    }
                    rec.data=data;
                    if(!rec.targetPos) rec.targetPos = new THREE.Vector3(data.x, data.y, data.z);
                    else rec.targetPos.set(data.x, data.y, data.z);
                    rec.targetYaw = data.yaw + Math.PI;
                    if(rec.rig.root.position.distanceTo(rec.targetPos) > 4) rec.rig.root.position.copy(rec.targetPos);
                    const swing=Math.sin(data.step||0)*0.45;rec.rig.leftLegPivot.rotation.x=swing;rec.rig.rightLegPivot.rotation.x=-swing;
                    if(rec.rig.thirdArmPivot){
                        rec.rig.thirdArmPivot.visible = !safeMode;
                        if(typeof data.thirdArmAngle==='number') rec.rig.thirdArmPivot.rotation.x = data.thirdArmAngle;
                        if(typeof data.thirdArmScaleZ==='number') rec.rig.thirdArmPivot.scale.z = data.thirdArmScaleZ;
                        if(typeof data.thirdArmY==='number') rec.rig.thirdArmPivot.position.y = 0.08 + data.thirdArmY;
                        if(typeof data.thirdArmLen==='number' && rec.rig.thirdArmMesh && rec.rig.thirdArmTip){
                            const len = Math.max(0.4, data.thirdArmLen);
                            rec.rig.thirdArmMesh.scale.set(1, 1, len);
                            rec.rig.thirdArmMesh.position.set(0, 0, 0.28 * len);
                            rec.rig.thirdArmTip.position.set(0, 0, 0.56 * len);
                        }
                    }
                    if(data.stroking && !safeMode){
                        rec.rig.leftArmPivot.scale.y = 1;
                        rec.rig.leftArmPivot.rotation.x = -swing*0.45-0.15;
                        poseRightArmToThirdArm(rec.rig, typeof data.strokePos === 'number' ? data.strokePos : 0.5);
                    } else if(data.carrying){
                        const targetGirl = data.carriedNetId ? entities.find(x => x.netId === data.carriedNetId) : null;
                        if(data.shakeMode === 'fb' && targetGirl && targetGirl.rig && targetGirl.rig.leftArmPivot && targetGirl.rig.rightArmPivot){
                            targetGirl.rig.leftArmPivot.rotation.set(0.61, 0, -0.18);
                            targetGirl.rig.rightArmPivot.rotation.set(0.61, 0, 0.18);
                            const lh = new THREE.Vector3(0, -0.45, 0).applyMatrix4(targetGirl.rig.leftArmPivot.matrixWorld);
                            const rh = new THREE.Vector3(0, -0.45, 0).applyMatrix4(targetGirl.rig.rightArmPivot.matrixWorld);
                            const ls = new THREE.Vector3(); rec.rig.leftArmPivot.getWorldPosition(ls);
                            const rs = new THREE.Vector3(); rec.rig.rightArmPivot.getWorldPosition(rs);
                            rec.rig.leftArmPivot.lookAt(lh);
                            rec.rig.leftArmPivot.rotateX(-Math.PI * 0.5);
                            rec.rig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(lh) / 0.50));
                            rec.rig.rightArmPivot.lookAt(rh);
                            rec.rig.rightArmPivot.rotateX(-Math.PI * 0.5);
                            rec.rig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(rh) / 0.50));
                        } else if(data.shakeMode === 'ud2' && targetGirl && targetGirl.rig && targetGirl.rig.leftButt && targetGirl.rig.rightButt){
                            const lb = new THREE.Vector3(); targetGirl.rig.leftButt.getWorldPosition(lb);
                            const rb = new THREE.Vector3(); targetGirl.rig.rightButt.getWorldPosition(rb);
                            const ls = new THREE.Vector3(); rec.rig.leftArmPivot.getWorldPosition(ls);
                            const rs = new THREE.Vector3(); rec.rig.rightArmPivot.getWorldPosition(rs);
                            rec.rig.leftArmPivot.lookAt(rb);
                            rec.rig.leftArmPivot.rotateX(-Math.PI * 0.5);
                            rec.rig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(rb) / 0.50));
                            rec.rig.rightArmPivot.lookAt(lb);
                            rec.rig.rightArmPivot.rotateX(-Math.PI * 0.5);
                            rec.rig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(lb) / 0.50));
                        } else {
                            rec.rig.leftArmPivot.scale.y = 1;
                            rec.rig.rightArmPivot.scale.y = 1;
                            const armShake = data.shaking ? Math.sin(data.shakePhase || 0) * 0.12 : 0;
                            rec.rig.leftArmPivot.rotation.set(-0.78 + armShake, 0, 0);
                            rec.rig.rightArmPivot.rotation.set(-0.78 + armShake, 0, 0);
                        }
                    } else {
                        rec.rig.leftArmPivot.scale.y = 1;
                        rec.rig.rightArmPivot.scale.y = 1;
                        rec.rig.leftArmPivot.rotation.x=-swing*0.45-0.15;
                        rec.rig.rightArmPivot.rotation.x=swing*0.45;
                    }
                }
                function mpConnect(){
                    if(mp.reconnectTimer){clearTimeout(mp.reconnectTimer);mp.reconnectTimer=null;}
                    if(window._pilaksasaWs){try{window._pilaksasaWs.onclose=null;window._pilaksasaWs.close();}catch(e){}}
                    if(mp.ws){try{mp.ws.onclose=null;mp.ws.close();}catch(e){}}
                    const wsUrl=(location.protocol==='https:'?'wss://':'ws://')+(location.host||'185.72.147.37:6767');
                    mpSetStatus('Подключение...');
                    const ws=new WebSocket(wsUrl);
                    window._pilaksasaWs = ws;
                    mp.ws=ws;
                    ws.onopen=()=>{
                        mp.connected=true;
                        if (window.gameLog) window.gameLog('info', 'Подключено к серверу', { url: wsUrl, playerId: mp.playerId });
                        if(window._pingTimer) clearInterval(window._pingTimer);
                        window._pingTimer = setInterval(()=>{ if(mp.connected) mpBroadcast({type:'ping',t:Date.now()}); }, 5000);
                    };
                    ws.onmessage=(ev)=>{ try{ applyMpMessage(JSON.parse(ev.data)); }catch(e){ if (window.gameLog) window.gameLog('error', 'Не удалось обработать сообщение сервера', { error: String(e), sample: String(ev.data).slice(0, 300) }); } };
                    ws.onclose=()=>{
                        mp.connected=false;
                        if (window.gameLog) window.gameLog('warn', 'Связь с сервером закрыта; повторное подключение через 2 секунды');
                        if(window._pilaksasaWs===ws) window._pilaksasaWs=null;
                        mpSetStatus('Отключено — переподключение...');
                        mp.reconnectTimer=setTimeout(mpConnect,2000);
                    };
                    ws.onerror=()=>{ mpSetStatus('Ошибка сервера'); if (window.gameLog) window.gameLog('error', 'Ошибка WebSocket', { url: wsUrl, readyState: ws.readyState }); };
                }
                const mpReconnectBtn=document.getElementById('mp-reconnect');
                const mpNickInput = document.getElementById('mp-nick');
                let myNick = 'PLAYER_' + Math.floor(100 + Math.random() * 900);
                if (mpNickInput) {
                    mpNickInput.value = myNick;
                    mpNickInput.addEventListener('change', () => {
                        const wanted = (mpNickInput.value || '').trim() || myNick;
                        let taken = false;
                        mp.remotes.forEach((r) => { if (r.data && r.data.nick === wanted) taken = true; });
                        if (taken) {
                            showToast('Такой ник уже занят!');
                            mpNickInput.value = myNick;
                        } else {
                            myNick = wanted;
                        }
                    });
                }
                function rotateTargetCamera() {
                    const hit = raycastVoxel(6.0);
                    if (hit && worldMap.get(keyOf(hit.bx, hit.by, hit.bz)) === 'camera_block') {
                        const k = keyOf(hit.bx, hit.by, hit.bz);
                        const nextDir = ((cameraDirs.get(k) || 0) + 1) % 6;
                        cameraDirs.set(k, nextDir);
                        if (mp && mp.connected) mpBroadcast({ type: 'blockMeta', key: k, dir: nextDir });
                        const names = ['Север (-Z)', 'Восток (+X)', 'Юг (+Z)', 'Запад (-X)', 'Вверх (+Y)', 'Вниз (-Y)'];
                        showToast(`📹 Поворот камеры: ${names[nextDir]}`);
                    } else {
                        showToast('Наведите прицел на блок камеры!');
                    }
                }
                window.rotateTargetCamera = rotateTargetCamera;
                window.addEventListener('keydown', (e) => {
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._shiftHeld = true;
                    if (e.code === 'KeyN' && (carriedEntity || coShakingEntity) && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
                        e.preventDefault();
                        triggerPat();
                        return;
                    }
                    if (e.code === 'KeyL' && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
                        debugLevitate = !debugLevitate;
                        showToast(debugLevitate ? '🛸 Дебаг (L): девочки зафиксированы в воздухе' : '🛸 Дебаг (L): выключен');
                    }
                    if (e.code === 'KeyI' && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
                        if (mp && mp.connected) {
                            mpBroadcast({ type: 'kickAll' });
                            showToast('👢 Все остальные игроки кикнуты с сервера');
                        }
                    }
                    if ((e.code === 'Quote' || e.code === 'KeyP' || e.key === 'э' || e.key === 'Э' || e.key === "'" || e.key === '"' || e.key === 'з' || e.key === 'З' || e.key === 'p' || e.key === 'P') && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
                        const bo = document.getElementById('blackout-overlay');
                        if (bo) bo.style.display = bo.style.display === 'none' ? 'block' : 'none';
                    }
                });
                const chatInput = document.getElementById('chat-input');
                const chatSend = document.getElementById('chat-send');
                const sendChatMsg = () => {
                    if (chatInput && chatInput.value.trim()) {
                        const raw = chatInput.value.trim();
                        if (raw.startsWith(';')) {
                            const parts = raw.slice(1).trim().split(/\s+/);
                            const cmd = (parts[0] || '').toLowerCase();
                            if (cmd === 'fly') {
                                window._flyMode = !window._flyMode;
                                player.vel.y = 0;
                                showToast(window._flyMode ? '🕊️ Полёт включён (Space — вверх, Shift — вниз)' : '🕊️ Полёт выключен');
                            } else if (cmd === 'spawn') {
                                player.pos.set(0, 5, 0);
                                player.vel.set(0, 0, 0);
                                showToast('🏠 Телепорт на спавн');
                            } else if (cmd === 'restart') {
                                location.reload();
                            } else if (cmd === 'tp') {
                                if (parts.length >= 4 && !isNaN(Number(parts[1]))) {
                                    player.pos.set(Number(parts[1]), Number(parts[2]), Number(parts[3]));
                                    player.vel.set(0, 0, 0);
                                    showToast(`✨ ТП в ${parts[1]}, ${parts[2]}, ${parts[3]}`);
                                } else if (parts[1]) {
                                    const targetNick = parts.slice(1).join(' ').toLowerCase();
                                    let found = null;
                                    mp.remotes.forEach((r) => {
                                        if (r.data && (r.data.nick || '').toLowerCase() === targetNick) found = r.data;
                                    });
                                    if (found) {
                                        player.pos.set(found.x, found.y + 0.5, found.z);
                                        player.vel.set(0, 0, 0);
                                        showToast(`✨ ТП к ${found.nick}`);
                                    } else {
                                        showToast('❌ Игрок не найден');
                                    }
                                }
                            } else {
                                showToast('Команды: ;fly | ;spawn | ;restart | ;tp <ник|x y z>');
                            }
                            chatInput.value = '';
                            chatInput.blur();
                            return;
                        }
                        mpBroadcast({ type: 'chat', nick: myNick, text: raw });
                        chatInput.value = '';
                        chatInput.blur();
                    }
                };
                if (chatInput) {
                    chatInput.addEventListener('keydown', (e) => {
                        if (e.key === 'Enter') sendChatMsg();
                    });
                }
                if (chatSend) chatSend.onclick = sendChatMsg;
                const joyBase = document.getElementById('touch-joystick');
                const joyKnob = document.getElementById('touch-joystick-knob');
                if (joyBase && joyKnob && ('ontouchstart' in window || navigator.maxTouchPoints > 0)) {
                    joyBase.style.display = 'block';
                    const dpad = document.getElementById('touch-dpad') || document.getElementById('mobile-dpad');
                    if (dpad) dpad.style.display = 'none';
                    let joyTouchId = null;
                    window.__joyAnalog = { x: 0, y: 0 };
                    joyKnob.style.willChange = 'transform';
                    const updateJoy = (cx, cy) => {
                        const r = joyBase.getBoundingClientRect();
                        const dx = cx - (r.left + r.width / 2);
                        const dy = cy - (r.top + r.height / 2);
                        const maxR = Math.max(18, r.width / 2 - 18);
                        const rawDist = Math.hypot(dx, dy);
                        const dist = Math.min(maxR, rawDist);
                        const ang = Math.atan2(dy, dx);
                        const kx = Math.cos(ang) * dist;
                        const ky = Math.sin(ang) * dist;
                        joyKnob.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;
                        const norm = rawDist / maxR;
                        const deadzone = 0.15;
                        if (norm < deadzone) {
                            window.__joyAnalog.x = 0;
                            window.__joyAnalog.y = 0;
                            moveState.forward = moveState.backward = moveState.left = moveState.right = false;
                        } else {
                            const clamped = Math.min(1, (norm - deadzone) / (1 - deadzone));
                            const curved = clamped * (0.45 + 0.55 * clamped);
                            window.__joyAnalog.x = Math.cos(ang) * curved;
                            window.__joyAnalog.y = Math.sin(ang) * curved;
                            moveState.forward = window.__joyAnalog.y < -0.18;
                            moveState.backward = window.__joyAnalog.y > 0.18;
                            moveState.left = window.__joyAnalog.x < -0.18;
                            moveState.right = window.__joyAnalog.x > 0.18;
                        }
                    };
                    joyBase.addEventListener('touchstart', (e) => {
                        if (joyTouchId === null && e.changedTouches[0]) {
                            joyTouchId = e.changedTouches[0].identifier;
                            updateJoy(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
                        }
                    }, { passive: true });
                    joyBase.addEventListener('touchmove', (e) => {
                        for (const t of e.changedTouches) {
                            if (t.identifier === joyTouchId) updateJoy(t.clientX, t.clientY);
                        }
                    }, { passive: true });
                    const resetJoy = (e) => {
                        for (const t of e.changedTouches) {
                            if (t.identifier === joyTouchId) {
                                joyTouchId = null;
                                joyKnob.style.transform = 'translate3d(0px, 0px, 0)';
                                window.__joyAnalog.x = 0;
                                window.__joyAnalog.y = 0;
                                moveState.forward = moveState.backward = moveState.left = moveState.right = false;
                            }
                        }
                    };
                    joyBase.addEventListener('touchend', resetJoy);
                    joyBase.addEventListener('touchcancel', resetJoy);

                    // Дабл-клик по экрану — поставить блок; удержание — быстрый кружок ломания
                    const breakRing = document.getElementById('touch-break-ring');
                    let canvasTouchId = null, touchStartX = 0, touchStartY = 0, touchMoved = false, lastTapTime = 0;
                    let holdTimer = null, breakAnim = null;
                    const stopBreakRing = () => {
                        clearTimeout(holdTimer); clearInterval(breakAnim);
                        holdTimer = null; breakAnim = null;
                        if (breakRing) breakRing.style.display = 'none';
                    };
                    renderer.domElement.addEventListener('touchstart', (e) => {
                        if (e.changedTouches.length !== 1 || isEditorOpen) return;
                        const t = e.changedTouches[0];
                        canvasTouchId = t.identifier;
                        touchStartX = t.clientX; touchStartY = t.clientY; touchMoved = false;
                        holdTimer = setTimeout(() => {
                            if (touchMoved || !breakRing) return;
                            let prog = 0;
                            breakRing.style.left = t.clientX + 'px';
                            breakRing.style.top = t.clientY + 'px';
                            breakRing.style.display = 'block';
                            breakAnim = setInterval(() => {
                                prog += 25;
                                breakRing.style.transform = `translate(-50%,-50%) rotate(${prog * 3.6}deg) scale(${0.8 + prog * 0.004})`;
                                if (prog >= 100) {
                                    stopBreakRing();
                                    if (typeof breakBlockAction === 'function') breakBlockAction();
                                    else document.getElementById('btn-break')?.click();
                                }
                            }, 70);
                        }, 260);
                    }, { passive: true });
                    renderer.domElement.addEventListener('touchmove', (e) => {
                        for (const t of e.changedTouches) {
                            if (t.identifier === canvasTouchId && Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY) > 12) {
                                touchMoved = true;
                                stopBreakRing();
                            }
                        }
                    }, { passive: true });
                    renderer.domElement.addEventListener('touchend', (e) => {
                        for (const t of e.changedTouches) {
                            if (t.identifier === canvasTouchId) {
                                if (!touchMoved && holdTimer && !breakAnim) {
                                    const nowTap = performance.now();
                                    if (nowTap - lastTapTime < 320) {
                                        lastTapTime = 0;
                                        if (typeof placeBlockAction === 'function') placeBlockAction();
                                        else document.getElementById('btn-place')?.click();
                                    } else {
                                        lastTapTime = nowTap;
                                    }
                                }
                                canvasTouchId = null;
                                stopBreakRing();
                            }
                        }
                    }, { passive: true });
                }
                ['btn-open-girls', 'btn-open-editor', 'btn-open-settings', 'btn-quick-clear-snow'].forEach((id) => {
                    const el = document.getElementById(id);
                    if (el) el.addEventListener('click', () => {
                        const po = document.getElementById('pause-overlay');
                        if (po) po.style.display = 'none';
                    });
                });
                window.applySharedSettings = (s) => {
                    if (!s) return;
                    if (typeof s.animeBustScale === 'number') animeBustScale = s.animeBustScale;
                    if (typeof s.animeWaistScale === 'number') animeWaistScale = s.animeWaistScale;
                    if (typeof s.animeButtScale === 'number') animeButtScale = s.animeButtScale;
                    if (typeof s.animeButtX === 'number') animeButtX = s.animeButtX;
                    if (typeof s.animeButtY === 'number') animeButtY = s.animeButtY;
                    if (typeof s.animeButtZ === 'number') animeButtZ = s.animeButtZ;
                    if (typeof s.animeBustJiggleMult === 'number') animeBustJiggleMult = s.animeBustJiggleMult;
                    if (typeof s.animeButtJiggleMult === 'number') animeButtJiggleMult = s.animeButtJiggleMult;
                    if (typeof s.heldGirlScale === 'number') heldGirlScale = s.heldGirlScale;
                    if (typeof s.shakeSpeedMult === 'number') shakeSpeedMult = s.shakeSpeedMult;
                    if (typeof s.thirdArmOffsetY === 'number') thirdArmOffsetY = s.thirdArmOffsetY;
                    if (typeof s.thirdArmLength === 'number') thirdArmLength = s.thirdArmLength;
                    if (typeof s.thirdArmUdAngleDeg === 'number') thirdArmUdAngleDeg = s.thirdArmUdAngleDeg;
                    registeredFemaleMeshes.forEach((r) => r.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale));
                    if (playerSkinConfig.silhouette === 'female' && playerRig) playerRig.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                    if (typeof applyThirdArmSettings === 'function') applyThirdArmSettings();
                };
                const syncSettingsToServer = () => {
                    if (mp && mp.connected) {
                        mpBroadcast({
                            type: 'settings',
                            settings: { animeBustScale, animeWaistScale, animeButtScale, animeButtX, animeButtY, animeButtZ, animeBustJiggleMult, animeButtJiggleMult, heldGirlScale, shakeSpeedMult, thirdArmOffsetY, thirdArmLength, thirdArmUdAngleDeg }
                        });
                    }
                };
                const settingsModalEl = document.getElementById('settings-modal');
                if (settingsModalEl) {
                    settingsModalEl.addEventListener('input', syncSettingsToServer);
                }
                window.addEventListener('keyup', (e) => {
                    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') window._shiftHeld = false;
                });
                if (mpReconnectBtn) mpReconnectBtn.onclick = mpConnect;
                const applyAllButtProps = () => {
                    registeredFemaleMeshes.forEach((r) => r.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale));
                    if (typeof entities !== 'undefined' && Array.isArray(entities)) {
                        entities.forEach((ent) => {
                            if (ent && ent.rig && typeof ent.rig.updateProportions === 'function') {
                                ent.rig.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                            }
                        });
                    }
                    if (playerSkinConfig.silhouette === 'female') playerRig.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                    if (typeof mp !== 'undefined' && mp.remotes) {
                        mp.remotes.forEach((rec) => {
                            if (rec.rig && rec.rig.isFemale && rec.rig.updateProportions) {
                                rec.rig.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                            }
                        });
                    }
                    if (typeof carriedEntity !== 'undefined' && carriedEntity && carriedEntity.rig && carriedEntity.rig.updateProportions) {
                        carriedEntity.rig.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
                    }
                };
                const bindButtSlider = (id, valId, setter, syncShared = false) => {
                    const el = document.getElementById(id);
                    if (!el) return;
                    el.addEventListener('input', (e) => {
                        const v = parseFloat(e.target.value);
                        setter(v);
                        const lbl = document.getElementById(valId);
                        if (lbl) lbl.textContent = v.toFixed(2);
                        applyAllButtProps();
                        if (syncShared) broadcastSharedSettings();
                    });
                };
                bindButtSlider('slider-anime-bust-x', 'val-anime-bust-x', (v) => { animeBustX = v; }, true);
                bindButtSlider('slider-anime-bust-y', 'val-anime-bust-y', (v) => { animeBustY = v; }, true);
                bindButtSlider('slider-anime-bust-z', 'val-anime-bust-z', (v) => { animeBustZ = v; }, true);
                bindButtSlider('slider-anime-butt', 'val-anime-butt', (v) => { animeButtScale = v; }, true);
                bindButtSlider('slider-anime-butt-x', 'val-anime-butt-x', (v) => { window._buttSlidersTouched = true; animeButtX = v; }, true);
                bindButtSlider('slider-anime-butt-y', 'val-anime-butt-y', (v) => { window._buttSlidersTouched = true; animeButtY = v; }, true);
                bindButtSlider('slider-anime-butt-z', 'val-anime-butt-z', (v) => { window._buttSlidersTouched = true; animeButtZ = v; }, true);
                bindButtSlider('slider-bust-jiggle', 'val-bust-jiggle', (v) => { animeBustJiggleMult = v; }, true);
                bindButtSlider('slider-butt-jiggle', 'val-butt-jiggle', (v) => { animeButtJiggleMult = v; }, true);
                const selBustDeform = document.getElementById('select-bust-deform');
                if (selBustDeform) selBustDeform.addEventListener('change', (e) => { animeBustDeformMode = e.target.value; applyAllButtProps(); });
                const selButtDeform = document.getElementById('select-butt-deform');
                if (selButtDeform) selButtDeform.addEventListener('change', (e) => { animeButtDeformMode = e.target.value; applyAllButtProps(); });
                bindButtSlider('slider-butt-def-trigger', 'val-butt-def-trigger', (v) => { buttDeformTrigger = v; });
                bindButtSlider('slider-butt-def-strength', 'val-butt-def-strength', (v) => { buttDeformStrength = v; });
                bindButtSlider('slider-butt-def-radius', 'val-butt-def-radius', (v) => { buttDeformRadius = v; });
                bindButtSlider('slider-butt-def-wrap', 'val-butt-def-wrap', (v) => { buttDeformWrap = v; });
                bindButtSlider('slider-ud-trig-y', 'val-ud-trig-y', (v) => { udTriggerOffY = v; });
                bindButtSlider('slider-ud-trig-z', 'val-ud-trig-z', (v) => { udTriggerOffZ = v; });
                bindButtSlider('slider-ud-trig-r', 'val-ud-trig-r', (v) => { udTriggerRadius = v; });
                bindButtSlider('slider-ud-trig-ang', 'val-ud-trig-ang', (v) => {
                    udTriggerAngleDeg = v;
                    const l = document.getElementById('val-ud-trig-ang');
                    if (l) l.textContent = Math.round(v) + '°';
                });
                const chkUdTrigVis = document.getElementById('chk-ud-trig-vis');
                if (chkUdTrigVis) chkUdTrigVis.addEventListener('change', (e) => { udTriggerVisible = !!e.target.checked; });
                bindButtSlider('slider-debug-lift', 'val-debug-lift', (v) => { debugLiftY = v; });
                bindButtSlider('slider-debug-spin', 'val-debug-spin', (v) => { debugSpinSpeed = v; });
                bindButtSlider('slider-debug-rz', 'val-debug-rz', (v) => { debugRotZ = v; document.getElementById('val-debug-rz').textContent = Math.round(v) + '°'; });
                bindButtSlider('slider-debug-rx', 'val-debug-rx', (v) => { debugRotX = v; document.getElementById('val-debug-rx').textContent = Math.round(v) + '°'; });
                bindButtSlider('slider-debug-ry', 'val-debug-ry', (v) => { debugRotY = v; document.getElementById('val-debug-ry').textContent = Math.round(v) + '°'; });
                bindButtSlider('slider-held-girl-scale', 'val-held-girl-scale', (v) => { heldGirlScale = v; document.getElementById('val-held-girl-scale').textContent = v.toFixed(2) + 'x'; });
                const chkAutoJump = document.getElementById('chk-auto-jump');
                if (chkAutoJump) chkAutoJump.onchange = (e) => { autoJump = !!e.target.checked; };
                const btnDebugLev = document.getElementById('btn-debug-levitate');
                if (btnDebugLev) {
                    btnDebugLev.onclick = () => {
                        debugLevitate = !debugLevitate;
                        btnDebugLev.textContent = debugLevitate ? '✅ Дебаг: Зафиксированы в воздухе (L)' : '🛠️ Дебаг: Поднять и зафиксировать (L)';
                        showToast(debugLevitate ? '🛸 Дебаг (L): девочки зафиксированы в воздухе' : '🛸 Дебаг (L): выключен');
                    };
                }
                const sliderArmUdAngle = document.getElementById('slider-arm-ud-angle');
                if (sliderArmUdAngle) {
                    sliderArmUdAngle.addEventListener('input', (e) => {
                        thirdArmUdAngleDeg = parseFloat(e.target.value);
                        const lbl = document.getElementById('val-arm-ud-angle');
                        if (lbl) lbl.textContent = `${Math.round(thirdArmUdAngleDeg)}°`;
                    });
                }
                window.mpConnect = mpConnect;
                // Assign deterministic IDs to the preloaded world entities.
                entities.forEach((e,i)=>{if(!e.netId)e.netId='entity-'+i;});
                // Wrap carry logic with a server-mediated exclusive lock.
                const originalToggleCarryEntity=toggleCarryEntity;
                toggleCarryEntity=function(){
                    if(climaxState.active && carriedEntity){
                        showToast('⏳ Подождите окончания эффекта!');
                        return;
                    }
                    if(coShakingEntity){
                        mpBroadcast({type:'co-shake',netId:coShakingEntity.netId,active:false,mode:'none'});
                        coShakingEntity=null;
                        shakeMode='none';
                        if(typeof shakeControls!=='undefined') shakeControls.classList.add('hidden');
                        if(typeof shakeMinigameHud!=='undefined') shakeMinigameHud.classList.add('hidden');
                        showToast('🤝 Отпустили с другой стороны');
                        return;
                    }
                    if(mp.connected && !carriedEntity){
                        let best=null,dist=4.4;entities.forEach(e=>{const d=e.pos.distanceTo(player.pos);if(d<dist){dist=d;best=e;}});
                        if(!best){showToast('Подойдите ближе к персонажу!');return;}
                        if(best.netCarriedBy){
                            coShakingEntity=best;
                            if(typeof shakeControls!=='undefined') shakeControls.classList.remove('hidden');
                            if(typeof shakeMinigameHud!=='undefined') shakeMinigameHud.classList.remove('hidden');
                            mpBroadcast({type:'co-shake',netId:best.netId,active:true,mode:shakeMode});
                            showToast('🤝 Взяли с другой стороны! Ходить нельзя, жмите тряску!');
                            return;
                        }
                        mpBroadcast({type:'grab',netId:best.netId});best.netCarriedBy=mp.playerId;
                    } else if(mp.connected && carriedEntity){
                        mpBroadcast({type:'drop',netId:carriedEntity.netId});carriedEntity.netCarriedBy=null;
                        coShakeActive=false; coShakeMode='none';
                    }
                    originalToggleCarryEntity();
                    if(mp.connected && carriedEntity) carriedEntity.netCarriedBy=mp.playerId;
                };
                const offlineBlockChanges = new Map();
                const originalSetBlockData=setBlockData;
                const originalRemoveBlockData=removeBlockData;
                setBlockData=function(x,y,z,type){originalSetBlockData(x,y,z,type);offlineBlockChanges.set(keyOf(x,y,z),type);if(mp.connected)mpBroadcast({type:'world',action:'set',x,y,z,block:type});};
                removeBlockData=function(x,y,z){
                    const prevType = worldMap.get(keyOf(x, y, z));
                    console.warn(`[BREAK] Ломаем блок (${x}, ${y}, ${z}) тип: ${prevType}, worldMap.size: ${worldMap.size}`);
                    originalRemoveBlockData(x,y,z);
                    offlineBlockChanges.set(keyOf(x,y,z),null);
                    // Ленивая генерация подземных блоков только вокруг выкопанного блока
                    [[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]].forEach(([dx, dy, dz]) => {
                        const nx = x + dx, ny = y + dy, nz = z + dz;
                        const nk = keyOf(nx, ny, nz);
                        if (ny >= -27 && ny < getTerrainHeight(nx, nz) && !worldMap.has(nk)) {
                            originalSetBlockData(nx, ny, nz, ny >= getTerrainHeight(nx, nz) - 1 ? 'dirt' : 'stone');
                        }
                    });
                    if(mp.connected)mpBroadcast({type:'world',action:'remove',x,y,z});
                };

                window.unloadGameEngine = () => {
                    if (activeAnimFrameId) {
                        cancelAnimationFrame(activeAnimFrameId);
                        activeAnimFrameId = null;
                    }
                    try {
                        if (typeof mp !== 'undefined' && mp.ws) {
                            mp.ws.onclose = null;
                            mp.ws.close();
                            mp.ws = null;
                            mp.connected = false;
                        }
                    } catch (e) {}
                    worldMap.clear();
                    chunkBlockIndex.clear();
                    generatedChunks.clear();
                    chunkLoadQueue.length = 0;
                    queuedChunks.clear();
                    lastPlayerChunkKey = '';
                    worldReady = false;
                    entities.length = 0;
                    registeredFemaleMeshes.length = 0;
                    if (scene) {
                        scene.children.forEach((child) => {
                            if (child && child.isInstancedMesh && typeof child.dispose === 'function') child.dispose();
                        });
                        while (scene.children.length > 0) scene.remove(scene.children[0]);
                    }
                    if (renderer && renderer.dispose) renderer.dispose();
                    window._gameBooted = false;
                };
                window.resetOfflineWorld = () => {
                    worldMap.clear();
                    chunkBlockIndex.clear();
                    generatedChunks.clear();
                    chunkLoadQueue.length = 0;
                    queuedChunks.clear();
                    lastPlayerChunkKey = '';
                    worldReady = false;
                    Object.keys(instancedGroups).forEach((type) => { removeInstancedMesh(instancedGroups[type]); delete instancedGroups[type]; });
                    chunkInstanceGroups.forEach((chunk) => chunk.meshes.forEach(removeInstancedMesh));
                    chunkInstanceGroups.clear();
                    blockInstanceMap.clear();
                    dynamicBlockMeshes.forEach((mesh) => scene.remove(mesh));
                    dynamicBlockMeshes.clear();
                    if (window._mergedMonitors) window._mergedMonitors.forEach((mesh) => scene.remove(mesh));
                    offlineBlockChanges.clear();
                    player.pos.set(0, 4.5, 0);
                    player.vel.set(0, 0, 0);
                    player.yaw = 0;
                    player.pitch = 0;
                    ensureChunksAround(0, 0);
                    worldDirty = true;
                };
                window.exportOfflineWorldState = () => ({
                    playerPos: [player.pos.x, player.pos.y, player.pos.z],
                    playerYaw: player.yaw,
                    herbBackpack: { herb: herbBackpack.herb, powder: herbBackpack.powder },
                    changes: Array.from(offlineBlockChanges.entries())
                });
                window.importOfflineWorldState = (wData) => {
                    if (!wData) return;
                    window.resetOfflineWorld();
                    if (wData.herbBackpack) {
                        herbBackpack.herb = Math.max(0, wData.herbBackpack.herb | 0);
                        herbBackpack.powder = Math.max(0, wData.herbBackpack.powder | 0);
                        updateHerbBackpack();
                    }
                    if (Array.isArray(wData.changes)) {
                        wData.changes.forEach(([k, v]) => {
                            offlineBlockChanges.set(k, v);
                            if (v === null) {
                                const [x, y, z] = k.split(',').map(Number);
                                worldMap.delete(k);
                                unindexWorldBlock(x, y, z);
                            } else {
                                const [x, y, z] = k.split(',').map(Number);
                                indexWorldBlock(x, y, z, v);
                            }
                        });
                        worldDirty = true;
                    }
                    if (Array.isArray(wData.playerPos) && wData.playerPos.length === 3) {
                        player.pos.set(wData.playerPos[0], wData.playerPos[1], wData.playerPos[2]);
                    }
                    if (typeof wData.playerYaw === 'number') {
                        player.yaw = wData.playerYaw;
                    }
                };
                // =================================================================
                function isSolidBlockAt(x, y, z) {
                    const bx = Math.floor(x + 0.5);
                    const by = Math.floor(y + 0.5);
                    const bz = Math.floor(z + 0.5);
                    const t = worldMap.get(keyOf(bx, by, bz));
                    if (t === 'door' && openDoors.has(keyOf(bx, by, bz))) return false;
                    if (!t && worldMap.get(keyOf(bx, by - 1, bz)) === 'door' && !openDoors.has(keyOf(bx, by - 1, bz))) return true;
                    return !!t && t !== 'snow' && t !== 'torch';
                }

                function checkPlayerCollision(nx, ny, nz) {
                    const hw = 0.28;
                    const heights = [0.05, 0.5, 0.9, 1.65];
                    for (let h of heights) {
                        if (
                            isSolidBlockAt(nx - hw, ny + h, nz - hw) ||
                            isSolidBlockAt(nx + hw, ny + h, nz - hw) ||
                            isSolidBlockAt(nx - hw, ny + h, nz + hw) ||
                            isSolidBlockAt(nx + hw, ny + h, nz + hw)
                        ) {
                            return true;
                        }
                    }
                    return false;
                }

                const fpsDisplay = document.getElementById('fps-display');
                const coordsDisplay = document.getElementById('coords-display');
                let lastTime = performance.now();
                let frames = 0;
                let fpsTimer = 0;

                function poseRightArmToThirdArm(rig, pos01) {
                    if (!rig || !rig.root || !rig.rightArmPivot || !rig.thirdArmPivot || !rig.thirdArmTip) return;
                    rig.thirdArmPivot.visible = true;
                    rig.root.updateMatrixWorld(true);
                    const baseWorld = new THREE.Vector3();
                    const tipWorld = new THREE.Vector3();
                    rig.thirdArmPivot.getWorldPosition(baseWorld);
                    rig.thirdArmTip.getWorldPosition(tipWorld);
                    const t = 0.14 + Math.max(0, Math.min(1, pos01)) * 0.80;
                    const targetWorld = new THREE.Vector3().lerpVectors(baseWorld, tipWorld, t);
                    const rs = new THREE.Vector3();
                    rig.rightArmPivot.getWorldPosition(rs);
                    rig.rightArmPivot.lookAt(targetWorld);
                    rig.rightArmPivot.rotateX(-Math.PI * 0.5);
                    rig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(targetWorld) / 0.50));
                }

                window._deformButtForRig = function (rig, pRig) {
                    if (!rig || !rig.leftButt || !rig.rightButt) return;
                    const has3rd = !!(pRig && pRig.thirdArmPivot && pRig.thirdArmTip && pRig.thirdArmPivot.visible);
                    const bMode = (typeof animeButtDeformMode !== 'undefined' ? animeButtDeformMode : 'dent');
                    let segA = null, segB = null;
                    if (has3rd) {
                        segA = new THREE.Vector3(); pRig.thirdArmPivot.getWorldPosition(segA);
                        segB = new THREE.Vector3(); pRig.thirdArmTip.getWorldPosition(segB);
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
                        const contactR = (typeof buttDeformTrigger !== 'undefined' ? buttDeformTrigger : 0.18);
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
                        rig.updateProportions(animeBustScale, animeWaistScale, 0, 0, animeButtScale);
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
                        const dStr = (typeof buttDeformStrength !== 'undefined' ? buttDeformStrength : 1.0);
                        const dRad = (typeof buttDeformRadius !== 'undefined' ? buttDeformRadius : 0.16);
                        const dWrap = (typeof buttDeformWrap !== 'undefined' ? buttDeformWrap : 1.0);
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

                window._activeShakeModeRef = () => (typeof shakeMode !== 'undefined' ? shakeMode : 'none');
                window._heldRigRef = () => (typeof carriedEntity !== 'undefined' && carriedEntity ? carriedEntity.rig : null);
                window._applyGlbFilterToAll = () => {
                    if (typeof entities === 'undefined' || !Array.isArray(entities)) return;
                    entities.forEach((ent) => {
                        if (ent && ent.rig && ent.rig.isGlb && ent.rig.bodyPivot && typeof window._applyGlbMeshFilter === 'function') {
                            window._applyGlbMeshFilter(ent.rig.bodyPivot);
                        }
                    });
                };
                window._applyGlbSkinColorToAll = (hex) => {
                    if (typeof entities === 'undefined' || !Array.isArray(entities)) return;
                    entities.forEach((ent) => {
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
                window._triggerShakeModeByStudio = (m) => { if (typeof setShakeMode === 'function') setShakeMode(m); };

                function animate(now) {
                    if (window._engineInstanceId !== myEngineId) return;
                    window._activeAnimFrameId = activeAnimFrameId = requestAnimationFrame(animate);
                    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
                    lastTime = now;

                    frames++;
                    fpsTimer += dt;
                    if (mp.connected && now - mp.lastSend > 33) {
                        mp.lastSend = now;
                        const pd={id:mp.playerId,nick:myNick,x:player.pos.x,y:player.pos.y,z:player.pos.z,yaw:player.yaw,step:player.stepPhase,skin:playerSkinConfig,carrying:!!(carriedEntity||coShakingEntity),shaking:shakeMode!=='none',shakePhase,shakeMode,carriedNetId:carriedEntity?carriedEntity.netId:null,thirdArmAngle:playerRig&&playerRig.thirdArmPivot?playerRig.thirdArmPivot.rotation.x:0,thirdArmScaleZ:playerRig&&playerRig.thirdArmPivot?playerRig.thirdArmPivot.scale.z:1,stroking:strokeArmMode&&!safeMode,strokePos:strokeArmPos,thirdArmY:thirdArmOffsetY,thirdArmLen:thirdArmLength};
                        mpBroadcast({type:'player',player:pd});
                        if(carriedEntity){
                            const isShaking = shakeMode !== 'none';
                            const jiggleWave = isShaking ? Math.sin(shakePhase - 0.65) * Math.min(1.4, 0.55 + mgBoostMult * 0.25) : 0;
                            const waistWave = isShaking ? Math.sin(shakePhase - 0.35) * Math.min(1.2, 0.4 + mgBoostMult * 0.2) : 0;
                            mpBroadcast({
                                type:'entitypos',
                                netId:carriedEntity.netId,
                                x:carriedEntity.pos.x,
                                y:carriedEntity.pos.y,
                                z:carriedEntity.pos.z,
                                yaw:carriedEntity.yaw,
                                rotX:carriedEntity.rig.root.rotation.x,
                                rotY:carriedEntity.rig.root.rotation.y,
                                rotZ:carriedEntity.rig.root.rotation.z,
                                jiggleWave,
                                waistWave,
                                bustScale:animeBustScale,
                                waistScale:animeWaistScale
                            });
                        }
                    }
                    if (fpsTimer >= 0.5) {
                        const currentFps = Math.round(frames / fpsTimer);
                        if (fpsDisplay) fpsDisplay.textContent = String(currentFps);
                        frames = 0;
                        fpsTimer = 0;
                        if (coordsDisplay) coordsDisplay.textContent = `${Math.round(player.pos.x)},${Math.round(player.pos.y)},${Math.round(player.pos.z)}`;
                    }

                    if (worldDirty) {
                        if (!worldReady) rebuildWorldInstances();
                        else scheduleBlockSceneRebuild();
                    }

                    // Во время 3-секундной загрузки мира игрок и персонажи заморожены
                    if (window.isWorldLoading) {
                        if (!window._snowBullets) window._snowBullets = [];
                    if (!window._spawnSnowBullet) {
                        window._spawnSnowBullet = () => {
                            const dir = new THREE.Vector3();
                            camera.getWorldDirection(dir).normalize();
                            const origin = camera.position.clone().addScaledVector(dir, 0.9);
                            const geo = new THREE.SphereGeometry(0.16, 10, 8);
                            const mat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
                            const mesh = new THREE.Mesh(geo, mat);
                            mesh.position.copy(origin);
                            scene.add(mesh);
                            window._snowBullets.push({
                                mesh,
                                vel: dir.multiplyScalar(22),
                                life: 3.0
                            });
                        };
                    }
                    if (window._snowBullets.length) {
                        const snowMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 });
                        const snowGeo = new THREE.BoxGeometry(0.95, 0.08, 0.95);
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
                                scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                                continue;
                            }
                            const hitGround = (typeof getBlockData === 'function' && getBlockData(gx, gy, gz)) || p.y <= 0.1;
                            if (hitGround || b.life <= 0) {
                                if (hitGround) {
                                    const patch = new THREE.Mesh(snowGeo, snowMat);
                                    patch.position.set(gx, Math.max(0.05, gy + 1.04), gz);
                                    scene.add(patch);
                                    if (!window._snowPatches) window._snowPatches = [];
                                    window._snowPatches.push(patch);
                                    if (window._snowPatches.length > 140) {
                                        const old = window._snowPatches.shift();
                                        scene.remove(old);
                                    }
                                }
                                scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                            }
                        }
                    }
                    renderer.render(scene, camera);
                        return;
                    }

                    // Движение игрока и динамическая подгрузка чанков открытого мира
                    if (!isEditorOpen && !window._freecam) {
                        if (potionActiveUntil > now) {
                            potionJitterTime += dt;
                            const jitter = Math.sin(potionJitterTime * 7.3) * Math.sin(potionJitterTime * 2.1);
                            player.yaw += jitter * dt * 0.045;
                            potionButtGroup.visible = true;
                            potionEffectElapsed += dt;
                            for (let i = 0; i < potionButts.length; i++) {
                                const b = potionButts[i];
                                const c = b.cfg;
                                c.t += dt;
                                if (c.t < 0) {
                                    b.pair.visible = false;
                                    continue;
                                }
                                if (c.t >= c.dur) {
                                    c.t = -(0.8 + Math.random() * 2.2);
                                    resetPotionButtFlight(b);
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
                                const jig = Math.sin(potionEffectElapsed * 8.5 + i * 1.7) * 0.10;
                                b.pair.position.set(px, py, c.z);
                                b.pair.rotation.set(
                                    c.rx + Math.sin(u * Math.PI * 2) * 0.22,
                                    c.ry + Math.cos(u * Math.PI * 2) * 0.35,
                                    c.rz + Math.sin(potionEffectElapsed * 3.4 + i) * 0.14
                                );
                                b.pair.scale.set(c.s * (1 + jig), c.s * (1 - jig * 0.7), c.s * (1 + jig * 0.5));
                                const lobeWave = Math.sin(potionEffectElapsed * 9.5 + i) * 0.02;
                                b.left.position.y = -0.02 + lobeWave;
                                b.right.position.y = -0.02 - lobeWave;
                            }
                            if (now - lastEffectsHudUpdate > 250) {
                                lastEffectsHudUpdate = now;
                                updateActiveEffectsHud(now);
                            }
                            if (now >= potionNextSoundAt) {
                                potionNextSoundAt = now + 3000 + Math.random() * 3500;
                                playPotionEffectSound();
                            }
                        } else if (potionActiveUntil > 0) {
                            potionActiveUntil = 0;
                            potionNextSoundAt = 0;
                            potionButtGroup.visible = false;
                            potionOverlay?.classList.add('hidden');
                            document.body.classList.remove('potion-active');
                            updateActiveEffectsHud(now);
                            if (!potionToastWasShown) { showToast('Эффект зелья закончился.'); potionToastWasShown = true; }
                        }
                        ensureChunksAround(player.pos.x, player.pos.z);
                        const speed = 5.6;
                        const joy = window.__joyAnalog;
                        let moveF = (joy && (Math.abs(joy.x) > 0.01 || Math.abs(joy.y) > 0.01))
                            ? -joy.y
                            : ((moveState.forward ? 1 : 0) - (moveState.backward ? 1 : 0));
                        let moveR = (joy && (Math.abs(joy.x) > 0.01 || Math.abs(joy.y) > 0.01))
                            ? joy.x
                            : ((moveState.right ? 1 : 0) - (moveState.left ? 1 : 0));
                        const moveLen = Math.hypot(moveF, moveR);
                        if (moveLen > 1) { moveF /= moveLen; moveR /= moveLen; }

                        const sinY = Math.sin(player.yaw);
                        const cosY = Math.cos(player.yaw);
                        const targetVx = (-sinY * moveF + cosY * moveR) * speed;
                        const targetVz = (-cosY * moveF - sinY * moveR) * speed;

                        const isMovingInput = Math.hypot(targetVx, targetVz) > 0.05;
                        const accelRate = isMovingInput ? 14.0 : 12.0;
                        const velAlpha = 1 - Math.exp(-accelRate * dt);
                        player.vel.x += (targetVx - player.vel.x) * velAlpha;
                        player.vel.z += (targetVz - player.vel.z) * velAlpha;
                        let vx = Math.abs(player.vel.x) < 0.01 ? 0 : player.vel.x;
                        let vz = Math.abs(player.vel.z) < 0.01 ? 0 : player.vel.z;

                        if ((carriedEntity && shakeMode !== 'none') || coShakingEntity) {
                            vx = 0;
                            vz = 0;
                            player.vel.set(0, 0, 0);
                        }

                        if (coShakingEntity) {
                            if (shakeMode !== 'none') {
                                shakePhase += dt * 13.5 * shakeSpeedMult * mgBoostMult;
                            }
                            const carrierRec = mp.remotes.get(coShakingEntity.netCarriedBy);
                            if (carrierRec && carrierRec.data) {
                                const c = carrierRec.data;
                                const dx = coShakingEntity.pos.x - c.x;
                                const dz = coShakingEntity.pos.z - c.z;
                                const len = Math.hypot(dx, dz) || 1;
                                player.pos.x = coShakingEntity.pos.x + (dx / len) * 0.92;
                                player.pos.z = coShakingEntity.pos.z + (dz / len) * 0.92;
                                player.pos.y = c.y;
                                player.yaw = c.yaw + Math.PI;
                            }
                            if (mp.connected && now - mp.lastSend > 80) {
                                mpBroadcast({ type: 'co-shake', netId: coShakingEntity.netId, active: true, mode: shakeMode });
                            }
                        }

                        if (!checkPlayerCollision(player.pos.x + vx * dt, player.pos.y, player.pos.z)) {
                            player.pos.x += vx * dt;
                        } else if (!checkPlayerCollision(player.pos.x + vx * dt, player.pos.y + 1.05, player.pos.z)) {
                            // Автошаг на холмы высотой 1 блок в открытом мире
                            player.pos.x += vx * dt;
                            player.pos.y += 1.02;
                        }
                        if (!checkPlayerCollision(player.pos.x, player.pos.y, player.pos.z + vz * dt)) {
                            player.pos.z += vz * dt;
                        } else if (!checkPlayerCollision(player.pos.x, player.pos.y + 1.05, player.pos.z + vz * dt)) {
                            player.pos.z += vz * dt;
                            player.pos.y += 1.02;
                        }

                        player.pos.x = Math.max(-WORLD_HALF + 2, Math.min(WORLD_HALF - 2, player.pos.x));
                        player.pos.z = Math.max(-WORLD_HALF + 2, Math.min(WORLD_HALF - 2, player.pos.z));

                        if (Math.hypot(vx, vz) > 0.1) {
                            player.stepPhase += dt * 9.5;
                        } else {
                            player.stepPhase = 0;
                        }

                        if (autoJump && player.onGround && (vx !== 0 || vz !== 0)) {
                            const blockedAhead = checkPlayerCollision(player.pos.x + vx * dt, player.pos.y, player.pos.z + vz * dt);
                            const clearAbove = !checkPlayerCollision(player.pos.x + vx * dt, player.pos.y + 1.05, player.pos.z + vz * dt);
                            if (blockedAhead && clearAbove) {
                                player.vel.y = 7.4;
                                player.onGround = false;
                            }
                        }
                        if (window._flyMode) {
                            player.vel.y = moveState.jump ? 7.0 : (window._shiftHeld ? -7.0 : 0);
                            player.pos.y += player.vel.y * dt;
                            player.onGround = false;
                        } else {
                            if (moveState.jump && player.onGround) {
                                player.vel.y = 7.4;
                                player.onGround = false;
                            }

                            player.vel.y -= 20.0 * dt;
                            const ny = player.pos.y + player.vel.y * dt;
                            if (checkPlayerCollision(player.pos.x, ny, player.pos.z)) {
                                if (player.vel.y < 0) player.onGround = true;
                                player.vel.y = 0;
                            } else {
                                player.pos.y = ny;
                                player.onGround = false;
                            }
                        }
                        if (player.pos.y < -35) {
                            player.pos.y = 5.0;
                            player.vel.y = 0;
                            player.onGround = true;
                        }
                        let hasRoof = false;
                        for (let ry = 2; ry <= 12; ry++) {
                            if (isSolidBlockAt(player.pos.x, player.pos.y + ry, player.pos.z)) { hasRoof = true; break; }
                        }
                        let nearLight = false;
                        if (hasRoof) {
                            const px = Math.round(player.pos.x), py = Math.round(player.pos.y), pz = Math.round(player.pos.z);
                            for (let dx = -5; dx <= 5 && !nearLight; dx++) {
                                for (let dy = -3; dy <= 4 && !nearLight; dy++) {
                                    for (let dz = -5; dz <= 5; dz++) {
                                        const bt = worldMap.get(keyOf(px + dx, py + dy, pz + dz));
                                        if (bt === 'torch' || bt === 'lamp') { nearLight = true; break; }
                                    }
                                }
                            }
                        }
                        const targetAmb = (hasRoof && !nearLight) ? 0.10 : 0.18;
                        const targetDir = (hasRoof && !nearLight) ? 0.12 : 1.05;
                        ambientLight.intensity += (targetAmb - ambientLight.intensity) * Math.min(1, dt * 6);
                        dirLight.intensity += (targetDir - dirLight.intensity) * Math.min(1, dt * 6);
                        if (dirLight.castShadow && dirLight.target && player && player.pos) {
                            dirLight.target.position.set(player.pos.x, player.pos.y, player.pos.z);
                            dirLight.position.set(player.pos.x + 16, player.pos.y + 28, player.pos.z + 12);
                        }
                    }

                    // Анимация игрока (включая движения рук при тряске персонажа/овечки)
                    if (playerRig) {
                        playerRig.root.position.copy(player.pos);
                        playerRig.root.rotation.y = isEditorOpen ? editorPreviewYaw : (player.yaw + Math.PI);

                        const legSwing = Math.sin(player.stepPhase) * 0.55;
                        playerRig.leftLegPivot.rotation.x = legSwing;
                        playerRig.rightLegPivot.rotation.x = -legSwing;

                        if (carriedEntity && !isEditorOpen) {
                            const tgtA = carriedEntity.rig && (carriedEntity.rig.leftArmTrigger || carriedEntity.rig.leftHand);
                            const tgtB = carriedEntity.rig && (carriedEntity.rig.rightArmTrigger || carriedEntity.rig.rightHand);
                            if (tgtA && tgtB && playerRig.leftArmPivot.parent && playerRig.rightArmPivot.parent) {
                                carriedEntity.rig.root.updateMatrixWorld(true);
                                playerRig.root.updateMatrixWorld(true);
                                const _wA = new THREE.Vector3(), _wB = new THREE.Vector3();
                                tgtA.getWorldPosition(_wA);
                                tgtB.getWorldPosition(_wB);
                                const _lParent = playerRig.leftArmPivot.parent;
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
                                aimArm(playerRig.leftArmPivot, targetForLeft);
                                aimArm(playerRig.rightArmPivot, targetForRight);
                            } else if (shakeMode !== 'none') {
                                const wave = Math.sin(shakePhase);
                                if (shakeMode === 'fb') {
                                    playerRig.leftArmPivot.rotation.set(-1.32 - wave * 0.38, 0, -0.14);
                                    playerRig.rightArmPivot.rotation.set(-1.32 - wave * 0.38, 0, 0.14);
                                } else {
                                    playerRig.leftArmPivot.rotation.set(-1.36 + wave * 0.34, 0, -0.14);
                                    playerRig.rightArmPivot.rotation.set(-1.36 + wave * 0.34, 0, 0.14);
                                }
                                playerRig.leftArmPivot.scale.y = 1;
                                playerRig.rightArmPivot.scale.y = 1;
                            } else {
                                playerRig.leftArmPivot.rotation.set(-1.15, 0, -0.12);
                                playerRig.rightArmPivot.rotation.set(-1.15, 0, 0.12);
                                playerRig.leftArmPivot.scale.y = 1;
                                playerRig.rightArmPivot.scale.y = 1;
                            }
                        } else {
                            playerRig.leftArmPivot.rotation.z = 0;
                            playerRig.rightArmPivot.rotation.z = 0;
                            if (carriedEntity || coShakingEntity) {
                                playerRig.leftArmPivot.rotation.set(-0.85, 0, -0.14);
                                playerRig.rightArmPivot.rotation.set(-0.85, 0, 0.14);
                            } else {
                                playerRig.leftArmPivot.scale.y = 1;
                                playerRig.rightArmPivot.scale.y = 1;
                                if (armSwingTimer > 0) {
                                    armSwingTimer -= dt;
                                    playerRig.leftArmPivot.rotation.x = -1.2 * Math.sin((armSwingTimer / 0.24) * Math.PI);
                                } else {
                                    playerRig.leftArmPivot.rotation.x = -legSwing * 0.45 - 0.15;
                                }
                                playerRig.rightArmPivot.rotation.x = legSwing * 0.45;
                            }
                        }
                    }

                    // Прогулка овечек и аниме-персонажей по рельефу открытого мира
                    for (let i = 0; i < entities.length; i++) {
                        const ent = entities[i];
                        if (ent.kind === 'anime' && ent.rig && ent.rig.root) {
                            const isHeldEnt = (ent === carriedEntity || ent === coShakingEntity);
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
                        if (debugLevitate && ent.kind === 'anime' && ent !== carriedEntity) {
                            const baseG = getSurfaceY(ent.pos.x, ent.pos.z);
                            ent.pos.y = baseG + debugLiftY;
                            ent.yaw += dt * debugSpinSpeed;
                            ent.rig.root.rotation.order = 'YXZ';
                            ent.rig.root.rotation.set((debugRotX * Math.PI) / 180, ent.yaw + (debugRotY * Math.PI) / 180, (debugRotZ * Math.PI) / 180);
                            continue;
                        }
                        if (ent.rig && ent.rig.catTailPivot) {
                            ent.rig.catTailPivot.rotation.y = Math.sin(now * 0.005 + i) * 0.35;
                        }
                        if (ent === carriedEntity || ent.netCarriedBy || mp.connected) continue;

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
                            const targetY = getSurfaceY(nx, nz);
                            if (Math.abs(nx) < WORLD_HALF - 3 && Math.abs(nz) < WORLD_HALF - 3 && Math.abs(targetY - ent.pos.y) <= 1.2) {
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
                    if (carriedEntity) {
                        const forwardVec = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
                        let shakeOffsetZ = 0;
                        let shakeOffsetY = 0;

                        const effectiveShakeMode = shakeMode !== 'none' ? shakeMode : (coShakeActive ? coShakeMode : 'none');
                        const shakeDirSign = (shakeMode === 'none' && coShakeActive && coShakeMode !== 'none') ? -1 : 1;
                        if (typeof heldBlockMesh !== 'undefined' && heldBlockMesh) {
                            if (effectiveShakeMode !== 'none' || climaxState.active) heldBlockMesh.visible = false;
                        }
                        if (climaxState.active) {
                            climaxState.timer += dt;
                            if (climaxState.timer < 1.8) {
                                const burst = Math.sin(climaxState.timer * 14) > 0 ? 2.2 : 0.22;
                                shakePhase += dt * 13.5 * shakeSpeedMult * burst;
                                if (effectiveShakeMode === 'fb') shakeOffsetZ = Math.sin(shakePhase) * 0.26 * shakeDirSign;
                                else shakeOffsetY = Math.sin(shakePhase) * 0.24 * shakeDirSign;
                            } else if (climaxState.timer < 4.0) {
                                shakeOffsetZ = -0.15;
                                shakeOffsetY = 0;
                                climaxState.confettiTimer -= dt;
                                if (climaxState.confettiTimer <= 0) {
                                    climaxState.confettiTimer = 0.35;
                                    spawnConfettiBurst(22);
                                }
                            } else {
                                const targetGirl = carriedEntity;
                                climaxState.active = false;
                                climaxState.timer = 0;
                                shakeDuration = 0;
                                setShakeMode('none');
                                if (carriedEntity) toggleCarryEntity();
                                if (targetGirl && targetGirl.kind === 'anime' && targetGirl.rig && targetGirl.rig.bellyMesh) {
                                    targetGirl.rig.bellyMesh.visible = true;
                                    setTimeout(() => {
                                        if (targetGirl.rig && targetGirl.rig.bellyMesh) targetGirl.rig.bellyMesh.visible = false;
                                        const mini = spawnAnimeCharacter(targetGirl.presetKey, targetGirl.pos.x + 1.0, targetGirl.pos.z + 1.0);
                                        if (mini && mini.rig && mini.rig.root) {
                                            mini.rig.root.scale.set(0.45, 0.45, 0.45);
                                            mini.netId = 'spawn-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
                                            if (typeof THREE.Sprite === 'function' && typeof THREE.SpriteMaterial === 'function') {
                                                const c = document.createElement('canvas'); c.width = 320; c.height = 64;
                                                const drawChildNick = () => {
                                                    const ctx = c.getContext('2d');
                                                    ctx.clearRect(0, 0, 320, 64);
                                                    ctx.fillStyle = 'rgba(15,23,42,0.75)'; ctx.fillRect(0, 12, 320, 40);
                                                    ctx.fillStyle = '#fde047'; ctx.font = 'bold 22px Inter, sans-serif'; ctx.textAlign = 'center';
                                                    ctx.fillText(`Ребенок: ${myNick}`, 160, 40);
                                                };
                                                drawChildNick();
                                                const tex = new THREE.CanvasTexture(c);
                                                const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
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
                            const coBoost = (shakeMode !== 'none' && coShakeActive && coShakeMode !== 'none') ? 1.35 : 1.0;
                            const totalSpeed = 13.5 * shakeSpeedMult * mgBoostMult * coBoost;
                            shakePhase += dt * totalSpeed;
                            shakeDuration += dt * mgBoostMult * coBoost * 0.5;

                            const shakeCycle = Math.floor((shakePhase + Math.PI * 0.5) / (Math.PI * 2));
                            if (shakeCycle !== window._lastShakeSoundCycle) {
                                window._lastShakeSoundCycle = shakeCycle;
                                playRandomShakeAudio();
                            }
                            const _stCfg = (typeof window._getStudioModeCfg === 'function') ? window._getStudioModeCfg(effectiveShakeMode) : null;
                            const _stKind = (_stCfg && _stCfg.kind && _stCfg.kind !== 'default') ? _stCfg.kind : effectiveShakeMode;
                            const _stAmp = (_stCfg && typeof _stCfg.amp === 'number') ? _stCfg.amp : 0.22;
                            if (_stKind === 'circle') {
                                shakeOffsetZ = Math.cos(shakePhase) * _stAmp * shakeDirSign;
                                shakeOffsetY = Math.sin(shakePhase) * _stAmp * 0.85 * shakeDirSign;
                            } else if (_stKind === 'bounce') {
                                shakeOffsetY = Math.abs(Math.sin(shakePhase)) * _stAmp * 1.15 * shakeDirSign;
                                shakeOffsetZ = Math.sin(shakePhase) * _stAmp * 0.25 * shakeDirSign;
                            } else if (_stKind === 'fb') {
                                shakeOffsetZ = Math.sin(shakePhase) * (_stCfg && _stCfg.kind !== 'default' ? _stAmp : 0.24) * shakeDirSign;
                                if (carriedEntity && carriedEntity.rig) {
                                    if (carriedEntity.rig.leftArmPivot) carriedEntity.rig.leftArmPivot.rotation.set(-0.15, 0, -0.18);
                                    if (carriedEntity.rig.rightArmPivot) carriedEntity.rig.rightArmPivot.rotation.set(-0.15, 0, 0.18);
                                }
                            } else if (_stKind === 'ud' || _stKind === 'ud2') {
                                shakeOffsetY = Math.sin(shakePhase) * (_stCfg && _stCfg.kind !== 'default' ? _stAmp : 0.22) * shakeDirSign;
                                if (playerRig && playerRig.thirdArmPivot) {
                                    let targetDeg = thirdArmUdAngleDeg;
                                    // In H (ud) mode, stretch a trigger from chest to butt so the 3rd arm leans at -70°
                                    // and smoothly deflects back to slide along the body surface.
                                    if ((effectiveShakeMode === 'ud' || effectiveShakeMode === 'ud2') && carriedEntity && carriedEntity.rig && playerRig.thirdArmTip) {
                                        const cr = carriedEntity.rig;
                                        const pL = new THREE.Vector3(), pR = new THREE.Vector3();
                                        const chestPt = new THREE.Vector3(), buttPt = new THREE.Vector3();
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
                                            const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
                                            const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
                                            const isUdTrigAsuna = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka|Ичиносе Асуна|Вильгельмина|Далви|Синдерелла|Какудате Карин|Асуна \(форма\)|Сирена|Эксия|Хаясэ Юка/i.test(carriedEntity.presetKey || (carriedEntity.config && carriedEntity.config.glbUrl) || carriedEntity.name || '');
                                            const curUdOffY = isUdTrigAsuna ? (effectiveShakeMode === 'ud2' ? -0.09 : 0.41) : udTriggerOffY;
                                            const curUdOffZ = isUdTrigAsuna ? -0.24 : udTriggerOffZ;
                                            const curUdRad = isUdTrigAsuna ? 0.20 : (udTriggerRadius || 0.24);
                                            const curUdAng = isUdTrigAsuna ? -34 : udTriggerAngleDeg;
                                            chestPt.y += curUdOffY;
                                            buttPt.y += curUdOffY;
                                            chestPt.addScaledVector(fwd, curUdOffZ);
                                            buttPt.addScaledVector(fwd, curUdOffZ);
                                            if (curUdAng) {
                                                const midRot = new THREE.Vector3().addVectors(chestPt, buttPt).multiplyScalar(0.5);
                                                const qRot = new THREE.Quaternion().setFromAxisAngle(right, (curUdAng * Math.PI) / 180);
                                                chestPt.sub(midRot).applyQuaternion(qRot).add(midRot);
                                                buttPt.sub(midRot).applyQuaternion(qRot).add(midRot);
                                            }
                                            const triggerR = Math.max(0.05, curUdRad);
                                            // Closest distance between 3rd arm shaft [a, b] and chest-to-butt trigger [c, d]
                                            const a = new THREE.Vector3(); playerRig.thirdArmPivot.getWorldPosition(a);
                                            const b = new THREE.Vector3(); playerRig.thirdArmTip.getWorldPosition(b);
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
                                            const aCur = new THREE.Vector3(), bCur = new THREE.Vector3(), abCur = new THREE.Vector3();
                                            const tmpPt = new THREE.Vector3(), tmpAp = new THREE.Vector3(), tmpCl = new THREE.Vector3();
                                            const denomCd = cd.lengthSq() || 1;
                                            const evalDistAtDeg = (deg) => {
                                                playerRig.thirdArmPivot.rotation.x = (deg * Math.PI) / 180;
                                                playerRig.thirdArmPivot.updateMatrixWorld(true);
                                                playerRig.thirdArmPivot.getWorldPosition(aCur);
                                                playerRig.thirdArmTip.getWorldPosition(bCur);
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
                                                const tg = new THREE.CylinderGeometry(1, 1, 1, 16, 1, false);
                                                const tm = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.30, depthTest: false, wireframe: false });
                                                window._udTriggerMesh = new THREE.Mesh(tg, tm);
                                                window._udTriggerMesh.renderOrder = 998;
                                                scene.add(window._udTriggerMesh);
                                            }
                                            window._udTriggerMesh.visible = !!udTriggerVisible;
                                            if (udTriggerVisible) {
                                                const mid = new THREE.Vector3().addVectors(chestPt, buttPt).multiplyScalar(0.5);
                                                window._udTriggerMesh.position.copy(mid);
                                                window._udTriggerMesh.scale.set(triggerR, segLen, triggerR);
                                                const dir = cd.clone().normalize();
                                                window._udTriggerMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
                                                window._udTriggerMesh.material.color.setHex(isTouching ? 0xff4d94 : 0x00e5ff);
                                            }
                                        } else if (window._udTriggerMesh) {
                                            window._udTriggerMesh.visible = false;
                                        }
                                        if (window._udSlideAngleDeg === undefined) window._udSlideAngleDeg = -70;
                                        playerRig.thirdArmPivot.rotation.x = (window._udSlideAngleDeg * Math.PI) / 180;
                                    } else {
                                        if (window._udTriggerMesh) window._udTriggerMesh.visible = false;
                                        playerRig.thirdArmPivot.rotation.x = (targetDeg * Math.PI) / 180;
                                        // In J (ud2) mode ONLY: shrink the 3rd arm when it hits the butt trigger so it doesn't poke through
                                        if (effectiveShakeMode === 'ud2' && carriedEntity && carriedEntity.rig && carriedEntity.rig.leftButt && carriedEntity.rig.rightButt && playerRig.thirdArmMesh && playerRig.thirdArmTip) {
                                            const bL = new THREE.Vector3(); carriedEntity.rig.leftButt.getWorldPosition(bL);
                                            const bR = new THREE.Vector3(); carriedEntity.rig.rightButt.getWorldPosition(bR);
                                            const buttMid = new THREE.Vector3().addVectors(bL, bR).multiplyScalar(0.5);
                                            const base3 = new THREE.Vector3(); playerRig.thirdArmPivot.getWorldPosition(base3);
                                            const distButt = base3.distanceTo(buttMid);
                                            const baseLen = Math.max(0.4, thirdArmLength || 1.0);
                                            // Trigger sits slightly deeper inside the butt (+0.07)
                                            const clampedLen = Math.max(0.22, Math.min(baseLen, (distButt + 0.07) / 0.56));
                                            playerRig.thirdArmMesh.scale.set(1, clampedLen, 1);
                                            playerRig.thirdArmMesh.position.set(0, 0, 0.28 * clampedLen);
                                            playerRig.thirdArmTip.position.set(0, 0, 0.56 * clampedLen);
                                            // Hide the tip sphere while tucked inside, show it again when pulled out
                                            playerRig.thirdArmTip.visible = clampedLen >= baseLen - 0.015;
                                        }
                                    }
                                }
                            }

                            if (effectiveShakeMode === 'ud2' && carriedEntity && carriedEntity.rig) {
                                const t = Math.min(1, shakeDuration / 0.8);
                                const armAng = 0.35 - t * 1.75 + Math.sin(shakePhase) * 0.25;
                                if (carriedEntity.rig.leftArmPivot) carriedEntity.rig.leftArmPivot.rotation.x = armAng;
                                if (carriedEntity.rig.rightArmPivot) carriedEntity.rig.rightArmPivot.rotation.x = armAng;
                            }
                            if (carriedEntity && carriedEntity.rig && carriedEntity.rig.headGroup) {
                                carriedEntity.rig.headGroup.children.forEach((ch) => {
                                    if (ch.name === 'pupil' || ch.position.z > 0.22) {
                                        if (ch._baseY === undefined) ch._baseY = ch.position.y;
                                        ch.position.y = ch._baseY + 0.015;
                                    }
                                });
                            }
                            // Инерционная физика/анимация груди и талии с запаздыванием фазы
                            if (carriedEntity.rig && carriedEntity.rig.updateProportions) {
                                const jiggleWave = Math.sin(shakePhase - 0.65) * Math.min(1.4, 0.55 + mgBoostMult * 0.25);
                                const waistWave = Math.sin(shakePhase - 0.35) * Math.min(1.2, 0.4 + mgBoostMult * 0.2);
                                carriedEntity.rig.updateProportions(animeBustScale, animeWaistScale, jiggleWave, waistWave, typeof animeButtScale !== 'undefined' ? animeButtScale : 1);
                            }

                            mgCursorPos += mgCursorDir * dt * 88;
                            if (mgCursorPos >= 96) { mgCursorPos = 96; mgCursorDir = -1; }
                            if (mgCursorPos <= 4) { mgCursorPos = 4; mgCursorDir = 1; }
                            mgCursorEl.style.left = `${mgCursorPos}%`;

                            if (mgBoostMult >= 2.5 && !climaxState.active) {
                                climaxState.active = true;
                                climaxState.timer = 0;
                                climaxState.confettiTimer = 0;
                                spawnConfettiBurst(24);
                                triggerCharacterShout();
                            }
                            const pct = Math.min(100, Math.round((shakeDuration / 3.2) * 100));
                            shakeProgressBar.style.width = `${pct}%`;
                            shakeProgressPct.textContent = `${pct}%`;

                            if (shakeDuration >= 3.2) {
                                shakeDuration = 0;
                                spawnConfettiBurst(18);
                                playRandomShakeAudio();
                                triggerCharacterShout();
                                if (typeof window.chargeSnowBlaster === 'function') window.chargeSnowBlaster();
                            }
                        } else {
                            shakeProgressBar.style.width = '0%';
                            shakeProgressPct.textContent = '0%';
                            if (carriedEntity.rig && carriedEntity.rig.updateProportions) {
                                carriedEntity.rig.updateProportions(animeBustScale, animeWaistScale, 0, 0);
                            }
                        }

                        const _heldIdent = String(carriedEntity.presetKey || (carriedEntity.config && carriedEntity.config.glbUrl) || carriedEntity.name || '');
                        const _heldGlbKeys = ['ichinose_asuna','wilhelmina','dalvi','cinderella','kakudate_karin','asuna_school','siren','exia','hayase_yuuka','prinz_eugen','nieko','custom_girl'];
                        let _glbKey = carriedEntity.presetKey || '';
                        if (!_heldGlbKeys.includes(_glbKey)) {
                            _glbKey = _heldGlbKeys.find((k) => _heldIdent.toLowerCase().includes(k)) || '';
                        }
                        const _modeKey = effectiveShakeMode === 'ud' ? 'ud' : (effectiveShakeMode === 'ud2' ? 'ud2' : 'fb');
                        const _customGlbOff = (_glbKey && window._glbCharOffsets && window._glbCharOffsets[_glbKey] && window._glbCharOffsets[_glbKey][_modeKey]) || null;
                        const isHeldAsunaPos = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka|Ичиносе Асуна|Вильгельмина|Далви|Синдерелла|Какудате Карин|Асуна \(форма\)|Сирена|Эксия|Хаясэ Юка/i.test(_heldIdent);
                        let asunaOffY = heldOffsetY;
                        let asunaOffZ = heldOffsetZ;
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
                        } else if (!carriedEntity.rig || !carriedEntity.rig.isGlb) {
                            asunaOffY = -0.35;
                            asunaOffZ = 0.10;
                        }
                        const baseDist = (carriedEntity.rig && carriedEntity.rig.isGlb ? -1.20 : 0.86) + asunaOffZ + shakeOffsetZ;
                        const baseHeight = player.pos.y + 0.52 + asunaOffY + shakeOffsetY;
                        carriedEntity.pos.set(
                            player.pos.x + forwardVec.x * baseDist,
                            baseHeight,
                            player.pos.z + forwardVec.z * baseDist
                        );

                        carriedEntity.rig.root.rotation.order = 'YXZ';
                        carriedEntity.rig.root.rotation.set(
                            heldRotDegX * Math.PI / 180,
                            player.yaw + Math.PI + (heldRotDegY * Math.PI / 180),
                            heldRotDegZ * Math.PI / 180
                        );
                        if (carriedEntity.kind === 'anime' && carriedEntity.rig && carriedEntity.rig.root) {
                            const isHeldAsuna = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka|Ичиносе Асуна|Вильгельмина|Далви|Синдерелла|Какудате Карин|Асуна \(форма\)|Сирена|Эксия|Хаясэ Юка/i.test(carriedEntity.presetKey || (carriedEntity.config && carriedEntity.config.glbUrl) || carriedEntity.name || '');
                            const finalHeldScale = isHeldAsuna
                                ? (typeof window._girlHeldScale === 'number' ? window._girlHeldScale : 0.30)
                                : heldGirlScale;
                            carriedEntity.rig.root.scale.setScalar(finalHeldScale);
                            if (typeof window._deformButtForRig === 'function') {
                                window._deformButtForRig(carriedEntity.rig, playerRig);
                            }
                            if (effectiveShakeMode !== 'ud' && effectiveShakeMode !== 'ud2' && playerRig && playerRig.leftArmPivot && playerRig.rightArmPivot) {
                                const trigA = carriedEntity.rig.leftArmTrigger || carriedEntity.rig.leftHand;
                                const trigB = carriedEntity.rig.rightArmTrigger || carriedEntity.rig.rightHand;
                                if (trigA && trigB) {
                                    carriedEntity.rig.root.updateMatrixWorld(true);
                                    playerRig.root.updateMatrixWorld(true);
                                    const wA = new THREE.Vector3(); trigA.getWorldPosition(wA);
                                    const wB = new THREE.Vector3(); trigB.getWorldPosition(wB);
                                    const pParent = playerRig.leftArmPivot.parent;
                                    const lA = pParent ? pParent.worldToLocal(wA.clone()) : wA;
                                    const lB = pParent ? pParent.worldToLocal(wB.clone()) : wB;
                                    const lh = lA.x >= lB.x ? wA : wB;
                                    const rh = lA.x >= lB.x ? wB : wA;
                                    const ls = new THREE.Vector3(); playerRig.leftArmPivot.getWorldPosition(ls);
                                    const rs = new THREE.Vector3(); playerRig.rightArmPivot.getWorldPosition(rs);
                                    if (!(patTimer > 0 && patSide === 'left')) {
                                        playerRig.leftArmPivot.lookAt(lh);
                                        playerRig.leftArmPivot.rotateX(-Math.PI * 0.5);
                                        playerRig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(lh) / 0.50));
                                    }
                                    if (!(patTimer > 0 && patSide === 'right')) {
                                        playerRig.rightArmPivot.lookAt(rh);
                                        playerRig.rightArmPivot.rotateX(-Math.PI * 0.5);
                                        playerRig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(rh) / 0.50));
                                    }
                                } else if (effectiveShakeMode === 'fb' && carriedEntity.rig.leftArmPivot && carriedEntity.rig.rightArmPivot) {
                                    // Ноги как у овцы на земле, руки отведены назад чтобы игрок мог их держать
                                    if (carriedEntity.rig.leftLegPivot) carriedEntity.rig.leftLegPivot.rotation.set(-Math.PI * 0.5, 0, -0.08);
                                    if (carriedEntity.rig.rightLegPivot) carriedEntity.rig.rightLegPivot.rotation.set(-Math.PI * 0.5, 0, 0.08);
                                    carriedEntity.rig.leftArmPivot.rotation.set(0.75, 0, -0.18);
                                    carriedEntity.rig.rightArmPivot.rotation.set(0.75, 0, 0.18);
                                    const lh = new THREE.Vector3(0, -0.45, 0).applyMatrix4(carriedEntity.rig.leftArmPivot.matrixWorld);
                                    const rh = new THREE.Vector3(0, -0.45, 0).applyMatrix4(carriedEntity.rig.rightArmPivot.matrixWorld);
                                    const ls = new THREE.Vector3(); playerRig.leftArmPivot.getWorldPosition(ls);
                                    const rs = new THREE.Vector3(); playerRig.rightArmPivot.getWorldPosition(rs);
                                    if (!(patTimer > 0 && patSide === 'left')) {
                                        playerRig.leftArmPivot.lookAt(lh);
                                        playerRig.leftArmPivot.rotateX(-Math.PI * 0.5);
                                        playerRig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(lh) / 0.50));
                                    }
                                    if (!(patTimer > 0 && patSide === 'right')) {
                                        playerRig.rightArmPivot.lookAt(rh);
                                        playerRig.rightArmPivot.rotateX(-Math.PI * 0.5);
                                        playerRig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(rh) / 0.50));
                                    }
                                } else {
                                    playerRig.leftArmPivot.scale.y = 1;
                                    playerRig.rightArmPivot.scale.y = 1;
                                    playerRig.leftArmPivot.rotation.set(-0.85, 0, -0.14);
                                    playerRig.rightArmPivot.rotation.set(-0.85, 0, 0.14);
                                }
                                if (effectiveShakeMode === 'fb' && patTimer > 0) {
                                    patTimer -= dt;
                                }
                            } else if (effectiveShakeMode === 'ud' && playerRig && playerRig.leftArmPivot && playerRig.rightArmPivot && carriedEntity.rig.leftButt && carriedEntity.rig.rightButt) {
                                // Hold her gently by the sides of her waist/torso
                                const lb = new THREE.Vector3(); carriedEntity.rig.leftButt.getWorldPosition(lb);
                                const rb = new THREE.Vector3(); carriedEntity.rig.rightButt.getWorldPosition(rb);
                                const waistMid = new THREE.Vector3().addVectors(lb, rb).multiplyScalar(0.5);
                                if (carriedEntity.rig.leftBreast && carriedEntity.rig.rightBreast) {
                                    const bL = new THREE.Vector3(); carriedEntity.rig.leftBreast.getWorldPosition(bL);
                                    const bR = new THREE.Vector3(); carriedEntity.rig.rightBreast.getWorldPosition(bR);
                                    const chestMid = new THREE.Vector3().addVectors(bL, bR).multiplyScalar(0.5);
                                    waistMid.lerp(chestMid, 0.42);
                                }
                                const pRight = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
                                const tgtL = waistMid.clone().addScaledVector(pRight, -0.22);
                                const tgtR = waistMid.clone().addScaledVector(pRight, 0.22);
                                const ls = new THREE.Vector3(); playerRig.leftArmPivot.getWorldPosition(ls);
                                const rs = new THREE.Vector3(); playerRig.rightArmPivot.getWorldPosition(rs);
                                if (!(patTimer > 0 && patSide === 'left')) {
                                    playerRig.leftArmPivot.lookAt(tgtL);
                                    playerRig.leftArmPivot.rotateX(-Math.PI * 0.5);
                                    playerRig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(tgtL) / 0.50));
                                }
                                if (!(patTimer > 0 && patSide === 'right')) {
                                    playerRig.rightArmPivot.lookAt(tgtR);
                                    playerRig.rightArmPivot.rotateX(-Math.PI * 0.5);
                                    playerRig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(tgtR) / 0.50));
                                }
                            } else if (effectiveShakeMode === 'ud2' && playerRig && playerRig.leftArmPivot && playerRig.rightArmPivot && carriedEntity.rig.leftButt && carriedEntity.rig.rightButt) {
                                const lb = new THREE.Vector3(); carriedEntity.rig.leftButt.getWorldPosition(lb);
                                const rb = new THREE.Vector3(); carriedEntity.rig.rightButt.getWorldPosition(rb);
                                const ls = new THREE.Vector3(); playerRig.leftArmPivot.getWorldPosition(ls);
                                const rs = new THREE.Vector3(); playerRig.rightArmPivot.getWorldPosition(rs);
                                if (!(patTimer > 0 && patSide === 'left')) {
                                    playerRig.leftArmPivot.lookAt(rb);
                                    playerRig.leftArmPivot.rotateX(-Math.PI * 0.5);
                                    playerRig.leftArmPivot.scale.y = Math.min(3.5, Math.max(0.5, ls.distanceTo(rb) / 0.50));
                                }
                                if (!(patTimer > 0 && patSide === 'right')) {
                                    playerRig.rightArmPivot.lookAt(lb);
                                    playerRig.rightArmPivot.rotateX(-Math.PI * 0.5);
                                    playerRig.rightArmPivot.scale.y = Math.min(3.5, Math.max(0.5, rs.distanceTo(lb) / 0.50));
                                }
                            }
                            if (patTimer > 0 && playerRig) {
                                if (effectiveShakeMode !== 'fb') patTimer -= dt;
                                const prog = 1 - Math.max(0, patTimer / 0.24);
                                // Немного вперёд и вбок (0..0.40), затем удар внутрь к центру (0.40..1.0)
                                const swing = -0.55 - prog * 0.30;
                                const sideSign = patSide === 'left' ? 1 : -1;
                                const sideSwing = prog < 0.40
                                    ? sideSign * (prog / 0.40) * 0.65
                                    : sideSign * (1 - (prog - 0.40) / 0.60) * 0.65;
                                const patPivot = patSide === 'left' ? playerRig.leftArmPivot : playerRig.rightArmPivot;
                                if (patPivot) {
                                    patPivot.scale.y = 1.0;
                                    patPivot.rotation.set(swing, 0, sideSwing);
                                }
                                if (prog >= 0.80) {
                                    if (!patHitPlayed) {
                                        patHitPlayed = true;
                                        cheekJiggleTimer = 0.75;
                                        cheekJiggleSide = patSide;
                                        playPatSound();
                                    }
                                }
                            }
                            if (cheekJiggleTimer > 0 && carriedEntity && carriedEntity.rig) {
                                cheekJiggleTimer = Math.max(0, cheekJiggleTimer - dt);
                                const elap = 0.75 - cheekJiggleTimer;
                                const wave = Math.exp(-elap * 4.5) * Math.sin(elap * 28) * 0.45;
                                const cheek = cheekJiggleSide === 'left' ? carriedEntity.rig.leftButt : carriedEntity.rig.rightButt;
                                if (cheek) {
                                    cheek.scale.set(animeButtScale * (1 + wave * 0.22), animeButtScale * (1 - wave * 0.35), animeButtScale * (1 + wave * 0.35));
                                }
                            }
                            if (effectiveShakeMode !== 'none') bustJiggleTimer = 0.85;
                            else if (bustJiggleTimer > 0 && carriedEntity && carriedEntity.rig && carriedEntity.rig.updateProportions) {
                                bustJiggleTimer = Math.max(0, bustJiggleTimer - dt);
                                const elap = 0.85 - bustJiggleTimer;
                                const bWave = Math.exp(-elap * 3.8) * Math.sin(elap * 22) * 0.55;
                                carriedEntity.rig.updateProportions(animeBustScale, animeWaistScale, bWave, 0);
                            }
                        }
                        if ((effectiveShakeMode === 'fb' || effectiveShakeMode === 'ud2') && playerRig && playerRig.thirdArmPivot && playerRig.thirdArmTip) {
                            const maxLen = Math.max(0.4, thirdArmLength);
                            const tipPos = new THREE.Vector3();
                            playerRig.thirdArmTip.getWorldPosition(tipPos);
                            if (carriedEntity && carriedEntity.rig && carriedEntity.rig.torsoGroup) {
                                if (trigDebugMesh.parent !== carriedEntity.rig.torsoGroup) carriedEntity.rig.torsoGroup.add(trigDebugMesh);
                                trigDebugMesh.position.set(trigX, trigY, trigZ);
                            } else {
                                if (!trigDebugMesh.parent) scene.add(trigDebugMesh);
                                trigDebugMesh.position.copy(carriedEntity.pos).add(new THREE.Vector3(trigX, trigY, trigZ));
                            }
                            const trigWorld = new THREE.Vector3();
                            trigDebugMesh.getWorldPosition(trigWorld);
                            trigDebugMesh.visible = false;
                            if (tipPos.distanceTo(trigWorld) < trigRadius) {
                                playerRig.thirdArmPivot.scale.z = Math.max(0.1, playerRig.thirdArmPivot.scale.z - Math.min(0.25, dt * 6.0));
                                window._buttSpread = Math.min(0.045, (trigRadius - tipPos.distanceTo(trigWorld)) * 0.25);
                            } else {
                                playerRig.thirdArmPivot.scale.z = Math.min(maxLen, playerRig.thirdArmPivot.scale.z + Math.min(0.25, dt * 6.0));
                                window._buttSpread = 0;
                            }
                        } else {
                            trigDebugMesh.visible = false;
                            window._buttSpread = 0;
                        }
                    } else if (playerRig && playerRig.thirdArmPivot) {
                        playerRig.thirdArmPivot.visible = !safeMode && thirdArmVisible;
                        playerRig.thirdArmPivot.scale.z = Math.max(0.4, thirdArmLength);
                    }
                    if (playerRig && playerRig.thirdArmPivot && safeMode) {
                        playerRig.thirdArmPivot.visible = false;
                    }
                    if (strokeArmMode && !safeMode && !isEditorOpen && playerRig && playerRig.rightArmPivot && playerRig.thirdArmPivot && playerRig.thirdArmTip) {
                        const strokeSlowFactor = strokeClimaxTriggered ? Math.max(0.05, strokeClimaxTimer / 2.6) : 1.0;
                        strokePhase += dt * 10.5 * shakeSpeedMult * mgBoostMult * strokeSlowFactor;
                        strokeArmPos = 0.5 + 0.5 * Math.sin(strokePhase);

                        if (!(carriedEntity && shakeMode !== 'none')) {
                            mgCursorPos += mgCursorDir * dt * 88;
                            if (mgCursorPos >= 96) { mgCursorPos = 96; mgCursorDir = -1; }
                            if (mgCursorPos <= 4) { mgCursorPos = 4; mgCursorDir = 1; }
                            mgCursorEl.style.left = `${mgCursorPos}%`;
                            const strokePct = Math.min(100, Math.max(0, Math.round(((mgBoostMult - 1.0) / 2.1) * 100)));
                            shakeProgressBar.style.width = `${strokePct}%`;
                            shakeProgressPct.textContent = `${strokePct}%`;
                        }

                        if (strokeClimaxTriggered) {
                            strokeClimaxTimer -= dt;
                            if (strokeClimaxTimer > 0 && Math.random() < dt * 3.5) {
                                spawnConfettiBurst(26);
                                spawnHeavySnowInFront(10, 5);
                            }
                            if (strokeClimaxTimer <= 0) {
                                toggleStrokeArmMode(false);
                            }
                        }

                        if (strokeArmMode) {
                            poseRightArmToThirdArm(playerRig, strokeArmPos);
                        }
                    }

                    // Частицы белого конфетти
                    for (let i = confettiParticles.length - 1; i >= 0; i--) {
                        const p = confettiParticles[i];
                        p.life -= dt;
                        p.vel.y -= 7.5 * dt;
                        p.mesh.position.addScaledVector(p.vel, dt);
                        p.mesh.rotation.x += 5 * dt;
                        p.mesh.rotation.y += 6 * dt;
                        if (p.life <= 0 || p.mesh.position.y < 3.52) {
                            scene.remove(p.mesh);
                            confettiParticles.splice(i, 1);
                        }
                    }

                    // Обновление камеры (Редактор / 1-е / 3-е / 2-е лицо) без лишних аллокаций и с экспоненциальным сглаживанием
                    if (!window._camScratch) {
                        window._camScratch = {
                            lookAt: new THREE.Vector3(),
                            fwd: new THREE.Vector3(),
                            right: new THREE.Vector3(),
                            dir: new THREE.Vector3(),
                            target: new THREE.Vector3(),
                            smoothPos: new THREE.Vector3(player.pos.x, player.pos.y + 1.56, player.pos.z),
                            headWorld: new THREE.Vector3(),
                            euler: new THREE.Euler(0, 0, 0, 'YXZ'),
                            init: false
                        };
                    }
                    const _cs = window._camScratch;
                    if (!_cs.init) {
                        _cs.smoothPos.copy(camera.position);
                        _cs.init = true;
                    }
                    if (isEditorOpen) {
                        _cs.lookAt.set(player.pos.x, player.pos.y + 1.0, player.pos.z);
                        const camDist = 2.7;
                        _cs.target.set(
                            player.pos.x - Math.sin(player.yaw) * camDist - Math.cos(player.yaw) * 0.45,
                            player.pos.y + 1.25,
                            player.pos.z - Math.cos(player.yaw) * camDist + Math.sin(player.yaw) * 0.45
                        );
                        camera.position.lerp(_cs.target, 1 - Math.exp(-12 * dt));
                        camera.lookAt(_cs.lookAt);
                    } else if (window._freecam && window._freecamPos) {
                        const fSpd = (window._freecamFast ? 18.0 : 7.5) * dt;
                        const fMoveF = (moveState.forward ? 1 : 0) - (moveState.backward ? 1 : 0);
                        const fMoveR = (moveState.right ? 1 : 0) - (moveState.left ? 1 : 0);
                        const fMoveU = (window._freecamUp ? 1 : 0) - (window._freecamDown ? 1 : 0);
                        _cs.euler.set(window._freecamPitch, window._freecamYaw, 0, 'YXZ');
                        _cs.fwd.set(0, 0, -1).applyEuler(_cs.euler);
                        _cs.euler.set(0, window._freecamYaw, 0, 'YXZ');
                        _cs.right.set(1, 0, 0).applyEuler(_cs.euler);
                        window._freecamPos.addScaledVector(_cs.fwd, fMoveF * fSpd);
                        window._freecamPos.addScaledVector(_cs.right, fMoveR * fSpd);
                        window._freecamPos.y += fMoveU * fSpd;
                        camera.position.copy(window._freecamPos);
                        camera.rotation.set(window._freecamPitch, window._freecamYaw, 0, 'YXZ');
                    } else if (cameraMode === 0) {
                        const eyeFwd = 0.16;
                        if (window._camSmoothY === undefined) window._camSmoothY = player.pos.y;
                        window._camSmoothY += (player.pos.y - window._camSmoothY) * (1 - Math.exp(-16 * dt));
                        const potionSway = potionActiveUntil > now ? Math.sin(potionJitterTime * 2.4) * 0.11 : 0;
                        camera.position.set(
                            player.pos.x - Math.sin(player.yaw) * eyeFwd + potionSway * Math.cos(player.yaw),
                            window._camSmoothY + 1.56 + potionSway,
                            player.pos.z - Math.cos(player.yaw) * eyeFwd - potionSway * Math.sin(player.yaw)
                        );
                        camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
                    } else if (cameraMode === 1) {
                        _cs.dir.set(Math.sin(player.yaw), -Math.sin(player.pitch) * 0.65, Math.cos(player.yaw)).normalize();
                        _cs.target.set(player.pos.x, player.pos.y + 1.55, player.pos.z).addScaledVector(_cs.dir, 3.6);
                        _cs.target.y = Math.max(3.8, _cs.target.y);
                        camera.position.lerp(_cs.target, 1 - Math.exp(-14 * dt));
                        _cs.lookAt.set(player.pos.x, player.pos.y + 1.15, player.pos.z);
                        camera.lookAt(_cs.lookAt);
                    } else {
                        _cs.dir.set(-Math.sin(player.yaw), Math.sin(player.pitch) * 0.55 + 0.12, -Math.cos(player.yaw)).normalize();
                        let safeDist = 3.6;
                        for (let d = 0.6; d <= 3.6; d += 0.3) {
                            const tx = player.pos.x + _cs.dir.x * d;
                            const ty = player.pos.y + 1.35 + _cs.dir.y * d;
                            const tz = player.pos.z + _cs.dir.z * d;
                            if (isSolidBlockAt(tx, ty, tz)) {
                                safeDist = Math.max(1.1, d - 0.35);
                                break;
                            }
                        }
                        _cs.target.set(
                            player.pos.x + _cs.dir.x * safeDist,
                            Math.max(3.85, player.pos.y + 1.35 + _cs.dir.y * safeDist),
                            player.pos.z + _cs.dir.z * safeDist
                        );
                        camera.position.lerp(_cs.target, 1 - Math.exp(-14 * dt));
                        _cs.lookAt.set(player.pos.x, player.pos.y + 1.1, player.pos.z);
                        camera.lookAt(_cs.lookAt);
                    }

                    // Таймер и экранные координаты облачка крика
                    if (shoutTimeLeft > 0 && !isEditorOpen) {
                        shoutTimeLeft -= dt;
                        if (shoutTimeLeft <= 0) {
                            hideShoutBubble();
                        } else {
                            const shoutTarget = carriedEntity || coShakingEntity || entities.find(x => x.netCarriedBy);
                            if (shoutTarget) {
                                _cs.headWorld.set(shoutTarget.pos.x, shoutTarget.pos.y + 1.05, shoutTarget.pos.z);
                                _cs.headWorld.project(camera);
                                if (_cs.headWorld.z < 1) {
                                    const sx = (_cs.headWorld.x * 0.5 + 0.5) * window.innerWidth;
                                    const sy = (-_cs.headWorld.y * 0.5 + 0.5) * window.innerHeight;
                                    shoutBubble.style.left = `${Math.max(105, Math.min(window.innerWidth - 105, sx))}px`;
                                    shoutBubble.style.top = `${Math.max(58, Math.min(window.innerHeight - 60, sy))}px`;
                                    shoutBubble.style.opacity = shoutTimeLeft < 0.35 ? String(Math.max(0, shoutTimeLeft / 0.35)) : '1';
                                } else {
                                    shoutBubble.style.opacity = '0';
                                }
                            } else {
                                shoutBubble.style.left = `${window.innerWidth / 2}px`;
                                shoutBubble.style.top = `120px`;
                            }
                        }
                    } else if (shoutBubble && shoutBubble.style.display !== 'none') {
                        hideShoutBubble();
                    }

                    camRenderFrame++;
                    if (camRenderFrame % 6 === 0 && !isEditorOpen) {
                        let targetCh = activeMonitorChannel || 1;
                        let hasMonitor = false;
                        for (const [k, v] of worldMap.entries()) {
                            if (v === 'monitor') { hasMonitor = true; break; }
                        }
                        let activeCamKey = null;
                        for (const [k, v] of worldMap.entries()) {
                            if (v === 'camera_block' && (blockChannels.get(k) || 1) === targetCh) { activeCamKey = k; break; }
                        }
                        if (hasMonitor && !activeCamKey && !camRenderTarget) {
                            monCtx.fillStyle = '#0f172a';
                            monCtx.fillRect(0, 0, 128, 128);
                            monCtx.fillStyle = '#ef4444';
                            monCtx.font = 'bold 12px monospace';
                            monCtx.fillText(`NO CAM CH:${targetCh}`, 14, 66);
                            monFallbackTex.needsUpdate = true;
                            if (BLOCK_TYPES.monitor && BLOCK_TYPES.monitor.materials) {
                                BLOCK_TYPES.monitor.materials.forEach((mat) => {
                                    if (mat.map !== monFallbackTex) { mat.map = monFallbackTex; mat.needsUpdate = true; }
                                });
                            }
                        } else if (hasMonitor && activeCamKey) {
                            const [cx, cy, cz] = activeCamKey.split(',').map(Number);
                            const dir = cameraDirs.get(activeCamKey) || 0;
                            if (camRenderTarget) {
                                const lookOffsets = [[0, 0, -5], [5, 0, 0], [0, 0, 5], [-5, 0, 0], [0, 5, -0.1], [0, -5, -0.1]];
                                const [lx, ly, lz] = lookOffsets[dir];
                                securityCam.position.set(cx, cy + 0.2, cz);
                                securityCam.lookAt(cx + lx, cy + ly, cz + lz);
                                const camInst = instancedGroups['camera_block'];
                                if (camInst) camInst.visible = false;
                                renderer.setRenderTarget(camRenderTarget);
                                renderer.render(scene, securityCam);
                                renderer.setRenderTarget(null);
                                if (camInst) camInst.visible = true;
                            } else {
                                monCtx.fillStyle = '#0f172a';
                                monCtx.fillRect(0, 0, 128, 128);
                                monCtx.fillStyle = '#38bdf8';
                                monCtx.font = 'bold 11px monospace';
                                monCtx.fillText(`CAM CH:${targetCh} D:${dir}`, 8, 16);
                                monCtx.strokeStyle = '#1e293b';
                                monCtx.strokeRect(4, 4, 120, 120);
                                entities.forEach((e) => {
                                    const dx = e.pos.x - cx, dz = e.pos.z - cz;
                                    if (Math.abs(dx) < 16 && Math.abs(dz) < 16) {
                                        monCtx.fillStyle = e.kind === 'anime' ? '#f472b6' : '#f8fafc';
                                        monCtx.fillRect(64 + dx * 3.5, 64 + dz * 3.5, 5, 5);
                                    }
                                });
                                monCtx.fillStyle = '#22c55e';
                                monCtx.fillRect(64 + (player.pos.x - cx) * 3.5, 64 + (player.pos.z - cz) * 3.5, 5, 5);
                                monFallbackTex.needsUpdate = true;
                            }
                            const texOut = camRenderTarget ? camRenderTarget.texture : monFallbackTex;
                            if (BLOCK_TYPES.monitor && BLOCK_TYPES.monitor.materials) {
                                BLOCK_TYPES.monitor.materials.forEach((mat) => {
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
                    if (strokeBtnEl) strokeBtnEl.style.display = !safeMode ? '' : 'none';
                    if (safeMode && strokeArmMode) {
                        strokeArmMode = false;
                        updateStrokeArmUI();
                    }
                    const isHolding = !!(carriedEntity || coShakingEntity);
                    let nearEntity = false;
                    if (!isHolding) {
                        for (let i = 0; i < entities.length; i++) {
                            if (!safeMode && entities[i].pos.distanceTo(player.pos) < 4.4) { nearEntity = true; break; }
                        }
                    }
                    if (grabBtnEl) grabBtnEl.style.display = (isHolding || nearEntity) ? '' : 'none';
                    [rotBtnEl, fbBtnEl, udBtnEl, ud2BtnEl, patBtnEl].forEach((b) => { if (b) b.style.display = isHolding ? '' : 'none'; });
                    const remoteAlpha = 1 - Math.exp(-12 * dt);
                    mp.remotes.forEach((rec) => {
                        if (rec.targetPos) rec.rig.root.position.lerp(rec.targetPos, remoteAlpha);
                        if (typeof rec.targetYaw === 'number') {
                            let dYaw = rec.targetYaw - rec.rig.root.rotation.y;
                            while (dYaw > Math.PI) dYaw -= Math.PI * 2;
                            while (dYaw < -Math.PI) dYaw += Math.PI * 2;
                            rec.rig.root.rotation.y += dYaw * remoteAlpha;
                        }
                        if (rec.data && rec.data.stroking && !safeMode) {
                            poseRightArmToThirdArm(rec.rig, typeof rec.data.strokePos === 'number' ? rec.data.strokePos : 0.5);
                        }
                    });
                    if (!window._snowBullets) window._snowBullets = [];
                    if (!window._spawnSnowBullet) {
                        window._spawnSnowBullet = () => {
                            const dir = new THREE.Vector3();
                            camera.getWorldDirection(dir).normalize();
                            const origin = camera.position.clone().addScaledVector(dir, 0.9);
                            const geo = new THREE.SphereGeometry(0.16, 10, 8);
                            const mat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
                            const mesh = new THREE.Mesh(geo, mat);
                            mesh.position.copy(origin);
                            scene.add(mesh);
                            window._snowBullets.push({
                                mesh,
                                vel: dir.multiplyScalar(22),
                                life: 3.0
                            });
                        };
                    }
                    if (window._snowBullets.length) {
                        const snowMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.92 });
                        const snowGeo = new THREE.BoxGeometry(0.95, 0.08, 0.95);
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
                                scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                                continue;
                            }
                            const hitGround = (typeof getBlockData === 'function' && getBlockData(gx, gy, gz)) || p.y <= 0.1;
                            if (hitGround || b.life <= 0) {
                                if (hitGround) {
                                    const patch = new THREE.Mesh(snowGeo, snowMat);
                                    patch.position.set(gx, Math.max(0.05, gy + 1.04), gz);
                                    scene.add(patch);
                                    if (!window._snowPatches) window._snowPatches = [];
                                    window._snowPatches.push(patch);
                                    if (window._snowPatches.length > 140) {
                                        const old = window._snowPatches.shift();
                                        scene.remove(old);
                                    }
                                }
                                scene.remove(b.mesh);
                                window._snowBullets.splice(i, 1);
                            }
                        }
                    }
                    renderer.render(scene, camera);
                }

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
                    hideLoadingScreen();

                    const angles = [
                        { y: 0, p: 0, label: 'Прогрев сцены (1/6)...' },
                        { y: Math.PI * 0.5, p: 0, label: 'Прогрев сцены (2/6)...' },
                        { y: Math.PI, p: 0, label: 'Прогрев сцены (3/6)...' },
                        { y: Math.PI * 1.5, p: 0, label: 'Прогрев сцены (4/6)...' },
                        { y: 0, p: -0.45, label: 'Компиляция шейдеров (5/6)...' },
                        { y: 0, p: 0.45, label: 'Финальная подготовка (6/6)...' }
                    ];
                    const savedYaw = camera.rotation.y;
                    const savedPitch = camera.rotation.x;
                    let step = 0;

                    if (typeof ensureChunksAround === 'function') {
                        try { ensureChunksAround(player.pos.x, player.pos.z); } catch (_) {}
                    }
                    if (typeof renderer.compile === 'function') {
                        try { renderer.compile(scene, camera); } catch (_) {}
                    }

                    const nextWarmupStep = () => {
                        if (step < angles.length) {
                            const a = angles[step];
                            camera.rotation.set(a.p, a.y, 0, 'YXZ');
                            try { renderer.render(scene, camera); } catch (_) {}
                            step++;
                            if (bar) bar.style.width = `${Math.round((step / angles.length) * 100)}%`;
                            if (txt) txt.textContent = a.label;
                            requestAnimationFrame(nextWarmupStep);
                        } else {
                            camera.rotation.set(savedPitch, savedYaw, 0, 'YXZ');
                            window.isWorldLoading = false;
                            if (overlay) {
                                overlay.style.opacity = '0';
                                setTimeout(() => { if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay); }, 380);
                            }
                            activeAnimFrameId = requestAnimationFrame(animate);
                        }
                    };
                    requestAnimationFrame(nextWarmupStep);
                })();
            }

            // Отложенный запуск 3D-движка (не грузим игру сразу при открытии страницы)
            window._gameBooted = false;
            window.bootGameEngine = function (onReady) {
                if (window.gameLog) window.gameLog('info', 'Запуск игрового движка начат', { threeAvailable: !!window.THREE, viewport: `${innerWidth}x${innerHeight}` });
                if (window._gameBooted) {
                    if (typeof onReady === 'function') onReady();
                    return;
                }
                window._gameBooted = true;
                if (loadingScreen) loadingScreen.style.display = 'flex';
                try {
                    startGameEngine();
                } catch (error) {
                    if (window.gameLog) window.gameLog('error', 'Ошибка запуска движка', { message: error.message, stack: error.stack });
                    hideLoadingScreen();
                }
                if (typeof onReady === 'function') setTimeout(onReady, 60);

                // Асинхронно подгружаем Three.js r128 с 3 CDN и бесшовно улучшаем графику до WebGL 60 FPS
                let webglUpgraded = false;
                [
                    'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
                    'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js',
                    'https://unpkg.com/three@0.128.0/build/three.min.js'
                ].forEach((src) => {
                    const s = document.createElement('script');
                    s.src = src;
                    s.crossOrigin = 'anonymous';
                    s.async = true;
                    s.onload = () => {
                        if (!webglUpgraded && window.THREE && !window.THREE.isSoftwareShim) {
                            webglUpgraded = true;
                            try {
                                startGameEngine();
                                if (window.gameLog) window.gameLog('info', 'Подключена WebGL графика', { version: window.THREE.REVISION });
                            } catch (error) {
                                if (window.gameLog) window.gameLog('error', 'Не удалось включить WebGL; используется резервный рендерер', { message: error.message, stack: error.stack });
                                window.THREE = createSoftware3DShim();
                                startGameEngine();
                            }
                        }
                    };
                    document.head.appendChild(s);
                });
            };
        })();

}
