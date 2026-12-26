/**
 * =============================================================================
 * PLAYCANVAS SCENE & RUNTIME LAYER (pc-runtime.js)
 * =============================================================================
 * Нативная объектная модель поверх PlayCanvas (`window.pc`):
 * - Каждое тело/группа/меш/спрайт/инстанс создаёт настоящую `pc.Entity`
 *   и `pc.MeshInstance` с `pc.Mesh`, `pc.StandardMaterial` / `pc.BasicMaterial`
 *   и `pc.Texture`.
 * - Математика (Vec2, Vec3, Quat, Mat4, Color, Euler) использует примитивы PlayCanvas.
 * - GLB-модели загружаются через нативный PlayCanvas Container Asset (`pc.Asset('...', 'container', ...)`).
 * - Ноль зависимостей от сторонних WebGL-движков.
 * =============================================================================
 */

import {
    RAD_TO_DEG,
    DEG_TO_RAD,
    toPcColor,
    quatFromEulerRad,
    createBoxFaceMeshes,
    createBoxMesh,
    createSphereMesh,
    createCylinderMesh,
    createConeMesh,
    createCapsuleMesh,
    createTorusMesh,
    buildMesh,
    createCanvasTexture,
    loadImageTexture,
    createStandardMaterial,
    createGridEntity,
    loadGlbContainer,
    setEntityShadows
} from './pc-kit.js';

function getPC() {
    return window.pc;
}

