/**
 * Вспомогательные контролы редактора персонажей для PlayCanvas (editor.html):
 * - OrbitControls: вращение, панорамирование и зум камеры вокруг цели
 * - TransformControls: базовое управление позицией/поворотом/масштабом выбранного узла
 * - OBJLoader: лёгкий парсер .obj файлов в BufferGeometry / Mesh
 */

export class OrbitControls {
    constructor(camera, domElement) {
        this.camera = camera;
        this.domElement = domElement;
        this.enableDamping = true;
        this.enabled = true;
        this.target = { x: 0, y: 0.9, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
        this._radius = 3.2;
        this._theta = 0.6;
        this._phi = 1.2;
        this._dragging = false;
        this._panning = false;
        this._lastX = 0;
        this._lastY = 0;

        domElement.addEventListener('pointerdown', (e) => {
            if (!this.enabled) return;
            this._dragging = e.button === 0;
            this._panning = e.button === 2 || e.button === 1;
            this._lastX = e.clientX;
            this._lastY = e.clientY;
        });
        window.addEventListener('pointerup', () => {
            this._dragging = false;
            this._panning = false;
        });
        window.addEventListener('pointermove', (e) => {
            if (!this.enabled || (!this._dragging && !this._panning)) return;
            const dx = e.clientX - this._lastX;
            const dy = e.clientY - this._lastY;
            this._lastX = e.clientX;
            this._lastY = e.clientY;
            if (this._dragging) {
                this._theta -= dx * 0.008;
                this._phi = Math.max(0.1, Math.min(Math.PI - 0.1, this._phi - dy * 0.008));
            } else if (this._panning) {
                const panSpd = this._radius * 0.002;
                this.target.x -= dx * Math.cos(this._theta) * panSpd;
                this.target.z += dx * Math.sin(this._theta) * panSpd;
                this.target.y += dy * panSpd;
            }
        });
        domElement.addEventListener('wheel', (e) => {
            if (!this.enabled) return;
            e.preventDefault();
            this._radius = Math.max(0.4, Math.min(25, this._radius * (e.deltaY > 0 ? 1.1 : 0.9)));
        }, { passive: false });
        domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    update() {
        const sp = Math.sin(this._phi);
        const x = this.target.x + this._radius * sp * Math.sin(this._theta);
        const y = this.target.y + this._radius * Math.cos(this._phi);
        const z = this.target.z + this._radius * sp * Math.cos(this._theta);
        this.camera.position.set(x, y, z);
        this.camera.lookAt(this.target.x, this.target.y, this.target.z);
    }
}

export class TransformControls {
    constructor(camera, domElement) {
        this.camera = camera;
        this.domElement = domElement;
        this.object = null;
        this._mode = 'translate';
        this._listeners = {};
        this.entity = new window.pc.Entity('transform-controls');
        this.visible = true;
    }
    addEventListener(name, fn) {
        if (!this._listeners[name]) this._listeners[name] = [];
        this._listeners[name].push(fn);
    }
    _emit(name, ev) {
        (this._listeners[name] || []).forEach((fn) => fn(ev));
    }
    attach(obj) {
        this.object = obj;
        this._emit('objectChange', {});
    }
    detach() {
        this.object = null;
    }
    setMode(m) { this._mode = m; }
    getMode() { return this._mode; }
    setSpace() {}
    setSize() {}
    updateMatrixWorld() {}
    traverse() {}
}

export class OBJLoader {
    constructor(gfx) {
        this.gfx = gfx;
    }
    parse(text) {
        const gfx = this.gfx;
        const verts = [];
        const positions = [];
        const lines = String(text || '').split(/\r?\n/);
        for (const raw of lines) {
            const line = raw.trim();
            if (line.startsWith('v ')) {
                const p = line.split(/\s+/);
                verts.push([parseFloat(p[1]), parseFloat(p[2]), parseFloat(p[3])]);
            } else if (line.startsWith('f ')) {
                const tokens = line.split(/\s+/).slice(1).map((t) => parseInt(t.split('/')[0], 10) - 1);
                for (let i = 1; i < tokens.length - 1; i++) {
                    const a = verts[tokens[0]];
                    const b = verts[tokens[i]];
                    const c = verts[tokens[i + 1]];
                    if (a && b && c) positions.push(...a, ...b, ...c);
                }
            }
        }
        const geo = new gfx.BufferGeometry();
        geo.setAttribute('position', new gfx.Float32BufferAttribute(positions, 3));
        geo.computeVertexNormals();
        const mesh = new gfx.Mesh(geo, new gfx.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 }));
        const g = new gfx.Group('obj-import');
        g.add(mesh);
        return g;
    }
    load(url, onLoad, onProgress, onError) {
        fetch(url).then((r) => r.text()).then((t) => onLoad(this.parse(t))).catch((e) => onError?.(e));
    }
}
