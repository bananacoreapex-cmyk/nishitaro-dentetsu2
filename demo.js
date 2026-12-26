'use strict';

/**
 * ==========================================
 * スタート画面専用：全イベント演出テスト機能 (demo.js)
 * ==========================================
 */

function getDemoEventGroups() {
    return [
        {
            header: '🏆 進行・決算',
            items: [
                { id: 'goal',              label: '🏆 目的地到着フィーバー',                                              cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/50 text-amber-200' },
                { id: 'monopoly',          label: '👑 都市独占ボーナス',                                                  cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/50 text-amber-200' },
                { id: 'firstHalf',         label: '📊 上期決算発表（10月・50%）',                                         cls: 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/50 text-cyan-200' },
                { id: 'secondHalf',        label: '📊 下期決算発表（3月・50%）',                                          cls: 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/50 text-cyan-200' },
                { id: 'final',             label: '🏆 最終決算＆総合優勝',                                                cls: 'bg-yellow-500/20 hover:bg-yellow-500/35 border-yellow-400/50 text-yellow-200' }
            ]
        },
        {
            header: `🟡 ${CHAR_NAMES.bonby} ＆ 🟣 ${CHAR_NAMES.king}（半年変身・すれ違い・10種イベント）`,
            items: [
                { id: 'bonbyAttach',       label: `🟡 ${CHAR_NAMES.bonby} 憑依`,                                          cls: 'bg-yellow-500/20 hover:bg-yellow-500/35 border-yellow-400/50 text-yellow-200' },
                { id: 'yansonTrans',       label: `🟣 ${CHAR_NAMES.king}変身（半年経過）`,                                cls: 'bg-purple-500/20 hover:bg-purple-500/35 border-purple-400/50 text-purple-200' },
                { id: 'bonbyCrossPass',    label: `💨 すれ違いなすりつけ（${CHAR_NAMES.bonby}）`,                         cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/50 text-amber-200' },
                { id: 'bonbyCrossReceive', label: `😱 すれ違いで憑依（${CHAR_NAMES.king}）`,                              cls: 'bg-purple-500/20 hover:bg-purple-500/35 border-purple-400/50 text-purple-200' },
                { id: 'bonbyCash',         label: `🟡 現金没収（${CHAR_NAMES.bonby} 25%）`,                               cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/50 text-amber-200' },
                { id: 'yansonCash',        label: `🟣 現金没収（${CHAR_NAMES.king} 50%）`,                                cls: 'bg-purple-500/20 hover:bg-purple-500/35 border-purple-400/50 text-purple-200' },
                { id: 'bonbyCard',         label: '🟡 カード没収（QA譲渡）',                                              cls: 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-200' },
                { id: 'bonbyProp',         label: '🟡 物件没収（SCO譲渡）',                                               cls: 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-200' },
                { id: 'bonbyFar',          label: '🟡 移動1（ダイエット遠回り）',                                         cls: 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-200' },
                { id: 'bonbyNear',         label: '🟡 移動2（奇跡の追いつき）',                                           cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/50 text-amber-200' },
                { id: 'bonbySteal',        label: `🟣 カード奪取（${CHAR_NAMES.king}2枚）`,                               cls: 'bg-purple-500/20 hover:bg-purple-500/35 border-purple-400/50 text-purple-200' },
                { id: 'bonbyTalk1',        label: '💬 台詞1（切手80円）',                                                 cls: 'bg-slate-700/70 hover:bg-slate-600/80 border-slate-500 text-slate-100' },
                { id: 'bonbyTalk2',        label: '💬 台詞2（ムーミン谷）',                                               cls: 'bg-slate-700/70 hover:bg-slate-600/80 border-slate-500 text-slate-100' },
                { id: 'bonbyTalk3',        label: '💬 台詞3（寝てませんよ!!）',                                           cls: 'bg-purple-500/20 hover:bg-purple-500/35 border-purple-400/50 text-purple-200' },
                { id: 'bonbyTalk4',        label: '💬 台詞4（賃貸の方がいい）',                                           cls: 'bg-slate-700/70 hover:bg-slate-600/80 border-slate-500 text-slate-100' }
            ]
        },
        {
            header: `🟠 ${CHAR_NAMES.matia}`,
            items: [
                { id: 'matiaSeason',       label: '🐱 季節の感想',                                                        cls: 'bg-orange-500/20 hover:bg-orange-500/35 border-orange-400/50 text-orange-200' },
                { id: 'matiaProverb',      label: `🐱 ${CHAR_NAMES.matia}の格言`,                                         cls: 'bg-orange-500/20 hover:bg-orange-500/35 border-orange-400/50 text-orange-200' },
                { id: 'matiaMeow',         label: '🐱 謎の鳴き声',                                                        cls: 'bg-orange-500/20 hover:bg-orange-500/35 border-orange-400/50 text-orange-200' },
                { id: 'matiaTax',          label: '💸 追徴課税（25%徴収）',                                               cls: 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-200' },
                { id: 'matiaAllow',        label: '💰 へそくり（5,000万円）',                                             cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/50 text-amber-200' }
            ]
        },
        {
            header: '✨ レアキャラ（子供の天使・ギャンブルマン・ジジ・NoaH・フェレ）',
            items: [
                { id: 'angel',             label: `👼 ${CHAR_NAMES.angel}（1/100・目的地到着カード）`,                    cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-300/60 text-amber-200' },
                { id: 'gambleman',         label: `🎰 ${CHAR_NAMES.gambleman}（1/80・ルーレット2倍or半分）`,              cls: 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/60 text-emerald-200' },
                { id: 'jiji',              label: `🏦 ${CHAR_NAMES.jiji}（1/100・10億円贈呈）`,                           cls: 'bg-yellow-500/25 hover:bg-yellow-500/40 border-yellow-400/60 text-yellow-200' },
                { id: 'noahGet',           label: `⛵ ${CHAR_NAMES.noah}（イベントマス 1/60・ノアの箱船カード）`,         cls: 'bg-sky-500/20 hover:bg-sky-500/35 border-sky-300/60 text-sky-200' },
                { id: 'fereGet',           label: `🐾 ${CHAR_NAMES.fere}（白マス 8%・物件ECサイトカード）`,               cls: 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/60 text-emerald-200' }
            ]
        },
        {
            header: `👤 ${CHAR_NAMES.kage1}〜${CHAR_NAMES.kage4}（突発イベント 1/80）`,
            items: [
                { id: 'kage1',             label: `👤 ${CHAR_NAMES.kage1}（鹿児島ワープ）`,                               cls: 'bg-rose-950/75 hover:bg-rose-900/85 border-rose-500/60 text-rose-200' },
                { id: 'kage2',             label: `👤 ${CHAR_NAMES.kage2}（3回休み）`,                                    cls: 'bg-rose-950/75 hover:bg-rose-900/85 border-rose-500/60 text-rose-200' },
                { id: 'kage3',             label: `👤 ${CHAR_NAMES.kage3}（1億円没収）`,                                  cls: 'bg-rose-950/75 hover:bg-rose-900/85 border-rose-500/60 text-rose-200' },
                { id: 'kage4',             label: `👤 ${CHAR_NAMES.kage4}（全カード没収）`,                               cls: 'bg-rose-950/75 hover:bg-rose-900/85 border-rose-500/60 text-rose-200' }
            ]
        },
        {
            header: '🎴 カード発動',
            items: [
                { id: 'ecShopCard',        label: `${CARD_DEFS.ecshop.icon} ${CARD_DEFS.ecshop.name}（EC画面テスト）`,    cls: 'bg-emerald-500/25 hover:bg-emerald-500/40 border-emerald-400/60 text-emerald-200' },
                { id: 'noahBlock',         label: `${CARD_DEFS.noah.icon} ${CARD_DEFS.noah.name}（妨害無効化）`,          cls: 'bg-sky-500/25 hover:bg-sky-500/40 border-sky-300/60 text-sky-200' },
                { id: 'goalWarp',          label: `${CARD_DEFS.goalwarp.icon} ${CARD_DEFS.goalwarp.name}`,                cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-300/60 text-amber-200' },
                { id: 'fixedDice',         label: `${CARD_DEFS.fixeddice.icon} ${CARD_DEFS.fixeddice.name}`,              cls: 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-200' },
                { id: 'hiroSelf',          label: `${CARD_DEFS.hiroshima.icon} ${CARD_DEFS.hiroshima.name}（自分）`,      cls: 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/50 text-cyan-200' },
                { id: 'hiroOther',         label: `${CARD_DEFS.hiroshima.icon} ${CARD_DEFS.hiroshima.name}（他人）`,      cls: 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/50 text-cyan-200' },
                { id: 'stealOk',           label: `${CARD_DEFS.steal.icon} ${CARD_DEFS.steal.name}（成功）`,              cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/50 text-amber-200' },
                { id: 'stealFail',         label: `${CARD_DEFS.steal.icon} ${CARD_DEFS.steal.name}（不発）`,              cls: 'bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-200' },
                { id: 'cardStealCard',     label: `${CARD_DEFS.cardsteal.icon} ${CARD_DEFS.cardsteal.name}`,              cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/50 text-amber-200' },
                { id: 'propStealCard',     label: `${CARD_DEFS.propsteal.icon} ${CARD_DEFS.propsteal.name}`,              cls: 'bg-amber-500/20 hover:bg-amber-500/35 border-amber-400/50 text-amber-200' },
                { id: 'passBonby',         label: `${CARD_DEFS.passbonby.icon} ${CARD_DEFS.passbonby.name}`,              cls: 'bg-purple-500/20 hover:bg-purple-500/35 border-purple-400/50 text-purple-200' },
                { id: 'ykCard',            label: `${CARD_DEFS.yk.icon} ${CARD_DEFS.yk.name}（${CHAR_NAMES.homunculus}）`, cls: 'bg-purple-500/25 hover:bg-purple-500/40 border-purple-400/60 text-purple-200' },
                { id: 'linear',            label: `${CARD_DEFS.linear.icon} ${CARD_DEFS.linear.name}`,                    cls: 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/50 text-cyan-200' },
                { id: 'rocket',            label: `${CARD_DEFS.rocket.icon} ${CARD_DEFS.rocket.name}`,                    cls: 'bg-cyan-500/20 hover:bg-cyan-500/35 border-cyan-400/50 text-cyan-200' }
            ]
        }
    ];
}

async function runDemoEvent(demoId) {
    ensureAudio();
    const tokyoIdx = cityMap['tokyo'] ? cityMap['tokyo'].nodeIndex : 0;
    const slot0 = setupConfig.slots[0] || { name: DEFAULT_NAMES[0], colorId: 'red' };
    const slot1 = setupConfig.slots[1] || { name: DEFAULT_NAMES[1], colorId: 'cyan' };

    const p = {
        index: 0,
        pos: tokyoIdx,
        prevPos: -1,
        name: (slot0.name || '').trim() || DEFAULT_NAMES[0],
        colorId: slot0.colorId,
        money: 10000
    };
    const target = {
        name: (slot1.name || '').trim() || DEFAULT_NAMES[1],
        colorId: slot1.colorId
    };
    const col = KART_COLORS.find(c => c.id === p.colorId) || KART_COLORS[0];
    const targetCol = KART_COLORS.find(c => c.id === target.colorId) || KART_COLORS[1];

    switch (demoId) {
        case 'goal':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1600);
            cameraShake = 0.7; spawnConfettiBurst(p.pos, 90);
            await showDialogueCutin('goalArrival', { player: p.name, city: '札幌', money: formatMoney(10000) }, { theme: 'gold', charType: 'guide' });
            break;
        case 'monopoly':
            sfx.fanfare(); triggerFlash(); spawnConfettiBurst(p.pos, 80);
            await showDialogueCutin('cityMonopoly', { player: p.name, city: '東京' }, { theme: 'gold', charType: 'guide' });
            break;
        case 'firstHalf':
            await openSettlementModal(false, true, 'first');
            break;
        case 'secondHalf':
            await openSettlementModal(false, true, 'second');
            break;
        case 'final':
            await openSettlementModal(true, true, 'second');
            break;
        case 'bonbyAttach':
            sfx.danger(); triggerSpeedLines(true, 1300); cameraShake = 0.5;
            await showDialogueCutin('bonbyAttach', { target: target.name }, { theme: 'danger', charType: 'bonby' });
            break;
        case 'yansonTrans':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1700); cameraShake = 0.85;
            await showDialogueCutin('yansonTransform', { player: p.name }, { theme: 'purple', charType: 'king' });
            break;
        case 'bonbyCrossPass':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1500); cameraShake = 0.65;
            await showDialogueCutin('bonbyCrossPass', { player: p.name, target: target.name, char: CHAR_NAMES.bonby }, { theme: 'danger', charType: 'bonby' });
            break;
        case 'bonbyCrossReceive':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1600); cameraShake = 0.75;
            await showDialogueCutin('bonbyCrossReceive', { player: p.name, from: target.name, char: CHAR_NAMES.king }, { theme: 'purple', charType: 'king' });
            break;
        case 'bonbyCash':
            sfx.danger(); triggerSpeedLines(true, 1200); cameraShake = 0.5;
            await showDialogueCutin('bonbyCash', { char: CHAR_NAMES.bonby, rate: 25, money: formatMoney(2500), player: p.name }, { theme: 'danger', charType: 'bonby' });
            break;
        case 'yansonCash':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1600); cameraShake = 0.8;
            await showDialogueCutin('bonbyCash', { char: CHAR_NAMES.king, rate: 50, money: formatMoney(5000), player: p.name }, { theme: 'purple', charType: 'king' });
            break;
        case 'bonbyCard':
            sfx.danger(); triggerSpeedLines(true, 1200); cameraShake = 0.45;
            await showDialogueCutin('bonbyCardLose', { char: CHAR_NAMES.bonby, card: CARD_DEFS.shinkansen.name, player: p.name }, { theme: 'danger', charType: 'bonby' });
            break;
        case 'bonbyProp':
            sfx.danger(); triggerSpeedLines(true, 1300); cameraShake = 0.55;
            await showDialogueCutin('bonbyPropLose', { char: CHAR_NAMES.bonby, prop: 'ネオ東京タワー', player: p.name }, { theme: 'danger', charType: 'bonby' });
            break;
        case 'bonbyFar':
            sfx.boost(); triggerSpeedLines(true, 1400); cameraShake = 0.6;
            await showDialogueCutin('bonbyMoveFar', { char: CHAR_NAMES.bonby, dist: 142, player: p.name }, { theme: 'danger', charType: 'bonby' });
            break;
        case 'bonbyNear':
            sfx.fanfare(); triggerFlash(); spawnConfettiBurst(p.pos, 60);
            await showDialogueCutin('bonbyMoveNear', { char: CHAR_NAMES.bonby, target: target.name, player: p.name }, { theme: 'gold', charType: 'bonby' });
            break;
        case 'bonbySteal':
            sfx.fanfare(); triggerFlash(); spawnConfettiBurst(p.pos, 60);
            await showDialogueCutin('bonbyCardSteal', { char: CHAR_NAMES.king, target: target.name, card: `${CARD_DEFS.linear.name}・${CARD_DEFS.rocket.name}`, player: p.name }, { theme: 'purple', charType: 'king' });
            break;
        case 'bonbyTalk1':
            sfx.click();
            await showDialogueCutin('bonbyTalk1', { char: CHAR_NAMES.bonby, player: p.name }, { theme: 'speed', charType: 'bonby' });
            break;
        case 'bonbyTalk2':
            sfx.click();
            await showDialogueCutin('bonbyTalk2', { char: CHAR_NAMES.bonby, player: p.name }, { theme: 'speed', charType: 'bonby' });
            break;
        case 'bonbyTalk3':
            sfx.click();
            await showDialogueCutin('bonbyTalk3', { char: CHAR_NAMES.king, player: p.name }, { theme: 'purple', charType: 'king' });
            break;
        case 'bonbyTalk4':
            sfx.click();
            await showDialogueCutin('bonbyTalk4', { char: CHAR_NAMES.bonby, player: p.name }, { theme: 'speed', charType: 'bonby' });
            break;
        case 'matiaSeason':
            sfx.click();
            await showDialogueCutin('eventMatiaSeason', { player: p.name }, { theme: 'speed', charType: 'matia' });
            break;
        case 'matiaProverb':
            sfx.click();
            await showDialogueCutin('eventMatiaProverb', { player: p.name }, { theme: 'speed', charType: 'matia' });
            break;
        case 'matiaMeow':
            sfx.step();
            await showDialogueCutin('eventMatiaMeow', { player: p.name }, { theme: 'speed', charType: 'matia' });
            break;
        case 'matiaTax':
            sfx.danger(); triggerSpeedLines(true, 1300); cameraShake = 0.55;
            await showDialogueCutin('eventMatiaTax', { player: p.name, money: formatMoney(2500) }, { theme: 'danger', charType: 'matia' });
            break;
        case 'matiaAllow':
            sfx.fanfare(); triggerFlash(); spawnConfettiBurst(p.pos, 75);
            await showDialogueCutin('eventMatiaAllowance', { player: p.name, money: formatMoney(5000) }, { theme: 'gold', charType: 'matia' });
            break;
        case 'angel':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1600); spawnConfettiBurst(p.pos, 95);
            await showDialogueCutin('eventAngel', { player: p.name }, { theme: 'gold', charType: 'angel' });
            break;
        case 'gambleman': {
            const demoModal = document.getElementById('demo-modal');
            if (demoModal) demoModal.classList.add('hidden');
            try {
                const res = await runGambleRoulette(p.name, p.money);
                if (res) {
                    if (res.isEven) {
                        sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1500); spawnConfettiBurst(p.pos, 85);
                        await showDialogueCutin('eventGambleEven', { player: p.name, roll: res.roll, money: formatMoney(p.money) }, { theme: 'gold', charType: 'gambleman' });
                    } else {
                        sfx.danger(); triggerSpeedLines(true, 1500); cameraShake = 0.7;
                        await showDialogueCutin('eventGambleOdd', { player: p.name, roll: res.roll, money: formatMoney(Math.floor(p.money / 2)) }, { theme: 'danger', charType: 'gambleman' });
                    }
                }
            } finally {
                if (demoModal) demoModal.classList.remove('hidden');
            }
            break;
        }
        case 'jiji':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1800); cameraShake = 0.75; spawnConfettiBurst(p.pos, 110);
            await showDialogueCutin('eventJiji', { player: p.name, money: formatMoney(100000) }, { theme: 'gold', charType: 'jiji' });
            break;
        case 'noahGet':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1700); spawnConfettiBurst(p.pos, 100);
            await showDialogueCutin('eventNoahGet', { player: p.name, until: '2年目3月' }, { theme: 'speed', charType: 'noah' });
            break;
        case 'noahBlock':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1500); spawnConfettiBurst(p.pos, 75);
            await showDialogueCutin('noahBlock', { player: p.name, effect: CARD_DEFS.yk.name, until: '2年目3月' }, { theme: 'speed', charType: 'noah' });
            break;
        case 'fereGet':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1500); spawnConfettiBurst(p.pos, 75);
            await showDialogueCutin('eventFereCardGet', { player: p.name }, { theme: 'speed', charType: 'fere' });
            break;
        case 'ecShopCard': {
            const demoModal = document.getElementById('demo-modal');
            if (demoModal) demoModal.classList.add('hidden');
            const prevPlayers = gameState.players;
            const prevProps = gameState.properties;
            const needTempState = (!gameState.running || !gameState.properties || Object.keys(gameState.properties).length === 0);

            try {
                sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1600); spawnConfettiBurst(p.pos, 85);
                await showDialogueCutin('cardEcShop', { player: p.name }, { theme: 'speed', charType: 'fere' });

                if (typeof openEcShopModal === 'function') {
                    const demoPlayer = { ...p, index: 0, money: 30000 };
                    if (needTempState) {
                        gameState.players = [demoPlayer];
                        gameState.properties = createInitialProperties();
                    }
                    const ecModalPromise = openEcShopModal(demoPlayer);
                    const ecModalEl = document.getElementById('ec-shop-modal');
                    if (ecModalEl) ecModalEl.style.zIndex = '355';
                    await ecModalPromise;
                }
            } finally {
                if (needTempState) {
                    gameState.players = prevPlayers;
                    gameState.properties = prevProps;
                    if (typeof rebuildPropertyFlags === 'function') rebuildPropertyFlags();
                }
                if (demoModal) demoModal.classList.remove('hidden');
            }
            break;
        }
        case 'kage1':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1600); cameraShake = 0.75;
            await showDialogueCutin('kage1', { player: p.name }, { theme: 'danger', charType: 'kage' });
            break;
        case 'kage2':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1600); cameraShake = 0.75;
            await showDialogueCutin('kage2', { player: p.name }, { theme: 'danger', charType: 'kage' });
            break;
        case 'kage3':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1700); cameraShake = 0.85;
            await showDialogueCutin('kage3', { player: p.name, money: formatMoney(10000) }, { theme: 'danger', charType: 'kage' });
            break;
        case 'kage4':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1700); cameraShake = 0.8;
            await showDialogueCutin('kage4', { player: p.name, count: 4 }, { theme: 'danger', charType: 'kage' });
            break;
        case 'goalWarp':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(false, 1700); spawnConfettiBurst(p.pos, 95);
            await showDialogueCutin('cardGoalWarp', { player: p.name, city: '札幌' }, { theme: 'gold', charType: 'angel' });
            break;
        case 'fixedDice': {
            const demoModal = document.getElementById('demo-modal');
            const targetModal = document.getElementById('target-modal');
            const diceOverlay = document.getElementById('dice-overlay');
            const valEl = document.getElementById('dice-value');
            const subEl = document.getElementById('dice-sub-label');
            const detEl = document.getElementById('dice-detail');

            if (targetModal && targetModal.parentElement !== document.body) {
                document.body.appendChild(targetModal);
            }
            if (diceOverlay && diceOverlay.parentElement !== document.body) {
                document.body.appendChild(diceOverlay);
            }
            if (targetModal) targetModal.style.zIndex = '350';
            if (diceOverlay) diceOverlay.style.zIndex = '360';
            if (demoModal) demoModal.classList.add('hidden');

            try {
                const chosenVal = await openFixedDiceModal(p, CARD_DEFS.fixeddice);
                if (chosenVal && diceOverlay && valEl && subEl && detEl) {
                    sfx.boost();
                    sfx.coin();
                    triggerSpeedLines(false, 1000);
                    subEl.textContent = 'FIXED DICE (指定出目・演出テスト)';
                    valEl.innerHTML = `<div class="flex items-center justify-center py-2">${getDiceSVG(chosenVal, { size: 116, rolling: false, uid: 'demo_fixed' })}</div>`;
                    detEl.textContent = `🎯 指定出目 ${chosenVal} マス進める！`;
                    diceOverlay.classList.remove('hidden');
                    await sleep(950);
                    diceOverlay.classList.add('hidden');
                }
            } finally {
                if (demoModal) demoModal.classList.remove('hidden');
            }
            break;
        }
        case 'hiroSelf':
            sfx.boost(); triggerFlash(); triggerSpeedLines(false, 1500); cameraShake = 0.6;
            await showDialogueCutin('cardHiroshimaSelf', { player: p.name, target: p.name }, { theme: 'speed', charType: 'guide', suitColor: col.hex });
            break;
        case 'hiroOther':
            sfx.boost(); triggerFlash(); triggerSpeedLines(false, 1600); cameraShake = 0.65;
            await showDialogueCutin('cardHiroshimaOther', { player: p.name, target: target.name }, { theme: 'speed', charType: 'president_panic', suitColor: targetCol.hex });
            break;
        case 'stealOk':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(true, 1400); cameraShake = 0.6; spawnConfettiBurst(p.pos, 65);
            await showDialogueCutin('cardStealSuccess', { player: p.name, target: target.name, money: formatMoney(2500) }, { theme: 'gold', charType: 'guide' });
            break;
        case 'stealFail':
            sfx.bad();
            await showDialogueCutin('cardStealFail', { player: p.name, target: target.name }, { theme: 'danger', charType: 'president_panic', suitColor: targetCol.hex });
            break;
        case 'cardStealCard':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(true, 1400); cameraShake = 0.6; spawnConfettiBurst(p.pos, 65);
            await showDialogueCutin('cardStealCard', { player: p.name, target: target.name, card: CARD_DEFS.rocket.name }, { theme: 'gold', charType: 'guide' });
            break;
        case 'propStealCard':
            sfx.fanfare(); triggerFlash(); triggerSpeedLines(true, 1500); cameraShake = 0.65; spawnConfettiBurst(p.pos, 75);
            await showDialogueCutin('cardPropSteal', { player: p.name, target: target.name, prop: 'ネオ東京タワー', city: '東京', money: formatMoney(12000) }, { theme: 'gold', charType: 'guide' });
            break;
        case 'passBonby':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 1600); cameraShake = 0.75;
            await showDialogueCutin('cardPassBonby', { player: p.name, target: target.name, char: CHAR_NAMES.bonby }, { theme: 'danger', charType: 'bonby' });
            break;
        case 'ykCard':
            sfx.danger(); triggerFlash(); triggerSpeedLines(true, 2200); cameraShake = 1.1;
            await showDialogueCutin('cardYK', { player: p.name }, { theme: 'purple', charType: 'homunculus' });
            break;
        case 'linear':
            sfx.boost(); triggerSpeedLines(false, 1500);
            await showDialogueCutin('cardLinear', { player: p.name }, { theme: 'speed', charType: 'guide' });
            break;
        case 'rocket':
            sfx.fanfare(); sfx.boost(); triggerFlash(); triggerSpeedLines(false, 1800); cameraShake = 0.85; spawnConfettiBurst(p.pos, 85);
            await showDialogueCutin('cardRocket', { player: p.name }, { theme: 'speed', charType: 'guide' });
            break;
    }
}

function buildDemoMenu() {
    const body = document.getElementById('demo-modal-body');
    if (!body) return;
    body.innerHTML = '';

    getDemoEventGroups().forEach(group => {
        const sec = document.createElement('div');
        sec.className = 'bg-slate-800/70 border border-slate-700 rounded-2xl p-3';

        const hdr = document.createElement('div');
        hdr.className = 'text-xs font-black text-fuchsia-300 mb-2';
        hdr.textContent = group.header;
        sec.appendChild(hdr);

        const grid = document.createElement('div');
        grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-1.5';

        group.items.forEach(item => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `game-btn text-left px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${item.cls}`;
            btn.textContent = item.label;
            btn.addEventListener('click', async () => {
                await runDemoEvent(item.id);
            });
            grid.appendChild(btn);
        });

        sec.appendChild(grid);
        body.appendChild(sec);
    });
}
