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

                ctx.updateFirstPersonHeldBlock = function updateFirstPersonHeldBlock() {
                    if (ctx.heldBlockMesh) ctx.heldBlockMesh.visible = false;
                    const isBlaster = ctx.hotbar[ctx.activeSlot] === 'snow_blaster';
                    if (ctx.playerRig && ctx.playerRig.rightArmPivot) {
                        if (!ctx.playerRig._snowBlasterMesh && isBlaster) {
                            const g = new ctx.gfx.Group();
                            const bodyMat = new ctx.gfx.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.35, roughness: 0.35 });
                            const whiteMat = new ctx.gfx.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.25 });
                            const gripMat = new ctx.gfx.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 });
                            const tankMat = new ctx.gfx.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x0284c7, emissiveIntensity: 0.35, transparent: true, opacity: 0.9 });
                            const body = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.14, 0.16, 0.44), bodyMat);
                            body.position.set(0, 0, 0.12);
                            const barrel = new ctx.gfx.Mesh(new ctx.gfx.CylinderGeometry(0.045, 0.055, 0.28, 10), whiteMat);
                            barrel.rotation.x = Math.PI * 0.5;
                            barrel.position.set(0, 0.02, 0.42);
                            const grip = new ctx.gfx.Mesh(new ctx.gfx.BoxGeometry(0.09, 0.18, 0.10), gripMat);
                            grip.position.set(0, -0.14, 0.0);
                            const tank1 = new ctx.gfx.Mesh(new ctx.gfx.SphereGeometry(0.075, 10, 8), tankMat);
                            tank1.position.set(0, 0.13, 0.06);
                            const tank2 = new ctx.gfx.Mesh(new ctx.gfx.SphereGeometry(0.065, 10, 8), tankMat);
                            tank2.position.set(0, 0.12, 0.20);
                            g.add(body, barrel, grip, tank1, tank2);
                            g.position.set(0.0, -0.46, 0.22);
                            g.rotation.set(0.05, 0, 0);
                            ctx.playerRig.rightArmPivot.add(g);
                            ctx.playerRig._snowBlasterMesh = g;
                        }
                        if (ctx.playerRig._snowBlasterMesh) {
                            ctx.playerRig._snowBlasterMesh.visible = isBlaster;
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
                    ctx.playerRig.root.scale.set(1.0, 1.30, 1.0);
                    ctx.scene.add(ctx.playerRig.root);

                    ctx.heldBlockMesh = new ctx.gfx.Mesh(
                        new ctx.gfx.BoxGeometry(0.24, 0.24, 0.24),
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
