/**
 * =============================================================================
 * МЕНЕДЖЕР СЦЕНЫ, КАМЕРЫ, СВЕТА И КАЧЕСТВА ГРАФИКИ (SceneManager) — PlayCanvas
 * =============================================================================
 * Создаёт нативный `pc.Application`, корневую сцену (`app.root`), камеру
 * (`pc.Entity` с компонентом camera), направленный свет с тенями, туман
 * (`pc.FOG_LINEAR`) и пресеты качества графики (low / medium / high).
 * =============================================================================
 */

import { toPcColor } from './pc-kit.js';
import { createPcRuntime } from './pc-runtime.js';

export class SceneManager {
    constructor(engineBadge) {
        this.engineBadge = engineBadge;
        this.canvas = null;
        this.app = null;
        this.gfx = null;
        this.isWebGLMode = false;
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.ambientLight = null;
        this.hemiLight = null;
        this.dirLight = null;
        this.initialQuality = 'high';
        this.isTouchDevice = false;
        this.mobileGraphics = false;
        this.isWeakDevice = false;
        this._resizeFrame = 0;
        this._skyColor = 0x78c4ff;
    }

    init() {
        const pc = window.pc;

        // Создаём свежий canvas при запуске / перезапуске
        const oldCanvas = document.getElementById('game-canvas');
        const canvas = document.createElement('canvas');
        canvas.id = 'game-canvas';
        oldCanvas.parentNode.replaceChild(canvas, oldCanvas);
        this.canvas = canvas;

        this.isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
        this.mobileGraphics = this.isTouchDevice || window.innerWidth < 768;
        this.isWeakDevice = this.mobileGraphics && (
            (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) ||
            (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
            window.innerWidth <= 420
        );

        let savedQuality = null;
        try { savedQuality = localStorage.getItem('pilaksasa_quality'); } catch (_) {}
        this.initialQuality = savedQuality || (this.isWeakDevice ? 'low' : (this.mobileGraphics ? 'medium' : 'high'));

        // Инициализируем PlayCanvas Application
        const app = new pc.Application(canvas, {
            graphicsDeviceOptions: {
                antialias: false,
                alpha: false,
                powerPreference: 'high-performance',
                preserveDrawingBuffer: false
            }
        });
        app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
        app.setCanvasResolution(pc.RESOLUTION_AUTO);
        app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, this.qualityPixelRatio(this.initialQuality));
        app.start();
        this.app = app;
        this.isWebGLMode = true;

        if (this.engineBadge) {
            this.engineBadge.textContent = 'PlayCanvas';
        }

        // Фабрика нативных PlayCanvas-сущностей для всех подсистем
        const gfx = createPcRuntime(app);
        this.gfx = gfx;

        // Фон неба и линейный туман
        const skyColor = toPcColor(this._skyColor);
        app.scene.ambientLight = new pc.Color(0.32, 0.34, 0.36);
        app.scene.fog.type = pc.FOG_LINEAR;
        app.scene.fog.color = skyColor.clone();
        app.scene.fog.start = this.initialQuality === 'low' ? 14 : (this.initialQuality === 'medium' ? 18 : 22);
        app.scene.fog.end = this.initialQuality === 'low' ? 36 : (this.initialQuality === 'medium' ? 44 : 54);

        // Камера (нативная pc.Entity с camera component)
        const cameraEntity = new pc.Entity('main-camera');
        cameraEntity.addComponent('camera', {
            fov: 72,
            nearClip: 0.1,
            farClip: this.initialQuality === 'low' ? 58 : (this.initialQuality === 'medium' ? 76 : 100),
            clearColor: skyColor.clone(),
            aspectRatio: window.innerWidth / Math.max(1, window.innerHeight)
        });
        app.root.addChild(cameraEntity);
        this.camera = new gfx.PerspectiveCamera(
            72,
            window.innerWidth / Math.max(1, window.innerHeight),
            0.1,
            this.initialQuality === 'low' ? 58 : (this.initialQuality === 'medium' ? 76 : 100),
            cameraEntity
        );

        // Корневая сцена-обёртка над app.root
        const sceneRoot = new gfx.Object3D('scene-root', app.root);
        let bgColor = new gfx.Color(this._skyColor);
        const fogProxy = {
            get near() { return app.scene.fog.start; },
            set near(v) { app.scene.fog.start = v; },
            get far() { return app.scene.fog.end; },
            set far(v) { app.scene.fog.end = v; },
            get color() { return bgColor; },
            set color(v) { app.scene.fog.color = toPcColor(v); }
        };
        Object.defineProperty(sceneRoot, 'background', {
            get: () => bgColor,
            set: (v) => {
                bgColor = v instanceof gfx.Color ? v : new gfx.Color(v);
                cameraEntity.camera.clearColor = bgColor.toPc();
                app.scene.fog.color = bgColor.toPc();
            }
        });
        sceneRoot.fog = fogProxy;
        this.scene = sceneRoot;

        // Освещение: основной DirectionalLight с оптимизированными тенями + заполняющий свет
        const shadowsOnInit = this.initialQuality !== 'low' && !this.mobileGraphics;
        const dirEntity = new pc.Entity('sun-light');
        dirEntity.addComponent('light', {
            type: 'directional',
            color: toPcColor(0xfff8e6),
            intensity: 1.05,
            castShadows: shadowsOnInit,
            shadowDistance: this.initialQuality === 'high' ? 28 : 20,
            shadowResolution: 512,
            shadowType: pc.SHADOW_PCF3,
            shadowBias: 0.25,
            normalOffsetBias: 0.05
        });
        dirEntity.setLocalPosition(16, 28, 12);
        dirEntity.lookAt(0, 0, 0);
        app.root.addChild(dirEntity);

        const fillEntity = new pc.Entity('hemi-fill-light');
        fillEntity.addComponent('light', {
            type: 'directional',
            color: toPcColor(0xcfe8ff),
            intensity: 0.35,
            castShadows: false
        });
        fillEntity.setLocalEulerAngles(-60, 180, 0);
        app.root.addChild(fillEntity);

        this.ambientLight = { color: new gfx.Color(0xffffff), intensity: 0.32 };
        this.hemiLight = new gfx.Object3D('hemi-fill-light', fillEntity);
        this.dirLight = new gfx.Object3D('sun-light', dirEntity);
        this.dirLight._light = dirEntity.light;
        this.dirLight.target = new gfx.Object3D('sun-target');
        this.scene.add(this.dirLight.target);

        // Рендерер-адаптер для цикла кадров и камеры безопасности
        this.renderer = {
            shadowMap: { enabled: this.initialQuality !== 'low', type: 'pcf5' },
            capabilities: { isWebGL2: app.graphicsDevice.isWebGL2 },
            getPixelRatio: () => app.graphicsDevice.maxPixelRatio,
            setPixelRatio: (r) => { app.graphicsDevice.maxPixelRatio = r; },
            setSize: (w, h) => {
                app.resizeCanvas(w, h);
            },
            render: (sceneObj, camObj) => {
                // PlayCanvas автоматически рендерит активную камеру в каждом кадре app.start()
                if (camObj && camObj.entity && camObj.entity.camera) {
                    const cam = camObj.entity.camera;
                    cam.fov = camObj.fov;
                    cam.aspectRatio = window.innerWidth / Math.max(1, window.innerHeight);
                }
            },
            setRenderTarget: () => {},
            getRenderTarget: () => null,
            readRenderTargetPixels: () => {}
        };

        // Обработка ресайза и поворота экрана (rAF-троттлинг)
        const scheduleResize = () => {
            cancelAnimationFrame(this._resizeFrame);
            this._resizeFrame = requestAnimationFrame(() => {
                const w = window.innerWidth;
                const h = Math.max(1, window.innerHeight);
                this.camera.aspect = w / h;
                this.camera.updateProjectionMatrix();
                app.resizeCanvas(w, h);
                if (window.gameLog) {
                    window.gameLog('debug', 'Размер экрана изменён', { width: w, height: h });
                }
            });
        };
        window.onresize = scheduleResize;
        if (this._orientationHandler) window.removeEventListener('orientationchange', this._orientationHandler);
        this._orientationHandler = () => setTimeout(scheduleResize, 120);
        window.addEventListener('orientationchange', this._orientationHandler, { passive: true });

        // Адаптивный DPR с гистерезисом (не меняет ручной пресет pilaksasa_quality)
        this._adaptiveDpr = Math.min(window.devicePixelRatio || 1, this.qualityPixelRatio(this.initialQuality));
        this._lowFpsStreak = 0;
        this._highFpsStreak = 0;
        this._lastAdaptAt = 0;

        window._graphicsQuality = this.initialQuality;
        window.setGraphicsQuality = (preset) => this.applyGraphicsQuality(preset);

        window.gameLogTag?.('info', 'СЦЕНА', 'Инициализирован движок PlayCanvas', {
            version: pc.version || '2.x',
            webgl2: app.graphicsDevice.isWebGL2,
            quality: this.initialQuality,
            fogNear: app.scene.fog.start,
            fogFar: app.scene.fog.end
        });

        return this;
    }

