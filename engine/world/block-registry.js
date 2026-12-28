/**
 * =============================================================================
 * РЕЕСТР БЛОКОВ, ТЕКСТУР И МАТЕРИАЛОВ (BlockRegistry)
 * =============================================================================
 * Отвечает за генерацию пиксельных текстур, загрузку Minecraft-текстур, словарь BLOCK_TYPES и начальный хотбар.
 * =============================================================================
 */

export class BlockRegistry {
    /** @param {object} ctx - общий контекст игрового движка */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Инициализирует модуль и регистрирует его функции и состояние в ctx */
    init() {
        const ctx = this.ctx;
                ctx.makePixelTexture = function makePixelTexture(baseHex, accentHex, mode = 'noise') {
                    const c = document.createElement('canvas');
                    c.width = 16;
                    c.height = 16;
                    const c2d = c.getContext('2d');
                    c2d.fillStyle = baseHex;
                    c2d.fillRect(0, 0, 16, 16);
                    for (let y = 0; y < 16; y++) {
                        for (let x = 0; x < 16; x++) {
                            const h = ((x * 37 + y * 17) % 11);
                            if (mode === 'grass_side') {
                                if (y < 4 || (y === 4 && h % 2 === 0)) {
                                    c2d.fillStyle = '#4ade80';
                                    c2d.fillRect(x, y, 1, 1);
                                } else if (h < 3) {
                                    c2d.fillStyle = accentHex;
                                    c2d.fillRect(x, y, 1, 1);
                                }
                            } else if (mode === 'planks') {
                                if (y % 4 === 0) {
                                    c2d.fillStyle = accentHex;
                                    c2d.fillRect(x, y, 1, 1);
                                } else if (h < 2) {
                                    c2d.fillStyle = 'rgba(255,255,255,0.12)';
                                    c2d.fillRect(x, y, 1, 1);
                                }
                            } else if (h < 4) {
                                c2d.fillStyle = accentHex;
                                c2d.fillRect(x, y, 1, 1);
                            }
                        }
                    }
                    const tex = new ctx.THREE.CanvasTexture(c);
                    tex.magFilter = ctx.THREE.NearestFilter;
                    tex.minFilter = ctx.THREE.NearestFilter;
                                        return { tex, dataUrl: c.toDataURL() };
                }

                ctx.createBlockMaterials = function createBlockMaterials(topHex, topAcc, sideHex, sideAcc, mode = 'noise') {
                    const top = ctx.makePixelTexture(topHex, topAcc, mode);
                    const side = ctx.makePixelTexture(sideHex, sideAcc, mode === 'grass_side' ? 'grass_side' : mode);
                    const matTop = new ctx.THREE.MeshLambertMaterial({ color: topHex, map: top.tex });
                    const matSide = new ctx.THREE.MeshLambertMaterial({ color: sideHex, map: side.tex });
                                        return {
                        materials: [matSide, matSide, matTop, matSide, matSide, matSide],
                        icon: top.dataUrl
                    };
                }

                ctx.grassRes = ctx.createBlockMaterials('#4ade80', '#22c55e', '#854d0e', '#713f12', 'grass_side');
                ctx.dirtRes = ctx.createBlockMaterials('#854d0e', '#713f12', '#854d0e', '#713f12');
                ctx.stoneRes = ctx.createBlockMaterials('#94a3b8', '#64748b', '#94a3b8', '#64748b');
                ctx.woodRes = ctx.createBlockMaterials('#a16207', '#713f12', '#78350f', '#451a03', 'planks');
                ctx.planksRes = ctx.createBlockMaterials('#d97706', '#b45309', '#d97706', '#b45309', 'planks');
                ctx.leavesRes = ctx.createBlockMaterials('#22c55e', '#15803d', '#22c55e', '#15803d');
                ctx.snowRes = ctx.createBlockMaterials('#ffffff', '#e0f2fe', '#f8fafc', '#bae6fd');
                ctx.createCameraBlockMaterials = function createCameraBlockMaterials() {
                    const makeTex = (drawFn) => {
                        const c = document.createElement('canvas');
                        c.width = 64;
                        c.height = 64;
                        const c2d = c.getContext('2d');
                        drawFn(c2d);
                        const tex = new ctx.THREE.CanvasTexture(c);
                        if (ctx.THREE.NearestFilter) { tex.magFilter = ctx.THREE.NearestFilter; tex.minFilter = ctx.THREE.NearestFilter; }
                        return tex;
                    };
                    // Лицевая сторона: объектив + блик + красный индикатор REC
                    const frontTex = makeTex((ctx) => {
                        ctx.fillStyle = '#334155'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#1e293b'; ctx.fillRect(4, 4, 56, 56);
                        ctx.fillStyle = '#475569'; ctx.fillRect(6, 6, 52, 4); ctx.fillRect(6, 54, 52, 4);
                        // Кольцо объектива
                        ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(32, 34, 19, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = '#64748b'; ctx.beginPath(); ctx.arc(32, 34, 16, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(32, 34, 13, 0, Math.PI * 2); ctx.fill();
                        // Линза с отражением
                        const lg = ctx.createRadialGradient(28, 30, 2, 32, 34, 12);
                        lg.addColorStop(0, '#7dd3fc'); lg.addColorStop(0.45, '#0284c7'); lg.addColorStop(1, '#082f49');
                        ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(32, 34, 11, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.beginPath(); ctx.arc(27, 29, 3.2, 0, Math.PI * 2); ctx.fill();
                        // Красный светодиод REC
                        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(50, 14, 4, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = '#fecaca'; ctx.beginPath(); ctx.arc(49, 13, 1.4, 0, Math.PI * 2); ctx.fill();
                    });
                    // Боковая сторона: корпус + прорези охлаждения
                    const sideTex = makeTex((ctx) => {
                        ctx.fillStyle = '#475569'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#334155'; ctx.fillRect(0, 0, 64, 8); ctx.fillRect(0, 56, 64, 8);
                        ctx.fillStyle = '#64748b'; ctx.fillRect(4, 12, 56, 4);
                        ctx.fillStyle = '#1e293b';
                        for (let i = 0; i < 4; i++) ctx.fillRect(14, 24 + i * 7, 28, 3);
                        ctx.fillStyle = '#ef4444'; ctx.fillRect(48, 18, 8, 5);
                        ctx.fillStyle = '#94a3b8'; ctx.fillRect(6, 48, 4, 4); ctx.fillRect(54, 48, 4, 4);
                    });
                    // Верх / низ: металл с заклёпками
                    const topTex = makeTex((ctx) => {
                        ctx.fillStyle = '#475569'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#334155'; ctx.fillRect(4, 4, 56, 56);
                        ctx.fillStyle = '#64748b'; ctx.fillRect(6, 6, 52, 52);
                        ctx.fillStyle = '#1e293b';
                        [[12,12],[52,12],[12,52],[52,52]].forEach(([x,y]) => { ctx.fillRect(x-2, y-2, 4, 4); });
                    });
                    // Задняя сторона: крепление и разъём
                    const backTex = makeTex((ctx) => {
                        ctx.fillStyle = '#334155'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#1e293b'; ctx.fillRect(16, 16, 32, 32);
                        ctx.fillStyle = '#475569'; ctx.fillRect(20, 20, 24, 24);
                        ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(32, 32, 7, 0, Math.PI * 2); ctx.fill();
                        ctx.fillStyle = '#38bdf8'; ctx.fillRect(28, 48, 8, 4);
                    });
                    const sideMat = new ctx.THREE.MeshLambertMaterial({ map: sideTex });
                    const topMat = new ctx.THREE.MeshLambertMaterial({ map: topTex });
                    const frontMat = new ctx.THREE.MeshLambertMaterial({ map: frontTex });
                    const backMat = new ctx.THREE.MeshLambertMaterial({ map: backTex });
                    const icon = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='2' y='21' width='5' height='8' rx='1' fill='%23475569' stroke='%230f172a' stroke-width='1'/%3E%3Cpath d='M7 24h5v-4' fill='none' stroke='%2364748b' stroke-width='2.5' stroke-linecap='round'/%3E%3Crect x='6' y='8' width='20' height='14' rx='3' fill='%23475569' stroke='%230f172a' stroke-width='1.4'/%3E%3Crect x='8' y='10' width='16' height='10' rx='2' fill='%231e293b'/%3E%3Ccircle cx='16' cy='15' r='5.5' fill='%230284c7' stroke='%2394a3b8' stroke-width='1.5'/%3E%3Ccircle cx='16' cy='15' r='2.8' fill='%23082f49'/%3E%3Ccircle cx='14.3' cy='13.3' r='1.3' fill='%23e0f2fe'/%3E%3Ccircle cx='23' cy='11' r='1.8' fill='%23ef4444'/%3E%3Crect x='26' y='11' width='4' height='8' rx='1' fill='%23334155' stroke='%230f172a' stroke-width='1'/%3E%3C/svg%3E`;
                    return { materials: [sideMat, sideMat, topMat, topMat, frontMat, backMat], icon };
                }
                ctx.camRes = ctx.createCameraBlockMaterials();
                ctx.monRes = (function () {
                    const base = ctx.createBlockMaterials('#334155', '#38bdf8', '#475569', '#7dd3fc');
                    const makeTex = (drawFn) => {
                        const c = document.createElement('canvas');
                        c.width = 64; c.height = 64;
                        const c2d = c.getContext('2d');
                        drawFn(c2d);
                        const tex = new ctx.THREE.CanvasTexture(c);
                        if (ctx.THREE.NearestFilter) { tex.magFilter = ctx.THREE.NearestFilter; tex.minFilter = ctx.THREE.NearestFilter; }
                        return tex;
                    };
                    const sideTex = makeTex((ctx) => {
                        ctx.fillStyle = '#475569'; ctx.fillRect(0, 0, 64, 64);
                        ctx.fillStyle = '#64748b'; ctx.fillRect(4, 4, 56, 56);
                        ctx.fillStyle = '#334155';
                        for (let i = 0; i < 5; i++) ctx.fillRect(10, 14 + i * 8, 44, 3);
                        ctx.fillStyle = '#22c55e'; ctx.fillRect(48, 52, 6, 4);
                    });
                    const icon = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='3' y='4' width='26' height='19' rx='2.5' fill='%23334155' stroke='%230f172a' stroke-width='1.5'/%3E%3Crect x='5.5' y='6.5' width='21' height='13' rx='1' fill='%230284c7'/%3E%3Crect x='7' y='8' width='8' height='3' rx='0.8' fill='%237dd3fc' opacity='0.7'/%3E%3Ccircle cx='23' cy='9.5' r='1.5' fill='%23ef4444'/%3E%3Cpath d='M7 16l4-3 3 2.5 5-4 6 4.5v2H7z' fill='%23082f49' opacity='0.55'/%3E%3Crect x='13' y='23' width='6' height='4' fill='%23475569' stroke='%230f172a' stroke-width='1'/%3E%3Crect x='9' y='26.5' width='14' height='2.5' rx='1' fill='%23334155' stroke='%230f172a' stroke-width='1'/%3E%3C/svg%3E`;
                    const sideMat = new ctx.THREE.MeshLambertMaterial({ map: sideTex, emissive: 0x1e293b, emissiveIntensity: 0.25 });
                    return { materials: [sideMat, sideMat, sideMat, sideMat, base.materials[4], sideMat], icon };
                })();
                ctx.torchRes = ctx.createBlockMaterials('#facc15', '#f97316', '#92400e', '#fef08a');
                ctx.tntRes = ctx.createBlockMaterials('#ef4444', '#f8fafc', '#dc2626', '#1e293b');
                ctx.flintRes = ctx.makePixelTexture('#64748b', '#f97316');
                ctx.doorRes = (function () {
                    const c = document.createElement('canvas');
                    c.width = 64;
                    c.height = 128;
                    const c2d = c.getContext('2d');
                    // Основной дубовый фон двери
                    c2d.fillStyle = '#92400e'; c2d.fillRect(0, 0, 64, 128);
                    // Рамка по периметру
                    c2d.fillStyle = '#78350f';
                    c2d.fillRect(0, 0, 64, 6); c2d.fillRect(0, 122, 64, 6);
                    c2d.fillRect(0, 0, 6, 128); c2d.fillRect(58, 0, 6, 128);
                    c2d.fillRect(0, 61, 64, 6);
                    // Вертикальные волокна дерева
                    c2d.fillStyle = '#b45309';
                    for (let x = 8; x < 56; x += 6) c2d.fillRect(x, 6, 2, 116);
                    // Верхнее окошко (4 секции как в Minecraft)
                    c2d.fillStyle = '#451a03'; c2d.fillRect(12, 12, 40, 42);
                    c2d.fillStyle = '#bae6fd';
                    c2d.fillRect(15, 15, 15, 16); c2d.fillRect(34, 15, 15, 16);
                    c2d.fillRect(15, 35, 15, 16); c2d.fillRect(34, 35, 15, 16);
                    // Нижние филёнки
                    c2d.fillStyle = '#78350f'; c2d.fillRect(12, 74, 40, 40);
                    c2d.fillStyle = '#a16207'; c2d.fillRect(15, 77, 34, 34);
                    // Петли слева и ручка справа
                    c2d.fillStyle = '#334155';
                    c2d.fillRect(2, 22, 6, 10); c2d.fillRect(2, 92, 6, 10);
                    c2d.fillStyle = '#fbbf24'; c2d.fillRect(48, 60, 7, 10);
                    c2d.fillStyle = '#f59e0b'; c2d.fillRect(50, 62, 3, 6);
                    const tex = new ctx.THREE.CanvasTexture(c);
                    if (ctx.THREE.NearestFilter) { tex.magFilter = ctx.THREE.NearestFilter; tex.minFilter = ctx.THREE.NearestFilter; }
                    const doorMat = new ctx.THREE.MeshLambertMaterial({ map: tex });
                    const edgeMat = new ctx.THREE.MeshLambertMaterial({ color: 0x78350f });
                    const icon = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='8' y='2' width='16' height='28' rx='1' fill='%2392400e' stroke='%23451a03' stroke-width='1.5'/%3E%3Crect x='11' y='5' width='10' height='10' fill='%23bae6fd' stroke='%23451a03' stroke-width='1'/%3E%3Cline x1='16' y1='5' x2='16' y2='15' stroke='%23451a03' stroke-width='1.2'/%3E%3Cline x1='11' y1='10' x2='21' y2='10' stroke='%23451a03' stroke-width='1.2'/%3E%3Crect x='11' y='18' width='10' height='9' fill='%2378350f' stroke='%23451a03' stroke-width='1'/%3E%3Crect x='20' y='15' width='2.5' height='3' fill='%23fbbf24'/%3E%3C/svg%3E`;
                    return { materials: [edgeMat, edgeMat, edgeMat, edgeMat, doorMat, doorMat], icon };
                })();
                ctx.bedRes = ctx.createBlockMaterials('#e11d48', '#f43f5e', '#f8fafc', '#cbd5e1');
                ctx.brickRes = ctx.createBlockMaterials('#b91c1c', '#991b1b', '#e2e8f0', '#cbd5e1');
                ctx.glassRes = ctx.createBlockMaterials('#bae6fd', '#e0f2fe', '#7dd3fc', '#bae6fd');
                ctx.goldRes = ctx.createBlockMaterials('#facc15', '#eab308', '#fef08a', '#ca8a04');
                ctx.diamondRes = ctx.createBlockMaterials('#22d3ee', '#06b6d4', '#a5f3fc', '#0891b2');
                ctx.obsidianRes = ctx.createBlockMaterials('#1e1b4b', '#0f172a', '#312e81', '#020617');
                ctx.bedrockRes = ctx.createBlockMaterials('#374151', '#1f2937', '#4b5563', '#111827', 'stone');
                ctx.lampRes = ctx.createBlockMaterials('#fef08a', '#fde047', '#f59e0b', '#d97706');
                ctx.bookshelfRes = ctx.createBlockMaterials('#78350f', '#451a03', '#b45309', '#f59e0b', 'planks');
                ctx.makeSmoothNeonRes = (baseHex, glowHex, borderHex) => {
                    const c = document.createElement('canvas');
                    c.width = 64; c.height = 64;
                    const g = c.getContext('2d');
                    const grad = g.createLinearGradient(0, 0, 64, 64);
                    grad.addColorStop(0, baseHex);
                    grad.addColorStop(0.5, glowHex);
                    grad.addColorStop(1, baseHex);
                    g.fillStyle = grad;
                    g.fillRect(0, 0, 64, 64);
                    g.strokeStyle = borderHex;
                    g.lineWidth = 4;
                    g.strokeRect(2, 2, 60, 60);
                    g.strokeStyle = 'rgba(255,255,255,0.45)';
                    g.lineWidth = 2;
                    g.strokeRect(6, 6, 52, 52);
                    const tex = new ctx.THREE.CanvasTexture(c);
                    tex.magFilter = ctx.THREE.LinearFilter;
                    tex.minFilter = ctx.THREE.LinearMipmapLinearFilter;
                    const StdMat = ctx.THREE.MeshStandardMaterial || ctx.THREE.MeshLambertMaterial;
                    const mat = new StdMat({
                        map: tex,
                        emissive: new ctx.THREE.Color(glowHex),
                        emissiveIntensity: 0.45,
                        roughness: 0.2,
                        metalness: 0.1
                    });
                    return { materials: [mat, mat, mat, mat, mat, mat], icon: c.toDataURL() };
                };
                ctx.makeSmoothConcreteRes = (baseHex, lineHex) => {
                    const c = document.createElement('canvas');
                    c.width = 64; c.height = 64;
                    const g = c.getContext('2d');
                    g.fillStyle = baseHex;
                    g.fillRect(0, 0, 64, 64);
                    g.strokeStyle = lineHex;
                    g.lineWidth = 2;
                    g.strokeRect(1, 1, 62, 62);
                    const tex = new ctx.THREE.CanvasTexture(c);
                    tex.magFilter = ctx.THREE.LinearFilter;
                    tex.minFilter = ctx.THREE.LinearMipmapLinearFilter;
                    const StdMat = ctx.THREE.MeshStandardMaterial || ctx.THREE.MeshLambertMaterial;
                    const mat = new StdMat({ map: tex, roughness: 0.65, metalness: 0.02 });
                    return { materials: [mat, mat, mat, mat, mat, mat], icon: c.toDataURL() };
                };
                ctx.neonPinkRes = ctx.makeSmoothNeonRes('#db2777', '#f472b6', '#fbcfe8');
                ctx.neonCyanRes = ctx.makeSmoothNeonRes('#0891b2', '#22d3ee', '#cffafe');
                ctx.pinkRes = ctx.makeSmoothConcreteRes('#f472b6', '#fbcfe8');
                ctx.whiteConcreteRes = ctx.makeSmoothConcreteRes('#f8fafc', '#e2e8f0');
                ctx.blackConcreteRes = ctx.makeSmoothConcreteRes('#1e293b', '#334155');
                ctx.jukeboxRes = (() => {
                    const makeFace = (isTop) => {
                        const c = document.createElement('canvas'); c.width = 64; c.height = 64;
                        const g = c.getContext('2d');
                        g.fillStyle = '#5c3317'; g.fillRect(0, 0, 64, 64);
                        g.strokeStyle = '#3b1f0d'; g.lineWidth = 4; g.strokeRect(2, 2, 60, 60);
                        if (isTop) {
                            g.fillStyle = '#1e293b'; g.fillRect(10, 26, 44, 12);
                            g.strokeStyle = '#facc15'; g.lineWidth = 2; g.strokeRect(8, 8, 48, 48);
                        } else {
                            g.fillStyle = '#2b1608'; g.fillRect(10, 14, 44, 36);
                            g.fillStyle = '#0f172a'; g.beginPath(); g.arc(32, 32, 13, 0, Math.PI * 2); g.fill();
                            g.strokeStyle = '#38bdf8'; g.lineWidth = 2; g.stroke();
                            g.fillStyle = '#facc15'; g.beginPath(); g.arc(32, 32, 4, 0, Math.PI * 2); g.fill();
                        }
                        const tex = new ctx.THREE.CanvasTexture(c);
                        tex.magFilter = ctx.THREE.NearestFilter;
                        return { tex, mat: new ctx.THREE.MeshLambertMaterial({ map: tex }), url: c.toDataURL() };
                    };
                    const top = makeFace(true), side = makeFace(false);
                    return { materials: [side.mat, side.mat, top.mat, side.mat, side.mat, side.mat], icon: side.url };
                })();
                ctx.eggRes = ctx.makePixelTexture('#fce7f3', '#ec4899');

                ctx.makeEggIcon = (base, spot) => {
                    const b = encodeURIComponent(base);
                    const s = encodeURIComponent(spot);
                    return `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M16 3C10 3 6 11 6 19c0 6 4 10 10 10s10-4 10-10C26 11 22 3 16 3z' fill='${b}' stroke='%230f172a' stroke-width='1.8'/%3E%3Ccircle cx='12' cy='14' r='2.6' fill='${s}'/%3E%3Ccircle cx='19' cy='11' r='1.8' fill='${s}'/%3E%3Ccircle cx='20' cy='20' r='3' fill='${s}'/%3E%3Ccircle cx='11' cy='22' r='2' fill='${s}'/%3E%3Ccircle cx='16' cy='18' r='1.5' fill='${s}'/%3E%3Cellipse cx='12' cy='9' rx='1.6' ry='3' fill='%23ffffff' opacity='0.45' transform='rotate(-18 12 9)'/%3E%3C/svg%3E`;
                };

                ctx.goldOreRes = ctx.createBlockMaterials('#64748b', '#facc15', '#64748b', '#facc15');
                ctx.growSoilRes = ctx.createBlockMaterials('#5c3a21', '#3f2715', '#4d301b', '#331f10');
                ctx.wetGrowSoilRes = ctx.createBlockMaterials('#2a180c', '#180d06', '#24140a', '#140b05');
                ctx.growLampRes = ctx.createBlockMaterials('#e879f9', '#f0abfc', '#a855f7', '#d946ef');

                ctx.BLOCK_TYPES = {
                    herb_plant: { name: 'Лунная трава', materials: null, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' shape-rendering='crispEdges'%3E%3Cdefs%3E%3ClinearGradient id='hg' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%236ee7b7'/%3E%3Cstop offset='1' stop-color='%23047857'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect x='14' y='20' width='4' height='10' fill='%2378350f'/%3E%3Crect x='15' y='20' width='2' height='10' fill='%2392400e'/%3E%3Cpath d='M15 21C7 22 4 14 7 9C11 9 14 13 15 17Z' fill='url(%23hg)' stroke='%23064e3b' stroke-width='1.2'/%3E%3Cpath d='M17 21C25 22 28 14 25 9C21 9 18 13 17 17Z' fill='url(%23hg)' stroke='%23064e3b' stroke-width='1.2'/%3E%3Cpath d='M16 19C10 13 11 4 16 3C21 4 22 13 16 19Z' fill='%2334d399' stroke='%23064e3b' stroke-width='1.2'/%3E%3Crect x='15' y='6' width='2' height='9' fill='%23a7f3d0'/%3E%3Ccircle cx='8' cy='11' r='1.4' fill='%23e0f2fe'/%3E%3Ccircle cx='24' cy='12' r='1.2' fill='%23c4b5fd'/%3E%3Ccircle cx='16' cy='4' r='1.3' fill='%23fef08a'/%3E%3C/svg%3E` },
                    herb_sprout_1: { name: 'Росток травы', notInCreative: true, materials: null, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='15' y='18' width='2' height='11' fill='%2315803d'/%3E%3Ccircle cx='13' cy='17' r='3' fill='%234ade80'/%3E%3Ccircle cx='19' cy='18' r='2.5' fill='%2322c55e'/%3E%3C/svg%3E` },
                    herb_sprout_2: { name: 'Подросшая трава', notInCreative: true, materials: null, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='14.5' y='14' width='3' height='15' fill='%2315803d'/%3E%3Cpath d='M15 20C9 20 8 13 11 10C14 10 15 14 15 18Z' fill='%2334d399'/%3E%3Cpath d='M17 20C23 20 24 13 21 10C18 10 17 14 17 18Z' fill='%2334d399'/%3E%3C/svg%3E` },
                    herb_seed: { name: 'Семя лунной травы', isTool: true, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cellipse cx='12' cy='20' rx='3.2' ry='4.5' transform='rotate(-22 12 20)' fill='%2384cc16' stroke='%23365314' stroke-width='1.2'/%3E%3Cellipse cx='20' cy='18' rx='3' ry='4.2' transform='rotate(18 20 18)' fill='%23a3e635' stroke='%23365314' stroke-width='1.2'/%3E%3Cellipse cx='16' cy='12' rx='2.8' ry='4' fill='%234ade80' stroke='%2314532d' stroke-width='1.2'/%3E%3Ccircle cx='16' cy='11' r='1' fill='%23fef08a'/%3E%3C/svg%3E` },
                    ground_herb: { name: 'Молотая трава', isTool: true, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M7 25C9 15 23 15 25 25Z' fill='%234ade80' stroke='%2314532d' stroke-width='1.4'/%3E%3Ccircle cx='13' cy='21' r='1.5' fill='%23bbf7d0'/%3E%3Ccircle cx='19' cy='22' r='1.4' fill='%2386efac'/%3E%3Ccircle cx='16' cy='18' r='1.2' fill='%23fef08a'/%3E%3C/svg%3E` },
                    grinder: { name: 'Мельница', materials: null, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='5' y='16' width='22' height='12' rx='3' fill='%2378350f' stroke='%23451a03' stroke-width='1.4'/%3E%3Crect x='9' y='9' width='14' height='8' rx='2' fill='%2394a3b8' stroke='%23334155' stroke-width='1.2'/%3E%3Crect x='14' y='4' width='4' height='6' fill='%23cbd5e1'/%3E%3Cpath d='M18 6h6v4' fill='none' stroke='%23fbbf24' stroke-width='2' stroke-linecap='round'/%3E%3Ccircle cx='16' cy='22' r='3' fill='%234ade80'/%3E%3C/svg%3E` },
                    grow_soil: { name: 'Спец. почва', materials: ctx.growSoilRes.materials, icon: ctx.growSoilRes.icon },
                    wet_grow_soil: { name: 'Увлажнённая почва', notInCreative: true, materials: ctx.wetGrowSoilRes.materials, icon: ctx.wetGrowSoilRes.icon },
                    grow_lamp: { name: 'Фитолампа', materials: ctx.growLampRes.materials, icon: ctx.growLampRes.icon },
                    gold_ore: { name: 'Золотая руда', materials: ctx.goldOreRes.materials, icon: ctx.goldOreRes.icon },
                    brewing_stand: { name: 'Варочная стойка', materials: null, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='3' y='26' width='26' height='4' rx='1' fill='%2364748b' stroke='%231e293b' stroke-width='1.2'/%3E%3Crect x='5' y='24' width='6' height='4' fill='%2394a3b8'/%3E%3Crect x='21' y='24' width='6' height='4' fill='%2394a3b8'/%3E%3Crect x='14' y='4' width='4' height='22' fill='%23f59e0b' stroke='%2378350f' stroke-width='1'/%3E%3Crect x='15' y='5' width='1.5' height='20' fill='%23fef08a'/%3E%3Crect x='12' y='3' width='8' height='3' rx='1' fill='%23475569'/%3E%3Cpath d='M14 11H6v5M18 11h8v5' fill='none' stroke='%23fbbf24' stroke-width='2' stroke-linecap='round'/%3E%3Crect x='4' y='16' width='6' height='7' rx='2' fill='%23e0f2fe' stroke='%23334155' stroke-width='1'/%3E%3Crect x='5' y='19' width='4' height='3.2' rx='1' fill='%23a855f7'/%3E%3Crect x='22' y='16' width='6' height='7' rx='2' fill='%23e0f2fe' stroke='%23334155' stroke-width='1'/%3E%3Crect x='23' y='19' width='4' height='3.2' rx='1' fill='%2306b6d4'/%3E%3Crect x='13' y='18' width='6' height='7' rx='2' fill='%23e0f2fe' stroke='%23334155' stroke-width='1'/%3E%3Crect x='14' y='21' width='4' height='3.2' rx='1' fill='%23f472b6'/%3E%3C/svg%3E` },
                    white_powder: { name: 'Белый порошок', isTool: true, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cdefs%3E%3ClinearGradient id='pg' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%23ffffff'/%3E%3Cstop offset='.55' stop-color='%23ede9fe'/%3E%3Cstop offset='1' stop-color='%23a78bfa'/%3E%3C/linearGradient%3E%3ClinearGradient id='gg' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop offset='0' stop-color='%23e0f2fe' stop-opacity='.85'/%3E%3Cstop offset='1' stop-color='%2364748b' stop-opacity='.55'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect x='12' y='3' width='8' height='4' rx='1' fill='%23b45309' stroke='%2378350f' stroke-width='1'/%3E%3Crect x='11' y='7' width='10' height='4' rx='1' fill='url(%23gg)' stroke='%23cbd5e1' stroke-width='1.2'/%3E%3Cpath d='M11 11L6 20C5 23 6.5 28 11 28H21C25.5 28 27 23 26 20L21 11Z' fill='url(%23gg)' stroke='%23e2e8f0' stroke-width='1.4'/%3E%3Cpath d='M8 21C9 18 12 19 16 18C20 17 23 18 24 21L23 25.5C22 26.5 21 26.5 16 26.5C11 26.5 10 26.5 9 25.5Z' fill='url(%23pg)'/%3E%3Ccircle cx='13' cy='21' r='1.2' fill='%23ffffff'/%3E%3Ccircle cx='19' cy='23' r='1.1' fill='%23ffffff'/%3E%3Ccircle cx='16' cy='20' r='1' fill='%23c4b5fd'/%3E%3Cpath d='M9 19L12 13' stroke='%23ffffff' stroke-width='1.5' stroke-linecap='round' opacity='.7'/%3E%3Ccircle cx='24' cy='9' r='1.3' fill='%23f5f3ff'/%3E%3Ccircle cx='8' cy='11' r='1' fill='%23ddd6fe'/%3E%3C/svg%3E` },
                    grass: { name: 'Дёрн', materials: ctx.grassRes.materials, icon: ctx.grassRes.icon },
                    dirt: { name: 'Земля', materials: ctx.dirtRes.materials, icon: ctx.dirtRes.icon },
                    stone: { name: 'Камень', materials: ctx.stoneRes.materials, icon: ctx.stoneRes.icon },
                    wood: { name: 'Бревно', materials: ctx.woodRes.materials, icon: ctx.woodRes.icon },
                    planks: { name: 'Доски', materials: ctx.planksRes.materials, icon: ctx.planksRes.icon },
                    leaves: { name: 'Листва', materials: ctx.leavesRes.materials, icon: ctx.leavesRes.icon },
                    sakura_grass: { name: 'Трава сакуры', materials: ctx.pinkRes.materials, icon: ctx.pinkRes.icon },
                    sakura_leaves: { name: 'Листва сакуры', materials: ctx.pinkRes.materials, icon: ctx.pinkRes.icon },
                    pink: { name: 'Розовый блок', materials: ctx.pinkRes.materials, icon: ctx.pinkRes.icon },
                    snow: { name: 'Снежный покров', materials: ctx.snowRes.materials, icon: ctx.snowRes.icon, isThinLayer: true },
                    camera_block: { name: 'Камера', materials: ctx.camRes.materials, icon: ctx.camRes.icon },
                    monitor: { name: 'Монитор', materials: ctx.monRes.materials, icon: ctx.monRes.icon },
                    door: { name: 'Дверь', materials: ctx.doorRes.materials, icon: ctx.doorRes.icon },
                    bed: { name: 'Кровать', materials: ctx.bedRes.materials, icon: ctx.bedRes.icon },
                    toilet: { name: 'Унитаз', materials: ctx.whiteConcreteRes.materials, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='17' y='5' width='10' height='13' rx='2' fill='%23f8fafc' stroke='%2394a3b8' stroke-width='1.5'/%3E%3Crect x='7' y='15' width='18' height='6' rx='3' fill='%23ffffff' stroke='%2364748b' stroke-width='1.5'/%3E%3Crect x='11' y='21' width='10' height='7' rx='2' fill='%23e2e8f0' stroke='%2364748b' stroke-width='1.5'/%3E%3C/svg%3E` },
                    brick: { name: 'Кирпич', materials: ctx.brickRes.materials, icon: ctx.brickRes.icon },
                    glass: { name: 'Стекло', materials: ctx.glassRes.materials, icon: ctx.glassRes.icon },
                    gold: { name: 'Золото', materials: ctx.goldRes.materials, icon: ctx.goldRes.icon },
                    diamond: { name: 'Алмаз', materials: ctx.diamondRes.materials, icon: ctx.diamondRes.icon },
                    obsidian: { name: 'Обсидиан', materials: ctx.obsidianRes.materials, icon: ctx.obsidianRes.icon },
                    bedrock: { name: 'Чёрный камень', materials: ctx.bedrockRes.materials, icon: ctx.bedrockRes.icon, unbreakable: true },
                    lamp: { name: 'Лампа', materials: ctx.lampRes.materials, icon: ctx.lampRes.icon },
                    bookshelf: { name: 'Книжная полка', materials: ctx.bookshelfRes.materials, icon: ctx.bookshelfRes.icon },
                    neon_pink: { name: 'Неон розовый', materials: ctx.neonPinkRes.materials, icon: ctx.neonPinkRes.icon },
                    neon_cyan: { name: 'Неон голубой', materials: ctx.neonCyanRes.materials, icon: ctx.neonCyanRes.icon },
                    white_concrete: { name: 'Белый бетон', materials: ctx.whiteConcreteRes.materials, icon: ctx.whiteConcreteRes.icon },
                    black_concrete: { name: 'Чёрный бетон', materials: ctx.blackConcreteRes.materials, icon: ctx.blackConcreteRes.icon },
                    torch: { name: 'Факел', materials: ctx.torchRes.materials, icon: ctx.torchRes.icon },
                    tnt: { name: 'Динамит', materials: ctx.tntRes.materials, icon: ctx.tntRes.icon },
                    jukebox: { name: 'Проигрыватель', materials: ctx.jukeboxRes.materials, icon: ctx.jukeboxRes.icon },
                    end_rod: { name: 'Стержень Энда', materials: ctx.whiteConcreteRes.materials, icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='13' y='3' width='6' height='22' rx='2' fill='%23ffffff' stroke='%23cbd5e1' stroke-width='1.5'/%3E%3Crect x='11' y='25' width='10' height='4' rx='1' fill='%2394a3b8' stroke='%23475569' stroke-width='1'/%3E%3C/svg%3E` },
                    flint_and_steel: { name: 'Огниво', isTool: true, icon: ctx.flintRes.dataUrl },
                    sheep_egg: { name: 'Яйцо овечки', isSpawnEgg: true, icon: ctx.makeEggIcon('#f8fafc', '#f472b6') },
                    miku_egg: { name: 'Яйцо Мику', isSpawnEgg: true, spawnPreset: 'miku', icon: ctx.makeEggIcon('#67e8f9', '#0891b2') },
                    neko_egg: { name: 'Яйцо Неко', isSpawnEgg: true, spawnPreset: 'neko', icon: ctx.makeEggIcon('#f9a8d4', '#db2777') },
                    sakura_egg: { name: 'Яйцо Сакуры', isSpawnEgg: true, spawnPreset: 'sakura', icon: ctx.makeEggIcon('#fda4af', '#e11d48') },
                    rem_egg: { name: 'Яйцо Рем', isSpawnEgg: true, spawnPreset: 'rem', icon: ctx.makeEggIcon('#93c5fd', '#2563eb') },
                    asuka_egg: { name: 'Яйцо Аски', isSpawnEgg: true, spawnPreset: 'asuka', icon: ctx.makeEggIcon('#fb923c', '#c2410c') },
                    nezuko_egg: { name: 'Яйцо Незуко', isSpawnEgg: true, spawnPreset: 'nezuko', icon: ctx.makeEggIcon('#f9a8d4', '#9d174d') },
                    zero_two_egg: { name: 'Яйцо Zero Two', isSpawnEgg: true, spawnPreset: 'zerotwo', icon: ctx.makeEggIcon('#fda4af', '#be123c') },
                    shinobu_egg: { name: 'Яйцо Шинобу', isSpawnEgg: true, spawnPreset: 'shinobu', icon: ctx.makeEggIcon('#c4b5fd', '#7c3aed') },
                    yor_egg: { name: 'Яйцо Ёр', isSpawnEgg: true, spawnPreset: 'yor', icon: ctx.makeEggIcon('#fca5a5', '#991b1b') },
                    makima_egg: { name: 'Яйцо Макимы', isSpawnEgg: true, spawnPreset: 'makima', icon: ctx.makeEggIcon('#fca5a5', '#b91c1c') },
                    hinata_egg: { name: 'Яйцо Хинаты', isSpawnEgg: true, spawnPreset: 'hinata', icon: ctx.makeEggIcon('#c4b5fd', '#4338ca') },
                    megumin_egg: { name: 'Яйцо Мегумин', isSpawnEgg: true, spawnPreset: 'megumin', icon: ctx.makeEggIcon('#fca5a5', '#7f1d1d') },
                    bartender_egg: { name: 'Яйцо Розалин', isSpawnEgg: true, spawnPreset: 'bartender_girl', icon: ctx.makeEggIcon('#f472b6', '#27272a') },
                    mitsuri_egg: { name: 'Яйцо Мицури', isSpawnEgg: true, spawnPreset: 'mitsuri', icon: ctx.makeEggIcon('#f472b6', '#4ade80') },
                    custom_girl_egg: { name: 'Яйцо Нового персонажа', isSpawnEgg: true, spawnPreset: 'custom_girl', icon: ctx.makeEggIcon('#f472b6', '#60a5fa') },
                    nieko_egg: { name: 'Яйцо Нико (Nieko)', isSpawnEgg: true, spawnPreset: 'nieko', icon: ctx.makeEggIcon('#f9a8d4', '#a855f7') },
                    prinz_eugen_egg: { name: 'Яйцо Принц Ойген', isSpawnEgg: true, spawnPreset: 'prinz_eugen', icon: ctx.makeEggIcon('#e2e8f0', '#dc2626') },
                    ichinose_asuna_egg: { name: 'Яйцо Ичиносе Асуны', isSpawnEgg: true, spawnPreset: 'ichinose_asuna', icon: ctx.makeEggIcon('#f8fafc', '#38bdf8') },
                    wilhelmina_egg: { name: 'Яйцо Вильгельмины', isSpawnEgg: true, spawnPreset: 'wilhelmina', icon: ctx.makeEggIcon('#e2e8f0', '#f59e0b') },
                    dalvi_egg: { name: 'Яйцо Далви', isSpawnEgg: true, spawnPreset: 'dalvi', icon: ctx.makeEggIcon('#f8fafc', '#a855f7') },
                    cinderella_egg: { name: 'Яйцо Синдереллы', isSpawnEgg: true, spawnPreset: 'cinderella', icon: ctx.makeEggIcon('#f8fafc', '#ef4444') },
                    kakudate_karin_egg: { name: 'Яйцо Какудате Карин', isSpawnEgg: true, spawnPreset: 'kakudate_karin', icon: ctx.makeEggIcon('#1f2937', '#f59e0b') },
                    asuna_school_egg: { name: 'Яйцо Асуны (форма)', isSpawnEgg: true, spawnPreset: 'asuna_school', icon: ctx.makeEggIcon('#f8fafc', '#38bdf8') },
                    siren_egg: { name: 'Яйцо Сирены', isSpawnEgg: true, spawnPreset: 'siren', icon: ctx.makeEggIcon('#38bdf8', '#06b6d4') },
                    exia_egg: { name: 'Яйцо Эксии', isSpawnEgg: true, spawnPreset: 'exia', icon: ctx.makeEggIcon('#e2e8f0', '#f43f5e') },
                    hayase_yuuka_egg: { name: 'Яйцо Хаясэ Юки', isSpawnEgg: true, spawnPreset: 'hayase_yuuka', icon: ctx.makeEggIcon('#1e3a8a', '#a855f7') },
                    snow_blaster: { name: 'Снегопулемёт', isWeapon: true, icon: "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="6" y="22" width="38" height="16" rx="5" fill="#38bdf8" stroke="#e0f2fe" stroke-width="3"/><rect x="40" y="25" width="18" height="10" rx="3" fill="#e0f2fe" stroke="#0284c7" stroke-width="2"/><rect x="14" y="38" width="10" height="16" rx="3" fill="#0f172a" stroke="#7dd3fc" stroke-width="2"/><circle cx="22" cy="18" r="6" fill="#e0f2fe" stroke="#38bdf8" stroke-width="2"/><circle cx="34" cy="18" r="5" fill="#bae6fd" stroke="#0284c7" stroke-width="2"/></svg>') },
                    burger_launcher: { name: 'Бургеромёт', isWeapon: true, notInCreative: true, icon: "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="20" width="44" height="18" rx="4" fill="#ea580c" stroke="#fef08a" stroke-width="3"/><rect x="44" y="18" width="14" height="22" rx="3" fill="#f59e0b" stroke="#78350f" stroke-width="2"/><rect x="14" y="38" width="10" height="16" rx="3" fill="#1e293b" stroke="#fbbf24" stroke-width="2"/><path d="M18 24h18a7 7 0 0 0-18 0z" fill="#fbbf24"/><rect x="17" y="25" width="20" height="3" fill="#22c55e"/><rect x="17" y="28" width="20" height="4" fill="#78350f"/><rect x="18" y="32" width="18" height="3" rx="1" fill="#fbbf24"/></svg>') }
                };

                // Автоматическая регистрация полублоков (_slab) и ступенек (_stairs) для всех строительных блоков
                const makeShapedIcon = (baseIcon, shape) => {
                    const safeHref = String(baseIcon || '').replace(/"/g, '&quot;');
                    const clip = shape === 'slab'
                        ? '<rect x="2" y="16" width="28" height="14" rx="1"/>'
                        : '<path d="M2 16 H16 V4 H30 V30 H2 Z"/>';
                    const stroke = shape === 'slab'
                        ? '<rect x="2" y="16" width="28" height="14" rx="1" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="1.5"/>'
                        : '<path d="M2 16 H16 V4 H30 V30 H2 Z" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="1.5"/>';
                    return 'data:image/svg+xml;utf8,' + encodeURIComponent(
                        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><clipPath id="c">${clip}</clipPath></defs><image href="${safeHref}" x="2" y="2" width="28" height="28" clip-path="url(#c)"/>${stroke}</svg>`
                    );
                };
                const shapedBases = [
                    'grass', 'sakura_grass', 'dirt', 'stone', 'planks', 'wood',
                    'leaves', 'sakura_leaves', 'pink', 'brick', 'glass', 'gold',
                    'diamond', 'obsidian', 'lamp', 'bookshelf', 'neon_pink',
                    'neon_cyan', 'white_concrete', 'black_concrete'
                ];
                shapedBases.forEach((baseId) => {
                    const baseDef = ctx.BLOCK_TYPES[baseId];
                    if (!baseDef || !baseDef.materials) return;
                    ctx.BLOCK_TYPES[`${baseId}_slab`] = {
                        name: `${baseDef.name} (полублок)`,
                        materials: baseDef.materials,
                        icon: makeShapedIcon(baseDef.icon, 'slab'),
                        isSlab: true,
                        baseType: baseId
                    };
                    ctx.BLOCK_TYPES[`${baseId}_stairs`] = {
                        name: `${baseDef.name} (ступеньки)`,
                        materials: baseDef.materials,
                        icon: makeShapedIcon(baseDef.icon, 'stairs'),
                        isStairs: true,
                        baseType: baseId
                    };
                });

                ctx.hotbar = ['grass', 'planks', 'stone', 'camera_block', 'monitor', 'door', 'bed', 'pink', 'sheep_egg'];
                ctx.hotbar[8] = 'brewing_stand';
                ctx.herbBackpack = { herb: 0, powder: 0, ingredientLoaded: false };
                ctx.herbCountEl = document.getElementById('herb-count');
                ctx.powderCountEl = document.getElementById('powder-count');
                ctx.herbPackButton = document.getElementById('btn-herb-pack');
                ctx.potionOverlay = document.getElementById('potion-overlay');
                ctx.activeEffectsHud = document.getElementById('active-effects-hud');
                ctx.invPlayerEffects = document.getElementById('inv-player-effects');
                ctx.invPlayerNick = document.getElementById('inv-player-nick');
                ctx.lastEffectsHudUpdate = 0;
                ctx.formatEffectTime = (ms) => {
                    const sec = Math.max(0, Math.ceil(ms / 1000));
                    const m = Math.floor(sec / 60);
                    const s = sec % 60;
                    return `${m}:${String(s).padStart(2, '0')}`;
                };
                ctx.updateActiveEffectsHud = (now) => {
                    const remaining = ctx.potionActiveUntil > now ? ctx.potionActiveUntil - now : 0;
                    if (ctx.invPlayerNick && typeof ctx.myNick === 'string' && ctx.myNick) ctx.invPlayerNick.textContent = ctx.myNick;
                    if (remaining > 0) {
                        const txt = ctx.formatEffectTime(remaining);
                        if (ctx.activeEffectsHud) {
                            ctx.activeEffectsHud.classList.remove('hidden');
                            ctx.activeEffectsHud.innerHTML = `<div class="px-2.5 py-1 rounded-lg bg-purple-950/80 border border-purple-300/35 text-purple-100 text-[11px] font-semibold flex items-center gap-1.5 shadow-lg"><span>🌙</span><span>Лунный туман</span><span class="tabular-nums text-purple-200/90">${txt}</span></div>`;
                        }
                        if (ctx.invPlayerEffects) ctx.invPlayerEffects.textContent = `🌙 Лунный туман ${txt}`;
                    } else {
                        if (ctx.activeEffectsHud && !ctx.activeEffectsHud.classList.contains('hidden')) {
                            ctx.activeEffectsHud.classList.add('hidden');
                            ctx.activeEffectsHud.innerHTML = '';
                        }
                        if (ctx.invPlayerEffects) ctx.invPlayerEffects.textContent = '';
                    }
                };
                ctx.brewModal = document.getElementById('brew-modal');
                ctx.potionActiveUntil = 0;
                ctx.potionNextSoundAt = 0;
                ctx.potionButtGroup = new ctx.THREE.Group();
                ctx.potionButtGroup.visible = false;
                ctx.camera.add(ctx.potionButtGroup);
                if (!ctx.camera.parent) ctx.scene.add(ctx.camera);
                ctx.potionButtGeo = new ctx.THREE.SphereGeometry(0.115, 14, 10);
                ctx.potionEffectElapsed = 0;
                ctx.potionSound1Url = '/sounds/sound1.mp3';
                ctx.playPotionEffectSound = () => {
                    if (Math.random() < 0.35) {
                        try {
                            const s = new Audio(ctx.potionSound1Url);
                            s.volume = 0.7;
                            s.play().catch(() => {});
                        } catch (_) {}
                    } else if (typeof ctx.playRandomShakeAudio === 'function') {
                        ctx.playRandomShakeAudio();
                    }
                };
                ctx.getPotionFrustum = (dist) => {
                    const halfH = Math.tan(((ctx.camera.fov || 72) * Math.PI) / 360) * dist;
                    const aspect = (window.innerWidth || 1) / Math.max(1, window.innerHeight || 1);
                    return { halfW: halfH * aspect, halfH };
                };
                ctx.resetPotionButtFlight = (b) => {
                    const c = b.cfg;
                    const dist = 2.0 + Math.random() * 0.9;
                    const { halfW, halfH } = ctx.getPotionFrustum(dist);
                    const margin = 0.42;
                    const side = Math.floor(Math.random() * 4);
                    if (side === 0) { c.sx = -halfW - margin; c.sy = (Math.random() * 2 - 1) * halfH * 0.85; c.ex = halfW + margin; c.ey = (Math.random() * 2 - 1) * halfH * 0.85; }
                    else if (side === 1) { c.sx = halfW + margin; c.sy = (Math.random() * 2 - 1) * halfH * 0.85; c.ex = -halfW - margin; c.ey = (Math.random() * 2 - 1) * halfH * 0.85; }
                    else if (side === 2) { c.sx = (Math.random() * 2 - 1) * halfW * 0.85; c.sy = -halfH - margin; c.ex = (Math.random() * 2 - 1) * halfW * 0.85; c.ey = halfH + margin; }
                    else { c.sx = (Math.random() * 2 - 1) * halfW * 0.85; c.sy = halfH + margin; c.ex = (Math.random() * 2 - 1) * halfW * 0.85; c.ey = -halfH - margin; }
                    c.z = -dist;
                    c.s = 0.24 + Math.random() * 0.30;
                    c.rx = (Math.random() - 0.5) * 0.5;
                    c.ry = (Math.random() - 0.5) * 0.9;
                    c.rz = (Math.random() - 0.5) * 0.7;
                    c.dur = 7.5 + Math.random() * 4.5;
                    c.waveAmp = 0.14 + Math.random() * 0.18;
                    c.waveFreq = 1.4 + Math.random() * 1.2;
                };
                ctx.potionButts = [0.6, 2.2, 4.0, 5.8, 7.6].map((startDelay) => {
                    const mat = new ctx.THREE.MeshPhongMaterial({ color: 0xf0c2a0, shininess: 14, specular: 0x1a1a1a, transparent: true, opacity: 0, depthWrite: false });
                    const pair = new ctx.THREE.Group();
                    const left = new ctx.THREE.Mesh(ctx.potionButtGeo, mat);
                    const right = new ctx.THREE.Mesh(ctx.potionButtGeo, mat);
                    left.position.set(0.085, -0.02, 0);
                    right.position.set(-0.085, -0.02, 0);
                    pair.add(left, right);
                    pair.visible = false;
                    ctx.potionButtGroup.add(pair);
                    const b = { pair, left, right, mat, cfg: { startDelay, t: -startDelay, active: false, sx: 0, sy: 0, ex: 0, ey: 0, z: -2.4, s: 0.3, rx: 0, ry: 0, rz: 0, dur: 9, waveAmp: 0.16, waveFreq: 1.8 } };
                    ctx.resetPotionButtFlight(b);
                    return b;
                });
                ctx.potionJitterTime = 0;
                ctx.herbPickupSuppressed = false;
                ctx.potionToastWasShown = false;
                ctx.herbBackpackStorageKey = 'pilaksasa-herb-backpack-v1';
                try {
                    const savedBackpack = JSON.parse(localStorage.getItem(ctx.herbBackpackStorageKey) || 'null');
                    if (savedBackpack) {
                        ctx.herbBackpack.herb = Math.max(0, savedBackpack.herb | 0);
                        ctx.herbBackpack.powder = Math.max(0, savedBackpack.powder | 0);
                    }
                } catch (e) {}
                ctx.updateHerbBackpack = () => {
                    if (ctx.herbCountEl) ctx.herbCountEl.textContent = String(ctx.herbBackpack.herb);
                    if (ctx.powderCountEl) ctx.powderCountEl.textContent = String(ctx.herbBackpack.powder);
                    const inventoryGrid = document.getElementById('inv-grid');
                    if (inventoryGrid) {
                        const powderLabel = Array.from(inventoryGrid.querySelectorAll('button')).find((button) => button.dataset.itemId === 'white_powder')?.querySelector('span');
                        if (powderLabel) powderLabel.textContent = `${ctx.BLOCK_TYPES.white_powder.name} (${ctx.herbBackpack.powder})`;
                    }
                    const slot = document.getElementById('brew-herb-slot');
                    if (slot) slot.innerHTML = ctx.herbBackpack.ingredientLoaded ? `<span>🌿</span><span>Загружено</span>` : `<span>🌿 ${ctx.herbBackpack.herb}</span><span>Лунная трава</span>`;
                    try { localStorage.setItem(ctx.herbBackpackStorageKey, JSON.stringify({ herb: ctx.herbBackpack.herb, powder: ctx.herbBackpack.powder })); } catch (e) {}
                };
                ctx.grinderModal = document.getElementById('grinder-modal');
                window.playClimaxFinishSound = () => {
                    try {
                        const a = new Audio('/sounds/climax_finish.mp3');
                        a.volume = 0.85;
                        a.play().catch(() => {});
                    } catch (_) {}
                };
                const getProcAudioCtx = () => {
                    const AC = window.AudioContext || window.webkitAudioContext;
                    if (!AC) return null;
                    const ac = window._procSfxAc || (window._procSfxAc = new AC());
                    if (ac.state === 'suspended') ac.resume().catch(() => {});
                    return ac;
                };
                const playBrewBubbleSfx = (volMult = 1) => {
                    try {
                        const ac = getProcAudioCtx();
                        if (!ac || volMult <= 0.01) return;
                        const t = ac.currentTime;
                        const osc = ac.createOscillator();
                        const gain = ac.createGain();
                        const baseF = 240 + Math.random() * 190;
                        osc.type = 'sine';
                        osc.frequency.setValueAtTime(baseF, t);
                        osc.frequency.exponentialRampToValueAtTime(baseF * 1.65, t + 0.09);
                        gain.gain.setValueAtTime(0.06 * volMult, t);
                        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
                        osc.connect(gain);
                        gain.connect(ac.destination);
                        osc.start(t);
                        osc.stop(t + 0.12);
                    } catch (_) {}
                };
                const playGrinderWorkSfx = (volMult = 1) => {
                    try {
                        const ac = getProcAudioCtx();
                        if (!ac || volMult <= 0.01) return;
                        const t = ac.currentTime;
                        const osc = ac.createOscillator();
                        const gain = ac.createGain();
                        osc.type = 'triangle';
                        osc.frequency.setValueAtTime(110 + Math.random() * 45, t);
                        osc.frequency.exponentialRampToValueAtTime(62, t + 0.11);
                        gain.gain.setValueAtTime(0.075 * volMult, t);
                        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
                        osc.connect(gain);
                        gain.connect(ac.destination);
                        osc.start(t);
                        osc.stop(t + 0.14);
                    } catch (_) {}
                };
                ctx.setupProcessorMachine = (cfg) => {
                    const st = { inputCount: 0, outputCount: 0, progress: 0, durationMs: cfg.durationMs, lastTick: 0, timer: null, sfxAt: 0, blockPos: null };
                    const updateProg = () => {
                        const fill = document.getElementById(cfg.fillId);
                        const status = document.getElementById(cfg.statusId);
                        const pct = st.inputCount > 0 ? Math.min(100, Math.round((st.progress / st.durationMs) * 100)) : 0;
                        if (fill) fill.style.width = `${pct}%`;
                        if (status) status.textContent = st.inputCount > 0 ? `${pct}%` : (st.outputCount > 0 ? 'Готово' : '0%');
                    };
                    const ensureTicker = () => {
                        if (st.timer) return;
                        st.lastTick = performance.now();
                        st.timer = setInterval(() => {
                            const now = performance.now();
                            const dt = Math.min(250, Math.max(0, now - st.lastTick));
                            st.lastTick = now;
                            const maxStack = ctx.MAX_STACK || 64;
                            if (st.inputCount <= 0 || st.outputCount >= maxStack) {
                                st.progress = 0;
                                clearInterval(st.timer);
                                st.timer = null;
                                if (cfg.modalEl && !cfg.modalEl.classList.contains('hidden')) render();
                                return;
                            }
                            st.progress += dt;
                            if (typeof cfg.onTickSfx === 'function' && now - st.sfxAt >= (cfg.sfxIntervalMs || 420)) {
                                st.sfxAt = now;
                                let volMult = 1;
                                if (st.blockPos && ctx.player && ctx.player.pos) {
                                    const d = Math.hypot(
                                        ctx.player.pos.x - st.blockPos.x,
                                        ctx.player.pos.y - st.blockPos.y,
                                        ctx.player.pos.z - st.blockPos.z
                                    );
                                    volMult = d <= 10 ? Math.max(0, 1 - d / 10) : 0;
                                }
                                if (volMult > 0.01) cfg.onTickSfx(volMult);
                            }
                            let finishedOne = false;
                            while (st.progress >= st.durationMs && st.inputCount > 0 && st.outputCount < maxStack) {
                                st.progress -= st.durationMs;
                                st.inputCount--;
                                st.outputCount++;
                                finishedOne = true;
                            }
                            if (st.inputCount <= 0 || st.outputCount >= maxStack) st.progress = 0;
                            if (cfg.modalEl && !cfg.modalEl.classList.contains('hidden')) {
                                if (finishedOne) render();
                                else updateProg();
                            }
                        }, 50);
                    };
                    const render = () => {
                        const inSlot = document.getElementById(cfg.slotInId);
                        const outSlot = document.getElementById(cfg.slotOutId);
                        const invGrid = document.getElementById(cfg.gridId);
                        const inDef = ctx.BLOCK_TYPES[cfg.inputItem];
                        const outDef = ctx.BLOCK_TYPES[cfg.outputItem];
                        if (inSlot && inDef) {
                            inSlot.innerHTML = st.inputCount > 0
                                ? `<img src="${inDef.icon}" alt="${inDef.name}" class="w-9 h-9 rounded-sm pointer-events-none" style="image-rendering:pixelated"><span class="absolute bottom-0.5 right-1 text-[10px] font-bold text-white drop-shadow">${st.inputCount}</span>`
                                : `<span class="text-lg opacity-50 pointer-events-none">${cfg.emptyIcon}</span><span class="text-[9px] text-slate-400 pointer-events-none">${cfg.emptyLabel}</span>`;
                        }
                        if (outSlot && outDef) {
                            outSlot.innerHTML = st.outputCount > 0
                                ? `<img src="${outDef.icon}" alt="${outDef.name}" class="w-9 h-9 rounded-sm pointer-events-none" style="image-rendering:pixelated"><span class="absolute bottom-0.5 right-1 text-[10px] font-bold text-white drop-shadow">${st.outputCount}</span>`
                                : `<span class="text-lg opacity-40 pointer-events-none">${cfg.outEmptyIcon}</span><span class="text-[9px] text-slate-400 pointer-events-none">Пусто</span>`;
                        }
                        updateProg();
                        if (!invGrid) return;
                        invGrid.innerHTML = '';
                        const renderCell = (area, idx) => {
                            const entry = typeof ctx.getSlotEntry === 'function' ? ctx.getSlotEntry(area, idx) : null;
                            const def = entry ? ctx.BLOCK_TYPES[entry.id] : null;
                            const cell = document.createElement('button');
                            cell.type = 'button';
                            cell.className = `hotbar-slot aspect-square w-full rounded-md flex items-center justify-center relative ${entry && entry.id === cfg.inputItem ? 'ring-1 ring-emerald-400/60' : ''}`;
                            if (def) {
                                cell.draggable = true;
                                cell.innerHTML = `<img src="${def.icon}" alt="${def.name}" class="w-5 h-5 rounded-sm pointer-events-none" style="image-rendering:pixelated"><span class="absolute bottom-0 right-0.5 text-[8px] font-bold text-white drop-shadow pointer-events-none">${entry.count}</span>`;
                                cell.addEventListener('dragstart', (ev) => {
                                    ev.dataTransfer?.setData('text/plain', JSON.stringify({ src: 'inv', area, idx }));
                                });
                            }
                            cell.addEventListener('dragover', (ev) => ev.preventDefault());
                            cell.addEventListener('drop', (ev) => {
                                ev.preventDefault();
                                let payload = null;
                                try { payload = JSON.parse(ev.dataTransfer?.getData('text/plain') || 'null'); } catch (_) {}
                                if (!payload) return;
                                const maxStack = ctx.MAX_STACK || 64;
                                if (payload.src === 'proc_out' && st.outputCount > 0) {
                                    const cur = ctx.getSlotEntry(area, idx);
                                    if (!cur) {
                                        const move = Math.min(maxStack, st.outputCount);
                                        ctx.setSlotEntry(area, idx, { id: cfg.outputItem, count: move });
                                        st.outputCount -= move;
                                    } else if (cur.id === cfg.outputItem && cur.count < maxStack) {
                                        const move = Math.min(maxStack - cur.count, st.outputCount);
                                        ctx.setSlotEntry(area, idx, { id: cfg.outputItem, count: cur.count + move });
                                        st.outputCount -= move;
                                    }
                                    ctx.renderHotbar?.(); ctx.renderInvStorage?.(); render();
                                } else if (payload.src === 'proc_in' && st.inputCount > 0) {
                                    const cur = ctx.getSlotEntry(area, idx);
                                    if (!cur) {
                                        const move = Math.min(maxStack, st.inputCount);
                                        ctx.setSlotEntry(area, idx, { id: cfg.inputItem, count: move });
                                        st.inputCount -= move;
                                    } else if (cur.id === cfg.inputItem && cur.count < maxStack) {
                                        const move = Math.min(maxStack - cur.count, st.inputCount);
                                        ctx.setSlotEntry(area, idx, { id: cfg.inputItem, count: cur.count + move });
                                        st.inputCount -= move;
                                    }
                                    ctx.renderHotbar?.(); ctx.renderInvStorage?.(); render();
                                } else if (payload.src === 'inv') {
                                    const from = ctx.getSlotEntry(payload.area, payload.idx);
                                    const to = ctx.getSlotEntry(area, idx);
                                    if (!from) return;
                                    if (!to) {
                                        ctx.setSlotEntry(area, idx, from);
                                        ctx.setSlotEntry(payload.area, payload.idx, null);
                                    } else if (to.id === from.id && to.count < maxStack) {
                                        const add = Math.min(maxStack - to.count, from.count);
                                        ctx.setSlotEntry(area, idx, { id: to.id, count: to.count + add });
                                        ctx.setSlotEntry(payload.area, payload.idx, from.count - add > 0 ? { id: from.id, count: from.count - add } : null);
                                    } else {
                                        ctx.setSlotEntry(area, idx, from);
                                        ctx.setSlotEntry(payload.area, payload.idx, to);
                                    }
                                    ctx.renderHotbar?.(); ctx.renderInvStorage?.(); render();
                                }
                            });
                            let lpTimer = null, lpFired = false;
                            cell.addEventListener('pointerdown', () => {
                                lpFired = false; clearTimeout(lpTimer);
                                lpTimer = setTimeout(() => { lpFired = true; ctx.showInvItemActions?.(cell, area, idx); }, 380);
                            });
                            const clearLP = () => clearTimeout(lpTimer);
                            cell.addEventListener('pointerup', clearLP); cell.addEventListener('pointerleave', clearLP); cell.addEventListener('pointercancel', clearLP);
                            cell.addEventListener('contextmenu', (ev) => { ev.preventDefault(); ctx.showInvItemActions?.(cell, area, idx); });
                            cell.addEventListener('click', (ev) => {
                                ev.stopPropagation();
                                if (lpFired) { lpFired = false; return; }
                                const cur = ctx.getSlotEntry(area, idx);
                                if (cur && cur.id === cfg.inputItem) {
                                    const space = (ctx.MAX_STACK || 64) - st.inputCount;
                                    if (space > 0) {
                                        const move = Math.min(space, cur.count);
                                        st.inputCount += move;
                                        ctx.setSlotEntry(area, idx, cur.count - move > 0 ? { id: cfg.inputItem, count: cur.count - move } : null);
                                        ensureTicker();
                                        ctx.renderHotbar?.(); ctx.renderInvStorage?.(); render();
                                    }
                                }
                            });
                            invGrid.appendChild(cell);
                        };
                        for (let i = 0; i < 9; i++) renderCell('hotbar', i);
                        for (let i = 0; i < 27; i++) renderCell('storage', i);
                    };
                    const inSlot = document.getElementById(cfg.slotInId);
                    const outSlot = document.getElementById(cfg.slotOutId);
                    inSlot?.addEventListener('dragstart', (ev) => { if (st.inputCount > 0) ev.dataTransfer?.setData('text/plain', JSON.stringify({ src: 'proc_in' })); });
                    inSlot?.addEventListener('dragover', (ev) => ev.preventDefault());
                    inSlot?.addEventListener('drop', (ev) => {
                        ev.preventDefault();
                        let payload = null;
                        try { payload = JSON.parse(ev.dataTransfer?.getData('text/plain') || 'null'); } catch (_) {}
                        if (!payload || payload.src !== 'inv') return;
                        const cur = ctx.getSlotEntry(payload.area, payload.idx);
                        if (!cur || cur.id !== cfg.inputItem) { window.showGameToast?.(cfg.wrongItemMsg); return; }
                        const space = (ctx.MAX_STACK || 64) - st.inputCount;
                        if (space <= 0) return;
                        const move = Math.min(space, cur.count);
                        st.inputCount += move;
                        ctx.setSlotEntry(payload.area, payload.idx, cur.count - move > 0 ? { id: cfg.inputItem, count: cur.count - move } : null);
                        ensureTicker();
                        ctx.renderHotbar?.(); ctx.renderInvStorage?.(); render();
                    });
                    inSlot?.addEventListener('click', () => {
                        if (st.inputCount <= 0) return;
                        if (typeof ctx.addItemToInventory === 'function' && ctx.addItemToInventory(cfg.inputItem, st.inputCount)) {
                            st.inputCount = 0; st.progress = 0;
                        } else window.showGameToast?.('В инвентаре нет места.');
                        render();
                    });
                    outSlot?.addEventListener('dragstart', (ev) => { if (st.outputCount > 0) ev.dataTransfer?.setData('text/plain', JSON.stringify({ src: 'proc_out' })); });
                    outSlot?.addEventListener('click', () => {
                        if (st.outputCount <= 0 || typeof ctx.addItemToInventory !== 'function') return;
                        let moved = 0;
                        for (let i = 0; i < st.outputCount; i++) {
                            if (ctx.addItemToInventory(cfg.outputItem, 1)) moved++;
                            else break;
                        }
                        st.outputCount -= moved;
                        if (moved > 0) window.showGameToast?.(cfg.collectMsg(moved));
                        else window.showGameToast?.('В инвентаре нет места.');
                        render();
                    });
                    document.getElementById(cfg.closeBtnId)?.addEventListener('click', () => { cfg.modalEl?.classList.add('hidden'); ctx.hideInvItemActions?.(); });
                    cfg.modalEl?.addEventListener('click', (ev) => { if (ev.target === cfg.modalEl) { cfg.modalEl.classList.add('hidden'); ctx.hideInvItemActions?.(); } });
                    return { state: st, render };
                };

                const brewProc = ctx.setupProcessorMachine({
                    modalEl: ctx.brewModal,
                    closeBtnId: 'btn-close-brew',
                    slotInId: 'brew-herb-slot',
                    slotOutId: 'brew-output-slot',
                    gridId: 'brew-inv-grid',
                    fillId: 'brew-progress-fill',
                    statusId: 'brew-status-text',
                    inputItem: 'ground_herb',
                    outputItem: 'white_powder',
                    durationMs: 10000,
                    sfxIntervalMs: 460,
                    onTickSfx: playBrewBubbleSfx,
                    emptyIcon: '🌿',
                    emptyLabel: 'Молотая',
                    outEmptyIcon: '⬜',
                    wrongItemMsg: 'Сначала перемели Лунную траву в Мельнице!',
                    collectMsg: (n) => `Забрано в инвентарь: ${n}× Белый порошок`
                });
                ctx.brewState = brewProc.state;
                ctx.renderBrewModal = brewProc.render;
                ctx.openBrewingStand = function openBrewingStand(bx, by, bz) {
                    if (!ctx.brewModal) return;
                    if (typeof bx === 'number') ctx.brewState.blockPos = { x: bx, y: by, z: bz };
                    ctx.exitPointerLockSafe();
                    ctx.closeAllModals();
                    ctx.updateHerbBackpack();
                    ctx.renderBrewModal();
                    ctx.brewModal.classList.remove('hidden');
                };

                const grinderProc = ctx.setupProcessorMachine({
                    modalEl: ctx.grinderModal,
                    closeBtnId: 'btn-close-grinder',
                    slotInId: 'grinder-input-slot',
                    slotOutId: 'grinder-output-slot',
                    gridId: 'grinder-inv-grid',
                    fillId: 'grinder-progress-fill',
                    statusId: 'grinder-status-text',
                    inputItem: 'herb_plant',
                    outputItem: 'ground_herb',
                    durationMs: 4000,
                    sfxIntervalMs: 320,
                    onTickSfx: playGrinderWorkSfx,
                    emptyIcon: '🌿',
                    emptyLabel: 'Трава',
                    outEmptyIcon: '🥣',
                    wrongItemMsg: 'В мельницу можно положить только Лунную траву!',
                    collectMsg: (n) => `Забрано в инвентарь: ${n}× Молотая трава`
                });
                ctx.grinderState = grinderProc.state;
                ctx.renderGrinderModal = grinderProc.render;
                ctx.openGrinderModal = function openGrinderModal(bx, by, bz) {
                    if (!ctx.grinderModal) return;
                    if (typeof bx === 'number') ctx.grinderState.blockPos = { x: bx, y: by, z: bz };
                    ctx.exitPointerLockSafe();
                    ctx.closeAllModals();
                    ctx.renderGrinderModal();
                    ctx.grinderModal.classList.remove('hidden');
                };
                ctx.herbPackButton?.addEventListener('click', () => {
                    ctx.drinkWhitePowder();
                });
                ctx.activateWhitePowderEffect = function activateWhitePowderEffect() {
                    ctx.potionActiveUntil = performance.now() + 6 * 60 * 1000;
                    ctx.potionNextSoundAt = performance.now() + 1500;
                    ctx.potionEffectElapsed = 0;
                    for (let i = 0; i < ctx.potionButts.length; i++) {
                        const b = ctx.potionButts[i];
                        b.cfg.t = -b.cfg.startDelay;
                        b.pair.visible = false;
                        b.mat.opacity = 0;
                        ctx.resetPotionButtFlight(b);
                    }
                    ctx.potionToastWasShown = false;
                    ctx.potionButtGroup.visible = true;
                    ctx.potionOverlay?.classList.remove('hidden');
                    document.body.classList.add('potion-active');
                    ctx.playPotionEffectSound();
                    ctx.updateHerbBackpack();
                    window.showGameToast?.('Порошок съеден: эффект лунного тумана на 6 минут.');
                    return true;
                };
                ctx.drinkWhitePowder = function drinkWhitePowder() {
                    if (ctx.herbBackpack.powder > 0) {
                        ctx.herbBackpack.powder--;
                        return ctx.activateWhitePowderEffect();
                    }
                    if (ctx.hotbar && ctx.hotbar[ctx.activeSlot] === 'white_powder' && ctx.hotbarCounts && ctx.hotbarCounts[ctx.activeSlot] > 0) {
                        ctx.hotbarCounts[ctx.activeSlot]--;
                        if (ctx.hotbarCounts[ctx.activeSlot] <= 0) ctx.hotbar[ctx.activeSlot] = null;
                        ctx.renderHotbar?.();
                        return ctx.activateWhitePowderEffect();
                    }
                    window.showGameToast?.('Нет белого порошка — свари его на стойке.');
                    return false;
                }
                window.gameLogTag?.('info', 'ЗЕЛЬЕ', 'Система 3D-эффектов зелья инициализирована', { count: ctx.potionButts.length });
                ctx.updateHerbBackpack();
                if (typeof ctx.THREE.TextureLoader === 'function') {
                    const mcLoader = new ctx.THREE.TextureLoader();
                    const matCache = new Map();
                    const loadMcMat = (file, tint, isAlpha = false) => {
                        const ck = `${file}|${tint || ''}|${isAlpha ? 1 : 0}`;
                        if (matCache.has(ck)) return matCache.get(ck);
                        const tex = mcLoader.load('/textures/block/' + file);
                        if (ctx.THREE.NearestFilter) { tex.magFilter = ctx.THREE.NearestFilter; tex.minFilter = ctx.THREE.NearestFilter; }
                        const opts = { map: tex };
                        if (tint) opts.color = tint;
                        if (isAlpha) { opts.transparent = true; opts.alphaTest = 0.2; }
                        const m = new ctx.THREE.MeshLambertMaterial(opts);
                        matCache.set(ck, m);
                        return m;
                    };
                    const applyMcBlockTex = (key, topFile, sideFile, botFile, tintTop, tintSide, isAlpha = false) => {
                        const def = ctx.BLOCK_TYPES[key];
                        if (!def || !def.materials) return;
                        const sFile = sideFile || topFile;
                        const bFile = botFile || topFile;
                        const topM = loadMcMat(topFile, tintTop, isAlpha);
                        const sideM = loadMcMat(sFile, sideFile ? tintSide : tintTop, isAlpha);
                        const botM = loadMcMat(bFile, botFile ? null : tintTop, isAlpha);
                        def.materials = [sideM, sideM, topM, botM, sideM, sideM];
                        const iconUrl = '/textures/block/' + (sideFile || topFile);
                        def.icon = iconUrl;

                        // Обновляем материалы и иконки у производных полублоков и ступенек
                        const slabDef = ctx.BLOCK_TYPES[`${key}_slab`];
                        const stairsDef = ctx.BLOCK_TYPES[`${key}_stairs`];
                        if (slabDef) slabDef.materials = def.materials;
                        if (stairsDef) stairsDef.materials = def.materials;
                        if (slabDef || stairsDef) {
                            const img = new Image();
                            img.onload = () => {
                                const makeCanvasIcon = (shape) => {
                                    const c = document.createElement('canvas');
                                    c.width = 32;
                                    c.height = 32;
                                    const g = c.getContext('2d');
                                    g.imageSmoothingEnabled = false;
                                    g.save();
                                    g.beginPath();
                                    if (shape === 'slab') {
                                        g.rect(2, 16, 28, 14);
                                    } else {
                                        g.moveTo(2, 16);
                                        g.lineTo(16, 16);
                                        g.lineTo(16, 2);
                                        g.lineTo(30, 2);
                                        g.lineTo(30, 30);
                                        g.lineTo(2, 30);
                                        g.closePath();
                                    }
                                    g.clip();
                                    g.drawImage(img, 2, 2, 28, 28);
                                    if (tintSide || tintTop) {
                                        g.globalCompositeOperation = 'multiply';
                                        g.fillStyle = tintSide || tintTop;
                                        g.fillRect(2, 2, 28, 28);
                                        g.globalCompositeOperation = 'source-over';
                                    }
                                    g.restore();
                                    g.strokeStyle = 'rgba(255,255,255,0.55)';
                                    g.lineWidth = 1.5;
                                    g.stroke();
                                    return c.toDataURL();
                                };
                                if (slabDef) slabDef.icon = makeCanvasIcon('slab');
                                if (stairsDef) stairsDef.icon = makeCanvasIcon('stairs');
                                if (typeof ctx.renderHotbar === 'function') ctx.renderHotbar();
                            };
                            img.src = iconUrl;
                        }
                    };
                    applyMcBlockTex('grass', 'grass_block_top.png', 'grass_block_side.png', 'dirt.png', '#5cb85c');
                    applyMcBlockTex('sakura_grass', 'grass_block_top.png', 'grass_block_side.png', 'dirt.png', '#f472b6', '#f9a8d4');
                    applyMcBlockTex('dirt', 'dirt.png');
                    applyMcBlockTex('stone', 'stone.png');
                    applyMcBlockTex('wood', 'oak_log_top.png', 'oak_log.png', 'oak_log_top.png');
                    applyMcBlockTex('planks', 'oak_planks.png');
                    applyMcBlockTex('leaves', 'oak_leaves.png', 'oak_leaves.png', 'oak_leaves.png', '#4caf50', '#4caf50', true);
                    applyMcBlockTex('sakura_leaves', 'oak_leaves.png', 'oak_leaves.png', 'oak_leaves.png', '#f9a8d4', '#f9a8d4', true);
                    applyMcBlockTex('snow', 'snow.png');
                    applyMcBlockTex('brick', 'bricks.png');
                    applyMcBlockTex('glass', 'glass.png', 'glass.png', 'glass.png', null, null, true);
                    applyMcBlockTex('gold', 'gold_block.png');
                    applyMcBlockTex('diamond', 'diamond_block.png');
                    applyMcBlockTex('obsidian', 'obsidian.png');
                    applyMcBlockTex('lamp', 'glowstone.png');
                    applyMcBlockTex('bookshelf', 'oak_planks.png', 'bookshelf.png', 'oak_planks.png');
                    applyMcBlockTex('door', 'oak_door_top.png', 'oak_door_top.png', 'oak_door_top.png', null, null, true);
                    applyMcBlockTex('bed', 'red_wool.png', 'oak_planks.png', 'oak_planks.png');
                    applyMcBlockTex('torch', 'torch.png', 'torch.png', 'torch.png', null, null, true);
                    applyMcBlockTex('tnt', 'tnt_top.png', 'tnt_side.png', 'tnt_bottom.png');
                    applyMcBlockTex('white_concrete', 'white_concrete.png');
                    applyMcBlockTex('black_concrete', 'black_concrete.png');
                    applyMcBlockTex('bedrock', 'bedrock.png');
                    applyMcBlockTex('gold_ore', 'gold_ore.png');
                    applyMcBlockTex('grow_soil', 'farmland.png', 'dirt.png', 'dirt.png');
                    applyMcBlockTex('wet_grow_soil', 'farmland_moist.png', 'dirt.png', 'dirt.png');
                    applyMcBlockTex('grow_lamp', 'redstone_lamp_on.png', 'redstone_lamp_on.png', 'redstone_lamp_on.png', '#f0abfc', '#f0abfc');
                    applyMcBlockTex('pink', 'pink_concrete.png');
                    applyMcBlockTex('neon_pink', 'pink_concrete.png', 'pink_concrete.png', 'pink_concrete.png', '#f472b6', '#f472b6');
                    applyMcBlockTex('neon_cyan', 'cyan_concrete.png', 'cyan_concrete.png', 'cyan_concrete.png', '#22d3ee', '#22d3ee');
                    applyMcBlockTex('jukebox', 'jukebox_top.png', 'jukebox_side.png', 'jukebox_side.png');
                }
                ctx.activeSlot = 0;

    }
}
