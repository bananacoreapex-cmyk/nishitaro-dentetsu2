'use strict';

/**
 * ==========================================
 * UI描画・モーダル・カットイン・ミニマップ担当 (ui.js)
 * ==========================================
 */

const TOAST_BASE_CLASS = 'shrink-0 px-6 py-3.5 sm:px-8 sm:py-4 rounded-3xl bg-slate-900/95 border-[3px] border-cyan-400 text-white font-black text-base sm:text-xl tracking-wide leading-snug text-center shadow-[0_0_35px_rgba(34,211,238,0.55)]';

/**
 * ==========================================
 * 1. 共通フォーマット・集計ユーティリティ
 * ==========================================
 */
function sleep(ms) {
    return new Promise(res => setTimeout(res, ms));
}

function formatMoney(manYen) {
    const sign = manYen < 0 ? '▲' : '';
    const abs = Math.abs(Math.round(manYen));
    const oku = Math.floor(abs / 10000);
    const man = abs % 10000;
    if (oku > 0 && man > 0) return `${sign}${oku}億${man.toLocaleString()}万円`;
    if (oku > 0) return `${sign}${oku}億円`;
    return `${sign}${man.toLocaleString()}万円`;
}

// スロット番号に応じたCPU固定名を返す
function getCpuFixedName(index) {
    if (typeof CPU_FIXED_NAMES !== 'undefined' && CPU_FIXED_NAMES[index]) {
        return CPU_FIXED_NAMES[index];
    }
    return DEFAULT_NAMES[index] || `CPU${index + 1}`;
}

// プレイヤーが所有する最高額物件（同額なら収益率優先）の候補一覧を返す
function getTopPropertyCandidates(playerIdx) {
    let bestPrice = -1;
    let bestRate = -1;
    let candidates = [];

    Object.entries(gameState.properties).forEach(([cityId, list]) => {
        const city = cityMap[cityId] || { name: cityId, country: '' };
        list.forEach(item => {
            if (item.ownerIndex !== playerIdx) return;
            if (item.price > bestPrice || (item.price === bestPrice && item.rate > bestRate)) {
                bestPrice = item.price;
                bestRate = item.rate;
                candidates = [{ cityId, cityName: city.name, country: city.country, item }];
            } else if (item.price === bestPrice && item.rate === bestRate) {
                candidates.push({ cityId, cityName: city.name, country: city.country, item });
            }
        });
    });

    return candidates;
}

// プレイヤーの保有物件サマリー（件数・総額・年間収益・半期収益・都市別リスト・独占数）を集計
function getPlayerPropertySummary(playerIdx) {
    let count = 0;
    let totalValue = 0;
    let annualIncome = 0;
    let halfIncome = 0;
    let monopolyCount = 0;
    const byCity = [];

    Object.entries(gameState.properties).forEach(([cityId, list]) => {
        const owned = list.filter(item => item.ownerIndex === playerIdx);
        if (owned.length === 0) return;

        const isMonopoly = (list.length > 0 && owned.length === list.length);
        if (isMonopoly) monopolyCount++;

        const city = cityMap[cityId] || { name: cityId, country: '' };
        let cityValue = 0;
        let cityIncome = 0;
        let cityHalfIncome = 0;
        const items = owned.map(item => {
            const rev = Math.round(item.price * item.rate * (isMonopoly ? 2 : 1));
            const halfRev = Math.round(item.price * item.rate * (isMonopoly ? 2 : 1) * 0.5);
            count++;
            totalValue += item.price;
            annualIncome += rev;
            halfIncome += halfRev;
            cityValue += item.price;
            cityIncome += rev;
            cityHalfIncome += halfRev;
            return { name: item.name, price: item.price, rate: item.rate, revenue: rev, halfRevenue: halfRev };
        });

        byCity.push({
            cityId,
            cityName: city.name,
            country: city.country,
            totalSlots: list.length,
            ownedCount: owned.length,
            isMonopoly,
            cityValue,
            cityIncome,
            cityHalfIncome,
            items
        });
    });

    byCity.sort((a, b) => {
        if (a.isMonopoly !== b.isMonopoly) return a.isMonopoly ? -1 : 1;
        return b.cityIncome - a.cityIncome;
    });

    return { count, totalValue, annualIncome, halfIncome, monopolyCount, byCity };
}

function calcPlayerAssets(playerIdx) {
    const p = gameState.players[playerIdx];
    if (!p) return 0;
    let propVal = 0;
    Object.values(gameState.properties).forEach(list => {
        list.forEach(item => {
            if (item.ownerIndex === playerIdx) propVal += item.price;
        });
    });
    return p.money + propVal;
}

// 総資産にもとづく現在順位マップを算出（同額は同率順位）
function getPlayerAssetRankMap() {
    const list = gameState.players.map((p, idx) => ({
        idx,
        assets: calcPlayerAssets(idx)
    })).sort((a, b) => b.assets - a.assets);

    const rankMap = {};
    let prevAssets = null;
    let prevRank = 1;
    list.forEach((item, pos) => {
        const rank = (pos > 0 && item.assets === prevAssets) ? prevRank : (pos + 1);
        rankMap[item.idx] = rank;
        prevAssets = item.assets;
        prevRank = rank;
    });
    return rankMap;
}

function getRankBadgeHTML(rank, isLarge = false) {
    const sizeCls = isLarge ? 'px-2.5 py-0.5 text-xs' : 'px-1.5 py-0.5 text-[11px]';
    if (rank === 1) {
        return `<span class="${sizeCls} rounded-md bg-amber-400 text-slate-950 font-black whitespace-nowrap shrink-0 shadow">👑1位</span>`;
    }
    if (rank === 2) {
        return `<span class="${sizeCls} rounded-md bg-slate-300 text-slate-950 font-black whitespace-nowrap shrink-0">2位</span>`;
    }
    if (rank === 3) {
        return `<span class="${sizeCls} rounded-md bg-amber-700 text-amber-100 font-black whitespace-nowrap shrink-0">3位</span>`;
    }
    return `<span class="${sizeCls} rounded-md bg-slate-700 text-slate-200 font-black whitespace-nowrap shrink-0">${rank}位</span>`;
}

function getNearestCityLabel(node) {
    if (!node) return '-';
    if (node.city) return `${node.city.name}駅`;
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < CITIES.length; i++) {
        const c = CITIES[i];
        const d = (c.gx - node.gx) ** 2 + (c.gz - node.gz) ** 2;
        if (d < bestD) { bestD = d; best = c; }
    }
    return best ? `${best.name}付近` : '移動中';
}

function getDirArrow(fromNode, toNode) {
    if (!fromNode || !toNode) return '';
    const dx = toNode.x - fromNode.x;
    const dz = toNode.z - fromNode.z;
    if (Math.abs(dx) < 0.01 && Math.abs(dz) < 0.01) return '';
    const deg = Math.atan2(dz, dx) * (180 / Math.PI);
    if (deg >= -22.5 && deg < 22.5) return '→';
    if (deg >= 22.5 && deg < 67.5) return '↘';
    if (deg >= 67.5 && deg < 112.5) return '↓';
    if (deg >= 112.5 && deg < 157.5) return '↙';
    if (deg >= 157.5 || deg < -157.5) return '←';
    if (deg >= -157.5 && deg < -112.5) return '↖';
    if (deg >= -112.5 && deg < -67.5) return '↑';
    return '↗';
}

/**
 * ==========================================
 * 2. スタート画面UI・モーダル制御
 * ==========================================
 */
function renderSetupSlots() {
    const container = document.getElementById('player-slots-container');
    if (!container) return;
    container.innerHTML = '';
    for (let i = 0; i < setupConfig.playerCount; i++) {
        const slot = setupConfig.slots[i];
        const col = KART_COLORS.find(c => c.id === slot.colorId) || KART_COLORS[i];

        if (slot.humanName === undefined) {
            slot.humanName = (!slot.isCpu && slot.name) ? slot.name : DEFAULT_NAMES[i];
        }
        if (slot.isCpu) {
            slot.name = getCpuFixedName(i);
        } else if (!slot.name || (typeof CPU_FIXED_NAMES !== 'undefined' && CPU_FIXED_NAMES.includes(slot.name))) {
            slot.name = slot.humanName || DEFAULT_NAMES[i];
        }

        const row = document.createElement('div');
        row.className = 'bg-slate-800/90 border border-slate-700 rounded-2xl p-2.5 flex flex-col gap-2';
        row.style.borderLeftWidth = '5px';
        row.style.borderLeftColor = col.hex;

        const top = document.createElement('div');
        top.className = 'flex items-center gap-1.5';

        const typeBtn = document.createElement('button');
        typeBtn.type = 'button';
        typeBtn.className = `px-2 py-1 rounded-lg text-[11px] font-black shrink-0 ${slot.isCpu ? 'bg-purple-600 text-white' : 'bg-emerald-500 text-slate-950'}`;
        typeBtn.textContent = slot.isCpu ? '🤖 CPU' : '👤 人間';
        typeBtn.onclick = () => {
            sfx.click();
            slot.isCpu = !slot.isCpu;
            if (slot.isCpu) {
                slot.name = getCpuFixedName(i);
            } else {
                slot.name = slot.humanName || DEFAULT_NAMES[i];
            }
            renderSetupSlots();
        };

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.maxLength = 12;
        nameInput.value = slot.isCpu ? getCpuFixedName(i) : slot.name;
        if (slot.isCpu) {
            nameInput.disabled = true;
            nameInput.readOnly = true;
            nameInput.title = 'CPU名は固定のため変更できません';
            nameInput.className = 'flex-1 min-w-0 bg-slate-900/70 border border-slate-700 rounded-lg px-2 py-1 text-xs font-bold text-slate-300 outline-none cursor-not-allowed select-none';
        } else {
            nameInput.className = 'flex-1 min-w-0 bg-slate-950 border border-slate-600 focus:border-cyan-400 rounded-lg px-2 py-1 text-xs font-bold text-white outline-none';
            nameInput.oninput = (e) => {
                slot.name = e.target.value;
                slot.humanName = e.target.value;
            };
        }

        const lvlSelect = document.createElement('select');
        lvlSelect.className = `bg-slate-950 border border-slate-600 rounded-lg px-1.5 py-1 text-[11px] font-bold text-amber-300 outline-none ${slot.isCpu ? '' : 'opacity-30 pointer-events-none'}`;
        lvlSelect.innerHTML = `
            <option value="weak" ${slot.cpuLevel === 'weak' ? 'selected' : ''}>弱い</option>
            <option value="normal" ${slot.cpuLevel === 'normal' ? 'selected' : ''}>普通</option>
            <option value="strong" ${slot.cpuLevel === 'strong' ? 'selected' : ''}>強い</option>
        `;
        lvlSelect.onchange = (e) => { slot.cpuLevel = e.target.value; };

        top.appendChild(typeBtn);
        top.appendChild(nameInput);
        top.appendChild(lvlSelect);

        const colorBar = document.createElement('div');
        colorBar.className = 'flex items-center justify-between gap-1';
        const cLabel = document.createElement('span');
        cLabel.className = 'text-[10px] font-bold text-slate-300';
        cLabel.textContent = `🚂 ${col.name}`;

        const swatches = document.createElement('div');
        swatches.className = 'flex items-center gap-1.5';
        KART_COLORS.forEach(c => {
            const sw = document.createElement('button');
            sw.type = 'button';
            sw.title = c.name;
            sw.className = `w-5 h-5 rounded-full border-2 transition-transform ${slot.colorId === c.id ? 'border-white scale-125 shadow-[0_0_8px_#fff]' : 'border-slate-900 opacity-75 hover:opacity-100'}`;
            sw.style.backgroundColor = c.hex;
            sw.onclick = () => {
                sfx.click();
                const other = setupConfig.slots.find((s, idx) => idx !== i && s.colorId === c.id);
                if (other) other.colorId = slot.colorId;
                slot.colorId = c.id;
                renderSetupSlots();
            };
            swatches.appendChild(sw);
        });

        colorBar.appendChild(cLabel);
        colorBar.appendChild(swatches);

        row.appendChild(top);
        row.appendChild(colorBar);
        container.appendChild(row);
    }
}

function refreshSaveInfoUI() {
    const btn = document.getElementById('btn-start-continue');
    const info = document.getElementById('save-info-text');
    if (!btn || !info) return;
    try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) {
            btn.disabled = true;
            info.textContent = 'セーブデータなし';
            return;
        }
        const data = JSON.parse(raw);
        btn.disabled = false;
        info.textContent = `${data.year}/${data.maxYears}年目 ${data.month}月 ・ ${data.players.length}名プレイ (${data.savedAt || ''})`;
    } catch (e) {
        btn.disabled = true;
        info.textContent = 'セーブデータなし';
    }
}

function hideAllModals() {
    [
        'property-modal', 'ec-shop-modal', 'card-modal', 'target-modal', 'flight-modal',
        'settlement-modal', 'cutin-overlay', 'route-choice-panel',
        'dice-overlay', 'demo-modal', 'demo-dropdown', 'online-lobby-modal',
        'country-entry-banner', 'player-detail-modal', 'gamble-roulette-modal',
        'yk-fate-modal'
    ].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
    });
}

/**
 * ==========================================
 * 3. HUDレイアウト整備・右下3段パネル・大型社長ポートフォリオ
 * ==========================================
 */
