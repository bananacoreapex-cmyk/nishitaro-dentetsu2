'use strict';

/**
 * ==========================================
 * 1. 整数グリッド (gx, gz) 直角グラフ自動生成・経路探索
 * ==========================================
 */
const cityMap = {};
const nodes = [];     // 全マスノード（都市＋ジャンクション＋中間マス）
const railEdges = []; // 線路描画セグメント { a, b, isSea }
const airports = [];  // 国際空港リスト

// 経路探索キー用の安全幅（最大16,383マスまで対応）
const NODE_STRIDE = 16384;
let _cachedGoalDirTargetIdx = -1;
let _cachedGoalDirDistMap = null;

// グリッド全体のワールド中心座標
const WORLD_CENTER_X = ((GRID_BOUNDS.minGx + GRID_BOUNDS.maxGx) * 0.5) * GRID_UNIT;
const WORLD_CENTER_Z = ((GRID_BOUNDS.minGz + GRID_BOUNDS.maxGz) * 0.5) * GRID_UNIT;

function buildWorldGraph() {
    nodes.length = 0;
    railEdges.length = 0;
    airports.length = 0;
    Object.keys(cityMap).forEach(k => delete cityMap[k]);
    _cachedGoalDirTargetIdx = -1;
    _cachedGoalDirDistMap = null;

    const anchorMap = {};
    const coordToNodeIdx = new Map();
    const edgeSet = new Set();

    const coordKey = (gx, gz) => `${gx},${gz}`;

    const addEdge = (u, v, isSea) => {
        if (u === v) return;
        const key = u < v ? `${u}|${v}` : `${v}|${u}`;
        if (edgeSet.has(key)) return;
        edgeSet.add(key);
        nodes[u].neighbors.push(v);
        nodes[v].neighbors.push(u);
        railEdges.push({ a: u, b: v, isSea });
    };

    // 1. 全都市ノードを整数グリッド座標へ登録
    CITIES.forEach((c) => {
        const idx = nodes.length;
        const node = {
            index: idx,
            gx: c.gx,
            gz: c.gz,
            x: c.gx * GRID_UNIT,
            z: c.gz * GRID_UNIT,
            kind: 'city',
            cityId: c.id,
            city: c,
            neighbors: [],
            isSea: false
        };
        nodes.push(node);
        coordToNodeIdx.set(coordKey(c.gx, c.gz), idx);
        cityMap[c.id] = { ...c, x: node.x, z: node.z, nodeIndex: idx };
        anchorMap[c.id] = { gx: c.gx, gz: c.gz, nodeIndex: idx };

        if (c.airport) {
            airports.push({
                cityId: c.id,
                cityName: c.name,
                country: c.country,
                nodeIndex: idx,
                gx: c.gx,
                gz: c.gz,
                x: node.x,
                z: node.z,
                code: c.airport.code,
                name: c.airport.name,
                fare: c.airport.fare
            });
        }
    });

    // 2. 全ジャンクションノードを整数グリッド座標へ登録
    JUNCTIONS.forEach((j) => {
        const key = coordKey(j.gx, j.gz);
        let idx = coordToNodeIdx.get(key);
        if (idx === undefined) {
            idx = nodes.length;
            nodes.push({
                index: idx,
                gx: j.gx,
                gz: j.gz,
                x: j.gx * GRID_UNIT,
                z: j.gz * GRID_UNIT,
                kind: j.kind || 'blue',
                cityId: null,
                city: null,
                neighbors: [],
                isSea: false
            });
            coordToNodeIdx.set(key, idx);
        }
        anchorMap[j.id] = { gx: j.gx, gz: j.gz, nodeIndex: idx };
    });

    // 3. ROUTES に沿って1グリッド刻みの完全等間隔・直角マスを生成
    let kindCounter = 0;
    const kindPattern = [
        'blue', 'yellow', 'blue', 'red', 'blue', 'yellow', 'red', 'blue', 'green', 'yellow', 'blue', 'red'
    ];
    const seenPairs = new Set();

    const stepOrthogonal = (fromGx, fromGz, toGx, toGz, isSea) => {
        let cx = fromGx;
        let cz = fromGz;
        let prevIdx = coordToNodeIdx.get(coordKey(cx, cz));

        const stepX = Math.sign(toGx - cx);
        while (cx !== toGx) {
            cx += stepX;
            const k = coordKey(cx, cz);
            let idx = coordToNodeIdx.get(k);
            if (idx === undefined) {
                idx = nodes.length;
                nodes.push({
                    index: idx,
                    gx: cx,
                    gz: cz,
                    x: cx * GRID_UNIT,
                    z: cz * GRID_UNIT,
                    kind: kindPattern[(kindCounter++) % kindPattern.length],
                    cityId: null,
                    city: null,
                    neighbors: [],
                    isSea: !!isSea
                });
                coordToNodeIdx.set(k, idx);
            }
            addEdge(prevIdx, idx, isSea);
            prevIdx = idx;
        }

        const stepZ = Math.sign(toGz - cz);
        while (cz !== toGz) {
            cz += stepZ;
            const k = coordKey(cx, cz);
            let idx = coordToNodeIdx.get(k);
            if (idx === undefined) {
                idx = nodes.length;
                nodes.push({
                    index: idx,
                    gx: cx,
                    gz: cz,
                    x: cx * GRID_UNIT,
                    z: cz * GRID_UNIT,
                    kind: kindPattern[(kindCounter++) % kindPattern.length],
                    cityId: null,
                    city: null,
                    neighbors: [],
                    isSea: !!isSea
                });
                coordToNodeIdx.set(k, idx);
            }
            addEdge(prevIdx, idx, isSea);
            prevIdx = idx;
        }
    };

    ROUTES.forEach(([idA, idB, isSea]) => {
        const a = anchorMap[idA];
        const b = anchorMap[idB];
        if (!a || !b) {
            console.warn(`[WorldGraph] 未定義ルート端点: ${idA} - ${idB}`);
            return;
        }
        const pairKey = idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;
        if (seenPairs.has(pairKey)) return;
        seenPairs.add(pairKey);

        stepOrthogonal(a.gx, a.gz, b.gx, b.gz, !!isSea);
    });

    console.log(`[WorldGraph] 整数グリッド構築完了: 都市 ${CITIES.length} / ジャンクション ${JUNCTIONS.length} / 総マス数 ${nodes.length} / 線路セグメント ${railEdges.length}`);
}

// BFSによる最短距離マップ算出
function computeDistanceMap(targetNodeIdx) {
    const dist = new Int16Array(nodes.length).fill(-1);
    const queue = [targetNodeIdx];
    dist[targetNodeIdx] = 0;
    let head = 0;
    while (head < queue.length) {
        const u = queue[head++];
        const d = dist[u] + 1;
        const nbrs = nodes[u].neighbors;
        for (let i = 0; i < nbrs.length; i++) {
            const v = nbrs[i];
            if (dist[v] === -1) {
                dist[v] = d;
                queue.push(v);
            }
        }
    }
    return dist;
}

// 進行方向（直前マスへのUターン禁止・行き止まりのみ折り返し可）を考慮した距離マップを逆BFSで構築
function computeDirectionalDistanceMap(targetNodeIdx) {
    const distMap = new Map();
    const targetNode = nodes[targetNodeIdx];
    if (!targetNode) return distMap;

    const queueW = [];
    const queueV = [];
    const queueD = [];

    // 目的地マスにいる状態は、どの向きから来ても残0マス
    const tNbrs = targetNode.neighbors;
    for (let i = 0; i < tNbrs.length; i++) {
        const u = tNbrs[i];
        const key = targetNodeIdx * NODE_STRIDE + u;
        if (!distMap.has(key)) {
            distMap.set(key, 0);
            queueW.push(targetNodeIdx);
            queueV.push(u);
            queueD.push(0);
        }
    }

    let head = 0;
    while (head < queueW.length) {
        const w = queueW[head];
        const v = queueV[head];
        const d = queueD[head];
        head++;

        const vNode = nodes[v];
        if (!vNode) continue;
        const vNbrs = vNode.neighbors;
        const canTurnAround = (vNbrs.length <= 1);
        const nd = d + 1;

        for (let i = 0; i < vNbrs.length; i++) {
            const u = vNbrs[i];
            if (!canTurnAround && u === w) continue;
            const key = v * NODE_STRIDE + u;
            if (!distMap.has(key)) {
                distMap.set(key, nd);
                queueW.push(v);
                queueV.push(u);
                queueD.push(nd);
            }
        }
    }
    return distMap;
}

// プレイヤーの現在マス(nodeIdx)と向き(prevNodeIdx)から目的地までの残りマス数を返す
function getDirectionalGoalDistance(nodeIdx, prevNodeIdx = -1) {
    if (nodeIdx === null || nodeIdx === undefined || nodeIdx < 0) return -1;
    const goalCity = (typeof gameState !== 'undefined' && gameState.goalCityId)
        ? cityMap[gameState.goalCityId]
        : null;
    if (!goalCity) return -1;

    const goalNodeIdx = goalCity.nodeIndex;
    if (nodeIdx === goalNodeIdx) return 0;

    // 向き制限なし（開始直後・ワープ直後など）は無向最短距離と一致
    if (prevNodeIdx === null || prevNodeIdx === undefined || prevNodeIdx < 0) {
        return (gameState.goalDistMap && gameState.goalDistMap[nodeIdx] >= 0)
            ? gameState.goalDistMap[nodeIdx]
            : -1;
    }

    if (_cachedGoalDirTargetIdx !== goalNodeIdx || !_cachedGoalDirDistMap) {
        _cachedGoalDirTargetIdx = goalNodeIdx;
        _cachedGoalDirDistMap = computeDirectionalDistanceMap(goalNodeIdx);
    }

    const key = nodeIdx * NODE_STRIDE + prevNodeIdx;
    if (_cachedGoalDirDistMap.has(key)) {
        return _cachedGoalDirDistMap.get(key);
    }

    // prevNodeIdx が隣接ノードでない場合は通常距離へフォールバック
    return (gameState.goalDistMap && gameState.goalDistMap[nodeIdx] >= 0)
        ? gameState.goalDistMap[nodeIdx]
        : -1;
}

// レイヤーDPによる高速到達経路探索
function findReachablePaths(startIdx, steps, initialPrevIdx) {
    let layer = new Map();
    const startKey = startIdx * NODE_STRIDE + ((initialPrevIdx == null ? -1 : initialPrevIdx) + 1);
    layer.set(startKey, { node: startIdx, parent: null });

    for (let s = 0; s < steps; s++) {
        const nextLayer = new Map();
        for (const [key, chain] of layer.entries()) {
            const curr = chain.node;
            const prev = (key % NODE_STRIDE) - 1;
            const nbrs = nodes[curr].neighbors;
            const canTurnAround = (nbrs.length <= 1);
            for (let i = 0; i < nbrs.length; i++) {
                const nxt = nbrs[i];
                if (!canTurnAround && nxt === prev) continue;
                const nKey = nxt * NODE_STRIDE + (curr + 1);
                if (!nextLayer.has(nKey)) {
                    nextLayer.set(nKey, { node: nxt, parent: chain });
                }
            }
        }
        layer = nextLayer;
        if (layer.size === 0) break;
    }

    const results = new Map();
    for (const chain of layer.values()) {
        if (!results.has(chain.node)) {
            const path = [];
            let cur = chain;
            while (cur) {
                path.push(cur.node);
                cur = cur.parent;
            }
            path.reverse();
            results.set(chain.node, path);
        }
    }
    return results;
}

/**
 * ==========================================
 * 2. Three.js 3Dワールド構築（国別表現・入国ゲート・ミニチュア駅・未来風SL・全84ご当地オブジェクト）
 * ==========================================
 */
let scene, camera, renderer, raycaster;
let goalBeaconGroup = null;
let bonby3D = null;
let airships = [];
let patrolJets = [];
let airportRadars = [];
let volcanoPuffs = [];
let spinningWindmills = [];
let stageSpotlights = [];
let flightJet3D = null;
let choiceRingMeshes = [];
let choiceHitMeshes = [];
let hoveredChoiceNodeIdx = -1;
let propertyFlagGroup = null;
let confettiParticles = [];

// 候補リング用の共有ジオメトリ（使い回しでメモリ消費を抑制）
let sharedChoiceGeos = null;

// 国別環境フォグ＆季節パーティクル
let ambientParticlePoints = null;
let ambientParticleData = [];
let currentEnvThemeId = 'japan';
const targetEnvColor = new THREE.Color(0x040b1d);

// カメラ状態（'follow' | 'wide' | 'overview'）
let cameraMode = 'follow';
let zoomFactor = 1.0;
let cameraOrbitYaw = 0.0;
let cameraOrbitPitch = 0.72;
let cameraTargetPos = new THREE.Vector3(24 * GRID_UNIT, 2, 0 * GRID_UNIT);
let cameraPanOffset = new THREE.Vector3(0, 0, 0);
let cameraShake = 0;

// ドラッグ・クリック・キーボードパン判定
let isPointerDown = false;
let dragMode = null; // 'pan' | 'orbit'
let pointerDownX = 0, pointerDownY = 0;
let lastPointerX = 0, lastPointerY = 0;
let lastAnimTime = 0;
let lastPanAnchorKey = '';
let lastPanCameraMode = cameraMode;
const pressedPanKeys = {
    ArrowUp: false,
    ArrowDown: false,
    ArrowLeft: false,
    ArrowRight: false
};
let isPanShiftHeld = false;

function resetCameraPan() {
    cameraPanOffset.set(0, 0, 0);
}

function getCurrentCameraBaseDist() {
    if (!gameState.running) return 235;
    if (activeFlightState) return 52;
    if (cameraMode === 'overview') return 330;
    return (cameraMode === 'wide') ? 76 : 30;
}

function applyCameraPanDelta(rightDist, forwardDist) {
    const forwardX = -Math.sin(cameraOrbitYaw);
    const forwardZ = -Math.cos(cameraOrbitYaw);
    const rightX = Math.cos(cameraOrbitYaw);
    const rightZ = -Math.sin(cameraOrbitYaw);

    cameraPanOffset.x += rightX * rightDist + forwardX * forwardDist;
    cameraPanOffset.z += rightZ * rightDist + forwardZ * forwardDist;
}

function isBlockingModalOpenForKeys() {
    const ids = [
        'property-modal', 'ec-shop-modal', 'card-modal', 'target-modal',
        'flight-modal', 'settlement-modal', 'cutin-overlay',
        'player-detail-modal', 'gamble-roulette-modal',
        'demo-modal', 'online-lobby-modal'
    ];
    for (let i = 0; i < ids.length; i++) {
        const el = document.getElementById(ids[i]);
        if (el && !el.classList.contains('hidden')) return true;
    }
    return false;
}

// 全7カ国の陸地ポリゴン定義（themeId で COUNTRY_THEMES と連携・ミニマップでも共通利用）
const LAND_POLYGONS = [
    {
        id: 'hokkaido', themeId: 'japan_hokkaido', biome: 'snow',
        pts: [[22.4,-37.6],[35.6,-37.6],[35.8,-26.6],[22.4,-26.6]]
    },
    {
        id: 'honshu', themeId: 'japan', biome: 'japan',
        pts: [
            [18.6,-25.4], [31.5,-25.4], [31.6, 5.4], [28.7, 5.4],
            [28.7, 1.6],  [25.3, 1.6],  [25.3, 5.4], [13.5, 5.5],
            [9.5,  5.5],  [9.4,  9.4],  [-1.4, 9.4], [-1.4, 1.4],
            [-19.5, 1.4], [-19.5,-1.4], [-15.5,-5.5], [-1.5,-5.5],
            [6.5,  -5.5], [6.5,-13.5],  [18.6,-13.5]
        ]
    },
    {
        id: 'shikoku', themeId: 'japan', biome: 'japan',
        pts: [[-11.4, 2.6],[-2.6, 2.6],[-2.6, 9.4],[-11.4, 9.4]]
    },
    {
        id: 'kyushu', themeId: 'japan', biome: 'japan',
        pts: [[-23.4, 2.6],[-12.6, 2.6],[-12.6, 13.4],[-23.4, 13.4]]
    },
    {
        id: 'okinawa', themeId: 'japan_okinawa', biome: 'tropical',
        pts: [[-19.4, 15.6],[-13.6, 15.6],[-13.6, 21.4],[-19.4, 21.4]]
    },
    {
        id: 'korea', themeId: 'korea', biome: 'korea',
        pts: [[-37.5, -9.5],[-26.6, -9.5],[-26.6, 5.4],[-37.5, 5.4]]
    },
    {
        id: 'jeju', themeId: 'korea', biome: 'tropical',
        pts: [[-33.4, 6.8],[-26.6, 6.8],[-26.6, 12.4],[-33.4, 12.4]]
    },
    {
        id: 'taiwan', themeId: 'taiwan', biome: 'tropical',
        pts: [[-33.4, 15.6],[-22.6, 15.6],[-22.6, 26.4],[-33.4, 26.4]]
    },
    {
        id: 'vietnam', themeId: 'vietnam', biome: 'tropical',
        pts: [[-47.5, 19.5],[-34.6, 19.5],[-34.6, 38.4],[-47.5, 38.4]]
    },
    {
        id: 'land_corridor', themeId: 'vietnam', biome: 'tropical',
        pts: [[-52.7, 19.6],[-47.3, 19.6],[-47.3, 22.4],[-52.7, 22.4]]
    },
    {
        id: 'malay_pen', themeId: 'malaysia', biome: 'tropical',
        pts: [[-55.5, 40.6],[-44.6, 40.6],[-44.6, 51.4],[-55.5, 51.4]]
    },
    {
        id: 'singapore', themeId: 'singapore', biome: 'tropical',
        pts: [[-51.4, 52.0],[-44.6, 52.0],[-44.6, 57.4],[-51.4, 57.4]]
    },
    {
        id: 'borneo', themeId: 'malaysia', biome: 'tropical',
        pts: [[-41.4, 40.6],[-30.6, 40.6],[-30.6, 51.4],[-41.4, 51.4]]
    },
    {
        id: 'india', themeId: 'india', biome: 'india',
        pts: [[-70.6, 9.4],[-52.5, 9.4],[-52.5, 37.5],[-70.6, 37.5]]
    }
];

function initThree() {
    const container = document.getElementById('canvas-container');
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040b1d);
    scene.fog = new THREE.FogExp2(0x040b1d, 0.00072);

    camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.5, 2200);
    camera.position.set(24 * GRID_UNIT, 36, 18 * GRID_UNIT);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.className = 'three-canvas';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    raycaster = new THREE.Raycaster();

    const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x111827, 1.15);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xe0f2fe, 1.2);
    dir.position.set(140, 260, 160);
    scene.add(dir);

    const neonAccent = new THREE.PointLight(0x22d3ee, 1.15, 780);
    neonAccent.position.set(WORLD_CENTER_X, 95, WORLD_CENTER_Z);
    scene.add(neonAccent);

    buildCyberOcean();
    buildLandmasses();
    buildCountryDecals();
    build3DRailways();
    buildAllTiles();
    buildBorderGates();
    buildLocalLandmarks();
    buildSFLandmarksAndAirports();
    buildScenicDecor();
    buildAmbientParticles();
    buildAirTraffic();
    buildGoalBeacon();
    buildBonby3D();
    propertyFlagGroup = new THREE.Group();
    scene.add(propertyFlagGroup);

    setupCameraControls(renderer.domElement);
    window.addEventListener('resize', onWindowResize);
}

