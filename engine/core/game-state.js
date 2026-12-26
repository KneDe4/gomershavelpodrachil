/**
 * =============================================================================
 * ХРАНИЛИЩЕ СОСТОЯНИЯ ИГРЫ (GameState)
 * =============================================================================
 * Единое место для изменяемого состояния игры:
 * - Состояние мира (worldDirty, worldReady)
 * - Параметры тела и деформации девочек (из GirlsConfig.DEFAULT_BODY_PARAMS)
 * - Состояние взаимодействия (carriedEntity, shakeMode, strokeArmMode, patTimer)
 * - Мини-игра ритм-тряски (mgCursorPos, mgCombo, mgScore, mgBoostMult)
 * - Сейф-мод и отладочные параметры
 * =============================================================================
 */

import { GirlsConfig } from '../config/girls-config.js';

export class GameState {
    constructor(THREE) {
        const defaults = GirlsConfig.DEFAULT_BODY_PARAMS;

        // Мир
        this.worldDirty = true;
        this.worldReady = false;
        this.blockSceneRebuildScheduled = false;
        this.blockInstanceMap = new Map();
        this.dynamicBlockMeshes = new Map();
        this.zeroMat4 = new THREE.Matrix4();
        this.zeroMat4.makeScale(0, 0, 0);

        // Параметры тела и деформации девочек
        this.animeBustScale = defaults.bustScale;
        this.animeBustX = defaults.bustX;
        this.animeBustY = defaults.bustY;
        this.animeBustZ = defaults.bustZ;
        this.animeWaistScale = defaults.waistScale;
        this.animeButtScale = defaults.buttScale;
        this.animeButtX = defaults.buttX;
        this.animeButtY = defaults.buttY;
        this.animeButtZ = defaults.buttZ;
        this.animeBustJiggleMult = defaults.bustJiggleMult;
        this.animeButtJiggleMult = defaults.buttJiggleMult;
        this.animeBustDeformMode = defaults.bustDeformMode;
        this.animeButtDeformMode = defaults.buttDeformMode;
        this.buttDeformTrigger = defaults.buttDeformTrigger;
        this.buttDeformStrength = defaults.buttDeformStrength;
        this.buttDeformRadius = defaults.buttDeformRadius;
        this.buttDeformWrap = defaults.buttDeformWrap;
        this.udTriggerOffY = defaults.udTriggerOffY;
        this.udTriggerOffZ = defaults.udTriggerOffZ;
        this.udTriggerRadius = defaults.udTriggerRadius;
        this.udTriggerAngleDeg = defaults.udTriggerAngleDeg;
        this.udTriggerVisible = defaults.udTriggerVisible;
        this.heldGirlScale = defaults.heldGirlScale;

        // Игровые флаги
        this.autoJump = false;
        this.safeMode = false;
        this.cameraMode = 0;
        this.isEditorOpen = false;
        this.editorPreviewYaw = 0;
        this.uiModePreference = 'auto';

        // Отладка (L — левитация девочек)
        this.debugLevitate = false;
        this.debugLiftY = 0.8;
        this.debugSpinSpeed = 0.0;
        this.debugRotX = 0;
        this.debugRotY = 0;
        this.debugRotZ = 0;

        // Отладочный триггер
        this.trigX = 0.0;
        this.trigY = -0.06;
        this.trigZ = -0.15;
        this.trigRadius = 0.25;
        const trigDebugGeo = new THREE.SphereGeometry(0.08, 16, 12);
        const trigDebugMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.75 });
        this.trigDebugMesh = new THREE.Mesh(trigDebugGeo, trigDebugMat);
        this.trigDebugMesh.visible = false;

        // Взаимодействие с сущностями
        this.carriedEntity = null;
        this.coShakingEntity = null;
        this.coShakeActive = false;
        this.coShakeMode = 'none';
        this.shakeMode = 'none';
        this.shakeDuration = 0;
        this.shakePhase = 0;
        this.shakeSpeedMult = 1.0;
        this.climaxState = { active: false, timer: 0, confettiTimer: 0 };

        // Смещение и поворот удерживаемой девочки
        this.heldOffsetY = -0.60;
        this.heldOffsetZ = 0.70;
        this.heldRotDegX = 0;
        this.heldRotDegY = 0;
        this.heldRotDegZ = 0;

        // 3-я рука
        this.thirdArmOffsetY = -0.30;
        this.thirdArmLength = 1.0;
        this.thirdArmUdAngleDeg = 0;
        this.thirdArmVisible = true;
        this.strokeArmMode = false;
        this.strokeArmPos = 0.5;
        this.strokePhase = 0;
        this.strokeClimaxTriggered = false;
        this.strokeClimaxTimer = 0;

        // Анимации рук/шлепка/тряски
        this.armSwingTimer = 0;
        this.patTimer = 0;
        this.patSide = 'right';
        this.patHitPlayed = false;
        this.cheekJiggleTimer = 0;
        this.cheekJiggleSide = 'right';
        this.bustJiggleTimer = 0;
        this.shoutTimeLeft = 0;

        // Мини-игра ритм-тряски
        this.mgCursorPos = 50;
        this.mgCursorDir = 1;
        this.mgCombo = 1;
        this.mgScore = 0;
        this.mgBoostMult = 1.0;
        this.mgActiveBtnIndex = 1;

        // Движение, сущности и частицы
        this.moveState = { forward: false, backward: false, left: false, right: false, jump: false };
        this.entities = [];
        this.registeredFemaleMeshes = [];
        this.confettiParticles = [];
    }
}