/** Создаёт и возвращает обёртку-фабрику примитивов PlayCanvas, привязанную к pc.Application */
export function createPcRuntime(app) {
    const pc = getPC();
    const device = app.graphicsDevice;

    const NearestFilter = 'nearest';
    const DoubleSide = 'double';
    const PCFShadowMap = 'pcf3';
    const PCFSoftShadowMap = 'pcf5';

    /* ---- Color ---- */
    class Color {
        constructor(v = 0xffffff) {
            this._c = toPcColor(v);
        }
        get r() { return this._c.r; }
        set r(v) { this._c.r = v; }
        get g() { return this._c.g; }
        set g(v) { this._c.g = v; }
        get b() { return this._c.b; }
        set b(v) { this._c.b = v; }
        set(v) {
            this._c.copy(toPcColor(v));
            return this;
        }
        setHex(h) {
            this._c.copy(toPcColor(h));
            return this;
        }
        setRGB(r, g, b) {
            this._c.set(r, g, b, 1);
            return this;
        }
        copy(other) {
            if (other && other._c) this._c.copy(other._c);
            else if (other) this._c.set(other.r || 0, other.g || 0, other.b || 0, 1);
            return this;
        }
        clone() {
            const c = new Color();
            c._c.copy(this._c);
            return c;
        }
        getHex() {
            const r = Math.max(0, Math.min(255, Math.round(this._c.r * 255)));
            const g = Math.max(0, Math.min(255, Math.round(this._c.g * 255)));
            const b = Math.max(0, Math.min(255, Math.round(this._c.b * 255)));
            return (r << 16) | (g << 8) | b;
        }
        toPc() { return this._c; }
    }

    /* ---- Vector2 ---- */
    class Vector2 {
        constructor(x = 0, y = 0) {
            this.x = x;
            this.y = y;
        }
        set(x, y) { this.x = x; this.y = y; return this; }
        copy(v) { this.x = v.x; this.y = v.y; return this; }
        clone() { return new Vector2(this.x, this.y); }
    }

    /* ---- Euler (радианы) ---- */
    class Euler {
        constructor(x = 0, y = 0, z = 0, order = 'XYZ', onChange = null) {
            this._x = x;
            this._y = y;
            this._z = z;
            this._order = order;
            this._onChange = onChange;
        }
        get x() { return this._x; }
        set x(v) { this._x = v; if (this._onChange) this._onChange(); }
        get y() { return this._y; }
        set y(v) { this._y = v; if (this._onChange) this._onChange(); }
        get z() { return this._z; }
        set z(v) { this._z = v; if (this._onChange) this._onChange(); }
        get order() { return this._order; }
        set order(v) { this._order = v; if (this._onChange) this._onChange(); }
        set(x, y, z, order) {
            this._x = x;
            this._y = y;
            this._z = z;
            if (order) this._order = order;
            if (this._onChange) this._onChange();
            return this;
        }
        copy(e) {
            return this.set(e.x, e.y, e.z, e.order);
        }
        clone() { return new Euler(this._x, this._y, this._z, this._order); }
        setFromQuaternion(q, order = this._order) {
            const pq = q instanceof Quaternion ? q._q : new pc.Quat(q.x, q.y, q.z, q.w);
            const m = new pc.Mat4().setTRS(pc.Vec3.ZERO, pq, pc.Vec3.ONE);
            const d = m.data;
            const m11 = d[0], m12 = d[4], m13 = d[8];
            const m21 = d[1], m22 = d[5], m23 = d[9];
            const m31 = d[2], m32 = d[6], m33 = d[10];
            const clamp = (v) => Math.max(-1, Math.min(1, v));
            let x = 0, y = 0, z = 0;
            if (order === 'YXZ') {
                x = Math.asin(-clamp(m23));
                if (Math.abs(m23) < 0.9999999) {
                    y = Math.atan2(m13, m33);
                    z = Math.atan2(m21, m22);
                } else {
                    y = Math.atan2(-m31, m11);
                    z = 0;
                }
            } else {
                y = Math.asin(clamp(m13));
                if (Math.abs(m13) < 0.9999999) {
                    x = Math.atan2(-m23, m33);
                    z = Math.atan2(-m12, m11);
                } else {
                    x = Math.atan2(m32, m22);
                    z = 0;
                }
            }
            return this.set(x, y, z, order);
        }
    }

    /* ---- Quaternion (поверх pc.Quat) ---- */
    class Quaternion {
        constructor(x = 0, y = 0, z = 0, w = 1, onChange = null) {
            this._q = new pc.Quat(x, y, z, w);
            this._onChange = onChange;
        }
        get x() { return this._q.x; }
        set x(v) { this._q.x = v; if (this._onChange) this._onChange(); }
        get y() { return this._q.y; }
        set y(v) { this._q.y = v; if (this._onChange) this._onChange(); }
        get z() { return this._q.z; }
        set z(v) { this._q.z = v; if (this._onChange) this._onChange(); }
        get w() { return this._q.w; }
        set w(v) { this._q.w = v; if (this._onChange) this._onChange(); }
        set(x, y, z, w) {
            this._q.set(x, y, z, w);
            if (this._onChange) this._onChange();
            return this;
        }
        identity() { return this.set(0, 0, 0, 1); }
        copy(q) {
            return this.set(q.x, q.y, q.z, q.w);
        }
        clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
        setFromAxisAngle(axis, angleRad) {
            this._q.setFromAxisAngle(new pc.Vec3(axis.x, axis.y, axis.z), angleRad * RAD_TO_DEG);
            if (this._onChange) this._onChange();
            return this;
        }
        setFromEuler(euler) {
            quatFromEulerRad(euler.x, euler.y, euler.z, euler.order || 'XYZ', this._q);
            if (this._onChange) this._onChange();
            return this;
        }
        setFromUnitVectors(vFrom, vTo) {
            let r = vFrom.dot(vTo) + 1;
            if (r < 1e-6) {
                r = 0;
                if (Math.abs(vFrom.x) > Math.abs(vFrom.z)) {
                    this._q.set(-vFrom.y, vFrom.x, 0, r);
                } else {
                    this._q.set(0, -vFrom.z, vFrom.y, r);
                }
            } else {
                this._q.set(
                    vFrom.y * vTo.z - vFrom.z * vTo.y,
                    vFrom.z * vTo.x - vFrom.x * vTo.z,
                    vFrom.x * vTo.y - vFrom.y * vTo.x,
                    r
                );
            }
            this._q.normalize();
            if (this._onChange) this._onChange();
            return this;
        }
        setFromRotationMatrix(m) {
            this._q.setFromMat4(m._m || m);
            if (this._onChange) this._onChange();
            return this;
        }
        multiply(q) {
            this._q.mul(q._q || q);
            if (this._onChange) this._onChange();
            return this;
        }
        multiplyQuaternions(a, b) {
            this._q.mul2(a._q || a, b._q || b);
            if (this._onChange) this._onChange();
            return this;
        }
        slerp(qb, t) {
            this._q.slerp(this._q, qb._q || qb, t);
            if (this._onChange) this._onChange();
            return this;
        }
        normalize() {
            this._q.normalize();
            if (this._onChange) this._onChange();
            return this;
        }
        invert() {
            this._q.invert();
            if (this._onChange) this._onChange();
            return this;
        }
    }

    /* ---- Vector3 ---- */
    class Vector3 {
        constructor(x = 0, y = 0, z = 0) {
            this.x = x;
            this.y = y;
            this.z = z;
        }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
        copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
        clone() { return new Vector3(this.x, this.y, this.z); }
        add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
        addVectors(a, b) { this.x = a.x + b.x; this.y = a.y + b.y; this.z = a.z + b.z; return this; }
        addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
        sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
        subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
        multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
        divideScalar(s) { return s !== 0 ? this.multiplyScalar(1 / s) : this.set(0, 0, 0); }
        dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
        cross(v) { return this.crossVectors(this, v); }
        crossVectors(a, b) {
            const ax = a.x, ay = a.y, az = a.z;
            const bx = b.x, by = b.y, bz = b.z;
            this.x = ay * bz - az * by;
            this.y = az * bx - ax * bz;
            this.z = ax * by - ay * bx;
            return this;
        }
        lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
        length() { return Math.sqrt(this.lengthSq()); }
        distanceTo(v) {
            const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z;
            return Math.sqrt(dx * dx + dy * dy + dz * dz);
        }
        distanceToSquared(v) {
            const dx = this.x - v.x, dy = this.y - v.y, dz = this.z - v.z;
            return dx * dx + dy * dy + dz * dz;
        }
        normalize() {
            const l = this.length();
            return l > 0 ? this.divideScalar(l) : this.set(0, 0, 0);
        }
        negate() { this.x = -this.x; this.y = -this.y; this.z = -this.z; return this; }
        lerp(v, alpha) {
            this.x += (v.x - this.x) * alpha;
            this.y += (v.y - this.y) * alpha;
            this.z += (v.z - this.z) * alpha;
            return this;
        }
        lerpVectors(a, b, alpha) {
            this.x = a.x + (b.x - a.x) * alpha;
            this.y = a.y + (b.y - a.y) * alpha;
            this.z = a.z + (b.z - a.z) * alpha;
            return this;
        }
        applyEuler(euler) {
            const q = quatFromEulerRad(euler.x, euler.y, euler.z, euler.order || 'XYZ');
            const out = q.transformVector(new pc.Vec3(this.x, this.y, this.z));
            return this.set(out.x, out.y, out.z);
        }
        applyQuaternion(q) {
            const pq = q._q || q;
            const out = pq.transformVector(new pc.Vec3(this.x, this.y, this.z));
            return this.set(out.x, out.y, out.z);
        }
        applyMatrix4(m) {
            const e = (m._m ? m._m.data : m.elements);
            const x = this.x, y = this.y, z = this.z;
            const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
            this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
            this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
            this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
            return this;
        }
        project(camera) {
            const vp = new pc.Mat4();
            const proj = camera._cam ? camera._cam.projectionMatrix : null;
            const view = camera.entity ? camera.entity.getWorldTransform().clone().invert() : null;
            if (proj && view) {
                vp.mul2(proj, view);
                const out = new pc.Vec4(this.x, this.y, this.z, 1);
                vp.transformVec4(out, out);
                const iw = out.w !== 0 ? 1 / out.w : 1;
                this.set(out.x * iw, out.y * iw, out.z * iw);
            }
            return this;
        }
    }

    /* ---- Matrix4 (поверх pc.Mat4) ---- */
    class Matrix4 {
        constructor() {
            this._m = new pc.Mat4();
            this._m.setIdentity();
        }
        get elements() { return this._m.data; }
        identity() { this._m.setIdentity(); return this; }
        copy(m) { this._m.copy(m._m || m); return this; }
        clone() { const r = new Matrix4(); r._m.copy(this._m); return r; }
        makeScale(x, y, z) { this._m.setScale(x, y, z); return this; }
        makeTranslation(x, y, z) { this._m.setTranslate(x, y, z); return this; }
        compose(position, quaternion, scale) {
            const p = new pc.Vec3(position.x, position.y, position.z);
            const q = quaternion._q || new pc.Quat(quaternion.x, quaternion.y, quaternion.z, quaternion.w);
            const s = new pc.Vec3(scale.x, scale.y, scale.z);
            this._m.setTRS(p, q, s);
            return this;
        }
        decompose(position, quaternion, scale) {
            const p = new pc.Vec3();
            const s = new pc.Vec3();
            const q = new pc.Quat();
            this._m.getTranslation(p);
            this._m.getScale(s);
            q.setFromMat4(this._m);
            if (position) position.set(p.x, p.y, p.z);
            if (quaternion) quaternion.set(q.x, q.y, q.z, q.w);
            if (scale) scale.set(s.x, s.y, s.z);
            return this;
        }
        multiplyMatrices(a, b) {
            this._m.mul2(a._m || a, b._m || b);
            return this;
        }
        invert() {
            this._m.invert();
            return this;
        }
        lookAt(eye, target, up) {
            this._m.setLookAt(
                new pc.Vec3(eye.x, eye.y, eye.z),
                new pc.Vec3(target.x, target.y, target.z),
                new pc.Vec3(up.x, up.y, up.z)
            );
            return this;
        }
    }

    /* ---- Texture ---- */
    class Texture {
        constructor(pcTex = null) {
            this._tex = pcTex;
            this.magFilter = NearestFilter;
            this.minFilter = NearestFilter;
            this.needsUpdate = false;
        }
        set needsUpdate(v) {
            if (v && this._tex) {
                try { this._tex.upload(); } catch (_) {}
            }
        }
        get needsUpdate() { return false; }
        dispose() {
            if (this._tex) {
                try { this._tex.destroy(); } catch (_) {}
                this._tex = null;
            }
        }
    }

    class CanvasTexture extends Texture {
        constructor(canvas) {
            super(createCanvasTexture(device, canvas, true));
            this.image = canvas;
        }
    }

    class TextureLoader {
        load(url, onLoad, onProgress, onError) {
            const pcTex = loadImageTexture(
                device,
                url,
                true,
                () => { if (typeof onLoad === 'function') onLoad(wrapper); },
                (err) => { if (typeof onError === 'function') onError(err); }
            );
            const wrapper = new Texture(pcTex);
            return wrapper;
        }
    }

    /* ---- Material ---- */
    class BaseMaterial {
        constructor(opts = {}, unlit = false) {
            this.userData = {};
            this._opts = Object.assign({}, opts);
            this._unlit = unlit;
            this._color = new Color(opts.color !== undefined ? opts.color : 0xffffff);
            this._emissive = new Color(opts.emissive !== undefined ? opts.emissive : 0x000000);
            this._emissiveIntensity = opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : (opts.emissive ? 1.0 : 0.0);
            this._map = opts.map || null;
            this._opacity = opts.opacity !== undefined ? opts.opacity : 1.0;
            this._transparent = !!opts.transparent;
            this._alphaTest = opts.alphaTest || 0;
            this._roughness = opts.roughness !== undefined ? opts.roughness : (opts.shininess !== undefined ? Math.max(0.05, 1 - opts.shininess / 100) : 0.72);
            this._metalness = opts.metalness || 0;
            this._side = opts.side || null;
            this._depthWrite = opts.depthWrite !== undefined ? opts.depthWrite : true;
            this._depthTest = opts.depthTest !== undefined ? opts.depthTest : true;
            this._fog = opts.fog !== false;
            this._mat = this._buildPcMat();
        }
        _buildPcMat() {
            return createStandardMaterial({
                color: this._color.getHex(),
                map: this._map ? this._map._tex : null,
                emissive: this._emissive.getHex(),
                emissiveIntensity: this._emissiveIntensity,
                unlit: this._unlit,
                fog: this._fog,
                roughness: this._roughness,
                metalness: this._metalness,
                opacity: this._opacity,
                transparent: this._transparent,
                alphaTest: this._alphaTest,
                doubleSided: this._side === DoubleSide,
                depthWrite: this._depthWrite,
                depthTest: this._depthTest
            });
        }
        _sync() {
            const m = this._mat;
            if (!m) return;
            if (this._unlit) {
                m.useLighting = false;
                m.emissive.copy(this._color.toPc());
                m.emissiveIntensity = 1.0;
                if (this._map && this._map._tex) {
                    m.emissiveMap = this._map._tex;
                    m.diffuseMap = this._map._tex;
                }
            } else {
                m.diffuse.copy(this._color.toPc());
                if (this._map && this._map._tex) {
                    m.diffuseMap = this._map._tex;
                }
                m.emissive.copy(this._emissive.toPc());
                m.emissiveIntensity = this._emissiveIntensity;
                m.metalness = this._metalness;
                m.useMetalness = this._metalness > 0;
                m.gloss = Math.max(0, Math.min(1, 1 - this._roughness));
            }
            m.opacity = this._opacity;
            m.blendType = (this._transparent || this._opacity < 1) ? pc.BLEND_NORMAL : pc.BLEND_NONE;
            m.alphaTest = this._alphaTest;
            if (this._map && this._map._tex && (this._transparent || this._alphaTest > 0)) {
                m.opacityMap = this._map._tex;
            }
            m.depthWrite = this._depthWrite;
            m.depthTest = this._depthTest;
            m.useFog = this._fog;
            if (this._side === DoubleSide) {
                m.cull = pc.CULLFACE_NONE;
                m.twoSidedLighting = true;
            } else {
                m.cull = pc.CULLFACE_BACK;
            }
            m.update();
        }
        get color() { return this._color; }
        set color(v) { this._color.set(v); this._sync(); }
        get emissive() { return this._emissive; }
        set emissive(v) { this._emissive.set(v); this._sync(); }
        get emissiveIntensity() { return this._emissiveIntensity; }
        set emissiveIntensity(v) { this._emissiveIntensity = v; this._sync(); }
        get map() { return this._map; }
        set map(v) { this._map = v; this._sync(); }
        get opacity() { return this._opacity; }
        set opacity(v) { this._opacity = v; this._sync(); }
        get transparent() { return this._transparent; }
        set transparent(v) { this._transparent = !!v; this._sync(); }
        get alphaTest() { return this._alphaTest; }
        set alphaTest(v) { this._alphaTest = v; this._sync(); }
        get roughness() { return this._roughness; }
        set roughness(v) { this._roughness = v; this._sync(); }
        get metalness() { return this._metalness; }
        set metalness(v) { this._metalness = v; this._sync(); }
        get depthWrite() { return this._depthWrite; }
        set depthWrite(v) { this._depthWrite = v; this._sync(); }
        get depthTest() { return this._depthTest; }
        set depthTest(v) { this._depthTest = v; this._sync(); }
        get side() { return this._side; }
        set side(v) { this._side = v; this._sync(); }
        set needsUpdate(v) { if (v) this._sync(); }
        get needsUpdate() { return false; }
        clone() {
            const c = new this.constructor(Object.assign({}, this._opts, {
                color: this._color.getHex(),
                emissive: this._emissive.getHex(),
                emissiveIntensity: this._emissiveIntensity,
                map: this._map,
                opacity: this._opacity,
                transparent: this._transparent,
                alphaTest: this._alphaTest,
                roughness: this._roughness,
                metalness: this._metalness,
                side: this._side,
                depthWrite: this._depthWrite,
                depthTest: this._depthTest
            }));
            return c;
        }
        dispose() {
            if (this._mat) {
                try { this._mat.destroy(); } catch (_) {}
                this._mat = null;
            }
        }
    }

    class MeshBasicMaterial extends BaseMaterial { constructor(opts) { super(opts, true); } }
    class MeshLambertMaterial extends BaseMaterial { constructor(opts) { super(Object.assign({ roughness: 0.92, metalness: 0 }, opts), false); } }
    class MeshPhongMaterial extends BaseMaterial { constructor(opts) { super(Object.assign({ roughness: 0.45, metalness: 0.05 }, opts), false); } }
    class MeshStandardMaterial extends BaseMaterial { constructor(opts) { super(opts, false); } }
    class SpriteMaterial extends BaseMaterial { constructor(opts) { super(Object.assign({ transparent: true, fog: true }, opts), true); } }

    /* ---- Geometry (backed by pc.Mesh) ---- */
    class Float32BufferAttribute {
        constructor(array, itemSize) {
            this.array = array instanceof Float32Array ? array : new Float32Array(array);
            this.itemSize = itemSize;
            this.count = Math.floor(this.array.length / itemSize);
            this.needsUpdate = false;
        }
        getX(i) { return this.array[i * this.itemSize]; }
        getY(i) { return this.array[i * this.itemSize + 1]; }
        getZ(i) { return this.array[i * this.itemSize + 2]; }
        setXYZ(i, x, y, z) {
            const o = i * this.itemSize;
            this.array[o] = x;
            this.array[o + 1] = y;
            this.array[o + 2] = z;
        }
    }

    class BufferGeometry {
        constructor() {
            this.attributes = {};
            this.index = null;
            this.userData = {};
            this._mesh = null;
            this._faceMeshes = null;
        }
        clone() {
            const g = new BufferGeometry();
            for (const k of Object.keys(this.attributes)) {
                const a = this.attributes[k];
                g.attributes[k] = new Float32BufferAttribute(new Float32Array(a.array), a.itemSize);
            }
            if (this.index) g.index = this.index.slice ? this.index.slice() : this.index;
            g._mesh = this._mesh;
            g._faceMeshes = this._faceMeshes;
            return g;
        }
        setAttribute(name, attr) {
            this.attributes[name] = attr;
            this._mesh = null;
            return this;
        }
        setFromPoints(points = []) {
            const arr = new Float32Array(points.length * 3);
            for (let i = 0; i < points.length; i++) {
                arr[i * 3] = points[i].x || 0;
                arr[i * 3 + 1] = points[i].y || 0;
                arr[i * 3 + 2] = points[i].z || 0;
            }
            this.attributes.position = new Float32BufferAttribute(arr, 3);
            this._mesh = null;
            return this;
        }
        getAttribute(name) {
            return this.attributes[name] || null;
        }
        setIndex(idx) {
            this.index = idx;
            this._mesh = null;
            return this;
        }
        computeVertexNormals() {
            const pos = this.attributes.position;
            if (!pos) return;
            const normals = pc.calculateNormals(Array.from(pos.array), this.index ? Array.from(this.index) : undefined);
            this.attributes.normal = new Float32BufferAttribute(normals, 3);
            this._mesh = null;
        }
        getPcMesh() {
            if (this._mesh) return this._mesh;
            const pos = this.attributes.position;
            if (pos) {
                const positions = Array.from(pos.array);
                const normals = this.attributes.normal ? Array.from(this.attributes.normal.array) : null;
                const uvs = this.attributes.uv ? Array.from(this.attributes.uv.array) : null;
                const indices = this.index ? Array.from(this.index.array || this.index) : null;
                this._mesh = buildMesh(device, { positions, normals, uvs, indices });
                return this._mesh;
            }
            this._mesh = createBoxMesh(device, 0.01, 0.01, 0.01);
            return this._mesh;
        }
        dispose() {
            this._mesh = null;
            this._faceMeshes = null;
        }
    }

    class BoxGeometry extends BufferGeometry {
        constructor(w = 1, h = 1, d = 1) {
            super();
            this._w = w; this._h = h; this._d = d;
            this._mesh = createBoxMesh(device, w, h, d);
            this._faceMeshes = createBoxFaceMeshes(device, w, h, d);
        }
    }

    class SphereGeometry extends BufferGeometry {
        constructor(r = 0.5, wSeg = 16, hSeg = 12) {
            super();
            this._mesh = createSphereMesh(device, r, wSeg, hSeg);
        }
    }

    class CylinderGeometry extends BufferGeometry {
        constructor(rTop = 0.5, rBot = 0.5, h = 1, radSeg = 16) {
            super();
            this._mesh = createCylinderMesh(device, rTop, rBot, h, radSeg);
        }
    }

    class ConeGeometry extends BufferGeometry {
        constructor(r = 0.5, h = 1, radSeg = 16) {
            super();
            this._mesh = createConeMesh(device, r, h, radSeg);
        }
    }

    class CapsuleGeometry extends BufferGeometry {
        constructor(r = 0.25, len = 0.5, capSeg = 8, radSeg = 12) {
            super();
            this._mesh = createCapsuleMesh(device, r, len, radSeg);
        }
    }

    class TorusGeometry extends BufferGeometry {
        constructor(r = 0.5, tube = 0.15, radSeg = 12, tubSeg = 24) {
            super();
            this._mesh = createTorusMesh(device, r, tube, radSeg, tubSeg);
        }
    }

    class LatheGeometry extends BufferGeometry {
        constructor(points = [], segments = 16) {
            super();
            const pts = Array.isArray(points) && points.length >= 2 ? points : [new Vector2(0.01, -0.15), new Vector2(0.2, 0), new Vector2(0.01, 0.15)];
            const seg = Math.max(6, segments);
            const positions = [];
            const uvs = [];
            const indices = [];
            for (let i = 0; i <= seg; i++) {
                const phi = (i / seg) * Math.PI * 2;
                const sinP = Math.sin(phi);
                const cosP = Math.cos(phi);
                for (let j = 0; j < pts.length; j++) {
                    const p = pts[j];
                    positions.push(p.x * sinP, p.y, p.x * cosP);
                    uvs.push(i / seg, j / Math.max(1, pts.length - 1));
                }
            }
            const stride = pts.length;
            for (let i = 0; i < seg; i++) {
                for (let j = 0; j < stride - 1; j++) {
                    const a = i * stride + j;
                    const b = (i + 1) * stride + j;
                    const c = (i + 1) * stride + j + 1;
                    const d = i * stride + j + 1;
                    indices.push(a, b, d, b, c, d);
                }
            }
            this._mesh = buildMesh(device, { positions, uvs, indices });
        }
    }

    class CatmullRomCurve3 {
        constructor(points = []) {
            this.points = points;
        }
        getPoint(t) {
            const pts = this.points;
            if (!pts.length) return new Vector3();
            if (pts.length === 1) return pts[0].clone();
            const p = (pts.length - 1) * Math.max(0, Math.min(1, t));
            const idx = Math.floor(p);
            const frac = p - idx;
            const a = pts[idx];
            const b = pts[Math.min(pts.length - 1, idx + 1)];
            return new Vector3().lerpVectors(a, b, frac);
        }
    }

    class TubeGeometry extends BufferGeometry {
        constructor(curve, tubularSegments = 12, radius = 0.04, radialSegments = 6) {
            super();
            const positions = [];
            const indices = [];
            const ts = Math.max(4, tubularSegments);
            const rs = Math.max(4, radialSegments);
            for (let i = 0; i <= ts; i++) {
                const p = curve.getPoint(i / ts);
                const pNext = curve.getPoint(Math.min(1, (i + 0.5) / ts));
                const dir = new Vector3().subVectors(pNext, p);
                if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
                dir.normalize();
                const up = Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
                const side = new Vector3().crossVectors(dir, up).normalize();
                const binorm = new Vector3().crossVectors(dir, side).normalize();
                for (let j = 0; j <= rs; j++) {
                    const a = (j / rs) * Math.PI * 2;
                    const ca = Math.cos(a) * radius;
                    const sa = Math.sin(a) * radius;
                    positions.push(
                        p.x + side.x * ca + binorm.x * sa,
                        p.y + side.y * ca + binorm.y * sa,
                        p.z + side.z * ca + binorm.z * sa
                    );
                }
            }
            const stride = rs + 1;
            for (let i = 0; i < ts; i++) {
                for (let j = 0; j < rs; j++) {
                    const a = i * stride + j;
                    const b = (i + 1) * stride + j;
                    const c = (i + 1) * stride + j + 1;
                    const d = i * stride + j + 1;
                    indices.push(a, b, d, b, c, d);
                }
            }
            this._mesh = buildMesh(device, { positions, indices });
        }
    }

    /* ---- Object3D (backed by pc.Entity) ---- */
    /* ---- SyncedVec3 (быстрая замена Proxy для position / scale) ---- */
    class SyncedVec3 extends Vector3 {
        constructor(x, y, z, onChange) {
            super(x, y, z);
            this._x = x;
            this._y = y;
            this._z = z;
            this._onChange = onChange;
        }
        get x() { return this._x; }
        set x(v) { this._x = v; if (this._onChange) this._onChange(this._x, this._y, this._z); }
        get y() { return this._y; }
        set y(v) { this._y = v; if (this._onChange) this._onChange(this._x, this._y, this._z); }
        get z() { return this._z; }
        set z(v) { this._z = v; if (this._onChange) this._onChange(this._x, this._y, this._z); }
        set(x, y, z) {
            this._x = x;
            this._y = y;
            this._z = z;
            if (this._onChange) this._onChange(x, y, z);
            return this;
        }
        setScalar(s) {
            this._x = s;
            this._y = s;
            this._z = s;
            if (this._onChange) this._onChange(s, s, s);
            return this;
        }
        copy(v) {
            this._x = v.x;
            this._y = v.y;
            this._z = v.z;
            if (this._onChange) this._onChange(this._x, this._y, this._z);
            return this;
        }
    }

    class Object3D {
        constructor(name = 'obj', existingEntity = null) {
            this.entity = existingEntity || new pc.Entity(name);
            this.name = name;
            this.children = [];
            this.parent = null;
            this.userData = {};
            this._visible = true;
            this._castShadow = false;
            this._receiveShadow = false;
            this._rotDirty = false;
            this.matrix = new Matrix4();
            this._matrixWorldCache = null;
            this._quat = new Quaternion(0, 0, 0, 1, () => {
                if (this._suppressSync) return;
                this._syncQuatToEntity();
            });
            this._euler = new Euler(0, 0, 0, 'XYZ', () => {
                if (this._suppressSync) return;
                this._suppressSync = true;
                this._quat.setFromEuler(this._euler);
                this._suppressSync = false;
                this._syncQuatToEntity();
            });
            this._suppressSync = false;
            const ent = this.entity;
            this._pos = new SyncedVec3(0, 0, 0, (x, y, z) => ent.setLocalPosition(x, y, z));
            this._scale = new SyncedVec3(1, 1, 1, (x, y, z) => ent.setLocalScale(x, y, z));
            this.position = this._pos;
            this.scale = this._scale;
            this.rotation = this._euler;
            this.quaternion = this._quat;
            if (existingEntity) {
                const lp = existingEntity.getLocalPosition();
                const ls = existingEntity.getLocalScale();
                const lq = existingEntity.getLocalRotation();
                this._pos._x = lp.x; this._pos._y = lp.y; this._pos._z = lp.z;
                this._scale._x = ls.x; this._scale._y = ls.y; this._scale._z = ls.z;
                this._suppressSync = true;
                this._quat.set(lq.x, lq.y, lq.z, lq.w);
                this._euler.setFromQuaternion(this._quat, 'XYZ');
                this._suppressSync = false;
            }
        }
        _syncQuatToEntity() {
            this.entity.setLocalRotation(this._quat._q);
        }
        get visible() { return this._visible; }
        set visible(v) {
            this._visible = !!v;
            if (this.entity) this.entity.enabled = this._visible;
        }
        get castShadow() { return this._castShadow; }
        set castShadow(v) {
            this._castShadow = !!v;
            if (this.entity && this.entity.render) this.entity.render.castShadows = this._castShadow;
        }
        get receiveShadow() { return this._receiveShadow; }
        set receiveShadow(v) {
            this._receiveShadow = !!v;
            if (this.entity && this.entity.render) this.entity.render.receiveShadows = this._receiveShadow;
        }
        get matrixWorld() {
            if (!this._matrixWorldCache) this._matrixWorldCache = new Matrix4();
            this._matrixWorldCache._m.copy(this.entity.getWorldTransform());
            return this._matrixWorldCache;
        }
        add(...objs) {
            for (const o of objs) {
                if (!o) continue;
                if (o.parent && o.parent !== this) o.parent.remove(o);
                if (!this.children.includes(o)) this.children.push(o);
                o.parent = this;
                if (o.entity && this.entity && o.entity.parent !== this.entity) {
                    this.entity.addChild(o.entity);
                }
            }
            return this;
        }
        remove(...objs) {
            for (const o of objs) {
                if (!o) continue;
                const idx = this.children.indexOf(o);
                if (idx !== -1) this.children.splice(idx, 1);
                if (o.parent === this) o.parent = null;
                if (o.entity && o.entity.parent === this.entity) {
                    this.entity.removeChild(o.entity);
                }
            }
            return this;
        }
        getWorldPosition(target) {
            const wp = this.entity.getPosition();
            if (target) return target.set(wp.x, wp.y, wp.z);
            return new Vector3(wp.x, wp.y, wp.z);
        }
        getWorldQuaternion(target) {
            const wq = this.entity.getRotation();
            if (target) return target.set(wq.x, wq.y, wq.z, wq.w);
            return new Quaternion(wq.x, wq.y, wq.z, wq.w);
        }
        lookAt(x, y, z) {
            if (x && typeof x === 'object') {
                this.entity.lookAt(x.x, x.y, x.z);
            } else {
                this.entity.lookAt(x, y, z);
            }
            const lq = this.entity.getLocalRotation();
            this._suppressSync = true;
            this._quat.set(lq.x, lq.y, lq.z, lq.w);
            this._euler.setFromQuaternion(this._quat, this._euler.order);
            this._suppressSync = false;
        }
        traverse(cb) {
            cb(this);
            for (let i = 0; i < this.children.length; i++) {
                this.children[i].traverse(cb);
            }
        }
        updateMatrix() {
            this.matrix.compose(this._pos, this._quat, this._scale);
        }
        updateMatrixWorld() {
            this.updateMatrix();
            if (this.entity && typeof this.entity.syncHierarchy === 'function') {
                this.entity.syncHierarchy();
            }
        }
    }

    class Group extends Object3D {
        constructor(name = 'group') {
            super(name);
        }
    }

    /* ---- Mesh (backed by pc.Entity + render component) ---- */
    class Mesh extends Object3D {
        constructor(geometry, material, name = 'mesh') {
            super(name);
            this.geometry = geometry;
            this.material = material;
            this._buildRenderComponent();
        }
        _buildRenderComponent() {
            if (!this.geometry) return;
            const mats = Array.isArray(this.material) ? this.material : [this.material];
            let meshInstances = [];
            if (Array.isArray(this.material) && this.geometry._faceMeshes) {
                meshInstances = this.geometry._faceMeshes.map((fm, i) => {
                    const mat = mats[i] || mats[0];
                    return new pc.MeshInstance(fm, mat ? mat._mat : new pc.StandardMaterial());
                });
            } else {
                const pm = this.geometry.getPcMesh();
                const mat = mats[0];
                meshInstances = [new pc.MeshInstance(pm, mat ? mat._mat : new pc.StandardMaterial())];
            }
            this.entity.addComponent('render', {
                meshInstances,
                castShadows: this._castShadow,
                receiveShadows: this._receiveShadow
            });
        }
    }

    /* ---- InstancedMesh (нативный GPU hardware instancing PlayCanvas) ---- */
    class InstancedMesh extends Object3D {
        constructor(geometry, material, count = 0) {
            super('instanced-mesh');
            this.geometry = geometry;
            this.material = material;
            this.count = Math.max(0, count | 0);
            this._matrices = new Float32Array(Math.max(1, this.count) * 16);
            this._vb = null;
            this._meshInstances = [];
            this._dirty = false;

            const self = this;
            this.instanceMatrix = {
                get needsUpdate() { return self._dirty; },
                set needsUpdate(v) {
                    if (v) self._uploadInstances();
                }
            };

            if (this.count <= 0) return;

            const format = pc.VertexFormat.getDefaultInstancingFormat(device);
            this._vb = new pc.VertexBuffer(device, format, this.count, {
                usage: pc.BUFFER_DYNAMIC,
                data: this._matrices
            });

            const pm = geometry ? geometry.getPcMesh() : null;
            const mats = Array.isArray(material) ? material : [material];
            const faceMeshes = (Array.isArray(material) && geometry && geometry._faceMeshes) ? geometry._faceMeshes : null;

            if (faceMeshes) {
                this._meshInstances = faceMeshes.map((fm, fi) => {
                    const mat = mats[fi] || mats[0];
                    const mi = new pc.MeshInstance(fm, mat ? mat._mat : new pc.StandardMaterial());
                    mi.setInstancing(this._vb, false);
                    mi.instancingCount = this.count;
                    return mi;
                });
            } else {
                const mat = mats[0];
                const mi = new pc.MeshInstance(pm, mat ? mat._mat : new pc.StandardMaterial());
                mi.setInstancing(this._vb, false);
                mi.instancingCount = this.count;
                this._meshInstances = [mi];
            }

            this.entity.addComponent('render', {
                meshInstances: this._meshInstances,
                castShadows: false,
                receiveShadows: true
            });
        }
        _uploadInstances() {
            if (!this._vb || this.count <= 0) return;
            this._vb.setData(this._matrices);
            this._dirty = false;
        }
        set castShadow(v) {
            this._castShadow = !!v;
            if (this.entity && this.entity.render) this.entity.render.castShadows = this._castShadow;
        }
        get castShadow() { return this._castShadow; }
        set receiveShadow(v) {
            this._receiveShadow = !!v;
            if (this.entity && this.entity.render) this.entity.render.receiveShadows = this._receiveShadow;
        }
        get receiveShadow() { return this._receiveShadow; }
        setMatrixAt(index, mat4) {
            if (index < 0 || index >= this.count) return;
            const data = mat4._m ? mat4._m.data : (mat4.data || mat4.elements);
            if (!data) return;
            this._matrices.set(data, index * 16);
            this._dirty = true;
        }
        dispose() {
            if (this._meshInstances) {
                for (let i = 0; i < this._meshInstances.length; i++) {
                    this._meshInstances[i].setInstancing(null);
                }
                this._meshInstances.length = 0;
            }
            if (this._vb) {
                try { this._vb.destroy(); } catch (_) {}
                this._vb = null;
            }
        }
    }

    /* ---- Sprite (billboard quad entity) ---- */
    class Sprite extends Object3D {
        constructor(material) {
            super('sprite');
            this.material = material;
            this.isSprite = true;
            const quad = pc.Mesh.fromGeometry(device, new pc.PlaneGeometry({ halfExtents: new pc.Vec2(0.5, 0.5) }));
            const mi = new pc.MeshInstance(quad, material ? material._mat : new pc.StandardMaterial());
            this.entity.addComponent('render', {
                meshInstances: [mi],
                castShadows: false,
                receiveShadows: false
            });
            // Поворачиваем плоскость лицом по +Z
            this.entity.setLocalEulerAngles(90, 0, 0);
        }
    }

    /* ---- GridHelper ---- */
    class GridHelper extends Object3D {
        constructor(size = 18, divisions = 18, colorCenter = 0x94a3b8, colorGrid = 0x475569) {
            super('grid-helper', createGridEntity(app, size, divisions, colorCenter, colorGrid));
        }
    }

    /* ---- GLTFLoader (native PlayCanvas Container Asset loader) ---- */
    class GLTFLoader {
        load(url, onLoad, onProgress, onError) {
            loadGlbContainer(
                app,
                url,
                ({ entity, resource, asset }) => {
                    const wrapEntity = (e) => {
                        const obj = new Object3D(e.name || 'glb-node', e);
                        if (e.render && e.render.meshInstances && e.render.meshInstances.length > 0) {
                            obj.isMesh = true;
                            obj.material = e.render.meshInstances[0].material;
                        }
                        const ch = e.children || [];
                        for (let i = 0; i < ch.length; i++) {
                            const w = wrapEntity(ch[i]);
                            w.parent = obj;
                            obj.children.push(w);
                        }
                        return obj;
                    };
                    const rootObj = wrapEntity(entity);
                    const isMobilePerf = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || window.innerWidth < 768;
                    setEntityShadows(entity, !isMobilePerf, true);
                    if (typeof onLoad === 'function') {
                        onLoad({
                            scene: rootObj,
                            scenes: [rootObj],
                            animations: resource.animations || [],
                            asset
                        });
                    }
                },
                onProgress,
                onError
            );
        }
    }

    /* ---- PerspectiveCamera wrapper ---- */
    class PerspectiveCamera extends Object3D {
        constructor(fov = 72, aspect = 1, near = 0.1, far = 100, existingEntity = null) {
            super('camera', existingEntity);
            this._fov = fov;
            this._aspect = aspect;
            this._near = near;
            this._far = far;
            if (!this.entity.camera) {
                this.entity.addComponent('camera', {
                    fov,
                    nearClip: near,
                    farClip: far,
                    clearColor: new pc.Color(0.47, 0.77, 1.0, 1.0)
                });
            }
            this._cam = this.entity.camera;
            this.updateProjectionMatrix();
        }
        get fov() { return this._fov; }
        set fov(v) { this._fov = v; if (this._cam) this._cam.fov = v; }
        get aspect() { return this._aspect; }
        set aspect(v) { this._aspect = v; if (this._cam) this._cam.aspectRatio = v; }
        get near() { return this._near; }
        set near(v) { this._near = v; if (this._cam) this._cam.nearClip = v; }
        get far() { return this._far; }
        set far(v) { this._far = v; if (this._cam) this._cam.farClip = v; }
        updateProjectionMatrix() {
            if (!this._cam) return;
            this._cam.fov = this._fov;
            this._cam.nearClip = this._near;
            this._cam.farClip = this._far;
            this._cam.aspectRatio = this._aspect;
        }
    }

    /* ---- WebGLRenderTarget (backed by pc.RenderTarget) ---- */
    class WebGLRenderTarget {
        constructor(width = 256, height = 256) {
            this.width = width;
            this.height = height;
            this._pcTex = new pc.Texture(device, {
                width,
                height,
                format: pc.PIXELFORMAT_RGBA8,
                mipmaps: false,
                minFilter: pc.FILTER_LINEAR,
                magFilter: pc.FILTER_LINEAR
            });
            this._rt = new pc.RenderTarget({
                colorBuffer: this._pcTex,
                depth: true
            });
            this.texture = new Texture(this._pcTex);
        }
        dispose() {
            if (this._rt) this._rt.destroy();
            if (this._pcTex) this._pcTex.destroy();
        }
    }

    /* ---- MathUtils ---- */
    const MathUtils = {
        degToRad: (d) => d * DEG_TO_RAD,
        radToDeg: (r) => r * RAD_TO_DEG,
        clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
        lerp: (a, b, t) => a + (b - a) * t
    };

    /* ---- Matrix3 ---- */
    class Matrix3 {
        constructor() {
            this._m = new pc.Mat3();
        }
        get elements() { return this._m.data; }
        setFromMatrix4(m) { this._m.setFromMat4(m._m || m); return this; }
        getNormalMatrix(m) { this._m.invertMat4(m._m || m); return this; }
    }

    /* ---- Box3 ---- */
    class Box3 {
        constructor(min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity)) {
            this.min = min;
            this.max = max;
        }
        makeEmpty() {
            this.min.set(Infinity, Infinity, Infinity);
            this.max.set(-Infinity, -Infinity, -Infinity);
            return this;
        }
        expandByPoint(p) {
            this.min.x = Math.min(this.min.x, p.x);
            this.min.y = Math.min(this.min.y, p.y);
            this.min.z = Math.min(this.min.z, p.z);
            this.max.x = Math.max(this.max.x, p.x);
            this.max.y = Math.max(this.max.y, p.y);
            this.max.z = Math.max(this.max.z, p.z);
            return this;
        }
        setFromObject(obj) {
            this.makeEmpty();
            if (!obj || !obj.entity) return this;
            const gather = (ent) => {
                if (ent.render && ent.render.meshInstances) {
                    for (const mi of ent.render.meshInstances) {
                        const aabb = mi.aabb;
                        if (aabb) {
                            const c = aabb.center, h = aabb.halfExtents;
                            this.expandByPoint({ x: c.x - h.x, y: c.y - h.y, z: c.z - h.z });
                            this.expandByPoint({ x: c.x + h.x, y: c.y + h.y, z: c.z + h.z });
                        }
                    }
                }
                for (const ch of (ent.children || [])) gather(ch);
            };
            gather(obj.entity);
            return this;
        }
        getSize(target = new Vector3()) {
            return target.set(
                Math.max(0, this.max.x - this.min.x),
                Math.max(0, this.max.y - this.min.y),
                Math.max(0, this.max.z - this.min.z)
            );
        }
        getCenter(target = new Vector3()) {
            return target.set(
                (this.min.x + this.max.x) * 0.5,
                (this.min.y + this.max.y) * 0.5,
                (this.min.z + this.max.z) * 0.5
            );
        }
        isEmpty() {
            return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z;
        }
    }

    /* ---- Line & LineBasicMaterial ---- */
    class LineBasicMaterial extends BaseMaterial {
        constructor(opts = {}) { super(opts, true); }
    }

    class Line extends Object3D {
        constructor(geometry, material, name = 'line') {
            super(name);
            this.geometry = geometry;
            this.material = material;
            if (geometry && geometry.attributes && geometry.attributes.position) {
                const pos = Array.from(geometry.attributes.position.array);
                const m = new pc.Mesh(device);
                m.setPositions(pos);
                m.update(pc.PRIMITIVE_LINESTRIP);
                this.entity.addComponent('render', {
                    meshInstances: [new pc.MeshInstance(m, material ? material._mat : new pc.StandardMaterial())],
                    castShadows: false,
                    receiveShadows: false
                });
            }
        }
    }

    /* ---- Raycaster (нативный pc.Ray + pc.BoundingBox) ---- */
    class Raycaster {
        constructor() {
            this.ray = { origin: new Vector3(), direction: new Vector3(0, 0, -1) };
            this._pcRay = new pc.Ray();
        }
        setFromCamera(coords, camera) {
            if (!camera || !camera.entity || !camera.entity.camera) return;
            const cam = camera.entity.camera;
            const cw = device.canvas.clientWidth || window.innerWidth;
            const ch = device.canvas.clientHeight || window.innerHeight;
            const sx = (coords.x * 0.5 + 0.5) * cw;
            const sy = (-coords.y * 0.5 + 0.5) * ch;
            const nearPt = new pc.Vec3();
            const farPt = new pc.Vec3();
            cam.screenToWorld(sx, sy, cam.nearClip, nearPt);
            cam.screenToWorld(sx, sy, cam.farClip, farPt);
            const dir = farPt.sub(nearPt).normalize();
            this._pcRay.set(nearPt, dir);
            this.ray.origin.set(nearPt.x, nearPt.y, nearPt.z);
            this.ray.direction.set(dir.x, dir.y, dir.z);
        }
        intersectObjects(objects, recursive = true) {
            const hits = [];
            const hitPt = new pc.Vec3();
            const visit = (obj) => {
                if (!obj || obj.visible === false) return;
                if (obj.entity && obj.entity.render && obj.entity.render.meshInstances) {
                    let bestDist = Infinity;
                    for (const mi of obj.entity.render.meshInstances) {
                        const aabb = mi.aabb;
                        if (aabb && aabb.intersectsRay(this._pcRay, hitPt)) {
                            const d = hitPt.distance(this._pcRay.origin);
                            if (d < bestDist) bestDist = d;
                        }
                    }
                    if (bestDist < Infinity) {
                        hits.push({
                            object: obj,
                            distance: bestDist,
                            point: new Vector3(hitPt.x, hitPt.y, hitPt.z)
                        });
                    }
                }
                if (recursive && obj.children) {
                    for (const ch of obj.children) visit(ch);
                }
            };
            for (const o of (objects || [])) visit(o);
            hits.sort((a, b) => a.distance - b.distance);
            return hits;
        }
    }

    /* ---- AnimationMixer (минимальный адаптер для редактора) ---- */
    class AnimationMixer {
        constructor(root) { this.root = root; }
        clipAction() { return { play() { return this; }, stop() { return this; }, reset() { return this; } }; }
        update() {}
    }

    return {
        pc,
        app,
        device,
        isSoftwareShim: false,
        REVISION: pc.version || '2.x',
        NearestFilter,
        DoubleSide,
        PCFShadowMap,
        PCFSoftShadowMap,
        MathUtils,
        Color,
        Vector2,
        Vector3,
        Euler,
        Quaternion,
        Matrix3,
        Matrix4,
        Box3,
        Texture,
        CanvasTexture,
        TextureLoader,
        MeshBasicMaterial,
        MeshLambertMaterial,
        MeshPhongMaterial,
        MeshStandardMaterial,
        LineBasicMaterial,
        SpriteMaterial,
        Float32BufferAttribute,
        BufferGeometry,
        BoxGeometry,
        SphereGeometry,
        CylinderGeometry,
        ConeGeometry,
        CapsuleGeometry,
        TorusGeometry,
        LatheGeometry,
        CatmullRomCurve3,
        TubeGeometry,
        Object3D,
        Group,
        Mesh,
        Line,
        InstancedMesh,
        Sprite,
        GridHelper,
        Raycaster,
        AnimationMixer,
        GLTFLoader,
        PerspectiveCamera,
        WebGLRenderTarget
    };
}