    qualityPixelRatio(q) {
        return q === 'low' ? 1.0 : (q === 'medium' ? 1.25 : 1.5);
    }

    applyGraphicsQuality(preset) {
        const pc = window.pc;
        const q = (preset === 'low' || preset === 'medium' || preset === 'high')
            ? preset
            : (this.isWeakDevice ? 'low' : (this.mobileGraphics ? 'medium' : 'high'));

        window._graphicsQuality = q;
        try { localStorage.setItem('pilaksasa_quality', q); } catch (_) {}

        this.app.graphicsDevice.maxPixelRatio = Math.min(window.devicePixelRatio || 1, this.qualityPixelRatio(q));
        this.app.scene.fog.start = q === 'low' ? 14 : (q === 'medium' ? 18 : 22);
        this.app.scene.fog.end = q === 'low' ? 36 : (q === 'medium' ? 44 : 54);

        this.camera.far = q === 'low' ? 58 : (q === 'medium' ? 76 : 100);
        this.camera.updateProjectionMatrix();

        const shadowsOn = q !== 'low';
        if (this.dirLight && this.dirLight._light) {
            this.dirLight._light.castShadows = shadowsOn;
            this.dirLight._light.shadowResolution = 512;
            this.dirLight._light.shadowDistance = q === 'high' ? 32 : 24;
            this.dirLight._light.shadowType = pc.SHADOW_PCF3;
        }
        this.renderer.shadowMap.enabled = shadowsOn;
        this._adaptiveDpr = this.app.graphicsDevice.maxPixelRatio;
        this._lowFpsStreak = 0;
        this._highFpsStreak = 0;
        this.app.resizeCanvas(window.innerWidth, Math.max(1, window.innerHeight));
    }