function initHudLayout() {
    const hud = document.getElementById('game-hud');

    // 右下3段ステータス（年月・現在地・目的地）の構造を統一
    const dateEl = document.getElementById('hud-date');
    const turnBadgeEl = document.getElementById('hud-turn-badge');
    const goalNameEl = document.getElementById('hud-goal-name');
    const goalDistEl = document.getElementById('hud-goal-dist');

    const dateRow = dateEl ? dateEl.parentElement : null;
    const goalRow = goalNameEl ? goalNameEl.parentElement : null;
    const statusBox = document.getElementById('hud-status-box')
        || (goalRow ? goalRow.parentElement : null);

    if (statusBox) {
        statusBox.id = 'hud-status-box';
        statusBox.className = 'pointer-events-auto';

        if (dateRow) {
            dateRow.className = 'hud-status-row border-cyan-400/75 backdrop-blur';
            if (dateEl) dateEl.className = 'hud-status-main text-amber-300';
            if (turnBadgeEl) turnBadgeEl.className = 'hud-turn-pill rounded-full bg-cyan-500/20 text-cyan-200';
        }

        if (goalRow) {
            goalRow.className = 'hud-status-row border-amber-400/80 backdrop-blur';
            const goalPrefix = goalRow.firstElementChild;
            if (goalPrefix && goalPrefix !== goalNameEl) {
                goalPrefix.className = 'hud-status-sub text-amber-300';
            }
            if (goalNameEl) goalNameEl.className = 'hud-status-main text-white';
            if (goalDistEl) goalDistEl.className = 'hud-status-sub text-cyan-300';
        }

        let locBar = document.getElementById('hud-location-bar');
        if (!locBar) {
            locBar = document.createElement('div');
            locBar.id = 'hud-location-bar';
            locBar.style.borderColor = '#f9a8d4';
            locBar.innerHTML = `
                <span class="hud-status-sub text-slate-300">📍 現在地:</span>
                <span id="hud-country-label" class="hud-status-main text-pink-300">🇯🇵 日本</span>
                <span id="hud-near-city" class="hud-status-sub text-slate-100 text-right">東京駅</span>
            `;
            if (goalRow && goalRow.parentElement === statusBox) {
                statusBox.insertBefore(locBar, goalRow);
            } else {
                statusBox.appendChild(locBar);
            }
        }
        locBar.className = 'hud-status-row backdrop-blur transition-colors duration-300';

        if (hud && statusBox.parentElement !== hud) {
            hud.appendChild(statusBox);
        }
    }

    // 上部バー：1段目に社長カード横1列、2段目右寄せにカメラ・音量・同期ボタン
    const playersEl = document.getElementById('hud-players');
    const topBar = playersEl ? playersEl.parentElement : null;
    if (topBar && playersEl) {
        topBar.className = 'p-2 sm:p-3 flex flex-col items-stretch gap-1.5';
        if (topBar.firstElementChild !== playersEl) {
            topBar.prepend(playersEl);
        }
        const camBtn = document.getElementById('btn-camera-mode');
        const controlsBox = camBtn ? camBtn.parentElement : null;
        if (controlsBox && controlsBox.parentElement === topBar) {
            controlsBox.className = 'pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 w-full';

            // オンライン専用：手動「🔄 同期」ボタン（F5不要で最新盤面へ復帰）
            if (!document.getElementById('btn-online-sync')) {
                const syncBtn = document.createElement('button');
                syncBtn.type = 'button';
                syncBtn.id = 'btn-online-sync';
                syncBtn.title = '最新盤面をサーバーから再取得して同期します';
                syncBtn.className = 'hidden game-btn px-2.5 py-1.5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/75 text-emerald-200 font-black text-xs backdrop-blur';
                syncBtn.textContent = '🔄 同期';
                syncBtn.addEventListener('click', () => {
                    sfx.click();
                    if (typeof syncOnlineSnapshotNow === 'function') {
                        syncOnlineSnapshotNow(true);
                    }
                });
                controlsBox.prepend(syncBtn);
            }
        }
    }

    // 下部中央の操作・ルート選択バーを前面に維持
    const actionBar = document.getElementById('action-bar');
    if (actionBar && actionBar.parentElement) {
        actionBar.parentElement.style.zIndex = '115';
    }

    // 越境時の入国バナー
    if (!document.getElementById('country-entry-banner') && hud) {
        const banner = document.createElement('div');
        banner.id = 'country-entry-banner';
        banner.className = 'hidden fixed top-24 sm:top-28 left-1/2 -translate-x-1/2 z-[165] pointer-events-none px-5 py-2.5 rounded-2xl bg-slate-950/90 border-2 shadow-2xl backdrop-blur-md text-center transition-all duration-300';
        banner.innerHTML = `
            <div id="entry-banner-sub" class="text-[10px] font-cyber font-black tracking-widest uppercase">BORDER CROSSING</div>
            <div id="entry-banner-title" class="text-sm sm:text-lg font-black text-white leading-tight"></div>
        `;
        hud.appendChild(banner);
    }

    // 大型社長ポートフォリオモーダル生成
    ensurePlayerDetailModal();
}

