/**
 * =============================================================================
 * PLAYCANVAS NATIVE KIT (pc-kit.js)
 * =============================================================================
 * Нативные примитивы, материалы, текстуры, меши, инстансинг и загрузчик GLB
 * поверх движка PlayCanvas (`window.pc`).
 *
 * Особенности конверсии координат / API:
 * - PlayCanvas использует правостороннюю систему Y-up, камера смотрит вдоль -Z.
 * - setLocalEulerAngles принимает градусы (в то время как игровая логика использует радианы).
 * - У StandardMaterial свойство `gloss = 1 - roughness`.
 * - Nearest/pixelated фильтрация задаётся через FILTER_NEAREST без мипмапов.
 * =============================================================================
 */

export const RAD_TO_DEG = 180 / Math.PI;
export const DEG_TO_RAD = Math.PI / 180;

export function getPC() {
    return window.pc;
}

/** Преобразует число (0xrrggbb) или CSS-строку цвета в pc.Color */
export function toPcColor(value, fallback = 0xffffff) {
    const pc = getPC();
    const c = new pc.Color();
    if (value instanceof pc.Color) {
        c.copy(value);
        return c;
    }
    if (typeof value === 'number') {
        c.r = ((value >> 16) & 255) / 255;
        c.g = ((value >> 8) & 255) / 255;
        c.b = (value & 255) / 255;
        c.a = 1;
        return c;
    }
    if (typeof value === 'string') {
        const s = value.trim();
        if (s.startsWith('#')) {
            c.fromString(s);
            return c;
        }
        const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
        if (m) {
            c.set(Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, 1);
            return c;
        }
        try {
            c.fromString(s);
            return c;
        } catch (_) {}
    }
    return toPcColor(fallback);
}

/** Возвращает pc.Quat из углов Эйлера в радианах с заданным порядком (по умолчанию 'YXZ') */
export function quatFromEulerRad(rx, ry, rz, order = 'YXZ', target = null) {
    const pc = getPC();
    const q = target || new pc.Quat();
    const qx = new pc.Quat().setFromAxisAngle(pc.Vec3.RIGHT, rx * RAD_TO_DEG);
    const qy = new pc.Quat().setFromAxisAngle(pc.Vec3.UP, ry * RAD_TO_DEG);
    const qz = new pc.Quat().setFromAxisAngle(pc.Vec3.BACK, rz * RAD_TO_DEG);
    if (order === 'YXZ') {
        q.mul2(qy, qx);
        q.mul(qz);
    } else if (order === 'XYZ') {
        q.mul2(qx, qy);
        q.mul(qz);
    } else if (order === 'ZYX') {
        q.mul2(qz, qy);
        q.mul(qx);
    } else {
        q.setFromEulerAngles(rx * RAD_TO_DEG, ry * RAD_TO_DEG, rz * RAD_TO_DEG);
    }
    return q;
}

/** Вектор направления взгляда камеры по yaw/pitch (в радианах, YXZ) */
export function forwardFromYawPitch(yaw, pitch, out = null) {
    const pc = getPC();
    const v = out || new pc.Vec3();
    const cp = Math.cos(pitch);
    v.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    return v.normalize();
}

/** Создаёт 2D-canvas текстуру PlayCanvas с поддержкой nearest/pixelated фильтрации */
export function createCanvasTexture(device, canvas, nearest = true) {
    const pc = getPC();
    const tex = new pc.Texture(device, {
        width: canvas.width || 16,
        height: canvas.height || 16,
        format: pc.PIXELFORMAT_RGBA8,
        mipmaps: !nearest,
        minFilter: nearest ? pc.FILTER_NEAREST : pc.FILTER_LINEAR_MIPMAP_LINEAR,
        magFilter: nearest ? pc.FILTER_NEAREST : pc.FILTER_LINEAR,
        addressU: pc.ADDRESS_CLAMP_TO_EDGE,
        addressV: pc.ADDRESS_CLAMP_TO_EDGE,
        flipY: true
    });
    tex.setSource(canvas);
    tex.upload();
    return tex;
}

