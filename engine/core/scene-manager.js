/**
 * =============================================================================
 * МЕНЕДЖЕР СЦЕНЫ, КАМЕРЫ, СВЕТА И КАЧЕСТВА ГРАФИКИ (SceneManager)
 * =============================================================================
 * Отвечает за:
 * - Создание свежей <canvas> при запуске / переключении Software <-> WebGL
 * - Настройку THREE.Scene, тумана, PerspectiveCamera и WebGLRenderer
 * - Освещение (AmbientLight, HemisphereLight, DirectionalLight с тенями)
 * - Автоопределение мобильных / слабых устройств и пресеты качества (low/medium/high)
 * - Обработку изменения размера окна браузера
 * =============================================================================
 */

export class SceneManager {
    constructor(THREE, engineBadge) {
        this.THREE = THREE;
        this.engineBadge = engineBadge;

        this.canvas = null;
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
    }

    /** Инициализирует canvas, сцену, камеру, рендерер и освещение */
    init() {
        const THREE = this.THREE;

        // Создаём свежий canvas при переключении контекста (2D -> WebGL)
        const oldCanvas = document.getElementById('game-canvas');
        const canvas = document.createElement('canvas');
        canvas.id = 'game-canvas';
        oldCanvas.parentNode.replaceChild(canvas, oldCanvas);
        this.canvas = canvas;

        this.isWebGLMode = !THREE.isSoftwareShim;
        if (this.engineBadge) {
            this.engineBadge.textContent = this.isWebGLMode ? 'WebGL' : '3D-Lite';
        }

        // Автоопределение мобильного и слабого устройства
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

        // Сцена, туман и камера
        window.gameLogTag?.('info', 'МОДУЛЬ', 'Инициализация 3D-сцены, камеры и рендерера...');
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x78c4ff);
        this.scene.fog = new THREE.Fog(
            0x78c4ff,
            this.initialQuality === 'low' ? 14 : (this.initialQuality === 'medium' ? 18 : 22),
            this.initialQuality === 'low' ? 36 : (this.initialQuality === 'medium' ? 44 : 54)
        );
        window.gameLogTag?.('info', 'СЦЕНА', 'Создана сцена THREE.Scene с фоном и туманом', {
            fogNear: this.scene.fog.near,
            fogFar: this.scene.fog.far
        });

        this.camera = new THREE.PerspectiveCamera(
            72,
            window.innerWidth / window.innerHeight,
            0.1,
            this.initialQuality === 'low' ? 58 : (this.initialQuality === 'medium' ? 76 : 100)
        );
        window.gameLogTag?.('info', 'КАМЕРА', 'Создана PerspectiveCamera', {
            fov: 72,
            aspect: +(window.innerWidth / Math.max(1, window.innerHeight)).toFixed(2),
            near: 0.1,
            far: this.camera.far
        });

