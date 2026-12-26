/**
 * =============================================================================
 * КОНТРОЛЛЕР ИГРОКА И 3-Й РУКИ (PlayerController)
 * =============================================================================
 * Отвечает за сборку модели игрока, отображение 3-й руки, снежного бластера и видимость головы от 1-го / 3-го лица.
 * =============================================================================
 */

export class PlayerController {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.playerRig = null;
                ctx.heldBlockMesh = null;

                ctx.applyThirdArmSettings = function applyThirdArmSettings() {
                    if (!ctx.playerRig || !ctx.playerRig.thirdArmPivot) return;
                    ctx.playerRig.thirdArmPivot.visible = ctx.thirdArmVisible;
                    ctx.playerRig.thirdArmPivot.position.set(0, 0.08 + ctx.thirdArmOffsetY, 0.13);
                    const len = Math.max(0.4, ctx.thirdArmLength);
                    ctx.playerRig.thirdArmMesh.scale.set(1, len, 1);
                    ctx.playerRig.thirdArmMesh.position.set(0, 0, 0.28 * len);
                    ctx.playerRig.thirdArmTip.position.set(0, 0, 0.56 * len);
                    ctx.playerRig.thirdArmTip.visible = true;
                }

                ctx.syncHeldWeaponOnRig = function syncHeldWeaponOnRig(rig, itemId) {
                    if (!rig || !rig.rightArmPivot) return;
                    const isBlaster = itemId === 'snow_blaster';
                    const isBurgerLauncher = itemId === 'burger_launcher';
                    if (!rig._snowBlasterMesh && isBlaster) {
                        const g = new ctx.THREE.Group();
                        const bodyMat = new ctx.THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.35, roughness: 0.35 });
                        const whiteMat = new ctx.THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.25 });
                        const gripMat = new ctx.THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
                        const tankMat = new ctx.THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x0284c7, emissiveIntensity: 0.35, transparent: true, opacity: 0.9 });
                        const body = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.14, 0.16, 0.44), bodyMat);
                        body.position.set(0, 0, 0.12);
                        const barrel = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.045, 0.055, 0.28, 10), whiteMat);
                        barrel.rotation.x = Math.PI * 0.5;
                        barrel.position.set(0, 0.02, 0.42);
                        const grip = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.09, 0.18, 0.10), gripMat);
                        grip.position.set(0, -0.14, 0.0);
                        const tank1 = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.075, 10, 8), tankMat);
                        tank1.position.set(0, 0.13, 0.06);
                        const tank2 = new ctx.THREE.Mesh(new ctx.THREE.SphereGeometry(0.065, 10, 8), tankMat);
                        tank2.position.set(0, 0.12, 0.20);
                        g.add(body, barrel, grip, tank1, tank2);
                        g.position.set(0.0, -0.46, 0.22);
                        g.rotation.set(0.05, 0, 0);
                        rig.rightArmPivot.add(g);
                        rig._snowBlasterMesh = g;
                    }
                    if (rig._snowBlasterMesh) rig._snowBlasterMesh.visible = isBlaster;
                    if (!rig._burgerLauncherMesh && isBurgerLauncher) {
                        const bg = new ctx.THREE.Group();
                        const tubeMat = new ctx.THREE.MeshStandardMaterial({ color: 0xea580c, metalness: 0.3, roughness: 0.4 });
                        const goldMat = new ctx.THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.4, roughness: 0.3 });
                        const darkMat = new ctx.THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
                        const tube = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.11, 0.10, 0.72, 12), tubeMat);
                        tube.rotation.x = Math.PI * 0.5;
                        tube.position.set(0, 0.02, 0.18);
                        const muzzle = new ctx.THREE.Mesh(new ctx.THREE.CylinderGeometry(0.14, 0.12, 0.16, 12), goldMat);
                        muzzle.rotation.x = Math.PI * 0.5;
                        muzzle.position.set(0, 0.02, 0.56);
                        const grip = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.09, 0.18, 0.10), darkMat);
                        grip.position.set(0, -0.14, 0.06);
                        bg.add(tube, muzzle, grip);
                        bg.position.set(0.0, -0.46, 0.18);
                        bg.rotation.set(0.04, 0, 0);
                        rig.rightArmPivot.add(bg);
                        rig._burgerLauncherMesh = bg;
                    }
                    if (rig._burgerLauncherMesh) rig._burgerLauncherMesh.visible = isBurgerLauncher;
                };

                ctx.updateFirstPersonHeldBlock = function updateFirstPersonHeldBlock() {
                    if (ctx.heldBlockMesh) ctx.heldBlockMesh.visible = false;
                    const activeItem = ctx.hotbar[ctx.activeSlot] || null;
                    const isBlaster = activeItem === 'snow_blaster';
                    const isBurgerLauncher = activeItem === 'burger_launcher';
                    ctx.syncHeldWeaponOnRig(ctx.playerRig, activeItem);
                    const placeBtn = document.getElementById('btn-place');
                    if (placeBtn) {
                        const spans = placeBtn.querySelectorAll('span');
                        if (spans.length >= 2) {
                            if (isBurgerLauncher) { spans[0].textContent = '🍔'; spans[1].textContent = 'Огонь'; }
                            else if (isBlaster) { spans[0].textContent = '❄️'; spans[1].textContent = 'Огонь'; }
                            else { spans[0].textContent = '🧱'; spans[1].textContent = 'Ставить'; }
                        }
                    }
                    window._snowBlasterActive = isBlaster;
                    if (typeof window._updateSnowBlasterUI === 'function') window._updateSnowBlasterUI();
                }

                ctx.updateCameraVisibility = function updateCameraVisibility() {
                    if (!ctx.playerRig) return;
                    if (ctx.cameraMode === 0 && !ctx.isEditorOpen) {
                        ctx.playerRig.headGroup.visible = false;
                        document.getElementById('crosshair').classList.remove('hidden');
                    } else {
                        ctx.playerRig.headGroup.visible = true;
                        document.getElementById('crosshair').classList.add('hidden');
                    }
                }

                ctx.rebuildPlayerRig = function rebuildPlayerRig() {
                    if (ctx.playerRig) ctx.scene.remove(ctx.playerRig.root);
                    ctx.playerRig = ctx.buildHumanoidRig(ctx.playerSkinConfig, { isPlayer: true });
                    ctx.playerRig.root.scale.set(1.0, 1.0, 1.0);
                    ctx.scene.add(ctx.playerRig.root);

                    ctx.heldBlockMesh = new ctx.THREE.Mesh(
                        new ctx.THREE.BoxGeometry(0.24, 0.24, 0.24),
                        ctx.BLOCK_TYPES.grass.materials
                    );
                    ctx.heldBlockMesh.position.set(0, -0.52, 0.14);
                    ctx.playerRig.leftArmPivot.add(ctx.heldBlockMesh);

                    ctx.applyThirdArmSettings();
                    ctx.updateFirstPersonHeldBlock();
                    ctx.updateCameraVisibility();
                }
    }
}
