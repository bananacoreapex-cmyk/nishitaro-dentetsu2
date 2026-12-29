'use strict';

/**
 * ==========================================
 * オンライン対戦・Firebase Realtime Database 同期エンジン (online.js)
 * ==========================================
 */

const ONLINE_UID_KEY = 'nishitaro_dentetsu2_online_uid_v1';
const ONLINE_ROOM_KEY = 'nishitaro_dentetsu2_online_room_v1';

// シード付き擬似乱数生成器（Mulberry32：全端末でサイコロ・イベント結果を完全一致させる）
let _prngState = (Date.now() >>> 0) || 123456789;

function setGameSeed(seed) {
    _prngState = (Number(seed) >>> 0) || 123456789;
}

function makeRandomSeed() {
    return ((Math.random() * 0xFFFFFFFF) >>> 0) || 987654321;
}

function gameRandom() {
    if (!onlineState.active) {
        return Math.random();
    }
    _prngState = (_prngState + 0x6D2B79F5) >>> 0;
    let t = _prngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function gameRandInt(maxExclusive) {
    return Math.floor(gameRandom() * maxExclusive);
}

const onlineState = {
    initialized: false,
    active: false,                // オンライン対戦プレイ中か
    inLobby: false,               // 待機ロビー表示中か
    uid: null,                    // Firebase Auth 匿名UID
    roomId: null,                 // 6桁ルームコード
    mySlotIndex: -1,              // 自分が着席しているスロット (0〜5)
    isHost: false,                // ルームホスト権限を持つか
    roomMeta: null,
    slots: {},
    presence: {},
    lastActionKey: '',
    appliedKeys: new Set(),
    executedStamps: new Set(),    // すでに実行済みのターン識別子（過去ターンの重複実行防止）
    actionQueue: Promise.resolve(),
    turnBusy: false,              // 現在のターン処理が進行中か
    syncing: false,               // スナップショット同期処理中フラグ
    visibilityBound: false,       // タブ復帰リスナー登録済みフラグ
    pendingRouteWaiter: null,
    pendingPropWaiter: null,
    bufferedRoute: null,          // { turnStamp, path }
    bufferedPropEndStamp: '',
    pendingYkWaiters: new Map(),  // targetIndex -> { targetIndex, fallbackIdx, resolve, timer }
    bufferedYkPicks: {},          // { 'turnStamp:targetIndex': { pickedIndex, avoided } }
    roomRef: null,
    actionsRef: null,
    presenceRef: null,
    connRef: null
};

function getCurrentTurnStamp() {
    return `${gameState.year}-${gameState.month}-${gameState.turnIndex}`;
}

function clearPendingYkWaiters() {
    if (!onlineState.pendingYkWaiters) return;
    onlineState.pendingYkWaiters.forEach(w => {
        if (w.timer) clearTimeout(w.timer);
    });
    onlineState.pendingYkWaiters.clear();
}

function updateMySlotIndexFromSlots(uid) {
    if (!uid || !onlineState.slots) {
        onlineState.mySlotIndex = -1;
        return;
    }
    let foundSlot = -1;
    for (let i = 0; i < 6; i++) {
        const s = onlineState.slots[i];
        if (s && s.ownerUid === uid) {
            foundSlot = i;
            break;
        }
    }
    onlineState.mySlotIndex = foundSlot;
}

// Firebase 初期化 ＆ 匿名ログイン
async function ensureFirebaseAuth() {
    if (!window.firebase || !window.FIREBASE_CONFIG) {
        throw new Error('Firebase SDK または firebase-config.js が読み込まれていません。');
    }
    if (!firebase.apps.length) {
        firebase.initializeApp(window.FIREBASE_CONFIG);
    }
    if (!onlineState.initialized) {
        onlineState.initialized = true;
    }
    const auth = firebase.auth();
    if (!auth.currentUser) {
        const cred = await auth.signInAnonymously();
        onlineState.uid = cred.user.uid;
    } else {
        onlineState.uid = auth.currentUser.uid;
    }
    try {
        localStorage.setItem(ONLINE_UID_KEY, onlineState.uid);
    } catch (e) {}
    return onlineState.uid;
}

function isOnlineMode() {
    return !!onlineState.active;
}

function isMyOnlineTurn() {
    if (!onlineState.active) return true;
    return gameState.turnIndex === onlineState.mySlotIndex;
}

// 現在の手番プレイヤーの操作権を自分が持っているか
function canControlCurrentTurn() {
    if (!onlineState.active) return true;
    const cur = gameState.players[gameState.turnIndex];
    if (!cur) return false;
    if (cur.index === onlineState.mySlotIndex && !cur.isCpu) return true;
    if (onlineState.isHost && (cur.isCpu || !isPlayerConnected(cur.index))) return true;
    return false;
}

function isPlayerConnected(slotIdx) {
    if (!onlineState.active) return true;
    const slot = onlineState.slots ? onlineState.slots[slotIdx] : null;
    if (!slot || !slot.ownerUid) return false;
    return !!(onlineState.presence && onlineState.presence[slot.ownerUid]);
}

function generateRoomCode() {
    // 母音(A,E,I,O,U)と紛らわしい文字(0,1)を除外し、不適切な単語の偶然生成を防止
    const chars = 'BCDFGHJKLMNPQRSTVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
}

function getInviteUrl(roomId) {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    return url.toString();
}

function setOnlineStatusText(msg, isError = false) {
    const el = document.getElementById('online-status-msg');
    if (!el) return;
    el.textContent = msg;
    el.className = `text-xs font-bold text-center min-h-[1.25rem] ${isError ? 'text-rose-400' : 'text-cyan-300'}`;
}

// 受信アクションの振り分け共通処理
function enqueueOnlineAction(key, action) {
    if (!key || !action) return;
    if (onlineState.appliedKeys.has(key)) return;
    if (onlineState.lastActionKey && key <= onlineState.lastActionKey) return;
    onlineState.appliedKeys.add(key);

    if (
        action.type === 'CHOOSE_ROUTE' ||
        action.type === 'BUY_PROP' ||
        action.type === 'END_PROP' ||
        action.type === 'YK_PICK'
    ) {
        processOnlineAction(key, action).catch(err => console.error('[OnlineSubActionError]', err));
        return;
    }

    onlineState.actionQueue = onlineState.actionQueue
        .then(() => processOnlineAction(key, action))
        .catch(err => {
            console.error('[OnlineActionError]', err);
            onlineState.turnBusy = false;
            showToast(`⚠️ 同期エラーが発生しました: ${err.message}`, 5000);
        });
}

// ルーム新規作成（ホスト）
async function createOnlineRoom() {
    try {
        setOnlineStatusText('Firebase に接続中...');
        const uid = await ensureFirebaseAuth();
        const db = firebase.database();

        let roomId = '';
        for (let attempt = 0; attempt < 6; attempt++) {
            const candidate = generateRoomCode();
            const snap = await db.ref(`rooms/${candidate}/meta`).once('value');
            if (!snap.exists()) {
                roomId = candidate;
                break;
            }
        }
        if (!roomId) throw new Error('ルーム番号の生成に失敗しました。再度お試しください。');

        const myNameInput = document.getElementById('online-player-name');
        const myName = (myNameInput && myNameInput.value.trim()) || DEFAULT_NAMES[0];

        const initialSlots = {};
        for (let i = 0; i < 6; i++) {
            if (i === 0) {
                initialSlots[i] = {
                    name: myName,
                    colorId: KART_COLORS[0].id,
                    isCpu: false,
                    cpuLevel: 'normal',
                    ownerUid: uid,
                    ready: true
                };
            } else {
                initialSlots[i] = {
                    name: getCpuFixedName(i),
                    colorId: KART_COLORS[i].id,
                    isCpu: true,
                    cpuLevel: i % 2 === 0 ? 'strong' : 'normal',
                    ownerUid: null,
                    ready: true
                };
            }
        }

        const roomPayload = {
            meta: {
                hostUid: uid,
                status: 'lobby',
                maxYears: setupConfig.maxYears || 3,
                playerCount: Math.max(2, setupConfig.playerCount || 3),
                createdAt: firebase.database.ServerValue.TIMESTAMP
            },
            slots: initialSlots
        };

        await db.ref(`rooms/${roomId}`).set(roomPayload);
        await attachToRoom(roomId);
        setOnlineStatusText(`ルーム ${roomId} を作成しました！招待URLを友人に共有してください。`);
    } catch (err) {
        console.error(err);
        setOnlineStatusText(`ルーム作成エラー: ${err.message}`, true);
    }
}

// 既存ルームへ参加（ゲスト or 再接続復帰）
async function joinOnlineRoom(rawCode) {
    try {
        const roomId = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (roomId.length < 4) {
            setOnlineStatusText('6桁のルームコードを入力してください。', true);
            return;
        }

        setOnlineStatusText(`ルーム ${roomId} に接続中...`);
        const uid = await ensureFirebaseAuth();
        const db = firebase.database();
        const roomSnap = await db.ref(`rooms/${roomId}`).once('value');
        if (!roomSnap.exists()) {
            setOnlineStatusText(`ルーム「${roomId}」が見つかりません。コードを確認してください。`, true);
            return;
        }

        const roomData = roomSnap.val();
        const meta = roomData.meta || {};
        const slots = roomData.slots || {};
        const pCount = meta.playerCount || 3;

        // 1. すでに自分が着席していたスロットがあれば再接続復帰
        let targetSlot = -1;
        for (let i = 0; i < 6; i++) {
            if (slots[i] && slots[i].ownerUid === uid) {
                targetSlot = i;
                break;
            }
        }

        // 2. 新規入室（ロビー待機中のみ空きスロットまたはCPU枠へ着席）
        if (targetSlot === -1) {
            if (meta.status !== 'lobby') {
                setOnlineStatusText('このルームはすでに対戦開始済みです（途中参加不可）。', true);
                return;
            }
            const myNameInput = document.getElementById('online-player-name');
            const myName = (myNameInput && myNameInput.value.trim()) || '';

            for (let i = 0; i < pCount; i++) {
                const s = slots[i];
                if (s && !s.isCpu && !s.ownerUid) {
                    targetSlot = i;
                    break;
                }
            }
            if (targetSlot === -1) {
                for (let i = 0; i < pCount; i++) {
                    const s = slots[i];
                    if (s && s.isCpu) {
                        targetSlot = i;
                        break;
                    }
                }
            }
            if (targetSlot === -1) {
                setOnlineStatusText('満員のため入室できませんでした。', true);
                return;
            }

            const assignedName = myName || DEFAULT_NAMES[targetSlot] || `社長${targetSlot + 1}`;
            await db.ref(`rooms/${roomId}/slots/${targetSlot}`).update({
                name: assignedName,
                isCpu: false,
                ownerUid: uid,
                ready: true
            });
        }

        await attachToRoom(roomId);
        setOnlineStatusText(`ルーム ${roomId} に入室しました！（スロット${onlineState.mySlotIndex + 1}）`);
    } catch (err) {
        console.error(err);
        setOnlineStatusText(`入室エラー: ${err.message}`, true);
    }
}

// ルーム監視＆プレゼンス（切断検知）登録
async function attachToRoom(roomId) {
    detachFromRoom(false);

    const uid = await ensureFirebaseAuth();
    const db = firebase.database();

    onlineState.roomId = roomId;
    onlineState.inLobby = true;
    onlineState.roomRef = db.ref(`rooms/${roomId}`);
    onlineState.actionsRef = db.ref(`rooms/${roomId}/actions`);
    onlineState.presenceRef = db.ref(`rooms/${roomId}/presence/${uid}`);
    onlineState.connRef = db.ref('.info/connected');

    try {
        localStorage.setItem(ONLINE_ROOM_KEY, roomId);
        const url = new URL(window.location.href);
        url.searchParams.set('room', roomId);
        window.history.replaceState({}, '', url.toString());
    } catch (e) {}

    // 接続状態監視（切断時にpresenceを自動削除）
    onlineState.connRef.on('value', (snap) => {
        if (snap.val() === true && onlineState.presenceRef) {
            onlineState.presenceRef.onDisconnect().remove();
            onlineState.presenceRef.set({
                online: true,
                at: firebase.database.ServerValue.TIMESTAMP
            });
        }
    });

    // ルーム全体（meta / slots / presence）のリアルタイム監視
    onlineState.roomRef.on('value', (snap) => {
        if (!snap.exists()) return;
        const data = snap.val();
        onlineState.roomMeta = data.meta || {};
        onlineState.slots = data.slots || {};
        onlineState.presence = data.presence || {};

        updateMySlotIndexFromSlots(uid);
        claimHostIfNeeded();

        if (onlineState.inLobby) {
            renderOnlineLobby();
        }

        if (onlineState.active && gameState.running) {
            syncOnlinePlayersConnectionState();
            updateHUD();
        }
    });

    onlineState.lastActionKey = '';
    onlineState.appliedKeys = new Set();
    onlineState.executedStamps = new Set();
    onlineState.actionQueue = Promise.resolve();
    onlineState.turnBusy = false;
    onlineState.syncing = false;
    onlineState.bufferedRoute = null;
    onlineState.bufferedPropEndStamp = '';
    clearPendingYkWaiters();
    onlineState.bufferedYkPicks = {};

    // 途中再接続時：スナップショットがあれば盤面を即復元
    const initSnap = await onlineState.roomRef.once('value');
    const initVal = initSnap.val() || {};
    onlineState.roomMeta = initVal.meta || {};
    onlineState.slots = initVal.slots || {};
    onlineState.presence = initVal.presence || {};
    updateMySlotIndexFromSlots(uid);
    claimHostIfNeeded();

    if (initVal.meta && initVal.meta.status === 'playing' && initVal.snapshot) {
        await restoreFromOnlineSnapshot(initVal.snapshot);
    }

    // 長期戦・多人数でも重くならないよう直近30件のアクションのみ監視
    onlineState.actionsRef.orderByKey().limitToLast(30).on('child_added', (childSnap) => {
        enqueueOnlineAction(childSnap.key, childSnap.val());
    });
}

// 別タブ復帰時（自動）または HUD の「🔄 同期」ボタン（手動）で最新盤面へ同期
async function syncOnlineSnapshotNow(force = false) {
    if (!onlineState.active || !onlineState.roomRef || !gameState.running) return;
    if (onlineState.syncing) return;
    onlineState.syncing = true;

    try {
        const snapVal = (await onlineState.roomRef.child('snapshot').once('value')).val();
        if (!snapVal) {
            if (force) showToast('同期できる最新盤面がまだありません', 3500);
            return;
        }

        const serverStamp = `${snapVal.year || 1}-${snapVal.month || 4}-${snapVal.turnIndex || 0}`;
        const localStamp = getCurrentTurnStamp();
        const serverKey = snapVal.lastActionKey || '';
        const isServerAhead = (serverStamp !== localStamp) || (serverKey && (!onlineState.lastActionKey || serverKey > onlineState.lastActionKey));

        if (!force && !isServerAhead) {
            return;
        }

        await restoreFromOnlineSnapshot(snapVal);

        // スナップショット保存直後に発行された未処理アクションがあれば追いつき再生
        if (onlineState.actionsRef) {
            const recentSnap = await onlineState.actionsRef.orderByKey().limitToLast(15).once('value');
            recentSnap.forEach((childSnap) => {
                enqueueOnlineAction(childSnap.key, childSnap.val());
            });
        }
    } catch (err) {
        console.error('[syncOnlineSnapshotNow Error]', err);
        if (force) showToast(`⚠️ 同期に失敗しました: ${err.message}`, 4500);
    } finally {
        onlineState.syncing = false;
    }
}

// 元ホスト切断時の自動ホスト昇格
function claimHostIfNeeded() {
    if (!onlineState.roomMeta || !onlineState.roomRef || !onlineState.uid) return;
    const hostUid = onlineState.roomMeta.hostUid;
    if (hostUid === onlineState.uid) {
        onlineState.isHost = true;
        return;
    }
    const hostOnline = !!(onlineState.presence && onlineState.presence[hostUid]);
    if (hostOnline) {
        onlineState.isHost = false;
        return;
    }
    const pCount = onlineState.roomMeta.playerCount || 3;
    for (let i = 0; i < pCount; i++) {
        const s = onlineState.slots[i];
        if (s && s.ownerUid && onlineState.presence[s.ownerUid]) {
            if (s.ownerUid === onlineState.uid) {
                onlineState.isHost = true;
                onlineState.roomRef.child('meta/hostUid').set(onlineState.uid);
            } else {
                onlineState.isHost = false;
            }
            return;
        }
    }
}

// 対戦中のプレイヤー切断・再接続を gameState.players に反映
function syncOnlinePlayersConnectionState() {
    if (!onlineState.active || !gameState.running) return;
    const wasControlMine = canControlCurrentTurn();

    gameState.players.forEach((p, idx) => {
        const slot = onlineState.slots[idx];
        if (!slot) return;
        if (slot.isCpu) {
            p.isCpu = true;
            return;
        }
        const connected = !!(slot.ownerUid && onlineState.presence[slot.ownerUid]);
        if (!connected && !p.isCpu) {
            p.isCpu = true;
            p.cpuLevel = 'normal';
            showToast(`⚠️ ${p.name} が切断したため、CPUが自動で代打ちします`, 4500);

            if (idx === gameState.turnIndex && onlineState.isHost && onlineState.pendingPropWaiter) {
                pushOnlineAction('END_PROP', { cityId: '' });
            }
            if (onlineState.isHost && onlineState.pendingYkWaiters && onlineState.pendingYkWaiters.has(idx)) {
                const waiter = onlineState.pendingYkWaiters.get(idx);
                pushOnlineAction('YK_PICK', { targetIndex: idx, pickedIndex: waiter.fallbackIdx });
            }
        } else if (connected && p.isCpu && !slot.isCpu) {
            p.isCpu = false;
            showToast(`🔄 ${p.name} が再接続して復帰しました！`, 4500);
        }
    });

    const cur = gameState.players[gameState.turnIndex];
    const stamp = getCurrentTurnStamp();
    const nowControlMine = canControlCurrentTurn();

    // 自分の手番なのにボタンが無効のまま止まってしまった場合の自動復旧
    if (cur && !cur.isCpu && cur.index === onlineState.mySlotIndex && !isPlayerInputReady && !onlineState.turnBusy && !onlineState.executedStamps.has(stamp)) {
        if (!pendingRouteResolver && !pendingPropResolver && !pendingCutinResolver && !pendingSettlementResolver) {
            isPlayerInputReady = true;
            updateHUD();
        }
    }

    // ホスト昇格や切断代打ち開始で自分の担当になった場合、未着手ターンのみCPU思考を開始
    if (!wasControlMine && nowControlMine && !isPlayerInputReady && !onlineState.turnBusy && !onlineState.executedStamps.has(stamp)) {
        if (cur && cur.isCpu && !pendingRouteResolver && !pendingPropResolver && !onlineState.pendingRouteWaiter && !onlineState.pendingPropWaiter) {
            runCpuTurn(cur, gameSessionId);
        }
    }
}

// ルームから離脱
function detachFromRoom(clearStorage = true) {
    if (onlineState.connRef) {
        onlineState.connRef.off();
        onlineState.connRef = null;
    }
    if (onlineState.presenceRef) {
        onlineState.presenceRef.remove().catch(() => {});
        onlineState.presenceRef = null;
    }
    if (onlineState.actionsRef) {
        onlineState.actionsRef.off();
        onlineState.actionsRef = null;
    }
    if (onlineState.roomRef) {
        onlineState.roomRef.off();
        onlineState.roomRef = null;
    }

    onlineState.active = false;
    onlineState.inLobby = false;
    onlineState.roomId = null;
    onlineState.mySlotIndex = -1;
    onlineState.isHost = false;
    onlineState.roomMeta = null;
    onlineState.slots = {};
    onlineState.presence = {};
    onlineState.lastActionKey = '';
    onlineState.appliedKeys = new Set();
    onlineState.executedStamps = new Set();
    onlineState.turnBusy = false;
    onlineState.syncing = false;
    onlineState.pendingRouteWaiter = null;
    onlineState.pendingPropWaiter = null;
    onlineState.bufferedRoute = null;
    onlineState.bufferedPropEndStamp = '';
    clearPendingYkWaiters();
    onlineState.bufferedYkPicks = {};

    if (clearStorage) {
        try {
            localStorage.removeItem(ONLINE_ROOM_KEY);
            const url = new URL(window.location.href);
            url.searchParams.delete('room');
            window.history.replaceState({}, '', url.toString());
        } catch (e) {}
    }
}

// アクションを Firebase へ発行（失敗時はエラー通知＆ボタン自動復帰）
async function pushOnlineAction(type, payload = {}, seed = null) {
    if (!onlineState.active && type !== 'START_GAME') return;
    if (!onlineState.actionsRef) return;
    const actionObj = {
        type,
        turnStamp: getCurrentTurnStamp(),
        senderUid: onlineState.uid || '',
        actorIndex: gameState.turnIndex,
        seed: seed !== null ? seed : makeRandomSeed(),
        payload,
        ts: firebase.database.ServerValue.TIMESTAMP
    };
    try {
        await onlineState.actionsRef.push(actionObj);
    } catch (err) {
        console.error('[pushOnlineAction Error]', type, err);
        showToast(`⚠️ 送信エラー (${type}): ${err.message}`, 6000);
        if (type === 'ROLL_DICE' || type === 'USE_CARD' || type === 'FLIGHT') {
            if (isMyOnlineTurn()) {
                isPlayerInputReady = true;
                updateHUD();
            }
        }
    }
}

// ホスト用：ターン終了後に復元用スナップショットを保存
function saveOnlineSnapshot() {
    if (!onlineState.active || !onlineState.isHost || !onlineState.roomRef || !gameState.running) return;
    const snapshot = {
        lastActionKey: onlineState.lastActionKey || '',
        year: gameState.year,
        maxYears: gameState.maxYears,
        month: gameState.month,
        turnIndex: gameState.turnIndex,
        goalCityId: gameState.goalCityId,
        bonbyOwnerIndex: gameState.bonbyOwnerIndex,
        bonbyMonths: gameState.bonbyMonths,
        bonbyIsKing: gameState.bonbyIsKing,
        players: gameState.players.map(p => ({
            name: p.name,
            isCpu: !!p.isCpu,
            cpuLevel: p.cpuLevel || 'normal',
            colorId: p.colorId,
            pos: p.pos,
            prevPos: p.prevPos,
            money: p.money,
            cards: Array.isArray(p.cards) ? [...p.cards] : [],
            noahExpiries: Array.isArray(p.noahExpiries) ? [...p.noahExpiries] : [],
            skipTurns: p.skipTurns || 0
        })),
        properties: gameState.properties
    };
    onlineState.roomRef.child('snapshot').set(snapshot).catch(() => {});
}

// スナップショットから盤面復元（Firebaseの空配列省略を安全に補完）
async function restoreFromOnlineSnapshot(snap) {
    ensureAudio();
    startBGM();

    gameSessionId++;
    pendingRouteResolver = null;
    pendingCutinResolver = null;
    pendingPropResolver = null;
    pendingSettlementResolver = null;
    pendingTargetResolver = null;
    isPlayerInputReady = false;
    activeFlightState = null;
    if (typeof flightJet3D !== 'undefined' && flightJet3D) flightJet3D.visible = false;

    clearAllKarts();
    clearChoiceRings();
    hideAllModals();

    onlineState.active = true;
    onlineState.inLobby = false;
    onlineState.lastActionKey = snap.lastActionKey || '';
    onlineState.appliedKeys = new Set();
    onlineState.executedStamps = new Set();
    onlineState.actionQueue = Promise.resolve();
    onlineState.turnBusy = false;
    onlineState.pendingRouteWaiter = null;
    onlineState.pendingPropWaiter = null;
    onlineState.bufferedRoute = null;
    onlineState.bufferedPropEndStamp = '';
    clearPendingYkWaiters();
    onlineState.bufferedYkPicks = {};

    gameState.running = true;
    gameState.year = snap.year || 1;
    gameState.maxYears = snap.maxYears || 3;
    gameState.month = snap.month || 4;
    gameState.turnIndex = snap.turnIndex || 0;
    gameState.bonbyOwnerIndex = (snap.bonbyOwnerIndex !== undefined) ? snap.bonbyOwnerIndex : -1;
    gameState.bonbyMonths = snap.bonbyMonths || 0;
    gameState.bonbyIsKing = !!snap.bonbyIsKing;

    // 物件データの安全な復元
    const baseProps = createInitialProperties();
    const savedProps = snap.properties || {};
    Object.keys(baseProps).forEach(cityId => {
        const sList = savedProps[cityId];
        if (!sList) return;
        baseProps[cityId].forEach((item, idx) => {
            const sItem = Array.isArray(sList) ? sList[idx] : sList[String(idx)];
            if (sItem && sItem.ownerIndex !== undefined && sItem.ownerIndex !== null) {
                item.ownerIndex = Number(sItem.ownerIndex);
            }
        });
    });
    gameState.properties = baseProps;

    const rawPlayers = Array.isArray(snap.players) ? snap.players : Object.values(snap.players || {});
    gameState.players = rawPlayers.map((p, idx) => {
        const safeCards = Array.isArray(p.cards)
            ? [...p.cards]
            : (p.cards && typeof p.cards === 'object' ? Object.values(p.cards) : []);
        const safeNoahExpiries = Array.isArray(p.noahExpiries)
            ? p.noahExpiries.map(Number)
            : (p.noahExpiries && typeof p.noahExpiries === 'object' ? Object.values(p.noahExpiries).map(Number) : []);
        const obj = {
            name: p.name || DEFAULT_NAMES[idx],
            isCpu: !!p.isCpu,
            cpuLevel: p.cpuLevel || 'normal',
            colorId: p.colorId || KART_COLORS[idx % KART_COLORS.length].id,
            pos: Number(p.pos) || 0,
            prevPos: (p.prevPos !== undefined) ? Number(p.prevPos) : -1,
            money: Number(p.money) || 0,
            cards: safeCards,
            noahExpiries: safeNoahExpiries,
            skipTurns: Number(p.skipTurns) || 0,
            index: idx,
            kartObj: null
        };
        obj.kartObj = createKart3D(obj);
        return obj;
    });

    const goalId = cityMap[snap.goalCityId] ? snap.goalCityId : 'sapporo';
    gameState.goalCityId = goalId;
    const gNode = nodes[cityMap[goalId].nodeIndex];
    gameState.goalDistMap = computeDistanceMap(gNode.index);
    if (goalBeaconGroup) goalBeaconGroup.position.set(gNode.x, LAYER_Y.TILE_TOP, gNode.z);

    updateKartPositionsOnSameTile();
    rebuildPropertyFlags();
    updateBonby3DAppearance(gameState.bonbyIsKing);
    if (bonby3D) bonby3D.visible = (gameState.bonbyOwnerIndex >= 0);

    document.getElementById('start-screen').classList.add('hidden');
    const lobbyModal = document.getElementById('online-lobby-modal');
    if (lobbyModal) lobbyModal.classList.add('hidden');
    document.getElementById('game-hud').classList.remove('hidden');

    if (typeof cleanupExpiredNoahCards === 'function') cleanupExpiredNoahCards();
    syncOnlinePlayersConnectionState();
    updateHUD();
    showToast('🔄 最新の盤面データを復元しました！', 4000);
    beginTurn(gameSessionId);
}

// 受信したアクションを全端末で同一手順で再生
async function processOnlineAction(key, action) {
    const p = action.payload || {};
    const isSelfSender = !!(action.senderUid && action.senderUid === onlineState.uid);

    if (action.type === 'CHOOSE_ROUTE') {
        if (isSelfSender) return;
        const routeArr = Array.isArray(p.path) ? p.path : Object.values(p.path || {});
        if (onlineState.pendingRouteWaiter) {
            const fn = onlineState.pendingRouteWaiter;
            onlineState.pendingRouteWaiter = null;
            fn(routeArr);
        } else {
            onlineState.bufferedRoute = { turnStamp: action.turnStamp || '', path: routeArr };
        }
        return;
    }

    if (action.type === 'BUY_PROP') {
        if (isSelfSender || !gameState.running) return;
        const curPlayer = gameState.players[gameState.turnIndex];
        const list = gameState.properties[p.cityId];
        const prop = list ? list[p.propIdx] : null;
        if (curPlayer && prop && prop.ownerIndex === null && curPlayer.money >= prop.price) {
            curPlayer.money -= prop.price;
            prop.ownerIndex = curPlayer.index;
            sfx.coin();
            showFloatingMoney(-prop.price);
            rebuildPropertyFlags();
            updateHUD();
            const city = cityMap[p.cityId];
            showToast(`🏙️ ${curPlayer.name} が ${city ? city.name : ''} の「${prop.name}」を購入！`, 4000);
            if (list.every(item => item.ownerIndex === curPlayer.index)) {
                await celebrateCityMonopoly(curPlayer, p.cityId);
            }
        }
        return;
    }

    if (action.type === 'END_PROP') {
        if (isSelfSender) return;
        if (onlineState.pendingPropWaiter) {
            const fn = onlineState.pendingPropWaiter;
            onlineState.pendingPropWaiter = null;
            fn();
        } else {
            onlineState.bufferedPropEndStamp = action.turnStamp || getCurrentTurnStamp();
        }
        return;
    }

    if (action.type === 'YK_PICK') {
        if (isSelfSender) return;
        const tIdx = Number(p.targetIndex);
        const picked = Number(p.pickedIndex);
        const avoided = (typeof p.avoided === 'boolean') ? p.avoided : null;
        const resultObj = { pickedIndex: picked, avoided };
        const waiter = onlineState.pendingYkWaiters ? onlineState.pendingYkWaiters.get(tIdx) : null;
        if (waiter) {
            onlineState.pendingYkWaiters.delete(tIdx);
            waiter.resolve(resultObj);
        } else {
            const stamp = action.turnStamp || getCurrentTurnStamp();
            onlineState.bufferedYkPicks[`${stamp}:${tIdx}`] = resultObj;
        }
        return;
    }

    if (action.seed !== undefined && action.seed !== null) {
        setGameSeed(action.seed);
    }

    if (action.type === 'START_GAME') {
        onlineState.lastActionKey = key;
        startOnlineGameFromAction(action);
        return;
    }

    if (!gameState.running) return;

    const actionStamp = action.turnStamp || '';

    // すでに実行済みのターンへの重複送信のみブロック
    if (actionStamp && onlineState.executedStamps.has(actionStamp)) {
        onlineState.lastActionKey = key;
        return;
    }

    // 相手端末が少し早く次ターンへ進んで早着した場合は、破棄せずターン切り替わりを最大1.5秒待つ
    if (actionStamp && actionStamp !== getCurrentTurnStamp()) {
        for (let w = 0; w < 15; w++) {
            await sleep(100);
            if (!gameState.running) return;
            if (actionStamp === getCurrentTurnStamp()) break;
        }
    }

    const activeStamp = actionStamp || getCurrentTurnStamp();
    if (onlineState.executedStamps.has(activeStamp)) {
        onlineState.lastActionKey = key;
        return;
    }

    // 古いターンの残骸バッファをクリア
    if (onlineState.bufferedRoute && onlineState.bufferedRoute.turnStamp && onlineState.bufferedRoute.turnStamp !== activeStamp) {
        onlineState.bufferedRoute = null;
    }
    if (onlineState.bufferedPropEndStamp && onlineState.bufferedPropEndStamp !== activeStamp) {
        onlineState.bufferedPropEndStamp = '';
    }
    if (onlineState.bufferedYkPicks) {
        Object.keys(onlineState.bufferedYkPicks).forEach(k => {
            if (!k.startsWith(`${activeStamp}:`)) {
                delete onlineState.bufferedYkPicks[k];
            }
        });
    }

    onlineState.executedStamps.add(activeStamp);
    onlineState.turnBusy = true;

    const curPlayer = gameState.players[gameState.turnIndex];

    try {
        switch (action.type) {
            case 'ROLL_DICE':
                onlineState.lastActionKey = key;
                await rollDiceAndMove(p.diceCount || 1, gameSessionId, p.fixedValue ?? null, true);
                break;

            case 'USE_CARD':
                onlineState.lastActionKey = key;
                if (curPlayer) {
                    await useCard(curPlayer, p.cardIdx, gameSessionId, p.target ?? null, true);
                }
                break;

            case 'FLIGHT': {
                onlineState.lastActionKey = key;
                const ap = airports.find(a => a.cityId === p.airportCityId);
                if (curPlayer && ap) {
                    await executeFlight(curPlayer, ap, gameSessionId, true);
                }
                break;
            }
        }
    } finally {
        onlineState.turnBusy = false;
    }
}

// 全端末同時にオンライン対局を開始
function startOnlineGameFromAction(action) {
    const p = action.payload || {};
    ensureAudio();
    startBGM();
    sfx.fanfare();

    setGameSeed(action.seed);

    gameSessionId++;
    clearAllKarts();
    clearChoiceRings();
    hideAllModals();

    onlineState.active = true;
    onlineState.inLobby = false;
    onlineState.executedStamps = new Set();
    onlineState.turnBusy = false;
    onlineState.bufferedRoute = null;
    onlineState.bufferedPropEndStamp = '';
    clearPendingYkWaiters();
    onlineState.bufferedYkPicks = {};

    const tokyoIdx = cityMap['tokyo'].nodeIndex;
    gameState.running = true;
    gameState.year = 1;
    gameState.maxYears = p.maxYears || 3;
    gameState.month = 4;
    gameState.turnIndex = 0;
    gameState.bonbyOwnerIndex = -1;
    gameState.bonbyMonths = 0;
    gameState.bonbyIsKing = false;
    gameState.properties = createInitialProperties();

    const slotList = Array.isArray(p.slots) ? p.slots : Object.values(p.slots || {});
    gameState.players = slotList.map((s, i) => {
        const connected = !!(s.ownerUid && onlineState.presence && onlineState.presence[s.ownerUid]);
        const useCpu = s.isCpu || !connected;
        const obj = {
            index: i,
            name: s.isCpu ? getCpuFixedName(i) : ((s.name || '').trim() || DEFAULT_NAMES[i]),
            isCpu: useCpu,
            cpuLevel: s.cpuLevel || 'normal',
            colorId: s.colorId || KART_COLORS[i].id,
            pos: tokyoIdx,
            prevPos: -1,
            money: 10000,
            cards: ['express'],
            noahExpiries: [],
            skipTurns: 0,
            kartObj: null
        };
        obj.kartObj = createKart3D(obj);
        return obj;
    });

    pickNextGoalCity('tokyo');
    updateKartPositionsOnSameTile();
    rebuildPropertyFlags();
    updateBonby3DAppearance(false);
    if (bonby3D) bonby3D.visible = false;

    document.getElementById('start-screen').classList.add('hidden');
    const lobbyModal = document.getElementById('online-lobby-modal');
    if (lobbyModal) lobbyModal.classList.add('hidden');
    document.getElementById('game-hud').classList.remove('hidden');

    if (onlineState.isHost) {
        saveOnlineSnapshot();
    }
    updateHUD();
    beginTurn(gameSessionId);
}

// 他プレイヤーのルート選択待ち（操作側60秒自動確定より長い67秒待機で盤面分裂を防止）
function waitForOnlineRouteChoice(playerName, fallbackPath = null) {
    const curStamp = getCurrentTurnStamp();
    if (onlineState.bufferedRoute) {
        const buf = onlineState.bufferedRoute;
        onlineState.bufferedRoute = null;
        if (!buf.turnStamp || buf.turnStamp === curStamp) {
            return Promise.resolve(buf.path);
        }
    }
    showToast(`🚦 ${playerName} が進むマスを選択中...`, 62000);
    const waitSession = gameSessionId;
    return new Promise(resolve => {
        let done = false;
        let timer = null;
        const finish = (path) => {
            if (done) return;
            done = true;
            if (timer) clearTimeout(timer);
            onlineState.pendingRouteWaiter = null;
            resolve(path);
        };
        onlineState.pendingRouteWaiter = finish;
        timer = setTimeout(() => {
            if (!done && waitSession === gameSessionId && fallbackPath) {
                finish(fallbackPath);
            }
        }, 67000);
    });
}

// 他プレイヤーの物件ショップ操作待ち（操作側60秒自動確定より長い67秒待機で盤面分裂を防止）
function waitForOnlinePropertyEnd(playerName, cityName) {
    const curStamp = getCurrentTurnStamp();
    if (onlineState.bufferedPropEndStamp && onlineState.bufferedPropEndStamp === curStamp) {
        onlineState.bufferedPropEndStamp = '';
        return Promise.resolve();
    }
    onlineState.bufferedPropEndStamp = '';
    showToast(`🏙️ ${playerName} が ${cityName} で物件を選択中...`, 62000);
    const waitSession = gameSessionId;
    return new Promise(resolve => {
        let done = false;
        let timer = null;
        const finish = () => {
            if (done) return;
            done = true;
            if (timer) clearTimeout(timer);
            onlineState.pendingPropWaiter = null;
            resolve();
        };
        onlineState.pendingPropWaiter = finish;
        timer = setTimeout(() => {
            if (!done && waitSession === gameSessionId) {
                finish();
            }
        }, 67000);
    });
}

// 他プレイヤーの倉田ゆーすけカード3択待ち（操作側15秒自動確定に対し余裕10秒の25秒待機）
function waitForOnlineYkPick(targetPlayer, fallbackIdx = 0, showWaitToast = true) {
    const curStamp = getCurrentTurnStamp();
    const pickKey = `${curStamp}:${targetPlayer.index}`;
    if (onlineState.bufferedYkPicks && onlineState.bufferedYkPicks[pickKey] !== undefined) {
        const val = onlineState.bufferedYkPicks[pickKey];
        delete onlineState.bufferedYkPicks[pickKey];
        return Promise.resolve(val);
    }

    if (showWaitToast) {
        showToast(`🃏 ${targetPlayer.name} が運命の3択カードを選択中...`, 26000);
    }
    const waitSession = gameSessionId;
    return new Promise(resolve => {
        let done = false;
        let timer = null;
        const finish = (res) => {
            if (done) return;
            done = true;
            if (timer) clearTimeout(timer);
            if (onlineState.pendingYkWaiters) {
                onlineState.pendingYkWaiters.delete(targetPlayer.index);
            }
            resolve(res);
        };
        timer = setTimeout(() => {
            if (!done && waitSession === gameSessionId) {
                finish({ pickedIndex: fallbackIdx, avoided: null });
            }
        }, 25000);
        onlineState.pendingYkWaiters.set(targetPlayer.index, {
            targetIndex: targetPlayer.index,
            fallbackIdx,
            resolve: finish,
            timer
        });
    });
}

// ==========================================
// 待機ロビーUI描画＆操作
// ==========================================
function openOnlineLobbyModal() {
    const modal = document.getElementById('online-lobby-modal');
    if (!modal) return;
    modal.classList.remove('hidden');

    const nameInput = document.getElementById('online-player-name');
    if (nameInput && !nameInput.value) {
        nameInput.value = (setupConfig.slots[0] && setupConfig.slots[0].humanName) || DEFAULT_NAMES[0];
    }
    renderOnlineLobby();
}

function renderOnlineLobby() {
    const setupPane = document.getElementById('online-entry-pane');
    const roomPane = document.getElementById('online-room-pane');
    if (!setupPane || !roomPane) return;

    if (!onlineState.roomId || !onlineState.roomMeta) {
        setupPane.classList.remove('hidden');
        roomPane.classList.add('hidden');
        return;
    }

    setupPane.classList.add('hidden');
    roomPane.classList.remove('hidden');

    const meta = onlineState.roomMeta;
    const pCount = meta.playerCount || 3;
    const maxYears = meta.maxYears || 3;

    const codeEl = document.getElementById('online-room-code-display');
    if (codeEl) codeEl.textContent = onlineState.roomId;

    const roleEl = document.getElementById('online-role-badge');
    if (roleEl) {
        roleEl.textContent = onlineState.isHost ? '👑 あなたはホスト（ルール変更・開始可）' : '🎮 ゲスト参加中（ホストの開始待ち）';
    }

    document.querySelectorAll('.online-year-btn').forEach(btn => {
        const y = Number(btn.dataset.years);
        const active = (y === maxYears);
        btn.disabled = !onlineState.isHost;
        btn.className = `online-year-btn game-btn py-1.5 rounded-xl text-xs font-black ${active ? 'bg-cyan-400 text-slate-950' : 'bg-slate-700 text-slate-200'}`;
    });

    document.querySelectorAll('.online-count-btn').forEach(btn => {
        const c = Number(btn.dataset.count);
        const active = (c === pCount);
        btn.disabled = !onlineState.isHost;
        btn.className = `online-count-btn game-btn py-1.5 rounded-xl text-xs font-black ${active ? 'bg-cyan-400 text-slate-950' : 'bg-slate-700 text-slate-200'}`;
    });

    const listEl = document.getElementById('online-slots-list');
    if (listEl) {
        listEl.innerHTML = '';
        for (let i = 0; i < pCount; i++) {
            const s = onlineState.slots[i] || {
                name: getCpuFixedName(i),
                colorId: KART_COLORS[i].id,
                isCpu: true,
                cpuLevel: 'normal',
                ownerUid: null
            };
            const col = KART_COLORS.find(c => c.id === s.colorId) || KART_COLORS[i];
            const isMe = (i === onlineState.mySlotIndex);
            const connected = !!(s.ownerUid && onlineState.presence && onlineState.presence[s.ownerUid]);

            const row = document.createElement('div');
            row.className = `bg-slate-800/90 border rounded-2xl p-2.5 flex flex-col gap-2 ${isMe ? 'border-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.35)]' : 'border-slate-700'}`;
            row.style.borderLeftWidth = '5px';
            row.style.borderLeftColor = col.hex;

            const top = document.createElement('div');
            top.className = 'flex items-center justify-between gap-2';

            let statusTag = '';
            if (s.isCpu) {
                statusTag = `<span class="px-2 py-0.5 rounded-lg bg-purple-600 text-white text-[11px] font-black">🤖 CPU</span>`;
            } else if (connected) {
                statusTag = `<span class="px-2 py-0.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-black">${isMe ? '👤 あなた（接続中）' : '👤 接続中'}</span>`;
            } else if (s.ownerUid) {
                statusTag = `<span class="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[11px] font-black">⚠️ 切断中</span>`;
            } else {
                statusTag = `<span class="px-2 py-0.5 rounded-lg bg-slate-600 text-slate-200 text-[11px] font-black">募集中...</span>`;
            }

            const leftInfo = document.createElement('div');
            leftInfo.className = 'flex items-center gap-2 min-w-0 flex-1';
            leftInfo.innerHTML = statusTag;

            if (isMe) {
                const inp = document.createElement('input');
                inp.type = 'text';
                inp.maxLength = 12;
                inp.value = s.name;
                inp.className = 'flex-1 min-w-0 bg-slate-950 border border-cyan-400 rounded-lg px-2 py-1 text-xs font-bold text-white outline-none';
                inp.onchange = () => {
                    const newName = inp.value.trim() || DEFAULT_NAMES[i];
                    onlineState.roomRef.child(`slots/${i}/name`).set(newName);
                };
                leftInfo.appendChild(inp);
            } else {
                const nameSpan = document.createElement('span');
                nameSpan.className = 'text-xs sm:text-sm font-black text-white truncate';
                nameSpan.textContent = s.name;
                leftInfo.appendChild(nameSpan);
            }

            top.appendChild(leftInfo);

            if (onlineState.isHost && !isMe) {
                const toggleBtn = document.createElement('button');
                toggleBtn.type = 'button';
                toggleBtn.className = 'px-2 py-1 rounded-lg bg-slate-700 hover:bg-slate-600 text-[11px] font-bold text-amber-200 shrink-0';
                toggleBtn.textContent = s.isCpu ? '人間枠にする' : 'CPUにする';
                toggleBtn.onclick = () => {
                    sfx.click();
                    if (s.isCpu) {
                        onlineState.roomRef.child(`slots/${i}`).update({
                            isCpu: false,
                            ownerUid: null,
                            name: DEFAULT_NAMES[i]
                        });
                    } else {
                        onlineState.roomRef.child(`slots/${i}`).update({
                            isCpu: true,
                            ownerUid: null,
                            name: getCpuFixedName(i)
                        });
                    }
                };
                top.appendChild(toggleBtn);
            }

            row.appendChild(top);

            if (isMe || (onlineState.isHost && s.isCpu)) {
                const colorBar = document.createElement('div');
                colorBar.className = 'flex items-center justify-between gap-1';
                colorBar.innerHTML = `<span class="text-[10px] font-bold text-slate-300">🚂 ${col.name}</span>`;
                const swatches = document.createElement('div');
                swatches.className = 'flex items-center gap-1.5';
                KART_COLORS.forEach(c => {
                    const sw = document.createElement('button');
                    sw.type = 'button';
                    sw.className = `w-4 h-4 rounded-full border-2 ${s.colorId === c.id ? 'border-white scale-125' : 'border-slate-900 opacity-75'}`;
                    sw.style.backgroundColor = c.hex;
                    sw.onclick = () => {
                        sfx.click();
                        const updates = {};
                        for (let k = 0; k < 6; k++) {
                            if (k !== i && onlineState.slots[k] && onlineState.slots[k].colorId === c.id) {
                                updates[`slots/${k}/colorId`] = s.colorId;
                            }
                        }
                        updates[`slots/${i}/colorId`] = c.id;
                        onlineState.roomRef.update(updates);
                    };
                    swatches.appendChild(sw);
                });
                colorBar.appendChild(swatches);
                row.appendChild(colorBar);
            }

            listEl.appendChild(row);
        }
    }

    const startBtn = document.getElementById('btn-online-start-game');
    if (startBtn) {
        startBtn.classList.toggle('hidden', !onlineState.isHost);
    }
}

async function hostLaunchOnlineGame() {
    if (!onlineState.isHost || !onlineState.roomRef) return;
    sfx.click();
    const meta = onlineState.roomMeta || {};
    const pCount = meta.playerCount || 3;
    const maxYears = meta.maxYears || 3;

    const slotsArray = [];
    for (let i = 0; i < pCount; i++) {
        const s = onlineState.slots[i] || {
            name: getCpuFixedName(i),
            colorId: KART_COLORS[i].id,
            isCpu: true,
            cpuLevel: 'normal',
            ownerUid: null
        };
        const connected = !!(s.ownerUid && onlineState.presence && onlineState.presence[s.ownerUid]);
        const isCpuFinal = s.isCpu || !connected;
        slotsArray.push({
            name: isCpuFinal ? getCpuFixedName(i) : s.name,
            colorId: s.colorId,
            isCpu: isCpuFinal,
            cpuLevel: s.cpuLevel || 'normal',
            ownerUid: isCpuFinal ? null : s.ownerUid
        });
    }

    await onlineState.roomRef.child('meta/status').set('playing');
    await pushOnlineAction('START_GAME', {
        maxYears,
        slots: slotsArray
    }, makeRandomSeed());
}

function bindOnlineEvents() {
    if (!onlineState.visibilityBound) {
        onlineState.visibilityBound = true;
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden && onlineState.active && gameState.running) {
                syncOnlineSnapshotNow(false);
            }
        });
    }

    bindClick('btn-open-online-modal', () => {
        ensureAudio();
        sfx.click();
        openOnlineLobbyModal();
    });

    bindClick('btn-online-modal-close', () => {
        sfx.click();
        const modal = document.getElementById('online-lobby-modal');
        if (modal) modal.classList.add('hidden');
    });

    bindClick('btn-online-create-room', () => {
        ensureAudio();
        sfx.click();
        createOnlineRoom();
    });

    bindClick('btn-online-join-room', () => {
        ensureAudio();
        sfx.click();
        const inp = document.getElementById('online-join-code-input');
        joinOnlineRoom(inp ? inp.value : '');
    });

    bindClick('btn-online-copy-invite', async () => {
        sfx.click();
        if (!onlineState.roomId) return;
        const url = getInviteUrl(onlineState.roomId);
        try {
            await navigator.clipboard.writeText(url);
            setOnlineStatusText('📋 招待URLをクリップボードにコピーしました！');
        } catch (e) {
            setOnlineStatusText(`招待URL: ${url}`);
        }
    });

    bindClick('btn-online-leave-room', () => {
        sfx.click();
        detachFromRoom(true);
        setOnlineStatusText('ルームから退出しました。');
        renderOnlineLobby();
    });

    document.querySelectorAll('.online-year-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (!onlineState.isHost || !onlineState.roomRef) return;
            sfx.click();
            onlineState.roomRef.child('meta/maxYears').set(Number(btn.dataset.years));
        });
    });

    document.querySelectorAll('.online-count-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            if (!onlineState.isHost || !onlineState.roomRef) return;
            sfx.click();
            onlineState.roomRef.child('meta/playerCount').set(Number(btn.dataset.count));
        });
    });

    bindClick('btn-online-start-game', hostLaunchOnlineGame);

    try {
        const params = new URLSearchParams(window.location.search);
        const roomParam = params.get('room');
        if (roomParam) {
            const inp = document.getElementById('online-join-code-input');
            if (inp) inp.value = roomParam.toUpperCase();
            openOnlineLobbyModal();
            joinOnlineRoom(roomParam);
        }
    } catch (e) {}
}