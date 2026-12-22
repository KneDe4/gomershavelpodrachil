export function createSoftware3DShim() {
                const V3 = function (x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; };
                V3.prototype.set = function (x, y, z) { this.x = x; this.y = y; this.z = z; return this; };
                V3.prototype.copy = function (v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; };
                V3.prototype.clone = function () { return new V3(this.x, this.y, this.z); };
                V3.prototype.add = function (v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; };
                V3.prototype.sub = function (v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; };
                V3.prototype.subVectors = function (a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; };
                V3.prototype.addScaledVector = function (v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; };
                V3.prototype.multiplyScalar = function (s) { this.x *= s; this.y *= s; this.z *= s; return this; };
                V3.prototype.length = function () { return Math.hypot(this.x, this.y, this.z); };
                V3.prototype.distanceTo = function (v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); };
                V3.prototype.normalize = function () { const l = this.length() || 1; this.x /= l; this.y /= l; this.z /= l; return this; };
                V3.prototype.applyEuler = function (e) {
                    const cx = Math.cos(e.x), sx = Math.sin(e.x);
                    const cy = Math.cos(e.y), sy = Math.sin(e.y);
                    const cz = Math.cos(e.z), sz = Math.sin(e.z);
                    let x = this.x, y = this.y, z = this.z;
                    let x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
                    let y2 = y * cx - z1 * sx, z2 = y * sx + z1 * cx;
                    let x3 = x1 * cz - y2 * sz, y3 = x1 * sz + y2 * cz;
                    this.x = x3; this.y = y3; this.z = z2;
                    return this;
                };
                V3.prototype.project = function (cam) {
                    const dx = this.x - cam.position.x;
                    const dy = this.y - cam.position.y;
                    const dz = this.z - cam.position.z;
                    const cy = Math.cos(-cam.rotation.y), sy = Math.sin(-cam.rotation.y);
                    const rx = dx * cy + dz * sy;
                    const rz = -dx * sy + dz * cy;
                    const cp = Math.cos(-cam.rotation.x), sp = Math.sin(-cam.rotation.x);
                    const ry = dy * cp - rz * sp;
                    const fz = dy * sp + rz * cp;
                    const depth = -fz;
                    if (depth <= 0.08) { this.x = 0; this.y = 0; this.z = 2; return this; }
                    const f = 1 / Math.tan((cam.fov * Math.PI / 180) * 0.5);
                    this.x = (rx * f) / (depth * cam.aspect);
                    this.y = (ry * f) / depth;
                    this.z = 0.5;
                    return this;
                };

                const Euler = function (x = 0, y = 0, z = 0, order = 'YXZ') {
                    this.x = x; this.y = y; this.z = z; this.order = order;
                };
                Euler.prototype.set = function (x, y, z, order) {
                    this.x = x; this.y = y; this.z = z; if (order) this.order = order; return this;
                };

                const Color = function (c = 0xffffff) { this.hex = c; };
                Color.prototype.setHex = function (c) { this.hex = c; return this; };
                Color.prototype.set = function (c) { this.hex = c; return this; };
                Color.prototype.toCSS = function (shade = 1) {
                    let h = typeof this.hex === 'string' ? parseInt(this.hex.replace('#', ''), 16) : (this.hex || 0xcccccc);
                    const r = Math.min(255, Math.floor(((h >> 16) & 255) * shade));
                    const g = Math.min(255, Math.floor(((h >> 8) & 255) * shade));
                    const b = Math.min(255, Math.floor((h & 255) * shade));
                    return `rgb(${r},${g},${b})`;
                };

                const Matrix4 = function () { this.pos = new V3(); this.scaleVal = new V3(1, 1, 1); };
                Matrix4.prototype.compose = function (p, q, s) { this.pos.copy(p); this.scaleVal.copy(s); return this; };
                Matrix4.prototype.makeScale = function (x, y, z) { this.pos.set(0, 0, 0); this.scaleVal.set(x, y, z); return this; };

                const Quaternion = function () {};
                Quaternion.prototype.setFromEuler = function () { return this; };

                class Obj3D {
                    constructor() {
                        this.position = new V3();
                        this.rotation = new Euler();
                        this.scale = new V3(1, 1, 1);
                        this.matrix = new Matrix4();
                        this.children = [];
                        this.parent = null;
                        this.visible = true;
                        this.userData = {};
                    }
                    add(...items) {
                        items.forEach((child) => {
                            if (!child) return;
                            if (child.parent) child.parent.remove(child);
                            child.parent = this;
                            this.children.push(child);
                        });
                    }
                    remove(child) {
                        const i = this.children.indexOf(child);
                        if (i !== -1) { this.children.splice(i, 1); child.parent = null; }
                    }
                    lookAt(tx, ty, tz) {
                        const x = typeof tx === 'object' ? tx.x : tx;
                        const y = typeof tx === 'object' ? tx.y : ty;
                        const z = typeof tx === 'object' ? tx.z : tz;
                        const dx = x - this.position.x;
                        const dy = y - this.position.y;
                        const dz = z - this.position.z;
                        this.rotation.y = Math.atan2(-dx, -dz);
                        this.rotation.x = Math.atan2(dy, Math.hypot(dx, dz));
                    }
                    updateMatrix() { this.matrix.compose(this.position, null, this.scale); }
                    getWorldPosition(target) {
                        const chain = [];
                        let cur = this;
                        while (cur) { chain.push(cur); cur = cur.parent; }
                        const wp = new V3();
                        for (let i = chain.length - 1; i >= 0; i--) {
                            const node = chain[i];
                            const local = node.position.clone();
                            if (i < chain.length - 1) {
                                local.x *= chain[i + 1].scale.x;
                                local.y *= chain[i + 1].scale.y;
                                local.z *= chain[i + 1].scale.z;
                                local.applyEuler(chain[i + 1].rotation);
                            }
                            wp.add(local);
                        }
                        return target.copy(wp);
                    }
                }

                class Mesh extends Obj3D {
                    constructor(geometry, material) {
                        super();
                        this.geometry = geometry || { w: 1, h: 1, d: 1, isSphere: false };
                        this.material = material || { color: new Color(0xcccccc) };
                    }
                }

                class InstancedMesh extends Mesh {
                    constructor(geometry, material, count) {
                        super(geometry, material);
                        this.isInstancedMesh = true;
                        this.count = count;
                        this.matrices = new Array(count).fill(null).map(() => new Matrix4());
                        this.instanceMatrix = { needsUpdate: false, count };
                    }
                    setMatrixAt(i, m) {
                        if (this.matrices[i]) {
                            this.matrices[i].pos.copy(m.pos);
                            this.matrices[i].scaleVal.copy(m.scaleVal);
                        }
                    }
                    getMatrixAt(i, m) {
                        if (this.matrices[i]) {
                            m.pos.copy(this.matrices[i].pos);
                            m.scaleVal.copy(this.matrices[i].scaleVal);
                        }
                    }
                    dispose() {}
                }

                return {
                    isSoftwareShim: true,
                    MathUtils: { degToRad: (d) => d * Math.PI / 180 },
                    Vector3: V3,
                    Euler,
                    Color,
                    Matrix4,
                    Quaternion,
                    Object3D: Obj3D,
                    Group: Obj3D,
                    Scene: class extends Obj3D { constructor() { super(); this.background = new Color(0x78c4ff); this.fog = null; } },
                    Fog: function (c, n, f) { this.color = new Color(c); this.near = n; this.far = f; },
                    PerspectiveCamera: class extends Obj3D {
                        constructor(fov, aspect, near, far) { super(); this.fov = fov; this.aspect = aspect; this.near = near; this.far = far; }
                        updateProjectionMatrix() {}
                    },
                    BoxGeometry: function (w = 1, h = 1, d = 1) { this.w = w; this.h = h; this.d = d; this.isSphere = false; },
                    SphereGeometry: function (r = 0.5) { this.w = r * 2; this.h = r * 2; this.d = r * 2; this.r = r; this.isSphere = true; },
                    CylinderGeometry: function (rt = 0.5, rb = 0.5, h = 1) { this.w = Math.max(rt, rb) * 2; this.h = h; this.d = Math.max(rt, rb) * 2; this.isSphere = false; },
                    MeshLambertMaterial: function (p = {}) { this.color = new Color(p.color !== undefined ? p.color : 0xcccccc); },
                    MeshPhongMaterial: function (p = {}) { this.color = new Color(p.color !== undefined ? p.color : 0xcccccc); },
                    MeshBasicMaterial: function (p = {}) { this.color = new Color(p.color !== undefined ? p.color : 0xffffff); },
                    DoubleSide: 2,
                    CanvasTexture: function (c) { this.image = c; },
                    NearestFilter: 1,
                    AmbientLight: class extends Obj3D {},
                    HemisphereLight: class extends Obj3D {},
                    DirectionalLight: class extends Obj3D { constructor() { super(); this.shadow = { mapSize: {}, camera: {} }; } },
                    Mesh,
                    InstancedMesh,
                    WebGLRenderer: class {
                        constructor({ canvas }) {
                            this.canvas = canvas;
                            this.ctx = canvas.getContext('2d');
                            this.shadowMap = {};
                            this._pixelRatio = 1;
                        }
                        setSize(w, h) { this.canvas.width = w; this.canvas.height = h; }
                        setPixelRatio(ratio = 1) { this._pixelRatio = ratio; }
                        getPixelRatio() { return this._pixelRatio; }
                        dispose() {}
                        render(scene, cam) {
                            const ctx = this.ctx;
                            if (!ctx) return;
                            const w = this.canvas.width, h = this.canvas.height;
                            const grad = ctx.createLinearGradient(0, 0, 0, h);
                            grad.addColorStop(0, '#38bdf8');
                            grad.addColorStop(1, '#bae6fd');
                            ctx.fillStyle = grad;
                            ctx.fillRect(0, 0, w, h);

                            const f = 1 / Math.tan((cam.fov * Math.PI / 180) * 0.5);
                            const cy = Math.cos(-cam.rotation.y), sy = Math.sin(-cam.rotation.y);
                            const cp = Math.cos(-cam.rotation.x), sp = Math.sin(-cam.rotation.x);
                            const drawList = [];

                            const projectPt = (wx, wy, wz) => {
                                const dx = wx - cam.position.x;
                                const dy = wy - cam.position.y;
                                const dz = wz - cam.position.z;
                                const rx = dx * cy + dz * sy;
                                const rz = -dx * sy + dz * cy;
                                const ry = dy * cp - rz * sp;
                                const fz = dy * sp + rz * cp;
                                const depth = -fz;
                                if (depth <= 0.12) return null;
                                const sx = (rx * f / (depth * cam.aspect) + 1) * 0.5 * w;
                                const sy2 = (1 - ry * f / depth) * 0.5 * h;
                                                    return { sx, sy: sy2, depth };
                            };

                            const traverse = (node, pPos, pRot, pScale) => {
                                if (window.THREE && !window.THREE.isSoftwareShim) return;
                                if (!node.visible) return;
                                const local = node.position.clone();
                                local.x *= pScale.x; local.y *= pScale.y; local.z *= pScale.z;
                                const eRot = (pRot && pRot.isEuler) ? pRot : new (window.THREE && window.THREE.Euler ? window.THREE.Euler : Euler)(pRot.x || 0, pRot.y || 0, pRot.z || 0, pRot.order || 'XYZ');
                                if (typeof eRot.toArray !== 'function') eRot.toArray = function (a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; a[o + 3] = this.order || 'XYZ'; return a; };
                                local.applyEuler(eRot);
                                const wPos = pPos.clone().add(local);
                                const wRot = new Euler(pRot.x + node.rotation.x, pRot.y + node.rotation.y, pRot.z + node.rotation.z);
                                const wScale = new V3(pScale.x * node.scale.x, pScale.y * node.scale.y, pScale.z * node.scale.z);

                                if (node instanceof InstancedMesh) {
                                    const mat = Array.isArray(node.material) ? node.material[2] || node.material[0] : node.material;
                                    const colTop = mat.color ? mat.color.toCSS(1.06) : '#65a30d';
                                    const colSide = mat.color ? mat.color.toCSS(0.82) : '#4d7c0f';
                                    const gh = (node.geometry.h || 1);
                                    for (let i = 0; i < node.count; i++) {
                                        const m = node.matrices[i];
                                        if (m.pos.y < 2.8) continue;
                                        const p = projectPt(m.pos.x, m.pos.y, m.pos.z);
                                        if (!p || p.depth > 30) continue;
                                        const szW = (w * f / (p.depth * cam.aspect)) * 0.52;
                                        const szH = (h * f / p.depth) * 0.52 * gh;
                                        drawList.push({ depth: p.depth, sx: p.sx, sy: p.sy, szW, szH, colTop, colSide, isSphere: false });
                                    }
                                } else if (node instanceof Mesh && node.geometry) {
                                    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
                                    const colTop = mat && mat.color ? mat.color.toCSS(1.08) : '#f472b6';
                                    const colSide = mat && mat.color ? mat.color.toCSS(0.86) : '#db2777';
                                    const p = projectPt(wPos.x, wPos.y, wPos.z);
                                    if (p && p.depth < 34) {
                                        const szW = (w * f / (p.depth * cam.aspect)) * 0.5 * (node.geometry.w || 0.5) * wScale.x;
                                        const szH = (h * f / (p.depth)) * 0.5 * (node.geometry.h || 0.5) * wScale.y;
                                        drawList.push({ depth: p.depth, sx: p.sx, sy: p.sy, szW, szH, colTop, colSide, isSphere: !!node.geometry.isSphere });
                                    }
                                }
                                for (let i = 0; i < node.children.length; i++) traverse(node.children[i], wPos, wRot, wScale);
                            };

                            traverse(scene, new V3(), new Euler(), new V3(1, 1, 1));
                            drawList.sort((a, b) => b.depth - a.depth);
                            for (let i = 0; i < drawList.length; i++) {
                                const d = drawList[i];
                                if (d.isSphere) {
                                    ctx.fillStyle = d.colTop;
                                    ctx.beginPath();
                                    ctx.arc(d.sx, d.sy, Math.max(2, d.szW * 0.5), 0, Math.PI * 2);
                                    ctx.fill();
                                } else {
                                    ctx.fillStyle = d.colSide;
                                    ctx.fillRect(d.sx - d.szW * 0.5, d.sy - d.szH * 0.5, Math.max(1.5, d.szW), Math.max(1.5, d.szH));
                                    ctx.fillStyle = d.colTop;
                                    ctx.fillRect(d.sx - d.szW * 0.5, d.sy - d.szH * 0.5, Math.max(1.5, d.szW), Math.max(1, d.szH * 0.28));
                                }
                            }
                        }
                    }
                };
            }
