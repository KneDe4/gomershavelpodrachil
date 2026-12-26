/**
 * =============================================================================
 * ИНТЕРФЕЙС КАСТОМИЗАЦИИ АНИМЕ-ДЕВОЧЕК (GirlsCustomizerUI)
 * =============================================================================
 * Отвечает за окно выбора и настройки внешности девочек:
 * - Выбор конкретной девочки на карте
 * - Смена костюма (из GirlsConfig.OUTFIT_SKINS)
 * - Смена цветов одежды, волос и глаз (из GirlsConfig.COLOR_PALETTES)
 * - Пересборка 3D-модели и синхронизация по сети (multiplayer)
 *
 * Чтобы добавить новый костюм или цвет — редактируйте engine/config/girls-config.js
 * =============================================================================
 */

import { GirlsConfig } from '../config/girls-config.js';

export class GirlsCustomizerUI {
    /**
     * @param {object} deps
     * @param {() => Array} deps.getEntities - функция получения списка сущностей
     * @param {GirlsConfig} deps.girlsConfig - конфигурация девочек
     * @param {(ent: object) => void} deps.rebuildAnimeEntity - пересборка 3D-модели
     * @param {(msg: object) => void} deps.mpBroadcast - отправка изменений по сети
     * @param {(msg: string) => void} deps.showToast - показ уведомления
     */
    constructor({ getEntities, girlsConfig, rebuildAnimeEntity, mpBroadcast, showToast }) {
        this.getEntities = getEntities;
        this.girlsConfig = girlsConfig;
        this.rebuildAnimeEntity = rebuildAnimeEntity;
        this.mpBroadcast = mpBroadcast;
        this.showToast = showToast;
        this.selectedGirlEntity = null;
    }

    /** Инициализирует DOM-элементы окна кастомизации девочек */
    init() {
        const girlEntities = this.getGirlEntities();
        if (girlEntities.length > 0 && !this.selectedGirlEntity) {
            this.selectedGirlEntity = girlEntities[0];
        }

        const selectorGrid = document.getElementById('girls-selector-grid');
        const nameLabel = document.getElementById('selected-girl-name');
        const outfitGrid = document.getElementById('girls-outfit-grid');

        if (selectorGrid) {
            this.renderGirlSelector(selectorGrid, nameLabel, girlEntities);
        }

        if (outfitGrid) {
            this.renderOutfitButtons(outfitGrid);
        }

        this.renderColorPalette('girls-shirt-colors', GirlsConfig.COLOR_PALETTES.shirt, 'shirtColor');
        this.renderColorPalette('girls-hair-colors', GirlsConfig.COLOR_PALETTES.hair, 'hairColor');
        this.renderColorPalette('girls-eye-colors', GirlsConfig.COLOR_PALETTES.eyes, 'eyeColor');
    }

    /** Возвращает всех женских аниме-персонажей, присутствующих в мире */
    getGirlEntities() {
        return this.getEntities().filter(
            (e) => e.kind === 'anime' && e.config && e.config.silhouette === 'female'
        );
    }

    /** Отрисовывает кнопки выбора девочки */
    renderGirlSelector(selectorGrid, nameLabel, girlEntities) {
        selectorGrid.innerHTML = '';
        girlEntities.forEach((ent) => {
            const btn = document.createElement('button');
            const isSelected = ent === this.selectedGirlEntity;
            btn.className = `mc-btn py-1.5 px-1.5 rounded-lg text-[10px] font-bold truncate ${
                isSelected ? 'border-fuchsia-400 bg-fuchsia-800/80' : ''
            }`;
            btn.textContent = ent.name;
            btn.onclick = () => {
                this.selectedGirlEntity = ent;
                if (nameLabel) nameLabel.textContent = ent.name;
                this.renderGirlSelector(selectorGrid, nameLabel, girlEntities);
            };
            selectorGrid.appendChild(btn);
        });
        if (this.selectedGirlEntity && nameLabel) {
            nameLabel.textContent = this.selectedGirlEntity.name;
        }
    }

    /** Отрисовывает кнопки готовых костюмов из GirlsConfig.OUTFIT_SKINS */
    renderOutfitButtons(outfitGrid) {
        outfitGrid.innerHTML = '';
        GirlsConfig.OUTFIT_SKINS.forEach((skin) => {
            const btn = document.createElement('button');
            btn.className = 'mc-btn py-1.5 px-2 rounded-lg text-[10px] font-bold text-left';
            btn.textContent = skin.label;
            btn.onclick = () => {
                const girl = this.selectedGirlEntity;
                if (!girl) return;
                this.girlsConfig.applyOutfitSkin(girl.config, skin);
                this.applyAndBroadcast(girl);
                this.showToast(`${girl.name}: ${skin.label}`);
            };
            outfitGrid.appendChild(btn);
        });
    }

    /** Отрисовывает кружки выбора цвета для указанного свойства внешности */
    renderColorPalette(containerId, palette, prop) {
        const el = document.getElementById(containerId);
        if (!el) return;
        el.innerHTML = '';
        palette.forEach((hex) => {
            const dot = document.createElement('button');
            dot.className = 'w-6 h-6 rounded-full border-2 border-white/50 shadow';
            dot.style.backgroundColor = hex;
            dot.onclick = () => {
                const girl = this.selectedGirlEntity;
                if (!girl) return;
                girl.config[prop] = hex;
                this.applyAndBroadcast(girl);
            };
            el.appendChild(dot);
        });
    }

    /** Пересобирает 3D-модель девочки и рассылает смену скина в мультиплеер */
    applyAndBroadcast(girl) {
        this.rebuildAnimeEntity(girl);
        this.mpBroadcast({
            type: 'skin',
            netId: girl.netId,
            config: Object.assign({}, girl.config)
        });
    }
}
