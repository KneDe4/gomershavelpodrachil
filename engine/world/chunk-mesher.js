/**
 * =============================================================================
 * CHUNK MESHER WITH HIDDEN FACE CULLING — Three.js (chunk-mesher.js)
 * =============================================================================
 * Объединяет непрозрачные воксельные блоки чанка в статичные BufferGeometry
 * меши (1 draw call на уникальный материал) с отсечением скрытых граней
 * между соседними блоками — как в Minecraft.
 * =============================================================================
 */

const OPAQUE_SOLID_TYPES = new Set([
    'stone', 'dirt', 'grass', 'sakura_grass', 'planks', 'wood', 'brick',
    'gold', 'diamond', 'obsidian', 'lamp', 'bookshelf', 'tnt',
    'pink', 'neon_pink', 'neon_cyan', 'white_concrete', 'black_concrete',
    'oak_planks', 'oak_log', 'bricks', 'cobblestone', 'diamond_block',
    'gold_block', 'glowstone', 'bedrock', 'sand', 'gravel',
    'grow_soil', 'wet_grow_soil', 'grow_lamp', 'gold_ore'
]);

// Порядок граней совпадает с THREE.BoxGeometry:
// 0: +X (right), 1: -X (left), 2: +Y (top), 3: -Y (bottom), 4: +Z (front), 5: -Z (back)
const FACES = [
    { dir: [1, 0, 0],  verts: [[0.5,-0.5,0.5],  [0.5,-0.5,-0.5], [0.5,0.5,-0.5],  [0.5,0.5,0.5]],  norm: [1, 0, 0] },
    { dir: [-1, 0, 0], verts: [[-0.5,-0.5,-0.5],[-0.5,-0.5,0.5], [-0.5,0.5,0.5],  [-0.5,0.5,-0.5]],norm: [-1, 0, 0] },
    { dir: [0, 1, 0],  verts: [[-0.5,0.5,0.5],  [0.5,0.5,0.5],   [0.5,0.5,-0.5],  [-0.5,0.5,-0.5]],norm: [0, 1, 0] },
    { dir: [0, -1, 0], verts: [[-0.5,-0.5,-0.5],[0.5,-0.5,-0.5], [0.5,-0.5,0.5],  [-0.5,-0.5,0.5]],norm: [0, -1, 0] },
    { dir: [0, 0, 1],  verts: [[-0.5,-0.5,0.5], [0.5,-0.5,0.5],  [0.5,0.5,0.5],   [-0.5,0.5,0.5]], norm: [0, 0, 1] },
    { dir: [0, 0, -1], verts: [[0.5,-0.5,-0.5], [-0.5,-0.5,-0.5],[-0.5,0.5,-0.5], [0.5,0.5,-0.5]], norm: [0, 0, -1] }
];
const FACE_UVS = [0, 0, 1, 0, 1, 1, 0, 1];

export function isOpaqueSolidType(type) {
    return OPAQUE_SOLID_TYPES.has(type);
}

/**
 * Собирает объединённые меши чанка с отсечением скрытых граней.
 * @returns {{ meshes: Array, specialCells: Array, culledKeys: Array<string> }}
 */
export function buildMergedChunkMeshes({ THREE, worldMap, keyOf, blockTypes, cells, blockRotations }) {
    const matGroups = new Map();
    const specialCells = [];
    const culledKeys = [];

    for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const type = cell[0], x = cell[1], y = cell[2], z = cell[3];
        const def = blockTypes[type];
        if (!def || !def.materials || type === 'monitor') continue;

        const isSlabOrSnow = !!(def.isSlab || def.isThinLayer);
        if (!OPAQUE_SOLID_TYPES.has(type) && !isSlabOrSnow) {
            specialCells.push(cell);
            continue;
        }

        const mats = Array.isArray(def.materials) ? def.materials : [def.materials];
        const rotSteps = blockRotations ? (blockRotations.get(keyOf(x, y, z)) || 0) : 0;
        const ang = rotSteps * (Math.PI * 0.5);
        const cosA = rotSteps ? Math.round(Math.cos(ang)) : 1;
        const sinA = rotSteps ? Math.round(Math.sin(ang)) : 0;
        const yMax = def.isThinLayer ? -0.36 : (def.isSlab ? 0.0 : 0.5);
        let emittedAny = false;

        for (let fi = 0; fi < 6; fi++) {
            const f = FACES[fi];
            const nx = f.dir[0] * cosA + f.dir[2] * sinA;
            const ny = f.dir[1];
            const nz = -f.dir[0] * sinA + f.dir[2] * cosA;
            const neighborType = worldMap.get(keyOf(x + nx, y + ny, z + nz));
            if (isSlabOrSnow) {
                if (ny === 1) {
                    if (neighborType && OPAQUE_SOLID_TYPES.has(neighborType)) continue;
                } else if (ny === -1) {
                    if (neighborType && OPAQUE_SOLID_TYPES.has(neighborType)) continue;
                } else {
                    if (neighborType && (OPAQUE_SOLID_TYPES.has(neighborType) || neighborType === type)) continue;
                }
            } else if (neighborType && OPAQUE_SOLID_TYPES.has(neighborType)) {
                continue;
            }

            const mat = mats[fi] || mats[0];
            let g = matGroups.get(mat);
            if (!g) {
                g = { mat, positions: [], normals: [], uvs: [], indices: [] };
                matGroups.set(mat, g);
            }
            const baseIdx = g.positions.length / 3;
            for (let vi = 0; vi < 4; vi++) {
                const v = f.verts[vi];
                const vx = v[0] * cosA + v[2] * sinA;
                const vy = v[1] > 0 ? yMax : v[1];
                const vz = -v[0] * sinA + v[2] * cosA;
                g.positions.push(x + vx, y + vy, z + vz);
                g.normals.push(nx, ny, nz);
            }
            if (isSlabOrSnow && ny === 0) {
                const vTop = yMax + 0.5;
                g.uvs.push(0, 0, 1, 0, 1, vTop, 0, vTop);
            } else {
                g.uvs.push(FACE_UVS[0], FACE_UVS[1], FACE_UVS[2], FACE_UVS[3], FACE_UVS[4], FACE_UVS[5], FACE_UVS[6], FACE_UVS[7]);
            }
            g.indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
            emittedAny = true;
        }

        if (emittedAny) culledKeys.push(keyOf(x, y, z));
    }

    const meshes = [];
    matGroups.forEach((g) => {
        if (!g.indices.length) return;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(g.positions, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.normals, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uvs, 2));
        if (typeof geo.setIndex === 'function') geo.setIndex(g.indices);
        const mesh = new THREE.Mesh(geo, g.mat);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        meshes.push(mesh);
    });

    return { meshes, specialCells, culledKeys };
}