        // Рендерер
        this.renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: false,
            powerPreference: 'high-performance',
            failIfMajorPerformanceCaveat: false
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.qualityPixelRatio(this.initialQuality)));
        this.renderer.setSize(window.innerWidth, window.innerHeight);

        if (window.gameLog) {
            window.gameLog('info', 'Графика настроена', {
                device: this.mobileGraphics ? 'mobile' : 'desktop',
                quality: this.initialQuality,
                pixelRatio: this.renderer.getPixelRatio(),
                viewport: `${window.innerWidth}x${window.innerHeight}`,
                renderer: this.renderer.capabilities?.isWebGL2 ? 'WebGL2' : 'WebGL'
            });
        }

        // Обработка ресайза
        window.onresize = () => {
            cancelAnimationFrame(this._resizeFrame);
            this._resizeFrame = requestAnimationFrame(() => {
                this.camera.aspect = window.innerWidth / window.innerHeight;
                this.camera.updateProjectionMatrix();
                this.renderer.setSize(window.innerWidth, window.innerHeight);
                if (window.gameLog) {
                    window.gameLog('debug', 'Размер экрана изменён', {
                        width: window.innerWidth,
                        height: window.innerHeight
                    });
                }
            });
        };

        // Освещение (сбалансированный свет, чтобы тени были хорошо видны)
        this.ambientLight = new THREE.AmbientLight(0xffffff, 0.18);
        this.hemiLight = new THREE.HemisphereLight(0xcfe8ff, 0x2f3b1e, 0.24);
        this.dirLight = new THREE.DirectionalLight(0xfff8e6, 1.05);
        window.gameLogTag?.('info', 'СВЕТ', 'Созданы источники света (Ambient, Hemisphere, Directional)');
        this.dirLight.position.set(16, 28, 12);

        this.dirLight.castShadow = this.initialQuality !== 'low';
        if (this.dirLight.shadow) {
            const initMapRes = this.initialQuality === 'high' ? 1024 : 512;
            this.dirLight.shadow.mapSize.width = initMapRes;
            this.dirLight.shadow.mapSize.height = initMapRes;
            this.dirLight.shadow.camera.near = 1;
            this.dirLight.shadow.camera.far = 90;
            const sBound = 32;
            this.dirLight.shadow.camera.left = -sBound;
            this.dirLight.shadow.camera.right = sBound;
            this.dirLight.shadow.camera.top = sBound;
            this.dirLight.shadow.camera.bottom = -sBound;
            this.dirLight.shadow.bias = -0.0006;
            this.dirLight.shadow.normalBias = 0.03;
        }
        if (this.renderer.shadowMap) {
            this.renderer.shadowMap.enabled = this.initialQuality !== 'low';
            this.renderer.shadowMap.type = (this.initialQuality === 'high' && THREE.PCFSoftShadowMap)
                ? THREE.PCFSoftShadowMap
                : THREE.PCFShadowMap;
        }

        window._graphicsQuality = this.initialQuality;
        window.setGraphicsQuality = (preset) => this.applyGraphicsQuality(preset);

        this.scene.add(this.ambientLight, this.hemiLight, this.dirLight);
        if (this.dirLight.target) this.scene.add(this.dirLight.target);

        return this;
    }

    /** Возвращает рекомендуемый devicePixelRatio для пресета качества */
    qualityPixelRatio(q) {
        return q === 'low' ? 1.25 : (q === 'medium' ? 1.5 : 1.75);
    }

    /** Применяет пресет качества графики ('low' | 'medium' | 'high') */
    applyGraphicsQuality(preset) {
        const THREE = this.THREE;
        const q = (preset === 'low' || preset === 'medium' || preset === 'high')
            ? preset
            : (this.isWeakDevice ? 'low' : (this.mobileGraphics ? 'medium' : 'high'));

        window._graphicsQuality = q;
        try { localStorage.setItem('pilaksasa_quality', q); } catch (_) {}

        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.qualityPixelRatio(q)));
        if (this.scene.fog) {
            this.scene.fog.near = q === 'low' ? 14 : (q === 'medium' ? 18 : 22);
            this.scene.fog.far = q === 'low' ? 36 : (q === 'medium' ? 44 : 54);
        }
        this.camera.far = q === 'low' ? 58 : (q === 'medium' ? 76 : 100);
        this.camera.updateProjectionMatrix();

        const shadowsOn = q !== 'low';
        this.dirLight.castShadow = shadowsOn;
        if (this.renderer.shadowMap) {
            this.renderer.shadowMap.enabled = shadowsOn;
            this.renderer.shadowMap.type = (q === 'high' && THREE.PCFSoftShadowMap)
                ? THREE.PCFSoftShadowMap
                : THREE.PCFShadowMap;
        }
        if (this.dirLight.shadow) {
            const mapRes = q === 'high' ? 1024 : 512;
            if (this.dirLight.shadow.mapSize.width !== mapRes) {
                this.dirLight.shadow.mapSize.width = mapRes;
                this.dirLight.shadow.mapSize.height = mapRes;
                if (this.dirLight.shadow.map) {
                    this.dirLight.shadow.map.dispose();
                    this.dirLight.shadow.map = null;
                }
            }
        }
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
}