function onWindowResize() {
    if (!camera || !renderer) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function buildCyberOcean() {
    const oceanGeo = new THREE.PlaneGeometry(1400, 1200);
    const oceanMat = new THREE.MeshStandardMaterial({
        color: 0x041226,
        roughness: 0.45,
        metalness: 0.55
    });
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(WORLD_CENTER_X, LAYER_Y.SEA, WORLD_CENTER_Z);
    scene.add(ocean);

    const gridDivisions = 140;
    const gridSize = gridDivisions * GRID_UNIT * 2;
    const grid = new THREE.GridHelper(gridSize, gridDivisions, 0x0ea5e9, 0x0c2d48);
    grid.position.set(Math.round(WORLD_CENTER_X / GRID_UNIT) * GRID_UNIT, LAYER_Y.SEA + 0.04, Math.round(WORLD_CENTER_Z / GRID_UNIT) * GRID_UNIT);
    scene.add(grid);
}

// 国別テーマカラーを反映した陸地＋海岸線ネオン（韓国は赤青2重ライン）
function createExtrudedLand(lp) {
    const theme = COUNTRY_THEMES[lp.themeId] || COUNTRY_THEMES.japan;
    const scaled = lp.pts.map(([gx, gz]) => [gx * GRID_UNIT, gz * GRID_UNIT]);
    const shape = new THREE.Shape();
    scaled.forEach(([x, z], i) => {
        if (i === 0) shape.moveTo(x, -z);
        else shape.lineTo(x, -z);
    });
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: LAYER_Y.LAND,
        bevelEnabled: true,
        bevelThickness: 0.16,
        bevelSize: 0.35,
        bevelSegments: 1
    });
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.MeshStandardMaterial({
        color: theme.landColor,
        emissive: theme.landEmissive,
        emissiveIntensity: 0.42,
        roughness: 0.82,
        metalness: 0.24
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0;
    scene.add(mesh);

    const linePts = scaled.map(([x, z]) => new THREE.Vector3(x, LAYER_Y.LAND + 0.07, z));
    linePts.push(linePts[0].clone());
    const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
    const lineMat = new THREE.LineBasicMaterial({ color: theme.coastColor, transparent: true, opacity: 0.88 });
    scene.add(new THREE.Line(lineGeo, lineMat));

    if (theme.coastColorAlt) {
        const altPts = scaled.map(([x, z]) => new THREE.Vector3(x, LAYER_Y.LAND + 0.22, z));
        altPts.push(altPts[0].clone());
        const altGeo = new THREE.BufferGeometry().setFromPoints(altPts);
        const altMat = new THREE.LineBasicMaterial({ color: theme.coastColorAlt, transparent: true, opacity: 0.72 });
        scene.add(new THREE.Line(altGeo, altMat));
    }
}

function buildLandmasses() {
    LAND_POLYGONS.forEach(lp => createExtrudedLand(lp));
}

// 地面・海域に平置きする大型国名デカール（引きカメラ・全体俯瞰で一目で判別）
function buildCountryDecals() {
    if (typeof COUNTRY_DECALS === 'undefined') return;
    COUNTRY_DECALS.forEach(d => {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 160;
        const ctx = canvas.getContext('2d');

        ctx.clearRect(0, 0, 512, 160);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.roundRect(10, 10, 492, 140, 26);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = d.color;
        ctx.font = '900 58px "Orbitron", "M PLUS Rounded 1c", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(d.title, 256, 62);

        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 34px "M PLUS Rounded 1c", sans-serif';
        ctx.fillText(d.sub, 256, 118);

        const tex = new THREE.CanvasTexture(canvas);
        const mat = new THREE.MeshBasicMaterial({
            map: tex,
            transparent: true,
            opacity: 0.88,
            depthWrite: false
        });
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h), mat);
        plane.rotation.x = -Math.PI / 2;
        plane.position.set(d.gx * GRID_UNIT, LAYER_Y.SEA + 0.14, d.gz * GRID_UNIT);
        scene.add(plane);
    });
}

// 3D入国ゲート（国境・主要海峡をまたぐ発光ボーダーアーチ）
function buildBorderGates() {
    if (typeof BORDER_GATES === 'undefined') return;
    BORDER_GATES.forEach(bg => {
        const g = new THREE.Group();
        const wx = bg.gx * GRID_UNIT;
        const wz = bg.gz * GRID_UNIT;
        g.position.set(wx, LAYER_Y.RAIL_BASE, wz);
        if (bg.axis === 'x') g.rotation.y = Math.PI / 2;

        const pillarMat = new THREE.MeshStandardMaterial({
            color: 0x0f172a,
            emissive: bg.color,
            emissiveIntensity: 0.65,
            metalness: 0.6,
            roughness: 0.25
        });
        const neonMat = new THREE.MeshBasicMaterial({ color: bg.color });

        [-1.35, 1.35].forEach(px => {
            const p = new THREE.Mesh(new THREE.BoxGeometry(0.32, 3.6, 0.32), pillarMat);
            p.position.set(px, 1.8, 0);
            g.add(p);

            const strip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 3.4, 0.38), neonMat);
            strip.position.set(px, 1.8, 0);
            g.add(strip);
        });

        const beam = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.38, 0.42), pillarMat);
        beam.position.set(0, 3.65, 0);
        g.add(beam);

        const topGlow = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 0.48), neonMat);
        topGlow.position.set(0, 3.9, 0);
        g.add(topGlow);

        const hexStr = '#' + bg.color.toString(16).padStart(6, '0');
        const lbl = createSpriteLabel(bg.label, 'rgba(2,6,23,0.92)', hexStr, '#ffffff', 0.92);
        lbl.position.set(0, 5.1, 0);
        g.add(lbl);

        scene.add(g);
    });
}

// 線路・マスとのクリアランス判定（装飾物の被り防止）
function isClearOfTrack(wx, wz, minDist) {
    const minSq = minDist * minDist;
    for (let i = 0; i < nodes.length; i++) {
        const dx = nodes[i].x - wx;
        const dz = nodes[i].z - wz;
        if (dx * dx + dz * dz < minSq) return false;
    }
    const edgeMinSq = (minDist * 0.8) * (minDist * 0.8);
    for (let i = 0; i < railEdges.length; i++) {
        const a = nodes[railEdges[i].a];
        const b = nodes[railEdges[i].b];
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        const dx = mx - wx;
        const dz = mz - wz;
        if (dx * dx + dz * dz < edgeMinSq) return false;
    }
    return true;
}

// 区画内ランドマーク＆空港施設とのクリアランス判定
function isClearOfLandmarks(wx, wz, minDist = 5.2) {
    const minSq = minDist * minDist;
    const spots = Object.values(LANDMARK_SPOTS);
    for (let i = 0; i < spots.length; i++) {
        const dx = spots[i].gx * GRID_UNIT - wx;
        const dz = spots[i].gz * GRID_UNIT - wz;
        if (dx * dx + dz * dz < minSq) return false;
    }
    const apSpots = Object.values(AIRPORT_FACILITY_SPOTS);
    for (let i = 0; i < apSpots.length; i++) {
        const dx = apSpots[i].gx * GRID_UNIT - wx;
        const dz = apSpots[i].gz * GRID_UNIT - wz;
        if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
}

// ポリゴン内判定（グリッド座標系）
function isPointInPolygon(gx, gz, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i][0], zi = pts[i][1];
        const xj = pts[j][0], zj = pts[j][1];
        const intersect = ((zi > gz) !== (zj > gz)) &&
            (gx < (xj - xi) * (gz - zi) / ((zj - zi) || 1e-6) + xi);
        if (intersect) inside = !inside;
    }
    return inside;
}

/**
 * ==========================================
 * 3D直角線路（国別発光レール＋等間隔枕木／海上鉄橋＋橋脚）
 * ==========================================
 */
function build3DRailways() {
    const landSegs = railEdges.filter(e => !e.isSea);
    const seaSegs = railEdges.filter(e => e.isSea);
    const dummy = new THREE.Object3D();

    // 1. 陸上線路（国別テーマの発光レールで走っている国を直感判別）
    if (landSegs.length > 0) {
        const baseGeo = new THREE.BoxGeometry(0.86, 0.12, 1);
        const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
        const baseInst = new THREE.InstancedMesh(baseGeo, baseMat, landSegs.length);

        const railMatricesByTheme = {};
        const tieMatrices = [];

        landSegs.forEach((e, i) => {
            const a = nodes[e.a], b = nodes[e.b];
            const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
            const mgx = (a.gx + b.gx) * 0.5, mgz = (a.gz + b.gz) * 0.5;
            const dx = b.x - a.x, dz = b.z - a.z;
            const len = Math.hypot(dx, dz) + 0.16;
            const yaw = Math.atan2(dx, dz);

            dummy.position.set(mx, LAYER_Y.RAIL_BASE, mz);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(1, 1, len);
            dummy.updateMatrix();
            baseInst.setMatrixAt(i, dummy.matrix);

            const tId = getCountryByGrid(mgx, mgz);
            if (!railMatricesByTheme[tId]) railMatricesByTheme[tId] = [];

            const nx = Math.cos(yaw) * 0.25;
            const nz = -Math.sin(yaw) * 0.25;
            dummy.position.set(mx + nx, LAYER_Y.RAIL_METAL, mz + nz);
            dummy.scale.set(1, 1, len);
            dummy.updateMatrix();
            railMatricesByTheme[tId].push(dummy.matrix.clone());

            dummy.position.set(mx - nx, LAYER_Y.RAIL_METAL, mz - nz);
            dummy.updateMatrix();
            railMatricesByTheme[tId].push(dummy.matrix.clone());

            const tieCount = 4;
            for (let k = 1; k <= tieCount; k++) {
                const t = k / (tieCount + 1);
                dummy.position.set(a.x + dx * t, LAYER_Y.RAIL_TIE, a.z + dz * t);
                dummy.rotation.set(0, yaw, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                tieMatrices.push(dummy.matrix.clone());
            }
        });

        scene.add(baseInst);

        const railGeo = new THREE.BoxGeometry(0.12, 0.11, 1);
        Object.entries(railMatricesByTheme).forEach(([tId, mats]) => {
            const theme = COUNTRY_THEMES[tId] || COUNTRY_THEMES.japan;
            const railMat = new THREE.MeshStandardMaterial({
                color: theme.railColor,
                emissive: theme.railEmissive,
                emissiveIntensity: 0.85,
                metalness: 0.78,
                roughness: 0.2
            });
            const inst = new THREE.InstancedMesh(railGeo, railMat, mats.length);
            mats.forEach((m, idx) => inst.setMatrixAt(idx, m));
            inst.instanceMatrix.needsUpdate = true;
            scene.add(inst);
        });

        if (tieMatrices.length > 0) {
            const tieGeo = new THREE.BoxGeometry(0.98, 0.08, 0.22);
            const tieMat = new THREE.MeshStandardMaterial({ color: 0x78350f, emissive: 0x451a03, emissiveIntensity: 0.25, roughness: 0.9 });
            const tieInst = new THREE.InstancedMesh(tieGeo, tieMat, tieMatrices.length);
            tieMatrices.forEach((m, idx) => tieInst.setMatrixAt(idx, m));
            tieInst.instanceMatrix.needsUpdate = true;
            scene.add(tieInst);
        }
    }

    // 2. 海上鉄橋（赤いトラス桁＋横梁＋発光レール＋橋脚）
    if (seaSegs.length > 0) {
        const bridgeGeo = new THREE.BoxGeometry(0.90, 0.24, 1);
        const bridgeMat = new THREE.MeshStandardMaterial({
            color: 0xe11d48, emissive: 0x9f1239, emissiveIntensity: 0.55, roughness: 0.4, metalness: 0.5
        });
        const bridgeInst = new THREE.InstancedMesh(bridgeGeo, bridgeMat, seaSegs.length);

        const glowGeo = new THREE.BoxGeometry(0.12, 0.10, 1);
        const glowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
        const glowInst = new THREE.InstancedMesh(glowGeo, glowMat, seaSegs.length * 2);

        const seaTieMatrices = [];
        const pillarMatrices = [];

        seaSegs.forEach((e, i) => {
            const a = nodes[e.a], b = nodes[e.b];
            const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
            const dx = b.x - a.x, dz = b.z - a.z;
            const len = Math.hypot(dx, dz) + 0.18;
            const yaw = Math.atan2(dx, dz);

            dummy.position.set(mx, LAYER_Y.RAIL_BASE + 0.02, mz);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(1, 1, len);
            dummy.updateMatrix();
            bridgeInst.setMatrixAt(i, dummy.matrix);

            const nx = Math.cos(yaw) * 0.26;
            const nz = -Math.sin(yaw) * 0.26;
            dummy.position.set(mx + nx, LAYER_Y.RAIL_METAL + 0.03, mz + nz);
            dummy.scale.set(1, 1, len);
            dummy.updateMatrix();
            glowInst.setMatrixAt(i * 2, dummy.matrix);

            dummy.position.set(mx - nx, LAYER_Y.RAIL_METAL + 0.03, mz - nz);
            dummy.updateMatrix();
            glowInst.setMatrixAt(i * 2 + 1, dummy.matrix);

            const tieCount = 3;
            for (let k = 1; k <= tieCount; k++) {
                const t = k / (tieCount + 1);
                dummy.position.set(a.x + dx * t, LAYER_Y.RAIL_TIE + 0.04, a.z + dz * t);
                dummy.rotation.set(0, yaw, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                seaTieMatrices.push(dummy.matrix.clone());
            }

            dummy.position.set(mx, LAYER_Y.RAIL_BASE * 0.5, mz);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            pillarMatrices.push(dummy.matrix.clone());
        });

        scene.add(bridgeInst);
        scene.add(glowInst);

        if (seaTieMatrices.length > 0) {
            const sTieGeo = new THREE.BoxGeometry(1.06, 0.08, 0.20);
            const sTieMat = new THREE.MeshStandardMaterial({ color: 0xfda4af, emissive: 0xbe123c, emissiveIntensity: 0.35 });
            const sTieInst = new THREE.InstancedMesh(sTieGeo, sTieMat, seaTieMatrices.length);
            seaTieMatrices.forEach((m, idx) => sTieInst.setMatrixAt(idx, m));
            sTieInst.instanceMatrix.needsUpdate = true;
            scene.add(sTieInst);
        }

        if (pillarMatrices.length > 0) {
            const pilGeo = new THREE.CylinderGeometry(0.18, 0.26, LAYER_Y.RAIL_BASE, 8);
            const pilMat = new THREE.MeshStandardMaterial({ color: 0xbe123c, roughness: 0.5 });
            const pilInst = new THREE.InstancedMesh(pilGeo, pilMat, pillarMatrices.length);
            pillarMatrices.forEach((m, idx) => pilInst.setMatrixAt(idx, m));
            pilInst.instanceMatrix.needsUpdate = true;
            scene.add(pilInst);
        }
    }
}

/**
 * ==========================================
 * グリッド区画内・名所＆名産品3Dオブジェクト（全7カ国・84カ所）
 * ==========================================
 */
function lmMat(color, emissive = 0x000000, emissiveIntensity = 0.25, roughness = 0.45, metalness = 0.2) {
    return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness, metalness });
}

function addPalmTree(group, x, z, scale = 1.0) {
    const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14 * scale, 0.22 * scale, 2.4 * scale, 8),
        lmMat(0x92400e, 0x451a03, 0.2)
    );
    trunk.position.set(x, 1.2 * scale, z);
    trunk.rotation.z = 0.14;
    group.add(trunk);

    const leafMat = lmMat(0x22c55e, 0x15803d, 0.3);
    for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.32 * scale, 1.5 * scale, 5), leafMat);
        leaf.position.set(x - 0.15 * scale + Math.cos(ang) * 0.65 * scale, 2.35 * scale, z + Math.sin(ang) * 0.65 * scale);
        leaf.rotation.z = -Math.cos(ang) * 1.1;
        leaf.rotation.x = Math.sin(ang) * 1.1;
        group.add(leaf);
    }
}

function addSteamPuffs(group, x, baseY, z, colorHex = 0xe2e8f0) {
    for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(
            new THREE.SphereGeometry(0.55 + i * 0.2, 10, 10),
            new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.72 })
        );
        puff.position.set(x + (i - 1) * 0.25, baseY + i * 0.85, z);
        group.add(puff);
        volcanoPuffs.push({ mesh: puff, baseY: baseY + i * 0.85, phase: i * 2.1 + x });
    }
}

