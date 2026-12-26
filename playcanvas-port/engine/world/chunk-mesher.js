/**
 * =============================================================================
 * CHUNK MESHER WITH HIDDEN FACE CULLING (chunk-mesher.js)
 * =============================================================================
 * Объединяет все непрозрачные воксельные блоки чанка в минимальное количество
 * статичных мешей (1 draw call на уникальный материал) с отсечением скрытых
 * граней между соседними блоками — как в Minecraft.
 * =============================================================================
 */

const OPAQUE_SOLID_TYPES = new Set([
    'stone', 'dirt', 'grass', 'oak_planks', 'oak_log', 'bricks',
    'cobblestone', 'diamond_block', 'gold_block', 'obsidian',
    'red_wool', 'white_concrete', 'black_concrete', 'bookshelf',
    'tnt', 'glowstone', 'bedrock', 'sand', 'gravel'
]);

// Порядок граней совпадает с BoxGeometry / createBoxFaceMeshes:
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
export function buildMergedChunkMeshes({ gfx, worldMap, keyOf, blockTypes, cells }) {
    const matGroups = new Map(); // material -> { mat, positions, normals, uvs, indices }
    const specialCells = [];
    const culledKeys = [];

    for (let i = 0; i < cells.length; i++) {
        const cell = cells[i];
        const type = cell[0], x = cell[1], y = cell[2], z = cell[3];
        const def = blockTypes[type];
        if (!def || !def.materials || type === 'monitor') continue;

        if (!OPAQUE_SOLID_TYPES.has(type) || def.isThinLayer) {
            specialCells.push(cell);
            continue;
        }

        const mats = Array.isArray(def.materials) ? def.materials : [def.materials];
        let emittedAny = false;

        for (let fi = 0; fi < 6; fi++) {
            const f = FACES[fi];
            const nx = x + f.dir[0];
            const ny = y + f.dir[1];
            const nz = z + f.dir[2];
            const neighborType = worldMap.get(keyOf(nx, ny, nz));
            if (neighborType && OPAQUE_SOLID_TYPES.has(neighborType)) continue;

            const mat = mats[fi] || mats[0];
            let g = matGroups.get(mat);
            if (!g) {
                g = { mat, positions: [], normals: [], uvs: [], indices: [] };
                matGroups.set(mat, g);
            }
            const baseIdx = g.positions.length / 3;
            for (let vi = 0; vi < 4; vi++) {
                const v = f.verts[vi];
                g.positions.push(x + v[0], y + v[1], z + v[2]);
                g.normals.push(f.norm[0], f.norm[1], f.norm[2]);
            }
            g.uvs.push(FACE_UVS[0], FACE_UVS[1], FACE_UVS[2], FACE_UVS[3], FACE_UVS[4], FACE_UVS[5], FACE_UVS[6], FACE_UVS[7]);
            g.indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
            emittedAny = true;
        }

        if (emittedAny) culledKeys.push(keyOf(x, y, z));
    }

    const meshes = [];
    matGroups.forEach((g) => {
        if (!g.indices.length) return;
        const geo = new gfx.BufferGeometry();
        geo.setAttribute('position', new gfx.Float32BufferAttribute(g.positions, 3));
        geo.setAttribute('normal', new gfx.Float32BufferAttribute(g.normals, 3));
        geo.setAttribute('uv', new gfx.Float32BufferAttribute(g.uvs, 2));
        geo.setIndex(g.indices);
        const mesh = new gfx.Mesh(geo, g.mat, 'merged-chunk');
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        meshes.push(mesh);
    });

    return { meshes, specialCells, culledKeys };
}
