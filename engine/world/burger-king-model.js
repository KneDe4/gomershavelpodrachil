/**
 * =============================================================================
 * 3D-МОДЕЛЬ БУРГЕР КИНГА (BurgerKingModelManager)
 * =============================================================================
 * Загружает /models/burger_king/evocity_v3_burkerking.obj + .mtl + текстуры,
 * меширует (объединяет геометрии по материалам для быстрого рендера) и строит
 * пространственную сетку треугольников для физической коллизии игрока и мобов.
 * =============================================================================
 */

export class BurgerKingModelManager {
    constructor(ctx) {
        this.ctx = ctx;
        this.SCALE = 1.0;
        this.CELL_SIZE = 2.0;
        this.templateGroup = null;
        this.localBounds = null;
        this.spatialGrid = new Map();
        this.columnGrid = new Map();
        this.triangles = [];
        this.instances = [];
        this.loadingPromise = null;
    }

    init() {
        const ctx = this.ctx;
        ctx.burgerKingInstances = this.instances;

        ctx.isInsideBurgerKingBounds = (x, z) => {
            for (let i = 0; i < this.instances.length; i++) {
                const inst = this.instances[i];
                if (x >= inst.minX - 0.5 && x <= inst.maxX + 0.5 && z >= inst.minZ - 0.5 && z <= inst.maxZ + 0.5) {
                    return true;
                }
            }
            return false;
        };

        ctx.placeBurgerKingModel = (centerX, baseY, centerZ) => {
            if (this.instances.some((inst) => inst.cx === centerX && inst.cz === centerZ)) return;
            const inst = {
                cx: centerX,
                y: baseY + 0.5,
                cz: centerZ,
                mesh: null,
                minX: centerX - 24,
                maxX: centerX + 24,
                minY: baseY - 2,
                maxY: baseY + 14,
                minZ: centerZ - 22,
                maxZ: centerZ + 22
            };
            this.instances.push(inst);

            this._ensureLoaded().then((ok) => {
                if (!ok || !this.templateGroup || !ctx.scene) return;
                if (!this.instances.includes(inst)) return;
                this._updateInstanceBounds(inst);
                const clone = this.templateGroup.clone();
                clone.position.set(inst.cx, inst.y, inst.cz);
                ctx.scene.add(clone);
                inst.mesh = clone;
            });
        };

        ctx.isBurgerKingSolidAt = (x, y, z, forVertical = false) => {
            if (!this.triangles.length || !this.instances.length) return false;
            const r = forVertical ? 0.10 : 0.12;
            const rSq = r * r;
            const cs = this.CELL_SIZE;

            for (let i = 0; i < this.instances.length; i++) {
                const inst = this.instances[i];
                if (
                    x < inst.minX - r || x > inst.maxX + r ||
                    y < inst.minY - r || y > inst.maxY + r ||
                    z < inst.minZ - r || z > inst.maxZ + r
                ) {
                    continue;
                }
                const lx = x - inst.cx;
                const ly = y - inst.y;
                const lz = z - inst.cz;

                const minCx = Math.floor((lx - r) / cs);
                const maxCx = Math.floor((lx + r) / cs);
                const minCy = Math.floor((ly - r) / cs);
                const maxCy = Math.floor((ly + r) / cs);
                const minCz = Math.floor((lz - r) / cs);
                const maxCz = Math.floor((lz + r) / cs);

                for (let cx = minCx; cx <= maxCx; cx++) {
                    for (let cy = minCy; cy <= maxCy; cy++) {
                        for (let cz = minCz; cz <= maxCz; cz++) {
                            const bucket = this.spatialGrid.get(`${cx},${cy},${cz}`);
                            if (!bucket) continue;
                            for (let b = 0; b < bucket.length; b++) {
                                const tri = this.triangles[bucket[b]];
                                if (forVertical && Math.abs(tri.ny) < 0.5) continue;
                                if (
                                    lx + r < tri.minX || lx - r > tri.maxX ||
                                    ly + r < tri.minY || ly - r > tri.maxY ||
                                    lz + r < tri.minZ || lz - r > tri.maxZ
                                ) {
                                    continue;
                                }
                                if (this._pointTriangleDistSq(lx, ly, lz, tri) <= rSq) {
                                    return true;
                                }
                            }
                        }
                    }
                }
            }
            return false;
        };

        ctx.getBurgerKingSurfaceY = (x, z, maxWorldY = 30) => {
            if (!this.triangles.length || !this.instances.length) return null;
            const cs = this.CELL_SIZE;
            let bestY = null;

            for (let i = 0; i < this.instances.length; i++) {
                const inst = this.instances[i];
                if (x < inst.minX || x > inst.maxX || z < inst.minZ || z > inst.maxZ) continue;
                const lx = x - inst.cx;
                const lz = z - inst.cz;
                const maxLocalY = maxWorldY - inst.y;
                const bucket = this.columnGrid.get(`${Math.floor(lx / cs)},${Math.floor(lz / cs)}`);
                if (!bucket) continue;

                for (let b = 0; b < bucket.length; b++) {
                    const tri = this.triangles[bucket[b]];
                    if (lx < tri.minX || lx > tri.maxX || lz < tri.minZ || lz > tri.maxZ) continue;
                    const hitLy = this._raycastDownTriangle(lx, lz, tri);
                    if (hitLy === null || hitLy > maxLocalY) continue;
                    const worldY = inst.y + hitLy;
                    if (bestY === null || worldY > bestY) {
                        bestY = worldY;
                    }
                }
            }
            return bestY;
        };
    }

