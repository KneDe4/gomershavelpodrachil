/**
 * =============================================================================
 * КОНФИГУРАЦИЯ ДЕВОЧЕК И КАСТОМИЗАЦИИ ПЕРСОНАЖЕЙ (GirlsConfig)
 * =============================================================================
 * Единая точка настройки всех аниме-девочек, их моделей, костюмов, палитр
 * цветов и параметров тела/анимации.
 *
 * Как добавить новую девочку:
 * 1. Положите .glb-файл модели в папку /models/
 * 2. Добавьте запись в CUSTOM_GIRL_PRESETS ниже (или вызовите registerGirl())
 * 3. Если нужно чтобы она сразу появлялась на карте — добавьте её в DEFAULT_SPAWN_LIST
 * =============================================================================
 */

import { PRESETS } from '../character-data.js';

export class GirlsConfig {
    /**
     * Список готовых костюмов в окне кастомизации девочек.
     * Можно добавлять свои — достаточно указать label, outfit, shirt, pants.
     */
    static OUTFIT_SKINS = [
        { label: '🏖️ Пляжный купальник', outfit: 'swimsuit', shirt: '#ec4899', pants: '#db2777' },
        { label: '🎀 Школьная форма', outfit: 'sailor', shirt: '#f8fafc', pants: '#1e3a8a' },
        { label: '👗 Повседневный стиль', outfit: 'casual', shirt: '#fbcfe8', pants: '#38bdf8' },
        { label: '🏃 Спортивный костюм', outfit: 'sport', shirt: '#a855f7', pants: '#1e293b' },
        { label: '🍰 Горничная / Лолита', outfit: 'maid', shirt: '#1e293b', pants: '#0f172a' },
        { label: '⚔️ Боевой костюм', outfit: 'plugsuit', shirt: '#dc2626', pants: '#7f1d1d' },
        { label: '🌸 Кимоно / Хаори', outfit: 'haori', shirt: '#f9a8d4', pants: '#881337' }
    ];

    /** Палитры цветов для быстрой смены внешности в меню кастомизации */
    static COLOR_PALETTES = {
        shirt: ['#ec4899', '#f8fafc', '#1e293b', '#dc2626', '#38bdf8', '#a855f7', '#facc15', '#10b981'],
        hair:  ['#22d3ee', '#f472b6', '#fb7185', '#60a5fa', '#ea580c', '#18181b', '#dc2626', '#facc15'],
        eyes:  ['#06b6d4', '#ec4899', '#22c55e', '#3b82f6', '#ef4444', '#a855f7', '#f59e0b']
    };

    /**
     * Ключи GLB-моделей, которые используют глобальный масштаб _girlWorldScale / _girlHeldScale.
     * Вместо разбросанных по коду regex-проверок — всё хранится здесь.
     */
    static SCALABLE_GLB_KEYS = new Set([
        'ichinose_asuna',
        'wilhelmina',
        'dalvi',
        'cinderella',
        'kakudate_karin',
        'asuna_school',
        'siren',
        'exia',
        'hayase_yuuka'
    ]);

    /** Имена (в нижнем регистре) для резервного сопоставления масштабируемых GLB-девочек */
    static SCALABLE_GLB_NAMES = [
        'ичиносе асуна', 'вильгельмина', 'далви', 'синдерелла',
        'какудате карин', 'асуна (форма)', 'сирена', 'эксия', 'хаясэ юка'
    ];

    /** Начальные позиции спавна персонажей при запуске мира: [presetKey, x, z] */
    static DEFAULT_SPAWN_LIST = [
        ['miku', -2.5, 3.2]
    ];

    /** Значения по умолчанию для пропорций тела и физики деформации */
    static DEFAULT_BODY_PARAMS = {
        bustScale: 0.90,
        bustX: 0.00,
        bustY: 0.03,
        bustZ: -0.02,
        waistScale: 0.72,
        buttScale: 1.20,
        buttX: 0.00,
        buttY: 0.00,
        buttZ: 0.07,
        bustJiggleMult: 0.70,
        buttJiggleMult: 0.30,
        bustDeformMode: 'classic',
        buttDeformMode: 'dent',
        buttDeformTrigger: 0.18,
        buttDeformStrength: 0.55,
        buttDeformRadius: 0.06,
        buttDeformWrap: 2.50,
        heldGirlScale: 1.20,
        udTriggerOffY: 0.41,
        udTriggerOffZ: -0.24,
        udTriggerRadius: 0.20,
        udTriggerAngleDeg: -34,
        udTriggerVisible: false
    };