function ensurePlayerDetailModal() {
    if (document.getElementById('player-detail-modal')) return;
    const modal = document.createElement('div');
    modal.id = 'player-detail-modal';
    modal.className = 'hidden fixed inset-0 z-[220] flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md';
    modal.innerHTML = `
        <div id="player-detail-panel" class="w-full max-w-5xl max-h-[90vh] bg-slate-900 border-2 border-cyan-400 rounded-3xl p-4 sm:p-6 shadow-[0_0_55px_rgba(34,211,238,0.35)] flex flex-col gap-3">
            <div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-700/80">
                <div id="pd-tabs" class="flex flex-wrap items-center gap-1.5"></div>
                <button type="button" id="btn-pd-close" class="game-btn px-4 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs sm:text-sm font-black text-white shrink-0">✕ 閉じる</button>
            </div>
            <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-800/75 border border-slate-700 rounded-2xl p-3 sm:p-4">
                <div class="flex items-center gap-3 min-w-0">
                    <div id="pd-color-bar" class="w-2.5 h-12 rounded-full shrink-0 bg-cyan-400"></div>
                    <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-2">
                            <span id="pd-rank-wrap"></span>
                            <h3 id="pd-name" class="text-xl sm:text-2xl font-black text-white truncate">社長名</h3>
                            <span id="pd-bonby-badge" class="hidden px-2 py-0.5 rounded-lg text-xs font-black"></span>
                            <span id="pd-skip-badge" class="hidden px-2 py-0.5 rounded-lg text-xs font-black bg-rose-950/90 border border-rose-400/70 text-rose-200"></span>
                            <span id="pd-noah-badge" class="hidden px-2 py-0.5 rounded-lg text-xs font-black bg-sky-500/25 border border-sky-300/70 text-sky-200"></span>
                        </div>
                        <div id="pd-location" class="text-xs sm:text-sm font-bold text-cyan-300 mt-0.5">📍 現在地: -</div>
                    </div>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
                    <div class="bg-slate-950/80 border border-slate-700 rounded-xl px-3 py-1.5 text-center">
                        <div class="text-[10px] font-bold text-slate-400">所持金</div>
                        <div id="pd-money" class="text-sm sm:text-base font-black text-emerald-300">-</div>
                    </div>
                    <div class="bg-slate-950/80 border border-slate-700 rounded-xl px-3 py-1.5 text-center">
                        <div class="text-[10px] font-bold text-slate-400">総資産</div>
                        <div id="pd-assets" class="text-sm sm:text-base font-black text-amber-300">-</div>
                    </div>
                    <div class="bg-slate-950/80 border border-slate-700 rounded-xl px-3 py-1.5 text-center">
                        <div class="text-[10px] font-bold text-slate-400">保有物件 / 半期収益</div>
                        <div id="pd-prop-summary" class="text-sm sm:text-base font-black text-yellow-300">-</div>
                    </div>
                    <div class="bg-slate-950/80 border border-slate-700 rounded-xl px-3 py-1.5 text-center">
                        <div class="text-[10px] font-bold text-slate-400">保有カード</div>
                        <div id="pd-card-summary" class="text-sm sm:text-base font-black text-cyan-300">-</div>
                    </div>
                </div>
            </div>
            <div class="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
                <div class="lg:col-span-5 bg-slate-950/70 border border-cyan-500/35 rounded-2xl p-3 sm:p-4 flex flex-col min-h-[180px] max-h-[46vh] lg:max-h-full">
                    <div class="flex items-center justify-between mb-2.5 pb-1.5 border-b border-slate-800">
                        <h4 class="text-sm sm:text-base font-black text-cyan-300">🎴 保有カード一覧</h4>
                        <span id="pd-cards-count-label" class="text-xs font-bold text-slate-300">0 / 8枚</span>
                    </div>
                    <div id="pd-cards-list" class="flex-1 overflow-y-auto space-y-2 pr-1"></div>
                </div>
                <div class="lg:col-span-7 bg-slate-950/70 border border-amber-500/35 rounded-2xl p-3 sm:p-4 flex flex-col min-h-[200px] max-h-[46vh] lg:max-h-full">
                    <div class="flex items-center justify-between mb-2.5 pb-1.5 border-b border-slate-800">
                        <h4 class="text-sm sm:text-base font-black text-amber-300">🏢 保有物件一覧（上期10月・下期3月決算）</h4>
                        <span id="pd-props-count-label" class="text-xs font-bold text-slate-300">0件</span>
                    </div>
                    <div id="pd-props-list" class="flex-1 overflow-y-auto space-y-2.5 pr-1"></div>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
        sfx.click();
        modal.classList.add('hidden');
    };
    const closeBtn = modal.querySelector('#btn-pd-close');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal();
    });
}

function openPlayerDetailModal(playerIdx) {
    ensurePlayerDetailModal();
    const target = gameState.players[playerIdx];
    if (!target) return;
    sfx.click();

    const modal = document.getElementById('player-detail-modal');
    const panel = document.getElementById('player-detail-panel');
    const col = KART_COLORS.find(c => c.id === target.colorId) || KART_COLORS[0];
    const propSum = getPlayerPropertySummary(playerIdx);
    const totalAssets = target.money + propSum.totalValue;
    const rankMap = getPlayerAssetRankMap();
    const myRank = rankMap[playerIdx] || 1;

    if (panel) {
        panel.style.borderColor = col.hex;
        panel.style.boxShadow = `0 0 50px ${col.hex}44`;
    }

    const tabsEl = document.getElementById('pd-tabs');
    if (tabsEl) {
        tabsEl.innerHTML = '';
        gameState.players.forEach((p, idx) => {
            const pCol = KART_COLORS.find(c => c.id === p.colorId) || KART_COLORS[0];
            const active = (idx === playerIdx);
            const r = rankMap[idx] || 1;
            const tab = document.createElement('button');
            tab.type = 'button';
            tab.className = `game-btn px-3 py-1.5 rounded-xl text-xs sm:text-sm font-black border transition-all ${active ? 'bg-slate-700 text-white border-white' : 'bg-slate-800/80 text-slate-300 border-slate-700 hover:text-white'}`;
            tab.style.borderLeftWidth = '4px';
            tab.style.borderLeftColor = pCol.hex;
            tab.textContent = `${r === 1 ? '👑1位' : `${r}位`} ${p.isCpu ? '🤖' : '👤'} ${p.name}`;
            tab.addEventListener('click', () => {
                if (idx !== playerIdx) openPlayerDetailModal(idx);
            });
            tabsEl.appendChild(tab);
        });
    }

    const colorBar = document.getElementById('pd-color-bar');
    if (colorBar) colorBar.style.backgroundColor = col.hex;

    const rankWrap = document.getElementById('pd-rank-wrap');
    if (rankWrap) rankWrap.innerHTML = getRankBadgeHTML(myRank, true);

    const nameEl = document.getElementById('pd-name');
    if (nameEl) nameEl.textContent = `${target.isCpu ? '🤖' : '👤'} ${target.name}`;

    const bonbyEl = document.getElementById('pd-bonby-badge');
    if (bonbyEl) {
        if (gameState.bonbyOwnerIndex === playerIdx) {
            bonbyEl.classList.remove('hidden');
            if (gameState.bonbyIsKing) {
                bonbyEl.className = 'px-2.5 py-0.5 rounded-lg text-xs font-black bg-purple-600 text-white';
                bonbyEl.textContent = `🟣 ${CHAR_NAMES.king}憑依中（威力2倍）`;
            } else {
                bonbyEl.className = 'px-2.5 py-0.5 rounded-lg text-xs font-black bg-amber-400 text-slate-950';
                bonbyEl.textContent = `🟡 ${CHAR_NAMES.bonby}憑依中（${gameState.bonbyMonths}/6ヶ月）`;
            }
        } else {
            bonbyEl.classList.add('hidden');
        }
    }

    const skipEl = document.getElementById('pd-skip-badge');
    if (skipEl) {
        const skips = target.skipTurns || 0;
        if (skips > 0) {
            skipEl.classList.remove('hidden');
            skipEl.textContent = `💤 残り${skips}回休み中`;
        } else {
            skipEl.classList.add('hidden');
        }
    }

    const noahEl = document.getElementById('pd-noah-badge');
    if (noahEl) {
        if (typeof hasActiveNoah === 'function' && hasActiveNoah(target)) {
            noahEl.classList.remove('hidden');
            const until = typeof getNoahUntilLabel === 'function' ? getNoahUntilLabel(target) : '';
            noahEl.textContent = `⛵ ${CHAR_NAMES.noah || 'NoaH'}防御中${until ? `（〜${until}）` : ''}`;
        } else {
            noahEl.classList.add('hidden');
        }
    }

    const locEl = document.getElementById('pd-location');
    if (locEl) {
        const pNode = nodes[target.pos];
        const pTheme = (pNode && typeof getCountryByGrid === 'function')
            ? (COUNTRY_THEMES[getCountryByGrid(pNode.gx, pNode.gz)] || COUNTRY_THEMES.japan)
            : null;
        const rawDist = (typeof getDirectionalGoalDistance === 'function')
            ? getDirectionalGoalDistance(target.pos, target.prevPos)
            : (gameState.goalDistMap ? gameState.goalDistMap[target.pos] : -1);
        const distGoal = rawDist >= 0 ? rawDist : '--';
        locEl.textContent = `📍 現在地: ${pTheme ? pTheme.label + ' ' : ''}${getNearestCityLabel(pNode)} ／ 目的地まで残り ${distGoal}マス`;
    }

    const moneyEl = document.getElementById('pd-money');
    if (moneyEl) {
        moneyEl.textContent = formatMoney(target.money);
        moneyEl.className = `text-sm sm:text-base font-black ${target.money >= 0 ? 'text-emerald-300' : 'text-rose-400'}`;
    }
    const assetsEl = document.getElementById('pd-assets');
    if (assetsEl) assetsEl.textContent = formatMoney(totalAssets);

    const propSumEl = document.getElementById('pd-prop-summary');
    if (propSumEl) propSumEl.textContent = `${propSum.count}件 / +${formatMoney(propSum.halfIncome)}`;

    const cardSumEl = document.getElementById('pd-card-summary');
    if (cardSumEl) cardSumEl.textContent = `${target.cards.length} / 8枚`;

    const cardsCountLbl = document.getElementById('pd-cards-count-label');
    if (cardsCountLbl) cardsCountLbl.textContent = `${target.cards.length} / 8枚`;

    const cardsList = document.getElementById('pd-cards-list');
    if (cardsList) {
        cardsList.innerHTML = '';
        if (target.cards.length === 0) {
            cardsList.innerHTML = `<div class="text-center text-slate-400 text-sm py-8">保有しているカードはありません。</div>`;
        } else {
            target.cards.forEach(cid => {
                const def = CARD_DEFS[cid];
                if (!def) return;
                const isPassive = !!def.passive;
                const isShop = !!(def.ecShop || def.type === 'shop');
                const isAttack = (def.type === 'attack');
                const moveLabel = def.goalWarp
                    ? '移動（👼目的地即ワープ）'
                    : (def.fixedDice ? '移動（🎯1〜10指定）' : `移動（🎲×${def.dice}）`);
                const passiveLabel = (cid === 'noah' && typeof getNoahUntilLabel === 'function')
                    ? `自動防御（〜${getNoahUntilLabel(target)}）`
                    : '自動防御';
                const badgeCls = isPassive
                    ? 'bg-sky-400/25 text-sky-200 border border-sky-300/60'
                    : (isShop
                        ? 'bg-emerald-400/25 text-emerald-200 border border-emerald-300/60'
                        : (isAttack
                            ? 'bg-rose-500/30 text-rose-300 border border-rose-400/50'
                            : (def.goalWarp ? 'bg-amber-400/25 text-amber-200 border border-amber-300/60' : 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/50')));
                const badgeText = isPassive ? passiveLabel : (isShop ? 'ECショップ' : (isAttack ? '妨害・特殊' : moveLabel));

                const row = document.createElement('div');
                row.className = 'bg-slate-800/95 border border-slate-700 rounded-xl p-3 flex flex-col gap-1';
                row.innerHTML = `
                    <div class="flex items-center justify-between gap-2">
                        <span class="font-black text-sm sm:text-base text-white">${def.icon} ${def.name}</span>
                        <span class="px-2 py-0.5 rounded-md text-[11px] font-black shrink-0 ${badgeCls}">${badgeText}</span>
                    </div>
                    <div class="text-xs text-slate-300">${def.desc}</div>
                `;
                cardsList.appendChild(row);
            });
        }
    }

    const propsCountLbl = document.getElementById('pd-props-count-label');
    if (propsCountLbl) {
        const monoText = propSum.monopolyCount > 0 ? `（👑独占 ${propSum.monopolyCount}都市）` : '';
        propsCountLbl.textContent = `全${propSum.count}件・物件資産 ${formatMoney(propSum.totalValue)}${monoText}`;
    }

    const propsList = document.getElementById('pd-props-list');
    if (propsList) {
        propsList.innerHTML = '';
        if (propSum.byCity.length === 0) {
            propsList.innerHTML = `<div class="text-center text-slate-400 text-sm py-8">保有している物件はまだありません。</div>`;
        } else {
            propSum.byCity.forEach(cityGroup => {
                const sec = document.createElement('div');
                sec.className = `rounded-2xl border p-3 ${cityGroup.isMonopoly ? 'bg-amber-950/30 border-amber-400/75' : 'bg-slate-800/85 border-slate-700'}`;

                const monoBadge = cityGroup.isMonopoly
                    ? `<span class="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black">👑 独占 収益×2</span>`
                    : `<span class="px-2 py-0.5 rounded-md bg-slate-700 text-slate-200 text-[10px] font-bold">${cityGroup.ownedCount}/${cityGroup.totalSlots}件</span>`;

                const itemsHtml = cityGroup.items.map(it => `
                    <div class="flex items-center justify-between gap-2 bg-slate-900/85 border border-slate-700/70 rounded-xl px-3 py-1.5 text-xs">
                        <span class="font-bold text-white truncate">${it.name}</span>
                        <div class="flex items-center gap-2 shrink-0 text-[11px]">
                            <span class="text-slate-300">${formatMoney(it.price)}</span>
                            <span class="text-cyan-300 font-bold">年${Math.round(it.rate * 100)}%${cityGroup.isMonopoly ? '×2' : ''}</span>
                            <span class="text-emerald-300 font-black">+${formatMoney(it.halfRevenue)}/半期</span>
                        </div>
                    </div>
                `).join('');

                sec.innerHTML = `
                    <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <div class="flex items-center gap-2">
                            <span class="text-sm sm:text-base font-black text-white">${cityGroup.country} ${cityGroup.cityName}</span>
                            ${monoBadge}
                        </div>
                        <span class="text-xs font-black text-amber-300">半期計 +${formatMoney(cityGroup.cityHalfIncome)}</span>
                    </div>
                    <div class="space-y-1.5">${itemsHtml}</div>
                `;
                propsList.appendChild(sec);
            });
        }
    }

    modal.classList.remove('hidden');
}

function openInspectCardsModal(playerIdx) {
    openPlayerDetailModal(playerIdx);
}

/**
 * ==========================================
 * 4. HUD更新・2Dミニマップ・通知＆カットイン演出
 * ==========================================
 */
function updateHUD() {
    if (!gameState.running || gameState.players.length === 0) return;
    initHudLayout();

    const onlineActive = (typeof isOnlineMode === 'function' && isOnlineMode());
    const syncBtn = document.getElementById('btn-online-sync');
    if (syncBtn) syncBtn.classList.toggle('hidden', !onlineActive);

    const cur = gameState.players[gameState.turnIndex];
    const curNode = nodes[cur.pos];
    const goalCity = cityMap[gameState.goalCityId];

    document.getElementById('hud-date').textContent = `${gameState.year}/${gameState.maxYears}年目 ${gameState.month}月`;
    const turnBadge = document.getElementById('hud-turn-badge');
    if (onlineActive && typeof onlineState !== 'undefined') {
        const isMine = (typeof isMyOnlineTurn === 'function' && isMyOnlineTurn() && !cur.isCpu);
        turnBadge.textContent = isMine
            ? `🌐 ${onlineState.roomId} ｜ ★あなたの手番！`
            : `🌐 ${onlineState.roomId} ｜ 手番: ${cur.name}`;
    } else {
        turnBadge.textContent = `手番: ${cur.name}`;
    }
    document.getElementById('hud-goal-name').textContent = goalCity ? `${goalCity.country} ${goalCity.name}` : '-';

    const distToGoal = (typeof getDirectionalGoalDistance === 'function')
        ? getDirectionalGoalDistance(cur.pos, cur.prevPos)
        : (gameState.goalDistMap ? gameState.goalDistMap[cur.pos] : -1);
    document.getElementById('hud-goal-dist').textContent = distToGoal >= 0 ? `残り ${distToGoal}マス` : '';

    if (curNode && typeof getCountryByGrid === 'function' && typeof COUNTRY_THEMES !== 'undefined') {
        const themeId = getCountryByGrid(curNode.gx, curNode.gz);
        const theme = COUNTRY_THEMES[themeId] || COUNTRY_THEMES.japan;
        const locBar = document.getElementById('hud-location-bar');
        const cLabel = document.getElementById('hud-country-label');
        const nearEl = document.getElementById('hud-near-city');
        if (locBar) locBar.style.borderColor = theme.accentHex;
        if (cLabel) {
            cLabel.textContent = theme.label;
            cLabel.style.color = theme.accentHex;
        }
        if (nearEl) nearEl.textContent = getNearestCityLabel(curNode);
    }

    // 上部1段目：社長ステータスカードを横1列表示（総資産順位バッジ付き・並びは手番順固定）
    const container = document.getElementById('hud-players');
    container.className = 'pointer-events-auto w-full flex flex-nowrap items-stretch gap-2 overflow-x-auto py-1 px-1';
    container.innerHTML = '';

    const rankMap = getPlayerAssetRankMap();
    const lastIdx = gameState.players.length - 1;
    gameState.players.forEach((p, idx) => {
        const col = KART_COLORS.find(c => c.id === p.colorId) || KART_COLORS[0];
        const isTurn = (idx === gameState.turnIndex);
        const hasBonby = (idx === gameState.bonbyOwnerIndex);
        const skips = p.skipTurns || 0;
        const hasNoah = (typeof hasActiveNoah === 'function' && hasActiveNoah(p));
        const noahUntil = (hasNoah && typeof getNoahUntilLabel === 'function') ? getNoahUntilLabel(p) : '';
        const propSum = getPlayerPropertySummary(idx);
        const totalAssets = p.money + propSum.totalValue;
        const rank = rankMap[idx] || 1;
        const rankBadge = getRankBadgeHTML(rank, false);

        const isMeOnline = onlineActive && typeof onlineState !== 'undefined' && (idx === onlineState.mySlotIndex);
        const slotInfo = (onlineActive && typeof onlineState !== 'undefined' && onlineState.slots) ? onlineState.slots[idx] : null;
        const isDisconnectedSub = !!(onlineActive && slotInfo && !slotInfo.isCpu && p.isCpu);

        const meBadge = isMeOnline
            ? `<span class="px-1.5 py-0.5 rounded bg-emerald-400 text-[10px] text-slate-950 font-black whitespace-nowrap shrink-0">あなた</span>`
            : '';

        const subBadge = isDisconnectedSub
            ? `<span class="px-1.5 py-0.5 rounded bg-rose-600 text-[10px] text-white font-black whitespace-nowrap shrink-0" title="切断中のためCPU代打ち中">⚠️代打ち</span>`
            : '';

        const bonbyBadge = hasBonby
            ? (gameState.bonbyIsKing
                ? `<span class="px-1.5 py-0.5 rounded bg-purple-600 text-[11px] text-white font-black whitespace-nowrap shrink-0" title="${CHAR_NAMES.king}憑依中（威力2倍）">🟣${CHAR_NAMES.king}</span>`
                : `<span class="px-1.5 py-0.5 rounded bg-amber-400 text-[11px] text-slate-950 font-black whitespace-nowrap shrink-0" title="${CHAR_NAMES.bonby}憑依中（${gameState.bonbyMonths}/6ヶ月）">🟡${CHAR_NAMES.bonby}${gameState.bonbyMonths}/6</span>`)
            : '';

        const skipBadge = skips > 0
            ? `<span class="px-1.5 py-0.5 rounded bg-rose-950/90 border border-rose-400/70 text-[11px] text-rose-200 font-black whitespace-nowrap shrink-0" title="残り${skips}回休み">💤休${skips}</span>`
            : '';

        const noahBadge = hasNoah
            ? `<span class="px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-300/70 text-[11px] text-sky-200 font-black whitespace-nowrap shrink-0" title="${CHAR_NAMES.noah || 'NoaH'}防御中（${noahUntil}まで有効）">⛵保護</span>`
            : '';

        const pNode = nodes[p.pos];
        const pTheme = (pNode && typeof getCountryByGrid === 'function')
            ? (COUNTRY_THEMES[getCountryByGrid(pNode.gx, pNode.gz)] || COUNTRY_THEMES.japan)
            : null;
        const flagBadge = pTheme ? `<span class="text-sm shrink-0" title="${pTheme.label}">${pTheme.flag}</span>` : '';
        const edgeMargin = (idx === 0 ? ' ml-auto' : '') + (idx === lastIdx ? ' mr-auto' : '');

        const div = document.createElement('div');
        div.title = `${rank}位 ${p.name}（総資産 ${formatMoney(totalAssets)}）／クリックで詳細確認`;
        div.className = `shrink-0 cursor-pointer px-3.5 py-2 rounded-2xl border-2 transition-all hover:border-cyan-300 hover:bg-slate-800/95 min-w-[165px] sm:min-w-[185px] backdrop-blur${edgeMargin} ${isTurn ? 'bg-slate-800/95 border-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.55)]' : 'bg-slate-900/90 border-slate-700/90 opacity-95'}`;
        div.style.borderLeftWidth = '6px';
        div.style.borderLeftColor = col.hex;
        div.innerHTML = `
            <div class="flex items-center justify-between gap-1.5 font-black text-sm sm:text-base text-white leading-tight mb-1 whitespace-nowrap">
                <div class="flex items-center gap-1 min-w-0">
                    ${rankBadge}
                    <span>${p.isCpu ? '🤖' : '👤'}</span>
                    <span class="truncate max-w-[100px]">${p.name}</span>
                    ${meBadge}
                    ${flagBadge}
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    ${noahBadge}
                    ${subBadge}
                    ${skipBadge}
                    ${bonbyBadge}
                </div>
            </div>
            <div class="flex items-center justify-between gap-2.5 text-xs sm:text-sm font-black whitespace-nowrap">
                <span class="${p.money >= 0 ? 'text-emerald-300' : 'text-rose-400'}">${formatMoney(p.money)}</span>
                <div class="flex items-center gap-2 shrink-0">
                    <span class="text-amber-300" title="保有物件数">🏢${propSum.count}</span>
                    <span class="text-cyan-300" title="保有カード数">🎴${p.cards.length}</span>
                </div>
            </div>
        `;
        div.addEventListener('click', () => openPlayerDetailModal(idx));
        container.appendChild(div);
    });

    const canHumanAct = isPlayerInputReady && !cur.isCpu && (!onlineActive || (typeof isMyOnlineTurn === 'function' && isMyOnlineTurn()));
    document.getElementById('btn-roll-dice').disabled = !canHumanAct;
    document.getElementById('btn-open-cards').disabled = !canHumanAct;
    document.getElementById('card-count-badge').textContent = cur.cards.length;

    const flightBtn = document.getElementById('btn-open-flight');
    if (curNode && curNode.city && curNode.city.airport) {
        flightBtn.classList.remove('hidden');
        flightBtn.disabled = !canHumanAct;
    } else {
        flightBtn.classList.add('hidden');
    }

    drawMinimap();
}

function drawMinimap() {
    const canvas = document.getElementById('minimap-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;

    ctx.fillStyle = '#030712';
    ctx.fillRect(0, 0, w, h);

    const unit = (typeof GRID_UNIT !== 'undefined' && GRID_UNIT) ? GRID_UNIT : 3.0;
    const bounds = (typeof GRID_BOUNDS !== 'undefined')
        ? GRID_BOUNDS
        : { minGx: -73, maxGx: 38, minGz: -41, maxGz: 61 };

    const minX = bounds.minGx * unit;
    const maxX = bounds.maxGx * unit;
    const minZ = bounds.minGz * unit;
    const maxZ = bounds.maxGz * unit;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);

    const pad = 6;
    const fitScale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offsetX = (w - spanX * fitScale) * 0.5;
    const offsetZ = (h - spanZ * fitScale) * 0.5;

    const mapX = (x) => offsetX + (x - minX) * fitScale;
    const mapZ = (z) => offsetZ + (z - minZ) * fitScale;

    if (typeof LAND_POLYGONS !== 'undefined') {
        LAND_POLYGONS.forEach(lp => {
            if (!lp.pts || lp.pts.length < 3) return;
            const theme = (typeof COUNTRY_THEMES !== 'undefined' && COUNTRY_THEMES[lp.themeId])
                ? COUNTRY_THEMES[lp.themeId] : null;
            ctx.fillStyle = theme ? theme.minimapFill : 'rgba(30, 58, 95, 0.72)';
            ctx.strokeStyle = theme ? theme.minimapStroke : 'rgba(56, 189, 248, 0.35)';
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            lp.pts.forEach(([gx, gz], idx) => {
                const px = mapX(gx * unit);
                const pz = mapZ(gz * unit);
                if (idx === 0) ctx.moveTo(px, pz);
                else ctx.lineTo(px, pz);
            });
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        });
    }

    ctx.lineWidth = 1.0;
    railEdges.forEach(e => {
        const a = nodes[e.a], b = nodes[e.b];
        if (e.isSea) {
            ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
        } else if (typeof getCountryByGrid === 'function' && typeof COUNTRY_THEMES !== 'undefined') {
            const theme = COUNTRY_THEMES[getCountryByGrid((a.gx + b.gx) * 0.5, (a.gz + b.gz) * 0.5)];
            ctx.strokeStyle = theme ? theme.accentHex : 'rgba(56, 189, 248, 0.65)';
        } else {
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
        }
        ctx.globalAlpha = e.isSea ? 0.9 : 0.65;
        ctx.beginPath();
        ctx.moveTo(mapX(a.x), mapZ(a.z));
        ctx.lineTo(mapX(b.x), mapZ(b.z));
        ctx.stroke();
    });
    ctx.globalAlpha = 1.0;

    CITIES.forEach(c => {
        ctx.fillStyle = c.airport ? '#e879f9' : '#facc15';
        const r = c.airport ? 1.5 : 1.0;
        ctx.fillRect(mapX(c.x) - r, mapZ(c.z) - r, r * 2, r * 2);
    });

    const flagPins = [
        { flag: '🇯🇵', gx: 14,  gz: -18 },
        { flag: '🇰🇷', gx: -32, gz: -12 },
        { flag: '🇹🇼', gx: -26, gz: 28  },
        { flag: '🇻🇳', gx: -41, gz: 17  },
        { flag: '🇲🇾', gx: -50, gz: 46  },
        { flag: '🇸🇬', gx: -48, gz: 58  },
        { flag: '🇮🇳', gx: -62, gz: 14  }
    ];
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    flagPins.forEach(fp => ctx.fillText(fp.flag, mapX(fp.gx * unit), mapZ(fp.gz * unit)));

    const gCity = cityMap[gameState.goalCityId];
    if (gCity) {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(mapX(gCity.x), mapZ(gCity.z), 5.0, 0, Math.PI * 2);
        ctx.stroke();
    }

    gameState.players.forEach((p, idx) => {
        const n = nodes[p.pos];
        if (!n) return;
        const col = KART_COLORS.find(c => c.id === p.colorId) || KART_COLORS[0];
        ctx.fillStyle = col.hex;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = idx === gameState.turnIndex ? 2 : 1;
        ctx.beginPath();
        ctx.arc(mapX(n.x), mapZ(n.z), idx === gameState.turnIndex ? 4.0 : 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
    });
}

function showCountryEntryBanner(theme, playerName = '') {
    initHudLayout();
    const banner = document.getElementById('country-entry-banner');
    const subEl = document.getElementById('entry-banner-sub');
    const titleEl = document.getElementById('entry-banner-title');
    if (!banner || !theme) return;

    banner.style.borderColor = theme.accentHex;
    banner.style.boxShadow = `0 0 28px ${theme.accentHex}66`;
    if (subEl) {
        subEl.style.color = theme.accentHex;
        subEl.textContent = `BORDER CROSSING ・ ${theme.shortName}`;
    }
    if (titleEl) {
        titleEl.textContent = playerName ? `${playerName}：${theme.welcomeMsg}` : theme.welcomeMsg;
    }

    banner.classList.remove('hidden');
    clearTimeout(banner._timer);
    banner._timer = setTimeout(() => banner.classList.add('hidden'), 2600);
}

function checkBorderCrossing(player, fromNodeIdx, toNodeIdx) {
    if (typeof getCountryByGrid !== 'function' || typeof COUNTRY_THEMES === 'undefined') return;
    const fromNode = nodes[fromNodeIdx];
    const toNode = nodes[toNodeIdx];
    if (!fromNode || !toNode) return;

    const prevThemeId = getCountryByGrid(fromNode.gx, fromNode.gz);
    const nextThemeId = getCountryByGrid(toNode.gx, toNode.gz);
    if (prevThemeId !== nextThemeId) {
        const theme = COUNTRY_THEMES[nextThemeId];
        if (theme) showCountryEntryBanner(theme, player ? player.name : '');
    }
}

function showToast(msg, duration = 6000) {
    const box = document.getElementById('toast-box');
    if (!box) return;
    box.className = TOAST_BASE_CLASS;
    box.style.width = 'max-content';
    box.style.maxWidth = '92vw';
    box.textContent = msg;
    clearTimeout(box._timer);
    box._timer = setTimeout(() => box.classList.add('hidden'), duration);
}

function showFloatingMoney(amount) {
    const container = document.getElementById('floating-money-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `float-money-anim text-2xl sm:text-4xl font-black whitespace-nowrap drop-shadow-[0_3px_10px_rgba(0,0,0,0.9)] ${amount >= 0 ? 'text-emerald-300' : 'text-rose-400'}`;
    el.textContent = (amount >= 0 ? '+' : '') + formatMoney(amount);
    container.appendChild(el);
    setTimeout(() => el.remove(), 1600);
}

function triggerFlash() {
    const el = document.getElementById('screen-flash');
    if (!el) return;
    el.style.opacity = '0.85';
    setTimeout(() => { el.style.opacity = '0'; }, 90);
}

function triggerSpeedLines(isDanger = false, duration = 1200) {
    const el = document.getElementById('speed-lines');
    if (!el) return;
    el.classList.toggle('danger', isDanger);
    el.classList.add('active');
    clearTimeout(el._timer);
    el._timer = setTimeout(() => el.classList.remove('active'), duration);
}

function showCutin({ title, desc, badge = 'SPECIAL EVENT', theme = 'gold', charType = 'guide', suitColor = '#00f0ff', speech = 'やったー！！', autoCloseMs = 0 }) {
    return new Promise(resolve => {
        const overlay = document.getElementById('cutin-overlay');
        const sunburst = document.getElementById('cutin-sunburst');
        const charWrap = document.getElementById('cutin-char-wrap');
        const card = document.getElementById('cutin-card');
        const badgeEl = document.getElementById('cutin-badge');
        const titleEl = document.getElementById('cutin-title');
        const descEl = document.getElementById('cutin-desc');
        const speechEl = document.getElementById('cutin-speech');
        const closeBtn = document.getElementById('btn-cutin-close');
        if (!overlay || !card) { resolve(); return; }

        const onlineActive = (typeof isOnlineMode === 'function' && isOnlineMode());
        if (onlineActive && typeof document !== 'undefined' && document.hidden) {
            setTimeout(resolve, 120);
            return;
        }

        const wrapper = card.parentElement;
        if (wrapper && wrapper !== overlay) {
            wrapper.style.maxWidth = '720px';
            wrapper.style.width = '92vw';
        }
        card.style.minHeight = '300px';

        const cardBase = 'relative z-10 w-full pt-14 pb-8 px-6 sm:px-10 rounded-3xl border-4 text-center flex flex-col items-center justify-center';
        const badgeBase = 'inline-block px-4 py-1 rounded-full font-cyber font-black text-xs sm:text-sm tracking-widest mb-2.5';
        const titleBase = 'text-3xl sm:text-4xl font-black drop-shadow mb-3';

        if (theme === 'danger') {
            sunburst.style.background = 'repeating-conic-gradient(from 0deg, rgba(244,63,94,0.65) 0deg 15deg, transparent 15deg 30deg)';
            card.className = `${cardBase} border-rose-500 shadow-[0_0_55px_rgba(244,63,94,0.7)]`;
            badgeEl.className = `${badgeBase} bg-rose-500 text-white`;
            titleEl.className = `${titleBase} text-rose-400`;
        } else if (theme === 'purple') {
            sunburst.style.background = 'repeating-conic-gradient(from 0deg, rgba(168,85,247,0.7) 0deg 15deg, transparent 15deg 30deg)';
            card.className = `${cardBase} border-purple-500 shadow-[0_0_55px_rgba(168,85,247,0.75)]`;
            badgeEl.className = `${badgeBase} bg-purple-500 text-white`;
            titleEl.className = `${titleBase} text-purple-300`;
        } else if (theme === 'speed') {
            sunburst.style.background = 'repeating-conic-gradient(from 0deg, rgba(34,211,238,0.65) 0deg 15deg, transparent 15deg 30deg)';
            card.className = `${cardBase} border-cyan-400 shadow-[0_0_55px_rgba(34,211,238,0.7)]`;
            badgeEl.className = `${badgeBase} bg-cyan-400 text-slate-950`;
            titleEl.className = `${titleBase} text-cyan-300`;
        } else {
            sunburst.style.background = 'repeating-conic-gradient(from 0deg, rgba(250,204,21,0.68) 0deg 15deg, transparent 15deg 30deg)';
            card.className = `${cardBase} border-amber-400 shadow-[0_0_55px_rgba(251,191,36,0.7)]`;
            badgeEl.className = `${badgeBase} bg-amber-400 text-slate-950`;
            titleEl.className = `${titleBase} text-amber-300`;
        }

        descEl.className = 'text-xl sm:text-2xl font-black text-white leading-relaxed tracking-wide drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] mt-1 mb-6 px-2';
        if (closeBtn) {
            closeBtn.style.padding = '0.65rem 2.4rem';
            closeBtn.style.fontSize = '1.05rem';
        }

        badgeEl.textContent = badge;
        titleEl.textContent = title;
        descEl.textContent = desc;
        speechEl.textContent = speech;

        charWrap.classList.remove('char-pop-flex', 'char-pop-anim');
        charWrap.innerHTML = getCharacterSVG(charType, suitColor);
        void charWrap.offsetWidth;
        charWrap.classList.add('char-pop-flex');

        overlay.classList.remove('hidden');

        let finished = false;
        let autoTimer = null;
        const done = () => {
            if (finished) return;
            finished = true;
            if (autoTimer) clearTimeout(autoTimer);
            overlay.classList.add('hidden');
            pendingCutinResolver = null;
            resolve();
        };
        pendingCutinResolver = done;

        // オンライン対戦中は全端末のテンポを保つため、未押下でも一定時間後に自動進行（OK押下で即閉じ可）
        const effectiveAutoMs = autoCloseMs > 0 ? autoCloseMs : (onlineActive ? 3800 : 0);
        if (effectiveAutoMs > 0) autoTimer = setTimeout(done, effectiveAutoMs);
    });
}

function showDialogueCutin(dialogueKey, vars, options = {}) {
    const dlg = DIALOGUES[dialogueKey];
    return showCutin({
        badge:  dlg ? dlg.badge : 'SPECIAL EVENT',
        title:  dlg ? formatText(dlg.title, vars) : '',
        desc:   dlg ? formatText(dlg.desc, vars) : '',
        speech: dlg ? formatText(dlg.speech, vars) : '',
        ...options
    });
}

/**
 * ==========================================
 * 5. ルート選択・物件・ECサイト・対象選択・目指定・ルーレット・決算モーダル
 * ==========================================
 */
function waitForHumanRouteChoice(reachableMap, totalSteps) {
    return new Promise(resolve => {
        const panel = document.getElementById('route-choice-panel');
        const btnWrap = document.getElementById('route-choice-buttons');
        const stepsLabel = document.getElementById('route-steps-label');
        const baseLabelText = `${totalSteps}マス移動（候補 ${reachableMap.size}カ所）`;
        stepsLabel.textContent = baseLabelText;
        btnWrap.className = 'flex flex-wrap gap-1.5 max-h-32 overflow-y-auto py-1.5 px-1';

        const curPlayer = gameState.players[gameState.turnIndex];
        const curNode = curPlayer ? nodes[curPlayer.pos] : null;
        const routeSession = gameSessionId;
        const onlineActive = (typeof isOnlineMode === 'function' && isOnlineMode());

        let resolved = false;
        let countdownTimer = null;
        const choosePath = (path, playSound = true) => {
            if (resolved) return;
            resolved = true;
            if (countdownTimer) clearInterval(countdownTimer);
            panel.classList.add('hidden');
            pendingRouteResolver = null;
            if (playSound) { try { sfx.click(); } catch (e) {} }
            resolve(path);
        };

        const list = Array.from(reachableMap.entries()).map(([nodeIdx, path]) => {
            const endPrevIdx = (path && path.length >= 2) ? path[path.length - 2] : (curPlayer ? curPlayer.prevPos : -1);
            const d = (typeof getDirectionalGoalDistance === 'function')
                ? getDirectionalGoalDistance(nodeIdx, endPrevIdx)
                : (gameState.goalDistMap ? gameState.goalDistMap[nodeIdx] : 999);
            return {
                nodeIdx, path, node: nodes[nodeIdx],
                dist: d >= 0 ? d : 999
            };
        }).sort((a, b) => a.dist - b.dist);

        btnWrap.innerHTML = '';
        list.slice(0, 20).forEach(item => {
            const n = item.node;
            const isGoal = (n.cityId === gameState.goalCityId);
            const arrow = getDirArrow(curNode, n);
            const kindMap = {
                blue: '🔵 プラス', red: '⚫ マイナス', yellow: '⚪ カード', green: '🟠 イベント',
                city: `🏙️ ${n.city ? n.city.name : '駅'}`
            };
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `game-btn route-choice-btn px-3 py-1.5 rounded-xl text-xs font-black ${isGoal ? 'bg-amber-400 text-slate-950 border-2 border-yellow-200' : 'bg-slate-800 border border-cyan-400/70 text-white'}`;
            b.textContent = isGoal
                ? `🎯 ${n.city.name}（ゴール!!）`
                : `${kindMap[n.kind]}${arrow ? ' ' + arrow : ''} (残${item.dist})`;

            let touchStartX = 0, touchStartY = 0, touchTracking = false;
            b.addEventListener('pointerdown', (e) => {
                e.stopPropagation();
                if (e.pointerType === 'touch') {
                    touchTracking = true; touchStartX = e.clientX; touchStartY = e.clientY;
                    return;
                }
                if (e.button === 0) { e.preventDefault(); choosePath(item.path, true); }
            });
            b.addEventListener('pointerup', (e) => {
                e.stopPropagation();
                if (e.pointerType === 'touch' && touchTracking) {
                    touchTracking = false;
                    if (Math.hypot(e.clientX - touchStartX, e.clientY - touchStartY) < 16) {
                        e.preventDefault(); choosePath(item.path, true);
                    }
                }
            });
            b.addEventListener('click', (e) => { e.stopPropagation(); choosePath(item.path, true); });
            btnWrap.appendChild(b);
        });

        panel.classList.remove('hidden');
        pendingRouteResolver = (path) => choosePath(path, false);

        // オンライン対戦時：待機側(67秒)より先に60秒で自動確定し、全端末を同一ルートへ揃える
        if (onlineActive && list.length > 0) {
            let remain = 60;
            stepsLabel.textContent = `${baseLabelText} ｜ ⏱️ 自動確定まで ${remain}秒`;
            countdownTimer = setInterval(() => {
                if (resolved || routeSession !== gameSessionId) {
                    clearInterval(countdownTimer);
                    return;
                }
                remain--;
                if (remain <= 0) {
                    choosePath(list[0].path, false);
                } else {
                    stepsLabel.textContent = `${baseLabelText} ｜ ⏱️ 自動確定まで ${remain}秒`;
                }
            }, 1000);
        }
    });
}

function openPropertyModal(player, cityId) {
    return new Promise(resolve => {
        const city = cityMap[cityId];
        const list = gameState.properties[cityId];
        if (!city || !list) { resolve(); return; }

        const modal = document.getElementById('property-modal');
        const countryEl = document.getElementById('prop-country-label');
        const titleEl = document.getElementById('prop-city-title');
        const moneyEl = document.getElementById('prop-player-money');
        const monoBanner = document.getElementById('prop-monopoly-banner');
        const listEl = document.getElementById('prop-list');
        const closeBtn = document.getElementById('btn-prop-close');
        const modalSession = gameSessionId;
        const onlineActive = (typeof isOnlineMode === 'function' && isOnlineMode());

        if (closeBtn && !closeBtn.dataset.baseLabel) {
            closeBtn.dataset.baseLabel = closeBtn.textContent || '閉じる';
        }
        const baseCloseLabel = closeBtn ? (closeBtn.dataset.baseLabel || '閉じる') : '閉じる';

        let monopolyCelebrated = list.every(p => p.ownerIndex === player.index);
        countryEl.textContent = city.country;
        titleEl.textContent = `${city.name} 物件ショップ`;

        const renderProps = () => {
            moneyEl.textContent = formatMoney(player.money);
            monoBanner.classList.toggle('hidden', !list.every(p => p.ownerIndex === player.index));
            listEl.innerHTML = '';

            list.forEach((prop, propIdx) => {
                const isOwned = (prop.ownerIndex !== null && prop.ownerIndex !== undefined);
                const owner = isOwned ? gameState.players[prop.ownerIndex] : null;
                const ownerCol = owner ? (KART_COLORS.find(c => c.id === owner.colorId) || KART_COLORS[0]) : null;
                const canBuy = !isOwned && player.money >= prop.price;

                const row = document.createElement('div');
                row.className = 'bg-slate-800 border border-slate-700 rounded-2xl p-3 flex items-center justify-between gap-2';
                if (ownerCol) { row.style.borderLeftWidth = '5px'; row.style.borderLeftColor = ownerCol.hex; }

                row.innerHTML = `
                    <div class="min-w-0">
                        <div class="font-black text-sm text-white truncate">${prop.name}</div>
                        <div class="text-xs text-slate-300">
                            価格: <span class="text-amber-300 font-bold">${formatMoney(prop.price)}</span> ／ 年間収益率: <span class="text-cyan-300 font-bold">${Math.round(prop.rate * 100)}%</span>（上期・下期各50%）
                        </div>
                        ${owner ? `<div class="text-[11px] font-bold mt-0.5" style="color:${ownerCol.light}">所有: ${owner.name}</div>` : ''}
                    </div>
                `;

                if (!isOwned) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.disabled = !canBuy;
                    btn.className = 'game-btn px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs shrink-0';
                    btn.textContent = '購入';
                    btn.onclick = async () => {
                        if (player.money < prop.price || prop.ownerIndex !== null) return;
                        player.money -= prop.price;
                        prop.ownerIndex = player.index;

                        // オンライン対戦中：他端末へ物件購入を配信
                        if (onlineActive && typeof pushOnlineAction === 'function') {
                            pushOnlineAction('BUY_PROP', { cityId, propIdx });
                        }

                        sfx.coin(); showFloatingMoney(-prop.price);
                        rebuildPropertyFlags(); updateHUD(); renderProps();

                        if (!monopolyCelebrated && list.every(p => p.ownerIndex === player.index)) {
                            monopolyCelebrated = true;
                            await celebrateCityMonopoly(player, cityId);
                        }
                    };
                    row.appendChild(btn);
                } else {
                    const badge = document.createElement('span');
                    badge.className = 'px-2.5 py-1 rounded-xl bg-slate-700 text-slate-300 text-[11px] font-bold shrink-0';
                    badge.textContent = prop.ownerIndex === player.index ? '所有済' : '売切';
                    row.appendChild(badge);
                }
                listEl.appendChild(row);
            });
        };

        renderProps();
        modal.classList.remove('hidden');

        let finished = false;
        let countdownTimer = null;
        const finishModal = () => {
            if (finished) return;
            finished = true;
            if (countdownTimer) clearInterval(countdownTimer);
            if (closeBtn) closeBtn.textContent = baseCloseLabel;
            modal.classList.add('hidden');
            pendingPropResolver = null;
            if (onlineActive && modalSession === gameSessionId && typeof pushOnlineAction === 'function') {
                pushOnlineAction('END_PROP', { cityId });
            }
            resolve();
        };
        pendingPropResolver = finishModal;

        // オンライン対戦時：待機側(67秒)より先に60秒で自動終了し、END_PROPを確実に送信
        if (onlineActive) {
            let remain = 60;
            if (closeBtn) closeBtn.textContent = `${baseCloseLabel}（自動終了 ${remain}秒）`;
            countdownTimer = setInterval(() => {
                if (finished || modalSession !== gameSessionId) {
                    clearInterval(countdownTimer);
                    if (closeBtn) closeBtn.textContent = baseCloseLabel;
                    return;
                }
                remain--;
                if (remain <= 0) {
                    finishModal();
                } else if (closeBtn) {
                    closeBtn.textContent = `${baseCloseLabel}（自動終了 ${remain}秒）`;
                }
            }, 1000);
        }
    });
}

// 物件ECサイトカード専用：全都市の物件を所持金に応じてリモート購入できるモーダル
function openEcShopModal(player) {
    return new Promise(resolve => {
        let modal = document.getElementById('ec-shop-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'ec-shop-modal';
            modal.className = 'hidden fixed inset-0 z-[210] flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-md';
            document.body.appendChild(modal);
        }

        const modalSession = gameSessionId;
        const onlineActive = (typeof isOnlineMode === 'function' && isOnlineMode());
        const countries = ['ALL', ...Array.from(new Set(CITIES.map(c => c.country)))];
        const fereName = (typeof CHAR_NAMES !== 'undefined' && CHAR_NAMES.fere) ? CHAR_NAMES.fere : 'フェレ';

        let selectedCountry = 'ALL';
        let filterMode = 'affordable'; // 'affordable' | 'available' | 'all'
        let sortMode = 'rate_desc';    // 'rate_desc' | 'price_asc' | 'price_desc' | 'city'
        let searchQuery = '';
        let sessionBoughtCount = 0;
        let sessionSpent = 0;

        modal.innerHTML = `
            <div class="w-full max-w-5xl max-h-[90vh] bg-slate-900 border-2 border-emerald-400 rounded-3xl p-4 sm:p-5 shadow-[0_0_55px_rgba(52,211,153,0.4)] flex flex-col gap-3">
                <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-700/80">
                    <div class="flex items-center gap-3 min-w-0">
                        <div class="w-12 h-12 rounded-2xl bg-slate-950 border-2 border-emerald-400/75 p-0.5 shrink-0 overflow-hidden">${typeof getCharacterSVG === 'function' ? getCharacterSVG('fere') : '🛒'}</div>
                        <div class="min-w-0">
                            <div class="text-[11px] font-black text-emerald-300 tracking-wide">🐾 ${fereName}の特設ネットショップ「時代はネットショッピングだよ♠」</div>
                            <h3 class="text-lg sm:text-xl font-black text-white truncate">🛒 物件ECサイト（全都市リモート購入）</h3>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        <div class="bg-slate-950/90 border border-emerald-400/50 rounded-xl px-3 py-1.5 text-right">
                            <div class="text-[10px] font-bold text-slate-400">所持金</div>
                            <div id="ec-player-money" class="text-sm sm:text-base font-black text-emerald-300">-</div>
                        </div>
                        <button type="button" id="btn-ec-close" class="game-btn px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs sm:text-sm shrink-0">買い物を終了</button>
                    </div>
                </div>

                <div class="flex flex-col gap-2 bg-slate-800/75 border border-slate-700 rounded-2xl p-2.5 sm:p-3">
                    <div id="ec-country-tabs" class="flex flex-wrap items-center gap-1.5"></div>
                    <div class="flex flex-wrap items-center gap-2">
                        <div id="ec-filter-btns" class="flex flex-wrap items-center gap-1"></div>
                        <select id="ec-sort-select" class="bg-slate-950 border border-slate-600 rounded-xl px-2.5 py-1.5 text-xs font-bold text-amber-300 outline-none">
                            <option value="rate_desc">収益率が高い順</option>
                            <option value="price_asc">価格が安い順</option>
                            <option value="price_desc">価格が高い順</option>
                            <option value="city">都市順</option>
                        </select>
                        <input id="ec-search-input" type="text" placeholder="都市名・物件名で検索..." class="flex-1 min-w-[140px] bg-slate-950 border border-slate-600 focus:border-emerald-400 rounded-xl px-3 py-1.5 text-xs font-bold text-white outline-none" />
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-300 px-0.5">
                        <span id="ec-result-count">0件表示</span>
                        <span id="ec-cart-summary" class="text-amber-300">今回の購入: 0件（0万円）</span>
                    </div>
                </div>

                <div id="ec-prop-list" class="flex-1 min-h-[220px] max-h-[52vh] overflow-y-auto space-y-2 pr-1"></div>
            </div>
        `;

        const moneyEl = modal.querySelector('#ec-player-money');
        const countryTabsEl = modal.querySelector('#ec-country-tabs');
        const filterBtnsEl = modal.querySelector('#ec-filter-btns');
        const sortSelect = modal.querySelector('#ec-sort-select');
        const searchInput = modal.querySelector('#ec-search-input');
        const countEl = modal.querySelector('#ec-result-count');
        const cartEl = modal.querySelector('#ec-cart-summary');
        const listEl = modal.querySelector('#ec-prop-list');
        const closeBtn = modal.querySelector('#btn-ec-close');
        const baseCloseLabel = '買い物を終了';

        const renderControls = () => {
            countryTabsEl.innerHTML = '';
            countries.forEach(country => {
                const active = (selectedCountry === country);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `px-2.5 py-1 rounded-xl text-xs font-black transition-all ${active ? 'bg-emerald-400 text-slate-950 shadow' : 'bg-slate-900/90 text-slate-300 border border-slate-700 hover:text-white'}`;
                btn.textContent = country === 'ALL' ? '🌏 全エリア' : country;
                btn.onclick = () => {
                    sfx.click();
                    selectedCountry = country;
                    renderControls();
                    renderList();
                };
                countryTabsEl.appendChild(btn);
            });

            const filters = [
                { id: 'affordable', label: '💰 購入可能のみ' },
                { id: 'available',  label: '🏷️ 未所有のみ' },
                { id: 'all',        label: '📋 すべて' }
            ];
            filterBtnsEl.innerHTML = '';
            filters.forEach(f => {
                const active = (filterMode === f.id);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = `px-2.5 py-1 rounded-xl text-xs font-black ${active ? 'bg-cyan-400 text-slate-950' : 'bg-slate-900 text-slate-300 border border-slate-700 hover:text-white'}`;
                btn.textContent = f.label;
                btn.onclick = () => {
                    sfx.click();
                    filterMode = f.id;
                    renderControls();
                    renderList();
                };
                filterBtnsEl.appendChild(btn);
            });
        };

        const renderList = () => {
            if (moneyEl) {
                moneyEl.textContent = formatMoney(player.money);
                moneyEl.className = `text-sm sm:text-base font-black ${player.money >= 0 ? 'text-emerald-300' : 'text-rose-400'}`;
            }
            if (cartEl) {
                cartEl.textContent = `今回の購入: ${sessionBoughtCount}件（${formatMoney(sessionSpent)}）`;
            }

            const q = searchQuery.trim().toLowerCase();
            const rows = [];

            CITIES.forEach((city, cityOrder) => {
                if (selectedCountry !== 'ALL' && city.country !== selectedCountry) return;
                const cityList = gameState.properties[city.id];
                if (!Array.isArray(cityList)) return;

                const myOwnedInCity = cityList.filter(p => p.ownerIndex === player.index).length;
                const unownedInCity = cityList.filter(p => p.ownerIndex === null || p.ownerIndex === undefined).length;
                const isMonopolyReach = (myOwnedInCity + 1 === cityList.length && unownedInCity === 1);

                cityList.forEach((prop, propIdx) => {
                    const isOwned = (prop.ownerIndex !== null && prop.ownerIndex !== undefined);
                    const canBuy = !isOwned && player.money >= prop.price;

                    if (filterMode === 'affordable' && !canBuy) return;
                    if (filterMode === 'available' && isOwned) return;

                    if (q) {
                        const hay = `${city.country} ${city.name} ${prop.name}`.toLowerCase();
                        if (!hay.includes(q)) return;
                    }

                    rows.push({
                        city,
                        cityOrder,
                        cityList,
                        prop,
                        propIdx,
                        isOwned,
                        canBuy,
                        isMonopolyReach
                    });
                });
            });

            rows.sort((a, b) => {
                if (sortMode === 'rate_desc') {
                    if (b.prop.rate !== a.prop.rate) return b.prop.rate - a.prop.rate;
                    return a.prop.price - b.prop.price;
                }
                if (sortMode === 'price_asc') {
                    if (a.prop.price !== b.prop.price) return a.prop.price - b.prop.price;
                    return b.prop.rate - a.prop.rate;
                }
                if (sortMode === 'price_desc') {
                    if (b.prop.price !== a.prop.price) return b.prop.price - a.prop.price;
                    return b.prop.rate - a.prop.rate;
                }
                if (a.cityOrder !== b.cityOrder) return a.cityOrder - b.cityOrder;
                return a.propIdx - b.propIdx;
            });

            if (countEl) {
                countEl.textContent = `${rows.length}件表示`;
            }

            listEl.innerHTML = '';
            if (rows.length === 0) {
                listEl.innerHTML = `
                    <div class="text-center text-slate-400 text-sm py-10">
                        条件に一致する物件がありません。<br>
                        <span class="text-xs text-slate-500">フィルターを「未所有のみ」や「全エリア」に切り替えてみてください。</span>
                    </div>
                `;
                return;
            }

            rows.forEach(({ city, cityList, prop, propIdx, isOwned, canBuy, isMonopolyReach }) => {
                const owner = isOwned ? gameState.players[prop.ownerIndex] : null;
                const ownerCol = owner ? (KART_COLORS.find(c => c.id === owner.colorId) || KART_COLORS[0]) : null;
                const halfRev = Math.round(prop.price * prop.rate * 0.5);

                const row = document.createElement('div');
                row.className = `rounded-2xl border p-3 flex items-center justify-between gap-2 ${canBuy ? 'bg-slate-800/95 border-slate-700 hover:border-emerald-400/70' : 'bg-slate-800/55 border-slate-800 opacity-85'}`;
                if (ownerCol) {
                    row.style.borderLeftWidth = '5px';
                    row.style.borderLeftColor = ownerCol.hex;
                }

                row.innerHTML = `
                    <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span class="px-1.5 py-0.5 rounded-md bg-slate-950/90 border border-slate-700 text-[10px] font-black text-cyan-200 shrink-0">${city.country} ${city.name}</span>
                            <span class="font-black text-sm text-white truncate">${prop.name}</span>
                            ${!isOwned && isMonopolyReach ? '<span class="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black shrink-0">👑あと1件で独占!</span>' : ''}
                        </div>
                        <div class="text-xs text-slate-300 mt-1">
                            価格: <span class="text-amber-300 font-bold">${formatMoney(prop.price)}</span>
                            ／ 年間収益率: <span class="text-cyan-300 font-bold">${Math.round(prop.rate * 100)}%</span>
                            （半期 <span class="text-emerald-300 font-bold">+${formatMoney(halfRev)}</span>）
                        </div>
                        ${owner ? `<div class="text-[11px] font-bold mt-0.5" style="color:${ownerCol.light}">所有: ${owner.name}</div>` : ''}
                    </div>
                `;

                if (!isOwned) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.disabled = !canBuy;
                    btn.className = 'game-btn px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs shrink-0';
                    btn.textContent = '購入';
                    btn.onclick = async () => {
                        if (player.money < prop.price || prop.ownerIndex !== null) return;
                        const wasMonopoly = cityList.every(p => p.ownerIndex === player.index);
                        player.money -= prop.price;
                        prop.ownerIndex = player.index;
                        sessionBoughtCount++;
                        sessionSpent += prop.price;

                        // オンライン対戦中：他端末へ物件購入を配信
                        if (onlineActive && typeof pushOnlineAction === 'function') {
                            pushOnlineAction('BUY_PROP', { cityId: city.id, propIdx });
                        }

                        sfx.coin();
                        showFloatingMoney(-prop.price);
                        rebuildPropertyFlags();
                        updateHUD();
                        renderList();

                        if (!wasMonopoly && cityList.every(p => p.ownerIndex === player.index)) {
                            await celebrateCityMonopoly(player, city.id);
                        }
                    };
                    row.appendChild(btn);
                } else {
                    const badge = document.createElement('span');
                    badge.className = 'px-2.5 py-1 rounded-xl bg-slate-700 text-slate-300 text-[11px] font-bold shrink-0';
                    badge.textContent = prop.ownerIndex === player.index ? '所有済' : '売切';
                    row.appendChild(badge);
                }
                listEl.appendChild(row);
            });
        };

        sortSelect.addEventListener('change', (e) => {
            sortMode = e.target.value;
            renderList();
        });
        searchInput.addEventListener('input', (e) => {
            searchQuery = e.target.value;
            renderList();
        });

        let finished = false;
        let countdownTimer = null;
        const finishModal = () => {
            if (finished) return;
            finished = true;
            if (countdownTimer) clearInterval(countdownTimer);
            modal.classList.add('hidden');
            pendingPropResolver = null;
            if (onlineActive && modalSession === gameSessionId && typeof pushOnlineAction === 'function') {
                pushOnlineAction('END_PROP', { cityId: 'ecshop' });
            }
            resolve();
        };

        closeBtn.addEventListener('click', () => {
            sfx.click();
            finishModal();
        });
        pendingPropResolver = finishModal;

        renderControls();
        renderList();
        modal.classList.remove('hidden');

        // オンライン対戦時：待機側(67秒)より先に60秒で自動終了し、END_PROPを確実に送信
        if (onlineActive) {
            let remain = 60;
            closeBtn.textContent = `${baseCloseLabel}（自動終了 ${remain}秒）`;
            countdownTimer = setInterval(() => {
                if (finished || modalSession !== gameSessionId) {
                    clearInterval(countdownTimer);
                    return;
                }
                remain--;
                if (remain <= 0) {
                    finishModal();
                } else {
                    closeBtn.textContent = `${baseCloseLabel}（自動終了 ${remain}秒）`;
                }
            }, 1000);
        }
    });
}

function openTargetModal(player, def) {
    return new Promise(resolve => {
        const modal = document.getElementById('target-modal');
        const titleEl = document.getElementById('target-modal-title');
        const descEl = document.getElementById('target-modal-desc');
        const listEl = document.getElementById('target-list');

        titleEl.textContent = `${def.icon} ${def.name}：対象を選択`;
        descEl.textContent = def.desc;
        listEl.innerHTML = '';

        const candidates = gameState.players.filter(p => def.id === 'hiroshima' ? true : p.index !== player.index);
        if (candidates.length === 0) {
            listEl.innerHTML = '<div class="text-center text-slate-400 text-sm py-5">対象にできる他プレイヤーがいません。</div>';
        } else {
            candidates.forEach(target => {
                const col = KART_COLORS.find(c => c.id === target.colorId) || KART_COLORS[0];
                const isSelf = (target.index === player.index);
                const isNoahProtected = !isSelf && (typeof hasActiveNoah === 'function' && hasActiveNoah(target));
                const noahUntil = (isNoahProtected && typeof getNoahUntilLabel === 'function') ? getNoahUntilLabel(target) : '';
                const stealAmt = target.money > 0 ? Math.floor(target.money * 0.25) : 0;
                const rawDist = (typeof getDirectionalGoalDistance === 'function')
                    ? getDirectionalGoalDistance(target.pos, target.prevPos)
                    : (gameState.goalDistMap ? gameState.goalDistMap[target.pos] : -1);
                const distGoal = rawDist >= 0 ? rawDist : '--';

                let subText = `現金: ${formatMoney(target.money)} ／ 目的地まで残${distGoal}マス`;
                let canSelect = true;

                if (def.id === 'steal') {
                    subText = `現在の現金: ${formatMoney(target.money)} → 奪取額: ${formatMoney(stealAmt)}`;
                } else if (def.id === 'passbonby') {
                    subText = `目的地まで残${distGoal}マス ／ 現金: ${formatMoney(target.money)}`;
                } else if (def.id === 'hiroshima') {
                    subText = `現在地: ${getNearestCityLabel(nodes[target.pos])} ／ 目的地まで残${distGoal}マス`;
                } else if (def.id === 'propsteal') {
                    const topProps = getTopPropertyCandidates(target.index);
                    if (topProps.length > 0) {
                        const tp = topProps[0];
                        subText = `最高額物件: ${tp.item.name}（${tp.cityName}・${formatMoney(tp.item.price)}）${topProps.length > 1 ? ' ほか' : ''}`;
                    } else {
                        subText = '所有物件なし（選択不可）';
                        canSelect = false;
                    }
                }

                const row = document.createElement('div');
                row.className = 'bg-slate-800 border border-slate-700 rounded-2xl p-3 flex items-center justify-between gap-2';
                row.style.borderLeftWidth = '5px';
                row.style.borderLeftColor = col.hex;
                row.innerHTML = `
                    <div class="min-w-0">
                        <div class="font-black text-sm text-white truncate">
                            ${target.isCpu ? '🤖' : '👤'} ${target.name}${isSelf ? '（自分）' : ''}
                            ${gameState.bonbyOwnerIndex === target.index ? (gameState.bonbyIsKing ? ' 🟣' : ' 🟡') : ''}
                            ${isNoahProtected ? ' <span class="px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-300/70 text-[10px] text-sky-200 font-black">⛵防御中</span>' : ''}
                        </div>
                        <div class="text-xs text-slate-300">${subText}</div>
                        ${isNoahProtected ? `<div class="text-[11px] font-bold text-sky-300 mt-0.5">※${CHAR_NAMES.noah || 'NoaH'}の結界により跳ね返されます（〜${noahUntil}）</div>` : ''}
                    </div>
                `;
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.disabled = !canSelect;
                btn.className = 'game-btn px-3.5 py-1.5 rounded-xl bg-rose-500 text-white font-black text-xs shrink-0';
                btn.textContent = '決定';
                btn.onclick = () => {
                    if (!canSelect) return;
                    sfx.click(); modal.classList.add('hidden'); pendingTargetResolver = null; resolve(target.index);
                };
                row.appendChild(btn);
                listEl.appendChild(row);
            });
        }

        modal.classList.remove('hidden');
        pendingTargetResolver = (result) => { modal.classList.add('hidden'); pendingTargetResolver = null; resolve(result); };
    });
}

function openCardStealModal(player) {
    return new Promise(resolve => {
        const modal = document.getElementById('target-modal');
        const titleEl = document.getElementById('target-modal-title');
        const descEl = document.getElementById('target-modal-desc');
        const listEl = document.getElementById('target-list');
        const stealDef = CARD_DEFS.cardsteal;

        titleEl.textContent = `${stealDef.icon} ${stealDef.name}：奪うカードを選択`;
        descEl.textContent = stealDef.desc;
        listEl.innerHTML = '';

        const others = gameState.players.filter(p => p.index !== player.index);
        if (others.length === 0) {
            listEl.innerHTML = '<div class="text-center text-slate-400 text-sm py-5">対象にできる他プレイヤーがいません。</div>';
        } else {
            others.forEach(target => {
                const col = KART_COLORS.find(c => c.id === target.colorId) || KART_COLORS[0];
                const isNoahProtected = (typeof hasActiveNoah === 'function' && hasActiveNoah(target));
                const noahUntil = (isNoahProtected && typeof getNoahUntilLabel === 'function') ? getNoahUntilLabel(target) : '';

                const sec = document.createElement('div');
                sec.className = 'bg-slate-800/90 border border-slate-700 rounded-2xl p-3 space-y-2';
                sec.style.borderLeftWidth = '5px';
                sec.style.borderLeftColor = col.hex;

                const hdr = document.createElement('div');
                hdr.className = 'flex items-center justify-between text-xs font-black text-white gap-2';
                hdr.innerHTML = `
                    <span class="truncate">${target.isCpu ? '🤖' : '👤'} ${target.name}${isNoahProtected ? ' <span class="px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-300/70 text-[10px] text-sky-200">⛵防御中</span>' : ''}</span>
                    <span class="text-cyan-300 shrink-0">所持 ${target.cards.length}/8枚</span>
                `;
                sec.appendChild(hdr);

                if (target.cards.length === 0) {
                    const empty = document.createElement('div');
                    empty.className = 'text-[11px] text-slate-400 py-1';
                    empty.textContent = '所持カードなし';
                    sec.appendChild(empty);
                } else {
                    const cardsWrap = document.createElement('div');
                    cardsWrap.className = 'space-y-1.5';
                    target.cards.forEach((cid, cIdx) => {
                        const cDef = CARD_DEFS[cid];
                        if (!cDef) return;
                        const isNoahCard = (cid === 'noah');
                        const extraNote = isNoahCard
                            ? `<div class="text-[10px] font-bold text-sky-300">※奪取可・残り期限を引き継ぎ（〜${noahUntil}）</div>`
                            : (isNoahProtected ? `<div class="text-[10px] font-bold text-amber-300">※ノア防御中（跳ね返されます）</div>` : '');
                        const item = document.createElement('div');
                        item.className = `bg-slate-900/90 border rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 ${isNoahCard ? 'border-sky-400/70' : 'border-slate-700/80'}`;
                        item.innerHTML = `<div class="min-w-0"><div class="font-bold text-xs text-white truncate">${cDef.icon} ${cDef.name}</div><div class="text-[10px] text-slate-400 truncate">${cDef.desc}</div>${extraNote}</div>`;
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = `game-btn px-3 py-1 rounded-lg font-black text-xs shrink-0 ${isNoahCard ? 'bg-sky-400 text-slate-950' : 'bg-amber-400 text-slate-950'}`;
                        btn.textContent = '奪う';
                        btn.onclick = () => {
                            sfx.click(); modal.classList.add('hidden'); pendingTargetResolver = null;
                            resolve({ targetIndex: target.index, cardIndex: cIdx });
                        };
                        item.appendChild(btn);
                        cardsWrap.appendChild(item);
                    });
                    sec.appendChild(cardsWrap);
                }
                listEl.appendChild(sec);
            });
        }

        modal.classList.remove('hidden');
        pendingTargetResolver = (result) => { modal.classList.add('hidden'); pendingTargetResolver = null; resolve(result); };
    });
}

// サイコロの目指定カード用：1〜10の黒×赤字サイコロSVGから選択するモーダル
function openFixedDiceModal(player, def) {
    return new Promise(resolve => {
        const modal = document.getElementById('target-modal');
        const titleEl = document.getElementById('target-modal-title');
        const descEl = document.getElementById('target-modal-desc');
        const listEl = document.getElementById('target-list');

        const distGoal = (typeof getDirectionalGoalDistance === 'function')
            ? getDirectionalGoalDistance(player.pos, player.prevPos)
            : (gameState.goalDistMap ? gameState.goalDistMap[player.pos] : -1);
        const goalCity = cityMap[gameState.goalCityId];
        const goalNodeIdx = goalCity ? goalCity.nodeIndex : -1;

        titleEl.textContent = `${def.icon} ${def.name}：出目を選択`;
        descEl.textContent = distGoal >= 0 && goalCity
            ? `1〜10から進みたい出目を選んでください（目的地 ${goalCity.name} まで残り ${distGoal}マス）`
            : def.desc;
        listEl.innerHTML = '';

        const grid = document.createElement('div');
        grid.className = 'grid grid-cols-5 gap-2 py-2';

        for (let n = 1; n <= 10; n++) {
            const canGoal = (goalNodeIdx >= 0 && typeof findReachablePaths === 'function')
                ? findReachablePaths(player.pos, n, player.prevPos).has(goalNodeIdx)
                : false;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `game-btn relative flex flex-col items-center justify-center p-1.5 rounded-2xl border-2 transition-transform hover:scale-105 ${
                canGoal
                    ? 'bg-amber-500/20 border-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.55)]'
                    : 'bg-slate-800/90 border-slate-700 hover:border-rose-400'
            }`;
            btn.innerHTML = `
                ${canGoal ? '<span class="absolute -top-2 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black leading-none shadow">🎯ゴール!</span>' : ''}
                ${typeof getDiceSVG === 'function'
                    ? getDiceSVG(n, { size: 54, rolling: false, uid: `pick_${n}` })
                    : `<span class="text-xl font-black text-rose-400">${n}</span>`
                }
            `;
            btn.onclick = () => {
                sfx.click();
                modal.classList.add('hidden');
                pendingTargetResolver = null;
                resolve(n);
            };
            grid.appendChild(btn);
        }

        listEl.appendChild(grid);
        modal.classList.remove('hidden');
        pendingTargetResolver = (result) => {
            modal.classList.add('hidden');
            pendingTargetResolver = null;
            resolve(result);
        };
    });
}

// ギャンブルマン用：ルーレット演出（1〜36回転→停止・偶数2倍／奇数半分）
async function runGambleRoulette(playerName, currentMoney, sessionId = null) {
    // 結果に直結する出目はシード同期乱数を使用（裏タブ時でも必ず同一消費）
    const rnd = (typeof gameRandom === 'function') ? gameRandom() : Math.random();
    const finalRoll = 1 + Math.floor(rnd * 36);
    const isEven = (finalRoll % 2 === 0);

    const onlineActive = (typeof isOnlineMode === 'function' && isOnlineMode());
    if (onlineActive && typeof document !== 'undefined' && document.hidden) {
        return { roll: finalRoll, isEven };
    }

    let modal = document.getElementById('gamble-roulette-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'gamble-roulette-modal';
        modal.className = 'hidden fixed inset-0 z-[365] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md';
        modal.innerHTML = `
            <div id="gr-card" class="w-full max-w-md bg-slate-900 border-4 border-emerald-400 rounded-3xl p-5 sm:p-6 shadow-[0_0_60px_rgba(16,185,129,0.55)] text-center space-y-3">
                <div class="inline-block px-3 py-0.5 rounded-full bg-emerald-500 text-slate-950 font-cyber font-black text-[11px] tracking-widest">INVESTMENT ROULETTE</div>
                <div id="gr-title" class="text-lg sm:text-xl font-black text-white">🎰 ギャンブルマン・ルーレット</div>
                <div id="gr-sub" class="text-xs sm:text-sm font-bold text-slate-300">偶数で所持金2倍!! ／ 奇数で半分…</div>
                <div class="flex items-center justify-center py-2">
                    <div id="gr-wheel" class="w-36 h-36 sm:w-40 sm:h-40 rounded-full border-[6px] border-amber-400 bg-slate-950 flex flex-col items-center justify-center shadow-[0_0_35px_rgba(250,204,21,0.45)] transition-colors duration-150">
                        <div id="gr-num" class="text-5xl sm:text-6xl font-cyber font-black text-amber-300 leading-none">--</div>
                        <div id="gr-parity" class="text-xs font-black tracking-widest mt-1 text-slate-300">SPINNING...</div>
                    </div>
                </div>
                <div id="gr-status" class="text-sm sm:text-base font-black text-amber-300 min-h-[1.5rem]">回転中...</div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const titleEl = modal.querySelector('#gr-title');
    const subEl = modal.querySelector('#gr-sub');
    const wheelEl = modal.querySelector('#gr-wheel');
    const numEl = modal.querySelector('#gr-num');
    const parityEl = modal.querySelector('#gr-parity');
    const statusEl = modal.querySelector('#gr-status');

    if (titleEl) titleEl.textContent = `🎰 ${CHAR_NAMES.gambleman}の投資ルーレット`;
    if (subEl) subEl.textContent = `${playerName}（現在 ${formatMoney(currentMoney)}）｜偶数＝2倍 ／ 奇数＝半分`;
    if (statusEl) {
        statusEl.className = 'text-sm sm:text-base font-black text-amber-300 min-h-[1.5rem]';
        statusEl.textContent = '運命のルーレット回転中...';
    }

    modal.classList.remove('hidden');

    const delays = [45, 50, 55, 60, 65, 75, 85, 100, 120, 145, 175, 220];
    for (let i = 0; i < delays.length; i++) {
        if (sessionId !== null && sessionId !== gameSessionId) {
            modal.classList.add('hidden');
            return null;
        }
        if (onlineActive && typeof document !== 'undefined' && document.hidden) break;
        const fake = 1 + Math.floor(Math.random() * 36);
        const fakeEven = (fake % 2 === 0);
        sfx.dice();
        if (numEl) {
            numEl.textContent = fake;
            numEl.className = `text-5xl sm:text-6xl font-cyber font-black leading-none ${fakeEven ? 'text-emerald-300' : 'text-rose-400'}`;
        }
        if (parityEl) {
            parityEl.textContent = fakeEven ? 'EVEN (偶数)' : 'ODD (奇数)';
            parityEl.className = `text-xs font-black tracking-widest mt-1 ${fakeEven ? 'text-emerald-400' : 'text-rose-400'}`;
        }
        if (wheelEl) {
            wheelEl.style.borderColor = fakeEven ? '#34d399' : '#fb7185';
        }
        await sleep(delays[i]);
    }

    if (sessionId !== null && sessionId !== gameSessionId) {
        modal.classList.add('hidden');
        return null;
    }

    if (isEven) sfx.fanfare();
    else sfx.bad();

    if (numEl) {
        numEl.textContent = finalRoll;
        numEl.className = `text-5xl sm:text-6xl font-cyber font-black leading-none ${isEven ? 'text-emerald-300' : 'text-rose-400'}`;
    }
    if (parityEl) {
        parityEl.textContent = isEven ? 'EVEN ・ 偶数!!' : 'ODD ・ 奇数…';
        parityEl.className = `text-xs font-black tracking-widest mt-1 ${isEven ? 'text-emerald-300' : 'text-rose-400'}`;
    }
    if (wheelEl) {
        wheelEl.style.borderColor = isEven ? '#10b981' : '#f43f5e';
        wheelEl.style.boxShadow = isEven
            ? '0 0 45px rgba(16,185,129,0.85)'
            : '0 0 45px rgba(244,63,94,0.85)';
    }
    if (statusEl) {
        statusEl.className = `text-base sm:text-lg font-black min-h-[1.5rem] ${isEven ? 'text-emerald-300' : 'text-rose-400'}`;
        statusEl.textContent = isEven ? '📈 偶数大当たり！所持金が2倍!!' : '📉 奇数ハズレ… 所持金が半分に…';
    }

    if (!(onlineActive && typeof document !== 'undefined' && document.hidden)) {
        await sleep(1100);
    }
    modal.classList.add('hidden');
    return { roll: finalRoll, isEven };
}

