'use strict';

/**
 * ==========================================
 * 1. スタート画面の設定状態＆ゲーム進行状態 (game.js)
 * ==========================================
 */
const setupConfig = {
    maxYears: 3,
    playerCount: 3,
    slots: Array.from({ length: 6 }, (_, i) => {
        const isCpu = i > 0;
        const cpuName = (typeof CPU_FIXED_NAMES !== 'undefined' && CPU_FIXED_NAMES[i])
            ? CPU_FIXED_NAMES[i]
            : DEFAULT_NAMES[i];
        return {
            name: isCpu ? cpuName : DEFAULT_NAMES[i],
            humanName: DEFAULT_NAMES[i],
            isCpu,
            cpuLevel: i % 2 === 0 ? 'strong' : 'normal',
            colorId: KART_COLORS[i].id
        };
    })
};

let gameSessionId = 0;
let pendingRouteResolver = null;
let pendingCutinResolver = null;
let pendingPropResolver = null;
let pendingSettlementResolver = null;
let pendingTargetResolver = null;
let isPlayerInputReady = false;
let activeFlightState = null;

const gameState = {
    running: false,
    year: 1,
    maxYears: 3,
    month: 4,
    turnIndex: 0,
    goalCityId: 'sapporo',
    goalDistMap: null,
    bonbyOwnerIndex: -1,
    bonbyMonths: 0,
    bonbyIsKing: false,
    players: [],
    properties: {}
};

// オンライン同期用ユーティリティ（online.js 未読み込み時にも安全動作）
function _rand() {
    return typeof gameRandom === 'function' ? gameRandom() : Math.random();
}

function _isOnline() {
    return typeof isOnlineMode === 'function' && isOnlineMode();
}

function _canControl() {
    return typeof canControlCurrentTurn === 'function' ? canControlCurrentTurn() : true;
}

function _isOnlineBackground() {
    return _isOnline() && typeof document !== 'undefined' && !!document.hidden;
}

function _animSleep(ms) {
    if (_isOnlineBackground()) return sleep(Math.min(ms, 80));
    return sleep(ms);
}

function getCutinAutoCloseMs(player, cpuMs = 1700) {
    if (_isOnline()) {
        if (_isOnlineBackground()) return 200;
        return _canControl() ? Math.max(cpuMs, 2600) : Math.max(cpuMs, 2200);
    }
    return (player && player.isCpu) ? cpuMs : 0;
}

// 目的地に最も近いルートを返す（進行方向考慮の残りマス数でUIの先頭候補・オンライン自動確定と一致させる）
function getBestFallbackRoute(reachable) {
    let bestPath = null;
    let bestDist = Infinity;
    const curPlayer = gameState.players[gameState.turnIndex];

    for (const [nodeIdx, path] of reachable.entries()) {
        const endPrevIdx = (path && path.length >= 2)
            ? path[path.length - 2]
            : (curPlayer ? curPlayer.prevPos : -1);
        const rawDist = (typeof getDirectionalGoalDistance === 'function')
            ? getDirectionalGoalDistance(nodeIdx, endPrevIdx)
            : (gameState.goalDistMap ? gameState.goalDistMap[nodeIdx] : 999);
        const dist = rawDist >= 0 ? rawDist : 999;

        if (dist < bestDist) {
            bestDist = dist;
            bestPath = path;
        }
    }
    return bestPath || reachable.values().next().value;
}

// 未所有の物件が全都市を通して1件でも残っているか
function hasAnyAvailableProperty() {
    return Object.values(gameState.properties).some(list =>
        Array.isArray(list) && list.some(item => item.ownerIndex === null || item.ownerIndex === undefined)
    );
}

/**
 * ==========================================
 * 1.5 ノアの箱船カード（有効期限・防御・奪取引き継ぎ管理）
 * ==========================================
 */
// 4月始まり（4月=0〜翌3月=11）の通算月番号を返す
function getGameMonthSerial(year = gameState.year, month = gameState.month) {
    const offset = (month >= 4) ? (month - 4) : (month + 8);
    return (year - 1) * 12 + offset;
}

function formatGameMonthSerial(serial) {
    const safe = Math.max(0, Number(serial) || 0);
    const year = Math.floor(safe / 12) + 1;
    const offset = safe % 12;
    const month = (offset < 9) ? (offset + 4) : (offset - 8);
    return `${year}年目${month}月`;
}

function hasActiveNoah(player) {
    if (!player || !Array.isArray(player.cards) || !player.cards.includes('noah')) return false;
    const curSerial = getGameMonthSerial();
    const expiries = Array.isArray(player.noahExpiries) ? player.noahExpiries : [];
    if (expiries.length === 0) return true;
    return expiries.some(exp => exp > curSerial);
}

function getNoahUntilLabel(player) {
    const curSerial = getGameMonthSerial();
    const expiries = (player && Array.isArray(player.noahExpiries)) ? player.noahExpiries : [];
    const valid = expiries.filter(exp => exp > curSerial);
    const maxExp = valid.length > 0 ? Math.max(...valid) : (curSerial + 12);
    return formatGameMonthSerial(maxExp - 1);
}

function grantNoahCard(player, expireSerial = getGameMonthSerial() + 12) {
    if (!player) return expireSerial;
    if (!Array.isArray(player.cards)) player.cards = [];
    if (!Array.isArray(player.noahExpiries)) player.noahExpiries = [];
    player.cards.push('noah');
    player.noahExpiries.push(expireSerial);
    return expireSerial;
}

// カード移動（ノアの箱船カードが奪われた場合、最初に拾った月から1年間の有効期限をそのまま引き継ぐ）
function transferCardWithMeta(fromPlayer, cardIdx, toPlayer) {
    const cid = fromPlayer.cards[cardIdx];
    let noahPos = -1;
    if (cid === 'noah') {
        noahPos = 0;
        for (let i = 0; i < cardIdx; i++) {
            if (fromPlayer.cards[i] === 'noah') noahPos++;
        }
    }
    fromPlayer.cards.splice(cardIdx, 1);

    if (cid === 'noah') {
        if (!Array.isArray(fromPlayer.noahExpiries)) fromPlayer.noahExpiries = [];
        const carriedExpiry = (noahPos >= 0 && noahPos < fromPlayer.noahExpiries.length)
            ? fromPlayer.noahExpiries.splice(noahPos, 1)[0]
            : (getGameMonthSerial() + 12);
        if (toPlayer) {
            grantNoahCard(toPlayer, carriedExpiry);
        }
    } else if (toPlayer) {
        toPlayer.cards.push(cid);
    }
    return cid;
}

// 有効期限（最初の取得月から1年間）を過ぎたノアの箱船カードを自動消去
function cleanupExpiredNoahCards() {
    if (!gameState.running) return;
    const curSerial = getGameMonthSerial();
    const expiredPlayers = [];

    gameState.players.forEach(p => {
        if (!Array.isArray(p.cards) || !p.cards.includes('noah')) return;
        if (!Array.isArray(p.noahExpiries)) p.noahExpiries = [];

        const newCards = [];
        const newExpiries = [];
        let noahIdx = 0;
        let removed = false;

        for (let i = 0; i < p.cards.length; i++) {
            const cid = p.cards[i];
            if (cid === 'noah') {
                const exp = (noahIdx < p.noahExpiries.length)
                    ? p.noahExpiries[noahIdx]
                    : (curSerial + 1);
                noahIdx++;
                if (exp > curSerial) {
                    newCards.push('noah');
                    newExpiries.push(exp);
                } else {
                    removed = true;
                }
            } else {
                newCards.push(cid);
            }
        }

        p.cards = newCards;
        p.noahExpiries = newExpiries;
        if (removed) expiredPlayers.push(p.name);
    });

    if (expiredPlayers.length > 0) {
        updateHUD();
        showToast(`⛵ ${expiredPlayers.join('・')} のノアの箱船カードは1年の有効期限が切れ、天へ還りました`, 5500);
    }
}

async function showNoahBlockCutin(defender, effectName, actorPlayer = null) {
    sfx.fanfare();
    triggerFlash();
    triggerSpeedLines(false, 1500);
    spawnConfettiBurst(defender.pos, 75);
    const cutinPlayer = (actorPlayer && actorPlayer.isCpu) ? actorPlayer : defender;
    await showDialogueCutin('noahBlock', {
        player: defender.name,
        effect: effectName,
        until: getNoahUntilLabel(defender)
    }, {
        theme: 'speed',
        charType: 'noah',
        autoCloseMs: getCutinAutoCloseMs(cutinPlayer, 1800)
    });
}

/**
 * ==========================================
 * 2. 3D西太郎/ヤンソン外観・盤面ユーティリティ・セーブ/ロード
 * ==========================================
 */
function updateBonby3DAppearance(isKing) {
    if (typeof bonby3D === 'undefined' || !bonby3D || typeof THREE === 'undefined') return;

    if (!bonby3D.isGroup && bonby3D.material) {
        bonby3D.material.color.setHex(isKing ? 0x7e22ce : 0xfacc15);
        return;
    }

    while (bonby3D.children.length > 0) {
        const child = bonby3D.children[0];
        bonby3D.remove(child);
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
            if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
            else child.material.dispose();
        }
    }

    const bodyColor = isKing ? 0x7e22ce : 0xfacc15;
    const emissiveColor = isKing ? 0x3b0764 : 0x713f12;

    const bodyMat = new THREE.MeshStandardMaterial({
        color: bodyColor,
        emissive: emissiveColor,
        emissiveIntensity: 0.35,
        roughness: 0.35,
        metalness: 0.1
    });
    const bodyMesh = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 20), bodyMat);
    bodyMesh.position.y = 0.85;
    bonby3D.add(bodyMesh);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 });
    const lensGeo = new THREE.TorusGeometry(0.21, 0.055, 10, 20);
    const leftFrame = new THREE.Mesh(lensGeo, frameMat);
    leftFrame.position.set(-0.22, 0.90, 0.56);
    const rightFrame = new THREE.Mesh(lensGeo, frameMat);
    rightFrame.position.set(0.22, 0.90, 0.56);
    bonby3D.add(leftFrame, rightFrame);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.06), frameMat);
    bridge.position.set(0, 0.91, 0.57);
    bonby3D.add(bridge);

    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const eyeScaleY = isKing ? 0.52 : 0.95;

    [-0.22, 0.22].forEach(ex => {
        const eye = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), whiteMat);
        eye.scale.set(1, eyeScaleY, 1);
        eye.position.set(ex, isKing ? 0.87 : 0.90, 0.585);
        bonby3D.add(eye);

        const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.065, 12), pupilMat);
        pupil.position.set(ex, isKing ? 0.86 : 0.90, 0.595);
        bonby3D.add(pupil);

        if (isKing) {
            const lid = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.03), frameMat);
            lid.position.set(ex, 0.93, 0.60);
            bonby3D.add(lid);
        }
    });

    const armGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.45, 10);
    const handGeo = new THREE.SphereGeometry(0.13, 12, 10);

    const leftArm = new THREE.Mesh(armGeo, bodyMat);
    const rightArm = new THREE.Mesh(armGeo, bodyMat);
    const leftHand = new THREE.Mesh(handGeo, bodyMat);
    const rightHand = new THREE.Mesh(handGeo, bodyMat);

    if (isKing) {
        leftArm.position.set(-0.72, 0.66, 0);
        leftArm.rotation.z = -0.22;
        leftHand.position.set(-0.78, 0.42, 0);

        rightArm.position.set(0.72, 0.66, 0);
        rightArm.rotation.z = 0.22;
        rightHand.position.set(0.78, 0.42, 0);
    } else {
        leftArm.position.set(-0.76, 0.96, 0.08);
        leftArm.rotation.z = 0.75;
        leftHand.position.set(-0.92, 1.15, 0.12);

        rightArm.position.set(0.76, 0.80, 0.05);
        rightArm.rotation.z = -0.6;
        rightHand.position.set(0.88, 0.62, 0.08);
    }
    bonby3D.add(leftArm, rightArm, leftHand, rightHand);
}

function createInitialProperties() {
    const props = {};
    CITIES.forEach((c, cIdx) => {
        const base = (c.airport || c.id === 'tokyo' || c.id === 'osaka' || c.id === 'seoul' || c.id === 'delhi') ? 3000 : 1200;
        props[c.id] = c.props.map((pName, pIdx) => ({
            name: pName,
            price: base * (pIdx + 1) + ((cIdx % 4) * 400),
            rate: 0.15 + pIdx * 0.05,
            ownerIndex: null
        }));
    });
    return props;
}

function clearAllKarts() {
    gameState.players.forEach(p => {
        if (p.kartObj && p.kartObj.group) scene.remove(p.kartObj.group);
    });
}

function updateKartPositionsOnSameTile() {
    const buckets = new Map();
    gameState.players.forEach((p, idx) => {
        if (!buckets.has(p.pos)) buckets.set(p.pos, []);
        buckets.get(p.pos).push(idx);
    });

    buckets.forEach((indices, nodeIdx) => {
        const n = nodes[nodeIdx];
        if (!n) return;
        indices.forEach((pIdx, k) => {
            const p = gameState.players[pIdx];
            if (!p.kartObj) return;
            let ox = 0, oz = 0;
            if (indices.length > 1) {
                const ang = (k / indices.length) * Math.PI * 2;
                ox = Math.cos(ang) * 0.65;
                oz = Math.sin(ang) * 0.65;
            }
            p.kartObj.group.position.set(n.x + ox, LAYER_Y.KART, n.z + oz);
        });
    });
}