    constructor(presets = PRESETS) {
        this.presets = presets;
    }

    /** Возвращает объект пресета по ключу или null */
    getPreset(key) {
        return this.presets[key] || null;
    }

    /** Регистрирует или переопределяет кастомную девочку */
    registerGirl(key, config) {
        if (!key || !config) return false;
        this.presets[key] = Object.assign(
            {
                silhouette: 'female',
                outfit: 'dress',
                skinColor: '#f5d8ce',
                hairColor: '#f472b6',
                eyeColor: '#38bdf8',
                shirtColor: '#18181b',
                pantsColor: '#18181b',
                hairStyle: 'long'
            },
            config
        );
        if (config.scalableGlb) {
            GirlsConfig.SCALABLE_GLB_KEYS.add(key);
        }
        return true;
    }

    /** Возвращает список всех женских пресетов */
    getFemalePresets() {
        return Object.entries(this.presets)
            .filter(([, cfg]) => cfg && cfg.silhouette === 'female')
            .map(([key, cfg]) => ({ key, ...cfg }));
    }

    /** Проверяет, относится ли сущность/ключ к масштабируемым GLB-моделям девочек */
    isScalableGlbGirl(entOrKey) {
        if (!entOrKey) return false;
        if (typeof entOrKey === 'string') {
            const lower = entOrKey.toLowerCase();
            if (GirlsConfig.SCALABLE_GLB_KEYS.has(lower)) return true;
            for (const key of GirlsConfig.SCALABLE_GLB_KEYS) {
                if (lower.includes(key)) return true;
            }
            return GirlsConfig.SCALABLE_GLB_NAMES.some((n) => lower.includes(n));
        }
        const raw = entOrKey.presetKey || (entOrKey.config && entOrKey.config.glbUrl) || entOrKey.name || '';
        return this.isScalableGlbGirl(String(raw));
    }

    /** Вычисляет целевой масштаб 3D-модели девочки в мире или в руках */
    getTargetScale(ent, isHeld = false) {
        if (!this.isScalableGlbGirl(ent)) return 1.0;
        const worldScale = typeof window._girlWorldScale === 'number' ? window._girlWorldScale : 0.30;
        if (!isHeld) return worldScale;
        return typeof window._girlHeldScale === 'number' ? window._girlHeldScale : worldScale;
    }

    /** Применяет скин одежды к конфигу девочки */
    applyOutfitSkin(config, skin) {
        if (!config || !skin) return;
        config.outfit = skin.outfit;
        config.shirtColor = skin.shirt;
        config.pantsColor = skin.pants;
    }

    /** Вычисляет деформацию груди в зависимости от режима ('classic', 'bounce', 'wave', 'soft', 'squash') */
    static calcBustScale(baseScale, jiggle, sideSign, mode = 'classic') {
        const t = performance.now() * 0.014;
        if (mode === 'bounce') {
            const up = Math.abs(jiggle);
            return [baseScale * (1 + up * 0.14), baseScale * (1 - up * 0.30 + jiggle * 0.22), baseScale * (1 + up * 0.28)];
        }
        if (mode === 'wave') {
            const w = jiggle * sideSign;
            return [
                baseScale * (1 + w * 0.32),
                baseScale * (1 - Math.abs(jiggle) * 0.18),
                baseScale * (1 - w * 0.28 + Math.sin(t + sideSign) * 0.03 * Math.abs(jiggle))
            ];
        }
        if (mode === 'soft') {
            const s1 = Math.sin(t) * 0.06 * Math.abs(jiggle) + jiggle * 0.32;
            const s2 = Math.cos(t * 1.15) * 0.05 * Math.abs(jiggle) - jiggle * 0.24;
            return [baseScale * (1 + s1 * 0.45), baseScale * (1 + s2), baseScale * (1 + s1)];
        }
        if (mode === 'squash') {
            return [baseScale * (1 + Math.abs(jiggle) * 0.30), baseScale * (1 - jiggle * 0.48), baseScale * (1 + jiggle * 0.52)];
        }
        return [baseScale, baseScale * (1 - jiggle * 0.28), baseScale * (1 + jiggle * 0.28)];
    }
}