// 上期（10月）・下期（3月）決算モーダル（各50%支給）
function openSettlementModal(isFinalYear, isPreview = false, period = 'second') {
    return new Promise(resolve => {
        const isFirstHalf = (period === 'first' && !isFinalYear);
        const incomeLabel = isFirstHalf ? '上期収益' : '下期収益';
        const tokyoIdx = cityMap['tokyo'] ? cityMap['tokyo'].nodeIndex : 0;
        const useSetupSamples = isPreview && (!gameState.running || gameState.players.length === 0);

        let ranking = [];
        let displayYear = gameState.year, displayMaxYears = gameState.maxYears;

        if (useSetupSamples) {
            displayMaxYears = setupConfig.maxYears;
            displayYear = isFinalYear ? setupConfig.maxYears : 1;
            const count = setupConfig.playerCount;
            ranking = Array.from({ length: count }, (_, idx) => {
                const s = setupConfig.slots[idx];
                const sampleIncome = Math.round(((count - idx) * 2400 + 800) * 0.5);
                const sampleMoney = 10000 + (count - idx) * 3500;
                const sampleName = s.isCpu ? getCpuFixedName(idx) : ((s.name || '').trim() || DEFAULT_NAMES[idx]);
                return {
                    player: { name: sampleName, colorId: s.colorId, money: sampleMoney, pos: tokyoIdx },
                    income: sampleIncome,
                    totalAssets: sampleMoney + (count - idx) * 6000
                };
            });
        } else {
            const incomes = gameState.players.map(() => 0);
            Object.values(gameState.properties).forEach(list => {
                const firstOwner = list[0] ? list[0].ownerIndex : null;
                const isMonopoly = (firstOwner !== null) && list.every(item => item.ownerIndex === firstOwner);
                list.forEach(item => {
                    if (item.ownerIndex !== null && item.ownerIndex !== undefined) {
                        incomes[item.ownerIndex] += Math.round(item.price * item.rate * (isMonopoly ? 2 : 1) * 0.5);
                    }
                });
            });
            if (!isPreview) gameState.players.forEach((p, idx) => { p.money += incomes[idx]; });
            ranking = gameState.players.map((p, idx) => ({
                player: p, income: incomes[idx], totalAssets: calcPlayerAssets(idx) + (isPreview ? incomes[idx] : 0)
            })).sort((a, b) => b.totalAssets - a.totalAssets);
        }

        sfx.fanfare(); triggerFlash();
        if (isFinalYear && ranking[0]) spawnConfettiBurst(ranking[0].player.pos, 100);

        document.getElementById('settlement-char-wrap').innerHTML = getCharacterSVG('guide');
        document.getElementById('settlement-subtitle').textContent = (isPreview ? '[演出テスト] ' : '') + (isFinalYear
            ? `GRAND FINALE ・ 全${displayMaxYears}年 終了（下期決算）`
            : (isFirstHalf
                ? `FIRST HALF REPORT ・ ${displayYear}/${displayMaxYears}年目 上期（10月）`
                : `SECOND HALF REPORT ・ ${displayYear}/${displayMaxYears}年目 下期（3月）`));
        document.getElementById('settlement-title').textContent = isFinalYear
            ? '🏆 最終決算＆総合優勝発表!! 🏆'
            : (isFirstHalf ? `📊 ${displayYear}年目 上期決算発表!!` : `📊 ${displayYear}年目 下期決算発表!!`);

        const body = document.getElementById('settlement-body');
        body.innerHTML = '';

        if (isFinalYear && ranking[0]) {
            const banner = document.createElement('div');
            banner.className = 'p-3 rounded-2xl bg-gradient-to-r from-amber-500/30 via-yellow-400/30 to-orange-500/30 border-2 border-amber-300 text-center mb-2';
            banner.innerHTML = `
                <div class="text-xs font-bold text-amber-200">👑 総合優勝 👑</div>
                <div class="text-2xl font-black text-white">${ranking[0].player.name}</div>
                <div class="text-sm font-black text-amber-300">総資産 ${formatMoney(ranking[0].totalAssets)}</div>
            `;
            body.appendChild(banner);
        }

        let prevAssets = null;
        let prevRank = 1;
        ranking.forEach((r, idx) => {
            const rank = (idx > 0 && r.totalAssets === prevAssets) ? prevRank : (idx + 1);
            prevAssets = r.totalAssets;
            prevRank = rank;

            const col = KART_COLORS.find(c => c.id === r.player.colorId) || KART_COLORS[0];
            const row = document.createElement('div');
            row.className = 'bg-slate-800/90 border border-slate-700 rounded-2xl p-2.5 flex items-center justify-between';
            row.style.borderLeftWidth = '5px'; row.style.borderLeftColor = col.hex;
            row.innerHTML = `
                <div class="flex items-center gap-2">
                    <span class="text-lg font-black ${rank === 1 ? 'text-amber-300' : 'text-slate-400'}">${rank}位</span>
                    <div>
                        <div class="font-black text-sm text-white">${r.player.name}</div>
                        <div class="text-[11px] text-cyan-300">${incomeLabel}: +${formatMoney(r.income)} ／ 現金: ${formatMoney(r.player.money)}</div>
                    </div>
                </div>
                <div class="text-right">
                    <div class="text-[10px] text-slate-400">総資産</div>
                    <div class="text-sm font-black text-amber-300">${formatMoney(r.totalAssets)}</div>
                </div>
            `;
            body.appendChild(row);
        });

        const btn = document.getElementById('btn-settlement-close');
        btn.textContent = isPreview
            ? '演出テストを閉じる'
            : (isFinalYear
                ? '🏠 タイトル画面へ戻る'
                : (isFirstHalf ? '🚀 11月へ進む！' : `🚀 ${gameState.year + 1}年目へ進む！`));

        const modal = document.getElementById('settlement-modal');
        modal.classList.remove('hidden');

        let settled = false;
        let autoTimer = null;
        const done = () => {
            if (settled) return;
            settled = true;
            if (autoTimer) clearTimeout(autoTimer);
            modal.classList.add('hidden');
            pendingSettlementResolver = null;
            resolve();
        };
        pendingSettlementResolver = done;

        // オンライン対戦中の途中決算は5.5秒後に自動進行（裏タブ時は即追従・ボタン押下で即進行も可）
        if (!isPreview && !isFinalYear && typeof isOnlineMode === 'function' && isOnlineMode()) {
            const delayMs = (typeof document !== 'undefined' && document.hidden) ? 250 : 5500;
            autoTimer = setTimeout(done, delayMs);
        }
    });
}