function buildLocalLandmarks() {
    volcanoPuffs = [];
    spinningWindmills = [];
    stageSpotlights = [];

    const padGeo = new THREE.CylinderGeometry(3.15, 3.45, 0.16, 16);
    const padMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0x1e293b,
        emissiveIntensity: 0.42,
        roughness: 0.7
    });
    const padRingGeo = new THREE.RingGeometry(3.1, 3.4, 24);
    padRingGeo.rotateX(-Math.PI / 2);

    const placeSpot = (spotKey, builder) => {
        const spot = LANDMARK_SPOTS[spotKey];
        if (!spot) return null;
        const wx = spot.gx * GRID_UNIT;
        const wz = spot.gz * GRID_UNIT;
        const baseY = spot.isSea ? (LAYER_Y.SEA + 0.1) : LAYER_Y.LAND;

        if (!spot.isSea) {
            const theme = COUNTRY_THEMES[getCountryByGrid(spot.gx, spot.gz)] || COUNTRY_THEMES.japan;
            const pad = new THREE.Mesh(padGeo, padMat);
            pad.position.set(wx, baseY + 0.08, wz);
            scene.add(pad);

            const ring = new THREE.Mesh(
                padRingGeo,
                new THREE.MeshBasicMaterial({
                    color: theme.coastColor,
                    side: THREE.DoubleSide,
                    transparent: true,
                    opacity: 0.55
                })
            );
            ring.position.set(wx, baseY + 0.18, wz);
            scene.add(ring);
        }

        const g = new THREE.Group();
        g.position.set(wx, spot.isSea ? baseY : (baseY + 0.16), wz);
        g.scale.setScalar(spot.scale || 1.35);
        builder(g);
        scene.add(g);
        return g;
    };

    // =========================================================================
    // 🇯🇵 日本（41カ所）
    // =========================================================================

    // 1. 富良野：ラベンダー畑＆夕張メロン
    placeSpot('furanoLavender', (g) => {
        const soil = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.35, 3.2), lmMat(0x166534, 0x14532d, 0.25));
        soil.position.y = 0.18; g.add(soil);
        const lavMat = lmMat(0xa855f7, 0x7e22ce, 0.55);
        for (let row = -1; row <= 1; row++) {
            const strip = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.55, 0.55), lavMat);
            strip.position.set(0, 0.55, row * 1.0); g.add(strip);
        }
        const melon = new THREE.Mesh(new THREE.SphereGeometry(1.05, 16, 14), lmMat(0x4ade80, 0x15803d, 0.35));
        melon.position.set(0, 1.55, 0); g.add(melon);
        const tStem = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.15, 0.15), lmMat(0x65a30d, 0x3f6212, 0.25));
        tStem.position.set(0, 2.75, 0); g.add(tStem);
        const vStem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.35, 6), lmMat(0x65a30d, 0x3f6212, 0.25));
        vStem.position.set(0, 2.55, 0); g.add(vStem);
    });

    // 2. 札幌：時計台＆雪だるま
    placeSpot('sapporoClock', (g) => {
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 2.2, 2.2), lmMat(0xf8fafc, 0x334155, 0.15));
        body.position.y = 1.1; g.add(body);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.4, 4), lmMat(0xdc2626, 0x7f1d1d, 0.3));
        roof.rotation.y = Math.PI / 4; roof.position.y = 2.9; g.add(roof);
        const tower = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 1.1), lmMat(0xf8fafc, 0x334155, 0.15));
        tower.position.set(0, 3.6, 0); g.add(tower);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.2, 4), lmMat(0xdc2626, 0x7f1d1d, 0.3));
        spire.rotation.y = Math.PI / 4; spire.position.y = 5.4; g.add(spire);
        const dial = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
        dial.position.set(0, 4.1, 0.58); g.add(dial);
        const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 14), lmMat(0xffffff, 0x93c5fd, 0.25));
        s1.position.set(2.3, 0.85, 0.5);
        const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.58, 14, 14), lmMat(0xffffff, 0x93c5fd, 0.25));
        s2.position.set(2.3, 2.05, 0.5);
        const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.5, 10), lmMat(0xef4444, 0x991b1b, 0.3));
        hat.position.set(2.3, 2.75, 0.5);
        g.add(s1, s2, hat);
    });

    // 3. 函館：五稜郭（星型要塞）
    placeSpot('goryokaku', (g) => {
        const star = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.5, 0.65, 5), lmMat(0x10b981, 0x065f46, 0.35));
        star.position.y = 0.32; g.add(star);
        const moat = new THREE.Mesh(new THREE.TorusGeometry(2.7, 0.22, 8, 5), lmMat(0x38bdf8, 0x0284c7, 0.5));
        moat.rotation.x = Math.PI / 2; moat.position.y = 0.2; g.add(moat);
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 4.5, 6), lmMat(0xe2e8f0, 0x38bdf8, 0.35));
        tower.position.set(0, 2.4, 0); g.add(tower);
    });

    // 4. 釧路：巨大タラバガニ
    placeSpot('kushiroCrab', (g) => {
        const red = lmMat(0xef4444, 0xb91c1c, 0.48);
        const shell = new THREE.Mesh(new THREE.SphereGeometry(1.45, 14, 12), red);
        shell.scale.set(1.25, 0.65, 1.0); shell.position.y = 1.05; g.add(shell);
        [-1, 1].forEach(side => {
            for (let i = 0; i < 3; i++) {
                const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 2.1, 6), red);
                leg.position.set(side * 1.9, 0.75, (i - 1) * 0.75);
                leg.rotation.z = side * 0.95; g.add(leg);
            }
            const claw = new THREE.Mesh(new THREE.SphereGeometry(0.62, 10, 10), lmMat(0xf97316, 0xc2410c, 0.45));
            claw.scale.set(1.3, 0.8, 0.8);
            claw.position.set(side * 1.6, 1.85, 1.25); g.add(claw);
            const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
            eye.position.set(side * 0.5, 1.65, 1.15); g.add(eye);
        });
    });

    // 5. 秋田：なまはげ＆きりたんぽ鍋
    placeSpot('akitaNamahage', (g) => {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.25, 1.1, 14), lmMat(0x334155, 0x0f172a, 0.2));
        pot.position.set(-0.9, 0.55, 0.5); g.add(pot);
        const soup = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 0.15, 14), lmMat(0xd97706, 0x92400e, 0.35));
        soup.position.set(-0.9, 1.05, 0.5); g.add(soup);
        [-0.4, 0.1, 0.5].forEach(ox => {
            const tanpo = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.35, 8), lmMat(0xfef3c7, 0xd97706, 0.25));
            tanpo.position.set(-0.9 + ox, 1.55, 0.5); tanpo.rotation.z = ox * 0.5; g.add(tanpo);
        });
        const mask = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 12), lmMat(0xdc2626, 0x991b1b, 0.5));
        mask.position.set(1.2, 2.0, -0.3); g.add(mask);
        [-0.45, 0.45].forEach(hx => {
            const horn = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 8), lmMat(0xfacc15, 0xca8a04, 0.6));
            horn.position.set(1.2 + hx, 3.15, -0.3); g.add(horn);
        });
    });

    // 6. 青森：巨大りんごモニュメント
    placeSpot('aomoriApple', (g) => {
        const apple = new THREE.Mesh(new THREE.SphereGeometry(1.65, 16, 16), lmMat(0xef4444, 0xb91c1c, 0.45));
        apple.position.y = 1.65; g.add(apple);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.95, 6), lmMat(0x78350f, 0x451a03, 0.2));
        stem.position.y = 3.5; g.add(stem);
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.1, 5), lmMat(0x22c55e, 0x15803d, 0.35));
        leaf.position.set(0.55, 3.5, 0); leaf.rotation.z = -0.9; g.add(leaf);
    });

    // 7. 山形：サクランボ＆蔵王の樹氷
    placeSpot('yamagataCherry', (g) => {
        const cMat = lmMat(0xe11d48, 0x9f1239, 0.55);
        [-0.85, 0.85].forEach(cx => {
            const ch = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 14), cMat);
            ch.position.set(cx, 0.95, 0.4); g.add(ch);
            const st = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 6), lmMat(0x22c55e, 0x15803d, 0.3));
            st.position.set(cx * 0.5, 2.45, 0.4); st.rotation.z = cx > 0 ? 0.35 : -0.35; g.add(st);
        });
        const ice = new THREE.Mesh(new THREE.ConeGeometry(1.15, 3.6, 8), lmMat(0xe0f2fe, 0x7dd3fc, 0.5));
        ice.position.set(1.5, 1.8, -1.1); g.add(ice);
    });

    // 8. 仙台：伊達政宗の三日月兜モニュメント
    placeSpot('sendaiDate', (g) => {
        const ped = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 2.2), lmMat(0x475569, 0x1e293b, 0.2));
        ped.position.y = 0.7; g.add(ped);
        const helm = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.65), lmMat(0x0f172a, 0x1e293b, 0.3));
        helm.position.y = 2.0; g.add(helm);
        const moon = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.2, 8, 20, Math.PI * 1.15), lmMat(0xfacc15, 0xca8a04, 0.75));
        moon.position.set(0, 3.35, 0.4); moon.rotation.z = Math.PI * 0.92; g.add(moon);
    });

    // 9. 福島：巨大赤べこ
    placeSpot('fukushimaAkabeko', (g) => {
        const red = lmMat(0xdc2626, 0x991b1b, 0.5);
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.45, 1.35), red);
        body.position.set(0, 1.45, 0); g.add(body);
        const head = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 1.05), red);
        head.position.set(1.9, 1.75, 0); g.add(head);
        [[-1.0,-0.45],[-1.0,0.45],[1.0,-0.45],[1.0,0.45]].forEach(([lx, lz]) => {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.85, 0.35), lmMat(0x1e293b, 0x0f172a, 0.2));
            leg.position.set(lx, 0.42, lz); g.add(leg);
        });
        [-0.6, 0, 0.6].forEach(sx => {
            const spot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
            spot.position.set(sx, 1.65, 0.65); g.add(spot);
        });
    });

    // 10. 盛岡：わんこそば積み上げタワー
    placeSpot('moriokaWanko', (g) => {
        for (let i = 0; i < 7; i++) {
            const bowl = new THREE.Mesh(
                new THREE.CylinderGeometry(0.95, 0.65, 0.52, 14),
                lmMat(i % 2 === 0 ? 0xdc2626 : 0x0f172a, 0x7f1d1d, 0.35)
            );
            bowl.position.set((i % 2 === 0 ? -0.08 : 0.08), 0.3 + i * 0.56, 0);
            g.add(bowl);
        }
        const soba = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 10), lmMat(0xa8a29e, 0x57534e, 0.2));
        soba.scale.set(1, 0.45, 1); soba.position.y = 4.25; g.add(soba);
    });

    // 11. 日光：東照宮・陽明門
    placeSpot('nikkoGate', (g) => {
        const gold = lmMat(0xfacc15, 0xca8a04, 0.65, 0.25, 0.75);
        const white = lmMat(0xf8fafc, 0x94a3b8, 0.2);
        [-1.3, 1.3].forEach(px => {
            const p = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 3.0, 10), white);
            p.position.set(px, 1.5, 0); g.add(p);
        });
        const mid = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 1.4), gold);
        mid.position.y = 2.6; g.add(mid);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.9, 1.4, 4), lmMat(0x1e293b, 0x334155, 0.25));
        roof.rotation.y = Math.PI / 4; roof.position.y = 3.7; g.add(roof);
        const crest = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 0.3), gold);
        crest.position.set(0, 3.55, 0.85); g.add(crest);
    });

    // 12. 宇都宮：巨大ギョーザプレート
    placeSpot('utsunomiyaGyoza', (g) => {
        const plate = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.1, 0.25, 18), lmMat(0x1e293b, 0x334155, 0.25));
        plate.position.y = 0.14; g.add(plate);
        [-0.95, 0, 0.95].forEach(gz => {
            const gyoza = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), lmMat(0xfde68a, 0xd97706, 0.35));
            gyoza.scale.set(1.7, 0.75, 0.6); gyoza.position.set(0, 0.78, gz); g.add(gyoza);
            const sear = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.15, 0.45), lmMat(0x92400e, 0x78350f, 0.3));
            sear.position.set(0, 1.32, gz); g.add(sear);
        });
    });

    // 13. 草津温泉：湯畑（湯気アニメ付き）
    placeSpot('kusatsuOnsen', (g) => {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.55, 2.6), lmMat(0x78350f, 0x451a03, 0.25));
        frame.position.y = 0.28; g.add(frame);
        const water = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.62, 2.1), lmMat(0x2dd4bf, 0x0d9488, 0.65));
        water.position.y = 0.32; g.add(water);
        addSteamPuffs(g, 0, 1.2, 0, 0xf0fdfa);
    });

    // 14. 水戸：納豆わら苞＆梅の木
    placeSpot('mitoNatto', (g) => {
        const wara = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 3.2, 10), lmMat(0xeab308, 0xa16207, 0.35));
        wara.rotation.z = 0.32; wara.position.set(-0.6, 1.55, 0); g.add(wara);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.8, 6), lmMat(0x78350f, 0x451a03, 0.2));
        trunk.position.set(1.3, 0.9, 0); g.add(trunk);
        const ume = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), lmMat(0xf472b6, 0xdb2777, 0.55));
        ume.position.set(1.3, 2.2, 0); g.add(ume);
    });

    // 15. 浅草：雷門の大提灯
    placeSpot('asakusaKaminarimon', (g) => {
        const red = lmMat(0xdc2626, 0x991b1b, 0.55);
        [-1.6, 1.6].forEach(px => {
            const p = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 3.4, 10), red);
            p.position.set(px, 1.7, 0); g.add(p);
        });
        const roof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.65, 1.8), lmMat(0x1e293b, 0x334155, 0.2));
        roof.position.y = 3.7; g.add(roof);
        const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 2.0, 14), lmMat(0xef4444, 0xdc2626, 0.72));
        lantern.position.y = 2.1; g.add(lantern);
        const capB = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.28, 12), lmMat(0x0f172a, 0x0f172a, 0.1));
        capB.position.y = 1.0; g.add(capB);
        const capT = capB.clone(); capT.position.y = 3.2; g.add(capT);
    });

    // 16. 東京：赤白の東京タワー
    placeSpot('tokyoTower', (g) => {
        const segs = [
            { rB: 1.55, rT: 1.05, h: 2.2, y: 1.1, c: 0xef4444 },
            { rB: 1.05, rT: 0.72, h: 2.0, y: 3.2, c: 0xffffff },
            { rB: 0.72, rT: 0.45, h: 2.2, y: 5.3, c: 0xef4444 },
            { rB: 0.45, rT: 0.22, h: 1.8, y: 7.3, c: 0xffffff },
            { rB: 0.16, rT: 0.05, h: 2.2, y: 9.3, c: 0xef4444 }
        ];
        segs.forEach(s => {
            const m = new THREE.Mesh(new THREE.CylinderGeometry(s.rT, s.rB, s.h, 4), lmMat(s.c, s.c, 0.32));
            m.position.y = s.y; m.rotation.y = Math.PI / 4; g.add(m);
        });
        const deck = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 1.75), lmMat(0xf8fafc, 0xfacc15, 0.35));
        deck.position.y = 4.3; g.add(deck);
    });

    // 17. 富士山
    placeSpot('mtFuji', (g) => {
        const base = new THREE.Mesh(new THREE.ConeGeometry(3.4, 6.2, 16), lmMat(0x1d4ed8, 0x0284c7, 0.35));
        base.position.y = 3.1; g.add(base);
        const snow = new THREE.Mesh(new THREE.ConeGeometry(1.45, 2.6, 16), lmMat(0xf8fafc, 0xbae6fd, 0.55));
        snow.position.y = 5.0; g.add(snow);
    });

    // 18. 金沢：兼六園ことじ灯籠
    placeSpot('kanazawaLamp', (g) => {
        const gold = lmMat(0xfacc15, 0xca8a04, 0.7, 0.2, 0.8);
        const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.4, 8), lmMat(0x94a3b8, 0x334155, 0.2));
        legL.position.set(-0.6, 1.2, 0); legL.rotation.z = -0.22;
        const legR = legL.clone(); legR.position.x = 0.6; legR.rotation.z = 0.22;
        const box = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.9, 6), gold);
        box.position.y = 2.7;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(1.4, 0.8, 6), lmMat(0x64748b, 0x334155, 0.2));
        cap.position.y = 3.5;
        g.add(legL, legR, box, cap);
    });

    // 19. 新潟：巨大おにぎり＆日本酒一升瓶
    placeSpot('niigataOnigiri', (g) => {
        const rice = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.9, 3), lmMat(0xf8fafc, 0x94a3b8, 0.25));
        rice.rotation.x = Math.PI / 2; rice.position.set(-0.8, 1.25, 0); g.add(rice);
        const nori = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.95, 1.02), lmMat(0x0f172a, 0x0f172a, 0.1));
        nori.position.set(-0.8, 0.65, 0); g.add(nori);
        const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.58, 2.6, 12), lmMat(0x15803d, 0x065f46, 0.4));
        bottle.position.set(1.25, 1.3, 0); g.add(bottle);
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.35, 1.1, 10), lmMat(0x15803d, 0x065f46, 0.4));
        neck.position.set(1.25, 3.05, 0); g.add(neck);
        const label = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.1, 0.6), lmMat(0xfef3c7, 0xd97706, 0.25));
        label.position.set(1.25, 1.4, 0.25); g.add(label);
    });

    // 20. 福井：恐竜ティラノサウルス
    placeSpot('fukuiDino', (g) => {
        const green = lmMat(0x22c55e, 0x15803d, 0.4);
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.25, 1.15), green);
        body.position.set(0, 1.85, 0); body.rotation.z = 0.22; g.add(body);
        const head = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.95, 0.95), green);
        head.position.set(1.45, 2.85, 0); g.add(head);
        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.4, 6), green);
        tail.rotation.z = Math.PI / 2 + 0.15; tail.position.set(-1.9, 1.65, 0); g.add(tail);
        [-0.38, 0.38].forEach(lz => {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.3, 0.38), green);
            leg.position.set(0.1, 0.65, lz); g.add(leg);
        });
    });

    // 21. 白川郷：合掌造り
    placeSpot('shirakawago', (g) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.2, 2.6), lmMat(0x78350f, 0x451a03, 0.25));
        wall.position.y = 0.6; g.add(wall);
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 2.2, 2.8, 3), lmMat(0xd97706, 0x92400e, 0.3));
        roof.position.y = 2.45; roof.rotation.y = Math.PI / 6; g.add(roof);
        const snow = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.2, 4), lmMat(0xf8fafc, 0xbae6fd, 0.4));
        snow.position.y = 3.3; snow.rotation.y = Math.PI / 4; g.add(snow);
    });

    // 22. 名古屋：金のシャチホコ名古屋城
    placeSpot('nagoyaCastle', (g) => {
        const stone = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.3, 1.5, 4), lmMat(0x64748b, 0x1e293b, 0.2));
        stone.rotation.y = Math.PI / 4; stone.position.y = 0.75; g.add(stone);
        [0, 1, 2].forEach(lv => {
            const w = 2.3 - lv * 0.52;
            const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1.0, w), lmMat(0xf8fafc, 0x334155, 0.15));
            wall.position.y = 2.0 + lv * 1.45; g.add(wall);
            const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.92, 0.75, 4), lmMat(0x10b981, 0x065f46, 0.35));
            roof.rotation.y = Math.PI / 4; roof.position.y = 2.75 + lv * 1.45; g.add(roof);
        });
        const goldMat = lmMat(0xfacc15, 0xeab308, 0.75, 0.2, 0.8);
        [-0.42, 0.42].forEach(sx => {
            const shachi = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.95, 8), goldMat);
            shachi.position.set(sx, 6.2, 0); shachi.rotation.z = sx > 0 ? -0.35 : 0.35; g.add(shachi);
        });
    });

    // 23. 甲府：巨大ぶどう
    placeSpot('kofuGrapes', (g) => {
        const grapeMat = lmMat(0x9333ea, 0x6b21a8, 0.55);
        const pts = [[0,0.8,0],[-0.6,1.6,0.3],[0.6,1.6,0.3],[0,1.6,-0.5],[-0.9,2.4,0],[0.9,2.4,0],[0,2.4,0.6],[0,2.4,-0.6]];
        pts.forEach(([px, py, pz]) => {
            const b = new THREE.Mesh(new THREE.SphereGeometry(0.56, 10, 10), grapeMat);
            b.position.set(px, py, pz); g.add(b);
        });
        const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.3, 5), lmMat(0x4ade80, 0x16a34a, 0.35));
        leaf.position.set(0.4, 3.25, 0); leaf.rotation.z = -0.8; g.add(leaf);
    });

    // 24. 伊勢神宮：木造鳥居
    placeSpot('iseShrine', (g) => {
        const wood = lmMat(0xd6b078, 0x92400e, 0.25);
        [-1.3, 1.3].forEach(px => {
            const p = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 3.8, 10), wood);
            p.position.set(px, 1.9, 0); g.add(p);
        });
        const top = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.35, 0.45), wood);
        top.position.y = 3.85; g.add(top);
        const sub = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 0.32), wood);
        sub.position.y = 3.1; g.add(sub);
    });

    // 25. 静岡：茶畑＆巨大急須
    placeSpot('shizuokaTea', (g) => {
        const teaMat = lmMat(0x22c55e, 0x15803d, 0.4);
        [-1.1, 0, 1.1].forEach(tz => {
            const row = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.6, 0.65), teaMat);
            row.position.set(0, 0.32, tz); g.add(row);
        });
        const pot = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 12), lmMat(0x78350f, 0x451a03, 0.3));
        pot.scale.set(1.15, 0.85, 1.15); pot.position.y = 1.45; g.add(pot);
        const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 1.1, 8), lmMat(0x78350f, 0x451a03, 0.3));
        spout.position.set(1.25, 1.6, 0); spout.rotation.z = -0.9; g.add(spout);
    });

    // 26. 神戸：神戸ポートタワー
    placeSpot('kobePortTower', (g) => {
        const red = lmMat(0xef4444, 0xb91c1c, 0.55);
        const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.25, 3.4, 12), red);
        bot.position.y = 1.7; g.add(bot);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 0.55, 3.4, 12), red);
        top.position.y = 5.1; g.add(top);
        const obs = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.25, 0.75, 14), lmMat(0xf8fafc, 0x38bdf8, 0.45));
        obs.position.y = 7.0; g.add(obs);
    });

    // 27. 京都：朱色の五重塔
    placeSpot('kyotoPagoda', (g) => {
        for (let i = 0; i < 5; i++) {
            const w = 1.9 - i * 0.22;
            const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.7, w * 0.7), lmMat(0xdc2626, 0x7f1d1d, 0.3));
            body.position.y = 0.35 + i * 1.15; g.add(body);
            const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.95, 0.55, 4), lmMat(0x1e293b, 0x334155, 0.2));
            roof.rotation.y = Math.PI / 4; roof.position.y = 0.95 + i * 1.15; g.add(roof);
        }
        const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.8, 8), lmMat(0xfacc15, 0xca8a04, 0.6));
        finial.position.y = 6.8; g.add(finial);
    });

    // 28. 大阪：通天閣風ネオンタワー
    placeSpot('tsutenkaku', (g) => {
        const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 2.1), lmMat(0x475569, 0x1e293b, 0.2));
        base.position.y = 0.7; g.add(base);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.95, 4.4, 8), lmMat(0xcbd5e1, 0x38bdf8, 0.35));
        shaft.position.y = 3.6; g.add(shaft);
        const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.0, 1.1, 8), lmMat(0xf59e0b, 0xd97706, 0.6));
        deck.position.y = 6.2; g.add(deck);
        const top = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.8, 8), lmMat(0x38bdf8, 0x0284c7, 0.7));
        top.position.y = 7.6; g.add(top);
    });

    // 29. 奈良：大仏
    placeSpot('naraDaibutsu', (g) => {
        const bronze = lmMat(0x10b981, 0x065f46, 0.4, 0.35, 0.7);
        const lotus = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.0, 0.55, 14), lmMat(0xfacc15, 0xca8a04, 0.45));
        lotus.position.y = 0.28; g.add(lotus);
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.45, 2.0, 12), bronze);
        torso.position.y = 1.5; g.add(torso);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.85, 14, 14), bronze);
        head.position.y = 3.1; g.add(head);
        const halo = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.14, 8, 24), lmMat(0xfacc15, 0xeab308, 0.65));
        halo.position.set(0, 2.7, -0.75); g.add(halo);
    });

    // 30. 和歌山：パンダ＆巨大みかん
    placeSpot('wakayamaPanda', (g) => {
        const white = lmMat(0xf8fafc, 0x94a3b8, 0.2);
        const black = lmMat(0x0f172a, 0x0f172a, 0.1);
        const body = new THREE.Mesh(new THREE.SphereGeometry(1.05, 14, 12), white);
        body.position.set(-0.7, 1.05, 0); g.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.82, 14, 12), white);
        head.position.set(-0.7, 2.45, 0); g.add(head);
        [-0.55, 0.55].forEach(ex => {
            const ear = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), black);
            ear.position.set(-0.7 + ex, 3.15, 0); g.add(ear);
        });
        const mikan = new THREE.Mesh(new THREE.SphereGeometry(1.05, 14, 12), lmMat(0xf97316, 0xea580c, 0.55));
        mikan.scale.set(1.15, 0.85, 1.15); mikan.position.set(1.35, 0.9, 0.3); g.add(mikan);
    });

    // 31. 出雲大社：巨大しめ縄
    placeSpot('izumoShrine', (g) => {
        const hall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 2.0), lmMat(0x78350f, 0x451a03, 0.25));
        hall.position.y = 1.0; g.add(hall);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.7, 1.5, 4), lmMat(0x334155, 0x1e293b, 0.25));
        roof.rotation.y = Math.PI / 4; roof.position.y = 2.75; g.add(roof);
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.8, 12), lmMat(0xfacc15, 0xca8a04, 0.45));
        rope.rotation.z = Math.PI / 2; rope.position.set(0, 1.45, 1.18); g.add(rope);
    });

    // 32. 鳥取：砂丘ピラミッド
    placeSpot('tottoriDunes', (g) => {
        const sand = lmMat(0xfde047, 0xca8a04, 0.28);
        const d1 = new THREE.Mesh(new THREE.ConeGeometry(2.4, 1.9, 10), sand);
        d1.position.set(-0.5, 0.95, 0);
        const d2 = new THREE.Mesh(new THREE.ConeGeometry(1.8, 1.35, 10), sand);
        d2.position.set(1.4, 0.68, 0.7);
        g.add(d1, d2);
    });

    // 33. 岡山：桃太郎の巨大桃
    placeSpot('okayamaPeach', (g) => {
        const peach = new THREE.Mesh(new THREE.SphereGeometry(1.55, 16, 14), lmMat(0xf9a8d4, 0xec4899, 0.45));
        peach.position.y = 1.45; g.add(peach);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.1, 14), lmMat(0xf472b6, 0xdb2777, 0.45));
        tip.position.y = 2.95; g.add(tip);
        [-1, 1].forEach(s => {
            const lf = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 5), lmMat(0x22c55e, 0x15803d, 0.35));
            lf.position.set(s * 1.45, 0.65, 0); lf.rotation.z = -s * 1.15; g.add(lf);
        });
    });

    // 34. 広島（瀬戸内海上）：厳島神社の大鳥居
    placeSpot('itsukushima', (g) => {
        const red = lmMat(0xe11d48, 0x9f1239, 0.45);
        const dark = lmMat(0x0f172a, 0x0f172a, 0.1);
        [-1.3, 1.3].forEach(px => {
            const p = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 4.4, 10), red);
            p.position.set(px, 2.2, 0); g.add(p);
            const sub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.4, 8), red);
            sub.position.set(px, 1.2, 0.7); g.add(sub);
            const sub2 = sub.clone(); sub2.position.z = -0.7; g.add(sub2);
        });
        const kasagi = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.45, 0.7), red);
        kasagi.position.y = 4.45; g.add(kasagi);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.22, 0.8), dark);
        cap.position.y = 4.76; g.add(cap);
        const nuki = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.32, 0.4), red);
        nuki.position.y = 3.55; g.add(nuki);
    });

    // 35. 愛媛：道後温泉本館
    placeSpot('dogoOnsen', (g) => {
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, 2.0), lmMat(0x78350f, 0x451a03, 0.25));
        b1.position.y = 0.8; g.add(b1);
        const r1 = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1.0, 4), lmMat(0x1e293b, 0x334155, 0.2));
        r1.rotation.y = Math.PI / 4; r1.position.y = 2.1; g.add(r1);
        const drum = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), lmMat(0xfef3c7, 0xd97706, 0.55));
        drum.position.y = 2.95; g.add(drum);
        const top = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.75, 4), lmMat(0xdc2626, 0x991b1b, 0.4));
        top.rotation.y = Math.PI / 4; top.position.y = 3.85; g.add(top);
    });

    // 36. 香川・高知：讃岐うどん巨大どんぶり
    placeSpot('sanukiUdon', (g) => {
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.1, 1.45, 16), lmMat(0x1e3a8a, 0x1d4ed8, 0.4));
        bowl.position.y = 0.75; g.add(bowl);
        const udon = new THREE.Mesh(new THREE.CylinderGeometry(1.68, 1.68, 0.2, 16), lmMat(0xfef9c3, 0xfde047, 0.3));
        udon.position.y = 1.45; g.add(udon);
        const negi = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), lmMat(0x22c55e, 0x15803d, 0.4));
        negi.scale.set(1.2, 0.45, 1.2); negi.position.set(0, 1.65, 0); g.add(negi);
        [-0.3, 0.3].forEach(cx => {
            const chop = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.8, 6), lmMat(0xf59e0b, 0xb45309, 0.3));
            chop.position.set(cx + 0.5, 2.55, 0); chop.rotation.z = -0.5; g.add(chop);
        });
    });

    // 37. 福岡：福岡タワー（クリスタル三角塔）
    placeSpot('fukuokaTower', (g) => {
        const glass = lmMat(0x38bdf8, 0x0284c7, 0.5, 0.15, 0.8);
        const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 1.35, 7.0, 3), glass);
        tw.position.y = 3.5; g.add(tw);
        const obs = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.6, 3), lmMat(0xfacc15, 0xca8a04, 0.65));
        obs.position.y = 4.7; g.add(obs);
    });

    // 38. 大分：別府地獄めぐり（血の池地獄＆湯気アニメ）
    placeSpot('beppuJigoku', (g) => {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.42, 10, 18), lmMat(0x57534e, 0x292524, 0.25));
        rim.rotation.x = Math.PI / 2; rim.position.y = 0.32; g.add(rim);
        const bloodPool = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.85, 0.25, 16), lmMat(0xe11d48, 0xbe123c, 0.72));
        bloodPool.position.y = 0.22; g.add(bloodPool);
        addSteamPuffs(g, 0, 1.1, 0, 0xfda4af);
    });

    // 39. 長崎：オランダ風車（回転アニメ付き）＆カステラ
    placeSpot('nagasakiWindmill', (g) => {
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.35, 3.8, 10), lmMat(0xf8fafc, 0x94a3b8, 0.2));
        body.position.set(-0.5, 1.9, 0); g.add(body);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.1, 10), lmMat(0x2563eb, 0x1d4ed8, 0.45));
        cap.position.set(-0.5, 4.35, 0); g.add(cap);
        const hub = new THREE.Group();
        hub.position.set(-0.5, 3.4, 1.05);
        for (let i = 0; i < 4; i++) {
            const blade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.2, 0.08), lmMat(0xf59e0b, 0xb45309, 0.35));
            blade.rotation.z = (i * Math.PI) / 2;
            blade.position.set(Math.sin(i * Math.PI / 2) * 1.0, Math.cos(i * Math.PI / 2) * 1.0, 0);
            hub.add(blade);
        }
        g.add(hub);
        spinningWindmills.push(hub);
        const castella = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 1.0), lmMat(0xfde047, 0xca8a04, 0.35));
        castella.position.set(1.5, 0.4, 0.6); g.add(castella);
        const crust = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.16, 1.02), lmMat(0x78350f, 0x451a03, 0.25));
        crust.position.set(1.5, 0.85, 0.6); g.add(crust);
    });

    // 40. 鹿児島：桜島（火山＆噴煙）
    placeSpot('sakurajima', (g) => {
        const mtn = new THREE.Mesh(new THREE.ConeGeometry(3.1, 4.4, 12), lmMat(0x44403c, 0x292524, 0.3));
        mtn.position.y = 2.2; g.add(mtn);
        const lava = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.15, 0.4, 10), new THREE.MeshBasicMaterial({ color: 0xf97316 }));
        lava.position.y = 4.25; g.add(lava);
        addSteamPuffs(g, 0, 5.0, 0, 0xe2e8f0);
    });

    // 41. 那覇（沖縄）：首里城＆ヤシの木
    placeSpot('shuriCastle', (g) => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(2.9, 1.7, 1.7), lmMat(0xdc2626, 0x991b1b, 0.45));
        wall.position.y = 0.85; g.add(wall);
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.15, 4), lmMat(0xb91c1c, 0x7f1d1d, 0.35));
        roof.rotation.y = Math.PI / 4; roof.position.y = 2.25; g.add(roof);
        const gold = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.42, 0.2), lmMat(0xfacc15, 0xca8a04, 0.7));
        gold.position.set(0, 1.4, 0.9); g.add(gold);
        addPalmTree(g, 2.0, 0.4, 1.0);
    });

