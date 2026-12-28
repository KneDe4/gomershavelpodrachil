/**
 * =============================================================================
 * СБОРЩИК 3D-РИГОВ ПЕРСОНАЖЕЙ И ДЕВОЧЕК (HumanoidRigBuilder)
 * =============================================================================
 * Отвечает за построение гуманоидных 3D-моделей, загрузку GLB-моделей девочек, плавные руки и привязку частей тела.
 * Для настройки списка девочек и их масштабов используйте engine/config/girls-config.js
 * =============================================================================
 */

export class HumanoidRigBuilder {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
ctx.playerSkinConfig = Object.assign({}, ctx.PRESETS.bald_man);

                // =================================================================
                // СБОРКА ДЕТАЛИЗИРОВАННОЙ 3D-МОДЕЛИ ПЕРСОНАЖА
                // =================================================================

                console.warn('[FEMALE_BODY_JSON] Загружен в startGameEngine');


                ctx.buildHumanoidRig = function buildHumanoidRig(cfg, options = {}) {
                    const isPlayer = !!options.isPlayer;
                    const root = new ctx.THREE.Group();
                    if (cfg && cfg.glbUrl) {
                        const bodyPivot = new ctx.THREE.Group();
                        if (isPlayer) bodyPivot.position.y = (cfg.silhouette !== 'female') ? 1.22 : 0.90;
                        const torsoGroup = new ctx.THREE.Group();
                        const headGroup = new ctx.THREE.Group();
                        const leftArmPivot = new ctx.THREE.Group();
                        const rightArmPivot = new ctx.THREE.Group();
                        const leftLegPivot = new ctx.THREE.Group();
                        const rightLegPivot = new ctx.THREE.Group();
                        const leftArmTrigger = new ctx.THREE.Object3D();
                        const rightArmTrigger = new ctx.THREE.Object3D();
                        leftArmTrigger.name = 'GLB_LeftHandTrigger';
                        rightArmTrigger.name = 'GLB_RightHandTrigger';
                        const glbChestAnchor = new ctx.THREE.Group();
                        const glbHipsAnchor = new ctx.THREE.Group();
                        const _defaultGlbSkin = (window._glbSkinColorOverride) || (cfg && cfg.skinColor) || '#f2dfd8';
                        const glbSkinMat = new ctx.THREE.MeshPhongMaterial({ color: _defaultGlbSkin, shininess: 14, specular: 0x1a1a1a });
                        glbSkinMat.userData._isGlbSkinMat = true;
                        const glbSphere = new ctx.THREE.SphereGeometry(0.115, 22, 16);
                        const glbLeftBreast = new ctx.THREE.Mesh(glbSphere, glbSkinMat);
                        const glbRightBreast = new ctx.THREE.Mesh(glbSphere, glbSkinMat);
                        const glbLeftButtGeo = glbSphere.clone();
                        const glbRightButtGeo = glbSphere.clone();
                        glbLeftButtGeo.userData._origPos = new Float32Array(glbLeftButtGeo.attributes.position.array);
                        glbRightButtGeo.userData._origPos = new Float32Array(glbRightButtGeo.attributes.position.array);
                        const glbLeftButt = new ctx.THREE.Mesh(glbLeftButtGeo, glbSkinMat);
                        const glbRightButt = new ctx.THREE.Mesh(glbRightButtGeo, glbSkinMat);
                        glbLeftBreast.position.set(0.085, 0.08, 0.11);
                        glbRightBreast.position.set(-0.085, 0.08, 0.11);
                        glbLeftButt.position.set(0.085, -0.02, -0.10);
                        glbRightButt.position.set(-0.085, -0.02, -0.10);
                        const _hideGlbSpheres = !!(cfg && (cfg.isHlapetenSkin || /hlapeten\.glb/i.test(cfg.glbUrl || '')));
                        glbLeftBreast.visible = !_hideGlbSpheres;
                        glbRightBreast.visible = !_hideGlbSpheres;
                        glbLeftButt.visible = !_hideGlbSpheres;
                        glbRightButt.visible = !_hideGlbSpheres;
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
                        const _qTmp = new ctx.THREE.Quaternion();
                        const _qParentInv = new ctx.THREE.Quaternion();
                        const _qDelta = new ctx.THREE.Quaternion();
                        const _eTmp = new ctx.THREE.Euler(0, 0, 0, 'XYZ');
                        const _vTmp = new ctx.THREE.Vector3();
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
                        let thirdArmPivot = null;
                        let thirdArmMesh = null;
                        let thirdArmTip = null;
                        if (isPlayer) {
                            thirdArmPivot = new ctx.THREE.Group();
                            thirdArmPivot.position.set(0, 0.08 + ctx.thirdArmOffsetY, 0.13);
                            const armMat3 = new ctx.THREE.MeshLambertMaterial({ color: cfg.armColor || cfg.skinColor || '#f472b6' });
                            thirdArmMesh = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.048, 0.048, 0.56, 20), armMat3);
                            thirdArmMesh.rotation.x = Math.PI * 0.5;
                            thirdArmMesh.position.set(0, 0, 0.28);
                            thirdArmTip = new ctx.THREE.Object3D();
                            thirdArmTip.position.set(0, 0, 0.56);
                            const thirdArmBall = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.052, 18, 14), armMat3);
                            thirdArmTip.add(thirdArmBall);
                            thirdArmPivot.add(thirdArmMesh, thirdArmTip);
                            bodyPivot.add(thirdArmPivot);
                        }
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
                            thirdArmPivot,
                            thirdArmMesh,
                            thirdArmTip,
                            leftHand: leftArmTrigger,
                            rightHand: rightArmTrigger,
                            isFemale: !_hideGlbSpheres,
                            isGlb: true,
                            leftBreast: glbLeftBreast,
                            rightBreast: glbRightBreast,
                            leftButt: glbLeftButt,
                            rightButt: glbRightButt,
                            shoutMouth: null,
                            normalMouth: null,
                            updateProportions(bust = 1, waist = 1, jiggle = 0, waistFlex = 0, butt = (typeof ctx.animeButtScale !== 'undefined' ? ctx.animeButtScale : 1)) {
                                if (_hideGlbSpheres) {
                                    glbLeftBreast.visible = false;
                                    glbRightBreast.visible = false;
                                    glbLeftButt.visible = false;
                                    glbRightButt.visible = false;
                                    return;
                                }
                                const b = Math.max(0.01, bust || 1);
                                const j = jiggle || 0;
                                glbLeftBreast.visible = b > 0.02;
                                glbRightBreast.visible = b > 0.02;
                                const sL = window._calcBustScale ? window._calcBustScale(b, j, 1) : [b, b * (1 - j * 0.25), b * (1 + j * 0.25)];
                                const sR = window._calcBustScale ? window._calcBustScale(b, j, -1) : [b, b * (1 - j * 0.25), b * (1 + j * 0.25)];
                                glbLeftBreast.scale.set(sL[0], sL[1], sL[2]);
                                glbRightBreast.scale.set(sR[0], sR[1], sR[2]);
                                const bsx = (typeof ctx.animeBustX !== 'undefined' ? ctx.animeBustX : 0);
                                const bsy = (typeof ctx.animeBustY !== 'undefined' ? ctx.animeBustY : 0);
                                const bsz = (typeof ctx.animeBustZ !== 'undefined' ? ctx.animeBustZ : 0);
                                glbLeftBreast.position.set(0.085 + bsx, 0.08 + bsy, 0.11 + bsz);
                                glbRightBreast.position.set(-(0.085 + bsx), 0.08 + bsy, 0.11 + bsz);
                                const bt = Math.max(0, butt ?? 1);
                                const bj = j * (typeof ctx.animeButtJiggleMult !== 'undefined' ? ctx.animeButtJiggleMult : 1);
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
                                const bx = (buttSrc ? buttSrc.x : (isHeldNow ? (typeof ctx.animeButtX !== 'undefined' ? ctx.animeButtX : 0.03) : 0.01)) + (window._buttSpread || 0);
                                const by = buttSrc ? buttSrc.y : (isHeldNow ? (typeof ctx.animeButtY !== 'undefined' ? ctx.animeButtY : 0.06) : 0.07);
                                const bz = buttSrc ? buttSrc.z : (isHeldNow ? (typeof ctx.animeButtZ !== 'undefined' ? ctx.animeButtZ : 0.13) : 0.07);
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
                                rigObj._glbWalkSpeed = spd;
                                if (bones.hips) {
                                    bodyPivot.position.y = Math.abs(Math.cos(walk)) * 0.025 * spd;
                                }
                                const isHeldScale = bodyPivot.rotation.x > 0.5;
                                const targetGirlScale = isHeldScale
                                    ? (typeof window._girlHeldScale === 'number' ? window._girlHeldScale : 0.45)
                                    : (typeof window._girlWorldScale === 'number' ? window._girlWorldScale : 0.30);
                                if (root && Math.abs(root.scale.x - targetGirlScale) > 0.001) {
                                    root.scale.setScalar(targetGirlScale);
                                }
                            }
                        };
                        const loadGltfLoaderScript = () => {
                            if (window.THREE && typeof window.THREE.GLTFLoader === 'function') {
                                return Promise.resolve(true);
                            }
                            if (window._gltfLoaderPromise) return window._gltfLoaderPromise;
                            const urls = [
                                'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/GLTFLoader.js',
                                'https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js'
                            ];
                            window._gltfLoaderPromise = new Promise((resolve) => {
                                const tryIdx = (idx) => {
                                    if (window.THREE && typeof window.THREE.GLTFLoader === 'function') {
                                        resolve(true);
                                        return;
                                    }
                                    if (idx >= urls.length) {
                                        console.warn('[GLB_MODEL] Не удалось загрузить GLTFLoader.js ни с одного CDN');
                                        window._gltfLoaderPromise = null;
                                        resolve(false);
                                        return;
                                    }
                                    const sc = document.createElement('script');
                                    sc.src = urls[idx];
                                    sc.crossOrigin = 'anonymous';
                                    sc.onload = () => {
                                        if (window.THREE && typeof window.THREE.GLTFLoader === 'function') {
                                            if (typeof window._patchGltfLoaderCache === 'function') window._patchGltfLoaderCache();
                                            resolve(true);
                                        } else {
                                            tryIdx(idx + 1);
                                        }
                                    };
                                    sc.onerror = () => tryIdx(idx + 1);
                                    document.head.appendChild(sc);
                                };
                                tryIdx(0);
                            });
                            return window._gltfLoaderPromise;
                        };
                        const myLoadEngineId = ctx.myEngineId;
                        const startGlbLoad = () => {
                            if (window._engineInstanceId !== myLoadEngineId) return;
                            if (!window.THREE || window.THREE.isSoftwareShim) {
                                // Ждём подключения реального WebGL Three.js
                                setTimeout(startGlbLoad, 150);
                                return;
                            }
                            if (typeof window.THREE.GLTFLoader !== 'function') {
                                loadGltfLoaderScript().then((ok) => {
                                    if (ok) startGlbLoad();
                                });
                                return;
                            }
                            const gltfLoader = new window.THREE.GLTFLoader();
                            const _onGlbLoaded = (gltf) => {
                                const model = gltf.scene;
                                model.rotation.x = 0;
                                const glbUrlLoad = (cfg && cfg.glbUrl) || '';
                                const isHlapetenSkin = /hlapeten\.glb/i.test(glbUrlLoad);
                                const charKeyLoad = /prinz_eugen/i.test(glbUrlLoad) ? 'prinz_eugen' : (/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test(glbUrlLoad) ? 'ichinose_asuna' : (/nieko/i.test(glbUrlLoad) ? 'nieko' : null));
                                const charScale = isHlapetenSkin
                                    ? 0.95
                                    : (charKeyLoad && window.CHARACTER_BODY_HOLD_CONFIGS && window.CHARACTER_BODY_HOLD_CONFIGS[charKeyLoad]
                                        ? window.CHARACTER_BODY_HOLD_CONFIGS[charKeyLoad].scale
                                        : (/prinz_eugen/i.test(glbUrlLoad) ? 0.85 : 1.18));
                                model.scale.setScalar(charScale);
                                model.position.set(0, isHlapetenSkin ? 0 : -0.08, 0);
                                model.updateMatrixWorld(true);
                                const allGlbBones = [];
                                let wasRakActive = false;
                                model.traverse((o) => {
                                    if (isHlapetenSkin && o.name && o.name.includes(':')) o.name = o.name.replace(/:/g, '');
                                    if (o.isBone && o.name) {
                                        allGlbBones.push({
                                            bone: o,
                                            name: o.name,
                                            cleanName: o.name.replace(/\./g, ''),
                                            baseName: o.name.replace(/_\d+$/, '').replace(/\./g, ''),
                                            baseQuat: o.quaternion.clone()
                                        });
                                    }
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
                                                const nm = new ctx.THREE.MeshLambertMaterial({
                                                    name: m.name || '',
                                                    color: m.color ? m.color.clone() : new ctx.THREE.Color(0xffffff),
                                                    map: m.map || null,
                                                    transparent: !!m.transparent,
                                                    opacity: m.opacity !== undefined ? m.opacity : 1,
                                                    alphaTest: m.alphaTest || 0,
                                                    side: ctx.THREE.DoubleSide,
                                                    skinning: !!o.isSkinnedMesh,
                                                    morphTargets: !!(o.morphTargetInfluences && o.morphTargetInfluences.length)
                                                });
                                                return nm;
                                            }
                                            m.side = ctx.THREE.DoubleSide;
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
                                            const pq = new ctx.THREE.Quaternion();
                                            if (o.parent) o.parent.getWorldQuaternion(pq);
                                            boneParentWorldQuat[key] = pq;
                                        };
                                        if (/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') && /^BackHair/i.test(n)) {
                                            o.scale.set(1.0, 0.38, 0.38);
                                            if (!bones.backHair) saveBone('backHair');
                                        }
                                        if (/^(Hips|J_Bip_C_Hips|mixamorigHips$)/i.test(n) && !bones.hips) { saveBone('hips'); boneBaseScale.hips = o.scale.clone(); }
                                        else if (/^(Chest|J_Bip_C_UpperChest|J_Bip_C_Chest|mixamorigSpine2$)/i.test(n) && !bones.chest) saveBone('chest');
                                        else if (/^(Head_|J_Bip_C_Head_\d+$|mixamorigHead$)/i.test(n) && !bones.head) saveBone('head');
                                        else if (/^(LeftEye_|J_Adj_L_FaceEye_\d+$|Eye[._]?L_)/i.test(n) && !bones.eyeL) saveBone('eyeL');
                                        else if (/^(RightEye_|J_Adj_R_FaceEye_\d+$|Eye[._]?R_)/i.test(n) && !bones.eyeR) saveBone('eyeR');
                                        else if (/^(Upper_arm_L|J_Bip_L_UpperArm_\d+$|Arm[._]?L_|mixamorigLeftArm$)/i.test(n) && !bones.armL) saveBone('armL');
                                        else if (/^(Upper_arm_R|J_Bip_R_UpperArm_\d+$|Arm[._]?R_|mixamorigRightArm$)/i.test(n) && !bones.armR) saveBone('armR');
                                        else if (/^(Lower_arm_L_|J_Bip_L_LowerArm_\d+$|Elbow[._]?L_|mixamorigLeftForeArm$)/i.test(n) && !bones.foreL) saveBone('foreL');
                                        else if (/^(Lower_arm_R_|J_Bip_R_LowerArm_\d+$|Elbow[._]?R_|mixamorigRightForeArm$)/i.test(n) && !bones.foreR) saveBone('foreR');
                                        else if ((/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') ? /^Leg[._]?L_/i : /^(Upper_leg_L|J_Bip_L_UpperLeg_\d+$|Thigh[._]?L_|mixamorigLeftUpLeg$)/i).test(n) && !bones.legL) saveBone('legL');
                                        else if ((/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') ? /^Leg[._]?R_/i : /^(Upper_leg_R|J_Bip_R_UpperLeg_\d+$|Thigh[._]?R_|mixamorigRightUpLeg$)/i).test(n) && !bones.legR) saveBone('legR');
                                        else if ((/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') ? /^Knee[._]?L_/i : /^(lower_leg_L_|J_Bip_L_LowerLeg_\d+$|Leg[._]?L_|mixamorigLeftLeg$)/i).test(n) && !bones.shinL) saveBone('shinL');
                                        else if ((/ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '') ? /^Knee[._]?R_/i : /^(lower_leg_R_|J_Bip_R_LowerLeg_\d+$|Leg[._]?R_|mixamorigRightLeg$)/i).test(n) && !bones.shinR) saveBone('shinR');
                                        else if (/^(Oppi_L_|J_Sec_L_Bust1_|Boob\.?L_(?!end))/i.test(n) && !bones.oppiL) { saveBone('oppiL'); boneBaseScale.oppiL = o.scale.clone(); }
                                        else if (/^(Oppi_R_|J_Sec_R_Bust1_|Boob\.?R_(?!end))/i.test(n) && !bones.oppiR) { saveBone('oppiR'); boneBaseScale.oppiR = o.scale.clone(); }
                                        else if (/^Butt\.?L_(?!end)/i.test(n) && !bones.buttL) { saveBone('buttL'); boneBaseScale.buttL = o.scale.clone(); }
                                        else if (/^Butt\.?R_(?!end)/i.test(n) && !bones.buttR) { saveBone('buttR'); boneBaseScale.buttR = o.scale.clone(); }
                                        else if (/^(Hand_L_|J_Bip_L_Hand_\d+$|Wrist[._]?L_|mixamorigLeftHand$)/i.test(n) && !bones.handL) { saveBone('handL'); leftArmTrigger.position.set(0, 0.05, 0); o.add(leftArmTrigger); }
                                        else if (/^(Hand_R_|J_Bip_R_Hand_\d+$|Wrist[._]?R_|mixamorigRightHand$)/i.test(n) && !bones.handR) { saveBone('handR'); rightArmTrigger.position.set(0, 0.05, 0); o.add(rightArmTrigger); }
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
                                const applyRakPose = () => {
                                    if (!window._rakFbxData || !window._rakFbxData.bones) return false;
                                    wasRakActive = true;
                                    const fbxBones = window._rakFbxData.bones;
                                    for (let bi = 0; bi < allGlbBones.length; bi++) {
                                        const bEntry = allGlbBones[bi];
                                        if (/^Hips/i.test(bEntry.name)) continue;
                                        const fb = fbxBones[bEntry.name] || fbxBones[bEntry.cleanName] || fbxBones[bEntry.baseName];
                                        if (fb) bEntry.bone.quaternion.copy(fb.quaternion);
                                    }
                                    model.updateMatrixWorld(true);
                                    return true;
                                };
                                rigObj.applyRakPose = applyRakPose;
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
                                        const isRakActive = !!rigObj._remoteRakActive || (typeof ctx.shakeMode !== 'undefined' && ctx.shakeMode === 'rak' && typeof ctx.carriedEntity !== 'undefined' && ctx.carriedEntity && ctx.carriedEntity.rig === rigObj);
                                        if (isHlapetenSkin && !isRakActive && !(isPlayer && ctx.activeEmote)) {
                                            return;
                                        }
                                        if (isRakActive && applyRakPose()) {
                                            return;
                                        }
                                        if (wasRakActive) {
                                            wasRakActive = false;
                                            for (let bi = 0; bi < allGlbBones.length; bi++) {
                                                allGlbBones[bi].bone.quaternion.copy(allGlbBones[bi].baseQuat);
                                            }
                                            model.updateMatrixWorld(true);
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
                                            const isUdHug = (typeof ctx.shakeMode !== 'undefined' && ctx.shakeMode === 'ud' && typeof ctx.carriedEntity !== 'undefined' && ctx.carriedEntity && ctx.carriedEntity.rig === rigObj);
                                            const isUd2Pose = (typeof ctx.shakeMode !== 'undefined' && ctx.shakeMode === 'ud2' && typeof ctx.carriedEntity !== 'undefined' && ctx.carriedEntity && ctx.carriedEntity.rig === rigObj);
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
                                            const walkSpd = rigObj._glbWalkSpeed || 0;
                                            const walkAnimKey = /kakudate_karin|exia|hayase_yuuka|prinz_eugen|nieko|custom_girl/i.test((cfg && cfg.glbUrl) || '') ? 'walk3' : 'walk2';
                                            const wp = (walkSpd > 0.05 && window._walkFbxPoses) ? window._walkFbxPoses[walkAnimKey] : null;
                                            const isNiekoWalk = /nieko/i.test((cfg && cfg.glbUrl) || '');
                                            const curArmDown = isNiekoWalk ? 0 : armRestDown;
                                            if (wp) {
                                                applyCharSpaceRot('legL', cl(wp.legL.x * walkSpd, 1.55), 0, cl(wp.legL.z * walkSpd, 0.6));
                                                applyCharSpaceRot('legR', cl(wp.legR.x * walkSpd, 1.55), 0, cl(wp.legR.z * walkSpd, 0.6));
                                                if (bones.shinL) applyCharSpaceRot('shinL', cl(wp.legL.shin * walkSpd, 1.45), 0, 0);
                                                if (bones.shinR) applyCharSpaceRot('shinR', cl(wp.legR.shin * walkSpd, 1.45), 0, 0);
                                                if (bones.foreL) applyCharSpaceRot('foreL', isNiekoWalk ? 1.05 : -cl(wp.armL.fore * walkSpd, 1.2), isNiekoWalk ? -0.25 : 0, isNiekoWalk ? 0.35 : 0);
                                                if (bones.foreR) applyCharSpaceRot('foreR', -cl(wp.armR.fore * walkSpd, 1.2), 0, 0);
                                                applyCharSpaceRot('armL', cl(wp.armL.x * walkSpd, 1.35), 0, -curArmDown + cl(wp.armL.z * walkSpd, 0.45));
                                                applyCharSpaceRot('armR', cl(wp.armR.x * walkSpd, 1.35), 0, curArmDown + cl(wp.armR.z * walkSpd, 0.45));
                                            } else {
                                                applyCharSpaceRot('legL', cl(rigObj.leftLegPivot.rotation.x + glbWalkSwing, 1.55), 0, 0);
                                                applyCharSpaceRot('legR', cl(rigObj.rightLegPivot.rotation.x - glbWalkSwing, 1.55), 0, 0);
                                                if (bones.shinL) applyCharSpaceRot('shinL', 0, 0, 0);
                                                if (bones.shinR) applyCharSpaceRot('shinR', 0, 0, 0);
                                                if (bones.foreL) applyCharSpaceRot('foreL', isNiekoWalk ? 1.05 : 0, isNiekoWalk ? -0.25 : 0, isNiekoWalk ? 0.35 : 0);
                                                if (bones.foreR) applyCharSpaceRot('foreR', 0, 0, 0);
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
                                            }
                                            for (let fi = 0; fi < fingerBones.length; fi++) {
                                                fingerBones[fi].bone.quaternion.copy(fingerBones[fi].restQuat);
                                            }
                                        }
                                        // Panting mouth & blissful half-closed eyes while shaking
                                        const isShakingNow = (typeof ctx.shakeMode !== 'undefined' && ctx.shakeMode !== 'none' && typeof ctx.carriedEntity !== 'undefined' && ctx.carriedEntity && ctx.carriedEntity.rig === rigObj);
                                        if (faceMorphMesh && faceMorphMesh.morphTargetInfluences) {
                                            const mt = faceMorphMesh.morphTargetInfluences;
                                            if (isShakingNow) {
                                                const pt = (typeof ctx.shakePhase !== 'undefined' ? ctx.shakePhase : performance.now() * 0.008);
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
                                                dot = new ctx.THREE.Mesh(
                                                    new ctx.THREE.SphereGeometry(0.10, 14, 12),
                                                    new ctx.THREE.MeshBasicMaterial({ color: colorHex, depthTest: false, depthWrite: false, fog: false, transparent: true, opacity: 0.95 })
                                                );
                                                dot.renderOrder = 9999;
                                                dot.frustumCulled = false;
                                                host.add(dot);
                                                host.userData['_jiggleDot_' + key] = dot;
                                            }
                                            if (!ensureBoneDot._tmp) ensureBoneDot._tmp = new ctx.THREE.Vector3();
                                            bone.getWorldPosition(ensureBoneDot._tmp);
                                            host.worldToLocal(ensureBoneDot._tmp);
                                            dot.position.copy(ensureBoneDot._tmp);
                                        };
                                        const isPrinzJiggle = /prinz_eugen|ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '');
                                        if (isPrinzJiggle && ((bones.oppiL && boneBaseScale.oppiL) || (bones.oppiR && boneBaseScale.oppiR))) {
                                            ensureBoneDot('oppiL', bones.oppiL, 0x00e5ff);
                                            ensureBoneDot('oppiR', bones.oppiR, 0x00e5ff);
                                            const bMul = Math.max(0.4, Math.min(2.5, typeof ctx.animeBustScale !== 'undefined' ? ctx.animeBustScale : 1));
                                            const bjMul = typeof ctx.animeBustJiggleMult !== 'undefined' ? ctx.animeBustJiggleMult : 1;
                                            let jWave = 0;
                                            if (isShakingNow) {
                                                const pt = typeof ctx.shakePhase !== 'undefined' ? ctx.shakePhase : performance.now() * 0.016;
                                                jWave = Math.sin(pt - 0.45) * 0.72 * bjMul;
                                            } else if (Math.abs(glbWalkSwing) > 0.01) {
                                                jWave = glbWalkSwing * 0.35 * bjMul;
                                            }
                                            const jPhase = typeof ctx.shakePhase !== 'undefined' ? ctx.shakePhase : performance.now() * 0.016;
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
                                            const btMul = Math.max(0.4, Math.min(2.5, typeof ctx.animeButtScale !== 'undefined' ? ctx.animeButtScale : 1));
                                            const btjMul = typeof ctx.animeButtJiggleMult !== 'undefined' ? ctx.animeButtJiggleMult : 1;
                                            let btWave = 0;
                                            if (isShakingNow) {
                                                const pt = typeof ctx.shakePhase !== 'undefined' ? ctx.shakePhase : performance.now() * 0.016;
                                                btWave = Math.sin(pt - 0.65) * 0.82 * btjMul;
                                            } else if (Math.abs(glbWalkSwing) > 0.01) {
                                                btWave = glbWalkSwing * 0.40 * btjMul;
                                            }
                                            const btPhase = typeof ctx.shakePhase !== 'undefined' ? ctx.shakePhase : performance.now() * 0.016;
                                            const btPatAmt = (typeof ctx.patTimer !== 'undefined' && ctx.patTimer > 0) ? Math.sin((1 - Math.max(0, ctx.patTimer / 0.24)) * Math.PI * 3.0) * (ctx.patTimer / 0.24) : 0;
                                            const btPatL = (typeof ctx.patSide !== 'undefined' && ctx.patSide === 'left') ? btPatAmt : btPatAmt * 0.35;
                                            const btPatR = (typeof ctx.patSide !== 'undefined' && ctx.patSide === 'right') ? btPatAmt : btPatAmt * 0.35;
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
                                        const isHeldNiekoPose = (typeof ctx.carriedEntity !== 'undefined' && ctx.carriedEntity && ctx.carriedEntity.rig === rigObj && (typeof ctx.shakeMode === 'undefined' || ctx.shakeMode === 'none' || ctx.shakeMode === 'fb'));
                                        if (isNiekoGlb && isHeldNiekoPose) {
                                            const d2rN = Math.PI / 180;
                                            if (bones.armL) applyCharSpaceRot('armL', 96 * d2rN, 18 * d2rN, 0);
                                            if (bones.armR) applyCharSpaceRot('armR', 96 * d2rN, 31 * d2rN, 0);
                                            if (bones.foreL) applyCharSpaceRot('foreL', 26 * d2rN, 0, 0);
                                            if (bones.foreR) applyCharSpaceRot('foreR', -88 * d2rN, 0, 0);
                                        }
                                        // Default Ichinose Asuna arm pose when walking (not held) or held in G-mode (fb)
                                        const isAsunaGlb = /ichinose_asuna|wilhelmina|dalvi|cinderella|kakudate_karin|asuna_school|siren|exia|hayase_yuuka/i.test((cfg && cfg.glbUrl) || '');
                                        const isAsunaHeld = isBentPose || (typeof ctx.carriedEntity !== 'undefined' && ctx.carriedEntity && ctx.carriedEntity.rig === rigObj);
                                        const isAsunaHeldG = isAsunaHeld && (typeof ctx.shakeMode === 'undefined' || ctx.shakeMode === 'none' || ctx.shakeMode === 'fb');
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
                                                const sg = new ctx.THREE.SphereGeometry(0.045, 10, 8);
                                                const mL = new ctx.THREE.Mesh(sg, new ctx.THREE.MeshBasicMaterial({ color: 0x00ff88, depthTest: false, transparent: true, opacity: 0.9 }));
                                                const mR = new ctx.THREE.Mesh(sg, new ctx.THREE.MeshBasicMaterial({ color: 0xff3b9a, depthTest: false, transparent: true, opacity: 0.9 }));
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
                                if (isHlapetenSkin) {
                                    model.traverse((ch) => {
                                        if (ch.isMesh) {
                                            const srcMats = Array.isArray(ch.material) ? ch.material : [ch.material];
                                            const conv = srcMats.map((m) => {
                                                const hasMap = !!(m && m.map);
                                                if (hasMap && ctx.THREE.sRGBEncoding) m.map.encoding = ctx.THREE.sRGBEncoding;
                                                return new ctx.THREE.MeshLambertMaterial({
                                                    map: hasMap ? m.map : null,
                                                    emissive: hasMap ? new ctx.THREE.Color(0xffffff) : new ctx.THREE.Color(0x000000),
                                                    emissiveMap: hasMap ? m.map : null,
                                                    emissiveIntensity: hasMap ? 0.45 : 0,
                                                    color: new ctx.THREE.Color(0xffffff),
                                                    vertexColors: !hasMap && !!(ch.geometry && ch.geometry.attributes && ch.geometry.attributes.color),
                                                    skinning: !!ch.isSkinnedMesh,
                                                    side: ctx.THREE.DoubleSide
                                                });
                                            });
                                            ch.material = Array.isArray(ch.material) ? conv : conv[0];
                                            if (ch.geometry && !ch.geometry.attributes.normal) ch.geometry.computeVertexNormals();
                                        }
                                    });
                                    const hlapWrap = new ctx.THREE.Group();
                                    const initOx = (isPlayer && typeof window._glbModelOffX === 'number') ? window._glbModelOffX : -0.12;
                                    const initOy = (isPlayer && typeof window._glbModelOffY === 'number') ? window._glbModelOffY : 0.14;
                                    const initOz = (isPlayer && typeof window._glbModelOffZ === 'number') ? window._glbModelOffZ : 0.12;
                                    hlapWrap.position.set(initOx, -0.27 + initOy, initOz);
                                    hlapWrap.rotation.set(-110 * Math.PI / 180, 0, 0);
                                    hlapWrap.add(model);
                                    bodyPivot.add(hlapWrap);
                                    const hMixer = new ctx.THREE.AnimationMixer(model);
                                    let hAction = null;
                                    const hlapIdleState = [];
                                    const applyHlapWalk = (fbx) => {
                                        const fClip = fbx && fbx.animations && fbx.animations[0];
                                        if (!fClip) return;
                                        const qTracks = fClip.tracks
                                            .filter((tr) => tr.name && tr.name.endsWith('.quaternion'))
                                            .map((tr) => { const c = tr.clone(); c.name = c.name.replace(/:/g, ''); return c; });
                                        if (qTracks.length > 0) {
                                            const wc = new ctx.THREE.AnimationClip('hlapSkinWalk', fClip.duration, qTracks);
                                            hAction = hMixer.clipAction(wc);
                                            hAction.setLoop(ctx.THREE.LoopRepeat, Infinity);
                                            hAction.play();
                                            hAction.time = 0;
                                            hMixer.update(0.001);
                                            // Сохраняем неподвижную стойку (кадр 0) и чуть выводим руки вперёд один раз
                                            hlapIdleState.length = 0;
                                            model.traverse((b) => {
                                                if (b.isBone) {
                                                    const baseQ = b.quaternion.clone();
                                                    let standQ = baseQ.clone();
                                                    if (b === bones.armL || b === bones.armR) {
                                                        b.rotation.x += 0.22;
                                                        standQ = b.quaternion.clone();
                                                        b.quaternion.copy(baseQ);
                                                    }
                                                    hlapIdleState.push({ bone: b, baseQ, standQ });
                                                }
                                            });
                                        }
                                    };
                                    if (window._hlapetenFbxCached) {
                                        applyHlapWalk(window._hlapetenFbxCached);
                                    } else if (typeof ctx.THREE.FBXLoader === 'function') {
                                        new ctx.THREE.FBXLoader().load('/models/hlapeten.fbx', (fbx) => {
                                            window._hlapetenFbxCached = fbx;
                                            applyHlapWalk(fbx);
                                        });
                                    }
                                    rigObj.updateGlbBones = (dt = 0.016) => {
                                        if (isPlayer) {
                                            const ox = typeof window._glbModelOffX === 'number' ? window._glbModelOffX : -0.12;
                                            const oy = typeof window._glbModelOffY === 'number' ? window._glbModelOffY : 0.14;
                                            const oz = typeof window._glbModelOffZ === 'number' ? window._glbModelOffZ : 0.12;
                                            hlapWrap.position.set(ox, -0.27 + oy, oz);
                                        }
                                        const moving = isPlayer
                                            ? !!(ctx.player && ctx.player.vel && Math.hypot(ctx.player.vel.x, ctx.player.vel.z) > 0.35)
                                            : (Math.abs(rigObj.leftLegPivot.rotation.x) > 0.03 || (rigObj._glbWalkSpeed || 0) > 0.05);
                                        const usingEmote = isPlayer && !!ctx.activeEmote;
                                        if (hAction) {
                                            if (moving && !usingEmote) {
                                                hAction.setEffectiveWeight(1);
                                                hMixer.update(dt);
                                            } else {
                                                hAction.setEffectiveWeight(0);
                                                for (let hi = 0; hi < hlapIdleState.length; hi++) {
                                                    const st = hlapIdleState[hi];
                                                    st.bone.quaternion.copy(usingEmote ? st.baseQ : st.standQ);
                                                }
                                                if (usingEmote) {
                                                    if (bones.armL) bones.armL.quaternion.multiply(rigObj.leftArmPivot.quaternion);
                                                    if (bones.armR) bones.armR.quaternion.multiply(rigObj.rightArmPivot.quaternion);
                                                    if (bones.legL) bones.legL.quaternion.multiply(rigObj.leftLegPivot.quaternion);
                                                    if (bones.legR) bones.legR.quaternion.multiply(rigObj.rightLegPivot.quaternion);
                                                    if (bones.head) bones.head.quaternion.multiply(rigObj.headGroup.quaternion);
                                                }
                                            }
                                        }
                                    };
                                } else {
                                    if (isPlayer) {
                                        const prevUpdateOther = rigObj.updateGlbBones;
                                        rigObj.updateGlbBones = (dt = 0.016) => {
                                            const ox = typeof window._glbModelOffX === 'number' ? window._glbModelOffX : 0;
                                            const oy = typeof window._glbModelOffY === 'number' ? window._glbModelOffY : 0;
                                            const oz = typeof window._glbModelOffZ === 'number' ? window._glbModelOffZ : 0;
                                            model.position.set(ox, -0.08 + oy, oz);
                                            if (typeof prevUpdateOther === 'function') prevUpdateOther(dt);
                                        };
                                    }
                                    bodyPivot.add(model);
                                }
                                if (typeof window._applyGlbMeshFilter === 'function') {
                                    window._applyGlbMeshFilter(model);
                                }
                                if (typeof rigObj.updateProportions === 'function') {
                                    rigObj.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                                }
                                console.warn('[GLB_MODEL] Загружен:', cfg.glbUrl, 'bones:', Object.keys(bones));
                            };
                            let _glbRetries = 0;
                            const _glbKey = String(cfg.glbUrl || '').split('/').pop().split('?')[0].toLowerCase();
                            const _absGlbUrl = '/' + String(cfg.glbUrl || '').replace(/^\/+/, '');
                            window._glbBufCache = window._glbBufCache || {};
                            window._glbInFlight = window._glbInFlight || {};
                            const _onGlbErr = (err) => {
                                console.warn('[GLB_MODEL] Ошибка загрузки:', cfg.glbUrl, err);
                                if (_glbRetries < 2) {
                                    _glbRetries++;
                                    delete window._glbBufCache[_glbKey];
                                    delete window._glbInFlight[_glbKey];
                                    const directUrl = _absGlbUrl + (_absGlbUrl.includes('?') ? '&' : '?') + 'nocache=1';
                                    setTimeout(() => {
                                        if (window._engineInstanceId === myLoadEngineId) {
                                            _loadViaXhr(directUrl);
                                        }
                                    }, 800 * _glbRetries);
                                }
                            };
                            const _parseGlbBuffer = (buf) => {
                                try {
                                    gltfLoader.parse(buf, '/models/', _onGlbLoaded, _onGlbErr);
                                } catch (e) {
                                    _onGlbErr(e);
                                }
                            };
                            const _loadViaXhr = (reqUrl) => {
                                if (!window._glbInFlight[_glbKey]) {
                                    window._glbInFlight[_glbKey] = new Promise((resolve, reject) => {
                                        const xhr = new XMLHttpRequest();
                                        xhr.open('GET', reqUrl, true);
                                        xhr.responseType = 'arraybuffer';
                                        xhr.onload = () => {
                                            if (xhr.status >= 200 && xhr.status < 300 && xhr.response) {
                                                window._glbBufCache[_glbKey] = xhr.response;
                                                delete window._glbInFlight[_glbKey];
                                                resolve(xhr.response);
                                            } else {
                                                delete window._glbInFlight[_glbKey];
                                                reject(new Error('HTTP ' + xhr.status));
                                            }
                                        };
                                        xhr.onerror = () => {
                                            delete window._glbInFlight[_glbKey];
                                            reject(new Error('XHR network error'));
                                        };
                                        xhr.send();
                                    });
                                }
                                window._glbInFlight[_glbKey].then(_parseGlbBuffer, _onGlbErr);
                            };
                            if (window._glbBufCache[_glbKey]) {
                                _parseGlbBuffer(window._glbBufCache[_glbKey]);
                            } else {
                                _loadViaXhr(_absGlbUrl);
                            }
                        };
                        startGlbLoad();
                        if (typeof rigObj.updateProportions === 'function') {
                            rigObj.updateProportions(ctx.animeBustScale, ctx.animeWaistScale, 0, 0, ctx.animeButtScale);
                        }
                        return rigObj;
                    }
                    if (cfg && cfg.customJson && window.CUSTOM_CHARACTER_JSON) {
                        const data = window.CUSTOM_CHARACTER_JSON;
                        const bodyGroup = new ctx.THREE.Group();
                        const torsoGroup = new ctx.THREE.Group();
                        const headGroup = new ctx.THREE.Group();
                        const leftArmPivot = new ctx.THREE.Group();
                        const rightArmPivot = new ctx.THREE.Group();
                        const leftLegPivot = new ctx.THREE.Group();
                        const rightLegPivot = new ctx.THREE.Group();
                        const leftBreastGroup = new ctx.THREE.Group();
                        const rightBreastGroup = new ctx.THREE.Group();
                        const leftButtGroup = new ctx.THREE.Group();
                        const rightButtGroup = new ctx.THREE.Group();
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
                                const g = new ctx.THREE.BufferGeometry();
                                g.setAttribute('position', new ctx.THREE.Float32BufferAttribute(p.customGeo, 3));
                                g.computeVertexNormals();
                                return g;
                            }
                            if (p.customGeo && p.customGeo.positions) {
                                const g = new ctx.THREE.BufferGeometry();
                                g.setAttribute('position', new ctx.THREE.Float32BufferAttribute(p.customGeo.positions, 3));
                                if (p.customGeo.normals) g.setAttribute('normal', new ctx.THREE.Float32BufferAttribute(p.customGeo.normals, 3));
                                else g.computeVertexNormals();
                                if (p.customGeo.uvs) g.setAttribute('uv', new ctx.THREE.Float32BufferAttribute(p.customGeo.uvs, 2));
                                return g;
                            }
                            const gt = p.geoType || p.type || '';
                            if (gt === 'box' || gt === 'BoxGeometry') return new ctx.THREE.BoxGeometry(0.2, 0.2, 0.2);
                            if (gt === 'cylinder' || gt === 'CylinderGeometry') return new ctx.THREE.CylinderGeometry(0.1, 0.1, 0.3, 18);
                            if (gt === 'cone' || gt === 'ConeGeometry') return new ctx.THREE.ConeGeometry(0.12, 0.3, 18);
                            if (gt === 'capsule' || gt === 'CapsuleGeometry') return new ctx.THREE.CapsuleGeometry(0.09, 0.2, 8, 16);
                            if (gt === 'torus' || gt === 'TorusGeometry') return new ctx.THREE.TorusGeometry(0.12, 0.04, 12, 24);
                            return new ctx.THREE.SphereGeometry(0.14, 24, 18);
                        };
                        (data.parts || []).forEach((p) => {
                            const m = new ctx.THREE.Mesh(makeGeo(p), new ctx.THREE.MeshPhongMaterial({
                                color: p.color || '#f472b6',
                                shininess: 18,
                                specular: 0x222222,
                                side: ctx.THREE.DoubleSide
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
                            updateProportions(bust = 1, waist = 1, jiggle = 0, waistFlex = 0, butt = (typeof ctx.animeButtScale !== 'undefined' ? ctx.animeButtScale : 1)) {
                                const b = Math.max(0.01, bust || 1);
                                const j = jiggle || 0;
                                leftBreastGroup.visible = b > 0.02;
                                rightBreastGroup.visible = b > 0.02;
                                leftBreastGroup.scale.set(b, b * (1 - j * 0.25), b * (1 + j * 0.25));
                                rightBreastGroup.scale.set(b, b * (1 - j * 0.25), b * (1 + j * 0.25));
                                const bsx = (typeof ctx.animeBustX !== 'undefined' ? ctx.animeBustX : 0);
                                const bsy = (typeof ctx.animeBustY !== 'undefined' ? ctx.animeBustY : 0);
                                const bsz = (typeof ctx.animeBustZ !== 'undefined' ? ctx.animeBustZ : 0);
                                leftBreastGroup.position.set(0.065 + bsx, 1.0425 + bsy, 0.075 + bsz);
                                rightBreastGroup.position.set(-0.065 - bsx, 1.0425 + bsy, 0.075 + bsz);
                                const bt = Math.max(0, butt ?? 1);
                                const bj = j * (typeof ctx.animeButtJiggleMult !== 'undefined' ? ctx.animeButtJiggleMult : 1);
                                leftButtGroup.visible = bt > 0.02;
                                rightButtGroup.visible = bt > 0.02;
                                const s = Math.max(0.01, bt);
                                leftButtGroup.scale.set(s * (1 + Math.abs(bj) * 0.14), s * (1 - bj * 0.35), s * (1 + bj * 0.35));
                                rightButtGroup.scale.set(s * (1 + Math.abs(bj) * 0.14), s * (1 - bj * 0.35), s * (1 + bj * 0.35));
                                const bx = (typeof ctx.animeButtX !== 'undefined' ? ctx.animeButtX : 0) + (window._buttSpread || 0);
                                const by = (typeof ctx.animeButtY !== 'undefined' ? ctx.animeButtY : 0);
                                const bz = (typeof ctx.animeButtZ !== 'undefined' ? ctx.animeButtZ : 0);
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
                        if (ctx.THREE.MeshPhongMaterial && !ctx.THREE.isSoftwareShim) {
                            return new ctx.THREE.MeshPhongMaterial(Object.assign({
                                color: hex,
                                shininess: 18,
                                specular: 0x222222,
                                flatShading: false
                            }, extra));
                        }
                        return new ctx.THREE.MeshLambertMaterial(Object.assign({ color: hex }, extra));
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

                    const bodyPivot = new ctx.THREE.Group();
                    bodyPivot.position.set(0, (isPlayer && cfg.silhouette !== 'female') ? 1.22 : 0.9, 0);
                    root.add(bodyPivot);

                    const torsoGroup = new ctx.THREE.Group();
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
                        const neckMesh = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.056, 0.068, 0.16, 24), skinMat);
                        neckMesh.position.set(0, 0.34, 0.005);
                        torsoGroup.add(neckMesh);

                        const clavicleCap = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.155, 48, 36), upperTorsoMat);
                        clavicleCap.scale.set(1.16, 0.42, 0.72);
                        clavicleCap.position.set(0, 0.275, 0);
                        torsoGroup.add(clavicleCap);

                        // Плавная конусообразная грудная клетка (овальное сечение, сужается к талии)
                        const upperChest = new ctx.THREE.Mesh(new ctx.THREE.LatheGeometry([
                            new ctx.THREE.Vector2(0.105, 0.015),
                            new ctx.THREE.Vector2(0.132, 0.055),
                            new ctx.THREE.Vector2(0.158, 0.115),
                            new ctx.THREE.Vector2(0.181, 0.185),
                            new ctx.THREE.Vector2(0.174, 0.245),
                            new ctx.THREE.Vector2(0.145, 0.305),
                            new ctx.THREE.Vector2(0.092, 0.345)
                        ], 64), upperTorsoMat);
                        upperChest.scale.set(1.0, 1.0, 0.76);
                        torsoGroup.add(upperChest);

                        if (isSwimsuit) {
                            // Гладкий пляжный топ-бандо с аккуратными бретельками
                            const bikiniBand = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.172, 0.146, 0.125, 28), shirtMat);
                            bikiniBand.scale.set(1.06, 1.0, 0.73);
                            bikiniBand.position.set(0, 0.145, 0.008);
                            const strapL = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.013, 0.013, 0.19, 12), shirtMat);
                            strapL.position.set(0.075, 0.26, 0.075);
                            strapL.rotation.set(-0.22, 0, -0.22);
                            const strapR = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.013, 0.013, 0.19, 12), shirtMat);
                            strapR.position.set(-0.075, 0.26, 0.075);
                            strapR.rotation.set(-0.22, 0, 0.22);
                            const bikiniKnot = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.026, 14, 12), whiteMat);
                            bikiniKnot.position.set(0, 0.145, 0.122);
                            torsoGroup.add(bikiniBand, strapL, strapR, bikiniKnot);
                        } else {
                            // Аккуратный матросский воротничок и бантик по форме груди
                            const collarRing = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.155, 0.178, 0.075, 24), whiteMat);
                            collarRing.scale.set(1.08, 1.0, 0.74);
                            collarRing.position.set(0, 0.265, -0.005);
                            const bowCenter = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.032, 14, 12), pantsMat);
                            bowCenter.position.set(0, 0.215, 0.115);
                            const bowTailL = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.016, 0.024, 0.12, 12), pantsMat);
                            bowTailL.position.set(0.03, 0.16, 0.112);
                            bowTailL.rotation.z = 0.22;
                            const bowTailR = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.016, 0.024, 0.12, 12), pantsMat);
                            bowTailR.position.set(-0.03, 0.16, 0.112);
                            bowTailR.rotation.z = -0.22;
                            torsoGroup.add(collarRing, bowCenter, bowTailL, bowTailR);
                        }

                        // Гладкая песочная талия (плавный переход от грудной клетки к бёдрам)
                        waistMesh = new ctx.THREE.Group();
                        waistMesh.position.set(0, -0.08, 0);
                        const waistUpper = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.125, 48, 36), upperTorsoMat);
                        waistUpper.scale.set(0.94, 0.72, 0.76);
                        waistUpper.position.set(0, 0.055, 0);
                        const waistLower = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.155, 48, 36), upperTorsoMat);
                        waistLower.scale.set(1.0, 0.66, 0.78);
                        waistLower.position.set(0, -0.075, 0);
                        waistMesh.add(waistUpper, waistLower);
                        torsoGroup.add(waistMesh);

                        if (!isSwimsuit) {
                            beltMesh = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.148, 0.156, 0.055, 28), whiteMat);
                            beltMesh.scale.set(1.05, 1.0, 0.73);
                            beltMesh.position.set(0, -0.19, 0);
                            const buckle = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.032, 14, 12), goldMat);
                            buckle.scale.set(1.2, 0.9, 0.5);
                            buckle.position.set(0, 0, 0.115);
                            beltMesh.add(buckle);
                            torsoGroup.add(beltMesh);
                        }

                        // Гладкие округлые женственные бёдра и таз
                        hipsMesh = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.205, 48, 36), skinMat);
                        hipsMesh.scale.set(0.95, 0.92, 0.68);
                        torsoGroup.scale.set(0.92, 1.05, 0.92);
                        hipsMesh.position.set(0, -0.27, 0);
                        torsoGroup.add(hipsMesh);

                        skirtGroup = new ctx.THREE.Group();
                        skirtGroup.visible = false;
                        skirtGroup.position.set(0, -0.30, 0);
                        if (isSwimsuit) {
                            // Гладкие плавки купальника с завязками
                            const swimBottom = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.196, 26, 20), pantsMat);
                            swimBottom.scale.set(1.07, 0.62, 0.77);
                            swimBottom.position.set(0, 0.03, 0);
                            const tieL = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.026, 12, 10), whiteMat);
                            tieL.position.set(0.205, 0.05, 0);
                            const tieR = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.026, 12, 10), whiteMat);
                            tieR.position.set(-0.205, 0.05, 0);
                            skirtGroup.add(swimBottom, tieL, tieR);
                        } else if (cfg.outfit === 'sport' || cfg.outfit === 'casual') {
                            const shorts = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.168, 0.195, 0.16, 28), pantsMat);
                            shorts.scale.set(1.06, 1.0, 0.76);
                            shorts.position.set(0, 0.02, 0);
                            const stripeS = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.196, 0.198, 0.028, 28), whiteMat);
                            stripeS.scale.set(1.06, 1.0, 0.76);
                            stripeS.position.set(0, -0.05, 0);
                            skirtGroup.add(shorts, stripeS);
                        } else {
                            // Гладкая расклешённая юбка (конус без квадратных углов)
                            const skirtMain = new ctx.THREE.Mesh(
                                new ctx.THREE.CylinderGeometry(0.162, 0.255, 0.23, 32, 1, false),
                                pantsMat
                            );
                            skirtMain.scale.set(1.05, 1.0, 0.78);
                            skirtMain.position.set(0, -0.02, 0);

                            const skirtFrill = new ctx.THREE.Mesh(
                                new ctx.THREE.CylinderGeometry(0.253, 0.268, 0.042, 32, 1, false),
                                whiteMat
                            );
                            skirtFrill.scale.set(1.05, 1.0, 0.78);
                            skirtFrill.position.set(0, -0.135, 0);
                            skirtGroup.add(skirtMain, skirtFrill);

                            if (cfg.outfit === 'maid') {
                                const apron = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.166, 0.245, 0.20, 20, 1, false, -0.75, 1.5), whiteMat);
                                apron.scale.set(1.06, 1.0, 0.80);
                                apron.position.set(0, -0.01, 0.005);
                                skirtGroup.add(apron);
                            }
                        }
                        torsoGroup.add(skirtGroup);

                        if (cfg.accessory === 'cat_ears') {
                            catTailPivot = new ctx.THREE.Group();
                            catTailPivot.position.set(0, -0.30, -0.14);
                            const tailSeg1 = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.026, 0.032, 0.26, 14), hairMat);
                            tailSeg1.position.set(0, 0.09, -0.09);
                            tailSeg1.rotation.x = -0.65;
                            const tailTip = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.034, 14, 12), whiteMat);
                            tailTip.scale.set(1, 1.8, 1);
                            tailTip.position.set(0, 0.22, -0.18);
                            tailTip.rotation.x = -0.35;
                            catTailPivot.add(tailSeg1, tailTip);
                            torsoGroup.add(catTailPivot);
                        }

                        // Мягкая, гладкая сферическая грудь, органично переходящая в грудную клетку
                        const sphereGeo = new ctx.THREE.SphereGeometry(0.119, 48, 36);
                        leftBreast = new ctx.THREE.Mesh(sphereGeo, shirtMat);
                        rightBreast = new ctx.THREE.Mesh(sphereGeo, shirtMat);
                        const leftButtGeo = typeof sphereGeo.clone === 'function' ? sphereGeo.clone() : new ctx.THREE.SphereGeometry(0.119, 48, 36);
                        const rightButtGeo = typeof sphereGeo.clone === 'function' ? sphereGeo.clone() : new ctx.THREE.SphereGeometry(0.119, 48, 36);
                        if (leftButtGeo.attributes && leftButtGeo.attributes.position) {
                            leftButtGeo.userData = leftButtGeo.userData || {};
                            leftButtGeo.userData._origPos = new Float32Array(leftButtGeo.attributes.position.array);
                        }
                        if (rightButtGeo.attributes && rightButtGeo.attributes.position) {
                            rightButtGeo.userData = rightButtGeo.userData || {};
                            rightButtGeo.userData._origPos = new Float32Array(rightButtGeo.attributes.position.array);
                        }
                        leftButt = new ctx.THREE.Mesh(leftButtGeo, skinMat);
                        rightButt = new ctx.THREE.Mesh(rightButtGeo, skinMat);
                        bellyMesh = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.145, 24, 18), shirtMat);
                        bellyMesh.position.set(0, -0.08, 0.13);
                        bellyMesh.scale.set(1.05, 0.95, 1.15);
                        bellyMesh.visible = false;
                        const frontGrabPoint = new ctx.THREE.Object3D();
                        frontGrabPoint.position.set(0, -0.22, 0.16);
                        const backGrabPoint = new ctx.THREE.Object3D();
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
                            const curve = new ctx.THREE.CatmullRomCurve3(points.map(p => new ctx.THREE.Vector3(p[0], p[1], p[2])));
                            const mesh = new ctx.THREE.Mesh(new ctx.THREE.TubeGeometry(curve, 32, radius, 8, false), material);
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
                                const button = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.008, 16, 12), goldMat);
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
                            const part = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(radius, segW, segH), material);
                            part.position.set(pos[0], pos[1], pos[2]);
                            part.scale.set(scale[0], scale[1], scale[2]);
                            parent.add(part);
                            return part;
                        };
                        const addPlate = (parent, material, pos, size, rotationZ = 0) => {
                            const plate = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(size[0], size[1], size[2]), material);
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
                        const neckMale = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.072, 0.082, 0.14, 20), skinMat);
                        neckMale.position.set(0, 0.35, 0);
                        const torsoMesh = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.195, 0.175, 0.64, 24), shirtMat);
                        torsoMesh.scale.set(1.12, 1.0, 0.66);
                        torsoMesh.position.set(0, 0.01, 0);
                        const hipCapMale = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.185, 22, 16), pantsMat);
                        hipCapMale.scale.set(1.10, 0.55, 0.68);
                        hipCapMale.position.set(0, -0.30, 0);
                        torsoGroup.add(neckMale, torsoMesh, hipCapMale);

                        if (cfg.outfit === 'haori') {
                            const stripe1 = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.11, 0.62, 0.23), darkMat);
                            stripe1.position.set(-0.12, 0.01, 0);
                            const stripe2 = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.11, 0.62, 0.23), darkMat);
                            stripe2.position.set(0.12, 0.01, 0);
                            torsoGroup.add(stripe1, stripe2);
                        } else if (cfg.outfit === 'jacket') {
                            const zip = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.035, 0.62, 0.24), darkMat);
                            torsoGroup.add(zip);
                        }
                    }

                    // ГОЛОВА
                    const headGroup = new ctx.THREE.Group();
                    headGroup.position.set(0, 0.58, 0);
                    bodyPivot.add(headGroup);

                    const headMesh = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.46, 0.46, 0.46), skinMat);
                    headGroup.add(headMesh);

                    if (cfg.eyeStyle === 'anime') {
                        [-0.115, 0.115].forEach((ex) => {
                            const sclera = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.105, 0.12, 0.02), whiteMat);
                            sclera.position.set(ex, 0.01, 0.232);
                            const iris = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.078, 0.102, 0.024), eyeMat);
                            iris.position.set(ex, 0.005, 0.235);
                            const pupil = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.038, 0.052, 0.026), darkMat);
                            pupil.position.set(ex, 0.004, 0.237);
                            const shineBig = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.032, 0.032, 0.029), whiteMat);
                            shineBig.position.set(ex - 0.02, 0.034, 0.239);
                            const shineSmall = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.018, 0.018, 0.029), whiteMat);
                            shineSmall.position.set(ex + 0.02, -0.024, 0.239);
                            const lash = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.115, 0.026, 0.027), darkMat);
                            lash.position.set(ex, 0.074, 0.237);
                            const brow = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.095, 0.018, 0.022), hairMat);
                            brow.position.set(ex, 0.108, 0.235);
                            headGroup.add(sclera, iris, pupil, shineBig, shineSmall, lash, brow);
                        });
                    } else {
                        [-0.10, 0.10].forEach((ex) => {
                            const sclera = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.09, 0.055, 0.02), whiteMat);
                            sclera.position.set(ex, 0.02, 0.232);
                            const pupil = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.045, 0.055, 0.024), eyeMat);
                            pupil.position.set(ex, 0.02, 0.235);
                            headGroup.add(sclera, pupil);
                        });
                    }

                    if (cfg.silhouette === 'female') {
                        [-0.155, 0.155].forEach((bx) => {
                            const blush = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.072, 0.03, 0.018), blushMat);
                            blush.position.set(bx, -0.068, 0.232);
                            headGroup.add(blush);
                        });

                        const nose = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.024, 0.028, 0.022), blushMat);
                        nose.position.set(0, -0.042, 0.236);
                        headGroup.add(nose);

                        if (cfg.accessory !== 'bamboo') {
                            normalMouth = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.068, 0.02, 0.02), lipMat);
                            normalMouth.position.set(0, -0.115, 0.234);

                            shoutMouth = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.056, 0.056, 0.024), lipMat);
                            shoutMouth.position.set(0, -0.118, 0.235);
                            shoutMouth.visible = false;
                            headGroup.add(normalMouth, shoutMouth);
                        }
                    }

                    if (cfg.hairStyle !== 'bald') {
                        const cap = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.51, 0.14, 0.51), hairMat);
                        cap.position.set(0, 0.22, 0);
                        const backHair = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.51, 0.46, 0.12), hairMat);
                        backHair.position.set(0, 0.01, -0.22);
                        headGroup.add(cap, backHair);

                        [-0.16, -0.05, 0.06, 0.16].forEach((fx, idx) => {
                            const strandH = idx === 1 || idx === 2 ? 0.13 : 0.16;
                            const strand = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.11, strandH, 0.065), hairMat);
                            strand.position.set(fx, 0.21 - strandH * 0.5, 0.238);
                            headGroup.add(strand);
                        });

                        if (cfg.silhouette === 'female') {
                            [-0.225, 0.225].forEach((sx) => {
                                const frontLock = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.075, 0.46, 0.11), hairMat);
                                frontLock.position.set(sx, -0.04, 0.17);
                                headGroup.add(frontLock);
                            });
                        }

                        if (cfg.hairStyle === 'spiky') {
                            [-0.15, 0, 0.15].forEach((sx, idx) => {
                                const spike = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.12, 0.16 + (idx % 2) * 0.05, 0.14), hairMat);
                                spike.position.set(sx, 0.32, 0.04);
                                spike.rotation.x = 0.25;
                                headGroup.add(spike);
                            });
                        } else if (cfg.hairStyle === 'twintails') {
                            [-0.32, 0.32].forEach((tx) => {
                                const tie = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.15, 0.08, 0.15), mat('#f43f5e'));
                                tie.position.set(tx, 0.22, -0.05);
                                const tailUpper = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.14, 0.42, 0.15), hairMat);
                                tailUpper.position.set(tx, 0.02, -0.06);
                                const tailLower = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.16, 0.42, 0.16), hairMat);
                                tailLower.position.set(tx * 1.04, -0.36, -0.08);
                                headGroup.add(tie, tailUpper, tailLower);
                            });
                        } else if (cfg.hairStyle === 'long') {
                            const longBack = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.52, 0.78, 0.13), hairMat);
                            longBack.position.set(0, -0.17, -0.22);
                            headGroup.add(longBack);
                            if (cfg.accessory === 'bamboo') {
                                const tips = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.52, 0.16, 0.135), mat('#ea580c'));
                                tips.position.set(0, -0.50, -0.22);
                                headGroup.add(tips);
                            }
                        } else if (cfg.hairStyle === 'bob') {
                            [-0.245, 0.245].forEach((px) => {
                                const bobSide = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.085, 0.36, 0.38), hairMat);
                                bobSide.position.set(px, 0.0, 0.02);
                                headGroup.add(bobSide);
                            });
                        }
                    }

                    // Аксессуары
                    if (cfg.accessory === 'beard') {
                        const mustache = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.22, 0.045, 0.04), darkMat);
                        mustache.position.set(0, -0.09, 0.24);
                        const chinBeard = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.16, 0.09, 0.04), darkMat);
                        chinBeard.position.set(0, -0.17, 0.24);
                        headGroup.add(mustache, chinBeard);
                    } else if (cfg.accessory === 'headband') {
                        const band = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.49, 0.08, 0.49), mat('#1e3a8a'));
                        band.position.set(0, 0.14, 0);
                        const plate = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.22, 0.06, 0.04), mat('#cbd5e1'));
                        plate.position.set(0, 0.14, 0.25);
                        headGroup.add(band, plate);
                    } else if (cfg.accessory === 'cat_ears') {
                        [-0.15, 0.15].forEach((cx) => {
                            const earOuter = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.13, 0.16, 0.08), hairMat);
                            earOuter.position.set(cx, 0.32, 0.04);
                            const earInner = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.07, 0.10, 0.03), blushMat);
                            earInner.position.set(cx, 0.31, 0.075);
                            headGroup.add(earOuter, earInner);
                        });
                    } else if (cfg.accessory === 'ribbon' || cfg.accessory === 'maid') {
                        const bow = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.34, 0.09, 0.09), cfg.accessory === 'maid' ? whiteMat : mat('#ec4899'));
                        bow.position.set(0, 0.28, 0.07);
                        headGroup.add(bow);
                    } else if (cfg.accessory === 'clips') {
                        [-0.16, 0.16].forEach((cx) => {
                            const clip = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.11, 0.09, 0.09), mat('#ef4444'));
                            clip.position.set(cx, 0.29, 0.06);
                            headGroup.add(clip);
                        });
                    } else if (cfg.accessory === 'blindfold') {
                        const bf = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.49, 0.14, 0.49), darkMat);
                        bf.position.set(0, 0.03, 0.01);
                        headGroup.add(bf);
                    } else if (cfg.accessory === 'bamboo') {
                        const bamboo = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.24, 0.06, 0.06), mat('#22c55e'));
                        bamboo.position.set(0, -0.11, 0.25);
                        const strap = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.48, 0.025, 0.48), mat('#f43f5e'));
                        strap.position.set(0, -0.11, 0.01);
                        headGroup.add(bamboo, strap);
                    } else if (cfg.accessory === 'horns') {
                        [-0.14, 0.14].forEach((hx) => {
                            const horn = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.07, 0.16, 0.07), mat('#ef4444'));
                            horn.position.set(hx, 0.31, 0.10);
                            horn.rotation.z = hx > 0 ? -0.25 : 0.25;
                            headGroup.add(horn);
                        });
                    } else if (cfg.accessory === 'butterfly') {
                        const wingL = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.14, 0.12, 0.04), mat('#a855f7'));
                        wingL.position.set(-0.20, 0.24, -0.18);
                        const wingR = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.14, 0.12, 0.04), mat('#ec4899'));
                        wingR.position.set(0.20, 0.24, -0.18);
                        headGroup.add(wingL, wingR);
                    } else if (cfg.accessory === 'crown') {
                        const band = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.49, 0.05, 0.49), goldMat);
                        band.position.set(0, 0.17, 0);
                        const spikeL = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.05, 0.14, 0.05), goldMat);
                        spikeL.position.set(-0.24, 0.25, 0.08);
                        const spikeR = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.05, 0.14, 0.05), goldMat);
                        spikeR.position.set(0.24, 0.25, 0.08);
                        headGroup.add(band, spikeL, spikeR);
                    } else if (cfg.accessory === 'hat') {
                        const brim = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.76, 0.05, 0.76), mat('#7f1d1d'));
                        brim.position.set(0, 0.24, 0);
                        const cone = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.42, 0.28, 0.42), mat('#991b1b'));
                        cone.position.set(0, 0.38, 0);
                        headGroup.add(brim, cone);
                    }

                    // ОБЫЧНЫЕ РУКИ (ГЛАДКИЕ, ПЛАВНО СУЖАЮЩИЕСЯ ЦИЛИНДРЫ + ОКРУГЛЫЕ СУСТАВЫ И ЛАДОНИ)
                    const isSwimFemale = cfg.silhouette === 'female' && cfg.outfit === 'swimsuit';
                    const upperArmMat = isSwimFemale ? skinMat : shirtMat;

                    function buildSmoothArm(sideSign) {
                        const armPivot = new ctx.THREE.Group();
                        const elbowPivot = new ctx.THREE.Group();
                        if (cfg.silhouette === 'female') {
                            armPivot.position.set(sideSign * 0.215, 0.26, 0);
                            const shoulderJoint = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.056, 48, 32), upperArmMat);
                            const upperArm = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.052, 0.043, 0.24, 48, 8), upperArmMat);
                            upperArm.position.set(0, -0.12, 0);
                            elbowPivot.position.set(0, -0.24, 0);
                            const elbowJoint = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.043, 40, 28), skinMat);
                            const foreArm = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.042, 0.032, 0.23, 48, 8), skinMat);
                            foreArm.position.set(0, -0.115, 0);
                            const handMesh = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.036, 32, 24), skinMat);
                            handMesh.scale.set(0.75, 1.35, 0.95);
                            handMesh.position.set(0, -0.25, 0.005);
                            elbowPivot.add(elbowJoint, foreArm, handMesh);
                            // Extra rounded segment meshes along the arm, plus tiny square knuckle details.
                            for (let k = 0; k < 4; k++) {
                                const bead = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.022 - k * 0.002, 24, 18), skinMat);
                                bead.position.set(0, -0.045 - k * 0.052, 0.018);
                                bead.scale.set(0.82, 1.18, 0.72);
                                elbowPivot.add(bead);
                            }
                            for (let f = -1; f <= 1; f++) {
                                const knuckle = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.012, 0.014, 0.012), skinMat);
                                knuckle.position.set(f * 0.014, -0.253, 0.029);
                                elbowPivot.add(knuckle);
                            }

                            if (!isSwimFemale) {
                                const cuff = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.046, 0.048, 0.038, 20), whiteMat);
                                cuff.position.set(0, 0.005, 0);
                                elbowPivot.add(cuff);
                            }
                            armPivot.add(shoulderJoint, upperArm, elbowPivot);
                        } else {
                            armPivot.position.set(sideSign * 0.265, 0.27, 0);
                            const shoulderJoint = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.078, 18, 14), upperArmMat);
                            const upperArm = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.076, 0.068, 0.25, 18), upperArmMat);
                            upperArm.position.set(0, -0.125, 0);
                            elbowPivot.position.set(0, -0.25, 0);
                            const elbowJoint = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.066, 18, 14), skinMat);
                            const foreArm = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.066, 0.056, 0.27, 18), skinMat);
                            foreArm.position.set(0, -0.13, 0);
                            const handMesh = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.058, 14, 12), skinMat);
                            handMesh.position.set(0, -0.28, 0);
                            elbowPivot.add(elbowJoint, foreArm, handMesh);
                            armPivot.add(shoulderJoint, upperArm, elbowPivot);
                        }
                        armPivot.userData.elbowPivot = elbowPivot;
                        return armPivot;
                    }

                    const leftArmPivot = buildSmoothArm(1);
                    const rightArmPivot = buildSmoothArm(-1);
                    const leftElbowPivot = leftArmPivot.userData.elbowPivot;
                    const rightElbowPivot = rightArmPivot.userData.elbowPivot;
                    bodyPivot.add(leftArmPivot, rightArmPivot);

                    // НОГИ (ПЛАВНЫЕ, ИЗЯЩНЫЕ, С КОЛЕНЯМИ И БЕЗ РЕЗКИХ ГРАНЕЙ)
                    const leftLegPivot = new ctx.THREE.Group();
                    leftLegPivot.position.set(0.098, -0.31, 0);
                    const rightLegPivot = new ctx.THREE.Group();
                    rightLegPivot.position.set(-0.098, -0.31, 0);

                    if (cfg.silhouette === 'female') {
                        [leftLegPivot, rightLegPivot].forEach((lp) => {
                            const hipJoint = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.084, 32, 24), skinMat);
                            const thigh = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.096, 0.062, 0.28, 40, 4), skinMat);
                            thigh.scale.set(1.08, 1.0, 1.0);
                            thigh.position.set(0, -0.14, 0);
                            lp.add(hipJoint, thigh);
                            for (let j = 0; j < 4; j++) {
                                const y = -0.075 - j * 0.052;
                                const r = 0.048 - j * 0.004;
                                const muscle = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(r, 32, 24), skinMat);
                                muscle.position.set(0, y, 0.012);
                                muscle.scale.set(1.0 + j * 0.025, 1.45, 0.78);
                                lp.add(muscle);
                            }

                            const kneePivot = new ctx.THREE.Group();
                            kneePivot.position.set(0, -0.28, 0);
                            const kneeJoint = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.058, 32, 24), skinMat);
                            kneeJoint.position.set(0, 0, 0.004);

                            const calfMat = isSwimFemale ? skinMat : darkMat;
                            const calf = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.058, 0.038, 0.28, 36, 4), calfMat);
                            calf.position.set(0, -0.14, 0);
                            kneePivot.add(kneeJoint, calf);
                            for (let j = 0; j < 3; j++) {
                                const shin = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.026 - j * 0.003, 28, 20), calfMat);
                                shin.position.set(0, -0.065 - j * 0.064, 0.012);
                                shin.scale.set(0.82, 1.35, 0.76);
                                kneePivot.add(shin);
                            }
                            // Tiny square panel/stitch elements on the footwear and legwear.
                            for (let f = -1; f <= 1; f++) {
                                const detail = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.012, 0.018, 0.006), whiteMat);
                                detail.position.set(f * 0.018, -0.285, 0.061);
                                kneePivot.add(detail);
                            }

                            if (!isSwimFemale) {
                                const stripe = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.060, 0.060, 0.034, 24), whiteMat);
                                stripe.position.set(0, -0.015, 0);
                                kneePivot.add(stripe);
                            }

                            const shoeColor = isSwimFemale ? shirtMat : mat('#be185d');
                            const shoeBody = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.048, 18, 14), shoeColor);
                            shoeBody.scale.set(0.92, 0.72, 1.55);
                            shoeBody.position.set(0, -0.285, 0.022);
                            const sole = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.045, 0.048, 0.022, 20), whiteMat);
                            sole.scale.set(0.95, 1.0, 1.55);
                            sole.position.set(0, -0.31, 0.022);
                            kneePivot.add(shoeBody, sole);
                            lp.add(kneePivot);
                            lp.userData.kneePivot = kneePivot;
                        });
                    } else {
                        const legLen = isPlayer ? 0.80 : 0.60;
                        const halfLen = legLen * 0.5;
                        [leftLegPivot, rightLegPivot].forEach((lp) => {
                            const thighMesh = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.088, 0.078, halfLen, 20), pantsMat);
                            thighMesh.position.set(0, -halfLen * 0.5, 0);
                            const kneePivot = new ctx.THREE.Group();
                            kneePivot.position.set(0, -halfLen, 0);
                            const kneeJoint = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.076, 16, 12), pantsMat);
                            const calfMesh = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.078, 0.070, halfLen, 20), pantsMat);
                            calfMesh.position.set(0, -halfLen * 0.5, 0);
                            const shoeMale = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.076, 16, 12), darkMat);
                            shoeMale.scale.set(0.98, 0.65, 1.45);
                            shoeMale.position.set(0, -halfLen + 0.02, 0.025);
                            kneePivot.add(kneeJoint, calfMesh, shoeMale);
                            lp.add(thighMesh, kneePivot);
                            lp.userData.kneePivot = kneePivot;
                        });
                    }
                    const leftKneePivot = leftLegPivot.userData.kneePivot;
                    const rightKneePivot = rightLegPivot.userData.kneePivot;
                    bodyPivot.add(leftLegPivot, rightLegPivot);

                    // ЦЕНТРАЛЬНАЯ 3-Я РУКА НА ГРУДИ ИГРОКА
                    let thirdArmPivot = null;
                    let thirdArmMesh = null;
                    let thirdArmTip = null;
                    if (isPlayer) {
                        thirdArmPivot = new ctx.THREE.Group();
                        thirdArmPivot.position.set(0, 0.08 + ctx.thirdArmOffsetY, 0.13);
                        thirdArmMesh = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.048, 0.048, 0.56, 20), mat(cfg.armColor || '#f472b6'));
                        thirdArmMesh.rotation.x = Math.PI * 0.5;
                        thirdArmMesh.position.set(0, 0, 0.28);
                        thirdArmTip = new ctx.THREE.Object3D();
                        thirdArmTip.position.set(0, 0, 0.56);
                        const thirdArmBall = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.052, 18, 14), mat(cfg.armColor || '#f472b6'));
                        thirdArmTip.add(thirdArmBall);
                        thirdArmPivot.add(thirdArmMesh, thirdArmTip);
                        bodyPivot.add(thirdArmPivot);
                    }

                    bodyPivot.name = 'mixamorigHips';
                    torsoGroup.name = 'mixamorigSpine';
                    headGroup.name = 'mixamorigHead';
                    leftArmPivot.name = 'mixamorigLeftArm';
                    rightArmPivot.name = 'mixamorigRightArm';
                    if (leftElbowPivot) leftElbowPivot.name = 'mixamorigLeftForeArm';
                    if (rightElbowPivot) rightElbowPivot.name = 'mixamorigRightForeArm';
                    leftLegPivot.name = 'mixamorigLeftUpLeg';
                    rightLegPivot.name = 'mixamorigRightUpLeg';
                    if (leftKneePivot) leftKneePivot.name = 'mixamorigLeftLeg';
                    if (rightKneePivot) rightKneePivot.name = 'mixamorigRightLeg';

                    const rig = {
                        root,
                        bodyPivot,
                        torsoGroup,
                        headGroup,
                        leftArmPivot,
                        rightArmPivot,
                        leftElbowPivot,
                        rightElbowPivot,
                        leftLegPivot,
                        rightLegPivot,
                        leftKneePivot,
                        rightKneePivot,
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
                        updateProportions(bustVal, waistVal, jiggleOffset = 0, waistFlex = 0, buttVal = ctx.animeButtScale) {
                            const activeJiggle = Math.abs(jiggleOffset) > 0.001 ? jiggleOffset : 0;
                            const activeWaistFlex = Math.abs(waistFlex) > 0.001 ? waistFlex : 0;
                            if (this.leftBreast && this.rightBreast) {
                                const b = Math.max(0, bustVal);
                                const bj = activeJiggle * ctx.animeBustJiggleMult;
                                this.leftBreast.visible = b > 0.02;
                                this.rightBreast.visible = b > 0.02;
                                const s = Math.max(0.01, b);
                                const squishY = 1 - bj * 0.28;
                                const squishZ = 1 + bj * 0.28;
                                const sL = window._calcBustScale ? window._calcBustScale(s, bj, 1) : [s, s * squishY, s * squishZ];
                                const sR = window._calcBustScale ? window._calcBustScale(s, bj, -1) : [s, s * squishY, s * squishZ];
                                this.leftBreast.scale.set(sL[0], sL[1], sL[2]);
                                this.rightBreast.scale.set(sR[0], sR[1], sR[2]);
                                const zOff = 0.092 + 0.052 * Math.min(b, 6) + bj * 0.035 + (typeof ctx.animeBustZ !== 'undefined' ? ctx.animeBustZ : 0);
                                const xOff = 0.092 + 0.016 * Math.min(b, 5) + (typeof ctx.animeBustX !== 'undefined' ? ctx.animeBustX : 0);
                                const yOff = 0.145 - 0.012 * Math.min(b, 6) + bj * 0.045 + (typeof ctx.animeBustY !== 'undefined' ? ctx.animeBustY : 0);
                                this.leftBreast.position.set(xOff, yOff, zOff);
                                this.rightBreast.position.set(-xOff, yOff, zOff);
                            }
                            if (this.leftButt && this.rightButt) {
                                const bt = Math.max(0, buttVal);
                                const btj = activeJiggle * ctx.animeButtJiggleMult;
                                this.leftButt.visible = bt > 0.02;
                                this.rightButt.visible = bt > 0.02;
                                const s = Math.max(0.01, bt);
                                const squishX = 1 + Math.abs(btj) * 0.14;
                                const squishY = 1 - btj * 0.35;
                                const squishZ = 1 + btj * 0.35;
                                this.leftButt.scale.set(s * squishX, s * squishY, s * squishZ);
                                this.rightButt.scale.set(s * squishX, s * squishY, s * squishZ);
                                const isHeldNow = this.bodyPivot ? this.bodyPivot.rotation.x > 0.5 : false;
                                const bx = isHeldNow ? ctx.animeButtX : 0.01;
                                const by = isHeldNow ? ctx.animeButtY : 0.09;
                                const bz = isHeldNow ? ctx.animeButtZ : 0.07;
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

                    rig.updateProportions(ctx.animeBustScale, ctx.animeWaistScale);
                    if (rig.isFemale && !isPlayer) {
                        ctx.registeredFemaleMeshes.push(rig);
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
                                const cLeftBreast = new ctx.THREE.Group();
                                const cRightBreast = new ctx.THREE.Group();
                                cLeftBreast.position.set(0.065, 0.1225, 0.075);
                                cRightBreast.position.set(-0.065, 0.1225, 0.075);
                                cLeftBreast.userData._basePos = cLeftBreast.position.clone();
                                cRightBreast.userData._basePos = cRightBreast.position.clone();
                                cLeftBreast.userData._baseScale = cLeftBreast.scale.clone();
                                cRightBreast.userData._baseScale = cRightBreast.scale.clone();
                                torsoGroup.add(cLeftBreast, cRightBreast);
                                rig.leftBreast = cLeftBreast;
                                rig.rightBreast = cRightBreast;
                                const cLeftArmTrig = new ctx.THREE.Object3D();
                                const cRightArmTrig = new ctx.THREE.Object3D();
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
                                        g = new ctx.THREE.BufferGeometry();
                                        g.setAttribute('position', new ctx.THREE.Float32BufferAttribute(ep.customGeo, 3));
                                        g.computeVertexNormals();
                                    } else if (ep.type === 'box') {
                                        g = new ctx.THREE.BoxGeometry(gp?.width ?? 0.2, gp?.height ?? 0.2, gp?.depth ?? 0.2);
                                    } else if (ep.type === 'cylinder') {
                                        g = new ctx.THREE.CylinderGeometry(gp?.radiusTop ?? 0.1, gp?.radiusBottom ?? 0.1, gp?.height ?? 0.3, gp?.radialSegments ?? 18, gp?.heightSegments ?? 1, !!gp?.openEnded, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI * 2);
                                    } else if (ep.type === 'cone') {
                                        g = new ctx.THREE.ConeGeometry(gp?.radius ?? 0.12, gp?.height ?? 0.3, gp?.radialSegments ?? 18);
                                    } else if (ep.type === 'capsule') {
                                        g = new ctx.THREE.CapsuleGeometry(gp?.radius ?? 0.09, gp?.length ?? 0.2, gp?.capSegments ?? 8, gp?.radialSegments ?? 16);
                                    } else if (ep.type === 'torus') {
                                        g = new ctx.THREE.TorusGeometry(gp?.radius ?? 0.12, gp?.tube ?? 0.04, gp?.radialSegments ?? 12, gp?.tubularSegments ?? 24);
                                    } else {
                                        g = new ctx.THREE.SphereGeometry(gp?.radius ?? 0.14, gp?.widthSegments ?? 24, gp?.heightSegments ?? 18, gp?.phiStart ?? 0, gp?.phiLength ?? Math.PI * 2, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI);
                                    }
                                    const m = new ctx.THREE.MeshPhongMaterial({ color: ep.color || '#f472b6', shininess: 18, specular: 0x222222, side: ctx.THREE.DoubleSide });
                                    const mesh = new ctx.THREE.Mesh(g, m);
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
                                    g = new ctx.THREE.BufferGeometry();
                                    g.setAttribute('position', new ctx.THREE.Float32BufferAttribute(ep.customGeo, 3));
                                    g.computeVertexNormals();
                                } else if (ep.type === 'box') {
                                    g = new ctx.THREE.BoxGeometry(gp?.width ?? 0.2, gp?.height ?? 0.2, gp?.depth ?? 0.2);
                                } else if (ep.type === 'cylinder') {
                                    g = new ctx.THREE.CylinderGeometry(gp?.radiusTop ?? 0.1, gp?.radiusBottom ?? 0.1, gp?.height ?? 0.3, gp?.radialSegments ?? 18, gp?.heightSegments ?? 1, !!gp?.openEnded, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI * 2);
                                } else if (ep.type === 'cone') {
                                    g = new ctx.THREE.ConeGeometry(gp?.radius ?? 0.12, gp?.height ?? 0.3, gp?.radialSegments ?? 18);
                                } else if (ep.type === 'capsule') {
                                    g = new ctx.THREE.CapsuleGeometry(gp?.radius ?? 0.09, gp?.length ?? 0.2, gp?.capSegments ?? 8, gp?.radialSegments ?? 16);
                                } else if (ep.type === 'torus') {
                                    g = new ctx.THREE.TorusGeometry(gp?.radius ?? 0.12, gp?.tube ?? 0.04, gp?.radialSegments ?? 12, gp?.tubularSegments ?? 24);
                                } else {
                                    g = new ctx.THREE.SphereGeometry(gp?.radius ?? 0.14, gp?.widthSegments ?? 24, gp?.heightSegments ?? 18, gp?.phiStart ?? 0, gp?.phiLength ?? Math.PI * 2, gp?.thetaStart ?? 0, gp?.thetaLength ?? Math.PI);
                                }
                                const m = ep.color ? new ctx.THREE.MeshPhongMaterial({ color: ep.color, shininess: 18, specular: 0x222222, side: ctx.THREE.DoubleSide }) : (ep.mat === 'shirt' ? shirtMat : ep.mat === 'pants' ? pantsMat : ep.mat === 'skin' ? skinMat : new ctx.THREE.MeshLambertMaterial({ color: ep.mat || '#f5d0c5' }));
                                const mesh = new ctx.THREE.Mesh(g, m);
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
    }
}
