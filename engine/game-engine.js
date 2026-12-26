/**
 * =============================================================================
 * ГЛАВНЫЙ ОРКЕСТРАТОР ИГРОВОГО ДВИЖКА (GameEngine)
 * =============================================================================
 * Собирает и запускает все подсистемы игры по модулям:
 *
 * - engine/config/girls-config.js           -> GirlsConfig (конфиг девочек, скины, палитры, масштабы)
 * - engine/core/scene-manager.js            -> SceneManager (сцена, камера, свет, качество графики)
 * - engine/core/game-state.js               -> GameState (единое состояние игры и параметров тела)
 * - engine/world/block-registry.js          -> BlockRegistry (текстуры, материалы, BLOCK_TYPES, хотбар)
 * - engine/world/world-manager.js           -> WorldManager (чанки, инстансинг, двери, TNT, коллизии)
 * - engine/characters/humanoid-rig-builder.js -> HumanoidRigBuilder (3D-риги персонажей и GLB-девочек)
 * - engine/characters/player-controller.js  -> PlayerController (игрок, 3-я рука, бластер, камера)
 * - engine/entities/entity-manager.js       -> EntityManager (овечки, аниме-персонажи, спавн)
 * - engine/systems/effects-manager.js       -> EffectsManager (тосты, крики, звуки, конфетти, снег)
 * - engine/systems/interaction-system.js    -> InteractionSystem (взятие, тряска, позы, шлепок, ритм-игра)
 * - engine/world/voxel-interaction.js       -> VoxelInteraction (рейкаст, ломание/установка блоков)
 * - engine/ui/inventory-ui.js               -> InventoryUI (хотбар, инвентарь, модалки, редактор)
 * - engine/ui/girls-customizer-ui.js        -> GirlsCustomizerUI (окно кастомизации девочек и скинов)
 * - engine/systems/settings-sync.js         -> SettingsSync (синхронизация ползунков и рассылка)
 * - engine/ui/input-manager.js              -> InputManager (клавиатура, мышь, pointer lock, тач)
 * - engine/network/multiplayer-client.js    -> MultiplayerClient (WebSocket-мультиплеер и оффлайн-мир)
 * - engine/runtime/game-loop.js             -> GameLoop (прогрев, animate(), физика, FPS, рендер)
 * =============================================================================
 */

import { createSoftware3DShim } from './software-renderer.js';
import {
    FEMALE_BODY_PARTS_CFG,
    PRESETS,
    FEMALE_BODY_JSON,
    CUSTOM_BODY_JSON,
    CUSTOM_CHARACTER_JSON
} from './character-data.js';
import { createVoxelRaycaster } from './voxel-raycast.js';
import { createBlockIndex } from './block-index.js';

import { GirlsConfig } from './config/girls-config.js';
import { SceneManager } from './core/scene-manager.js';
import { GameState } from './core/game-state.js';
import { BlockRegistry } from './world/block-registry.js';
import { BurgerKingModelManager } from './world/burger-king-model.js';
import { WorldManager } from './world/world-manager.js';
import { HumanoidRigBuilder } from './characters/humanoid-rig-builder.js';
import { PlayerController } from './characters/player-controller.js';
import { EntityManager } from './entities/entity-manager.js';
import { EffectsManager } from './systems/effects-manager.js';
import { BossManager } from './systems/boss-manager.js';
import { InteractionSystem } from './systems/interaction-system.js';
import { VoxelInteraction } from './world/voxel-interaction.js';
import { InventoryUI } from './ui/inventory-ui.js';
import { GirlsCustomizerUI } from './ui/girls-customizer-ui.js';
import { SettingsSync } from './systems/settings-sync.js';
import { InputManager } from './ui/input-manager.js';
import { MultiplayerClient } from './network/multiplayer-client.js';
import { GameLoop } from './runtime/game-loop.js';

export class GameEngine {
    constructor() {
        this.loadingScreen = document.getElementById('loading-screen');
        this.engineBadge = document.getElementById('engine-badge');
        this.activeAnimFrameId = null;
        this.girlsConfig = new GirlsConfig(PRESETS);
        this.subsystems = {};
        this.ctx = null;
    }