// =========================================================================
    // 🇰🇷 韓国（7カ所）
    // =========================================================================

    // 42. ソウル：Nソウルタワー
    placeSpot('seoulTower', (g) => {
        const hill = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.0, 12), lmMat(0x166534, 0x14532d, 0.3));
        hill.position.y = 1.0; g.add(hill);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.44, 5.6, 12), lmMat(0xf8fafc, 0x94a3b8, 0.25));
        shaft.position.y = 4.4; g.add(shaft);
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.92, 1.2, 14), lmMat(0xec4899, 0xdb2777, 0.65));
        pod.position.y = 6.7; g.add(pod);
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 2.5, 8), lmMat(0xf8fafc, 0x38bdf8, 0.5));
        ant.position.y = 8.5; g.add(ant);
    });

    // 43. 景福宮（キョンボックン）韓屋宮殿
    placeSpot('gyeongbokgung', (g) => {
        const base = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.65, 2.6), lmMat(0xe2e8f0, 0x64748b, 0.2));
        base.position.y = 0.32; g.add(base);
        const hall1 = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.3, 1.9), lmMat(0xdc2626, 0x991b1b, 0.45));
        hall1.position.y = 1.25; g.add(hall1);
        const roof1 = new THREE.Mesh(new THREE.ConeGeometry(2.7, 1.0, 4), lmMat(0x1e3a8a, 0x1d4ed8, 0.45));
        roof1.rotation.y = Math.PI / 4; roof1.position.y = 2.35; g.add(roof1);
        const hall2 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.0, 1.3), lmMat(0x10b981, 0x047857, 0.4));
        hall2.position.y = 3.1; g.add(hall2);
        const roof2 = new THREE.Mesh(new THREE.ConeGeometry(1.9, 0.9, 4), lmMat(0x1e3a8a, 0x1d4ed8, 0.45));
        roof2.rotation.y = Math.PI / 4; roof2.position.y = 4.0; g.add(roof2);
    });

    // 44. 大邱：83タワー
    placeSpot('daegu83', (g) => {
        const col = lmMat(0xc084fc, 0x9333ea, 0.45);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.8, 5.5, 8), col);
        shaft.position.y = 2.75; g.add(shaft);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.0, 1.0, 8), lmMat(0xfacc15, 0xca8a04, 0.55));
        top.position.y = 5.6; g.add(top);
    });

    // 45. 巨大石焼ビビンバ鉢＆キムチ壺
    placeSpot('bibimbapPot', (g) => {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.35, 1.4, 16), lmMat(0x1e293b, 0x0f172a, 0.25));
        pot.position.set(-0.4, 0.72, 0); g.add(pot);
        const toppings = [0xef4444, 0x22c55e, 0xf59e0b, 0xf8fafc];
        toppings.forEach((c, i) => {
            const ang = (i / 4) * Math.PI * 2;
            const m = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), lmMat(c, c, 0.35));
            m.scale.set(1, 0.45, 1);
            m.position.set(-0.4 + Math.cos(ang) * 0.72, 1.48, Math.sin(ang) * 0.72);
            g.add(m);
        });
        const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), lmMat(0xfacc15, 0xeab308, 0.6));
        yolk.position.set(-0.4, 1.65, 0); g.add(yolk);
        const jar = new THREE.Mesh(new THREE.SphereGeometry(0.82, 12, 10), lmMat(0x78350f, 0x451a03, 0.3));
        jar.scale.set(0.95, 1.25, 0.95); jar.position.set(1.75, 0.95, 0.4); g.add(jar);
    });

    // 46. K-POPネオンライブステージ
    placeSpot('kpopStage', (g) => {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.55, 2.6), lmMat(0x1e1b4b, 0x312e81, 0.45));
        deck.position.y = 0.28; g.add(deck);
        const screen = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.22), lmMat(0xec4899, 0xdb2777, 0.75));
        screen.position.set(0, 1.75, -0.95); g.add(screen);
        [-1.65, 1.65].forEach((px, idx) => {
            const truss = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.2, 0.24), lmMat(0x94a3b8, 0x38bdf8, 0.4));
            truss.position.set(px, 1.85, -0.9); g.add(truss);
            const beam = new THREE.Mesh(
                new THREE.ConeGeometry(0.75, 3.5, 10, 1, true),
                new THREE.MeshBasicMaterial({ color: idx === 0 ? 0x38bdf8 : 0xf472b6, transparent: true, opacity: 0.4, side: THREE.DoubleSide })
            );
            beam.position.set(px * 0.6, 2.1, 0.2);
            beam.rotation.z = idx === 0 ? -0.35 : 0.35;
            g.add(beam);
            stageSpotlights.push({ mesh: beam, phase: idx * 3.14 });
        });
    });

    // 47. 釜山沖：広安大橋風ネオン吊り橋
    placeSpot('busanBridge', (g) => {
        const cyan = lmMat(0x38bdf8, 0x0284c7, 0.6);
        [-2.0, 2.0].forEach(px => {
            const p = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.8, 0.45), cyan);
            p.position.set(px, 1.9, 0); g.add(p);
        });
        const deck = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.3, 0.7), lmMat(0xf8fafc, 0x38bdf8, 0.35));
        deck.position.y = 1.4; g.add(deck);
        const arch = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.12, 8, 20, Math.PI), lmMat(0xf472b6, 0xdb2777, 0.6));
        arch.position.set(0, 1.4, 0); g.add(arch);
    });

    // 48. 済州島：トルハルバン＆みかんの木
    placeSpot('jejuDolhareu', (g) => {
        const stone = lmMat(0x64748b, 0x334155, 0.25);
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 2.4, 10), stone);
        body.position.set(-0.7, 1.2, 0); g.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.72, 12, 12), stone);
        head.position.set(-0.7, 2.9, 0); g.add(head);
        const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.96, 0.42, 12), lmMat(0x334155, 0x1e293b, 0.2));
        hat.position.set(-0.7, 3.55, 0); g.add(hat);
        const tree = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 10), lmMat(0x16a34a, 0x15803d, 0.3));
        tree.position.set(1.2, 1.5, 0.2); g.add(tree);
        [[0.7,1.7,1.0],[1.6,1.9,0.8],[1.1,1.2,1.1]].forEach(([ox, oy, oz]) => {
            const org = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), lmMat(0xf97316, 0xea580c, 0.5));
            org.position.set(ox, oy, oz); g.add(org);
        });
    });

    // =========================================================================
    // 🇹🇼 台湾（5カ所）
    // =========================================================================

    // 49. 九份：赤い提灯階段＆小籠包セイロ
    placeSpot('jiufenLantern', (g) => {
        for (let i = 0; i < 4; i++) {
            const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.45, 0.9), lmMat(0x475569, 0x1e293b, 0.2));
            step.position.set(-0.5, 0.22 + i * 0.45, 1.2 - i * 0.75); g.add(step);
            const lant = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), lmMat(0xef4444, 0xdc2626, 0.85));
            lant.position.set(-1.5, 1.25 + i * 0.45, 1.2 - i * 0.75); g.add(lant);
        }
        const steamer = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.95, 14), lmMat(0xd97706, 0x92400e, 0.3));
        steamer.position.set(1.4, 0.5, 0.2); g.add(steamer);
        [[-0.35,0],[0.35,0],[0,0.38],[0,-0.38]].forEach(([bx, bz]) => {
            const bao = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), lmMat(0xfef3c7, 0xd97706, 0.2));
            bao.position.set(1.4 + bx, 1.12, 0.2 + bz); g.add(bao);
        });
    });

    // 50. 台北：台北101
    placeSpot('taipei101', (g) => {
        const jade = lmMat(0x14b8a6, 0x0d9488, 0.45, 0.25, 0.55);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.55, 2.2, 4), jade);
        base.rotation.y = Math.PI / 4; base.position.y = 1.1; g.add(base);
        for (let i = 0; i < 6; i++) {
            const tier = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.82, 1.05, 4), jade);
            tier.rotation.y = Math.PI / 4; tier.position.y = 2.6 + i * 1.02; g.add(tier);
        }
        const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.35, 2.4, 8), lmMat(0x99f6e4, 0x2dd4bf, 0.6));
        spire.position.y = 9.7; g.add(spire);
    });

    // 51. 台中：巨大タピオカミルクティーカップ
    placeSpot('taichungBoba', (g) => {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.82, 2.9, 14), lmMat(0xfde68a, 0xd97706, 0.3));
        cup.position.y = 1.45; g.add(cup);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.2, 0.28, 14), lmMat(0xf8fafc, 0x94a3b8, 0.2));
        lid.position.y = 2.95; g.add(lid);
        const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.85, 10), lmMat(0xf43f5e, 0xbe123c, 0.45));
        straw.position.set(0.25, 3.75, 0); straw.rotation.z = -0.25; g.add(straw);
    });

    // 52. 高雄：龍虎塔
    placeSpot('kaohsiungTwin', (g) => {
        [-1.2, 1.2].forEach((tx, idx) => {
            const col = idx === 0 ? 0xf59e0b : 0xef4444;
            for (let lv = 0; lv < 4; lv++) {
                const body = new THREE.Mesh(new THREE.CylinderGeometry(0.62 - lv * 0.08, 0.68 - lv * 0.08, 0.85, 8), lmMat(col, col, 0.35));
                body.position.set(tx, 0.45 + lv * 1.05, 0); g.add(body);
                const roof = new THREE.Mesh(new THREE.ConeGeometry(0.92 - lv * 0.08, 0.45, 8), lmMat(0x22c55e, 0x15803d, 0.35));
                roof.position.set(tx, 1.0 + lv * 1.05, 0); g.add(roof);
            }
        });
    });

    // 53. 台湾：巨大マンゴーかき氷
    placeSpot('taiwanMango', (g) => {
        const dish = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.2, 0.75, 16), lmMat(0xf8fafc, 0x38bdf8, 0.25));
        dish.position.y = 0.38; g.add(dish);
        const ice = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.4, 14), lmMat(0xfef08a, 0xfacc15, 0.45));
        ice.position.y = 1.85; g.add(ice);
        const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 12), lmMat(0xf97316, 0xea580c, 0.55));
        scoop.position.y = 3.15; g.add(scoop);
    });

    // =========================================================================
    // 🇻🇳 ベトナム（8カ所）
    // =========================================================================

    // 54. ハノイ：ホアンキエム湖の亀の塔
    placeSpot('hanoiTurtle', (g) => {
        const pond = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.2, 16), lmMat(0x0ea5e9, 0x0284c7, 0.4));
        pond.position.y = 0.1; g.add(pond);
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.6, 1.4), lmMat(0xfef3c7, 0xd97706, 0.25));
        base.position.y = 0.9; g.add(base);
        const top = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.2, 4), lmMat(0xd97706, 0x92400e, 0.35));
        top.rotation.y = Math.PI / 4; top.position.y = 2.3; g.add(top);
    });

    // 55. 巨大フォーのどんぶり＆ノンラー（三角笠）
    placeSpot('vietnamPho', (g) => {
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 0.95, 1.3, 16), lmMat(0xf8fafc, 0x94a3b8, 0.2));
        bowl.position.set(-0.5, 0.68, 0); g.add(bowl);
        const broth = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.48, 0.16, 16), lmMat(0xfde68a, 0xd97706, 0.35));
        broth.position.set(-0.5, 1.3, 0); g.add(broth);
        const herb = new THREE.Mesh(new THREE.SphereGeometry(0.52, 8, 8), lmMat(0x22c55e, 0x15803d, 0.45));
        herb.scale.set(1.3, 0.4, 1.3); herb.position.set(-0.5, 1.48, 0); g.add(herb);
        const hat = new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.25, 16), lmMat(0xfef08a, 0xca8a04, 0.35));
        hat.position.set(1.5, 1.2, 0.3); hat.rotation.z = -0.3; g.add(hat);
    });

    // 56. ハイフォン沖：ハロン湾の奇岩群
    placeSpot('halongRocks', (g) => {
        const rockMat = lmMat(0x15803d, 0x065f46, 0.35);
        [
            { x: 0, z: 0, rB: 1.3, rT: 1.6, h: 4.3 },
            { x: 2.1, z: -1.1, rB: 1.0, rT: 1.2, h: 3.3 },
            { x: -1.8, z: 1.4, rB: 1.0, rT: 0.85, h: 3.6 },
            { x: 1.1, z: 1.9, rB: 0.85, rT: 1.0, h: 2.4 }
        ].forEach(rk => {
            const m = new THREE.Mesh(new THREE.CylinderGeometry(rk.rT, rk.rB, rk.h, 7), rockMat);
            m.position.set(rk.x, rk.h * 0.5, rk.z); g.add(m);
        });
    });

    // 57. サパの棚田（ライステラス）
    placeSpot('sapaTerrace', (g) => {
        const greens = [0x15803d, 0x16a34a, 0x22c55e, 0x4ade80, 0x86efac];
        greens.forEach((c, i) => {
            const step = new THREE.Mesh(new THREE.CylinderGeometry(2.5 - i * 0.42, 2.65 - i * 0.42, 0.52, 12), lmMat(c, c, 0.3));
            step.position.y = 0.26 + i * 0.52; g.add(step);
        });
    });

    // 58. ダナン：黄金のドラゴンブリッジアーチ
    placeSpot('danangDragon', (g) => {
        const gold = lmMat(0xfacc15, 0xd97706, 0.65, 0.25, 0.7);
        for (let i = 0; i < 3; i++) {
            const arch = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.24, 10, 18, Math.PI), gold);
            arch.position.set((i - 1) * 1.8, 0.3, 0); g.add(arch);
        }
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 6), lmMat(0xf59e0b, 0xf97316, 0.7));
        head.rotation.z = -Math.PI / 3; head.position.set(2.7, 1.6, 0); g.add(head);
    });

    // 59. ホイアン：カラフルランタン塔
    placeSpot('hoianLantern', (g) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 4.6, 8), lmMat(0x78350f, 0x451a03, 0.25));
        pole.position.y = 2.3; g.add(pole);
        const colors = [0xef4444, 0xfacc15, 0x22c55e, 0x38bdf8, 0xf472b6, 0xa855f7];
        colors.forEach((c, i) => {
            const ang = (i / 6) * Math.PI * 2;
            const r = 1.25;
            const lant = new THREE.Mesh(new THREE.SphereGeometry(0.48, 10, 10), lmMat(c, c, 0.8));
            lant.scale.set(0.85, 1.25, 0.85);
            lant.position.set(Math.cos(ang) * r, 2.2 + (i % 2) * 1.2, Math.sin(ang) * r);
            g.add(lant);
        });
    });

    // 60. ベトナムコーヒー（フィン・ドリッパー＆グラス）
    placeSpot('vietnamCoffee', (g) => {
        const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 1.9, 14), lmMat(0x451a03, 0x78350f, 0.45));
        glass.position.y = 0.95; g.add(glass);
        const milk = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.92, 0.45, 14), lmMat(0xfef3c7, 0xd97706, 0.25));
        milk.position.y = 0.25; g.add(milk);
        const drip = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 1.2, 14), lmMat(0xcbd5e1, 0x38bdf8, 0.3, 0.2, 0.85));
        drip.position.y = 2.5; g.add(drip);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.18, 14), lmMat(0xe2e8f0, 0x38bdf8, 0.3));
        lid.position.y = 3.18; g.add(lid);
    });

    // 61. ホーチミン：ピンク教会＆ヤシの木
    placeSpot('hcmChurch', (g) => {
        const pink = lmMat(0xf472b6, 0xdb2777, 0.45);
        const hall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.3, 2.0), pink);
        hall.position.y = 1.15; g.add(hall);
        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.1, 6), pink);
        spire.position.y = 3.9; g.add(spire);
        addPalmTree(g, -2.0, 0.6, 1.05);
    });

    // =========================================================================
    // 🇲🇾 マレーシア・🇸🇬 シンガポール（9カ所）
    // =========================================================================

    // 62. ペナン：斜張橋モニュメント
    placeSpot('penangBridge', (g) => {
        const white = lmMat(0xf8fafc, 0x38bdf8, 0.35);
        [-1.6, 1.6].forEach(px => {
            const p = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 4.2, 8), white);
            p.position.set(px, 2.1, 0); g.add(p);
        });
        const deck = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.28, 0.7), lmMat(0x94a3b8, 0x334155, 0.2));
        deck.position.y = 1.1; g.add(deck);
    });

    // 63. クアラルンプール：ペトロナスツインタワー
    placeSpot('petronas', (g) => {
        const silver = lmMat(0xe2e8f0, 0x38bdf8, 0.42, 0.2, 0.75);
        [-1.25, 1.25].forEach(tx => {
            const low = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.84, 5.2, 8), silver);
            low.position.set(tx, 2.6, 0); g.add(low);
            const mid = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.64, 2.6, 8), silver);
            mid.position.set(tx, 6.5, 0); g.add(mid);
            const tip = new THREE.Mesh(new THREE.ConeGeometry(0.30, 2.2, 8), lmMat(0xf8fafc, 0x7dd3fc, 0.6));
            tip.position.set(tx, 8.9, 0); g.add(tip);
        });
        const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.38, 0.42), lmMat(0x38bdf8, 0x0284c7, 0.7));
        bridge.position.set(0, 4.4, 0); g.add(bridge);
    });

    // 64. マラッカ：大航海帆船
    placeSpot('malaccaShip', (g) => {
        const hull = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.0, 1.3), lmMat(0x92400e, 0x451a03, 0.25));
        hull.position.y = 0.6; g.add(hull);
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 3.6, 8), lmMat(0x78350f, 0x451a03, 0.2));
        mast.position.y = 2.4; g.add(mast);
        const sail = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.8, 0.12), lmMat(0xf8fafc, 0xfef08a, 0.3));
        sail.position.set(0, 2.8, 0.2); g.add(sail);
    });

    // 65. マレーシア：巨大ドリアン
    placeSpot('malaysiaDurian', (g) => {
        const fruit = new THREE.Mesh(new THREE.IcosahedronGeometry(1.55, 1), lmMat(0x84cc16, 0x4d7c0f, 0.42));
        fruit.scale.set(0.92, 1.25, 0.92); fruit.position.y = 1.85; g.add(fruit);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.85, 6), lmMat(0x78350f, 0x451a03, 0.25));
        stem.position.y = 3.95; g.add(stem);
    });

    // 66. コタキナバル：キナバル山＆巨大ラフレシア
    placeSpot('kinabalu', (g) => {
        const peak = new THREE.Mesh(new THREE.ConeGeometry(2.8, 6.2, 6), lmMat(0x475569, 0x1e293b, 0.25));
        peak.position.y = 3.1; g.add(peak);
        const petalMat = lmMat(0xe11d48, 0x9f1239, 0.55);
        const center = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.42, 12), lmMat(0x7f1d1d, 0x450a0a, 0.4));
        center.position.set(-1.9, 0.3, 1.8); g.add(center);
        for (let i = 0; i < 5; i++) {
            const ang = (i / 5) * Math.PI * 2;
            const petal = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), petalMat);
            petal.scale.set(1.2, 0.35, 1.0);
            petal.position.set(-1.9 + Math.cos(ang) * 0.85, 0.32, 1.8 + Math.sin(ang) * 0.85);
            g.add(petal);
        }
    });

    // 67. ボルネオ島：水上ブルーモスク
    placeSpot('blueMosque', (g) => {
        const white = lmMat(0xf8fafc, 0x94a3b8, 0.25);
        const blue = lmMat(0x0284c7, 0x0369a1, 0.65);
        const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 2.8), white);
        base.position.y = 0.8; g.add(base);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1.35, 16, 12), blue);
        dome.position.y = 2.1; g.add(dome);
        [[-1.6,-1.4],[1.6,-1.4],[-1.6,1.4],[1.6,1.4]].forEach(([mx, mz]) => {
            const min = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 3.6, 8), white);
            min.position.set(mx, 1.8, mz); g.add(min);
            const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 8), blue);
            cap.position.set(mx, 3.9, mz); g.add(cap);
        });
    });

    // 68. ボルネオ島：オランウータンの熱帯樹
    placeSpot('orangutanTree', (g) => {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 4.2, 8), lmMat(0x78350f, 0x451a03, 0.25));
        trunk.position.y = 2.1; g.add(trunk);
        const canopy = new THREE.Mesh(new THREE.SphereGeometry(2.0, 12, 10), lmMat(0x16a34a, 0x15803d, 0.35));
        canopy.scale.set(1.2, 0.75, 1.2); canopy.position.y = 4.4; g.add(canopy);
        const ape = new THREE.Mesh(new THREE.SphereGeometry(0.65, 10, 10), lmMat(0xea580c, 0xc2410c, 0.45));
        ape.position.set(1.15, 2.7, 0.4); g.add(ape);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), lmMat(0xf97316, 0xc2410c, 0.45));
        head.position.set(1.25, 3.45, 0.4); g.add(head);
    });

    // 69. シンガポール：マリーナベイ・サンズ
    placeSpot('marinaBay', (g) => {
        const towerMat = lmMat(0x38bdf8, 0x0284c7, 0.45, 0.25, 0.65);
        [-1.55, 0, 1.55].forEach(tx => {
            const tw = new THREE.Mesh(new THREE.BoxGeometry(0.85, 5.8, 1.35), towerMat);
            tw.position.set(tx, 2.9, 0); g.add(tw);
        });
        const boat = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.6, 1.7), lmMat(0xf8fafc, 0xfacc15, 0.45));
        boat.position.set(0.25, 6.1, 0); g.add(boat);
        const pool = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.16, 1.0), new THREE.MeshBasicMaterial({ color: 0x00f0ff }));
        pool.position.set(0.1, 6.45, 0); g.add(pool);
    });

    // 70. シンガポール：マーライオン（放水アーチ付き）＆スーパーツリー
    placeSpot('merlion', (g) => {
        const white = lmMat(0xf8fafc, 0x94a3b8, 0.3);
        const ped = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 0.8, 12), lmMat(0x334155, 0x1e293b, 0.25));
        ped.position.y = 0.4; g.add(ped);
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.0, 2.8, 10), white);
        body.position.set(-0.3, 2.1, 0); g.add(body);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 12), white);
        head.position.set(-0.2, 3.7, 0); g.add(head);
        const spray = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.14, 8, 20, Math.PI * 0.72), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        spray.position.set(1.4, 2.1, 0); spray.rotation.z = 0.2; g.add(spray);
        const stStem = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.4, 3.4, 8), lmMat(0xec4899, 0xdb2777, 0.6));
        stStem.position.set(-2.0, 1.7, -1.0); g.add(stStem);
        const stTop = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.3, 0.9, 10), lmMat(0xa855f7, 0x7e22ce, 0.65));
        stTop.position.set(-2.0, 3.6, -1.0); g.add(stTop);
    });

    // =========================================================================
    // 🇮🇳 インド（14カ所）
    // =========================================================================

    // 71. ニューデリー：クトゥブ・ミナール塔
    placeSpot('qutbMinar', (g) => {
        const red = lmMat(0xd97706, 0x92400e, 0.35);
        const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.2, 6.8, 12), red);
        tw.position.y = 3.4; g.add(tw);
        [2.2, 4.2, 5.8].forEach(ry => {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95 - ry * 0.06, 0.14, 8, 16), lmMat(0xfef08a, 0xca8a04, 0.4));
            ring.rotation.x = Math.PI / 2; ring.position.y = ry; g.add(ring);
        });
    });

    // 72. アグラ：タージ・マハル
    placeSpot('tajMahal', (g) => {
        const marble = lmMat(0xf8fafc, 0xe2e8f0, 0.35, 0.25, 0.15);
        const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.6, 4.8), marble);
        plinth.position.y = 0.3; g.add(plinth);
        const hall = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.2, 2.9), marble);
        hall.position.y = 1.7; g.add(hall);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(1.35, 16, 14), marble);
        dome.scale.set(1.0, 1.15, 1.0); dome.position.y = 3.4; g.add(dome);
        const finial = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.2, 8), lmMat(0xfacc15, 0xca8a04, 0.7));
        finial.position.y = 5.3; g.add(finial);
        [[-2.0,-2.0],[2.0,-2.0],[-2.0,2.0],[2.0,2.0]].forEach(([mx, mz]) => {
            const min = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 4.2, 10), marble);
            min.position.set(mx, 2.4, mz); g.add(min);
        });
    });

    // 73. ジャイプル：ピンクパレス
    placeSpot('pinkPalace', (g) => {
        const pink = lmMat(0xfb7185, 0xe11d48, 0.38);
        const main = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.0, 1.6), pink);
        main.position.y = 1.5; g.add(main);
        [-1.05, 0, 1.05].forEach(dx => {
            const dm = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), lmMat(0xfda4af, 0xf43f5e, 0.4));
            dm.position.set(dx, 3.2, 0); g.add(dm);
        });
    });

    // 74. インド：黄金のカレー鍋＆ナン
    placeSpot('indiaCurry', (g) => {
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.35, 1.25, 16), lmMat(0xf59e0b, 0xb45309, 0.55, 0.25, 0.75));
        pot.position.set(-0.6, 0.65, 0); g.add(pot);
        const curry = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.16, 16), lmMat(0xea580c, 0xc2410c, 0.65));
        curry.position.set(-0.6, 1.28, 0); g.add(curry);
        const naan = new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.6, 8), lmMat(0xfde68a, 0xd97706, 0.35));
        naan.scale.set(1.0, 1.0, 0.22); naan.position.set(1.45, 1.35, 0.3); naan.rotation.z = -0.35; g.add(naan);
    });

    // 75. ダージリン：茶畑＆チャイポット
    placeSpot('darjeelingTea', (g) => {
        const hill = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.8, 12), lmMat(0x16a34a, 0x15803d, 0.35));
        hill.position.set(-0.5, 0.9, 0); g.add(hill);
        const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 2.1, 12), lmMat(0xfacc15, 0xca8a04, 0.55, 0.25, 0.8));
        pot.position.set(1.3, 1.1, 0.3); g.add(pot);
        const lid = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.75, 12), lmMat(0xfacc15, 0xca8a04, 0.55));
        lid.position.set(1.3, 2.5, 0.3); g.add(lid);
    });

    // 76. インド：装飾パレード象（ガネーシャ風）
    placeSpot('indiaElephant', (g) => {
        const gray = lmMat(0x94a3b8, 0x475569, 0.3);
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.65, 1.55), gray);
        body.position.set(0, 1.7, 0); g.add(body);
        const rug = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.72, 1.68), lmMat(0xe11d48, 0xbe123c, 0.55));
        rug.position.set(0, 1.72, 0); g.add(rug);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 12), gray);
        head.position.set(1.55, 2.25, 0); g.add(head);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 1.6, 8), gray);
        trunk.position.set(2.35, 1.55, 0); trunk.rotation.z = 0.35; g.add(trunk);
        const crown = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.9, 8), lmMat(0xfacc15, 0xca8a04, 0.7));
        crown.position.set(1.55, 3.4, 0); g.add(crown);
        [[-0.85,-0.5],[-0.85,0.5],[0.85,-0.5],[0.85,0.5]].forEach(([lx, lz]) => {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 1.0, 8), gray);
            leg.position.set(lx, 0.5, lz); g.add(leg);
        });
    });

    // 77. ガンジス川：ガート階段＆蓮の花
    placeSpot('gangesGhat', (g) => {
        for (let i = 0; i < 4; i++) {
            const st = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.45, 0.75), lmMat(0xf59e0b, 0xb45309, 0.35));
            st.position.set(0, 0.22 + i * 0.45, -1.2 + i * 0.65); g.add(st);
        }
        const river = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, 1.4), lmMat(0x0ea5e9, 0x0284c7, 0.55));
        river.position.set(0, 0.12, 1.45); g.add(river);
        const lotus = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.65, 8), lmMat(0xf472b6, 0xdb2777, 0.7));
        lotus.rotation.x = Math.PI; lotus.position.set(0, 0.58, 1.45); g.add(lotus);
    });

    // 78. コルカタ：ハウラー橋
    placeSpot('howrahBridge', (g) => {
        const steel = lmMat(0x94a3b8, 0x38bdf8, 0.35);
        [-1.8, 1.8].forEach(px => {
            const tr = new THREE.Mesh(new THREE.ConeGeometry(0.85, 3.5, 4), steel);
            tr.position.set(px, 1.75, 0); g.add(tr);
        });
        const span = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.4, 0.8), steel);
        span.position.y = 1.3; g.add(span);
    });

    // 79. ムンバイ：インド門
    placeSpot('gatewayIndia', (g) => {
        const sand = lmMat(0xf59e0b, 0xb45309, 0.35);
        [-1.3, 1.3].forEach(px => {
            const p = new THREE.Mesh(new THREE.BoxGeometry(1.05, 4.1, 1.4), sand);
            p.position.set(px, 2.05, 0); g.add(p);
        });
        const top = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.3, 1.5), sand);
        top.position.y = 4.55; g.add(top);
    });

    // 80. ボリウッド映画：巨大カチンコ
    placeSpot('bollywoodClapper', (g) => {
        const board = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 0.42), lmMat(0x0f172a, 0x1e293b, 0.25));
        board.position.y = 1.15; g.add(board);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.48, 0.46), lmMat(0xfacc15, 0xca8a04, 0.55));
        stripe.position.set(0, 2.75, 0); stripe.rotation.z = 0.22; g.add(stripe);
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.65, 0), lmMat(0xf43f5e, 0xe11d48, 0.7));
        star.position.set(0, 1.15, 0.45); g.add(star);
    });

    // 81. デリー・中央：白蓮ロータス寺院
    placeSpot('lotusTemple', (g) => {
        const white = lmMat(0xf8fafc, 0xbae6fd, 0.45);
        for (let i = 0; i < 8; i++) {
            const ang = (i / 8) * Math.PI * 2;
            const petal = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.0, 4), white);
            petal.position.set(Math.cos(ang) * 0.95, 1.45, Math.sin(ang) * 0.95);
            petal.rotation.z = -Math.cos(ang) * 0.28;
            petal.rotation.x = Math.sin(ang) * 0.28;
            g.add(petal);
        }
    });

    // 82. ケララ：ハウスボート＆ココナッツ林
    placeSpot('keralaBoat', (g) => {
        const water = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.16, 16), lmMat(0x0284c7, 0x0369a1, 0.45));
        water.position.y = 0.08; g.add(water);
        const hull = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.6, 1.25), lmMat(0x78350f, 0x451a03, 0.25));
        hull.position.set(-0.3, 0.48, 0); g.add(hull);
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.0, 10, 1, false, 0, Math.PI), lmMat(0xd97706, 0x92400e, 0.35));
        roof.rotation.z = Math.PI / 2; roof.rotation.x = Math.PI / 2; roof.position.set(-0.3, 0.85, 0); g.add(roof);
        addPalmTree(g, 1.7, -0.5, 1.1);
    });

    // 83. バンガロール：ISRO宇宙ロケット
    placeSpot('isroRocket', (g) => {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.8, 0.5, 12), lmMat(0x475569, 0x1e293b, 0.2));
        pad.position.y = 0.25; g.add(pad);
        const core = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 5.2, 12), lmMat(0xf8fafc, 0x94a3b8, 0.25));
        core.position.y = 3.1; g.add(core);
        const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 12), lmMat(0xf97316, 0xea580c, 0.55));
        nose.position.y = 6.5; g.add(nose);
        [-0.75, 0.75].forEach(bx => {
            const boost = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 3.4, 10), lmMat(0xf97316, 0xc2410c, 0.45));
            boost.position.set(bx, 2.2, 0); g.add(boost);
        });
    });

    // 84. チェンナイ：南インド寺院（ゴープラム塔）
    placeSpot('chennaiTemple', (g) => {
        const cols = [0xf59e0b, 0xec4899, 0x22c55e, 0x38bdf8];
        cols.forEach((c, i) => {
            const w = 2.7 - i * 0.46;
            const tier = new THREE.Mesh(new THREE.BoxGeometry(w, 0.95, w * 0.75), lmMat(c, c, 0.35));
            tier.position.y = 0.5 + i * 0.95; g.add(tier);
        });
    });

    // 上空大型エリア看板（全体俯瞰・遠景でも国境が一目瞭然）
    const areaLabels = [
        { text: '🇯🇵 北海道',       gx: 29.0,  gz: -39.0, border: '#bae6fd' },
        { text: '🇯🇵 本州・日本',   gx: 14.0,  gz: -16.5, border: '#f9a8d4' },
        { text: '🇯🇵 九州・沖縄',   gx: -18.0, gz: 22.8,  border: '#2dd4bf' },
        { text: '🇰🇷 韓国',         gx: -32.0, gz: -11.5, border: '#60a5fa' },
        { text: '🇹🇼 台湾',         gx: -28.0, gz: 14.2,  border: '#fbbf24' },
        { text: '🇻🇳 ベトナム',     gx: -41.0, gz: 17.8,  border: '#4ade80' },
        { text: '🇲🇾 マレーシア',   gx: -50.0, gz: 39.0,  border: '#facc15' },
        { text: '🇸🇬 シンガポール', gx: -48.0, gz: 59.0,  border: '#f472b6' },
        { text: '🇮🇳 インド',       gx: -61.5, gz: 7.5,   border: '#fb923c' }
    ];
    areaLabels.forEach(a => {
        const sp = createSpriteLabel(a.text, 'rgba(2,6,23,0.85)', a.border, '#f8fafc', 1.9);
        sp.position.set(a.gx * GRID_UNIT, LAYER_Y.LAND + 10.0, a.gz * GRID_UNIT);
        scene.add(sp);
    });
}