/** Загружает изображение в pc.Texture (аналог TextureLoader) */
export function loadImageTexture(device, url, nearest = true, onLoad = null, onError = null) {
    const pc = getPC();
    const tex = new pc.Texture(device, {
        width: 1,
        height: 1,
        format: pc.PIXELFORMAT_RGBA8,
        mipmaps: !nearest,
        minFilter: nearest ? pc.FILTER_NEAREST : pc.FILTER_LINEAR_MIPMAP_LINEAR,
        magFilter: nearest ? pc.FILTER_NEAREST : pc.FILTER_LINEAR,
        addressU: pc.ADDRESS_CLAMP_TO_EDGE,
        addressV: pc.ADDRESS_CLAMP_TO_EDGE,
        flipY: true
    });
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
        tex.setSource(img);
        tex.upload();
        if (typeof onLoad === 'function') onLoad(tex);
    };
    img.onerror = (err) => {
        if (typeof onError === 'function') onError(err);
    };
    img.src = url;
    return tex;
}

/** Создаёт pc.StandardMaterial с параметрами, совместимыми с освещением и прозрачностью игры */
export function createStandardMaterial(opts = {}) {
    const pc = getPC();
    const mat = new pc.StandardMaterial();
    mat.diffuse = toPcColor(opts.color !== undefined ? opts.color : 0xffffff);
    if (opts.map) {
        mat.diffuseMap = opts.map;
        mat.diffuseMapChannel = 'rgb';
    }
    if (opts.emissive !== undefined) {
        mat.emissive = toPcColor(opts.emissive);
        mat.emissiveIntensity = opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 1.0;
    }
    if (opts.unlit) {
        mat.useLighting = false;
        mat.useFog = opts.fog !== false;
        if (opts.map) {
            mat.emissiveMap = opts.map;
            mat.emissive = toPcColor(opts.color !== undefined ? opts.color : 0xffffff);
            mat.emissiveIntensity = 1.0;
        } else {
            mat.emissive = mat.diffuse.clone();
            mat.emissiveIntensity = 1.0;
        }
        mat.diffuse = new pc.Color(0, 0, 0);
    } else {
        const roughness = opts.roughness !== undefined ? opts.roughness : 0.72;
        mat.metalness = opts.metalness !== undefined ? opts.metalness : 0.0;
        mat.useMetalness = mat.metalness > 0;
        mat.gloss = Math.max(0, Math.min(1, 1 - roughness));
    }
    if (opts.opacity !== undefined && opts.opacity < 1.0) {
        mat.opacity = opts.opacity;
        mat.blendType = pc.BLEND_NORMAL;
    }
    if (opts.transparent) {
        mat.opacity = opts.opacity !== undefined ? opts.opacity : 1.0;
        mat.blendType = pc.BLEND_NORMAL;
        if (opts.map) mat.opacityMap = opts.map;
    }
    if (opts.alphaTest !== undefined && opts.alphaTest > 0) {
        mat.alphaTest = opts.alphaTest;
        if (opts.map) mat.opacityMap = opts.map;
    }
    if (opts.depthWrite !== undefined) mat.depthWrite = opts.depthWrite;
    if (opts.depthTest !== undefined) mat.depthTest = opts.depthTest;
    if (opts.doubleSided) {
        mat.cull = pc.CULLFACE_NONE;
        mat.twoSidedLighting = true;
    }
    if (opts.flatShading) {
        // В PlayCanvas плоские нормали задаются на уровне геометрии/меша
    }
    mat.update();
    return mat;
}

/** Создаёт pc.Mesh из плоских массивов позиций, нормалей, UV и индексов */
export function buildMesh(device, { positions, normals = null, uvs = null, indices = null }) {
    const pc = getPC();
    const opts = {
        normals: normals || pc.calculateNormals(positions, indices || undefined),
        uvs: uvs || undefined,
        indices: indices || undefined
    };
    return pc.Mesh.fromGeometry(device, buildPcGeometry(positions, opts.normals, uvs, indices));
}

function buildPcGeometry(positions, normals, uvs, indices) {
    const pc = getPC();
    const geo = new pc.Geometry();
    geo.positions = positions;
    if (normals) geo.normals = normals;
    if (uvs) geo.uvs = uvs;
    if (indices) geo.indices = indices;
    return geo;
}