    _updateInstanceBounds(inst) {
        if (!this.localBounds) return;
        inst.minX = inst.cx + this.localBounds.minX;
        inst.maxX = inst.cx + this.localBounds.maxX;
        inst.minY = inst.y + this.localBounds.minY;
        inst.maxY = inst.y + this.localBounds.maxY;
        inst.minZ = inst.cz + this.localBounds.minZ;
        inst.maxZ = inst.cz + this.localBounds.maxZ;
    }

    _loadScriptOnce(src) {
        return new Promise((resolve) => {
            const existing = document.querySelector(`script[src="${src}"]`);
            if (existing) return resolve(true);
            const s = document.createElement('script');
            s.src = src;
            s.onload = () => resolve(true);
            s.onerror = () => resolve(false);
            document.head.appendChild(s);
        });
    }

    async _ensureLoaders() {
        const TR = window.THREE || this.ctx.THREE;
        if (!TR) return false;
        const needMtl = typeof TR.MTLLoader !== 'function';
        const needObj = typeof TR.OBJLoader !== 'function';
        if (!needMtl && !needObj) return true;

        const cdns = [
            'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/loaders/',
            'https://unpkg.com/three@0.128.0/examples/js/loaders/'
        ];
        for (const base of cdns) {
            if (typeof TR.MTLLoader !== 'function') {
                await this._loadScriptOnce(base + 'MTLLoader.js');
            }
            if (typeof TR.OBJLoader !== 'function') {
                await this._loadScriptOnce(base + 'OBJLoader.js');
            }
            if (typeof TR.MTLLoader === 'function' && typeof TR.OBJLoader === 'function') {
                return true;
            }
        }
        return typeof TR.MTLLoader === 'function' && typeof TR.OBJLoader === 'function';
    }

    _ensureLoaded() {
        if (this.loadingPromise) return this.loadingPromise;
        this.loadingPromise = (async () => {
            const ok = await this._ensureLoaders();
            if (!ok) {
                console.warn('[BurgerKingModel] MTLLoader / OBJLoader unavailable');
                return false;
            }
            const THREE = window.THREE || this.ctx.THREE;

            return new Promise((resolve) => {
                const mtlLoader = new THREE.MTLLoader();
                mtlLoader.setPath('/models/burger_king/');
                mtlLoader.setResourcePath('/models/burger_king/');
                mtlLoader.load(
                    'evocity_v3_burkerking.mtl',
                    (materials) => {
                        materials.preload();
                        Object.values(materials.materials || {}).forEach((mat) => {
                            if (!mat) return;
                            mat.side = THREE.DoubleSide;
                            if (mat.map) {
                                if ('sRGBEncoding' in THREE) mat.map.encoding = THREE.sRGBEncoding;
                                mat.map.anisotropy = 4;
                                mat.map.needsUpdate = true;
                            }
                            mat.needsUpdate = true;
                        });

                        const objLoader = new THREE.OBJLoader();
                        objLoader.setMaterials(materials);
                        objLoader.setPath('/models/burger_king/');
                        objLoader.load(
                            'evocity_v3_burkerking.obj',
                            (obj) => {
                                this._meshAndBake(obj, THREE);
                                this.instances.forEach((inst) => this._updateInstanceBounds(inst));
                                resolve(true);
                            },
                            undefined,
                            (err) => {
                                console.warn('[BurgerKingModel] OBJ load error:', err);
                                resolve(false);
                            }
                        );
                    },
                    undefined,
                    (err) => {
                        console.warn('[BurgerKingModel] MTL load error:', err);
                        resolve(false);
                    }
                );
            });
        })();
        return this.loadingPromise;
    }