/**
 * ==========================================
 * 国別環境パーティクル（雪・桜・ホタル・ネオン・スパイス光粒）
 * ==========================================
 */
function buildAmbientParticles() {
    const count = 150;
    const positions = new Float32Array(count * 3);
    ambientParticleData = [];

    for (let i = 0; i < count; i++) {
        const ox = (Math.random() - 0.5) * 90;
        const oy = 3 + Math.random() * 26;
        const oz = (Math.random() - 0.5) * 90;
        positions[i * 3] = cameraTargetPos.x + ox;
        positions[i * 3 + 1] = oy;
        positions[i * 3 + 2] = cameraTargetPos.z + oz;
        ambientParticleData.push({
            ox, oy, oz,
            speed: 0.04 + Math.random() * 0.06,
            phase: Math.random() * Math.PI * 2
        });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
        color: 0xf9a8d4,
        size: 0.85,
        transparent: true,
        opacity: 0.78,
        depthWrite: false
    });
    ambientParticlePoints = new THREE.Points(geo, mat);
    scene.add(ambientParticlePoints);
}

/**
 * ==========================================
 * 空き区画・外周への自然景観オブジェクト自動配置（線路・名所に完全非干渉）
 * ==========================================
 */
function buildScenicDecor() {
    let seed = 4242;
    const rng = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    };

    const trunkMatrices = [];
    const foliageList = [];
    const hillList = [];
    const dummy = new THREE.Object3D();

    LAND_POLYGONS.forEach(lp => {
        if (lp.id === 'land_corridor') return;
        let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        lp.pts.forEach(([gx, gz]) => {
            if (gx < minX) minX = gx; if (gx > maxX) maxX = gx;
            if (gz < minZ) minZ = gz; if (gz > maxZ) maxZ = gz;
        });

        const areaApprox = (maxX - minX) * (maxZ - minZ);
        const attempts = Math.min(110, Math.max(14, Math.floor(areaApprox * 0.65)));

        for (let i = 0; i < attempts; i++) {
            const gx = minX + rng() * (maxX - minX);
            const gz = minZ + rng() * (maxZ - minZ);
            if (!isPointInPolygon(gx, gz, lp.pts)) continue;

            const wx = gx * GRID_UNIT;
            const wz = gz * GRID_UNIT;
            if (!isClearOfTrack(wx, wz, 2.7)) continue;
            if (!isClearOfLandmarks(wx, wz, 5.2)) continue;

            const rType = rng();
            if (rType < 0.22) {
                const h = 1.6 + rng() * 1.4;
                const rad = 1.15 + rng() * 0.9;
                dummy.position.set(wx, LAYER_Y.LAND + h * 0.5, wz);
                dummy.rotation.set(0, rng() * Math.PI, 0);
                dummy.scale.set(rad, h, rad);
                dummy.updateMatrix();
                const hillCol = lp.biome === 'snow' ? 0x64748b : (lp.biome === 'india' ? 0x9a3412 : 0x1e4d3b);
                hillList.push({ matrix: dummy.matrix.clone(), colorHex: hillCol });
            } else {
                const sc = 0.78 + rng() * 0.48;
                dummy.position.set(wx, LAYER_Y.LAND + 0.62 * sc, wz);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.set(sc, sc, sc);
                dummy.updateMatrix();
                trunkMatrices.push(dummy.matrix.clone());

                dummy.position.set(wx, LAYER_Y.LAND + 1.75 * sc, wz);
                dummy.scale.set(sc, sc * 1.12, sc);
                dummy.updateMatrix();
                let leafCol = 0x16a34a;
                if (lp.biome === 'snow') leafCol = rng() < 0.55 ? 0xe0f2fe : 0x0f766e;
                else if (lp.biome === 'japan') leafCol = rng() < 0.42 ? 0xf9a8d4 : 0x15803d;
                else if (lp.biome === 'korea') leafCol = rng() < 0.35 ? 0xfb923c : 0x16a34a;
                else if (lp.biome === 'tropical') leafCol = rng() < 0.5 ? 0x22c55e : 0x4ade80;
                else if (lp.biome === 'india') leafCol = rng() < 0.4 ? 0x84cc16 : 0x15803d;
                foliageList.push({ matrix: dummy.matrix.clone(), colorHex: leafCol });
            }
        }
    });

    if (trunkMatrices.length > 0) {
        const tGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.3, 6);
        const tMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
        const tInst = new THREE.InstancedMesh(tGeo, tMat, trunkMatrices.length);
        trunkMatrices.forEach((m, i) => tInst.setMatrixAt(i, m));
        tInst.instanceMatrix.needsUpdate = true;
        scene.add(tInst);
    }

    if (foliageList.length > 0) {
        const fGeo = new THREE.ConeGeometry(0.82, 1.75, 7);
        const fMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
        const fInst = new THREE.InstancedMesh(fGeo, fMat, foliageList.length);
        const col = new THREE.Color();
        foliageList.forEach((item, i) => {
            fInst.setMatrixAt(i, item.matrix);
            col.setHex(item.colorHex);
            fInst.setColorAt(i, col);
        });
        fInst.instanceMatrix.needsUpdate = true;
        if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
        scene.add(fInst);
    }

    if (hillList.length > 0) {
        const hGeo = new THREE.ConeGeometry(1.0, 1.0, 7);
        const hMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
        const hInst = new THREE.InstancedMesh(hGeo, hMat, hillList.length);
        const col = new THREE.Color();
        hillList.forEach((item, i) => {
            hInst.setMatrixAt(i, item.matrix);
            col.setHex(item.colorHex);
            hInst.setColorAt(i, col);
        });
        hInst.instanceMatrix.needsUpdate = true;
        if (hInst.instanceColor) hInst.instanceColor.needsUpdate = true;
        scene.add(hInst);
    }

    // 海上に小さな帆船を点在（各海域）
    const seaBoats = [
        [2, -16], [12, 14], [-8, 16], [-23, -10], [-42, 8],
        [-20, 29], [-43, 45], [-60, 44], [-34, 34], [36, -8]
    ];
    seaBoats.forEach(([bgx, bgz]) => {
        const wx = bgx * GRID_UNIT;
        const wz = bgz * GRID_UNIT;
        if (!isClearOfTrack(wx, wz, 4.0)) return;
        const g = new THREE.Group();
        g.position.set(wx, LAYER_Y.SEA + 0.25, wz);
        const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.55, 0.9), lmMat(0xf8fafc, 0x38bdf8, 0.2));
        const sail = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.2, 3), lmMat(0xfef08a, 0xfacc15, 0.35));
        sail.position.y = 1.4;
        g.add(hull, sail);
        scene.add(g);
    });
}