// 倉田ゆーすけカード用：3枚の伏せカード（回避1枚・発動2枚）から1枚を選ぶモーダル
function openYkFateCardModal(targetPlayer, actorName, deck, autoPickIdx = null, sessionId = null, options = {}) {
    return new Promise(resolve => {
        const onlineActive = (typeof isOnlineMode === 'function' && isOnlineMode());
        const isAuto = (autoPickIdx !== null && autoPickIdx !== undefined);
        const onPick = (typeof options.onPick === 'function') ? options.onPick : null;
        const timeoutSec = Number(options.timeoutSec) || 0;
        const fallbackIdx = (options.fallbackIdx !== undefined && options.fallbackIdx !== null) ? Number(options.fallbackIdx) : 0;
        const fastReveal = !!options.fastReveal;
        const revealMs = Number(options.revealMs) || (onlineActive ? 900 : 1100);

        if (onlineActive && typeof document !== 'undefined' && document.hidden) {
            const pickIdx = isAuto ? autoPickIdx : fallbackIdx;
            if (!isAuto && onPick) onPick(pickIdx);
            resolve({ avoided: deck[pickIdx] === 'avoid', pickedIndex: pickIdx });
            return;
        }

        let modal = document.getElementById('yk-fate-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'yk-fate-modal';
            // 3Dキャンバス上の合成負荷を抑えるため backdrop-blur を外す
            modal.className = 'hidden fixed inset-0 z-[370] flex items-center justify-center p-4 bg-slate-950/90';
            document.body.appendChild(modal);
        }

        const col = KART_COLORS.find(c => c.id === targetPlayer.colorId) || KART_COLORS[0];
        const basePrompt = isAuto
            ? (fastReveal ? `${targetPlayer.name} の選択結果を開示中...` : `${targetPlayer.name} がカードを選んでいます...`)
            : 'カードをタップして運命を決めろ！';

        modal.innerHTML = `
            <div id="yk-fate-card" class="w-full max-w-xl bg-slate-900 border-4 border-purple-500 rounded-3xl p-5 sm:p-6 shadow-2xl text-center space-y-4">
                <div class="inline-block px-3.5 py-1 rounded-full bg-purple-600 text-white font-cyber font-black text-xs tracking-widest">FATE 3-CARD DRAW</div>
                <div>
                    <h3 class="text-xl sm:text-2xl font-black text-white">🃏 ${targetPlayer.isCpu ? '🤖' : '👤'} ${targetPlayer.name} の運命の3択！</h3>
                    <p class="text-xs sm:text-sm font-bold text-slate-300 mt-1">
                        ${actorName}の倉田ゆーすけカード発動！<br>
                        3枚のうち <span class="text-emerald-300">1枚は回避</span>、<span class="text-rose-400">2枚は全没収</span>… 1枚選んでください！
                    </p>
                </div>
                <div id="yk-fate-cards-wrap" class="grid grid-cols-3 gap-2.5 sm:gap-4 py-2"></div>
                <div id="yk-fate-status" class="text-sm sm:text-lg font-black text-amber-300 min-h-[1.75rem]">${basePrompt}</div>
            </div>
        `;

        const panel = modal.querySelector('#yk-fate-card');
        if (panel) panel.style.borderColor = col.hex;

        const wrap = modal.querySelector('#yk-fate-cards-wrap');
        const statusEl = modal.querySelector('#yk-fate-status');
        const cardBtns = [];
        let resolved = false;
        let countdownTimer = null;
        let autoTimer = null;

        const revealChoice = async (pickedIdx) => {
            if (resolved) return;
            resolved = true;
            if (countdownTimer) clearInterval(countdownTimer);
            if (autoTimer) clearTimeout(autoTimer);

            if (!isAuto && onPick) onPick(pickedIdx);

            const avoided = (deck[pickedIdx] === 'avoid');
            cardBtns.forEach((btn, idx) => {
                btn.disabled = true;
                const isAvoid = (deck[idx] === 'avoid');
                const isPicked = (idx === pickedIdx);

                btn.className = `rounded-2xl border-[3px] p-3 sm:p-4 flex flex-col items-center justify-center gap-1.5 min-h-[132px] sm:min-h-[152px] transition-transform duration-200 ${
                    isAvoid
                        ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                        : 'bg-rose-950/90 border-rose-500 text-rose-200'
                } ${isPicked ? 'scale-105 ring-4 ring-amber-300' : 'opacity-65 scale-95'}`;

                btn.innerHTML = `
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${isPicked ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'}">${isPicked ? '選択!' : `カード${idx + 1}`}</span>
                    <span class="text-3xl sm:text-4xl">${isAvoid ? '🛡️' : '💀'}</span>
                    <span class="text-xs sm:text-sm font-black">${isAvoid ? '回避!!' : '全没収…'}</span>
                `;
            });

            if (avoided) {
                sfx.fanfare();
                if (typeof spawnConfettiBurst === 'function') spawnConfettiBurst(targetPlayer.pos, 50);
                if (statusEl) {
                    statusEl.className = 'text-base sm:text-xl font-black text-emerald-300 min-h-[1.75rem]';
                    statusEl.textContent = `✨ 奇跡の回避成功！！ ${targetPlayer.name} は無傷で乗り切った！`;
                }
            } else {
                sfx.danger();
                if (statusEl) {
                    statusEl.className = 'text-base sm:text-xl font-black text-rose-400 min-h-[1.75rem]';
                    statusEl.textContent = `💀 発動… ${targetPlayer.name} の現金・カード・物件がすべて没収される！`;
                }
            }

            await sleep(revealMs);
            modal.classList.add('hidden');
            if (sessionId !== null && sessionId !== gameSessionId) {
                resolve(null);
                return;
            }
            resolve({ avoided, pickedIndex: pickedIdx });
        };

        for (let i = 0; i < 3; i++) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.disabled = isAuto;
            btn.className = 'game-btn rounded-2xl border-2 border-purple-400/80 bg-gradient-to-b from-slate-800 to-purple-950/90 hover:border-amber-300 hover:scale-105 p-3 sm:p-4 flex flex-col items-center justify-center gap-2 min-h-[132px] sm:min-h-[152px] transition-transform shadow-lg';
            btn.innerHTML = `
                <span class="text-[11px] font-cyber font-black text-purple-300">CARD ${i + 1}</span>
                <span class="text-4xl sm:text-5xl">🎴</span>
                <span class="text-xs font-black text-white">${isAuto ? '待機中' : 'これを選ぶ'}</span>
            `;
            btn.addEventListener('click', () => {
                if (isAuto || resolved) return;
                sfx.click();
                revealChoice(i);
            });
            wrap.appendChild(btn);
            cardBtns.push(btn);
        }

        modal.classList.remove('hidden');

        if (isAuto) {
            autoTimer = setTimeout(() => {
                if (sessionId !== null && sessionId !== gameSessionId) {
                    modal.classList.add('hidden');
                    resolve(null);
                    return;
                }
                sfx.click();
                revealChoice(autoPickIdx);
            }, fastReveal ? 0 : 400);
        } else if (timeoutSec > 0) {
            let remain = timeoutSec;
            if (statusEl) statusEl.textContent = `${basePrompt}（自動選択まで ${remain}秒）`;
            countdownTimer = setInterval(() => {
                if (resolved || (sessionId !== null && sessionId !== gameSessionId)) {
                    clearInterval(countdownTimer);
                    return;
                }
                remain--;
                if (remain <= 0) {
                    revealChoice(fallbackIdx);
                } else if (statusEl) {
                    statusEl.textContent = `${basePrompt}（自動選択まで ${remain}秒）`;
                }
            }, 1000);
        }
    });
}