/**
 * Создаёт 6 отдельных pc.Mesh (по одной на грань куба) в порядке:
 * [+X (right), -X (left), +Y (top), -Y (bottom), +Z (front), -Z (back)]
 * для точной 1-в-1 отрисовки текстурированных воксельных блоков (grass, tnt, log, bookshelf, etc.).
 */
export function createBoxFaceMeshes(device, w = 1, h = 1, d = 1) {
    const hx = w * 0.5;
    const hy = h * 0.5;
    const hz = d * 0.5;
    const faces = [
        // +X (right)
        {
            positions: [hx, -hy, hz, hx, -hy, -hz, hx, hy, -hz, hx, hy, hz],
            normals: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0],
            uvs: [0, 0, 1, 0, 1, 1, 0, 1]
        },
        // -X (left)
        {
            positions: [-hx, -hy, -hz, -hx, -hy, hz, -hx, hy, hz, -hx, hy, -hz],
            normals: [-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0],
            uvs: [0, 0, 1, 0, 1, 1, 0, 1]
        },
        // +Y (top)
        {
            positions: [-hx, hy, hz, hx, hy, hz, hx, hy, -hz, -hx, hy, -hz],
            normals: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
            uvs: [0, 0, 1, 0, 1, 1, 0, 1]
        },
        // -Y (bottom)
        {
            positions: [-hx, -hy, -hz, hx, -hy, -hz, hx, -hy, hz, -hx, -hy, hz],
            normals: [0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0],
            uvs: [0, 0, 1, 0, 1, 1, 0, 1]
        },
        // +Z (front)
        {
            positions: [-hx, -hy, hz, hx, -hy, hz, hx, hy, hz, -hx, hy, hz],
            normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
            uvs: [0, 0, 1, 0, 1, 1, 0, 1]
        },
        // -Z (back)
        {
            positions: [hx, -hy, -hz, -hx, -hy, -hz, -hx, hy, -hz, hx, hy, -hz],
            normals: [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1],
            uvs: [0, 0, 1, 0, 1, 1, 0, 1]
        }
    ];
    const indices = [0, 1, 2, 0, 2, 3];
    return faces.map((f) => buildMesh(device, { positions: f.positions, normals: f.normals, uvs: f.uvs, indices }));
}

export function createBoxMesh(device, w = 1, h = 1, d = 1) {
    const pc = getPC();
    return pc.Mesh.fromGeometry(device, new pc.BoxGeometry({ halfExtents: new pc.Vec3(w * 0.5, h * 0.5, d * 0.5) }));
}

export function createSphereMesh(device, radius = 0.5, widthSegments = 16, heightSegments = 12) {
    const pc = getPC();
    return pc.Mesh.fromGeometry(device, new pc.SphereGeometry({
        radius,
        latitudeBands: Math.max(4, heightSegments),
        longitudeBands: Math.max(6, widthSegments)
    }));
}

export function createCylinderMesh(device, radiusTop = 0.5, radiusBottom = 0.5, height = 1, radialSegments = 16) {
    const pc = getPC();
    return pc.Mesh.fromGeometry(device, new pc.ConeGeometry({
        baseRadius: radiusBottom,
        peakRadius: radiusTop,
        height,
        capSegments: Math.max(6, radialSegments),
        heightSegments: 1
    }));
}

export function createConeMesh(device, radius = 0.5, height = 1, radialSegments = 16) {
    const pc = getPC();
    return pc.Mesh.fromGeometry(device, new pc.ConeGeometry({
        baseRadius: radius,
        peakRadius: 0,
        height,
        capSegments: Math.max(6, radialSegments),
        heightSegments: 1
    }));
}

export function createCapsuleMesh(device, radius = 0.25, height = 0.5, radialSegments = 12) {
    const pc = getPC();
    return pc.Mesh.fromGeometry(device, new pc.CapsuleGeometry({
        radius,
        height: height + radius * 2,
        sides: Math.max(6, radialSegments),
        heightSegments: 1
    }));
}

export function createTorusMesh(device, radius = 0.5, tube = 0.15, radialSegments = 12, tubularSegments = 24) {
    const pc = getPC();
    return pc.Mesh.fromGeometry(device, new pc.TorusGeometry({
        tubeRadius: tube,
        ringRadius: radius,
        segments: Math.max(8, tubularSegments),
        sides: Math.max(6, radialSegments)
    }));
}