/**
 * ==========================================
 * 通常マス（円盤タイル）＆都市マス（小さい3D駅オブジェクト）生成
 * ==========================================
 */
function buildAllTiles() {
    const regularNodes = [];
    const cityNodes = [];
    nodes.forEach(n => {
        if (n.kind === 'city') cityNodes.push(n);
        else regularNodes.push(n);
    });

    // 1. 通常マス（青・黒・白・オレンジ）は円盤タイルで描画
    if (regularNodes.length > 0) {
        const count = regularNodes.length;
        const baseGeo = new THREE.CylinderGeometry(0.62, 0.68, 0.14, 14);
        const baseMat = new THREE.MeshBasicMaterial({ color: 0x020617 });
        const baseInst = new THREE.InstancedMesh(baseGeo, baseMat, count);

        const rimGeo = new THREE.CylinderGeometry(0.55, 0.57, 0.12, 14);
        const rimMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const rimInst = new THREE.InstancedMesh(rimGeo, rimMat, count);

        const topGeo = new THREE.CylinderGeometry(0.46, 0.48, 0.10, 14);
        const topMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const topInst = new THREE.InstancedMesh(topGeo, topMat, count);

        const dummy = new THREE.Object3D();
        const cRim = new THREE.Color();
        const cTop = new THREE.Color();

        const KIND_COLORS = {
            blue:   0x1d4ed8,
            red:    0x090d16,
            yellow: 0xf8fafc,
            green:  0xea580c
        };

        const RIM_COLORS = {
            blue:   0xffffff,
            red:    0xffffff,
            yellow: 0x38bdf8,
            green:  0xffffff
        };

        regularNodes.forEach((n, i) => {
            dummy.position.set(n.x, LAYER_Y.TILE_BASE, n.z);
            dummy.scale.set(1, 1, 1);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            baseInst.setMatrixAt(i, dummy.matrix);

            dummy.position.set(n.x, LAYER_Y.TILE_RIM, n.z);
            dummy.updateMatrix();
            rimInst.setMatrixAt(i, dummy.matrix);
            cRim.setHex(RIM_COLORS[n.kind] || 0xffffff);
            rimInst.setColorAt(i, cRim);

            dummy.position.set(n.x, LAYER_Y.TILE_TOP, n.z);
            dummy.updateMatrix();
            topInst.setMatrixAt(i, dummy.matrix);
            cTop.setHex(KIND_COLORS[n.kind] || 0x1d4ed8);
            topInst.setColorAt(i, cTop);
        });

        if (rimInst.instanceColor) rimInst.instanceColor.needsUpdate = true;
        if (topInst.instanceColor) topInst.instanceColor.needsUpdate = true;
        scene.add(baseInst);
        scene.add(rimInst);
        scene.add(topInst);
    }

    // 2. 都市マスは「小さい駅オブジェクト（ホーム＋アーチ屋根＋発光ゲート）」を配置
    buildMiniStations(cityNodes);
}

function buildMiniStations(cityNodes) {
    if (!cityNodes || cityNodes.length === 0) return;

    // 駅パーツの共有ジオメトリ＆マテリアル
    const padGeo       = new THREE.BoxGeometry(2.15, 0.14, 2.05);
    const platGeo      = new THREE.BoxGeometry(0.46, 0.24, 1.92);
    const yellowLineGeo= new THREE.BoxGeometry(0.08, 0.03, 1.88);
    const pillarGeo    = new THREE.BoxGeometry(0.11, 1.38, 0.11);
    const roofGeo      = new THREE.CylinderGeometry(1.16, 1.16, 1.98, 12, 1, false, 0, Math.PI);
    roofGeo.rotateZ(Math.PI / 2);
    roofGeo.rotateY(Math.PI / 2);
    const roofCapGeo   = new THREE.BoxGeometry(2.26, 0.12, 2.04);
    const neonTrimGeo  = new THREE.BoxGeometry(2.30, 0.07, 0.10);
    const signBoardGeo = new THREE.BoxGeometry(1.22, 0.24, 0.10);
    const houseGeo     = new THREE.BoxGeometry(0.44, 0.68, 1.10);
    const windowGeo    = new THREE.BoxGeometry(0.46, 0.22, 0.86);

    const padMat       = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.35 });
    const platMat      = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.3 });
    const yellowLineMat= new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const pillarMat    = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.7 });
    const roofMat      = new THREE.MeshStandardMaterial({ color: 0x1e293b, emissive: 0x0f172a, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.6 });
    const houseMat     = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4, metalness: 0.2 });
    const windowMat    = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const accentMatCache = {};
    const getAccentMat = (hex) => {
        if (!accentMatCache[hex]) {
            accentMatCache[hex] = new THREE.MeshBasicMaterial({ color: hex });
        }
        return accentMatCache[hex];
    };

    cityNodes.forEach(n => {
        const g = new THREE.Group();
        g.position.set(n.x, LAYER_Y.TILE_BASE, n.z);

        // 接続路線からホームの向きを自動判定（X方向の接続が多ければ90度回転）
        let countX = 0, countZ = 0;
        n.neighbors.forEach(nbIdx => {
            const nb = nodes[nbIdx];
            if (!nb) return;
            if (Math.abs(nb.gx - n.gx) > Math.abs(nb.gz - n.gz)) countX++;
            else countZ++;
        });
        if (countX > countZ) {
            g.rotation.y = Math.PI / 2;
        }

        const isAirport = !!(n.city && n.city.airport);
        const theme = COUNTRY_THEMES[getCountryByGrid(n.gx, n.gz)] || COUNTRY_THEMES.japan;
        const accentHex = isAirport ? 0xe879f9 : theme.coastColor;
        const accentMat = getAccentMat(accentHex);

        // 駅基礎プレート
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.position.y = 0.04;
        g.add(pad);

        // 左右のホーム（列車通過レーンを中央に確保）
        [-0.82, 0.82].forEach(px => {
            const plat = new THREE.Mesh(platGeo, platMat);
            plat.position.set(px, 0.19, 0);
            g.add(plat);

            // 点字ブロック風の黄色安全ライン
            const line = new THREE.Mesh(yellowLineGeo, yellowLineMat);
            line.position.set(px > 0 ? px - 0.16 : px + 0.16, 0.32, 0);
            g.add(line);
        });

        // 片側ホーム脇の小さな駅舎ボックス＋光る窓
        const house = new THREE.Mesh(houseGeo, houseMat);
        house.position.set(-0.92, 0.62, 0);
        g.add(house);
        const win = new THREE.Mesh(windowGeo, windowMat);
        win.position.set(-0.92, 0.68, 0);
        g.add(win);

        // 4本の屋根支柱
        [[-0.94, -0.78], [0.94, -0.78], [-0.94, 0.78], [0.94, 0.78]].forEach(([px, pz]) => {
            const pil = new THREE.Mesh(pillarGeo, pillarMat);
            pil.position.set(px, 0.96, pz);
            g.add(pil);
        });

        // 未来風アーチ屋根（中央の列車がすっぽり収まる高さ）
        const roofCap = new THREE.Mesh(roofCapGeo, roofMat);
        roofCap.position.y = 1.66;
        g.add(roofCap);

        const arch = new THREE.Mesh(roofGeo, roofMat);
        arch.scale.set(1.0, 0.42, 1.0);
        arch.position.y = 1.70;
        g.add(arch);

        // 前後ゲートのネオン発光ライン＆駅看板バー
        [-0.98, 0.98].forEach(rz => {
            const trim = new THREE.Mesh(neonTrimGeo, accentMat);
            trim.position.set(0, 1.70, rz);
            g.add(trim);

            const sign = new THREE.Mesh(signBoardGeo, isAirport ? accentMat : yellowLineMat);
            sign.position.set(0, 1.94, rz);
            g.add(sign);
        });

        scene.add(g);
    });
}