    _meshAndBake(rawObj, THREE) {
        rawObj.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(rawObj);
        const centerRawX = (rawBox.min.x + rawBox.max.x) * 0.5;
        const centerRawZ = (rawBox.min.z + rawBox.max.z) * 0.5;
        const scale = this.SCALE;

        // Зоны дверных проёмов в исходных координатах OBJ (вырезаем геометрию и коллизию дверей)
        const doorCutouts = [
            { minX: -5.0, maxX: -2.5, minY: 0.06, maxY: 2.85, minZ: 10.6, maxZ: 11.6 },  // главный вход спереди
            { minX: -2.1, maxX: -1.1, minY: 0.06, maxY: 2.85, minZ: 0.2,  maxZ: 2.8  },  // боковой вход
            { minX: -9.6, maxX: -7.9, minY: 0.06, maxY: 2.85, minZ: -15.0, maxZ: -14.2 }, // задняя дверь
            { minX: -6.5, maxX: -4.5, minY: 0.06, maxY: 2.85, minZ: -6.6, maxZ: -5.0 }   // проход внутри
        ];
        const inDoorCutout = (rx, ry, rz) => {
            for (let c = 0; c < doorCutouts.length; c++) {
                const d = doorCutouts[c];
                if (rx >= d.minX && rx <= d.maxX && ry >= d.minY && ry <= d.maxY && rz >= d.minZ && rz <= d.maxZ) {
                    return true;
                }
            }
            return false;
        };

        // Группируем геометрии по материалу для объединения в единые меши (батчинг)
        const buckets = new Map();
        const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xd97706, side: THREE.DoubleSide });

        const pushGeoToBucket = (mat, geo) => {
            if (mat && mat.name === 'Model001_Material051') return; // удаляем заднюю дверь целиком
            const key = mat || fallbackMat;
            let entry = buckets.get(key);
            if (!entry) {
                entry = { mat: key, geos: [] };
                buckets.set(key, entry);
            }
            entry.geos.push(geo);
        };

        const filterCutoutTriangles = (geo) => {
            const pos = geo.getAttribute('position');
            if (!pos) return geo;
            const norm = geo.getAttribute('normal');
            const uv = geo.getAttribute('uv');
            const keepIdx = [];
            for (let i = 0; i + 2 < pos.count; i += 3) {
                const mx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
                const my = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
                const mz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
                if (!inDoorCutout(mx, my, mz)) {
                    keepIdx.push(i, i + 1, i + 2);
                }
            }
            if (keepIdx.length === pos.count) return geo;
            if (keepIdx.length === 0) return null;
            const pArr = new Float32Array(keepIdx.length * 3);
            const nArr = norm ? new Float32Array(keepIdx.length * 3) : null;
            const uArr = uv ? new Float32Array(keepIdx.length * 2) : null;
            for (let k = 0; k < keepIdx.length; k++) {
                const vi = keepIdx[k];
                pArr[k * 3] = pos.getX(vi); pArr[k * 3 + 1] = pos.getY(vi); pArr[k * 3 + 2] = pos.getZ(vi);
                if (nArr) { nArr[k * 3] = norm.getX(vi); nArr[k * 3 + 1] = norm.getY(vi); nArr[k * 3 + 2] = norm.getZ(vi); }
                if (uArr) { uArr[k * 2] = uv.getX(vi); uArr[k * 2 + 1] = uv.getY(vi); }
            }
            const out = new THREE.BufferGeometry();
            out.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
            if (nArr) out.setAttribute('normal', new THREE.BufferAttribute(nArr, 3));
            if (uArr) out.setAttribute('uv', new THREE.BufferAttribute(uArr, 2));
            return out;
        };

        rawObj.traverse((child) => {
            if (!child.isMesh || !child.geometry) return;
            const src = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
            src.applyMatrix4(child.matrixWorld);

            const posAttr = src.getAttribute('position');
            if (!posAttr) return;
            if (!src.getAttribute('normal')) src.computeVertexNormals();
            if (!src.getAttribute('uv')) {
                src.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
            }

            if (Array.isArray(child.material) && src.groups && src.groups.length) {
                for (const grp of src.groups) {
                    const mat = child.material[grp.materialIndex] || child.material[0] || fallbackMat;
                    const sub = filterCutoutTriangles(this._sliceGeometry(src, grp.start, grp.count, THREE));
                    if (sub) {
                        const p = sub.getAttribute('position');
                        for (let i = 0; i < p.count; i++) {
                            p.setXYZ(i, (p.getX(i) - centerRawX) * scale, p.getY(i) * scale, (p.getZ(i) - centerRawZ) * scale);
                        }
                        p.needsUpdate = true;
                        pushGeoToBucket(mat, sub);
                    }
                }
            } else {
                const mat = Array.isArray(child.material) ? child.material[0] : child.material;
                const filtered = filterCutoutTriangles(src);
                if (filtered) {
                    const p = filtered.getAttribute('position');
                    for (let i = 0; i < p.count; i++) {
                        p.setXYZ(i, (p.getX(i) - centerRawX) * scale, p.getY(i) * scale, (p.getZ(i) - centerRawZ) * scale);
                    }
                    p.needsUpdate = true;
                    pushGeoToBucket(mat, filtered);
                }
            }
        });

        const mergedGroup = new THREE.Group();
        mergedGroup.name = 'BurgerKingMeshedModel';
        this.triangles = [];
        this.spatialGrid.clear();
        this.columnGrid.clear();

        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

        buckets.forEach(({ mat, geos }) => {
            const merged = this._mergeNonIndexedGeometries(geos, THREE);
            if (!merged) return;

            const mesh = new THREE.Mesh(merged, mat);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mergedGroup.add(mesh);

            const pos = merged.getAttribute('position');
            for (let i = 0; i + 2 < pos.count; i += 3) {
                const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i);
                const bx = pos.getX(i + 1), by = pos.getY(i + 1), bz = pos.getZ(i + 1);
                const cx = pos.getX(i + 2), cy = pos.getY(i + 2), cz = pos.getZ(i + 2);

                const tMinX = Math.min(ax, bx, cx), tMaxX = Math.max(ax, bx, cx);
                const tMinY = Math.min(ay, by, cy), tMaxY = Math.max(ay, by, cy);
                const tMinZ = Math.min(az, bz, cz), tMaxZ = Math.max(az, bz, cz);

                if (tMinX < minX) minX = tMinX;
                if (tMaxX > maxX) maxX = tMaxX;
                if (tMinY < minY) minY = tMinY;
                if (tMaxY > maxY) maxY = tMaxY;
                if (tMinZ < minZ) minZ = tMinZ;
                if (tMaxZ > maxZ) maxZ = tMaxZ;

                const triIdx = this.triangles.length;
                const abx = bx - ax, aby = by - ay, abz = bz - az;
                const acx = cx - ax, acy = cy - ay, acz = cz - az;
                const nx = aby * acz - abz * acy;
                const ny = abz * acx - abx * acz;
                const nz = abx * acy - aby * acx;
                const nLen = Math.hypot(nx, ny, nz) || 1;
                this.triangles.push({
                    ax, ay, az, bx, by, bz, cx, cy, cz,
                    ny: ny / nLen,
                    minX: tMinX, maxX: tMaxX,
                    minY: tMinY, maxY: tMaxY,
                    minZ: tMinZ, maxZ: tMaxZ
                });
                this._indexTriangle(triIdx, tMinX, tMaxX, tMinY, tMaxY, tMinZ, tMaxZ);
            }
        });

        this.templateGroup = mergedGroup;
        this.localBounds = { minX, maxX, minY, maxY, minZ, maxZ };
    }

    _sliceGeometry(src, start, count, THREE) {
        const pos = src.getAttribute('position');
        const norm = src.getAttribute('normal');
        const uv = src.getAttribute('uv');
        const end = Math.min(pos.count, start + count);
        const actual = end - start;
        if (actual <= 0) return null;

        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos.array.slice(start * 3, end * 3), 3));
        if (norm) g.setAttribute('normal', new THREE.BufferAttribute(norm.array.slice(start * 3, end * 3), 3));
        if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv.array.slice(start * 2, end * 2), 2));
        return g;
    }

    _mergeNonIndexedGeometries(geos, THREE) {
        let totalVerts = 0;
        for (const g of geos) {
            const p = g.getAttribute('position');
            if (p) totalVerts += p.count;
        }
        if (totalVerts === 0) return null;

        const posArr = new Float32Array(totalVerts * 3);
        const normArr = new Float32Array(totalVerts * 3);
        const uvArr = new Float32Array(totalVerts * 2);

        let offset = 0;
        for (const g of geos) {
            const p = g.getAttribute('position');
            if (!p) continue;
            const n = g.getAttribute('normal');
            const u = g.getAttribute('uv');
            posArr.set(p.array.subarray(0, p.count * 3), offset * 3);
            if (n) normArr.set(n.array.subarray(0, p.count * 3), offset * 3);
            if (u) uvArr.set(u.array.subarray(0, p.count * 2), offset * 2);
            offset += p.count;
        }

        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
        out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        out.computeBoundingSphere();
        return out;
    }

    _indexTriangle(triIdx, minX, maxX, minY, maxY, minZ, maxZ) {
        const cs = this.CELL_SIZE;
        const x0 = Math.floor(minX / cs), x1 = Math.floor(maxX / cs);
        const y0 = Math.floor(minY / cs), y1 = Math.floor(maxY / cs);
        const z0 = Math.floor(minZ / cs), z1 = Math.floor(maxZ / cs);

        for (let cx = x0; cx <= x1; cx++) {
            for (let cz = z0; cz <= z1; cz++) {
                const colKey = `${cx},${cz}`;
                let col = this.columnGrid.get(colKey);
                if (!col) { col = []; this.columnGrid.set(colKey, col); }
                col.push(triIdx);

                for (let cy = y0; cy <= y1; cy++) {
                    const key = `${cx},${cy},${cz}`;
                    let cell = this.spatialGrid.get(key);
                    if (!cell) { cell = []; this.spatialGrid.set(key, cell); }
                    cell.push(triIdx);
                }
            }
        }
    }

    _raycastDownTriangle(px, pz, t) {
        const v0x = t.cx - t.ax, v0z = t.cz - t.az;
        const v1x = t.bx - t.ax, v1z = t.bz - t.az;
        const v2x = px - t.ax, v2z = pz - t.az;

        const dot00 = v0x * v0x + v0z * v0z;
        const dot01 = v0x * v1x + v0z * v1z;
        const dot02 = v0x * v2x + v0z * v2z;
        const dot11 = v1x * v1x + v1z * v1z;
        const dot12 = v1x * v2x + v1z * v2z;

        const denom = dot00 * dot11 - dot01 * dot01;
        if (Math.abs(denom) < 1e-8) return null;
        const invDenom = 1 / denom;
        const u = (dot11 * dot02 - dot01 * dot12) * invDenom;
        const v = (dot00 * dot12 - dot01 * dot02) * invDenom;
        if (u < -0.001 || v < -0.001 || u + v > 1.001) return null;

        return t.ay + u * (t.cy - t.ay) + v * (t.by - t.ay);
    }

    _pointTriangleDistSq(px, py, pz, t) {
        const abx = t.bx - t.ax, aby = t.by - t.ay, abz = t.bz - t.az;
        const acx = t.cx - t.ax, acy = t.cy - t.ay, acz = t.cz - t.az;
        const apx = px - t.ax, apy = py - t.ay, apz = pz - t.az;

        const d1 = abx * apx + aby * apy + abz * apz;
        const d2 = acx * apx + acy * apy + acz * apz;
        if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;

        const bpx = px - t.bx, bpy = py - t.by, bpz = pz - t.bz;
        const d3 = abx * bpx + aby * bpy + abz * bpz;
        const d4 = acx * bpx + acy * bpy + acz * bpz;
        if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;

        const vc = d1 * d4 - d3 * d2;
        if (vc <= 0 && d1 >= 0 && d3 <= 0) {
            const v = d1 / (d1 - d3);
            const dx = px - (t.ax + v * abx);
            const dy = py - (t.ay + v * aby);
            const dz = pz - (t.az + v * abz);
            return dx * dx + dy * dy + dz * dz;
        }

        const cpx = px - t.cx, cpy = py - t.cy, cpz = pz - t.cz;
        const d5 = abx * cpx + aby * cpy + abz * cpz;
        const d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;

        const vb = d5 * d2 - d1 * d6;
        if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            const dx = px - (t.ax + w * acx);
            const dy = py - (t.ay + w * acy);
            const dz = pz - (t.az + w * acz);
            return dx * dx + dy * dy + dz * dz;
        }

        const va = d3 * d6 - d5 * d4;
        if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
            const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
            const dx = px - (t.bx + w * (t.cx - t.bx));
            const dy = py - (t.by + w * (t.cy - t.by));
            const dz = pz - (t.bz + w * (t.cz - t.bz));
            return dx * dx + dy * dy + dz * dz;
        }

        const denom = 1 / (va + vb + vc);
        const v = vb * denom;
        const w = vc * denom;
        const dx = px - (t.ax + abx * v + acx * w);
        const dy = py - (t.ay + aby * v + acy * w);
        const dz = pz - (t.az + abz * v + acz * w);
        return dx * dx + dy * dy + dz * dz;
    }
}