/** Создаёт pc.Entity с render-компонентом для одного материала или массива из 6 граней куба */
export function createMeshEntity(app, mesh, materialOrArray, name = 'mesh', castShadows = false, receiveShadows = false) {
    const pc = getPC();
    const entity = new pc.Entity(name);
    let meshInstances;
    if (Array.isArray(materialOrArray) && Array.isArray(mesh)) {
        meshInstances = mesh.map((m, i) => new pc.MeshInstance(m, materialOrArray[i] || materialOrArray[0]));
    } else if (Array.isArray(materialOrArray)) {
        meshInstances = [new pc.MeshInstance(mesh, materialOrArray[0])];
    } else {
        meshInstances = [new pc.MeshInstance(mesh, materialOrArray)];
    }
    entity.addComponent('render', {
        meshInstances,
        castShadows,
        receiveShadows
    });
    return entity;
}

/** Создаёт сетку (GridHelper-эквивалент) нативными линиями PlayCanvas */
export function createGridEntity(app, size = 18, divisions = 18, colorCenter = 0x94a3b8, colorGrid = 0x475569) {
    const pc = getPC();
    const device = app.graphicsDevice;
    const half = size * 0.5;
    const step = size / divisions;
    const positions = [];
    const colors = [];
    const c1 = toPcColor(colorCenter);
    const c2 = toPcColor(colorGrid);
    const mid = divisions * 0.5;

    for (let i = 0; i <= divisions; i++) {
        const p = -half + i * step;
        const c = (i === mid) ? c1 : c2;
        const r = Math.round(c.r * 255);
        const g = Math.round(c.g * 255);
        const b = Math.round(c.b * 255);
        positions.push(-half, 0, p, half, 0, p);
        colors.push(r, g, b, 255, r, g, b, 255);
        positions.push(p, 0, -half, p, 0, half);
        colors.push(r, g, b, 255, r, g, b, 255);
    }

    const mesh = new pc.Mesh(device);
    mesh.setPositions(positions);
    mesh.setColors32(colors);
    mesh.update(pc.PRIMITIVE_LINES);

    const mat = new pc.StandardMaterial();
    mat.useLighting = false;
    mat.emissiveVertexColor = true;
    mat.emissive = new pc.Color(1, 1, 1);
    mat.diffuse = new pc.Color(0, 0, 0);
    mat.update();

    const ent = new pc.Entity('editor-grid');
    ent.addComponent('render', {
        meshInstances: [new pc.MeshInstance(mesh, mat)],
        castShadows: false,
        receiveShadows: false
    });
    return ent;
}

/**
 * Загружает GLB-модель через нативный загрузчик контейнеров PlayCanvas.
 * Поддерживает кэш Blob URL из IndexedDB (`window._glbBlobUrls`).
 */
export function loadGlbContainer(app, url, onLoad, onProgress, onError) {
    const pc = getPC();
    const baseName = String(url).split('/').pop().split('?')[0];
    let resolvedUrl = url;
    if (window._glbBlobUrls && (window._glbBlobUrls[baseName] || window._glbBlobUrls[url])) {
        resolvedUrl = window._glbBlobUrls[baseName] || window._glbBlobUrls[url];
    }
    const asset = new pc.Asset(baseName, 'container', { url: resolvedUrl });
    asset.on('progress', (loaded, total) => {
        if (typeof onProgress === 'function') onProgress({ loaded, total });
    });
    asset.on('load', () => {
        if (typeof onLoad === 'function') {
            const entity = asset.resource.instantiateRenderEntity();
            onLoad({ entity, resource: asset.resource, asset });
        }
    });
    asset.on('error', (err) => {
        if (typeof onError === 'function') onError(err);
    });
    app.assets.add(asset);
    app.assets.load(asset);
    return asset;
}

/**
 * Рекурсивно включает/выключает тени на всех render-компонентах внутри pc.Entity.
 */
export function setEntityShadows(entity, cast, receive) {
    if (!entity) return;
    if (entity.render) {
        entity.render.castShadows = !!cast;
        entity.render.receiveShadows = !!receive;
    }
    const children = entity.children || [];
    for (let i = 0; i < children.length; i++) {
        setEntityShadows(children[i], cast, receive);
    }
}