function createSpriteLabel(text, bgColor = 'rgba(15,23,42,0.88)', borderColor = '#38bdf8', textColor = '#ffffff', sizeMult = 1.0) {
    const canvas = document.createElement('canvas');
    canvas.width = 280;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bgColor;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.roundRect(8, 8, 264, 56, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = textColor;
    ctx.font = 'bold 26px "M PLUS Rounded 1c", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 140, 37);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(5.6 * sizeMult, 1.45 * sizeMult, 1);
    sprite.renderOrder = 25;
    return sprite;
}

function buildSFLandmarksAndAirports() {
    const majorIds = new Set([
        'sapporo','hakodate','aomori','sendai','niigata','tokyo','yokohama','kanazawa','nagoya','kyoto','osaka','hiroshima','takamatsu','fukuoka','nagasaki','kagoshima','naha',
        'seoul','incheon','daejeon','daegu','gwangju','busan','jeju',
        'taipei','hsinchu','taichung','tainan','kaohsiung','hualien',
        'hanoi','haiphong','hue','danang','nhatrang','hochiminh','cantho',
        'penang','kotabharu','kualalumpur','malacca','johorbahru','kotakinabalu','singapore',
        'delhi','jaipur','agra','kolkata','ahmedabad','mumbai','hyderabad','bengaluru','chennai','cochin'
    ]);
    CITIES.forEach(c => {
        if (majorIds.has(c.id)) {
            const theme = COUNTRY_THEMES[getCountryByGrid(c.gx, c.gz)] || COUNTRY_THEMES.japan;
            const lbl = createSpriteLabel(
                c.airport ? `✈ ${c.name}` : c.name,
                c.airport ? 'rgba(88,28,135,0.92)' : 'rgba(15,23,42,0.85)',
                c.airport ? '#f0abfc' : theme.accentHex,
                '#ffffff',
                1.08
            );
            lbl.position.set(c.gx * GRID_UNIT, LAYER_Y.TILE_TOP + 3.15, c.gz * GRID_UNIT);
            scene.add(lbl);
        }
    });

    airportRadars = [];
    airports.forEach(ap => {
        const spot = AIRPORT_FACILITY_SPOTS[ap.cityId];
        const ax = spot ? (spot.gx * GRID_UNIT) : (ap.x + 4.5);
        const az = spot ? (spot.gz * GRID_UNIT) : (ap.z - 4.5);

        const g = new THREE.Group();
        g.position.set(ax, LAYER_Y.LAND + 0.08, az);
        g.scale.setScalar(1.22);

        const runway = new THREE.Mesh(
            new THREE.BoxGeometry(4.2, 0.14, 1.15),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
        );
        g.add(runway);

        const strip = new THREE.Mesh(
            new THREE.BoxGeometry(3.8, 0.16, 0.12),
            new THREE.MeshBasicMaterial({ color: 0x22d3ee })
        );
        g.add(strip);

        const dome = new THREE.Mesh(
            new THREE.SphereGeometry(0.95, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
            new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.5, metalness: 0.6, roughness: 0.2 })
        );
        dome.position.set(0, 0.05, -1.2);
        g.add(dome);

        const tower = new THREE.Mesh(
            new THREE.CylinderGeometry(0.22, 0.32, 2.8, 10),
            new THREE.MeshStandardMaterial({ color: 0xe2e8f0, emissive: 0x38bdf8, emissiveIntensity: 0.25 })
        );
        tower.position.set(1.5, 1.4, -1.1);
        g.add(tower);

        const radar = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 0.18, 0.18),
            new THREE.MeshBasicMaterial({ color: 0xf472b6 })
        );
        radar.position.set(1.5, 2.95, -1.1);
        g.add(radar);
        airportRadars.push(radar);

        scene.add(g);
    });
}

function createJetMesh(colorHex = 0xe0f2fe, accentHex = 0x38bdf8) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.28, 2.2, 10),
        new THREE.MeshStandardMaterial({ color: colorHex, emissive: accentHex, emissiveIntensity: 0.35 })
    );
    body.rotation.x = Math.PI / 2;
    g.add(body);

    const wing = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.08, 0.65),
        new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.5 })
    );
    g.add(wing);

    const tail = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.65, 0.5),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
    );
    tail.position.set(0, 0.35, -0.85);
    g.add(tail);
    return g;
}

function buildAirTraffic() {
    airships = [];
    for (let i = 0; i < 4; i++) {
        const g = new THREE.Group();
        const hull = new THREE.Mesh(
            new THREE.SphereGeometry(1.8, 14, 12),
            new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.6 })
        );
        hull.scale.set(0.7, 0.6, 2.0);
        g.add(hull);
        const ring = new THREE.Mesh(
            new THREE.TorusGeometry(2.1, 0.1, 8, 24),
            new THREE.MeshBasicMaterial({ color: 0xfacc15 })
        );
        ring.rotation.x = Math.PI / 2;
        g.add(ring);
        scene.add(g);
        airships.push({
            mesh: g,
            cx: WORLD_CENTER_X + (i - 1.5) * 48,
            cz: WORLD_CENTER_Z + ((i % 2 === 0 ? -1 : 1) * 42),
            rx: 56 + i * 14,
            rz: 44 + i * 10,
            y: 22 + i * 4,
            speed: 0.12 + i * 0.03,
            phase: i * 1.6
        });
    }

    patrolJets = [];
    for (let i = 0; i < airports.length; i++) {
        const a = airports[i];
        const b = airports[(i + 1) % airports.length];
        const jet = createJetMesh(0xffffff, 0x22d3ee);
        jet.scale.setScalar(1.3);
        scene.add(jet);
        patrolJets.push({ mesh: jet, a, b, t: i / airports.length, speed: 0.03 });
    }

    flightJet3D = createJetMesh(0xfef08a, 0xf472b6);
    flightJet3D.scale.set(1.9, 1.9, 1.9);
    flightJet3D.visible = false;
    scene.add(flightJet3D);
}

function buildGoalBeacon() {
    goalBeaconGroup = new THREE.Group();
    const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.55, 1.4, 28, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.44, side: THREE.DoubleSide })
    );
    beam.position.y = 14;
    goalBeaconGroup.add(beam);

    const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.7, 0.18, 10, 28),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.4;
    goalBeaconGroup.add(ring);

    const star = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.3, 0),
        new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    star.position.y = 8.0;
    goalBeaconGroup.add(star);
    goalBeaconGroup.userData.star = star;

    scene.add(goalBeaconGroup);
}

function buildBonby3D() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.65, 14, 14),
        new THREE.MeshStandardMaterial({ color: 0x9333ea, emissive: 0x7e22ce, emissiveIntensity: 0.7 })
    );
    body.position.y = 0.8;
    g.add(body);

    const head = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 14, 14),
        new THREE.MeshStandardMaterial({ color: 0xfde68a, emissive: 0xca8a04, emissiveIntensity: 0.35 })
    );
    head.position.y = 1.75;
    g.add(head);

    const aura = new THREE.Mesh(
        new THREE.TorusGeometry(0.95, 0.1, 8, 22),
        new THREE.MeshBasicMaterial({ color: 0xc084fc })
    );
    aura.rotation.x = Math.PI / 2;
    aura.position.y = 0.3;
    g.add(aura);

    g.visible = false;
    scene.add(g);
    bonby3D = g;
}

/**
 * ==========================================
 * 未来風 蒸気機関車（サイバーSL）3Dモデル生成
 * ==========================================
 */
function createKart3D(player) {
    const colorInfo = KART_COLORS.find(c => c.id === player.colorId) || KART_COLORS[0];
    const group = new THREE.Group();

    const armorMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: 0x0f172a,
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.75
    });
    const colorMat = new THREE.MeshStandardMaterial({
        color: colorInfo.int,
        emissive: colorInfo.int,
        emissiveIntensity: 0.62,
        roughness: 0.22,
        metalness: 0.55
    });
    const chromeMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.2,
        metalness: 0.88
    });
    const neonMat = new THREE.MeshBasicMaterial({ color: colorInfo.int });
    const cyanGlowMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });

    // 1. 下部シャシー（重厚フレーム＋側面ネオンライン）
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.24, 2.25), armorMat);
    frame.position.set(0, 0.36, 0.02);
    group.add(frame);

    [-0.47, 0.47].forEach(sx => {
        const sideGlow = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 2.15), neonMat);
        sideGlow.position.set(sx, 0.42, 0.02);
        group.add(sideGlow);
    });

    // 2. 先頭カウキャッチャー（未来風の流線形排障器）
    const cowCatcher = new THREE.Mesh(new THREE.ConeGeometry(0.56, 0.65, 4), colorMat);
    cowCatcher.rotation.x = Math.PI / 2;
    cowCatcher.rotation.y = Math.PI / 4;
    cowCatcher.scale.set(1.0, 0.72, 1.0);
    cowCatcher.position.set(0, 0.30, 1.32);
    group.add(cowCatcher);

    // 3. 円筒ボイラー本体＋プレイヤーカラーのエネルギーコイル
    const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 1.48, 16), armorMat);
    boiler.rotation.x = Math.PI / 2;
    boiler.position.set(0, 0.82, 0.36);
    group.add(boiler);

    // ボイラー上のエネルギーコイルリング（3本）
    [0.05, 0.46, 0.86].forEach(rz => {
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.045, 8, 20), neonMat);
        coil.position.set(0, 0.82, rz);
        group.add(coil);
    });

    // 蒸気ドーム（ボイラー中央上部）
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), colorMat);
    dome.scale.set(1.0, 0.85, 1.15);
    dome.position.set(0, 1.24, 0.22);
    group.add(dome);

    // 4. ボイラー前面ノーズ＆大型LEDヘッドライト
    const noseCap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.22, 16), colorMat);
    noseCap.rotation.x = Math.PI / 2;
    noseCap.position.set(0, 0.82, 1.18);
    group.add(noseCap);

    const headlight = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.08, 14), cyanGlowMat);
    headlight.rotation.x = Math.PI / 2;
    headlight.position.set(0, 0.86, 1.30);
    group.add(headlight);

    // 5. 未来風煙突（ファンネル＋発光リム）
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.62, 12), armorMat);
    chimney.position.set(0, 1.42, 0.82);
    group.add(chimney);

    const chimneyRim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.035, 8, 16), neonMat);
    chimneyRim.rotation.x = Math.PI / 2;
    chimneyRim.position.set(0, 1.72, 0.82);
    group.add(chimneyRim);

    // 煙突から立ち昇るプラズマ蒸気（animateでアニメーション）
    const steamPuffs = [];
    for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 10, 8),
            new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.72 })
        );
        puff.position.set(0, 1.85 + i * 0.35, 0.82);
        group.add(puff);
        steamPuffs.push({ mesh: puff, phase: i * (Math.PI * 2 / 3) });
    }

    // 6. 後部キャブ（運転室＋パノラマ窓＋流線屋根）
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.86, 0.84), colorMat);
    cab.position.set(0, 0.88, -0.72);
    group.add(cab);

    const cabWindowFront = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.32, 0.88), cyanGlowMat);
    cabWindowFront.position.set(0, 1.02, -0.72);
    group.add(cabWindowFront);

    const cabWindowSide = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.30, 0.54), cyanGlowMat);
    cabWindowSide.position.set(0, 1.02, -0.72);
    group.add(cabWindowSide);

    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 1.02), armorMat);
    cabRoof.position.set(0, 1.36, -0.72);
    group.add(cabRoof);

    const roofLine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.96), neonMat);
    roofLine.position.set(0, 1.45, -0.72);
    group.add(roofLine);

    // 7. 3軸動輪（左右計6輪）＋メタリック連結ロッド
    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.16, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.75 });
    const rimGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.18, 12);
    rimGeo.rotateZ(Math.PI / 2);

    const wheelZs = [0.76, 0.08, -0.64];
    [-0.54, 0.54].forEach(wx => {
        wheelZs.forEach(wz => {
            const w = new THREE.Mesh(wheelGeo, wheelMat);
            w.position.set(wx, 0.28, wz);
            group.add(w);
            const r = new THREE.Mesh(rimGeo, neonMat);
            r.position.set(wx, 0.28, wz);
            group.add(r);
        });
        // 動輪をつなぐサイドロッド
        const rod = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.56), chromeMat);
        rod.position.set(wx > 0 ? wx + 0.09 : wx - 0.09, 0.28, 0.06);
        group.add(rod);
    });

    // 足元のプレイヤーカラーリング
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.15, 1.48, 28),
        new THREE.MeshBasicMaterial({ color: colorInfo.int, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    group.add(ring);

    // 手番スポットビーム
    const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.8, 14, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: colorInfo.int, transparent: true, opacity: 0.26, side: THREE.DoubleSide })
    );
    beam.position.y = 7.2;
    group.add(beam);

    // 社長名ラベル
    const badge = createSpriteLabel(`▼ ${player.name}`, 'rgba(2,6,23,0.92)', colorInfo.hex, colorInfo.light);
    badge.position.set(0, 3.8, 0);
    group.add(badge);

    scene.add(group);
    return { group, ring, beam, badge, steamPuffs };
}

function spawnConfettiBurst(nodeIndex, count = 45) {
    const n = nodes[nodeIndex] || nodes[0];
    const colors = [0xfacc15, 0x22d3ee, 0xf472b6, 0x4ade80, 0xfb923c, 0xffffff];
    const geo = new THREE.BoxGeometry(0.35, 0.35, 0.08);

    for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: colors[i % colors.length] });
        const m = new THREE.Mesh(geo, mat);
        m.position.set(n.x, LAYER_Y.KART + 1.5, n.z);
        scene.add(m);
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.14 + Math.random() * 0.34;
        confettiParticles.push({
            mesh: m,
            vx: Math.cos(ang) * spd,
            vy: 0.35 + Math.random() * 0.45,
            vz: Math.sin(ang) * spd,
            rx: (Math.random() - 0.5) * 0.3,
            ry: (Math.random() - 0.5) * 0.3,
            life: 1.0
        });
    }
}

function rebuildPropertyFlags() {
    if (!propertyFlagGroup) return;
    while (propertyFlagGroup.children.length > 0) {
        propertyFlagGroup.remove(propertyFlagGroup.children[0]);
    }
    const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6);
    const poleMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    const flagGeo = new THREE.BoxGeometry(0.75, 0.45, 0.08);

    Object.entries(gameState.properties).forEach(([cityId, propList]) => {
        const c = cityMap[cityId];
        if (!c) return;
        propList.forEach((p, idx) => {
            if (p.ownerIndex === null || p.ownerIndex === undefined) return;
            const owner = gameState.players[p.ownerIndex];
            if (!owner) return;
            const col = KART_COLORS.find(k => k.id === owner.colorId) || KART_COLORS[0];
            // 駅舎の四隅外側に配置して干渉を防止
            const ang = (idx / 4) * Math.PI * 2 + Math.PI / 4;
            const fx = c.x + Math.cos(ang) * 1.65;
            const fz = c.z + Math.sin(ang) * 1.65;

            const pole = new THREE.Mesh(poleGeo, poleMat);
            pole.position.set(fx, LAYER_Y.TILE_TOP + 0.95, fz);
            propertyFlagGroup.add(pole);

            const flag = new THREE.Mesh(flagGeo, new THREE.MeshBasicMaterial({ color: col.int }));
            flag.position.set(fx + 0.36, LAYER_Y.TILE_TOP + 1.65, fz);
            propertyFlagGroup.add(flag);
        });
    });
}

function getSharedChoiceGeos() {
    if (!sharedChoiceGeos) {
        const ringGeo = new THREE.RingGeometry(0.82, 1.28, 28);
        ringGeo.rotateX(-Math.PI / 2);

        const fillGeo = new THREE.CircleGeometry(0.82, 24);
        fillGeo.rotateX(-Math.PI / 2);

        const pinGeo = new THREE.OctahedronGeometry(0.32, 0);
        const hitGeo = new THREE.CylinderGeometry(1.42, 1.42, 1.6, 16);

        sharedChoiceGeos = { ringGeo, fillGeo, pinGeo, hitGeo };
    }
    return sharedChoiceGeos;
}

function clearChoiceRings() {
    choiceRingMeshes.forEach(group => {
        scene.remove(group);
        if (group.userData.ringMat) group.userData.ringMat.dispose();
        if (group.userData.fillMat) group.userData.fillMat.dispose();
        if (group.userData.pinMat) group.userData.pinMat.dispose();
    });
    choiceRingMeshes = [];

    choiceHitMeshes.forEach(hm => {
        scene.remove(hm);
        if (hm.material) hm.material.dispose();
    });
    choiceHitMeshes = [];
    hoveredChoiceNodeIdx = -1;

    if (renderer && renderer.domElement) {
        renderer.domElement.style.cursor = '';
    }
}

function showChoiceRings(reachableMap) {
    clearChoiceRings();
    const { ringGeo, fillGeo, pinGeo, hitGeo } = getSharedChoiceGeos();

    for (const [nodeIdx, path] of reachableMap.entries()) {
        const n = nodes[nodeIdx];
        const isGoal = (n.cityId === gameState.goalCityId);
        const isCity = (n.kind === 'city');
        const baseColor = isGoal ? 0xfacc15 : 0x00f0ff;

        // 見た目用グループ（外枠リング＋内側半透明ディスク＋浮遊マーカー）
        const group = new THREE.Group();
        group.position.set(n.x, LAYER_Y.TILE_TOP + 0.14, n.z);

        const ringMat = new THREE.MeshBasicMaterial({
            color: baseColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.95
        });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        if (isCity) ringMesh.scale.set(1.25, 1.25, 1);
        group.add(ringMesh);

        const fillMat = new THREE.MeshBasicMaterial({
            color: baseColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.30,
            depthWrite: false
        });
        const fillMesh = new THREE.Mesh(fillGeo, fillMat);
        fillMesh.position.y = -0.02;
        if (isCity) fillMesh.scale.set(1.25, 1.25, 1);
        group.add(fillMesh);

        const pinMat = new THREE.MeshBasicMaterial({ color: isGoal ? 0xfef08a : 0x67e8f9 });
        const pinMesh = new THREE.Mesh(pinGeo, pinMat);
        pinMesh.position.y = isCity ? 2.45 : 1.45;
        group.add(pinMesh);

        group.userData = {
            targetNodeIdx: nodeIdx,
            path,
            baseColor,
            ringMat,
            fillMat,
            pinMat,
            pinMesh,
            pinBaseY: isCity ? 2.45 : 1.45
        };
        scene.add(group);
        choiceRingMeshes.push(group);

        // 当たり判定用（不可視・穴なし円柱ヒットボックス）
        const hitMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.0,
            depthWrite: false
        });
        const hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.position.set(n.x, LAYER_Y.TILE_TOP + 0.8, n.z);
        hitMesh.userData = { targetNodeIdx: nodeIdx, path };
        scene.add(hitMesh);
        choiceHitMeshes.push(hitMesh);
    }
}

