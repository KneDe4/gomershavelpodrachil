/**
 * =============================================================================
 * МЕНЕДЖЕР СУЩНОСТЕЙ (ОВЕЧКИ И АНИМЕ-ДЕВОЧКИ) (EntityManager)
 * =============================================================================
 * Отвечает за спавн овечек и аниме-персонажей, пересборку их 3D-моделей и обновление счётчика сущностей.
 * Список начального спавна девочек задаётся в GirlsConfig.DEFAULT_SPAWN_LIST.
 * =============================================================================
 */

export class EntityManager {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.createSheepMesh = function createSheepMesh() {
                    const group = new ctx.THREE.Group();
                    const woolMat = new ctx.THREE.MeshLambertMaterial({ color: 0xf8fafc });
                    const skinMat = new ctx.THREE.MeshLambertMaterial({ color: 0xfecdd3 });
                    const darkMat = new ctx.THREE.MeshLambertMaterial({ color: 0x1e293b });

                    const bodyPivot = new ctx.THREE.Group();
                    bodyPivot.position.set(0, 0.65, 0);
                    group.add(bodyPivot);

                    const body = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.76, 0.68, 1.05), woolMat);
                    bodyPivot.add(body);

                    const tail = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.22, 0.22, 0.18), woolMat);
                    tail.position.set(0, 0.12, -0.58);
                    bodyPivot.add(tail);

                    const headGroup = new ctx.THREE.Group();
                    headGroup.position.set(0, 0.18, 0.62);
                    const head = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.46, 0.46, 0.48), skinMat);
                    const woolHat = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.50, 0.14, 0.50), woolMat);
                    woolHat.position.set(0, 0.22, -0.02);
                    const eyeL = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.08, 0.08, 0.03), darkMat);
                    eyeL.position.set(0.13, 0.04, 0.24);
                    const eyeR = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.08, 0.08, 0.03), darkMat);
                    eyeR.position.set(-0.13, 0.04, 0.24);
                    headGroup.add(head, woolHat, eyeL, eyeR);
                    bodyPivot.add(headGroup);

                    const legGeo = new ctx.THREE.BoxGeometry(0.18, 0.46, 0.18);
                    const legs = [
                        [-0.22, -0.44, 0.32],
                        [0.22, -0.44, 0.32],
                        [-0.22, -0.44, -0.32],
                        [0.22, -0.44, -0.32]
                    ].map(([lx, ly, lz]) => {
                        const pivot = new ctx.THREE.Group();
                        pivot.position.set(lx, -0.25, lz);
                        const m = new ctx.THREE.Mesh(legGeo, skinMat);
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
                    return { root: group, bodyPivot, headGroup, legs };
                }

                ctx.updateEntityCounter = function updateEntityCounter() {
                    const el = document.getElementById('sheep-count-display');
                    if (el) el.textContent = `👥${ctx.entities.length}`;
                }

                ctx.spawnSheep = function spawnSheep(x, z) {
                    const meshRig = ctx.createSheepMesh();
                    const sy = ctx.getSurfaceY ? ctx.getSurfaceY(x, z) : 3.5;
                    meshRig.root.position.set(x, sy, z);
                    ctx.scene.add(meshRig.root);
                    ctx.entities.push({
                        kind: 'sheep',
                        netId: 'sheep-' + ctx.entities.length,
                        name: 'Овечка',
                        rig: meshRig,
                        pos: meshRig.root.position,
                        yaw: Math.random() * Math.PI * 2,
                        walkTimer: Math.random() * 4,
                        isMoving: true,
                        stepPhase: Math.random() * 6
                    });
                    ctx.updateEntityCounter();
                }

                ctx.spawnAnimeCharacter = function spawnAnimeCharacter(presetKey, x, z) {
                    const preset = ctx.PRESETS[presetKey];
                    if (!preset) return;
                    const configCopy = Object.assign({}, preset);
                    const rig = ctx.buildHumanoidRig(configCopy, { isPlayer: false });
                    const sy = ctx.getSurfaceY ? ctx.getSurfaceY(x, z) : 3.5;
                    rig.root.position.set(x, sy, z);
                    ctx.scene.add(rig.root);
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
                    ctx.entities.push(ent);
                    ctx.updateEntityCounter();
                    return ent;
                }

                ctx.rebuildAnimeEntity = function rebuildAnimeEntity(ent) {
                    if (!ent || ent.kind !== 'anime') return;
                    const oldIdx = ctx.registeredFemaleMeshes.indexOf(ent.rig);
                    if (oldIdx !== -1) ctx.registeredFemaleMeshes.splice(oldIdx, 1);
                    const savedPos = ent.pos.clone();
                    const savedYaw = ent.yaw;
                    ctx.scene.remove(ent.rig.root);
                    const newRig = ctx.buildHumanoidRig(ent.config, { isPlayer: false });
                    newRig.root.position.copy(savedPos);
                    newRig.root.rotation.y = savedYaw;
                    ctx.scene.add(newRig.root);
                    ent.rig = newRig;
                    ent.pos = newRig.root.position;
                    if (ctx.carriedEntity === ent) {
                        ctx.setEntitySheepPose(ent, true);
                    }
                }

                ctx.spawnSheep(8, -5);

                // Спавн стартовых персонажей из единого конфига GirlsConfig
                ctx.girlsConfig.constructor.DEFAULT_SPAWN_LIST.forEach(
                    ([key, ax, az]) => ctx.spawnAnimeCharacter(key, ax, az)
                );
    }
}