function pickNextGoalCity(excludeId) {
    const candidates = CITIES.filter(c => c.id !== excludeId);
    const chosen = candidates[Math.floor(_rand() * candidates.length)];
    gameState.goalCityId = chosen.id;
    const gNode = nodes[cityMap[chosen.id].nodeIndex];
    gameState.goalDistMap = computeDistanceMap(gNode.index);
    if (goalBeaconGroup) {
        goalBeaconGroup.position.set(gNode.x, LAYER_Y.TILE_TOP, gNode.z);
    }
    return chosen;
}

function saveGame() {
    if (!gameState.running || _isOnline()) return;
    try {
        const now = new Date();
        const savedAt = `${now.getMonth() + 1}/${now.getDate()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const payload = {
            mapFormat: 'grid_v2',
            year: gameState.year,
            maxYears: gameState.maxYears,
            month: gameState.month,
            turnIndex: gameState.turnIndex,
            goalCityId: gameState.goalCityId,
            bonbyOwnerIndex: gameState.bonbyOwnerIndex,
            bonbyMonths: gameState.bonbyMonths,
            bonbyIsKing: gameState.bonbyIsKing,
            savedAt,
            players: gameState.players.map(p => ({
                name: p.name,
                isCpu: p.isCpu,
                cpuLevel: p.cpuLevel,
                colorId: p.colorId,
                pos: p.pos,
                prevPos: p.prevPos,
                money: p.money,
                cards: [...p.cards],
                noahExpiries: Array.isArray(p.noahExpiries) ? [...p.noahExpiries] : [],
                skipTurns: p.skipTurns || 0
            })),
            properties: gameState.properties
        };
        localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch (e) {
        // ストレージ容量制限時は無視
    }
}

function startNewGame() {
    if (typeof detachFromRoom === 'function' && typeof onlineState !== 'undefined' && (onlineState.active || onlineState.inLobby)) {
        detachFromRoom(true);
    }

    ensureAudio();
    startBGM();
    sfx.fanfare();

    gameSessionId++;
    clearAllKarts();
    clearChoiceRings();
    hideAllModals();

    const tokyoIdx = cityMap['tokyo'].nodeIndex;
    gameState.running = true;
    gameState.year = 1;
    gameState.maxYears = setupConfig.maxYears;
    gameState.month = 4;
    gameState.turnIndex = 0;
    gameState.bonbyOwnerIndex = -1;
    gameState.bonbyMonths = 0;
    gameState.bonbyIsKing = false;
    gameState.properties = createInitialProperties();

    gameState.players = [];
    for (let i = 0; i < setupConfig.playerCount; i++) {
        const s = setupConfig.slots[i];
        const p = {
            index: i,
            name: s.isCpu ? getCpuFixedName(i) : ((s.name || '').trim() || DEFAULT_NAMES[i]),
            isCpu: s.isCpu,
            cpuLevel: s.cpuLevel,
            colorId: s.colorId,
            pos: tokyoIdx,
            prevPos: -1,
            money: 10000,
            cards: ['express'],
            noahExpiries: [],
            skipTurns: 0,
            kartObj: null
        };
        p.kartObj = createKart3D(p);
        gameState.players.push(p);
    }

    pickNextGoalCity('tokyo');
    updateKartPositionsOnSameTile();
    rebuildPropertyFlags();
    updateBonby3DAppearance(false);
    if (bonby3D) bonby3D.visible = false;

    document.getElementById('start-screen').classList.add('hidden');
    document.getElementById('game-hud').classList.remove('hidden');

    saveGame();
    updateHUD();
    beginTurn(gameSessionId);
}

function continueSavedGame() {
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return;
        const data = JSON.parse(raw);

        if (typeof detachFromRoom === 'function' && typeof onlineState !== 'undefined' && (onlineState.active || onlineState.inLobby)) {
            detachFromRoom(true);
        }

        ensureAudio();
        startBGM();
        sfx.fanfare();

        gameSessionId++;
        clearAllKarts();
        clearChoiceRings();
        hideAllModals();

        gameState.running = true;
        gameState.year = data.year || 1;
        gameState.maxYears = data.maxYears || 3;
        gameState.month = data.month || 4;
        gameState.turnIndex = data.turnIndex || 0;
        gameState.bonbyOwnerIndex = (data.bonbyOwnerIndex !== undefined) ? data.bonbyOwnerIndex : -1;
        gameState.bonbyMonths = data.bonbyMonths || 0;
        gameState.bonbyIsKing = !!data.bonbyIsKing;

        const defaultProps = createInitialProperties();
        gameState.properties = Object.assign(defaultProps, data.properties || {});

        const isGridV2 = (data.mapFormat === 'grid_v2');
        const tokyoIdx = cityMap['tokyo'].nodeIndex;
        const maxNodeIdx = Math.max(0, nodes.length - 1);

        gameState.players = data.players.map((p, idx) => {
            const validIdx = isGridV2 && (p.pos >= 0 && p.pos <= maxNodeIdx);
            const safePos = validIdx ? p.pos : tokyoIdx;
            const safePrev = (validIdx && p.prevPos >= 0 && p.prevPos <= maxNodeIdx) ? p.prevPos : -1;
            const fixedName = p.isCpu ? getCpuFixedName(idx) : ((p.name || '').trim() || DEFAULT_NAMES[idx]);
            const obj = {
                ...p,
                name: fixedName,
                pos: safePos,
                prevPos: safePrev,
                cards: Array.isArray(p.cards) ? [...p.cards] : [],
                noahExpiries: Array.isArray(p.noahExpiries) ? [...p.noahExpiries] : [],
                skipTurns: p.skipTurns || 0,
                index: idx,
                kartObj: null
            };
            obj.kartObj = createKart3D(obj);
            return obj;
        });

        if (!isGridV2) {
            showToast('マップ刷新のため、全社長を東京駅から再開しました！', 6000);
        }

        const goalId = cityMap[data.goalCityId] ? data.goalCityId : 'sapporo';
        gameState.goalCityId = goalId;
        const gNode = nodes[cityMap[goalId].nodeIndex];
        gameState.goalDistMap = computeDistanceMap(gNode.index);
        if (goalBeaconGroup) goalBeaconGroup.position.set(gNode.x, LAYER_Y.TILE_TOP, gNode.z);

        updateKartPositionsOnSameTile();
        rebuildPropertyFlags();
        updateBonby3DAppearance(gameState.bonbyIsKing);
        if (bonby3D) bonby3D.visible = (gameState.bonbyOwnerIndex >= 0);

        document.getElementById('start-screen').classList.add('hidden');
        document.getElementById('game-hud').classList.remove('hidden');

        cleanupExpiredNoahCards();
        updateHUD();
        beginTurn(gameSessionId);
    } catch (e) {
        showToast('セーブデータの読み込みに失敗しました', 6000);
    }
}

function returnToTitle() {
    sfx.click();
    if (_isOnline()) {
        if (typeof detachFromRoom === 'function') detachFromRoom(true);
    } else {
        saveGame();
    }
    gameSessionId++;
    gameState.running = false;
    isPlayerInputReady = false;
    pendingRouteResolver = null;
    pendingCutinResolver = null;
    pendingPropResolver = null;
    pendingSettlementResolver = null;
    pendingTargetResolver = null;
    clearChoiceRings();
    hideAllModals();
    stopBGM();

    document.getElementById('game-hud').classList.add('hidden');
    document.getElementById('start-screen').classList.remove('hidden');
    refreshSaveInfoUI();
}

/**
 * ==========================================
 * 3. ターン進行・サイコロ・移動・すれ違いなすりつけ・イベント
 * ==========================================
 */
async function beginTurn(sessionId) {
    if (sessionId !== gameSessionId || !gameState.running) return;
    cleanupExpiredNoahCards();
    const player = gameState.players[gameState.turnIndex];
    if (!player) return;
    isPlayerInputReady = false;
    clearChoiceRings();
    updateHUD();

    // 休みターン判定（行動は自動スキップ、ただし西太郎・ヤンソンのイベントは発動）
    if ((player.skipTurns || 0) > 0) {
        player.skipTurns--;
        sfx.bad();
        updateHUD();
        const remainMsg = player.skipTurns > 0
            ? `（残りあと ${player.skipTurns} 回休み）`
            : '（次のターンから復帰！）';
        showToast(`💤 ${player.name} は休み中！${remainMsg}`, 5500);
        await _animSleep(1600);
        if (sessionId !== gameSessionId) return;

        if (gameState.bonbyOwnerIndex === player.index) {
            await triggerBonbyMischief(player, sessionId);
            if (sessionId !== gameSessionId) return;
        }

        await endTurn(sessionId);
        return;
    }

    showToast(`${player.name} のターン！（${gameState.year}年目 ${gameState.month}月）`, 5500);
    await _animSleep(500);
    if (sessionId !== gameSessionId) return;

    if (_isOnline()) {
        if (player.isCpu) {
            if (_canControl()) {
                await runCpuTurn(player, sessionId);
            } else {
                showToast(`🤖 ${player.name} の行動を待っています...`, 5000);
            }
        } else if (_canControl()) {
            isPlayerInputReady = true;
            updateHUD();
        } else {
            showToast(`⏳ ${player.name} の操作を待っています...`, 5000);
        }
        return;
    }

    if (player.isCpu) {
        await runCpuTurn(player, sessionId);
    } else {
        isPlayerInputReady = true;
        updateHUD();
    }
}

async function rollDiceAndMove(diceCount = 1, sessionId = gameSessionId, fixedValue = null, fromOnline = false) {
    if (sessionId !== gameSessionId) return;
    if (_isOnline() && !fromOnline) {
        isPlayerInputReady = false;
        updateHUD();
        await pushOnlineAction('ROLL_DICE', { diceCount, fixedValue });
        return;
    }

    const player = gameState.players[gameState.turnIndex];
    isPlayerInputReady = false;
    updateHUD();

    const overlay = document.getElementById('dice-overlay');
    const valEl = document.getElementById('dice-value');
    const subEl = document.getElementById('dice-sub-label');
    const detEl = document.getElementById('dice-detail');
    const isFixed = (fixedValue !== null && fixedValue >= 1 && fixedValue <= 10);
    const skipAnim = _isOnlineBackground();

    subEl.textContent = isFixed
        ? 'FIXED DICE (指定出目)'
        : (diceCount > 1 ? `MULTI DICE ×${diceCount} (各1〜10)` : 'DICE ROLL (1〜10)');
    if (!skipAnim) overlay.classList.remove('hidden');

    const rolls = [];
    if (isFixed) {
        rolls.push(fixedValue);
    } else {
        for (let d = 0; d < diceCount; d++) {
            rolls.push(1 + Math.floor(_rand() * 10));
        }
    }
    const totalSteps = rolls.reduce((a, b) => a + b, 0);

    const renderDiceSVGs = (vals, isRolling) => {
        const count = vals.length;
        const size = count === 1 ? 116 : (count <= 3 ? 84 : (count <= 5 ? 68 : 54));
        const wrapCls = count > 5
            ? 'grid grid-cols-5 gap-1.5 sm:gap-2 justify-items-center items-center py-2'
            : 'flex flex-wrap items-center justify-center gap-2 sm:gap-3 py-2';
        const itemsHtml = vals.map((v, idx) => {
            const tilt = isRolling ? Math.round((Math.random() - 0.5) * 32) : 0;
            const bounceY = isRolling ? -Math.round(Math.random() * 14) : 0;
            return getDiceSVG(v, {
                size,
                rolling: isRolling,
                tilt,
                bounceY,
                uid: `${idx}_${isRolling ? 'r' : 'f'}`
            });
        }).join('');
        valEl.innerHTML = `<div class="${wrapCls}">${itemsHtml}</div>`;
    };

    if (!isFixed && !skipAnim) {
        for (let i = 0; i < 11; i++) {
            if (sessionId !== gameSessionId) return;
            sfx.dice();
            const fakeRolls = Array.from({ length: diceCount }, () => 1 + Math.floor(Math.random() * 10));
            renderDiceSVGs(fakeRolls, true);
            detEl.textContent = '回転中...';
            await sleep(60);
        }
        if (sessionId !== gameSessionId) return;
    }

    if (!skipAnim) {
        sfx.coin();
        renderDiceSVGs(rolls, false);
        detEl.textContent = isFixed
            ? `🎯 指定出目 ${totalSteps} マス進める！`
            : (diceCount > 1
                ? `[${rolls.join(' + ')}] ＝ 合計 ${totalSteps}マス！`
                : `${totalSteps} マス進める！`);
        await _animSleep(750);
    }
    overlay.classList.add('hidden');
    if (sessionId !== gameSessionId) return;

    const reachable = findReachablePaths(player.pos, totalSteps, player.prevPos);
    if (reachable.size === 0) {
        await endTurn(sessionId);
        return;
    }

    let chosenPath = null;
    const goalNodeIdx = cityMap[gameState.goalCityId].nodeIndex;
    const fallbackPath = getBestFallbackRoute(reachable);

    if (reachable.size === 1) {
        chosenPath = reachable.values().next().value;
    } else if (player.isCpu) {
        if (!_isOnline() || _canControl()) {
            chosenPath = chooseCpuRoute(player, reachable, goalNodeIdx);
            if (_isOnline() && chosenPath) {
                pushOnlineAction('CHOOSE_ROUTE', { path: chosenPath });
            }
        } else {
            chosenPath = await waitForOnlineRouteChoice(player.name, fallbackPath);
        }
    } else {
        if (!_isOnline() || _canControl()) {
            showChoiceRings(reachable);
            chosenPath = await waitForHumanRouteChoice(reachable, totalSteps);
            clearChoiceRings();
            if (_isOnline() && chosenPath && sessionId === gameSessionId) {
                pushOnlineAction('CHOOSE_ROUTE', { path: chosenPath });
            }
        } else {
            chosenPath = await waitForOnlineRouteChoice(player.name, fallbackPath);
        }
    }

    if (sessionId !== gameSessionId || !chosenPath) return;

    await movePlayerAlongPath(player, chosenPath, sessionId);
    if (sessionId !== gameSessionId) return;

    await resolveArrival(player, sessionId, true);
}

// 移動中のすれ違い（通過・同マス停止）で憑依キャラをなすりつけ・もらい受け判定
async function checkBonbyCrossing(player, nodeIdx, sessionId) {
    if (sessionId !== gameSessionId) return;
    if (gameState.bonbyOwnerIndex < 0 || gameState.players.length < 2) return;

    const othersHere = gameState.players.filter(p => p.index !== player.index && p.pos === nodeIdx);
    if (othersHere.length === 0) return;

    const isKing = gameState.bonbyIsKing;
    const charName = isKing ? CHAR_NAMES.king : CHAR_NAMES.bonby;
    const charType = isKing ? 'king' : 'bonby';
    const theme = isKing ? 'purple' : 'danger';

    // ケース1：自分が憑依中 → すれ違った相手（複数なら総資産が最も高い相手）へなすりつけ
    if (gameState.bonbyOwnerIndex === player.index) {
        const target = [...othersHere].sort((a, b) => calcPlayerAssets(b.index) - calcPlayerAssets(a.index))[0];
        if (hasActiveNoah(target)) {
            await showNoahBlockCutin(target, `${charName}のすれ違いなすりつけ`, player);
            return;
        }
        gameState.bonbyOwnerIndex = target.index;
        if (bonby3D) bonby3D.visible = true;
        updateHUD();

        sfx.danger();
        triggerFlash();
        triggerSpeedLines(true, 1500);
        cameraShake = 0.65;

        await showDialogueCutin('bonbyCrossPass', {
            player: player.name,
            target: target.name,
            char: charName
        }, {
            theme,
            charType,
            autoCloseMs: getCutinAutoCloseMs(player, 1600)
        });
        return;
    }

    // ケース2：自分は非憑依だが、憑依中の相手とすれ違った → 自分がもらい受け
    const bonbyOwner = othersHere.find(p => p.index === gameState.bonbyOwnerIndex);
    if (bonbyOwner) {
        if (hasActiveNoah(player)) {
            await showNoahBlockCutin(player, `${charName}のすれ違い憑依`, player);
            return;
        }
        gameState.bonbyOwnerIndex = player.index;
        if (bonby3D) bonby3D.visible = true;
        updateHUD();

        sfx.danger();
        triggerFlash();
        triggerSpeedLines(true, 1600);
        cameraShake = 0.75;

        await showDialogueCutin('bonbyCrossReceive', {
            player: player.name,
            from: bonbyOwner.name,
            char: charName
        }, {
            theme,
            charType,
            autoCloseMs: getCutinAutoCloseMs(player, 1600)
        });
    }
}

async function movePlayerAlongPath(player, path, sessionId) {
    const steps = path.length - 1;
    const stepDur = steps >= 25 ? 45 : (steps >= 12 ? 75 : 135);

    for (let i = 1; i < path.length; i++) {
        if (sessionId !== gameSessionId) return;
        const fromIdx = path[i - 1];
        const toIdx = path[i];
        const fromNode = nodes[fromIdx];
        const toNode = nodes[toIdx];
        const dx = toNode.x - fromNode.x;
        const dz = toNode.z - fromNode.z;

        if (player.kartObj && (Math.abs(dx) > 0.001 || Math.abs(dz) > 0.001)) {
            player.kartObj.group.rotation.y = Math.atan2(dx, dz);
        }

        // 別タブで裏に回っている間はフレーム補間を省略して遅れを防ぐ（盤面計算は1マスずつ同一実行）
        if (!_isOnlineBackground()) {
            const startTime = performance.now();
            while (true) {
                if (sessionId !== gameSessionId) return;
                const t = Math.min(1, (performance.now() - startTime) / stepDur);
                if (player.kartObj) {
                    player.kartObj.group.position.set(
                        fromNode.x + dx * t,
                        LAYER_Y.KART + Math.sin(t * Math.PI) * 0.36,
                        fromNode.z + dz * t
                    );
                }
                if (t >= 1 || _isOnlineBackground()) break;
                await new Promise(r => {
                    let done = false;
                    const finish = () => { if (!done) { done = true; r(); } };
                    requestAnimationFrame(finish);
                    setTimeout(finish, 40);
                });
            }
        } else if (player.kartObj) {
            player.kartObj.group.position.set(toNode.x, LAYER_Y.KART, toNode.z);
        }

        player.prevPos = fromIdx;
        player.pos = toIdx;
        checkBorderCrossing(player, fromIdx, toIdx);
        if (!_isOnlineBackground() && i % (steps > 20 ? 3 : 1) === 0) sfx.step();

        // 1マス進むごとにすれ違いなすりつけ判定（出発マス path[0] は対象外）
        await checkBonbyCrossing(player, toIdx, sessionId);
        if (sessionId !== gameSessionId) return;
    }
    updateKartPositionsOnSameTile();
    updateHUD();
}

async function triggerOrangeEvent(player, sessionId) {
    if (sessionId !== gameSessionId) return;

    // 1/15の確率で NoaH 降臨：ノアの箱船カードを取得（最初に拾った月から1年間有効）
    if (_rand() < (1 / 15)) {
        const expireSerial = grantNoahCard(player, getGameMonthSerial() + 12);
        updateHUD();
        sfx.fanfare();
        triggerFlash();
        triggerSpeedLines(false, 1700);
        spawnConfettiBurst(player.pos, 100);
        await showDialogueCutin('eventNoahGet', {
            player: player.name,
            until: formatGameMonthSerial(expireSerial - 1)
        }, {
            theme: 'speed',
            charType: 'noah',
            autoCloseMs: getCutinAutoCloseMs(player, 1900)
        });
        return;
    }

    const pick = Math.floor(_rand() * 5);

    if (pick === 0) {
        sfx.click();
        await showDialogueCutin('eventMatiaSeason', { player: player.name }, { theme: 'speed', charType: 'matia', autoCloseMs: getCutinAutoCloseMs(player, 1400) });
    } else if (pick === 1) {
        sfx.click();
        await showDialogueCutin('eventMatiaProverb', { player: player.name }, { theme: 'speed', charType: 'matia', autoCloseMs: getCutinAutoCloseMs(player, 1400) });
    } else if (pick === 2) {
        sfx.step();
        await showDialogueCutin('eventMatiaMeow', { player: player.name }, { theme: 'speed', charType: 'matia', autoCloseMs: getCutinAutoCloseMs(player, 1400) });
    } else if (pick === 3) {
        if (hasActiveNoah(player)) {
            await showNoahBlockCutin(player, `${CHAR_NAMES.matia}の追徴課税`, player);
            return;
        }
        const tax = player.money > 0 ? Math.floor(player.money * 0.25) : 0;
        if (tax > 0) {
            player.money -= tax;
            sfx.danger(); triggerSpeedLines(true, 1300); cameraShake = 0.55;
            showFloatingMoney(-tax); updateHUD();
            await showDialogueCutin('eventMatiaTax', { player: player.name, money: formatMoney(tax) }, { theme: 'danger', charType: 'matia', autoCloseMs: getCutinAutoCloseMs(player, 1700) });
        } else {
            sfx.bad();
            await showDialogueCutin('eventMatiaTaxZero', { player: player.name }, { theme: 'danger', charType: 'matia', autoCloseMs: getCutinAutoCloseMs(player, 1500) });
        }
    } else {
        const allowance = 5000;
        player.money += allowance;
        sfx.fanfare(); triggerFlash(); spawnConfettiBurst(player.pos, 75);
        showFloatingMoney(allowance); updateHUD();
        await showDialogueCutin('eventMatiaAllowance', { player: player.name, money: formatMoney(allowance) }, { theme: 'gold', charType: 'matia', autoCloseMs: getCutinAutoCloseMs(player, 1700) });
    }
}

// 影1〜影4 突発イベント（ヒット時は4人から各25%）
async function triggerKageEvent(player, sessionId) {
    if (sessionId !== gameSessionId) return;
    const pick = Math.floor(_rand() * 4);
    const autoMs = getCutinAutoCloseMs(player, 1800);

    if (hasActiveNoah(player)) {
        const kageName = CHAR_NAMES[`kage${pick + 1}`] || '影';
        await showNoahBlockCutin(player, `${kageName}の妨害`, player);
        return;
    }

    if (pick === 0) {
        // 影1：鹿児島へ強制ワープ（ワープ先での物件購入はなし）
        const prevPos = player.pos;
        const kagoIdx = cityMap['kagoshima'] ? cityMap['kagoshima'].nodeIndex : player.pos;
        player.pos = kagoIdx;
        player.prevPos = -1;
        updateKartPositionsOnSameTile();
        checkBorderCrossing(player, prevPos, kagoIdx);
        updateHUD();

        sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1600); cameraShake = 0.75;
        await showDialogueCutin('kage1', { player: player.name }, {
            theme: 'danger', charType: 'kage', autoCloseMs: autoMs
        });
    } else if (pick === 1) {
        // 影2：次のターンから3回休み
        player.skipTurns = (player.skipTurns || 0) + 3;
        updateHUD();

        sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1600); cameraShake = 0.75;
        await showDialogueCutin('kage2', { player: player.name }, {
            theme: 'danger', charType: 'kage', autoCloseMs: autoMs
        });
    } else if (pick === 2) {
        // 影3：1億円（10,000万円）没収（1億円未満でもそのまま減算）
        const loss = 10000;
        player.money -= loss;
        showFloatingMoney(-loss);
        updateHUD();

        sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1700); cameraShake = 0.85;
        await showDialogueCutin('kage3', { player: player.name, money: formatMoney(loss) }, {
            theme: 'danger', charType: 'kage', autoCloseMs: autoMs
        });
    } else {
        // 影4：全カード没収（0枚時は不発メッセージ）
        const lostCount = player.cards.length;
        if (lostCount > 0) {
            player.cards = [];
            player.noahExpiries = [];
            updateHUD();
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1700); cameraShake = 0.8;
            await showDialogueCutin('kage4', { player: player.name, count: lostCount }, {
                theme: 'danger', charType: 'kage', autoCloseMs: autoMs
            });
        } else {
            sfx.bad();
            await showDialogueCutin('kage4Zero', { player: player.name }, {
                theme: 'danger', charType: 'kage', autoCloseMs: autoMs
            });
        }
    }
}

// 子供の天使（1/100）：目的地到着カードを特別付与（満杯でも9枚目として受取OK）
async function triggerAngelEvent(player, sessionId) {
    if (sessionId !== gameSessionId) return;
    player.cards.push('goalwarp');
    updateHUD();

    sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1600); spawnConfettiBurst(player.pos, 95);
    await showDialogueCutin('eventAngel', { player: player.name }, {
        theme: 'gold', charType: 'angel', autoCloseMs: getCutinAutoCloseMs(player, 1900)
    });
}

// ギャンブルマン（1/80）：ルーレットで偶数なら所持金2倍、奇数なら半分（0円以下は不発）
async function triggerGambleEvent(player, sessionId) {
    if (sessionId !== gameSessionId) return;
    const autoMs = getCutinAutoCloseMs(player, 1900);

    if (player.money <= 0) {
        sfx.bad();
        await showDialogueCutin('eventGambleZero', { player: player.name }, {
            theme: 'danger', charType: 'gambleman', autoCloseMs: autoMs
        });
        return;
    }

    const res = await runGambleRoulette(player.name, player.money, sessionId);
    if (!res || sessionId !== gameSessionId) return;

    if (res.isEven) {
        const gain = player.money;
        player.money += gain;
        showFloatingMoney(gain);
        updateHUD();
        sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1600); spawnConfettiBurst(player.pos, 90);
        await showDialogueCutin('eventGambleEven', {
            player: player.name, roll: res.roll, money: formatMoney(gain)
        }, { theme: 'gold', charType: 'gambleman', autoCloseMs: autoMs });
    } else {
        const loss = Math.floor(player.money / 2);
        player.money -= loss;
        showFloatingMoney(-loss);
        updateHUD();
        sfx.danger(); triggerSpeedLines(true, 1500); cameraShake = 0.7;
        await showDialogueCutin('eventGambleOdd', {
            player: player.name, roll: res.roll, money: formatMoney(loss)
        }, { theme: 'danger', charType: 'gambleman', autoCloseMs: autoMs });
    }
}

// ジジ（1/288）：10億円（100,000万円）を贈呈
async function triggerJijiEvent(player, sessionId) {
    if (sessionId !== gameSessionId) return;
    const gift = 100000;
    player.money += gift;
    showFloatingMoney(gift);
    updateHUD();

    sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1800); cameraShake = 0.75; spawnConfettiBurst(player.pos, 110);
    await showDialogueCutin('eventJiji', { player: player.name, money: formatMoney(gift) }, {
        theme: 'gold', charType: 'jiji', autoCloseMs: getCutinAutoCloseMs(player, 1900)
    });
}

// 突発イベント合算抽選（1行動につき最大1つ発生：影1/12・ギャンブルマン1/80・子供の天使1/100・ジジ1/288）
async function rollSuddenEvent(player, sessionId) {
    if (sessionId !== gameSessionId) return;
    const r = _rand();
    const pKage = 1 / 12;
    const pGamble = 1 / 80;
    const pAngel = 1 / 100;
    const pJiji = 1 / 288;

    if (r < pKage) {
        await triggerKageEvent(player, sessionId);
    } else if (r < pKage + pGamble) {
        await triggerGambleEvent(player, sessionId);
    } else if (r < pKage + pGamble + pAngel) {
        await triggerAngelEvent(player, sessionId);
    } else if (r < pKage + pGamble + pAngel + pJiji) {
        await triggerJijiEvent(player, sessionId);
    }
}

async function resolveArrival(player, sessionId, fromDice = false) {
    if (sessionId !== gameSessionId) return;
    const node = nodes[player.pos];

    if (node.cityId && node.cityId === gameState.goalCityId) {
        const bonus = 8000 + gameState.year * 2000;
        player.money += bonus;
        sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1600); cameraShake = 0.7;
        spawnConfettiBurst(player.pos, 90); showFloatingMoney(bonus); updateHUD();

        await showDialogueCutin('goalArrival', {
            player: player.name, city: node.city.name, money: formatMoney(bonus)
        }, { theme: 'gold', charType: 'guide', autoCloseMs: getCutinAutoCloseMs(player, 2000) });
        if (sessionId !== gameSessionId) return;

        if (gameState.players.length >= 2) {
            let farthestIdx = -1, maxDist = -1;
            gameState.players.forEach((p, idx) => {
                if (idx === player.index) return;
                const d = gameState.goalDistMap ? gameState.goalDistMap[p.pos] : 0;
                if (d > maxDist) { maxDist = d; farthestIdx = idx; }
            });
            if (farthestIdx >= 0) {
                const victim = gameState.players[farthestIdx];
                if (hasActiveNoah(victim)) {
                    await showNoahBlockCutin(victim, `${CHAR_NAMES.bonby}の憑依`, player);
                    if (sessionId !== gameSessionId) return;
                } else {
                    gameState.bonbyOwnerIndex = farthestIdx;
                    gameState.bonbyMonths = 0;
                    gameState.bonbyIsKing = false;
                    updateBonby3DAppearance(false);
                    if (bonby3D) bonby3D.visible = true;
                    sfx.danger(); triggerSpeedLines(true, 1200); updateHUD();

                    await showDialogueCutin('bonbyAttach', { target: victim.name }, { theme: 'danger', charType: 'bonby', autoCloseMs: getCutinAutoCloseMs(player, 1800) });
                    if (sessionId !== gameSessionId) return;
                }
            }
        }

        const nextGoal = pickNextGoalCity(node.cityId);
        showToast(`🎯 次の目的地は「${nextGoal.country} ${nextGoal.name}」に決定！`, 6000);
        updateHUD();
        await _animSleep(2200);
        if (sessionId !== gameSessionId) return;
    }

    if (node.kind === 'city') {
        if (player.isCpu) {
            await handleCpuPropertyPurchase(player, node.cityId, sessionId);
        } else if (!_isOnline() || _canControl()) {
            // END_PROP の配信は openPropertyModal 終了時に ui.js 側で1回のみ行う
            await openPropertyModal(player, node.cityId);
            if (sessionId !== gameSessionId) return;
        } else {
            await waitForOnlinePropertyEnd(player.name, node.city ? node.city.name : '');
        }
    } else if (node.kind === 'blue') {
        const gain = (400 + Math.floor(_rand() * 8) * 200) * (1 + Math.floor(gameState.year / 4));
        player.money += gain; sfx.coin(); showFloatingMoney(gain);
        showToast(`🔵 プラスマス！ ${formatMoney(gain)} をゲット！`, 6000);
        updateHUD();
        await _animSleep(2200);
    } else if (node.kind === 'red') {
        const loss = (300 + Math.floor(_rand() * 7) * 200) * (1 + Math.floor(gameState.year / 4));
        player.money -= loss; sfx.bad(); showFloatingMoney(-loss);
        showToast(`⚫ マイナスマス… ${formatMoney(loss)} を失った！`, 6000);
        updateHUD();
        await _animSleep(2200);
    } else if (node.kind === 'yellow') {
        const cardId = pickWeightedCard(YELLOW_CARD_WEIGHTS);
        const def = CARD_DEFS[cardId];
        if (player.cards.length < 8) {
            player.cards.push(cardId);
            updateHUD();
            if (cardId === 'ecshop') {
                // フェレ登場カットインで「物件ECサイトカード」を付与
                sfx.fanfare();
                triggerFlash();
                triggerSpeedLines(false, 1500);
                spawnConfettiBurst(player.pos, 75);
                await showDialogueCutin('eventFereCardGet', { player: player.name }, {
                    theme: 'speed',
                    charType: 'fere',
                    autoCloseMs: getCutinAutoCloseMs(player, 1800)
                });
            } else {
                sfx.coin(); spawnConfettiBurst(player.pos, 32);
                const extra = def.type === 'move'
                    ? (def.fixedDice ? '（1〜10指定）' : `（サイコロ${def.dice}個）`)
                    : '';
                showToast(`⚪ カードマス！ 「${def.icon} ${def.name}${extra}」を取得した！`, 6000);
                await _animSleep(2500);
            }
        } else {
            showToast('⚪ カードマス！ しかしカードがいっぱいで持てなかった！', 6000);
            updateHUD();
            await _animSleep(2500);
        }
    } else if (node.kind === 'green') {
        await triggerOrangeEvent(player, sessionId);
    }

    if (sessionId !== gameSessionId) return;

    // 到着マスイベント終了後、西太郎・ヤンソンの悪さの前に突発イベント合算抽選（サイコロ行動時のみ）
    if (fromDice) {
        await rollSuddenEvent(player, sessionId);
        if (sessionId !== gameSessionId) return;
    }

    if (gameState.bonbyOwnerIndex === player.index) {
        await triggerBonbyMischief(player, sessionId);
        if (sessionId !== gameSessionId) return;
    }

    await endTurn(sessionId);
}

async function triggerBonbyMischief(player, sessionId) {
    if (sessionId !== gameSessionId) return;

    gameState.bonbyMonths++;
    if (!gameState.bonbyIsKing && gameState.bonbyMonths >= 6) {
        gameState.bonbyIsKing = true;
        updateBonby3DAppearance(true);
        sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1700); cameraShake = 0.85; updateHUD();

        await showDialogueCutin('yansonTransform', { player: player.name }, {
            theme: 'purple', charType: 'king', autoCloseMs: getCutinAutoCloseMs(player, 1800)
        });
        if (sessionId !== gameSessionId) return;
    }

    const isKing = gameState.bonbyIsKing;
    const charName = isKing ? CHAR_NAMES.king : CHAR_NAMES.bonby;
    const charType = isKing ? 'king' : 'bonby';
    const power = isKing ? 2 : 1;
    const negTheme = isKing ? 'purple' : 'danger';
    const autoMs = getCutinAutoCloseMs(player, 1600);
    const pick = Math.floor(_rand() * 10);

    // マイナス悪さ（0:現金没収・1:カード没収・2:物件没収・3:強制遠回り）はノアの箱船カードで完全防御
    if (pick <= 3 && hasActiveNoah(player)) {
        const effectLabels = [
            `${charName}の現金没収`,
            `${charName}のカード没収`,
            `${charName}の物件没収`,
            `${charName}の強制ワープ`
        ];
        await showNoahBlockCutin(player, effectLabels[pick], player);
        return;
    }

    if (pick === 0) {
        const ratePct = isKing ? 50 : 25;
        const loss = player.money > 0 ? Math.floor(player.money * (ratePct / 100)) : 0;
        if (loss > 0) {
            player.money -= loss; sfx.danger(); triggerSpeedLines(true, isKing ? 1500 : 1200);
            cameraShake = isKing ? 0.8 : 0.5; if (isKing) triggerFlash();
            showFloatingMoney(-loss); updateHUD();
            await showDialogueCutin('bonbyCash', { char: charName, rate: ratePct, money: formatMoney(loss), player: player.name }, { theme: negTheme, charType, autoCloseMs: autoMs });
        } else {
            sfx.bad();
            await showDialogueCutin('bonbyCashZero', { char: charName, player: player.name }, { theme: negTheme, charType, autoCloseMs: autoMs });
        }
    } else if (pick === 1) {
        const lostNames = [];
        for (let k = 0; k < power; k++) {
            if (player.cards.length === 0) break;
            const rIdx = Math.floor(_rand() * player.cards.length);
            const cid = transferCardWithMeta(player, rIdx, null);
            lostNames.push(CARD_DEFS[cid] ? CARD_DEFS[cid].name : cid);
        }
        updateHUD();
        if (lostNames.length > 0) {
            sfx.danger(); triggerSpeedLines(true, 1200); cameraShake = isKing ? 0.7 : 0.45;
            await showDialogueCutin('bonbyCardLose', { char: charName, card: lostNames.join('・'), player: player.name }, { theme: negTheme, charType, autoCloseMs: autoMs });
        } else {
            sfx.bad();
            await showDialogueCutin('bonbyCardLoseZero', { char: charName, player: player.name }, { theme: negTheme, charType, autoCloseMs: autoMs });
        }
    } else if (pick === 2) {
        const ownedList = [];
        Object.entries(gameState.properties).forEach(([cityId, list]) => {
            list.forEach(item => { if (item.ownerIndex === player.index) ownedList.push({ cityId, item }); });
        });
        const lostProps = [];
        for (let k = 0; k < power; k++) {
            if (ownedList.length === 0) break;
            const rIdx = Math.floor(_rand() * ownedList.length);
            const chosen = ownedList.splice(rIdx, 1)[0];
            chosen.item.ownerIndex = null;
            lostProps.push(chosen.item.name);
        }
        if (lostProps.length > 0) {
            rebuildPropertyFlags(); updateHUD(); sfx.danger(); triggerSpeedLines(true, 1400);
            cameraShake = isKing ? 0.85 : 0.55; if (isKing) triggerFlash();
            await showDialogueCutin('bonbyPropLose', { char: charName, prop: lostProps.join('・'), player: player.name }, { theme: negTheme, charType, autoCloseMs: autoMs });
        } else {
            sfx.bad();
            await showDialogueCutin('bonbyPropLoseZero', { char: charName, player: player.name }, { theme: negTheme, charType, autoCloseMs: autoMs });
        }
    } else if (pick === 3) {
        // 強制ワープ：西太郎＝現在地から目的地までの距離＋60マス／ヤンソン＝＋120マス
        const distMap = gameState.goalDistMap;
        const prevPos = player.pos;
        let targetNodeIdx = player.pos;
        if (distMap && nodes.length > 0) {
            const curDist = (distMap[player.pos] >= 0) ? distMap[player.pos] : 0;
            const desiredDist = curDist + (isKing ? 120 : 60);

            let bestDiff = Infinity;
            let candidates = [];
            for (let idx = 0; idx < nodes.length; idx++) {
                const d = distMap[idx];
                if (d < 0) continue;
                const diff = Math.abs(d - desiredDist);
                if (diff < bestDiff) {
                    bestDiff = diff;
                    candidates = [idx];
                } else if (diff === bestDiff) {
                    candidates.push(idx);
                }
            }
            if (candidates.length > 0) {
                targetNodeIdx = candidates[Math.floor(_rand() * candidates.length)];
            }
        }
        player.pos = targetNodeIdx; player.prevPos = -1;
        updateKartPositionsOnSameTile(); checkBorderCrossing(player, prevPos, targetNodeIdx); updateHUD();
        sfx.boost(); triggerSpeedLines(true, 1400); cameraShake = 0.6;
        await showDialogueCutin('bonbyMoveFar', { char: charName, dist: distMap ? distMap[targetNodeIdx] : '--', player: player.name }, { theme: negTheme, charType, autoCloseMs: autoMs });
    } else if (pick === 4) {
        const distMap = gameState.goalDistMap;
        const others = gameState.players.filter(p => p.index !== player.index);
        let closestOther = null, minDist = Infinity;
        others.forEach(p => {
            const d = distMap ? distMap[p.pos] : 999;
            if (d < minDist) { minDist = d; closestOther = p; }
        });
        const myDist = distMap ? distMap[player.pos] : 999;
        if (closestOther && minDist < myDist) {
            const prevPos = player.pos;
            player.pos = closestOther.pos; player.prevPos = -1;
            updateKartPositionsOnSameTile(); checkBorderCrossing(player, prevPos, player.pos); updateHUD();
            sfx.fanfare(); triggerFlash(); spawnConfettiBurst(player.pos, 60);
            await showDialogueCutin('bonbyMoveNear', { char: charName, target: closestOther.name, player: player.name }, { theme: 'gold', charType, autoCloseMs: autoMs });
        } else {
            sfx.click();
            await showDialogueCutin('bonbyMoveNearSelf', { char: charName, player: player.name }, { theme: 'speed', charType, autoCloseMs: autoMs });
        }
    } else if (pick >= 5 && pick <= 8) {
        sfx.click();
        await showDialogueCutin(`bonbyTalk${pick - 4}`, { char: charName, player: player.name }, { theme: isKing ? 'purple' : 'speed', charType, autoCloseMs: getCutinAutoCloseMs(player, 1400) });
    } else {
        // 自分以外かつカードを1枚以上所持しているプレイヤーを総資産順に抽出
        const candidates = gameState.players
            .filter(p => p.index !== player.index && Array.isArray(p.cards) && p.cards.length > 0)
            .sort((a, b) => calcPlayerAssets(b.index) - calcPlayerAssets(a.index));
        const target = candidates[0];

        if (target && player.cards.length < 8) {
            const stolenNames = [];
            for (let k = 0; k < power; k++) {
                if (target.cards.length === 0 || player.cards.length >= 8) break;
                // 相手がノア所持中なら、ノアの箱船カード自体のみ奪取対象（期限を引き継ぐ）
                let rIdx = Math.floor(_rand() * target.cards.length);
                if (hasActiveNoah(target)) {
                    const noahIdx = target.cards.indexOf('noah');
                    if (noahIdx >= 0) rIdx = noahIdx;
                }
                const cid = transferCardWithMeta(target, rIdx, player);
                stolenNames.push(CARD_DEFS[cid] ? CARD_DEFS[cid].name : cid);
            }
            updateHUD(); sfx.fanfare(); triggerFlash(); spawnConfettiBurst(player.pos, 55);
            await showDialogueCutin('bonbyCardSteal', { char: charName, target: target.name, card: stolenNames.join('・'), player: player.name }, { theme: 'gold', charType, autoCloseMs: autoMs });
        } else {
            sfx.bad();
            await showDialogueCutin('bonbyCardStealFail', { char: charName, player: player.name }, { theme: isKing ? 'purple' : 'speed', charType, autoCloseMs: autoMs });
        }
    }
}

async function celebrateCityMonopoly(player, cityId) {
    const city = cityMap[cityId];
    if (!city) return;
    sfx.fanfare(); triggerFlash(); spawnConfettiBurst(city.nodeIndex, 80);
    await showDialogueCutin('cityMonopoly', { player: player.name, city: city.name }, {
        theme: 'gold', charType: 'guide', autoCloseMs: getCutinAutoCloseMs(player, 1600)
    });
}

async function handleCpuPropertyPurchase(player, cityId, sessionId) {
    if (sessionId !== gameSessionId) return;
    const city = cityMap[cityId];
    const list = gameState.properties[cityId];
    if (!city || !list) return;

    const wasMonopoly = list.every(p => p.ownerIndex === player.index);
    const reserve = player.cpuLevel === 'strong' ? 500 : (player.cpuLevel === 'normal' ? 1500 : 3000);
    const buyProb = player.cpuLevel === 'strong' ? 0.95 : (player.cpuLevel === 'normal' ? 0.75 : 0.45);
    let boughtCount = 0;

    for (const prop of list) {
        if (prop.ownerIndex === null && player.money - prop.price >= reserve && _rand() < buyProb) {
            player.money -= prop.price;
            prop.ownerIndex = player.index;
            boughtCount++;
        }
    }

    if (boughtCount > 0) {
        sfx.coin(); rebuildPropertyFlags(); updateHUD();
        showToast(`🏙️ ${player.name} が ${city.name} で物件を${boughtCount}件購入！`, 6000);
        await _animSleep(2000);
        if (sessionId !== gameSessionId) return;
        if (!wasMonopoly && list.every(p => p.ownerIndex === player.index)) {
            await celebrateCityMonopoly(player, cityId);
        }
    } else {
        await _animSleep(350);
    }
}

// CPU用：物件ECサイトカードによる全都市リモート購入（全端末同一シードで決定論的に実行）
async function handleCpuEcPropertyPurchase(player, sessionId) {
    if (sessionId !== gameSessionId) return;
    const reserve = player.cpuLevel === 'strong' ? 500 : (player.cpuLevel === 'normal' ? 1500 : 3000);
    const buyProb = player.cpuLevel === 'strong' ? 0.92 : (player.cpuLevel === 'normal' ? 0.72 : 0.50);

    const wasMonopolyMap = {};
    const candidates = [];
    CITIES.forEach(c => {
        const list = gameState.properties[c.id];
        if (!Array.isArray(list)) return;
        wasMonopolyMap[c.id] = list.length > 0 && list.every(p => p.ownerIndex === player.index);
        list.forEach((prop, propIdx) => {
            if (prop.ownerIndex === null || prop.ownerIndex === undefined) {
                candidates.push({ cityId: c.id, cityName: c.name, propIdx, prop });
            }
        });
    });

    // 高収益率・高額物件を優先して検討
    candidates.sort((a, b) => {
        if (b.prop.rate !== a.prop.rate) return b.prop.rate - a.prop.rate;
        return b.prop.price - a.prop.price;
    });

    let boughtCount = 0;
    let totalSpent = 0;
    const touchedCityIds = new Set();

    for (const item of candidates) {
        if (player.money - item.prop.price < reserve) continue;
        if (_rand() < buyProb) {
            player.money -= item.prop.price;
            item.prop.ownerIndex = player.index;
            boughtCount++;
            totalSpent += item.prop.price;
            touchedCityIds.add(item.cityId);
            if (boughtCount >= 12) break;
        }
    }

    if (boughtCount > 0) {
        sfx.coin();
        showFloatingMoney(-totalSpent);
        rebuildPropertyFlags();
        updateHUD();
        showToast(`🛒 ${player.name} が物件ECサイトで計${boughtCount}件（${formatMoney(totalSpent)}）を購入！`, 6000);
        await _animSleep(2000);
        if (sessionId !== gameSessionId) return;

        for (const cid of touchedCityIds) {
            const list = gameState.properties[cid] || [];
            if (!wasMonopolyMap[cid] && list.length > 0 && list.every(p => p.ownerIndex === player.index)) {
                await celebrateCityMonopoly(player, cid);
                if (sessionId !== gameSessionId) return;
            }
        }
    } else {
        showToast(`🛒 ${player.name} は物件ECサイトを閲覧したが、購入を見送った`, 4500);
        await _animSleep(800);
    }
}

async function useCard(player, cardIdx, sessionId = gameSessionId, presetTarget = null, fromOnline = false) {
    const cid = player.cards[cardIdx];
    const def = CARD_DEFS[cid];
    if (!def) return;

    // 自動発動（パッシブ）カードは手動使用不可
    if (def.passive) {
        showToast(`${def.icon} ${def.name}は所持しているだけで自動発動します！（${getNoahUntilLabel(player)}まで有効）`, 5500);
        return;
    }

    // 物件ECサイトカード（どこにいても全都市の物件を所持金に応じて購入可能）
    if (def.ecShop || cid === 'ecshop') {
        if (!hasAnyAvailableProperty()) {
            showToast(`${def.icon} 購入できる未所有物件が残っていません！`, 5500);
            return;
        }
        if (_isOnline() && !fromOnline) {
            isPlayerInputReady = false;
            updateHUD();
            await pushOnlineAction('USE_CARD', { cardIdx, target: null });
            return;
        }

        isPlayerInputReady = false;
        player.cards.splice(cardIdx, 1);
        updateHUD();

        sfx.fanfare();
        triggerFlash();
        triggerSpeedLines(false, 1600);
        spawnConfettiBurst(player.pos, 85);

        await showDialogueCutin('cardEcShop', { player: player.name }, {
            theme: 'speed',
            charType: 'fere',
            autoCloseMs: getCutinAutoCloseMs(player, 1800)
        });
        if (sessionId !== gameSessionId) return;

        if (player.isCpu) {
            await handleCpuEcPropertyPurchase(player, sessionId);
        } else if (!_isOnline() || _canControl()) {
            if (typeof openEcShopModal === 'function') {
                await openEcShopModal(player);
            }
            if (sessionId !== gameSessionId) return;
        } else {
            await waitForOnlinePropertyEnd(player.name, '物件ECサイト');
        }

        if (sessionId !== gameSessionId) return;
        if (gameState.bonbyOwnerIndex === player.index) {
            await triggerBonbyMischief(player, sessionId);
            if (sessionId !== gameSessionId) return;
        }
        await endTurn(sessionId);
        return;
    }

    // 目的地到着カード（現在の目的地へ即ワープ＆ゴール）
    if (def.goalWarp) {
        const goalCity = cityMap[gameState.goalCityId];
        if (!goalCity) return;

        if (_isOnline() && !fromOnline) {
            isPlayerInputReady = false;
            updateHUD();
            await pushOnlineAction('USE_CARD', { cardIdx, target: null });
            return;
        }

        isPlayerInputReady = false;
        player.cards.splice(cardIdx, 1);

        const prevPos = player.pos;
        const goalNodeIdx = goalCity.nodeIndex;
        player.pos = goalNodeIdx;
        player.prevPos = -1;
        updateKartPositionsOnSameTile();
        checkBorderCrossing(player, prevPos, goalNodeIdx);
        updateHUD();

        sfx.fanfare();
        triggerFlash();
        triggerSpeedLines(false, 1700);
        spawnConfettiBurst(goalNodeIdx, 95);

        await showDialogueCutin('cardGoalWarp', {
            player: player.name,
            city: goalCity.name
        }, {
            theme: 'gold',
            charType: 'angel',
            autoCloseMs: getCutinAutoCloseMs(player, 1800)
        });

        if (sessionId !== gameSessionId) return;
        await resolveArrival(player, sessionId, false);
        return;
    }

    // サイコロの目指定カード（1〜10選択）
    if (def.fixedDice) {
        let chosenVal = presetTarget;
        if (chosenVal === null || chosenVal === undefined) {
            chosenVal = await openFixedDiceModal(player, def);
            if (!chosenVal || sessionId !== gameSessionId) return;
        }

        if (_isOnline() && !fromOnline) {
            isPlayerInputReady = false;
            updateHUD();
            await pushOnlineAction('USE_CARD', { cardIdx, target: chosenVal });
            return;
        }

        isPlayerInputReady = false;
        player.cards.splice(cardIdx, 1);
        updateHUD();

        sfx.boost();
        triggerSpeedLines(false, 1100);
        showToast(`${def.icon} ${player.name} は「${def.name}」で【${chosenVal}】を指定した！`, 6000);

        if (sessionId !== gameSessionId) return;
        await rollDiceAndMove(1, sessionId, chosenVal, fromOnline);
        return;
    }

    if (def.type === 'attack') {
        // YKカード：対象プレイヤーごとに3枚のカード（1枚回避・2枚発動）で運命判定（ノア所持者は完全防御）
        if (cid === 'yk') {
            if (gameState.players.length < 2) {
                showToast(`${def.icon} 対象にできる他のプレイヤーがいません！`, 6000);
                return;
            }
            if (_isOnline() && !fromOnline) {
                isPlayerInputReady = false;
                updateHUD();
                await pushOnlineAction('USE_CARD', { cardIdx, target: null });
                return;
            }

            isPlayerInputReady = false;
            player.cards.splice(cardIdx, 1);
            updateHUD();

            sfx.danger();
            triggerFlash();
            triggerSpeedLines(true, 1400);
            cameraShake = 0.85;

            // オンライン時は全端末で自動終了時間を統一し、開始ズレを防ぐ
            await showDialogueCutin('cardYK', { player: player.name }, {
                theme: 'purple',
                charType: 'homunculus',
                autoCloseMs: _isOnline() ? (_isOnlineBackground() ? 200 : 1800) : getCutinAutoCloseMs(player, 1800)
            });
            if (sessionId !== gameSessionId) return;

            const protectedPlayers = [];
            const avoidedPlayers = [];
            const hitIndexSet = new Set();
            const targetEntries = [];

            // 全端末でシード乱数の消費順を完全一致させるため、先に全員分のデッキとフォールバック値を生成
            for (const other of gameState.players) {
                if (other.index === player.index) continue;
                if (hasActiveNoah(other)) {
                    protectedPlayers.push(other);
                    continue;
                }
                const deck = ['avoid', 'hit', 'hit'];
                for (let k = deck.length - 1; k > 0; k--) {
                    const swapIdx = Math.floor(_rand() * (k + 1));
                    const tmp = deck[k];
                    deck[k] = deck[swapIdx];
                    deck[swapIdx] = tmp;
                }
                const fallbackPickIdx = Math.floor(_rand() * 3);
                targetEntries.push({ other, deck, fallbackPickIdx });
            }

            const summaryRows = protectedPlayers.map(p => ({ player: p, status: 'noah' }));

            if (_isOnline()) {
                // スロット本来の種別で人間枠を判定（一時的な切断検知でのズレを防止）
                const isHumanSlot = (p) => {
                    const s = (typeof onlineState !== 'undefined' && onlineState.slots) ? onlineState.slots[p.index] : null;
                    return s ? !s.isCpu : !p.isCpu;
                };

                const myEntry = targetEntries.find(e => typeof onlineState !== 'undefined' && e.other.index === onlineState.mySlotIndex && isHumanSlot(e.other));
                const otherHumanEntries = targetEntries.filter(e => isHumanSlot(e.other) && e !== myEntry);

                if (!myEntry && otherHumanEntries.length > 0) {
                    showToast(`🃏 対象プレイヤー（${otherHumanEntries.map(e => e.other.name).join('・')}）が運命の3択を選択中...`, 26000);
                }

                const tasks = targetEntries.map(async (entry) => {
                    const { other, deck, fallbackPickIdx } = entry;
                    if (entry === myEntry) {
                        const res = (typeof openYkFateCardModal === 'function')
                            ? await openYkFateCardModal(other, player.name, deck, null, sessionId, {
                                timeoutSec: 15,
                                fallbackIdx: fallbackPickIdx,
                                revealMs: 850,
                                onPick: (pickedIdx) => {
                                    if (typeof pushOnlineAction === 'function') {
                                        pushOnlineAction('YK_PICK', {
                                            targetIndex: other.index,
                                            pickedIndex: pickedIdx,
                                            avoided: (deck[pickedIdx] === 'avoid')
                                        });
                                    }
                                }
                            })
                            : { avoided: deck[fallbackPickIdx] === 'avoid', pickedIndex: fallbackPickIdx };
                        if (!res) return null;
                        return { other, avoided: res.avoided };
                    }
                    if (isHumanSlot(other) && typeof waitForOnlineYkPick === 'function') {
                        const remoteRes = await waitForOnlineYkPick(other, fallbackPickIdx, false);
                        if (sessionId !== gameSessionId) return null;
                        const pickedIdx = (remoteRes && typeof remoteRes === 'object') ? remoteRes.pickedIndex : Number(remoteRes);
                        // 本人端末から送られた回避結果を最優先で採用し、画面間の食い違いを完全に防ぐ
                        const avoided = (remoteRes && typeof remoteRes.avoided === 'boolean')
                            ? remoteRes.avoided
                            : (deck[pickedIdx] === 'avoid');
                        return { other, avoided };
                    }
                    // CPU対象は全端末同一シードで即確定
                    return { other, avoided: deck[fallbackPickIdx] === 'avoid' };
                });

                const settledList = await Promise.all(tasks);
                if (sessionId !== gameSessionId) return;

                settledList.forEach(item => {
                    if (!item) return;
                    if (item.avoided) {
                        avoidedPlayers.push(item.other);
                        summaryRows.push({ player: item.other, status: 'avoid' });
                    } else {
                        hitIndexSet.add(item.other.index);
                        item.other.money = 0;
                        item.other.cards = [];
                        item.other.noahExpiries = [];
                        summaryRows.push({ player: item.other, status: 'hit' });
                    }
                });
            } else {
                // オフライン時：人間は手動選択、CPUは高速自動選択
                for (const { other, deck, fallbackPickIdx } of targetEntries) {
                    const autoIdx = other.isCpu ? fallbackPickIdx : null;
                    const fateRes = (typeof openYkFateCardModal === 'function')
                        ? await openYkFateCardModal(other, player.name, deck, autoIdx, sessionId)
                        : { avoided: deck[fallbackPickIdx] === 'avoid', pickedIndex: fallbackPickIdx };

                    if (!fateRes || sessionId !== gameSessionId) return;

                    if (fateRes.avoided) {
                        avoidedPlayers.push(other);
                    } else {
                        hitIndexSet.add(other.index);
                        other.money = 0;
                        other.cards = [];
                        other.noahExpiries = [];
                    }
                }
            }

            // 発動を引いたプレイヤーの所有物件のみ没収
            if (hitIndexSet.size > 0) {
                Object.values(gameState.properties).forEach(list => {
                    list.forEach(item => {
                        if (
                            item.ownerIndex !== null &&
                            item.ownerIndex !== undefined &&
                            hitIndexSet.has(item.ownerIndex)
                        ) {
                            item.ownerIndex = null;
                        }
                    });
                });

                gameState.bonbyOwnerIndex = -1;
                gameState.bonbyMonths = 0;
                gameState.bonbyIsKing = false;
                updateBonby3DAppearance(false);
                if (bonby3D) bonby3D.visible = false;

                triggerFlash();
                cameraShake = 1.0;
            }

            rebuildPropertyFlags();
            updateHUD();

            if (_isOnline()) {
                // オンライン時は全員の最終結果（回避・没収・NoaH防御）を1画面で一括表示して同期を揃える
                if (typeof showYkResultSummaryModal === 'function') {
                    await showYkResultSummaryModal(player.name, summaryRows, sessionId);
                    if (sessionId !== gameSessionId) return;
                }
            } else {
                for (const prot of protectedPlayers) {
                    await showNoahBlockCutin(prot, def.name, player);
                    if (sessionId !== gameSessionId) return;
                }
            }

            if (avoidedPlayers.length > 0) {
                showToast(`🛡️ ${avoidedPlayers.map(p => p.name).join('・')} は運命の3択で倉田ゆーすけカードを回避した！`, 5000);
            }

            await endTurn(sessionId);
            return;
        }

        if (cid === 'cardsteal') {
            if (!gameState.players.some(p => p.index !== player.index && p.cards.length > 0)) {
                showToast(`${def.icon} カードを所持している他プレイヤーがいません！`, 6000);
                return;
            }
            let selection = presetTarget;
            if (!selection || selection.targetIndex === undefined || selection.cardIndex === undefined) {
                selection = await openCardStealModal(player);
                if (!selection || sessionId !== gameSessionId) return;
            }
            const target = gameState.players[selection.targetIndex];
            if (!target || target.cards.length === 0 || selection.cardIndex < 0 || selection.cardIndex >= target.cards.length) return;

            if (_isOnline() && !fromOnline) {
                isPlayerInputReady = false;
                updateHUD();
                await pushOnlineAction('USE_CARD', { cardIdx, target: selection });
                return;
            }

            isPlayerInputReady = false;
            player.cards.splice(cardIdx, 1);

            const targetCid = target.cards[selection.cardIndex];
            // ノアの箱船カード自体を奪う場合のみ成立（有効期限を引き継ぐ）。それ以外のカード強奪は防御される。
            if (targetCid !== 'noah' && hasActiveNoah(target)) {
                updateHUD();
                await showNoahBlockCutin(target, def.name, player);
            } else {
                const stolenCid = transferCardWithMeta(target, selection.cardIndex, player);
                updateHUD();

                sfx.fanfare(); triggerFlash(); triggerSpeedLines(true, 1400); cameraShake = 0.6; spawnConfettiBurst(player.pos, 65);
                await showDialogueCutin('cardStealCard', {
                    player: player.name, target: target.name, card: CARD_DEFS[stolenCid] ? CARD_DEFS[stolenCid].name : stolenCid
                }, { theme: 'gold', charType: 'guide', autoCloseMs: getCutinAutoCloseMs(player, 1800) });
            }

            if (sessionId !== gameSessionId) return;
            if (gameState.bonbyOwnerIndex === player.index) {
                await triggerBonbyMischief(player, sessionId);
                if (sessionId !== gameSessionId) return;
            }
            await endTurn(sessionId);
            return;
        }

        if (cid === 'propsteal') {
            const anyOtherProps = gameState.players.some(p => p.index !== player.index && getTopPropertyCandidates(p.index).length > 0);
            if (!anyOtherProps) {
                showToast(`${def.icon} 物件を所有している他プレイヤーがいません！`, 6000);
                return;
            }
        }

        if (cid === 'passbonby' && gameState.bonbyOwnerIndex !== player.index) {
            showToast(`${def.icon} ${def.name}は自分に${CHAR_NAMES.bonby}・${CHAR_NAMES.king}が憑いている時だけ使えます！`, 6000);
            return;
        }
        if ((cid === 'steal' || cid === 'passbonby' || cid === 'propsteal') && gameState.players.length < 2) {
            showToast('対象にできる他のプレイヤーがいません！', 6000);
            return;
        }

        let targetIdx = presetTarget;
        if (targetIdx === null || targetIdx === undefined) {
            targetIdx = await openTargetModal(player, def);
            if (targetIdx === null || sessionId !== gameSessionId) return;
        }
        const target = gameState.players[targetIdx];
        if (!target) return;

        if (cid === 'propsteal') {
            const topCandidates = getTopPropertyCandidates(target.index);
            if (topCandidates.length === 0) {
                showToast(`${def.icon} ${target.name} は所有物件を持っていません！`, 6000);
                return;
            }

            if (_isOnline() && !fromOnline) {
                isPlayerInputReady = false;
                updateHUD();
                await pushOnlineAction('USE_CARD', { cardIdx, target: targetIdx });
                return;
            }

            isPlayerInputReady = false;
            player.cards.splice(cardIdx, 1);

            if (hasActiveNoah(target)) {
                updateHUD();
                await showNoahBlockCutin(target, def.name, player);
                if (sessionId !== gameSessionId) return;
                if (gameState.bonbyOwnerIndex === player.index) {
                    await triggerBonbyMischief(player, sessionId);
                    if (sessionId !== gameSessionId) return;
                }
                await endTurn(sessionId);
                return;
            }

            const chosen = topCandidates[Math.floor(_rand() * topCandidates.length)];
            const cityProps = gameState.properties[chosen.cityId] || [];
            const wasMonopoly = cityProps.length > 0 && cityProps.every(p => p.ownerIndex === player.index);

            chosen.item.ownerIndex = player.index;
            rebuildPropertyFlags();
            updateHUD();

            sfx.fanfare(); triggerFlash(); triggerSpeedLines(true, 1500); cameraShake = 0.65; spawnConfettiBurst(player.pos, 75);
            await showDialogueCutin('cardPropSteal', {
                player: player.name,
                target: target.name,
                prop: chosen.item.name,
                city: chosen.cityName,
                money: formatMoney(chosen.item.price)
            }, { theme: 'gold', charType: 'guide', autoCloseMs: getCutinAutoCloseMs(player, 1800) });

            if (sessionId !== gameSessionId) return;

            if (!wasMonopoly && cityProps.length > 0 && cityProps.every(p => p.ownerIndex === player.index)) {
                await celebrateCityMonopoly(player, chosen.cityId);
                if (sessionId !== gameSessionId) return;
            }

            if (gameState.bonbyOwnerIndex === player.index) {
                await triggerBonbyMischief(player, sessionId);
                if (sessionId !== gameSessionId) return;
            }
            await endTurn(sessionId);
            return;
        }

        if (_isOnline() && !fromOnline) {
            isPlayerInputReady = false;
            updateHUD();
            await pushOnlineAction('USE_CARD', { cardIdx, target: targetIdx });
            return;
        }

        isPlayerInputReady = false;
        player.cards.splice(cardIdx, 1);
        updateHUD();

        const targetCol = KART_COLORS.find(c => c.id === target.colorId) || KART_COLORS[0];

        if (cid === 'hiroshima') {
            const isSelf = (target.index === player.index);
            if (!isSelf && hasActiveNoah(target)) {
                await showNoahBlockCutin(target, def.name, player);
            } else {
                const prevPos = target.pos;
                const hiroshimaIdx = cityMap['hiroshima'].nodeIndex;
                target.pos = hiroshimaIdx; target.prevPos = -1;
                updateKartPositionsOnSameTile(); checkBorderCrossing(target, prevPos, hiroshimaIdx);
                sfx.boost(); triggerFlash(); triggerSpeedLines(false, 1600); cameraShake = 0.65; spawnConfettiBurst(hiroshimaIdx, 70); updateHUD();

                await showDialogueCutin(isSelf ? 'cardHiroshimaSelf' : 'cardHiroshimaOther', {
                    player: player.name, target: target.name
                }, { theme: 'speed', charType: isSelf ? 'guide' : 'president_panic', suitColor: targetCol.hex, autoCloseMs: getCutinAutoCloseMs(player, 1800) });
            }
        } else if (cid === 'steal') {
            if (hasActiveNoah(target)) {
                await showNoahBlockCutin(target, def.name, player);
            } else {
                const stealAmt = target.money > 0 ? Math.floor(target.money * 0.25) : 0;
                if (stealAmt > 0) {
                    target.money -= stealAmt; player.money += stealAmt;
                    sfx.fanfare(); triggerFlash(); triggerSpeedLines(true, 1400); cameraShake = 0.6;
                    spawnConfettiBurst(player.pos, 65); showFloatingMoney(stealAmt); updateHUD();
                    await showDialogueCutin('cardStealSuccess', {
                        player: player.name, target: target.name, money: formatMoney(stealAmt)
                    }, { theme: 'gold', charType: 'guide', autoCloseMs: getCutinAutoCloseMs(player, 1800) });
                } else {
                    sfx.bad();
                    await showDialogueCutin('cardStealFail', {
                        player: player.name, target: target.name
                    }, { theme: 'danger', charType: 'president_panic', suitColor: targetCol.hex, autoCloseMs: getCutinAutoCloseMs(player, 1600) });
                }
            }
        } else if (cid === 'passbonby') {
            if (hasActiveNoah(target)) {
                await showNoahBlockCutin(target, def.name, player);
            } else {
                const prevCharName = gameState.bonbyIsKing ? CHAR_NAMES.king : CHAR_NAMES.bonby;
                gameState.bonbyOwnerIndex = target.index; gameState.bonbyMonths = 0; gameState.bonbyIsKing = false;
                updateBonby3DAppearance(false); if (bonby3D) bonby3D.visible = true;
                sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1600); cameraShake = 0.75; updateHUD();
                await showDialogueCutin('cardPassBonby', {
                    player: player.name, target: target.name, char: prevCharName
                }, { theme: 'danger', charType: 'bonby', autoCloseMs: getCutinAutoCloseMs(player, 1800) });
            }
        }

        if (sessionId !== gameSessionId) return;
        if (gameState.bonbyOwnerIndex === player.index) {
            await triggerBonbyMischief(player, sessionId);
            if (sessionId !== gameSessionId) return;
        }
        await endTurn(sessionId);
        return;
    }

    if (_isOnline() && !fromOnline) {
        isPlayerInputReady = false;
        updateHUD();
        await pushOnlineAction('USE_CARD', { cardIdx, target: null });
        return;
    }

    isPlayerInputReady = false;
    player.cards.splice(cardIdx, 1);
    updateHUD();

    if (cid === 'rocket') {
        sfx.fanfare(); sfx.boost(); triggerFlash(); triggerSpeedLines(false, 1900); cameraShake = 0.85; spawnConfettiBurst(player.pos, 85);
        await showDialogueCutin('cardRocket', { player: player.name }, { theme: 'speed', charType: 'guide', autoCloseMs: _isOnline() ? (_isOnlineBackground() ? 200 : 1600) : (player.isCpu ? 1500 : 1400) });
    } else if (cid === 'linear') {
        sfx.boost(); triggerSpeedLines(false, 1500);
        await showDialogueCutin('cardLinear', { player: player.name }, { theme: 'speed', charType: 'guide', autoCloseMs: _isOnline() ? (_isOnlineBackground() ? 200 : 1400) : (player.isCpu ? 1300 : 1200) });
    } else {
        sfx.boost(); triggerSpeedLines(false, 1100);
        showToast(`${def.icon} ${player.name} は「${def.name}（サイコロ${def.dice}個）」を使った！`, 6000);
    }

    if (sessionId !== gameSessionId) return;
    await rollDiceAndMove(def.dice, sessionId, null, fromOnline);
}

async function executeFlight(player, targetAirport, sessionId = gameSessionId, fromOnline = false) {
    if (sessionId !== gameSessionId) return;
    if (_isOnline() && !fromOnline) {
        isPlayerInputReady = false;
        updateHUD();
        await pushOnlineAction('FLIGHT', { airportCityId: targetAirport.cityId });
        return;
    }

    isPlayerInputReady = false;
    updateHUD();

    player.money -= targetAirport.fare;
    sfx.flight(); triggerSpeedLines(false, 1800); showFloatingMoney(-targetAirport.fare);
    showToast(`✈️ ${player.name} が ${targetAirport.name} へ国際線フライト離陸！`, 6000);
    updateHUD();

    const originPos = player.pos;
    const fromNode = nodes[originPos], toNode = nodes[targetAirport.nodeIndex];

    if (!_isOnlineBackground()) {
        if (player.kartObj) player.kartObj.group.visible = false;
        flightJet3D.visible = true;

        const dur = 1650, t0 = performance.now();
        activeFlightState = { x: fromNode.x, y: LAYER_Y.KART, z: fromNode.z };

        while (true) {
            if (sessionId !== gameSessionId) { flightJet3D.visible = false; activeFlightState = null; return; }
            const t = Math.min(1, (performance.now() - t0) / dur);
            const x = fromNode.x + (toNode.x - fromNode.x) * t;
            const z = fromNode.z + (toNode.z - fromNode.z) * t;
            const y = LAYER_Y.KART + Math.sin(t * Math.PI) * 28;
            flightJet3D.position.set(x, y, z);
            flightJet3D.lookAt(toNode.x, LAYER_Y.KART + Math.sin(Math.min(1, t + 0.05) * Math.PI) * 28, toNode.z);
            activeFlightState.x = x; activeFlightState.y = y; activeFlightState.z = z;
            if (t >= 1 || _isOnlineBackground()) break;
            await new Promise(r => {
                let done = false;
                const finish = () => { if (!done) { done = true; r(); } };
                requestAnimationFrame(finish);
                setTimeout(finish, 40);
            });
        }
    }

    flightJet3D.visible = false;
    activeFlightState = null;
    player.prevPos = -1;
    player.pos = targetAirport.nodeIndex;
    if (player.kartObj) player.kartObj.group.visible = true;
    updateKartPositionsOnSameTile();
    checkBorderCrossing(player, originPos, player.pos);
    updateHUD();

    await resolveArrival(player, sessionId, false);
}

/**
 * ==========================================
 * 4. CPU思考＆ターン終了（上期10月・下期3月決算対応）
 * ==========================================
 */
async function runCpuTurn(player, sessionId) {
    await sleep(600);
    if (sessionId !== gameSessionId) return;
    if (_isOnline() && !_canControl()) return;

    const distToGoal = gameState.goalDistMap ? gameState.goalDistMap[player.pos] : 99;
    const curNode = nodes[player.pos];
    const others = gameState.players.filter(p => p.index !== player.index);
    const vulnerableOthers = others.filter(p => !hasActiveNoah(p));

    // 目的地到着カード：所持していれば最優先で発動して即ゴール
    const goalWarpIdx = player.cards.indexOf('goalwarp');
    if (goalWarpIdx >= 0) {
        await useCard(player, goalWarpIdx, sessionId);
        return;
    }

    // サイコロの目指定カード：目的地まで1〜10マスの射程内なら確定ゴールを狙う
    const fixedIdx = player.cards.indexOf('fixeddice');
    if (fixedIdx >= 0 && distToGoal >= 1 && distToGoal <= 10) {
        const goalCity = cityMap[gameState.goalCityId];
        const goalNodeIdx = goalCity ? goalCity.nodeIndex : -1;
        if (goalNodeIdx >= 0) {
            let exactRoll = null;
            for (let n = 1; n <= 10; n++) {
                if (findReachablePaths(player.pos, n, player.prevPos).has(goalNodeIdx)) {
                    exactRoll = n;
                    break;
                }
            }
            const useProb = player.cpuLevel === 'strong' ? 1.0 : (player.cpuLevel === 'normal' ? 0.9 : 0.65);
            if (exactRoll !== null && Math.random() < useProb) {
                await useCard(player, fixedIdx, sessionId, exactRoll);
                return;
            }
        }
    }

    // 物件ECサイトカード：資金に余裕があり未所有物件が残っていれば発動
    const ecShopIdx = player.cards.indexOf('ecshop');
    if (ecShopIdx >= 0 && hasAnyAvailableProperty()) {
        const minCash = player.cpuLevel === 'strong' ? 4000 : (player.cpuLevel === 'normal' ? 5000 : 7000);
        const useChance = player.cpuLevel === 'strong' ? 0.85 : (player.cpuLevel === 'normal' ? 0.65 : 0.40);
        if (player.money >= minCash && Math.random() < useChance) {
            await useCard(player, ecShopIdx, sessionId);
            return;
        }
    }

    if (player.cards.length > 0 && others.length > 0) {
        // YKカード：防御されていない他プレイヤーを含め自分が1位でない時に発動
        const ykIdx = player.cards.indexOf('yk');
        if (ykIdx >= 0 && vulnerableOthers.length > 0) {
            const myAssets = calcPlayerAssets(player.index);
            const maxOtherAssets = Math.max(...vulnerableOthers.map(o => calcPlayerAssets(o.index)));
            if (myAssets < maxOtherAssets) {
                await useCard(player, ykIdx, sessionId);
                return;
            }
        }

        // なすりつけカード（ノア所持者は避ける）
        const passIdx = player.cards.indexOf('passbonby');
        if (passIdx >= 0 && gameState.bonbyOwnerIndex === player.index && vulnerableOthers.length > 0) {
            if (Math.random() < (player.cpuLevel === 'weak' ? 0.6 : 0.95)) {
                const target = [...vulnerableOthers].sort((a, b) => calcPlayerAssets(b.index) - calcPlayerAssets(a.index))[0];
                await useCard(player, passIdx, sessionId, target.index);
                return;
            }
        }

        // 物件強奪カード：ノア未所持で最も高額な物件を持つ他プレイヤーを狙う
        const propStealIdx = player.cards.indexOf('propsteal');
        if (propStealIdx >= 0 && vulnerableOthers.length > 0) {
            let bestTargetIdx = -1;
            let bestPrice = -1;
            vulnerableOthers.forEach(t => {
                const tops = getTopPropertyCandidates(t.index);
                if (tops.length > 0 && tops[0].item.price > bestPrice) {
                    bestPrice = tops[0].item.price;
                    bestTargetIdx = t.index;
                }
            });
            const useChance = player.cpuLevel === 'strong' ? 0.9 : (player.cpuLevel === 'normal' ? 0.7 : 0.45);
            if (bestTargetIdx >= 0 && Math.random() < useChance) {
                await useCard(player, propStealIdx, sessionId, bestTargetIdx);
                return;
            }
        }

        // カード強奪カード（ノア所持者からはノア自体のみ狙う）
        const cardStealIdx = player.cards.indexOf('cardsteal');
        if (cardStealIdx >= 0) {
            const priority = {
                noah: 140, goalwarp: 130, yk: 120, rocket: 100, propsteal: 90, fixeddice: 88, ecshop: 86, linear: 85, steal: 80, cardsteal: 75, shinkansen: 70,
                passbonby: gameState.bonbyOwnerIndex === player.index ? 95 : 40,
                hiroshima: 60, bullet: 50, express: 35
            };
            let bestPick = null, bestVal = -1;
            others.forEach(t => {
                const protectedByNoah = hasActiveNoah(t);
                t.cards.forEach((cid, cIdx) => {
                    if (protectedByNoah && cid !== 'noah') return;
                    const val = priority[cid] || 20;
                    if (val > bestVal) { bestVal = val; bestPick = { targetIndex: t.index, cardIndex: cIdx }; }
                });
            });
            const minVal = player.cpuLevel === 'strong' ? 60 : (player.cpuLevel === 'normal' ? 45 : 20);
            const useChance = player.cpuLevel === 'strong' ? 0.85 : (player.cpuLevel === 'normal' ? 0.65 : 0.4);
            if (bestPick && bestVal >= minVal && Math.random() < useChance) {
                await useCard(player, cardStealIdx, sessionId, bestPick);
                return;
            }
        }

        // 現金強奪カード（ノア未所持者が対象）
        const stealIdx = player.cards.indexOf('steal');
        if (stealIdx >= 0 && vulnerableOthers.length > 0) {
            const richest = [...vulnerableOthers].sort((a, b) => b.money - a.money)[0];
            const threshold = player.cpuLevel === 'strong' ? 4000 : 2500;
            const useChance = player.cpuLevel === 'strong' ? 0.85 : (player.cpuLevel === 'normal' ? 0.6 : 0.35);
            if (richest && richest.money >= threshold && Math.random() < useChance) {
                await useCard(player, stealIdx, sessionId, richest.index);
                return;
            }
        }

        // 広島異動カード（ノア未所持者が対象）
        const hiroIdx = player.cards.indexOf('hiroshima');
        if (hiroIdx >= 0 && gameState.goalDistMap && vulnerableOthers.length > 0) {
            const hiroDist = gameState.goalDistMap[cityMap['hiroshima'].nodeIndex];
            const closestRival = [...vulnerableOthers].sort((a, b) => gameState.goalDistMap[a.pos] - gameState.goalDistMap[b.pos])[0];
            const rivalDist = closestRival ? gameState.goalDistMap[closestRival.pos] : 999;
            const useChance = player.cpuLevel === 'strong' ? 0.8 : (player.cpuLevel === 'normal' ? 0.55 : 0.3);
            if (closestRival && rivalDist < 14 && hiroDist > rivalDist + 8 && Math.random() < useChance) {
                await useCard(player, hiroIdx, sessionId, closestRival.index);
                return;
            }
        }
    }

    if (curNode.city && curNode.city.airport && player.cpuLevel !== 'weak' && distToGoal > 28) {
        let bestAp = null, bestDist = distToGoal - 16;
        airports.forEach(ap => {
            if (ap.nodeIndex === player.pos || player.money < ap.fare + 2000) return;
            const d = gameState.goalDistMap ? gameState.goalDistMap[ap.nodeIndex] : 999;
            if (d < bestDist) { bestDist = d; bestAp = ap; }
        });
        if (bestAp) { await executeFlight(player, bestAp, sessionId); return; }
    }

    const moveCardIndices = player.cards
        .map((cid, idx) => ({ cid, idx, def: CARD_DEFS[cid] }))
        .filter(item => item.def && item.def.type === 'move' && !item.def.fixedDice && !item.def.goalWarp);

    if (moveCardIndices.length > 0) {
        const useProb = player.cpuLevel === 'strong' ? 0.85 : (player.cpuLevel === 'normal' ? 0.55 : 0.25);
        if (distToGoal > 8 && Math.random() < useProb) {
            let bestIdx = moveCardIndices[0].idx, bestScore = -999;
            moveCardIndices.forEach(({ idx, def }) => {
                const score = -Math.abs(distToGoal - def.dice * 5.5);
                if (score > bestScore) { bestScore = score; bestIdx = idx; }
            });
            await useCard(player, bestIdx, sessionId);
            return;
        }
    }

    await rollDiceAndMove(1, sessionId);
}

function chooseCpuRoute(player, reachableMap, goalNodeIdx) {
    const entries = Array.from(reachableMap.entries());
    if (reachableMap.has(goalNodeIdx)) return reachableMap.get(goalNodeIdx);
    if (player.cpuLevel === 'weak' && Math.random() < 0.45) {
        return entries[Math.floor(Math.random() * entries.length)][1];
    }

    const bonbyWeight = player.cpuLevel === 'strong' ? 180 : (player.cpuLevel === 'normal' ? 100 : 35);
    const kingMul = gameState.bonbyIsKing ? 1.4 : 1.0;

    let bestPath = entries[0][1], bestScore = -1e9;
    entries.forEach(([nodeIdx, path]) => {
        let score = -(gameState.goalDistMap ? gameState.goalDistMap[nodeIdx] : 100) * 10;
        const n = nodes[nodeIdx];
        if (n.kind === 'blue') score += 4;
        if (n.kind === 'green' || n.kind === 'yellow') score += 3;
        if (n.kind === 'red') score -= 5;

        // すれ違いによる憑依キャラ移動を事前シミュレーションしてルート評価
        if (gameState.bonbyOwnerIndex >= 0 && gameState.players.length >= 2) {
            let simOwner = gameState.bonbyOwnerIndex;
            for (let s = 1; s < path.length; s++) {
                const stepNode = path[s];
                const othersHere = gameState.players.filter(p => p.index !== player.index && p.pos === stepNode);
                if (othersHere.length === 0) continue;
                if (simOwner === player.index) {
                    const target = [...othersHere].sort((a, b) => calcPlayerAssets(b.index) - calcPlayerAssets(a.index))[0];
                    if (!hasActiveNoah(target)) simOwner = target.index;
                } else if (othersHere.some(p => p.index === simOwner)) {
                    if (!hasActiveNoah(player)) simOwner = player.index;
                }
            }
            if (gameState.bonbyOwnerIndex === player.index && simOwner !== player.index) {
                score += bonbyWeight * kingMul;
            } else if (gameState.bonbyOwnerIndex !== player.index && simOwner === player.index) {
                score -= bonbyWeight * kingMul * 1.2;
            }
        }

        if (player.cpuLevel === 'normal') score += (Math.random() - 0.5) * 14;
        if (score > bestScore) { bestScore = score; bestPath = path; }
    });
    return bestPath;
}

async function endTurn(sessionId) {
    if (sessionId !== gameSessionId || !gameState.running) return;
    gameState.turnIndex++;

    if (gameState.turnIndex >= gameState.players.length) {
        gameState.turnIndex = 0;
        if (gameState.month === 10) {
            // 上期決算（10月終了時・50%支給）
            const settleTimer = _isOnline()
                ? setTimeout(() => { if (pendingSettlementResolver) pendingSettlementResolver(); }, _isOnlineBackground() ? 300 : 6000)
                : null;
            await openSettlementModal(false, false, 'first');
            if (settleTimer) clearTimeout(settleTimer);
            if (sessionId !== gameSessionId) return;
            gameState.month = 11;
        } else if (gameState.month === 3) {
            // 下期決算（3月終了時・50%支給／最終年は総合優勝発表）
            const isFinalYear = (gameState.year >= gameState.maxYears);
            const settleTimer = (_isOnline() && !isFinalYear)
                ? setTimeout(() => { if (pendingSettlementResolver) pendingSettlementResolver(); }, _isOnlineBackground() ? 300 : 6000)
                : null;
            await openSettlementModal(isFinalYear, false, 'second');
            if (settleTimer) clearTimeout(settleTimer);
            if (sessionId !== gameSessionId) return;
            if (isFinalYear) { returnToTitle(); return; }
            gameState.year++;
            gameState.month = 4;
        } else {
            gameState.month = (gameState.month % 12) + 1;
        }
        cleanupExpiredNoahCards();
    }

    if (_isOnline()) {
        if (typeof saveOnlineSnapshot === 'function') saveOnlineSnapshot();
    } else {
        saveGame();
    }
    updateHUD();
    await _animSleep(320);
    beginTurn(sessionId);
}

/**
 * ==========================================
 * 5. UIイベントバインド＆初期化エントリーポイント
 * ==========================================
 */
function bindClick(id, handler) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', handler);
}

function bindUIEvents() {
    document.querySelectorAll('.year-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            sfx.click();
            const y = Number(btn.dataset.years);
            setupConfig.maxYears = y;
            const lbl = document.getElementById('selected-years-label');
            if (lbl) lbl.textContent = `${y}年決戦`;
            document.querySelectorAll('.year-btn').forEach(b => {
                const active = Number(b.dataset.years) === y;
                b.className = `year-btn game-btn py-2 rounded-xl text-xs sm:text-sm font-black ${active ? 'bg-cyan-500 text-slate-950' : 'bg-slate-700 text-slate-200'}`;
            });
        });
    });

    document.querySelectorAll('.count-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            sfx.click();
            const c = Number(btn.dataset.count);
            setupConfig.playerCount = c;
            document.querySelectorAll('.count-btn').forEach(b => {
                const active = Number(b.dataset.count) === c;
                b.className = `count-btn game-btn py-1.5 rounded-xl text-xs sm:text-sm font-black ${active ? 'bg-cyan-500 text-slate-950' : 'bg-slate-700 text-slate-200'}`;
            });
            renderSetupSlots();
        });
    });

    bindClick('preset-solo', () => {
        sfx.click();
        setupConfig.slots.forEach((s, i) => {
            s.isCpu = (i > 0);
            s.name = s.isCpu ? getCpuFixedName(i) : (s.humanName || DEFAULT_NAMES[i]);
        });
        renderSetupSlots();
    });
    bindClick('preset-human', () => {
        sfx.click();
        setupConfig.slots.forEach((s, i) => {
            s.isCpu = false;
            s.name = s.humanName || DEFAULT_NAMES[i];
        });
        renderSetupSlots();
    });
    bindClick('preset-cpu', () => {
        sfx.click();
        setupConfig.slots.forEach((s, i) => {
            s.isCpu = true;
            s.name = getCpuFixedName(i);
        });
        renderSetupSlots();
    });

    bindClick('btn-start-new', startNewGame);
    bindClick('btn-start-continue', continueSavedGame);
    bindClick('btn-to-title', returnToTitle);

    if (typeof buildDemoMenu === 'function') buildDemoMenu();
    bindClick('btn-open-demo-modal', () => { ensureAudio(); sfx.click(); const m = document.getElementById('demo-modal'); if (m) m.classList.remove('hidden'); });
    bindClick('btn-demo-modal-close', () => { sfx.click(); const m = document.getElementById('demo-modal'); if (m) m.classList.add('hidden'); });

    const camBtn = document.getElementById('btn-camera-mode');
    const updateCamLabel = () => {
        if (!camBtn) return;
        camBtn.textContent = cameraMode === 'follow' ? '🎥 追跡カメラ' : (cameraMode === 'wide' ? '🔭 引きカメラ' : '🗺️ 全体俯瞰');
    };
    bindClick('btn-camera-mode', () => {
        sfx.click();
        cameraMode = cameraMode === 'follow' ? 'wide' : (cameraMode === 'wide' ? 'overview' : 'follow');
        zoomFactor = 1.0;
        updateCamLabel();
    });

    bindClick('minimap-canvas', () => {
        sfx.click();
        cameraMode = (cameraMode === 'overview') ? 'wide' : 'overview';
        zoomFactor = 1.0;
        updateCamLabel();
    });

    bindClick('btn-zoom-out', () => { sfx.click(); zoomFactor = Math.min(3.2, zoomFactor * 1.2); });
    bindClick('btn-zoom-in', () => { sfx.click(); zoomFactor = Math.max(0.45, zoomFactor * 0.82); });

    bindClick('btn-bgm-toggle', (e) => {
        ensureAudio(); bgmEnabled = !bgmEnabled;
        if (bgmMasterGain && audioCtx) bgmMasterGain.gain.setTargetAtTime(bgmEnabled ? 0.16 : 0.0, audioCtx.currentTime, 0.05);
        e.currentTarget.textContent = bgmEnabled ? '🎵 BGM ON' : '🔇 BGM OFF';
    });
    bindClick('btn-se-toggle', (e) => {
        ensureAudio(); seEnabled = !seEnabled;
        if (seMasterGain && audioCtx) seMasterGain.gain.setTargetAtTime(seEnabled ? 0.28 : 0.0, audioCtx.currentTime, 0.05);
        e.currentTarget.textContent = seEnabled ? '🔊 SE ON' : '🔇 SE OFF';
    });

    bindClick('btn-roll-dice', () => {
        if (!isPlayerInputReady) return;
        sfx.click();
        rollDiceAndMove(1, gameSessionId);
    });

    bindClick('btn-open-cards', () => {
        if (!isPlayerInputReady) return;
        sfx.click();
        const player = gameState.players[gameState.turnIndex];
        const modal = document.getElementById('card-modal');
        const titleEl = modal.querySelector('h3');
        if (titleEl) titleEl.textContent = '🎴 所持カード一覧（最大8枚）';

        const list = document.getElementById('card-list');
        list.innerHTML = '';
        const othersHaveCards = gameState.players.some(p => p.index !== player.index && p.cards.length > 0);
        const othersHaveProps = gameState.players.some(p => p.index !== player.index && getTopPropertyCandidates(p.index).length > 0);
        const anyAvailProp = hasAnyAvailableProperty();

        if (player.cards.length === 0) {
            list.innerHTML = '<div class="text-center text-slate-400 text-sm py-6">現在所持しているカードはありません。<br>白マスに止まると必ずカードが手に入ります！</div>';
        } else {
            player.cards.forEach((cid, idx) => {
                const def = CARD_DEFS[cid];
                if (!def) return;
                let canUse = true, disableReason = '';
                const isPassive = !!def.passive;
                const isShop = !!(def.ecShop || def.type === 'shop');

                if (isPassive) {
                    canUse = false;
                    disableReason = `※所持中自動発動（${getNoahUntilLabel(player)}まで有効）`;
                } else if (isShop && !anyAvailProp) {
                    canUse = false;
                    disableReason = '※購入できる未所有物件がありません';
                } else if (cid === 'passbonby' && gameState.bonbyOwnerIndex !== player.index) {
                    canUse = false; disableReason = `※${CHAR_NAMES.bonby}・${CHAR_NAMES.king}憑依中のみ使用可`;
                } else if (cid === 'cardsteal' && !othersHaveCards) {
                    canUse = false; disableReason = '※カードを持つ他プレイヤーが必要';
                } else if (cid === 'propsteal' && !othersHaveProps) {
                    canUse = false; disableReason = '※物件を持つ他プレイヤーが必要';
                } else if ((cid === 'steal' || cid === 'passbonby' || cid === 'propsteal' || cid === 'yk') && gameState.players.length < 2) {
                    canUse = false; disableReason = '※他プレイヤーが必要';
                }

                const isAttack = (def.type === 'attack');
                const badgeCls = isPassive
                    ? 'bg-sky-400/25 text-sky-200 border border-sky-300/60'
                    : (isShop
                        ? 'bg-emerald-400/25 text-emerald-200 border border-emerald-300/60'
                        : (isAttack
                            ? 'bg-rose-500/30 text-rose-300 border border-rose-400/50'
                            : (def.goalWarp ? 'bg-amber-400/25 text-amber-200 border border-amber-300/60' : 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/50')));
                const badgeTxt = isPassive ? '自動防御' : (isShop ? 'ECショップ' : (isAttack ? '妨害・特殊' : (def.goalWarp ? '激レア移動' : '移動系')));

                const row = document.createElement('div');
                row.className = 'bg-slate-800 border border-slate-700 rounded-2xl p-3 flex items-center justify-between gap-2';
                row.innerHTML = `
                    <div>
                        <div class="flex items-center gap-1.5 font-black text-sm text-white">
                            <span>${def.icon} ${def.name}</span>
                            <span class="px-1.5 py-0.5 rounded-md text-[10px] font-black ${badgeCls}">${badgeTxt}</span>
                        </div>
                        <div class="text-xs text-slate-300 mt-0.5">${def.desc}</div>
                        ${disableReason ? `<div class="text-[11px] font-bold ${isPassive ? 'text-sky-300' : 'text-amber-300'} mt-0.5">${disableReason}</div>` : ''}
                    </div>
                `;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.disabled = !canUse;
                btn.className = `game-btn px-3.5 py-1.5 rounded-xl font-black text-xs shrink-0 ${isPassive ? 'bg-sky-500/40 text-sky-100' : (isShop ? 'bg-emerald-400 text-slate-950' : (isAttack ? 'bg-rose-500 text-white' : (def.goalWarp ? 'bg-amber-400 text-slate-950' : 'bg-cyan-400 text-slate-950')))}`;
                btn.textContent = isPassive ? '発動中' : '使う';
                btn.onclick = () => { modal.classList.add('hidden'); useCard(player, idx, gameSessionId); };
                row.appendChild(btn);
                list.appendChild(row);
            });
        }
        modal.classList.remove('hidden');
    });

    bindClick('btn-card-close', () => { sfx.click(); document.getElementById('card-modal').classList.add('hidden'); });
    bindClick('btn-target-cancel', () => { sfx.click(); if (pendingTargetResolver) pendingTargetResolver(null); });

    bindClick('btn-open-flight', () => {
        if (!isPlayerInputReady) return;
        sfx.click();
        const player = gameState.players[gameState.turnIndex];
        const curAp = nodes[player.pos].city ? nodes[player.pos].city.airport : null;
        if (!curAp) return;

        document.getElementById('flight-origin-title').textContent = `✈️ ${curAp.name} (${curAp.code})`;
        const list = document.getElementById('flight-list');
        list.innerHTML = '';

        airports.forEach(ap => {
            if (ap.nodeIndex === player.pos) return;
            const dist = gameState.goalDistMap ? gameState.goalDistMap[ap.nodeIndex] : '--';
            const row = document.createElement('div');
            row.className = 'bg-slate-800 border border-slate-700 rounded-2xl p-3 flex items-center justify-between gap-2';
            row.innerHTML = `
                <div>
                    <div class="font-black text-sm text-white">${ap.country} ${ap.name} (${ap.code})</div>
                    <div class="text-xs text-slate-300">運賃: <span class="text-amber-300 font-bold">${formatMoney(ap.fare)}</span> ／ 目的地まで残 ${dist}マス</div>
                </div>
            `;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.disabled = player.money < ap.fare;
            btn.className = 'game-btn px-3.5 py-1.5 rounded-xl bg-fuchsia-400 text-slate-950 font-black text-xs shrink-0';
            btn.textContent = '搭乗';
            btn.onclick = () => {
                document.getElementById('flight-modal').classList.add('hidden');
                executeFlight(player, ap, gameSessionId);
            };
            row.appendChild(btn);
            list.appendChild(row);
        });
        document.getElementById('flight-modal').classList.remove('hidden');
    });

    bindClick('btn-flight-close', () => { sfx.click(); document.getElementById('flight-modal').classList.add('hidden'); });
    bindClick('btn-prop-close', () => { sfx.click(); if (pendingPropResolver) pendingPropResolver(); });
    bindClick('btn-cutin-close', () => { sfx.click(); if (pendingCutinResolver) pendingCutinResolver(); });
    bindClick('btn-settlement-close', () => { sfx.click(); if (pendingSettlementResolver) pendingSettlementResolver(); });
}

window.onload = function () {
    try {
        buildWorldGraph();
        initThree();
        initHudLayout();
        updateBonby3DAppearance(false);
        renderSetupSlots();
        refreshSaveInfoUI();
        bindUIEvents();
        if (typeof bindOnlineEvents === 'function') bindOnlineEvents();
        animate();
    } catch (err) {
        console.error('Initialization error:', err);
        const fallback = document.createElement('div');
        fallback.className = 'fixed inset-0 z-[500] flex items-center justify-center bg-slate-950 text-rose-400 p-6 text-center font-bold';
        fallback.textContent = '3D描画の初期化でエラーが発生しました: ' + err.message;
        document.body.appendChild(fallback);
    }
};