function pickChoiceAtClientPos(clientX, clientY) {
    if (!renderer || !camera || choiceHitMeshes.length === 0) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const mouse = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
    );
    camera.updateMatrixWorld();
    raycaster.setFromCamera(mouse, camera);

    // 1. 穴なし円柱ヒットボックスで3Dレイキャスト判定
    const hits = raycaster.intersectObjects(choiceHitMeshes, false);
    if (hits.length > 0) {
        return hits[0].object.userData;
    }

    // 2. フォールバック：盤面平面との交点から最寄り候補を吸着
    const boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -LAYER_Y.TILE_TOP);
    const hitPoint = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(boardPlane, hitPoint)) {
        let best = null;
        const maxRadius = GRID_UNIT * 0.54;
        let bestDistSq = maxRadius * maxRadius;
        for (let i = 0; i < choiceHitMeshes.length; i++) {
            const hm = choiceHitMeshes[i];
            const dx = hm.position.x - hitPoint.x;
            const dz = hm.position.z - hitPoint.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                best = hm.userData;
            }
        }
        return best;
    }
    return null;
}

function setupCameraControls(dom) {
    let hasDragged = false;

    // 右ドラッグでの角度回転時にコンテキストメニューを出さない
    dom.addEventListener('contextmenu', (e) => {
        e.preventDefault();
    });

    dom.addEventListener('mousedown', (e) => {
        if (e.button !== 0 && e.button !== 2) return;
        isPointerDown = true;
        hasDragged = false;
        dragMode = (e.button === 2 || e.shiftKey) ? 'orbit' : 'pan';
        pointerDownX = lastPointerX = e.clientX;
        pointerDownY = lastPointerY = e.clientY;
    });

    window.addEventListener('mousemove', (e) => {
        if (isPointerDown) {
            const totalMove = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
            if (!hasDragged && totalMove < 6) return;
            hasDragged = true;
            const dx = e.clientX - lastPointerX;
            const dy = e.clientY - lastPointerY;
            lastPointerX = e.clientX;
            lastPointerY = e.clientY;

            if (dragMode === 'pan' && gameState.running && !activeFlightState) {
                const panScale = getCurrentCameraBaseDist() * zoomFactor * 0.0018;
                applyCameraPanDelta(-dx * panScale, dy * panScale);
                dom.style.cursor = 'grabbing';
            } else {
                cameraOrbitYaw -= dx * 0.0065;
                cameraOrbitPitch = Math.max(0.28, Math.min(1.38, cameraOrbitPitch + dy * 0.005));
            }
            return;
        }

        // 候補リング選択中：ホバー強調とポインターカーソル表示
        if (pendingRouteResolver && choiceHitMeshes.length > 0) {
            const picked = pickChoiceAtClientPos(e.clientX, e.clientY);
            hoveredChoiceNodeIdx = picked ? picked.targetNodeIdx : -1;
            dom.style.cursor = picked ? 'pointer' : '';
        } else if (hoveredChoiceNodeIdx !== -1) {
            hoveredChoiceNodeIdx = -1;
            dom.style.cursor = '';
        }
    });

    window.addEventListener('mouseup', (e) => {
        if (!isPointerDown) return;
        const wasPan = (dragMode === 'pan');
        isPointerDown = false;
        dragMode = null;
        dom.style.cursor = '';
        const moveDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
        if (wasPan && moveDist < 14) handleCanvasTap(e.clientX, e.clientY);
    });

    dom.addEventListener('wheel', (e) => {
        e.preventDefault();
        const delta = e.deltaY > 0 ? 1.12 : 0.89;
        zoomFactor = Math.max(0.45, Math.min(3.2, zoomFactor * delta));
    }, { passive: false });

    dom.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
            isPointerDown = true;
            hasDragged = false;
            dragMode = 'pan';
            pointerDownX = lastPointerX = e.touches[0].clientX;
            pointerDownY = lastPointerY = e.touches[0].clientY;
        }
    }, { passive: true });

    dom.addEventListener('touchmove', (e) => {
        if (!isPointerDown || e.touches.length !== 1) return;
        const totalMove = Math.hypot(e.touches[0].clientX - pointerDownX, e.touches[0].clientY - pointerDownY);
        if (!hasDragged && totalMove < 8) return;
        hasDragged = true;
        const dx = e.touches[0].clientX - lastPointerX;
        const dy = e.touches[0].clientY - lastPointerY;
        lastPointerX = e.touches[0].clientX;
        lastPointerY = e.touches[0].clientY;

        if (gameState.running && !activeFlightState) {
            const panScale = getCurrentCameraBaseDist() * zoomFactor * 0.0020;
            applyCameraPanDelta(-dx * panScale, dy * panScale);
        } else {
            cameraOrbitYaw -= dx * 0.007;
            cameraOrbitPitch = Math.max(0.28, Math.min(1.38, cameraOrbitPitch + dy * 0.005));
        }
    }, { passive: true });

    dom.addEventListener('touchend', (e) => {
        if (!isPointerDown) return;
        isPointerDown = false;
        dragMode = null;
        const touch = e.changedTouches[0];
        if (touch && Math.hypot(touch.clientX - pointerDownX, touch.clientY - pointerDownY) < 18) {
            handleCanvasTap(touch.clientX, touch.clientY);
        }
    });

    // キーボード矢印キーによる上下左右マップスクロール（Homeキーでプレイヤー位置へ復帰）
    window.addEventListener('keydown', (e) => {
        if (e.key === 'Shift') isPanShiftHeld = true;
        if (!gameState.running || activeFlightState) return;

        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')) {
            return;
        }
        if (isBlockingModalOpenForKeys()) return;

        if (e.key in pressedPanKeys) {
            pressedPanKeys[e.key] = true;
            e.preventDefault();
        } else if (e.key === 'Home') {
            resetCameraPan();
            e.preventDefault();
        }
    });

    window.addEventListener('keyup', (e) => {
        if (e.key === 'Shift') isPanShiftHeld = false;
        if (e.key in pressedPanKeys) {
            pressedPanKeys[e.key] = false;
        }
    });

    window.addEventListener('blur', () => {
        isPanShiftHeld = false;
        Object.keys(pressedPanKeys).forEach(k => { pressedPanKeys[k] = false; });
    });
}

function handleCanvasTap(clientX, clientY) {
    if (!pendingRouteResolver || choiceHitMeshes.length === 0) return;
    const picked = pickChoiceAtClientPos(clientX, clientY);
    if (picked && picked.path) {
        const resolver = pendingRouteResolver;
        pendingRouteResolver = null;
        hoveredChoiceNodeIdx = -1;
        if (renderer && renderer.domElement) {
            renderer.domElement.style.cursor = '';
        }
        sfx.click();
        resolver(picked.path);
    }
}

/**
 * ==========================================
 * 3. メインアニメーションループ
 * ==========================================
 */
function animate() {
    requestAnimationFrame(animate);
    if (!renderer || !scene || !camera) return;

    const t = performance.now() * 0.001;
    const dt = lastAnimTime ? Math.min(0.05, Math.max(0.001, t - lastAnimTime)) : 0.016;
    lastAnimTime = t;

    if (goalBeaconGroup && goalBeaconGroup.userData.star) {
        goalBeaconGroup.userData.star.rotation.y = t * 2.2;
        goalBeaconGroup.userData.star.position.y = 8.0 + Math.sin(t * 3.5) * 0.8;
    }

    airportRadars.forEach(r => { r.rotation.y = t * 3.0; });
    spinningWindmills.forEach(w => { w.rotation.z = -t * 1.4; });
    stageSpotlights.forEach(s => {
        s.mesh.material.opacity = 0.22 + (Math.sin(t * 4.5 + s.phase) + 1) * 0.18;
    });

    volcanoPuffs.forEach(p => {
        const cyc = (t * 0.55 + p.phase) % 3.0;
        p.mesh.position.y = p.baseY + cyc * 0.85;
        const sc = 0.85 + cyc * 0.25;
        p.mesh.scale.set(sc, sc, sc);
        p.mesh.material.opacity = Math.max(0.15, 0.8 - cyc * 0.22);
    });

    airships.forEach(a => {
        const ang = t * a.speed + a.phase;
        const nx = a.cx + Math.cos(ang) * a.rx;
        const nz = a.cz + Math.sin(ang) * a.rz;
        a.mesh.position.set(nx, a.y + Math.sin(t * 1.5 + a.phase) * 0.8, nz);
        a.mesh.rotation.y = -ang;
    });

    patrolJets.forEach(j => {
        j.t = (j.t + 0.0015) % 1;
        const x = j.a.x + (j.b.x - j.a.x) * j.t;
        const z = j.a.z + (j.b.z - j.a.z) * j.t;
        const y = 12.0 + Math.sin(j.t * Math.PI) * 14.0;
        j.mesh.position.set(x, y, z);
        j.mesh.lookAt(j.b.x, 12.0, j.b.z);
    });

    gameState.players.forEach((p, idx) => {
        if (!p.kartObj) return;
        const isTurn = (idx === gameState.turnIndex);
        const pulse = isTurn ? (1.0 + Math.sin(t * 7.5) * 0.22) : 0.92;
        p.kartObj.ring.scale.set(pulse, pulse, 1);
        p.kartObj.beam.visible = isTurn;

        // 蒸気機関車のプラズマ蒸気アニメーション
        if (p.kartObj.steamPuffs) {
            p.kartObj.steamPuffs.forEach(sp => {
                const cyc = ((t * 1.65 + sp.phase) % 2.4) / 2.4;
                sp.mesh.position.y = 1.80 + cyc * 1.15;
                sp.mesh.position.z = 0.82 - cyc * 0.52;
                const sc = 0.65 + cyc * 1.15;
                sp.mesh.scale.set(sc, sc, sc);
                sp.mesh.material.opacity = Math.max(0.0, (1.0 - cyc) * 0.72);
            });
        }

        const dist = camera.position.distanceTo(p.kartObj.group.position);
        const badgeScale = Math.max(1.0, Math.min(3.8, dist / 30));
        p.kartObj.badge.scale.set(5.2 * badgeScale, 1.45 * badgeScale, 1);
        p.kartObj.badge.position.y = 3.6 + badgeScale * 0.8;
    });

    if (bonby3D && bonby3D.visible && gameState.bonbyOwnerIndex >= 0) {
        const owner = gameState.players[gameState.bonbyOwnerIndex];
        if (owner && owner.kartObj) {
            const pos = owner.kartObj.group.position;
            bonby3D.position.set(pos.x - 1.3, pos.y + 1.4 + Math.sin(t * 4.5) * 0.35, pos.z - 1.3);
            bonby3D.rotation.y = t * 2.0;
        }
    }

    choiceRingMeshes.forEach((m, i) => {
        const isHovered = (m.userData.targetNodeIdx === hoveredChoiceNodeIdx);
        const s = isHovered ? 1.28 : (1.0 + Math.sin(t * 6.5 + i * 0.4) * 0.14);
        m.scale.set(s, 1, s);
        if (m.userData.ringMat && m.userData.fillMat) {
            m.userData.ringMat.color.setHex(isHovered ? 0xffffff : m.userData.baseColor);
            m.userData.fillMat.opacity = isHovered ? 0.58 : 0.28;
        }
        if (m.userData.pinMesh) {
            const basePinY = m.userData.pinBaseY || 1.45;
            m.userData.pinMesh.rotation.y = t * 3.2;
            m.userData.pinMesh.position.y = basePinY + Math.sin(t * 5.0 + i) * 0.28;
        }
    });

    for (let i = confettiParticles.length - 1; i >= 0; i--) {
        const pt = confettiParticles[i];
        pt.mesh.position.x += pt.vx;
        pt.mesh.position.y += pt.vy;
        pt.mesh.position.z += pt.vz;
        pt.vy -= 0.014;
        pt.mesh.rotation.x += pt.rx;
        pt.mesh.rotation.y += pt.ry;
        pt.life -= 0.015;
        if (pt.life <= 0 || pt.mesh.position.y < 0) {
            scene.remove(pt.mesh);
            confettiParticles.splice(i, 1);
        }
    }

    // カメラ追従（追跡 / 引きカメラ / 全体俯瞰 ＋ ドラッグ＆矢印キーパン移動）
    let desiredTarget = new THREE.Vector3(WORLD_CENTER_X, 1.5, WORLD_CENTER_Z);
    let baseDist = getCurrentCameraBaseDist();

    if (cameraMode !== lastPanCameraMode) {
        lastPanCameraMode = cameraMode;
        resetCameraPan();
    }

    if (!gameState.running) {
        resetCameraPan();
        cameraOrbitYaw = t * 0.08;
        desiredTarget.set(WORLD_CENTER_X + 18, 2, WORLD_CENTER_Z - 12);
    } else if (activeFlightState) {
        resetCameraPan();
        desiredTarget.set(activeFlightState.x, activeFlightState.y * 0.5, activeFlightState.z);
    } else {
        const cur = gameState.players[gameState.turnIndex];
        const anchorKey = cur ? `${gameState.turnIndex}:${cur.pos}` : '';
        if (anchorKey !== lastPanAnchorKey) {
            lastPanAnchorKey = anchorKey;
            resetCameraPan();
        }

        if (cameraMode === 'overview') {
            desiredTarget.set(WORLD_CENTER_X, 1.5, WORLD_CENTER_Z);
        } else if (cur && cur.kartObj) {
            desiredTarget.copy(cur.kartObj.group.position);
        }

        // 矢印キー押下中のパン移動（Shiftで2倍速）
        const keyH = (pressedPanKeys.ArrowRight ? 1 : 0) - (pressedPanKeys.ArrowLeft ? 1 : 0);
        const keyV = (pressedPanKeys.ArrowUp ? 1 : 0) - (pressedPanKeys.ArrowDown ? 1 : 0);
        if (keyH !== 0 || keyV !== 0) {
            const keySpeed = baseDist * zoomFactor * (isPanShiftHeld ? 1.9 : 0.95) * dt;
            applyCameraPanDelta(keyH * keySpeed, keyV * keySpeed);
        }

        // マップ範囲外へ飛び出しすぎないようクランプ
        const minWorldX = (GRID_BOUNDS.minGx - 8) * GRID_UNIT;
        const maxWorldX = (GRID_BOUNDS.maxGx + 8) * GRID_UNIT;
        const minWorldZ = (GRID_BOUNDS.minGz - 8) * GRID_UNIT;
        const maxWorldZ = (GRID_BOUNDS.maxGz + 8) * GRID_UNIT;

        const targetX = Math.max(minWorldX, Math.min(maxWorldX, desiredTarget.x + cameraPanOffset.x));
        const targetZ = Math.max(minWorldZ, Math.min(maxWorldZ, desiredTarget.z + cameraPanOffset.z));
        cameraPanOffset.x = targetX - desiredTarget.x;
        cameraPanOffset.z = targetZ - desiredTarget.z;

        desiredTarget.x = targetX;
        desiredTarget.z = targetZ;
    }

    const isActivelyPanning = (isPointerDown && dragMode === 'pan') ||
        pressedPanKeys.ArrowUp || pressedPanKeys.ArrowDown ||
        pressedPanKeys.ArrowLeft || pressedPanKeys.ArrowRight;
    cameraTargetPos.lerp(desiredTarget, isActivelyPanning ? 0.30 : 0.08);

    // 所在国に応じた環境フォグ色＆季節パーティクルの動的切替
    const focusThemeId = (gameState.running && cameraMode !== 'overview')
        ? getCountryByGrid(cameraTargetPos.x / GRID_UNIT, cameraTargetPos.z / GRID_UNIT)
        : 'japan';
    const envTheme = COUNTRY_THEMES[focusThemeId] || COUNTRY_THEMES.japan;

    if (focusThemeId !== currentEnvThemeId) {
        currentEnvThemeId = focusThemeId;
        targetEnvColor.setHex(envTheme.fogColor);
        if (ambientParticlePoints) {
            ambientParticlePoints.material.color.setHex(envTheme.particleColor);
        }
    }
    scene.background.lerp(targetEnvColor, 0.03);
    if (scene.fog) scene.fog.color.lerp(targetEnvColor, 0.03);

    if (ambientParticlePoints) {
        const showParticles = gameState.running && cameraMode !== 'overview';
        ambientParticlePoints.visible = showParticles;
        if (showParticles) {
            const posAttr = ambientParticlePoints.geometry.attributes.position;
            const pType = envTheme.particleType;
            for (let i = 0; i < ambientParticleData.length; i++) {
                const d = ambientParticleData[i];
                if (pType === 'snow' || pType === 'sakura') {
                    d.oy -= d.speed * (pType === 'snow' ? 1.1 : 0.85);
                    if (d.oy < 2) d.oy = 28;
                    const sway = Math.sin(t * 1.4 + d.phase) * (pType === 'sakura' ? 2.4 : 0.9);
                    posAttr.setXYZ(i, cameraTargetPos.x + d.ox + sway, d.oy, cameraTargetPos.z + d.oz);
                } else {
                    d.oy += d.speed * 0.55;
                    if (d.oy > 28) d.oy = 2.5;
                    const bob = Math.sin(t * 2.2 + d.phase) * 1.5;
                    posAttr.setXYZ(i, cameraTargetPos.x + d.ox + bob, d.oy, cameraTargetPos.z + d.oz + Math.cos(t * 1.8 + d.phase));
                }
            }
            posAttr.needsUpdate = true;
        }
    }

    const finalDist = baseDist * zoomFactor;
    const pitch = (cameraMode === 'overview') ? Math.max(0.88, cameraOrbitPitch) : cameraOrbitPitch;

    const camX = cameraTargetPos.x + Math.sin(cameraOrbitYaw) * Math.cos(pitch) * finalDist;
    const camY = cameraTargetPos.y + Math.sin(pitch) * finalDist;
    const camZ = cameraTargetPos.z + Math.cos(cameraOrbitYaw) * Math.cos(pitch) * finalDist;

    let sx = 0, sy = 0;
    if (cameraShake > 0.01) {
        sx = (Math.random() - 0.5) * cameraShake * 2.2;
        sy = (Math.random() - 0.5) * cameraShake * 2.2;
        cameraShake *= 0.88;
    }

    camera.position.lerp(new THREE.Vector3(camX + sx, camY + sy, camZ), 0.12);
    camera.lookAt(cameraTargetPos);

    renderer.render(scene, camera);
}