    /** Плавная авто-адаптация DPR с гистерезисом (25 / 50 FPS) */
    recordAdaptiveFps(fps) {
        if (!this.app || !this.app.graphicsDevice || document.hidden) return;
        const now = performance.now();
        if (now - this._lastAdaptAt < 2000) return;
        this._lastAdaptAt = now;

        const q = window._graphicsQuality || this.initialQuality;
        const maxDpr = Math.min(window.devicePixelRatio || 1, this.qualityPixelRatio(q));
        const minDpr = this.isWeakDevice ? 0.7 : 0.75;

        if (fps > 0 && fps < 25) {
            this._lowFpsStreak++;
            this._highFpsStreak = 0;
            if (this._lowFpsStreak >= 2 && this._adaptiveDpr > minDpr + 0.01) {
                this._adaptiveDpr = Math.max(minDpr, +(this._adaptiveDpr - 0.15).toFixed(2));
                this.app.graphicsDevice.maxPixelRatio = this._adaptiveDpr;
                this.app.resizeCanvas(window.innerWidth, Math.max(1, window.innerHeight));
                this._lowFpsStreak = 0;
            }
        } else if (fps > 50) {
            this._highFpsStreak++;
            this._lowFpsStreak = 0;
            if (this._highFpsStreak >= 2 && this._adaptiveDpr < maxDpr - 0.01) {
                this._adaptiveDpr = Math.min(maxDpr, +(this._adaptiveDpr + 0.1).toFixed(2));
                this.app.graphicsDevice.maxPixelRatio = this._adaptiveDpr;
                this.app.resizeCanvas(window.innerWidth, Math.max(1, window.innerHeight));
                this._highFpsStreak = 0;
            }
        } else {
            this._lowFpsStreak = 0;
            this._highFpsStreak = 0;
        }
    }
}