// オンライン時：全員の倉田カード判定結果を一括表示してテンポを統一するモーダル
async function showYkResultSummaryModal(actorName, results, sessionId = null) {
    if (!Array.isArray(results) || results.length === 0) return;
    if (typeof isOnlineMode === 'function' && isOnlineMode() && typeof document !== 'undefined' && document.hidden) {
        return;
    }

    let modal = document.getElementById('yk-fate-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'yk-fate-modal';
        modal.className = 'hidden fixed inset-0 z-[370] flex items-center justify-center p-4 bg-slate-950/90';
        document.body.appendChild(modal);
    }

    const rowsHtml = results.map(r => {
        const col = KART_COLORS.find(c => c.id === r.player.colorId) || KART_COLORS[0];
        let badge = '';
        if (r.status === 'noah') {
            badge = `<span class="px-2.5 py-1 rounded-lg bg-sky-500/25 border border-sky-300/70 text-sky-200 text-xs font-black">⛵ NoaH防御</span>`;
        } else if (r.status === 'avoid') {
            badge = `<span class="px-2.5 py-1 rounded-lg bg-emerald-500/25 border border-emerald-400 text-emerald-200 text-xs font-black">🛡️ 回避成功!!</span>`;
        } else {
            badge = `<span class="px-2.5 py-1 rounded-lg bg-rose-600/35 border border-rose-400 text-rose-200 text-xs font-black">💀 全没収…</span>`;
        }
        return `
            <div class="bg-slate-800/95 border border-slate-700 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2" style="border-left:5px solid ${col.hex}">
                <span class="font-black text-sm text-white truncate">${r.player.isCpu ? '🤖' : '👤'} ${r.player.name}</span>
                ${badge}
            </div>
        `;
    }).join('');

    modal.innerHTML = `
        <div class="w-full max-w-md bg-slate-900 border-4 border-purple-500 rounded-3xl p-5 shadow-2xl text-center space-y-3">
            <div class="inline-block px-3.5 py-1 rounded-full bg-purple-600 text-white font-cyber font-black text-xs tracking-widest">FATE RESULT</div>
            <h3 class="text-lg sm:text-xl font-black text-white">🃏 ${actorName}の倉田カード 判定結果</h3>
            <div class="space-y-2 text-left">${rowsHtml}</div>
        </div>
    `;

    modal.classList.remove('hidden');
    await sleep(1600);
    modal.classList.add('hidden');
    if (sessionId !== null && sessionId !== gameSessionId) return;
}