    /** Плавно скрывает экран загрузки */
    hideLoadingScreen() {
        const el = this.loadingScreen;
        if (!el || el.style.display === 'none') return;
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        setTimeout(() => {
            el.style.display = 'none';
        }, 180);
    }

    /** Создаёт и запускает новый экземпляр 3D-сцены и всех подсистем игры */
    start() {
        const THREE = window.THREE;
        const myEngineId = (window._engineInstanceId = (window._engineInstanceId || 0) + 1);

        if (window._activeAnimFrameId) {
            cancelAnimationFrame(window._activeAnimFrameId);
            window._activeAnimFrameId = 0;
        }
        if (this.activeAnimFrameId !== null) {
            cancelAnimationFrame(this.activeAnimFrameId);
            this.activeAnimFrameId = null;
        }

        // 1. Инициализация сцены, камеры, света и качества графики
        const sceneManager = new SceneManager(THREE, this.engineBadge).init();
        // 2. Инициализация единого состояния игры
        const state = new GameState(THREE);

        // Общий контекст, через который взаимодействуют все классы-подсистемы
        const ctx = Object.assign(state, {
            // Зависимости и модульные данные
            THREE,
            girlsConfig: this.girlsConfig,
            PRESETS,
            FEMALE_BODY_PARTS_CFG,
            FEMALE_BODY_JSON,
            CUSTOM_BODY_JSON,
            CUSTOM_CHARACTER_JSON,
            createVoxelRaycaster,
            createBlockIndex,
            createSoftware3DShim,

            // Сцена и рендерер
            canvas: sceneManager.canvas,
            scene: sceneManager.scene,
            camera: sceneManager.camera,
            renderer: sceneManager.renderer,
            ambientLight: sceneManager.ambientLight,
            hemiLight: sceneManager.hemiLight,
            dirLight: sceneManager.dirLight,
            isWebGLMode: sceneManager.isWebGLMode,
            isTouchDevice: sceneManager.isTouchDevice,
            mobileGraphics: sceneManager.mobileGraphics,
            isWeakDevice: sceneManager.isWeakDevice,
            initialQuality: sceneManager.initialQuality,
            applyGraphicsQuality: (preset) => sceneManager.applyGraphicsQuality(preset),
            qualityPixelRatio: (q) => sceneManager.qualityPixelRatio(q),

            // Системные ссылки
            loadingScreen: this.loadingScreen,
            engineBadge: this.engineBadge,
            hideLoadingScreen: () => this.hideLoadingScreen(),
            myEngineId,
            activeAnimFrameId: null,
            _zeroMat4: state.zeroMat4,
            btnSafeMode: document.getElementById('btn-safe-mode')
        });

        this.ctx = ctx;

        // Глобальная формула деформации груди из централизованного GirlsConfig
        window._calcBustScale = (b, bj, sideSign) =>
            GirlsConfig.calcBustScale(b, bj, sideSign, ctx.animeBustDeformMode || 'classic');

        // 3. Запуск всех подсистем игры по порядку зависимостей
        const blocks = new BlockRegistry(ctx);
        const world = new WorldManager(ctx);
        const rigBuilder = new HumanoidRigBuilder(ctx);
        const playerController = new PlayerController(ctx);
        const entityManager = new EntityManager(ctx);
        const effects = new EffectsManager(ctx);
        const bossManager = new BossManager(ctx);
        const interaction = new InteractionSystem(ctx);
        const voxel = new VoxelInteraction(ctx);
        const inventory = new InventoryUI(ctx);
        const settingsSync = new SettingsSync(ctx);
        const input = new InputManager(ctx);
        const girlsUI = new GirlsCustomizerUI({
            getEntities: () => ctx.entities,
            girlsConfig: this.girlsConfig,
            rebuildAnimeEntity: (ent) => ctx.rebuildAnimeEntity(ent),
            mpBroadcast: (msg) => ctx.mpBroadcast(msg),
            showToast: (msg) => ctx.showToast(msg)
        });
        const mp = new MultiplayerClient(ctx);
        const gameLoop = new GameLoop(ctx);

        this.subsystems = {
            sceneManager,
            blocks,
            world,
            rigBuilder,
            playerController,
            entityManager,
            effects,
            interaction,
            voxel,
            inventory,
            settingsSync,
            input,
            girlsUI,
            mp,
            gameLoop
        };

        // Инициализация подсистем (порядок соответствует оригинальному циклу сборки)
        blocks.init();
        const burgerKingModel = new BurgerKingModelManager(ctx);
        burgerKingModel.init();
        world.init();
        rigBuilder.init();
        playerController.init();
        entityManager.init();
        effects.init();
        bossManager.init();
        interaction.init();
        voxel.init();
        inventory.init();
        settingsSync.init();
        input.init();

        // Отрисовка стартового UI и кастомизации девочек
        ctx.renderHotbar?.();
        ctx.renderInventory?.();
        ctx.initCharacterEditorUI?.();
        girlsUI.init();
        ctx.initGirlsCustomizationUI = () => girlsUI.init();

        // Мультиплеер и главный цикл анимации/физики
        mp.init();
        gameLoop.init();

        this.activeAnimFrameId = ctx.activeAnimFrameId;
        window.gameEngine = this;
    }
}

