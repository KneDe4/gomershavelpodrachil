/**
 * =============================================================================
 * ГЛАВНЫЙ ОРКЕСТРАТОР ИГРОВОГО ДВИЖКА (GameEngine) — PlayCanvas
 * =============================================================================
 * Запускает все подсистемы игры поверх нативного движка PlayCanvas (`window.pc`):
 * - `SceneManager`       -> pc.Application, камера, свет, тени, туман
 * - `GameState`          -> единое состояние игры и параметров тела
 * - `BlockRegistry`      -> текстуры, материалы, BLOCK_TYPES, хотбар
 * - `WorldManager`       -> чанки, инстансинг, двери, TNT, коллизии
 * - `HumanoidRigBuilder` -> 3D-риги персонажей и загрузка GLB через PlayCanvas
 * - `PlayerController`   -> игрок, 3-я рука, бластер, камера
 * - `EntityManager`      -> овечки, аниме-персонажи, спавн
 * - `EffectsManager`     -> тосты, крики, звуки, конфетти, снег
 * - `InteractionSystem`  -> взятие, тряска, позы, шлепок, ритм-игра
 * - `VoxelInteraction`   -> рейкаст, ломание/установка блоков
 * - `InventoryUI`        -> хотбар, инвентарь, модалки, редактор
 * - `GirlsCustomizerUI`  -> окно кастомизации девочек и скинов
 * - `SettingsSync`       -> синхронизация ползунков и рассылка
 * - `InputManager`       -> клавиатура, мышь, pointer lock, тач
 * - `MultiplayerClient`  -> WebSocket-мультиплеер (совместим с server.js)
 * - `GameLoop`           -> прогрев, animate(), физика, FPS, рендер
 * =============================================================================
 */

import { createSoftwareFallbackBanner } from './software-renderer.js';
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
import { WorldManager } from './world/world-manager.js';
import { HumanoidRigBuilder } from './characters/humanoid-rig-builder.js';
import { PlayerController } from './characters/player-controller.js';
import { EntityManager } from './entities/entity-manager.js';
import { EffectsManager } from './systems/effects-manager.js';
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
        this.sceneManager = null;
    }

    hideLoadingScreen() {
        const el = this.loadingScreen;
        if (!el || el.style.display === 'none') return;
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        setTimeout(() => {
            el.style.display = 'none';
        }, 180);
    }

    start() {
        if (!window.pc) {
            createSoftwareFallbackBanner('Библиотека PlayCanvas (vendor/playcanvas.min.js) не загружена.');
            throw new Error('PlayCanvas (window.pc) is not loaded');
        }

        const myEngineId = (window._engineInstanceId = (window._engineInstanceId || 0) + 1);

        if (window._activeAnimFrameId) {
            cancelAnimationFrame(window._activeAnimFrameId);
            window._activeAnimFrameId = 0;
        }
        if (this.activeAnimFrameId !== null) {
            cancelAnimationFrame(this.activeAnimFrameId);
            this.activeAnimFrameId = null;
        }
        if (this.sceneManager && this.sceneManager.app) {
            try { this.sceneManager.app.destroy(); } catch (_) {}
        }

        // 1. Инициализация PlayCanvas Application, сцены, камеры, света и качества графики
        const sceneManager = new SceneManager(this.engineBadge).init();
        this.sceneManager = sceneManager;
        const gfx = sceneManager.gfx;
        window._pcGfx = gfx;
        window._pcApp = sceneManager.app;

        // 2. Инициализация единого состояния игры
        const state = new GameState(gfx);

        const ctx = Object.assign(state, {
            pc: window.pc,
            app: sceneManager.app,
            gfx,
            girlsConfig: this.girlsConfig,
            PRESETS,
            FEMALE_BODY_PARTS_CFG,
            FEMALE_BODY_JSON,
            CUSTOM_BODY_JSON,
            CUSTOM_CHARACTER_JSON,
            createVoxelRaycaster,
            createBlockIndex,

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
            recordAdaptiveFps: (fps) => sceneManager.recordAdaptiveFps(fps),

            loadingScreen: this.loadingScreen,
            engineBadge: this.engineBadge,
            hideLoadingScreen: () => this.hideLoadingScreen(),
            myEngineId,
            activeAnimFrameId: null,
            _zeroMat4: state.zeroMat4,
            btnSafeMode: document.getElementById('btn-safe-mode')
        });

        this.ctx = ctx;

        window._calcBustScale = (b, bj, sideSign) =>
            GirlsConfig.calcBustScale(b, bj, sideSign, ctx.animeBustDeformMode || 'classic');

        // 3. Запуск всех подсистем игры по порядку зависимостей
        const blocks = new BlockRegistry(ctx);
        const world = new WorldManager(ctx);
        const rigBuilder = new HumanoidRigBuilder(ctx);
        const playerController = new PlayerController(ctx);
        const entityManager = new EntityManager(ctx);
        const effects = new EffectsManager(ctx);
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

        blocks.init();
        world.init();
        rigBuilder.init();
        playerController.init();
        entityManager.init();
        effects.init();
        interaction.init();
        voxel.init();
        inventory.init();
        settingsSync.init();
        input.init();

        ctx.renderHotbar?.();
        ctx.renderInventory?.();
        ctx.initCharacterEditorUI?.();
        girlsUI.init();
        ctx.initGirlsCustomizationUI = () => girlsUI.init();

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

    // Жёсткий аварийный таймер: экран загрузки никогда не висит дольше 400 мс
    setTimeout(() => engine.hideLoadingScreen(), 400);

    window._gameBooted = false;
    window.bootGameEngine = function (onReady) {
        if (window.gameLog) {
            window.gameLog('info', 'Запуск PlayCanvas движка начат', {
                playcanvasAvailable: !!window.pc,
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
                window.gameLog('error', 'Ошибка запуска PlayCanvas движка', {
                    message: error.message,
                    stack: error.stack
                });
            }
            engine.hideLoadingScreen();
            createSoftwareFallbackBanner(error.message || 'Не удалось инициализировать WebGL-контекст PlayCanvas.');
        }
        if (typeof onReady === 'function') setTimeout(onReady, 60);
    };
}