export function initializeGameEngine() {
    window.FEMALE_BODY_JSON = FEMALE_BODY_JSON;
    window.CUSTOM_BODY_JSON = CUSTOM_BODY_JSON;
    window.CUSTOM_CHARACTER_JSON = CUSTOM_CHARACTER_JSON;

    const engine = new GameEngine();

    // Жёсткий аварийный таймер: экран загрузки НИКОГДА не висит дольше 400 мс
    setTimeout(() => engine.hideLoadingScreen(), 400);

    // Встроенный 3D Software Canvas-рендерер (стартует за < 50 мс без CDN)
    if (!window.THREE) {
        window.THREE = createSoftware3DShim();
    }

    // Отложенный запуск 3D-движка (не грузим игру сразу при открытии страницы)
    window._gameBooted = false;
    window.bootGameEngine = function (onReady) {
        if (window.gameLog) {
            window.gameLog('info', 'Запуск игрового движка начат', {
                threeAvailable: !!window.THREE,
                viewport: `${window.innerWidth}x${window.innerHeight}`
            });
        }
        if (window._gameBooted) {
            if (typeof onReady === 'function') onReady();
            return;
        }
        window._gameBooted = true;
        if (engine.loadingScreen) engine.loadingScreen.style.display = 'flex';
        try {
            engine.start();
        } catch (error) {
            if (window.gameLog) {
                window.gameLog('error', 'Ошибка запуска движка', {
                    message: error.message,
                    stack: error.stack
                });
            }
            engine.hideLoadingScreen();
        }
        if (typeof onReady === 'function') setTimeout(onReady, 60);

        // Асинхронно подгружаем Three.js r128 с CDN (последовательный fallback) и бесшовно улучшаем графику до WebGL 60 FPS
        let webglUpgraded = false;
        const threeCdns = [
            'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
            'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js',
            'https://unpkg.com/three@0.128.0/build/three.min.js'
        ];
        const loadThreeCdn = (idx) => {
            if (idx >= threeCdns.length || webglUpgraded) return;
            if (window.THREE && !window.THREE.isSoftwareShim) {
                webglUpgraded = true;
                try {
                    engine.start();
                } catch (_) {}
                return;
            }
            const s = document.createElement('script');
            s.src = threeCdns[idx];
            s.crossOrigin = 'anonymous';
            s.async = true;
            s.onload = () => {
                if (!webglUpgraded && window.THREE && !window.THREE.isSoftwareShim) {
                    webglUpgraded = true;
                    try {
                        engine.start();
                        if (window.gameLog) {
                            window.gameLog('info', 'Подключена WebGL графика', {
                                version: window.THREE.REVISION
                            });
                        }
                    } catch (error) {
                        if (window.gameLog) {
                            window.gameLog('error', 'Не удалось включить WebGL; используется резервный рендерер', {
                                message: error.message,
                                stack: error.stack
                            });
                        }
                        window.THREE = createSoftware3DShim();
                        engine.start();
                    }
                }
            };
            s.onerror = () => loadThreeCdn(idx + 1);
            document.head.appendChild(s);
        };
        loadThreeCdn(0);
    };
}
