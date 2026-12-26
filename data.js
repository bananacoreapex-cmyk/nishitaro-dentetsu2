'use strict';

/**
 * ==========================================
 * ★ 倉田さん編集エリア：キャラクター名・カード名＆台詞集 ★
 * ==========================================
 * ※文字を囲む ' ' と行末の ,（カンマ）を消さないように編集してください。
 * ※ CHAR_NAMES / CARD_DEFS を書き換えると、全ファイル・全テキストに一括反映されます。
 * ※ {player} {target} {city} {money} {card} {prop} {char} などの印は自動で置き換わります。
 */

// 整数グリッド1マスあたりのワールド間隔（通常マス直径1.24・都市マス1.86に対して枕木が映える等間隔）
const GRID_UNIT = 3.0;
// 互換用スケール定数（グリッド座標は GRID_UNIT で展開）
const MAP_SCALE = 1.0;

// 登場キャラクターの呼び名（ここを変えるだけで全ファイル・全テキストに一括反映）
const CHAR_NAMES = {
    bonby:      '西田',
    king:       '西田ヤンソン',
    matia:      'マティア',
    homunculus: '倉田ゆーすけ',
    kage1:      'いさむぜ',
    kage2:      '中岡',
    kage3:      '金子',
    kage4:      'まいまい',
    angel:      '留目さん',
    gambleman:  '萱野',
    jiji:       'ジジ',
    noah:       'NoaH',
    fere:       'フェレン'
};

// 初期プレイヤー名（人間プレイヤー用・最大6名分）
const DEFAULT_NAMES = [
    `${CHAR_NAMES.bonby}社長`,
    'レッド',
    'ホワイト',
    'ブラック',
    'グリーン',
    'オレンジ'
];

// CPU固定名（最大6名分・変更不可）
const CPU_FIXED_NAMES = [
    '岸田ナガマサ',
    '大崎フミノリ',
    '奥野カズオ',
    '宮原ソウタ',
    '篠永トモノリ',
    '門井タクヤ'
];

// 白マス等で入手できるカード定義（移動系7種＋妨害・特殊系6種＝全13種）
// ※ name / icon を書き換えると全ファイル・全テキストに一括反映されます
const CARD_DEFS = {
    express:    { id: 'express',    type: 'move',   name: '急行カード',             icon: '🚄', dice: 2,  desc: 'サイコロを2つ振って進める！' },
    bullet:     { id: 'bullet',     type: 'move',   name: '特急カード',             icon: '🚅', dice: 3,  desc: 'サイコロを3つ振って進める！' },
    shinkansen: { id: 'shinkansen', type: 'move',   name: '新幹線カード',           icon: '⚡', dice: 4,  desc: 'サイコロを4つ振って進める！' },
    linear:     { id: 'linear',     type: 'move',   name: 'リニアカード',           icon: '🧲', dice: 5,  desc: 'サイコロを5つ振って進める！' },
    rocket:     { id: 'rocket',     type: 'move',   name: 'ロケットカード',         icon: '🚀', dice: 10, desc: 'サイコロを10個振って大移動！' },
    fixeddice:  { id: 'fixeddice',  type: 'move',   name: 'サイコロの目指定カード', icon: '🎯', dice: 1,  fixedDice: true, desc: '1〜10の中から好きなサイコロの目を指定して進める！' },
    goalwarp:   { id: 'goalwarp',   type: 'move',   name: '目的地到着カード',       icon: '👼', dice: 0,  goalWarp: true,  desc: `現在の目的地へ一気にワープして即ゴールする！（${CHAR_NAMES.angel}限定）` },
    hiroshima:  { id: 'hiroshima',  type: 'attack', name: '広島異動カード',         icon: '🍁', dice: 0,  desc: '指定プレイヤーを広島へ強制的に移動させる！' },
    steal:      { id: 'steal',      type: 'attack', name: '現金強奪カード',         icon: '💸', dice: 0,  desc: '指定プレイヤーの現金の25%を奪い取る！' },
    cardsteal:  { id: 'cardsteal',  type: 'attack', name: 'カード強奪カード',       icon: '🃏', dice: 0,  desc: '他プレイヤーの所持カードから好きな1枚を奪い取る！' },
    passbonby:  { id: 'passbonby',  type: 'attack', name: 'なすりつけカード',       icon: '😈', dice: 0,  desc: `自分に憑いた${CHAR_NAMES.bonby}・${CHAR_NAMES.king}を指定プレイヤーへなすりつける！` },
    propsteal:  { id: 'propsteal',  type: 'attack', name: '物件強奪カード',         icon: '🏢', dice: 0,  desc: '指定プレイヤーの最も高額な物件を1件、無償で奪い取る！' },
    yk:         { id: 'yk',         type: 'attack', name: '倉田ゆーすけカード',               icon: '☄️', dice: 0,  desc: `自分以外の全員の所持金・カード・物件と${CHAR_NAMES.bonby}・${CHAR_NAMES.king}をすべて無に帰す！` },
   noah:       { id: 'noah',       type: 'passive', name: 'ノアの箱船カード', icon: '⛵', dice: 0, passive: true, desc: `取得から1年間、あらゆる妨害を跳ね返す！（${CHAR_NAMES.noah}限定・自動発動）` },
  ecshop:     { id: 'ecshop',     type: 'shop',    name: '物件ECサイトカード',     icon: '🛒', dice: 0,  ecShop: true,    desc: 'どこのマスにいても、すべての物件を所持金に応じて購入できる！' }
};

// 各種イベントのタイトル・説明文・吹き出し台詞
const DIALOGUES = {
    // 目的地到着（進行・決算キャラ：AKARI）
    goalArrival: {
        badge:  'GOAL ARRIVAL',
        title:  '🏆 {city} 到着フィーバー!!',
        desc:   '{player} が一番乗り！ 援助金 {money} を獲得!!',
        speech: 'おめでとうございます！{city}一番乗りです！'
    },
    // 憑依
    bonbyAttach: {
        badge:  'NISHITARO WARNING',
        title:  `🟡 ${CHAR_NAMES.bonby} 憑依!!`,
        desc:   `目的地から一番遠かった {target} に${CHAR_NAMES.bonby}が取り憑いた！（半年後に${CHAR_NAMES.king}へ変身）`,
        speech: 'わかってますよ！これからよろしく頼みますよ！'
    },
    // 半年経過：変身
    yansonTransform: {
        badge:  'YANSON AWAKENING',
        title:  `🟣 ${CHAR_NAMES.king}へ変身!!`,
        desc:   `憑依から半年が経過！ {player} の${CHAR_NAMES.bonby}が「${CHAR_NAMES.king}」へ変身し、イベント威力が2倍になった!!`,
        speech: '二人三脚ですよ！！'
    },
    // すれ違いなすりつけ（憑依中のプレイヤーが他プレイヤーとすれ違い）
    bonbyCrossPass: {
        badge:  'PASSING TRANSFER',
        title:  '💨 すれ違いなすりつけ!!',
        desc:   '{player} が {target} とすれ違い、{char} をなすりつけた!!',
        speech: 'わかってますよ！{target} の方が居心地よさそうですからね！'
    },
    // すれ違いもらい受け（非憑依プレイヤーが憑依中プレイヤーとすれ違い）
    bonbyCrossReceive: {
        badge:  'PASSING TRANSFER',
        title:  '😱 すれ違いで憑依!!',
        desc:   '{player} が {from} とすれ違い、{char} をもらい受けてしまった!!',
        speech: 'わかってますよ！ちょうど {player} に乗り換えたかったんですよ！'
    },
    // ===== 憑依キャラ 10種イベント（各10%・台詞共通） =====
    bonbyCash: {
        badge:  'EVENT ・ 現金没収',
        title:  '💸 {char}の現金没収!!',
        desc:   '{char}に所持金の{rate}%（{money}）を横領された!!',
        speech: 'わかってますよ！NTMに投資しておきました！'
    },
    bonbyCashZero: {
        badge:  'EVENT ・ 現金没収',
        title:  '💸 {char}の現金没収（不発）',
        desc:   '{player} の所持金が0円以下だったため、横領を免れた！',
        speech: 'わかってますよ！NTMに投資しておきました！'
    },
    bonbyCardLose: {
        badge:  'EVENT ・ カード没収',
        title:  '🎴 {char}のカード没収!!',
        desc:   '{char}に「{card}」を紛失させられた!!',
        speech: 'わかってますよ！カードはQAに譲渡しましたよ！'
    },
    bonbyCardLoseZero: {
        badge:  'EVENT ・ カード没収',
        title:  '🎴 {char}のカード没収（不発）',
        desc:   '{player} はカードを持っていなかったため、何も失わなかった！',
        speech: 'わかってますよ！カードはQAに譲渡しましたよ！'
    },
    bonbyPropLose: {
        badge:  'EVENT ・ 物件没収',
        title:  '🏢 {char}の物件没収!!',
        desc:   '{char}に所有物件「{prop}」を勝手に譲渡されてしまった!!',
        speech: 'わかってますよ！物件はSCOに譲渡しましたよ！'
    },
    bonbyPropLoseZero: {
        badge:  'EVENT ・ 物件没収',
        title:  '🏢 {char}の物件没収（不発）',
        desc:   '{player} は所有物件がなかったため、何も失わなかった！',
        speech: 'わかってますよ！物件はSCOに譲渡しましたよ！'
    },
    bonbyMoveFar: {
        badge:  'EVENT ・ 強制遠回り',
        title:  '🏃 {char}の強制ワープ!!',
        desc:   '{char}によって目的地から遠いマス（残{dist}マス）へ飛ばされた!!',
        speech: 'わかってますよ！ダイエットのための遠回りですよ！'
    },
    bonbyMoveNear: {
        badge:  'EVENT ・ 奇跡の追いつき',
        title:  '✨ {char}のナイスワープ!!',
        desc:   '目的地に一番近い {target} と同じマスへ一気に移動した!!',
        speech: 'わかってますよ！たまには私もできるんですよ！'
    },
    bonbyMoveNearSelf: {
        badge:  'EVENT ・ 奇跡の追いつき',
        title:  '✨ {char}のナイスワープ（不発）',
        desc:   'すでに {player} が目的地に一番近かったため、その場に留まった！',
        speech: 'わかってますよ！たまには私もできるんですよ！'
    },
    bonbyTalk1: {
        badge:  'COMMENT EVENT',
        title:  '💬 {char}のひとこと',
        desc:   '{char}が何か言っている。（特に何も起きなかった）',
        speech: '切手は全部80円じゃないんですか!?'
    },
    bonbyTalk2: {
        badge:  'COMMENT EVENT',
        title:  '💬 {char}のひとこと',
        desc:   '{char}が何か言っている。（特に何も起きなかった）',
        speech: 'ムーミン谷から来てるんじゃないんですよ！'
    },
    bonbyTalk3: {
        badge:  'COMMENT EVENT',
        title:  '💬 {char}のひとこと',
        desc:   '{char}が何か言っている。（特に何も起きなかった）',
        speech: '。。。。寝てませんよ！！'
    },
    bonbyTalk4: {
        badge:  'COMMENT EVENT',
        title:  '💬 {char}のひとこと',
        desc:   '{char}が何か言っている。（特に何も起きなかった）',
        speech: '賃貸の方がいいでしょ!?'
    },
    bonbyCardSteal: {
        badge:  'EVENT ・ カード奪取',
        title:  '🃏 {char}のカード奪取!!',
        desc:   '1位の {target} から「{card}」を奪い取って手に入れた!!',
        speech: 'わかってますよ！カードはいるんですよ！'
    },
    bonbyCardStealFail: {
        badge:  'EVENT ・ カード奪取',
        title:  '🃏 {char}のカード奪取（不発）',
        desc:   '奪える相手やカードがなかったため、不発に終わった！',
        speech: 'わかってますよ！カードはいるんですよ！'
    },
    // 都市独占（進行・決算キャラ：AKARI）
    cityMonopoly: {
        badge:  'CITY MONOPOLY ×2',
        title:  '👑 {city} 都市独占!!',
        desc:   '{player} が {city} の全物件を買い占めた！ 収益が2倍になる!!',
        speech: '{city}の都市独占、おめでとうございます！'
    },
    // ===== 濃いオレンジマス（ランダムイベント5種 各20%） =====
    eventMatiaSeason: {
        badge:  'MATIA EVENT ・ 季節の感想',
        title:  '🐱 季節の感想',
        desc:   `${CHAR_NAMES.matia}がのんびりつぶやいた。（特に何も起きなかった）`,
        speech: '寒いか熱いかわからんでぇ'
    },
    eventMatiaProverb: {
        badge:  'MATIA EVENT ・ 格言',
        title:  `🐱 ${CHAR_NAMES.matia}の格言`,
        desc:   `${CHAR_NAMES.matia}がしみじみと語った。（特に何も起きなかった）`,
        speech: 'つまずいたって いいじゃないか にんげんだもの'
    },
    eventMatiaMeow: {
        badge:  'MATIA EVENT ・ 鳴き声',
        title:  '🐱 謎の鳴き声',
        desc:   `${CHAR_NAMES.matia}が元気に鳴いた。（特に何も起きなかった）`,
        speech: 'にににににーにににににー'
    },
    eventMatiaTax: {
        badge:  'MATIA EVENT ・ 追徴課税',
        title:  '💸 追徴課税!!',
        desc:   `${CHAR_NAMES.matia}に所持金の25%（{money}）を徴収された!!`,
        speech: 'このゲームに税金がないと思ったら大間違いやでぇ！！'
    },
    eventMatiaTaxZero: {
        badge:  'MATIA EVENT ・ 追徴課税',
        title:  '💸 追徴課税（免除）',
        desc:   '{player} の所持金が0円以下だったため、徴収を免れた！',
        speech: 'このゲームに税金がないと思ったら大間違いやでぇ！！'
    },
    eventMatiaAllowance: {
        badge:  'MATIA EVENT ・ へそくり',
        title:  `💰 ${CHAR_NAMES.matia}のへそくり!!`,
        desc:   `${CHAR_NAMES.matia}から {money} をもらった!!`,
        speech: '施しやでぇ'
    },
    // ===== カードイベント =====
    cardGoalWarp: {
        badge:  'ANGEL BLESSING ・ GOAL WARP',
        title:  `${CARD_DEFS.goalwarp.icon} ${CARD_DEFS.goalwarp.name}発動!!`,
        desc:   `聖なる光が {player} を包み、目的地「{city}」へ一気にワープした!!`,
        speech: '努力している者に光あれ！'
    },
    cardHiroshimaSelf: {
        badge:  'HIROSHIMA TRANSFER',
        title:  `${CARD_DEFS.hiroshima.icon} ${CARD_DEFS.hiroshima.name}発動!!`,
        desc:   '{player} は自ら辞令を出し、広島駅へ急行した!!',
        speech: 'いざ広島へ直行〜っ!!'
    },
    cardHiroshimaOther: {
        badge:  'HIROSHIMA TRANSFER',
        title:  `${CARD_DEFS.hiroshima.icon} ${CARD_DEFS.hiroshima.name}発動!!`,
        desc:   '{player} の辞令により、{target} は広島駅へ強制異動させられた!!',
        speech: 'ええっ!? いきなり広島異動〜!?'
    },
    cardStealSuccess: {
        badge:  'CASH HEIST 25%',
        title:  `${CARD_DEFS.steal.icon} ${CARD_DEFS.steal.name}発動!!`,
        desc:   '{player} が {target} の現金25%（{money}）を奪い取った!!',
        speech: '{target}さんの現金 {money} を拝借しましたよ！'
    },
    cardStealFail: {
        badge:  'CASH HEIST',
        title:  `${CARD_DEFS.steal.icon} ${CARD_DEFS.steal.name}不発…`,
        desc:   '{target} の現金が0円以下だったため、何も奪えなかった！',
        speech: 'うわーん！そもそもお金がないよ〜！'
    },
    cardStealCard: {
        badge:  'CARD HEIST',
        title:  `${CARD_DEFS.cardsteal.icon} ${CARD_DEFS.cardsteal.name}発動!!`,
        desc:   '{player} が {target} から「{card}」を奪い取った!!',
        speech: '{target}さんの『{card}』を拝借しましたよ！'
    },
    cardPropSteal: {
        badge:  'PROPERTY HEIST',
        title:  `${CARD_DEFS.propsteal.icon} ${CARD_DEFS.propsteal.name}発動!!`,
        desc:   '{player} が {target} の最高額物件「{prop}（{city}・{money}）」を無償で強奪した!!',
        speech: '{target}さんの『{prop}』をいただきますね！'
    },
    cardPassBonby: {
        badge:  'TRANSFER EVENT',
        title:  `${CARD_DEFS.passbonby.icon} ${CARD_DEFS.passbonby.name}発動!!`,
        desc:   `{player} が {target} に {char} を強制なすりつけ!!（${CHAR_NAMES.bonby}・0ヶ月へリセット）`,
        speech: 'わかってますよ！{target} に移りますよ！'
    },
    cardYK: {
        badge:  'THE VOID ・ YK CARD',
        title:  `${CARD_DEFS.yk.icon} ${CARD_DEFS.yk.name}発動!!`,
        desc:   `${CHAR_NAMES.homunculus}が降臨！ {player} 以外の全員の所持金・カード・物件、そして${CHAR_NAMES.bonby}・${CHAR_NAMES.king}がすべて無に帰した!!`,
        speech: '持っていけすべてを！！'
    },
    cardRocket: {
        badge:  'ROCKET LAUNCH',
        title:  `${CARD_DEFS.rocket.icon} ${CARD_DEFS.rocket.name}発射!!`,
        desc:   '{player} がサイコロ10個でアジア大陸をぶっ飛ばす!!',
        speech: '大気圏突破〜ッ！発射進行!!'
    },
    cardLinear: {
        badge:  'LINEAR EXPRESS',
        title:  `${CARD_DEFS.linear.icon} ${CARD_DEFS.linear.name}発動!!`,
        desc:   '{player} がサイコロ5個で超電導マッハ疾走!!',
        speech: '時速500キロ突破〜ッ!!'
    },
    // ===== 影1〜影4 突発イベント（サイコロ到着時 1/80・各25%） =====
    kage1: {
        badge:  'SHADOW ENCOUNTER',
        title:  `👤 ${CHAR_NAMES.kage1} 出現!!`,
        desc:   `${CHAR_NAMES.kage1}に遭遇！ {player} は鹿児島駅へ強制的に飛ばされてしまった!!`,
        speech: '(怪談ライブに強制同行)'
    },
    kage2: {
        badge:  'SHADOW ENCOUNTER',
        title:  `👤 ${CHAR_NAMES.kage2} 出現!!`,
        desc:   `${CHAR_NAMES.kage2}に遭遇！ {player} は次のターンから3回休みになってしまった!!`,
        speech: '(3時間に渡る恋愛話を聞かされた)'
    },
    kage3: {
        badge:  'SHADOW ENCOUNTER',
        title:  `👤 ${CHAR_NAMES.kage3} 出現!!`,
        desc:   `${CHAR_NAMES.kage3}に遭遇！ {player} は {money} を没収されてしまった!!`,
        speech: '(煙草に火をつけてくる)'
    },
    kage4: {
        badge:  'SHADOW ENCOUNTER',
        title:  `👤 ${CHAR_NAMES.kage4} 出現!!`,
        desc:   `${CHAR_NAMES.kage4}に遭遇！ {player} は所持していたすべてのカード（{count}枚）を没収されてしまった!!`,
        speech: '(旦那の車でドライブ)'
    },
    kage4Zero: {
        badge:  'SHADOW ENCOUNTER',
        title:  `👤 ${CHAR_NAMES.kage4} 出現（不発）`,
        desc:   `${CHAR_NAMES.kage4}に遭遇したが、{player} はカードを1枚も持っていなかったため何も失わなかった！`,
        speech: '(旦那の車で強制ドライブ)'
    },
    // ===== 新突発イベント3種（子供の天使 1/100・ギャンブルマン 1/80・ジジ 1/100） =====
    eventAngel: {
        badge:  '8-BIT MIRACLE ・ 1/100',
        title:  `👼 ${CHAR_NAMES.angel} 降臨!!`,
        desc:   `${CHAR_NAMES.angel}がラッパを吹いて現れた！ {player} は「${CARD_DEFS.goalwarp.icon} ${CARD_DEFS.goalwarp.name}」を授かった!!`,
        speech: '努力している者に光あれ！'
    },
    eventGambleEven: {
        badge:  'INVESTMENT ROULETTE ・ 偶数大当たり!',
        title:  `🎰 ${CHAR_NAMES.gambleman} 出現!!（出目:{roll} 偶数）`,
        desc:   `ルーレットは偶数【{roll}】!! 投資大成功で {player} の所持金が2倍（+{money}）になった!!`,
        speech: '人生は投資だぜ！！'
    },
    eventGambleOdd: {
        badge:  'INVESTMENT ROULETTE ・ 奇数暴落…',
        title:  `🎰 ${CHAR_NAMES.gambleman} 出現!!（出目:{roll} 奇数）`,
        desc:   `ルーレットは奇数【{roll}】… 投資失敗で {player} の所持金が半分（-{money}）になってしまった!!`,
        speech: '人生は投資だぜ！！'
    },
    eventGambleZero: {
        badge:  'INVESTMENT ROULETTE ・ 元手なし',
        title:  `🎰 ${CHAR_NAMES.gambleman} 出現（不発）`,
        desc:   `{player} の所持金が0円以下だったため投資できず、${CHAR_NAMES.gambleman}は去っていった！`,
        speech: '人生は投資だぜ！！'
    },
    eventJiji: {
        badge:  'VAULT JACKPOT ・ 1/100',
        title:  `🏦 ${CHAR_NAMES.jiji} 出現!!`,
        desc:   `${CHAR_NAMES.jiji}の巨大金庫が開いた！ {player} はなんと {money} を贈呈された!!`,
        speech: 'なんで俺が出さな、あかんねん！'
    },
    // ===== NoaH（イベントマス 1/60：ノアの箱船カード取得＆妨害無効化発動） =====
    eventNoahGet: {
        badge:  'DIVINE ARK ・ 1/60',
        title:  `⛵ ${CHAR_NAMES.noah} 降臨!!`,
        desc:   `${CHAR_NAMES.noah}が祝福のラッパを吹いた！ {player} は「${CARD_DEFS.noah.icon} ${CARD_DEFS.noah.name}」を授かった!!（{until}まで有効）`,
        speech: 'すべての攻撃を跳ね返す！'
    },
    noahBlock: {
        badge:  'DIVINE BARRIER ・ NOAH',
        title:  `⛵ ${CARD_DEFS.noah.name} 発動!!`,
        desc:   `${CHAR_NAMES.noah}の聖なる結界が「{effect}」を完全に跳ね返した!!（{until}まで有効）`,
        speech: 'すべての攻撃を跳ね返す！'
    },
   // ===== フェレ（白マス 8%：物件ECサイトカード取得＆発動） =====
    eventFereCardGet: {
        badge:  'FERE DELIVERY ・ EC CARD',
        title:  `🐾 ${CHAR_NAMES.fere} 登場!!`,
        desc:   `${CHAR_NAMES.fere}が「${CARD_DEFS.ecshop.icon} ${CARD_DEFS.ecshop.name}」を {player} にプレゼントした!!`,
        speech: '時代はネットショッピングだよ♠'
    },
    cardEcShop: {
        badge:  'ONLINE PROPERTY EC',
        title:  `${CARD_DEFS.ecshop.icon} ${CARD_DEFS.ecshop.name}発動!!`,
        desc:   `${CHAR_NAMES.fere}が特設ECサイトを開いた！ {player} は全都市の物件を所持金に応じて購入できる!!`,
        speech: '時代はネットショッピングだよ♠'
    }
};

// 台詞テンプレート内の {key} を実際の文字に差し替える関数
function formatText(template, vars = {}) {
    return String(template).replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : `{${k}}`));
}

/**
 * ==========================================
 * 1. 国別ビジュアルテーマ＆国境演出設定（一目で国を判別する工夫）
 * ==========================================
 */
const COUNTRY_THEMES = {
    japan_hokkaido: {
        id: 'japan_hokkaido',
        countryGroup: 'japan',
        flag: '🇯🇵',
        label: '🇯🇵 日本（北海道）',
        shortName: 'HOKKAIDO',
        accentHex: '#bae6fd',
        landColor: 0x264362,
        landEmissive: 0x10253f,
        coastColor: 0xe0f2fe,
        railColor: 0xe0f2fe,
        railEmissive: 0x38bdf8,
        fogColor: 0x07182e,
        particleType: 'snow',
        particleColor: 0xf0f9ff,
        minimapFill: 'rgba(125, 211, 252, 0.50)',
        minimapStroke: '#e0f2fe',
        welcomeMsg: '❄️ 北海道エリアに入りました！'
    },
    japan: {
        id: 'japan',
        countryGroup: 'japan',
        flag: '🇯🇵',
        label: '🇯🇵 日本',
        shortName: 'JAPAN',
        accentHex: '#f9a8d4',
        landColor: 0x1b2b4a,
        landEmissive: 0x0d1730,
        coastColor: 0xf472b6,
        railColor: 0xe0f2fe,
        railEmissive: 0x0ea5e9,
        fogColor: 0x040b1d,
        particleType: 'sakura',
        particleColor: 0xf9a8d4,
        minimapFill: 'rgba(59, 130, 246, 0.48)',
        minimapStroke: '#f472b6',
        welcomeMsg: '🌸 日本に入国しました！'
    },
    japan_okinawa: {
        id: 'japan_okinawa',
        countryGroup: 'japan',
        flag: '🇯🇵',
        label: '🇯🇵 日本（沖縄）',
        shortName: 'OKINAWA',
        accentHex: '#2dd4bf',
        landColor: 0x114954,
        landEmissive: 0x082a33,
        coastColor: 0x2dd4bf,
        railColor: 0x99f6e4,
        railEmissive: 0x14b8a6,
        fogColor: 0x041b24,
        particleType: 'firefly',
        particleColor: 0x5eead4,
        minimapFill: 'rgba(45, 212, 191, 0.50)',
        minimapStroke: '#5eead4',
        welcomeMsg: '🌺 沖縄リゾートエリアに到着！'
    },
    korea: {
        id: 'korea',
        countryGroup: 'korea',
        flag: '🇰🇷',
        label: '🇰🇷 韓国',
        shortName: 'KOREA',
        accentHex: '#60a5fa',
        landColor: 0x1d2654,
        landEmissive: 0x101438,
        coastColor: 0x3b82f6,
        coastColorAlt: 0xf43f5e,
        railColor: 0xbfdbfe,
        railEmissive: 0x2563eb,
        fogColor: 0x060b24,
        particleType: 'neon',
        particleColor: 0x60a5fa,
        minimapFill: 'rgba(99, 102, 241, 0.52)',
        minimapStroke: '#60a5fa',
        welcomeMsg: '🛂 韓国に入国しました！'
    },
    taiwan: {
        id: 'taiwan',
        countryGroup: 'taiwan',
        flag: '🇹🇼',
        label: '🇹🇼 台湾',
        shortName: 'TAIWAN',
        accentHex: '#fbbf24',
        landColor: 0x13423f,
        landEmissive: 0x092422,
        coastColor: 0xfbbf24,
        railColor: 0xfde68a,
        railEmissive: 0xf59e0b,
        fogColor: 0x061b1c,
        particleType: 'firefly',
        particleColor: 0xfbbf24,
        minimapFill: 'rgba(20, 184, 166, 0.52)',
        minimapStroke: '#fbbf24',
        welcomeMsg: '🏮 台湾に入国しました！'
    },
    vietnam: {
        id: 'vietnam',
        countryGroup: 'vietnam',
        flag: '🇻🇳',
        label: '🇻🇳 ベトナム',
        shortName: 'VIETNAM',
        accentHex: '#4ade80',
        landColor: 0x16422c,
        landEmissive: 0x0a2417,
        coastColor: 0x4ade80,
        railColor: 0xbbf7d0,
        railEmissive: 0x16a34a,
        fogColor: 0x051a12,
        particleType: 'firefly',
        particleColor: 0x86efac,
        minimapFill: 'rgba(34, 197, 94, 0.48)',
        minimapStroke: '#4ade80',
        welcomeMsg: '⭐ ベトナムに入国しました！'
    },
    malaysia: {
        id: 'malaysia',
        countryGroup: 'malaysia',
        flag: '🇲🇾',
        label: '🇲🇾 マレーシア',
        shortName: 'MALAYSIA',
        accentHex: '#facc15',
        landColor: 0x264428,
        landEmissive: 0x152714,
        coastColor: 0xfacc15,
        railColor: 0xfef08a,
        railEmissive: 0xeab308,
        fogColor: 0x0b1c10,
        particleType: 'firefly',
        particleColor: 0xfde047,
        minimapFill: 'rgba(234, 179, 8, 0.45)',
        minimapStroke: '#facc15',
        welcomeMsg: '🌴 マレーシアに入国しました！'
    },
    singapore: {
        id: 'singapore',
        countryGroup: 'singapore',
        flag: '🇸🇬',
        label: '🇸🇬 シンガポール',
        shortName: 'SINGAPORE',
        accentHex: '#f472b6',
        landColor: 0x334155,
        landEmissive: 0x1e1b4b,
        coastColor: 0xf43f5e,
        railColor: 0xfbcfe8,
        railEmissive: 0xec4899,
        fogColor: 0x140a24,
        particleType: 'neon',
        particleColor: 0xf472b6,
        minimapFill: 'rgba(244, 63, 94, 0.55)',
        minimapStroke: '#f472b6',
        welcomeMsg: '🦁 シンガポールに入国しました！'
    },
    india: {
        id: 'india',
        countryGroup: 'india',
        flag: '🇮🇳',
        label: '🇮🇳 インド',
        shortName: 'INDIA',
        accentHex: '#fb923c',
        landColor: 0x4d2a1c,
        landEmissive: 0x2b140c,
        coastColor: 0xf97316,
        railColor: 0xfed7aa,
        railEmissive: 0xea580c,
        fogColor: 0x1a0c16,
        particleType: 'spice',
        particleColor: 0xfdba74,
        minimapFill: 'rgba(249, 115, 22, 0.52)',
        minimapStroke: '#fb923c',
        welcomeMsg: '🐘 インドに入国しました！'
    }
};

// グリッド座標 (gx, gz) から現在エリアのテーマキーを判定
function getCountryByGrid(gx, gz) {
    if (gx <= -51 && gz >= 8 && gz <= 39) return 'india';
    if (gx <= -43.5 && gx >= -56 && gz >= 40 && gz <= 51.6) return 'malaysia';
    if (gx <= -43 && gx >= -55 && gz > 51.6) return 'singapore';
    if (gx <= -29.5 && gx >= -42.5 && gz >= 40 && gz <= 52.5) return 'malaysia';
    if (gx <= -34.2 && gx >= -51 && gz >= 19 && gz <= 39.8) return 'vietnam';
    if (gx <= -20.5 && gx >= -34.2 && gz >= 14.5 && gz <= 27.5) return 'taiwan';
    if (gx <= -25.5 && gx >= -38.5 && gz >= -10.5 && gz <= 13.5) return 'korea';
    if (gx >= 21 && gz <= -26) return 'japan_hokkaido';
    if (gx >= -20.5 && gx <= -12.5 && gz >= 14.5 && gz <= 22.5) return 'japan_okinawa';
    if (gx >= -25.5 && gz <= 14.5) return 'japan';

    let bestCity = CITIES[0];
    let bestD = Infinity;
    for (let i = 0; i < CITIES.length; i++) {
        const d = (CITIES[i].gx - gx) ** 2 + (CITIES[i].gz - gz) ** 2;
        if (d < bestD) { bestD = d; bestCity = CITIES[i]; }
    }
    if (!bestCity) return 'japan';
    if (bestCity.country.includes('韓国')) return 'korea';
    if (bestCity.country.includes('台湾')) return 'taiwan';
    if (bestCity.country.includes('ベトナム')) return 'vietnam';
    if (bestCity.country.includes('マレーシア')) return 'malaysia';
    if (bestCity.country.includes('シンガポール')) return 'singapore';
    if (bestCity.country.includes('インド')) return 'india';
    if (bestCity.gz <= -28) return 'japan_hokkaido';
    if (bestCity.id === 'naha') return 'japan_okinawa';
    return 'japan';
}

// 3D入国ゲート（国境・主要海峡をまたぐ発光ボーダーアーチ）
const BORDER_GATES = [
    { gx: 24,   gz: -26.0, axis: 'z', label: '🇯🇵 北海道 ⇄ 本州',     color: 0xbae6fd },
    { gx: -25,  gz: 4.0,   axis: 'x', label: '🇰🇷 韓国 ⇄ 🇯🇵 日本',   color: 0x60a5fa },
    { gx: -25,  gz: 8.0,   axis: 'x', label: '🇰🇷 済州 ⇄ 🇯🇵 長崎',   color: 0x60a5fa },
    { gx: -21,  gz: 17.0,  axis: 'x', label: '🇹🇼 台湾 ⇄ 🇯🇵 沖縄',   color: 0xfbbf24 },
    { gx: -28,  gz: 14.0,  axis: 'z', label: '🇰🇷 韓国 ⇄ 🇹🇼 台湾',   color: 0xfbbf24 },
    { gx: -34,  gz: 21.0,  axis: 'x', label: '🇻🇳 ベトナム ⇄ 🇹🇼 台湾', color: 0x4ade80 },
    { gx: -34,  gz: 25.0,  axis: 'x', label: '🇻🇳 ベトナム ⇄ 🇹🇼 台湾', color: 0x4ade80 },
    { gx: -46,  gz: 39.5,  axis: 'z', label: '🇻🇳 ベトナム ⇄ 🇲🇾 マレーシア', color: 0xfacc15 },
    { gx: -36,  gz: 39.5,  axis: 'z', label: '🇻🇳 ベトナム ⇄ 🇲🇾 ボルネオ',   color: 0xfacc15 },
    { gx: -46,  gz: 51.5,  axis: 'z', label: '🇲🇾 マレーシア ⇄ 🇸🇬 シンガポール', color: 0xf472b6 },
    { gx: -50,  gz: 51.5,  axis: 'z', label: '🇲🇾 マレーシア ⇄ 🇸🇬 シンガポール', color: 0xf472b6 },
    { gx: -50,  gz: 21.0,  axis: 'x', label: '🇮🇳 インド ⇄ 🇻🇳 ベトナム', color: 0xfb923c },
    { gx: -54,  gz: 39.0,  axis: 'z', label: '🇮🇳 インド ⇄ 🇲🇾 マレーシア', color: 0xfb923c }
];

// 地面・海域に平置きする大型国名デカール（引きカメラ・全体俯瞰用）
const COUNTRY_DECALS = [
    { gx: 29.0,  gz: -39.5, title: 'HOKKAIDO',  sub: '🇯🇵 北海道',        color: '#bae6fd', w: 32, h: 10 },
    { gx: 10.0,  gz: -17.0, title: 'JAPAN',     sub: '🇯🇵 日本列島',      color: '#f9a8d4', w: 42, h: 12 },
    { gx: -16.5, gz: 23.2,  title: 'OKINAWA',   sub: '🇯🇵 沖縄',          color: '#2dd4bf', w: 26, h: 9  },
    { gx: -32.0, gz: -12.0, title: 'KOREA',     sub: '🇰🇷 韓国',          color: '#60a5fa', w: 34, h: 11 },
    { gx: -27.5, gz: 13.6,  title: 'TAIWAN',    sub: '🇹🇼 台湾',          color: '#fbbf24', w: 30, h: 10 },
    { gx: -41.0, gz: 17.0,  title: 'VIETNAM',   sub: '🇻🇳 ベトナム',      color: '#4ade80', w: 36, h: 11 },
    { gx: -50.0, gz: 38.6,  title: 'MALAYSIA',  sub: '🇲🇾 マレーシア',    color: '#facc15', w: 36, h: 11 },
    { gx: -36.0, gz: 53.6,  title: 'BORNEO',    sub: '🇲🇾 東マレーシア',  color: '#facc15', w: 32, h: 10 },
    { gx: -48.0, gz: 59.6,  title: 'SINGAPORE', sub: '🇸🇬 シンガポール',  color: '#f472b6', w: 34, h: 10 },
    { gx: -61.5, gz: 6.5,   title: 'INDIA',     sub: '🇮🇳 インド大陸',    color: '#fb923c', w: 46, h: 13 }
];

/**
 * ==========================================
 * 2. 定数・高視認性6色・排出ウェイト・整数グリッド都市＆田の字ルート定義
 * ==========================================
 */
const SAVE_KEY = 'nishitaro_dentetsu2_save_v1';

const KART_COLORS = [
    { id: 'red',     name: 'ネオンレッド',     hex: '#ff2e55', int: 0xff2e55, light: '#ff859d' },
    { id: 'cyan',    name: 'サイバーシアン',   hex: '#00f0ff', int: 0x00f0ff, light: '#8af8ff' },
    { id: 'yellow',  name: 'サンイエロー',     hex: '#ffe600', int: 0xffe600, light: '#fff380' },
    { id: 'lime',    name: 'ネオンライム',     hex: '#39ff14', int: 0x39ff14, light: '#9eff8a' },
    { id: 'magenta', name: 'ホットマゼンタ',   hex: '#ff2ef5', int: 0xff2ef5, light: '#ff96fa' },
    { id: 'orange',  name: 'ブレイズオレンジ', hex: '#ff7b00', int: 0xff7b00, light: '#ffbc7a' }
];

// 白マス（カード取得）の排出ウェイト（計100：移動系44%、ECサイト8%、妨害・特殊48%）
const YELLOW_CARD_WEIGHTS = [
    { id: 'express',    w: 10 },
    { id: 'bullet',     w: 8  },
    { id: 'shinkansen', w: 7  },
    { id: 'linear',     w: 7  },
    { id: 'rocket',     w: 4  },
    { id: 'fixeddice',  w: 8  },
    { id: 'ecshop',     w: 8  },
    { id: 'hiroshima',  w: 9  },
    { id: 'steal',      w: 9  },
    { id: 'cardsteal',  w: 9  },
    { id: 'passbonby',  w: 9  },
    { id: 'propsteal',  w: 10 },
    { id: 'yk',         w: 2  }
];

const NICE_CARD_WEIGHTS = [
    { id: 'shinkansen', w: 16 },
    { id: 'linear',     w: 16 },
    { id: 'rocket',     w: 12 },
    { id: 'fixeddice',  w: 10 },
    { id: 'steal',      w: 10 },
    { id: 'cardsteal',  w: 10 },
    { id: 'propsteal',  w: 10 },
    { id: 'hiroshima',  w: 6  },
    { id: 'passbonby',  w: 6  },
    { id: 'yk',         w: 4  }
];

function pickWeightedCard(weights) {
    const total = weights.reduce((s, item) => s + item.w, 0);
    const rnd = (typeof gameRandom === 'function') ? gameRandom() : Math.random();
    let r = rnd * total;
    for (const item of weights) {
        r -= item.w;
        if (r <= 0) return item.id;
    }
    return weights[0].id;
}

// ==========================================
// 整数グリッド (gx, gz) 都市データ（全85都市）
// ==========================================
const CITIES = [
    // ===== 🇯🇵 北海道（2都市） =====
    { id:'sapporo',    name:'札幌',         country:'🇯🇵 日本', gx:29,  gz:-32, props:['味噌ラーメン館','時計台データ棟','ジンギスカン農場','雪まつりドーム'] },
    { id:'hakodate',   name:'函館',         country:'🇯🇵 日本', gx:24,  gz:-28, props:['イカ量子漁場','五稜郭タワー','函館夜景ロープ','赤レンガ倉庫街'] },

    // ===== 🇯🇵 東北（6都市） =====
    { id:'aomori',     name:'青森',         country:'🇯🇵 日本', gx:24,  gz:-24, props:['サイバーりんご園','ねぶたホログラム館','マグロ漁業基地','青函リニア基地'] },
    { id:'akita',      name:'秋田',         country:'🇯🇵 日本', gx:20,  gz:-20, props:['きりたんぽ工房','なまはげVR館','秋田米バイオ農場','男鹿風力タワー'] },
    { id:'morioka',    name:'盛岡',         country:'🇯🇵 日本', gx:30,  gz:-20, props:['わんこそば工場','南部鉄器ロボ工房','盛岡冷麺モール','八幡平発電所'] },
    { id:'yamagata',   name:'山形',         country:'🇯🇵 日本', gx:20,  gz:-16, props:['さくらんぼドーム','蔵王レーザー温泉','米沢牛牧場','芋煮スタジアム'] },
    { id:'sendai',     name:'仙台',         country:'🇯🇵 日本', gx:30,  gz:-16, props:['牛タン超高層ビル','ずんだスイーツ館','伊達サイバー城','杜の都テック園'] },
    { id:'fukushima',  name:'福島',         country:'🇯🇵 日本', gx:24,  gz:-12, props:['桃バイオ果樹園','会津サイバー城','喜多方麺工房','磐梯リゾート'] },

    // ===== 🇯🇵 関東（7都市） =====
    { id:'maebashi',   name:'前橋',         country:'🇯🇵 日本', gx:20,  gz:-8,  props:['草津スパドーム','こんにゃく研究所','焼きまんじゅう店','上州風力発電'] },
    { id:'utsunomiya', name:'宇都宮',       country:'🇯🇵 日本', gx:24,  gz:-8,  props:['ギョーザ自動工場','大谷石地下都市','日光レーザー社','LRT軌道本社'] },
    { id:'mito',       name:'水戸',         country:'🇯🇵 日本', gx:30,  gz:-8,  props:['超伝導納豆工場','偕楽園バイオ園','あんこう料理館','大洗マリン基地'] },
    { id:'saitama',    name:'さいたま',     country:'🇯🇵 日本', gx:24,  gz:-4,  props:['鉄道博物館3000','スーパーアリーナ','盆栽サイバー園','川越時空通り'] },
    { id:'tokyo',      name:'東京',         country:'🇯🇵 日本', gx:24,  gz:0,   props:['ネオ東京タワー','秋葉原AI電脳街','渋谷スカイモール','銀座量子銀行'], airport:{ code:'HND', name:'羽田国際空港', fare:3500 } },
    { id:'chiba',      name:'千葉',         country:'🇯🇵 日本', gx:30,  gz:0,   props:['落花生バイオ農園','幕張メッセ未来館','ネオテーマパーク','房総海底トンネル'] },
    { id:'yokohama',   name:'横浜',         country:'🇯🇵 日本', gx:24,  gz:4,   props:['みなとみらい高層棟','中華街ネオン通り','シュウマイ工場','横浜宇宙港'] },

    // ===== 🇯🇵 中部・北陸（9都市） =====
    { id:'kanazawa',   name:'金沢',         country:'🇯🇵 日本', gx:8,   gz:-12, props:['金箔レーザー工房','兼六園ホログラム','のどぐろ寿司館','加賀友禅ラボ'] },
    { id:'toyama',     name:'富山',         country:'🇯🇵 日本', gx:12,  gz:-12, props:['ほたるいか発光館','立山アルペン基地','富山バイオ製薬','ます寿司工房'] },
    { id:'niigata',    name:'新潟',         country:'🇯🇵 日本', gx:16,  gz:-12, props:['コシヒカリ水耕塔','日本酒ナノ酒蔵','佐渡ゴールド鉱山','日本海LNG基地'] },
    { id:'fukui',      name:'福井',         country:'🇯🇵 日本', gx:8,   gz:-8,  props:['恐竜サイバー博物館','越前ガニ養殖塔','鯖江スマート眼鏡','東尋坊観測塔'] },
    { id:'nagano',     name:'長野',         country:'🇯🇵 日本', gx:16,  gz:-8,  props:['信州そばロボット','軽井沢天空別荘','善光寺光の回廊','精密時計工場'] },
    { id:'gifu',       name:'岐阜',         country:'🇯🇵 日本', gx:12,  gz:-4,  props:['飛騨牛バイオ牧場','白川郷ドーム村','長良川鵜飼ホロ','岐阜城レーザー'] },
    { id:'nagoya',     name:'名古屋',       country:'🇯🇵 日本', gx:12,  gz:0,   props:['金シャチ超高層城','味噌カツダイニング','未来モビリティ本社','ひつまぶし会館'] },
    { id:'kofu',       name:'甲府',         country:'🇯🇵 日本', gx:20,  gz:0,   props:['シャインぶどう塔','甲州ワイン貯蔵庫','ほうとう食堂街','リニア実験線'] },
    { id:'shizuoka',   name:'静岡',         country:'🇯🇵 日本', gx:20,  gz:4,   props:['富士茶葉ドーム','静岡ホビー工場','うなぎパイ工房','駿河湾深海基地'] },

    // ===== 🇯🇵 近畿（7都市） =====
    { id:'otsu',       name:'大津',         country:'🇯🇵 日本', gx:8,   gz:0,   props:['琵琶湖水上都市','近江牛レストラン','彦根サイバー城','比叡山ケーブル'] },
    { id:'kyoto',      name:'京都',         country:'🇯🇵 日本', gx:4,   gz:0,   props:['金閣ホログラム殿','宇治抹茶ラボ','祇園ネオン茶屋','老舗ゲーム本社'] },
    { id:'kobe',       name:'神戸',         country:'🇯🇵 日本', gx:0,   gz:0,   props:['神戸ビーフ館','異人館スカイテラス','洋菓子ナノ工房','神戸港メガドック'] },
    { id:'osaka',      name:'大阪',         country:'🇯🇵 日本', gx:0,   gz:4,   props:['ネオ大阪城タワー','たこ焼き自動工場','道頓堀ホロ街','お笑いAI劇場'], airport:{ code:'KIX', name:'関西国際空港', fare:3500 } },
    { id:'nara',       name:'奈良',         country:'🇯🇵 日本', gx:4,   gz:4,   props:['大仏ホログラム殿','鹿サイバー公園','柿の葉寿司工房','飛鳥歴史アーカイブ'] },
    { id:'tsu',        name:'津',           country:'🇯🇵 日本', gx:12,  gz:4,   props:['松阪牛ファーム','鈴鹿サイバー回路','真珠養殖ドーム','伊勢えび漁港'] },
    { id:'wakayama',   name:'和歌山',       country:'🇯🇵 日本', gx:0,   gz:8,   props:['有田みかんドーム','紀州梅干し工房','パンダ未来園','白浜マリンタワー'] },

    // ===== 🇯🇵 中国（5都市） =====
    { id:'tottori',    name:'鳥取',         country:'🇯🇵 日本', gx:-4,  gz:-4,  props:['砂丘ソーラー発電','二十世紀梨農園','松葉ガニ市場','宇宙探査テスト場'] },
    { id:'matsue',     name:'松江',         country:'🇯🇵 日本', gx:-10, gz:-4,  props:['出雲量子縁結び殿','宍道湖しじみ館','石見銀山アーカイブ','松江城スカイ'] },
    { id:'okayama',    name:'岡山',         country:'🇯🇵 日本', gx:-4,  gz:0,   props:['きびだんご本社','白桃バイオ温室','倉敷ネオン美観','瀬戸大橋管制塔'] },
    { id:'hiroshima',  name:'広島',         country:'🇯🇵 日本', gx:-10, gz:0,   props:['お好み焼きタワー','宮島水上ホロ鳥居','牡蠣養殖ステーション','もみじ饅頭工場'] },
    { id:'yamaguchi',  name:'山口',         country:'🇯🇵 日本', gx:-14, gz:0,   props:['下関ふぐダイニング','秋芳洞レーザー洞','瓦そばレストラン','関門リニア橋'] },

    // ===== 🇯🇵 四国（4都市） =====
    { id:'takamatsu',  name:'高松',         country:'🇯🇵 日本', gx:-4,  gz:4,   props:['讃岐うどん製麺塔','栗林サイバー庭園','骨付鳥ダイナー','瀬戸内アート島'] },
    { id:'matsuyama',  name:'松山',         country:'🇯🇵 日本', gx:-10, gz:4,   props:['道後サイバー温泉','愛媛みかんタワー','鯛めし割烹ビル','松山城モノレール'] },
    { id:'tokushima',  name:'徳島',         country:'🇯🇵 日本', gx:-4,  gz:8,   props:['阿波おどりVR劇場','鳴門渦潮発電所','すだちバイオ園','徳島ラーメン館'] },
    { id:'kochi',      name:'高知',         country:'🇯🇵 日本', gx:-7,  gz:8,   props:['カツオたたき市場','桂浜マリンパーク','ゆずバイオ工場','日曜市モール'] },

    // ===== 🇯🇵 九州・沖縄（8都市） =====
    { id:'oita',       name:'大分',         country:'🇯🇵 日本', gx:-14, gz:4,   props:['別府地熱発電所','湯布院スカイ宿','とり天ファクトリー','関サバ養殖場'] },
    { id:'fukuoka',    name:'福岡',         country:'🇯🇵 日本', gx:-18, gz:4,   props:['博多豚骨タワー','明太子ナノ工場','天神サイバー街','博多国際フェリー'] },
    { id:'saga',       name:'佐賀',         country:'🇯🇵 日本', gx:-22, gz:4,   props:['有田焼3D工房','呼子イカセンター','佐賀牛ファーム','バルーン宇宙港'] },
    { id:'miyazaki',   name:'宮崎',         country:'🇯🇵 日本', gx:-14, gz:8,   props:['太陽マンゴー温室','チキン南蛮本店','高千穂ホロ峡谷','宮崎宇宙ロケット'] },
    { id:'kumamoto',   name:'熊本',         country:'🇯🇵 日本', gx:-18, gz:8,   props:['熊本城ネオ天守','阿蘇カルデラ発電','馬刺しダイニング','半導体メガ工場'] },
    { id:'nagasaki',   name:'長崎',         country:'🇯🇵 日本', gx:-22, gz:8,   props:['カステラ自動工場','ちゃんぽん横丁','稲佐山光タワー','オランダ未来村'] },
    { id:'kagoshima',  name:'鹿児島',       country:'🇯🇵 日本', gx:-18, gz:12,  props:['桜島マグマ発電','黒豚しゃぶタワー','さつま芋バイオ酒','種子島軌道基地'] },
    { id:'naha',       name:'那覇',         country:'🇯🇵 日本', gx:-18, gz:17,  props:['首里城ホロ宮殿','美ら海アクアドーム','国際通りネオン街','琉球リゾート塔'] },

    // ===== 🇰🇷 韓国（7都市） =====
    { id:'incheon',    name:'仁川',         country:'🇰🇷 韓国', gx:-36, gz:-8,  props:['松島未来都市棟','チャイナタウンネオン','仁川メガ国際港','黄海ソーラー島'] },
    { id:'seoul',      name:'ソウル',       country:'🇰🇷 韓国', gx:-32, gz:-8,  props:['Nソウルスカイ塔','江南サイバーモール','K-POPホロ劇場','半導体コア本社'], airport:{ code:'ICN', name:'仁川国際空港', fare:4000 } },
    { id:'daejeon',    name:'大田',         country:'🇰🇷 韓国', gx:-32, gz:-4,  props:['大徳AI研究特区','科学エキスポタワー','聖心堂自動ベーカリー','KTX中枢ハブ'] },
    { id:'daegu',      name:'大邱',         country:'🇰🇷 韓国', gx:-28, gz:0,   props:['83スカイタワー','ファッション電脳街','韓方バイオ薬膳館','チメク夜市ドーム'] },
    { id:'gwangju',    name:'光州',         country:'🇰🇷 韓国', gx:-36, gz:4,   props:['アジア文化ホロ殿','光州ビエンナーレ館','ビビンバ自動厨房','EVモーター工場'] },
    { id:'busan',      name:'釜山',         country:'🇰🇷 韓国', gx:-28, gz:4,   props:['海雲台超高層群','釜山メガコンテナ港','国際映画VR館','海鮮ネオン市場'] },
    { id:'jeju',       name:'済州',         country:'🇰🇷 韓国', gx:-28, gz:8,   props:['漢拏山バイオ園','みかん温室タワー','黒豚グリル天空館','済州マリンリゾート'] },

    // ===== 🇹🇼 台湾（6都市） =====
    { id:'hsinchu',    name:'新竹',         country:'🇹🇼 台湾', gx:-28, gz:17,  props:['ナノ半導体メガ工場','新竹サイエンス公園','ビーフン自動工房','強風タービン塔'] },
    { id:'taipei',     name:'台北',         country:'🇹🇼 台湾', gx:-24, gz:17,  props:['ネオ台北101','士林ネオン夜市','小籠包ロボ本店','AIチップ本社塔'], airport:{ code:'TPE', name:'桃園国際空港', fare:4200 } },
    { id:'taichung',   name:'台中',         country:'🇹🇼 台湾', gx:-32, gz:21,  props:['タピオカ発祥タワー','逢甲サイバー夜市','国家歌劇院ホロ館','精密ロボット園'] },
    { id:'hualien',    name:'花蓮',         country:'🇹🇼 台湾', gx:-24, gz:21,  props:['太魯閣クリスタル峡','大理石レーザー工房','太平洋ホエール港','花蓮もち工場'] },
    { id:'tainan',     name:'台南',         country:'🇹🇼 台湾', gx:-32, gz:25,  props:['赤嵌楼ホログラム殿','担仔麺ネオン横丁','マンゴー農園ドーム','グリーンエネ特区'] },
    { id:'kaohsiung',  name:'高雄',         country:'🇹🇼 台湾', gx:-28, gz:25,  props:['高雄85スカイ塔','愛河レーザー遊覧','南台湾メガ港湾','六合夜市ドーム'] },

    // ===== 🇻🇳 ベトナム（7都市） =====
    { id:'hanoi',      name:'ハノイ',       country:'🇻🇳 ベトナム', gx:-41, gz:21, props:['フォー自動工房','旧市街サイバー市場','ホアンキエム光湖','ベトナムIT特区'] },
    { id:'haiphong',   name:'ハイフォン',   country:'🇻🇳 ベトナム', gx:-36, gz:21, props:['ハロン湾海上塔','北部メガコンテナ港','EVハイテク工場','カニ麺ネオン市場'] },
    { id:'hue',        name:'フエ',         country:'🇻🇳 ベトナム', gx:-36, gz:25, props:['フエ王宮ホロ殿','ブンボー自動食堂','フォン川水上劇場','古都アーカイブ館'] },
    { id:'danang',     name:'ダナン',       country:'🇻🇳 ベトナム', gx:-36, gz:29, props:['ドラゴン発光大橋','ミーケー未来ビーチ','バーナーヒルズ天空','ダナンソフトウェア塔'] },
    { id:'hochiminh',  name:'ホーチミン',   country:'🇻🇳 ベトナム', gx:-41, gz:33, props:['ランドマーク81塔','サイゴンコーヒー館','ベンタイン電脳市場','東南アジア金融塔'], airport:{ code:'SGN', name:'タンソンニャット空港', fare:4800 } },
    { id:'nhatrang',   name:'ニャチャン',   country:'🇻🇳 ベトナム', gx:-36, gz:33, props:['海中ケーブルタワー','南国マリンリゾート','ツバメの巣バイオ館','シーフード天空街'] },
    { id:'cantho',     name:'カントー',     country:'🇻🇳 ベトナム', gx:-46, gz:37, props:['メコン水上ホロ市場','熱帯フルーツ水耕塔','ライスバイオ精米所','デルタ太陽光基地'] },

    // ===== 🇲🇾 マレーシア（6都市：マレー半島5＋ボルネオ島1） =====
    { id:'penang',       name:'ペナン',           country:'🇲🇾 マレーシア', gx:-54, gz:42, props:['ジョージタウン光街','ペナン巨大海峡橋','半導体ナノ特区','ラクサ自動屋台'] },
    { id:'kotabharu',    name:'コタバル',         country:'🇲🇾 マレーシア', gx:-46, gz:42, props:['東海岸マリン基地','バティック工房館','中央市場ドーム','熱帯ココナッツ園'] },
    { id:'kualalumpur',  name:'クアラルンプール', country:'🇲🇾 マレーシア', gx:-50, gz:46, props:['ペトロナス量子双塔','ブキッビンタン街','バトゥ洞窟ホロ殿','KL金融スカイ塔'], airport:{ code:'KUL', name:'クアラルンプール国際空港', fare:5000 } },
    { id:'malacca',      name:'マラッカ',         country:'🇲🇾 マレーシア', gx:-54, gz:50, props:['オランダ広場ホロ','マラッカ海峡管制塔','ジョンカー夜市街','ニョニャ料理館'] },
    { id:'johorbahru',   name:'ジョホールバル',   country:'🇲🇾 マレーシア', gx:-46, gz:50, props:['イスカンダル未来街','海峡リニア連絡橋','レゴサイバーパーク','南マレー物流港'] },
    { id:'kotakinabalu', name:'コタキナバル',     country:'🇲🇾 マレーシア', gx:-36, gz:42, props:['キナバル天空観測所','水上モスク光殿','ボルネオ熱帯保護園','サンゴ礁リゾート塔'] },

    // ===== 🇸🇬 シンガポール（1都市） =====
    { id:'singapore',  name:'シンガポール', country:'🇸🇬 シンガポール', gx:-46, gz:53, props:['マリーナベイ天空塔','マーライオン量子園','ガーデンズ未来温室','セントーサ電脳島'], airport:{ code:'SIN', name:'チャンギ国際空港', fare:5200 } },

    // ===== 🇮🇳 インド（10都市） =====
    { id:'delhi',      name:'ニューデリー',   country:'🇮🇳 インド', gx:-64, gz:11, props:['デリークリスタル殿','スパイス量子研究所','インディアゲート塔','インドAI中枢塔'], airport:{ code:'DEL', name:'デリー国際空港', fare:5500 } },
    { id:'jaipur',     name:'ジャイプル',     country:'🇮🇳 インド', gx:-69, gz:16, props:['ピンクシティホロ城','風の宮殿レーザー館','宝石ナノカット工房','ラジャスタン太陽塔'] },
    { id:'agra',       name:'アグラ',         country:'🇮🇳 インド', gx:-59, gz:16, props:['ネオタージマハル殿','アグラ城サイバー塔','大理石アート館','ムガル宮廷食堂'] },
    { id:'ahmedabad',  name:'アーメダバード', country:'🇮🇳 インド', gx:-69, gz:21, props:['GIFT金融超高層街','繊維ロボット工場','太陽熱メガ発電所','グジャラート製薬塔'] },
    { id:'kolkata',    name:'コルカタ',       country:'🇮🇳 インド', gx:-54, gz:21, props:['ハウラー発光大橋','ビクトリア記念ホロ','ダージリン茶葉取引','ベンガル金融タワー'] },
    { id:'mumbai',     name:'ムンバイ',       country:'🇮🇳 インド', gx:-69, gz:26, props:['ムンバイ金融摩天楼','ボリウッドVRスタジオ','インド門ホロ公園','アラビア海メガ港'] },
    { id:'hyderabad',  name:'ハイデラバード', country:'🇮🇳 インド', gx:-59, gz:26, props:['サイバラバードIT塔','ビリヤニ自動工場','チャールミナール光殿','バイオ創薬メガラボ'] },
    { id:'bengaluru',  name:'バンガロール',   country:'🇮🇳 インド', gx:-64, gz:31, props:['インド宇宙開発ISRO','シリコンバレー摩天楼','量子クラウド本社','ガーデンシティ塔'] },
    { id:'cochin',     name:'コーチ',         country:'🇮🇳 インド', gx:-64, gz:36, props:['スパイス国際取引港','ケララ水上リゾート','アーユルヴェーダ館','インド洋量子ケーブル'] },
    { id:'chennai',    name:'チェンナイ',     country:'🇮🇳 インド', gx:-54, gz:36, props:['マリーナ未来ビーチ','EV自動車メガ工場','南インドカレー館','ベンガル湾宇宙港'] }
];

// ==========================================
// 地上格子ジャンクション
// ==========================================
const JUNCTIONS = [
    { id:'j_hk_nw', gx:24,  gz:-36, kind:'yellow' },
    { id:'j_hk_n',  gx:29,  gz:-36, kind:'blue'   },
    { id:'j_hk_ne', gx:34,  gz:-36, kind:'green'  },
    { id:'j_hk_w',  gx:24,  gz:-32, kind:'blue'   },
    { id:'j_hk_e',  gx:34,  gz:-32, kind:'yellow' },
    { id:'j_hk_s',  gx:29,  gz:-28, kind:'blue'   },
    { id:'j_hk_se', gx:34,  gz:-28, kind:'red'    },

    { id:'j_th_nw', gx:20,  gz:-24, kind:'blue'   },
    { id:'j_th_ne', gx:30,  gz:-24, kind:'yellow' },
    { id:'j_th_c1', gx:24,  gz:-20, kind:'green'  },
    { id:'j_th_c2', gx:24,  gz:-16, kind:'yellow' },
    { id:'j_th_sw', gx:20,  gz:-12, kind:'blue'   },
    { id:'j_th_se', gx:30,  gz:-12, kind:'blue'   },

    { id:'j_kt_w',   gx:20, gz:-4,  kind:'blue'   },
    { id:'j_kt_e',   gx:30, gz:-4,  kind:'yellow' },
    { id:'j_kt_bay', gx:30, gz:4,   kind:'green'  },

    { id:'j_cb_n',  gx:12,  gz:-8,  kind:'yellow' },
    { id:'j_cb_w',  gx:8,   gz:-4,  kind:'blue'   },
    { id:'j_cb_c',  gx:16,  gz:-4,  kind:'green'  },
    { id:'j_cb_s',  gx:16,  gz:0,   kind:'blue'   },
    { id:'j_cb_se', gx:16,  gz:4,   kind:'yellow' },

    { id:'j_kk_nw', gx:0,   gz:-4,  kind:'blue'   },
    { id:'j_kk_n',  gx:4,   gz:-4,  kind:'yellow' },
    { id:'j_kk_e',  gx:8,   gz:4,   kind:'green'  },
    { id:'j_kk_s',  gx:4,   gz:8,   kind:'yellow' },
    { id:'j_kk_se', gx:8,   gz:8,   kind:'blue'   },

    { id:'j_cg_nw', gx:-14, gz:-4,  kind:'yellow' },
    { id:'j_cg_w',  gx:-18, gz:0,   kind:'blue'   },

    { id:'j_sk_n',  gx:-7,  gz:4,   kind:'yellow' },
    { id:'j_sk_sw', gx:-10, gz:8,   kind:'blue'   },

    { id:'j_ks_sw', gx:-22, gz:12,  kind:'green'  },
    { id:'j_ks_se', gx:-14, gz:12,  kind:'blue'   },
    { id:'j_ok_e',  gx:-15, gz:17,  kind:'yellow' },
    { id:'j_ok_s',  gx:-18, gz:20,  kind:'blue'   },
    { id:'j_ok_se', gx:-15, gz:20,  kind:'green'  },

    { id:'j_kr_ne',   gx:-28, gz:-8, kind:'yellow' },
    { id:'j_kr_w',    gx:-36, gz:-4, kind:'blue'   },
    { id:'j_kr_e',    gx:-28, gz:-4, kind:'green'  },
    { id:'j_kr_sw',   gx:-36, gz:0,  kind:'yellow' },
    { id:'j_kr_c',    gx:-32, gz:0,  kind:'blue'   },
    { id:'j_kr_s',    gx:-32, gz:4,  kind:'yellow' },
    { id:'j_jeju_w',  gx:-32, gz:8,  kind:'blue'   },
    { id:'j_jeju_sw', gx:-32, gz:11, kind:'green'  },
    { id:'j_jeju_se', gx:-28, gz:11, kind:'yellow' },

    { id:'j_tw_nw', gx:-32, gz:17, kind:'blue'   },
    { id:'j_tw_c',  gx:-28, gz:21, kind:'yellow' },
    { id:'j_tw_se', gx:-24, gz:25, kind:'green'  },

    { id:'j_vn_nw', gx:-46, gz:21, kind:'yellow' },
    { id:'j_vn_w1', gx:-46, gz:25, kind:'blue'   },
    { id:'j_vn_c1', gx:-41, gz:25, kind:'green'  },
    { id:'j_vn_w2', gx:-46, gz:29, kind:'yellow' },
    { id:'j_vn_c2', gx:-41, gz:29, kind:'blue'   },
    { id:'j_vn_w3', gx:-46, gz:33, kind:'blue'   },
    { id:'j_vn_s',  gx:-41, gz:37, kind:'yellow' },
    { id:'j_vn_se', gx:-36, gz:37, kind:'green'  },

    { id:'j_my_n',  gx:-50, gz:42, kind:'blue'   },
    { id:'j_my_w',  gx:-54, gz:46, kind:'yellow' },
    { id:'j_my_e',  gx:-46, gz:46, kind:'green'  },
    { id:'j_my_s',  gx:-50, gz:50, kind:'blue'   },
    { id:'j_sg_w',  gx:-50, gz:53, kind:'yellow' },
    { id:'j_sg_sw', gx:-50, gz:56, kind:'blue'   },
    { id:'j_sg_se', gx:-46, gz:56, kind:'green'  },
    { id:'j_bn_nw', gx:-40, gz:42, kind:'blue'   },
    { id:'j_bn_ne', gx:-32, gz:42, kind:'yellow' },
    { id:'j_bn_w',  gx:-40, gz:46, kind:'green'  },
    { id:'j_bn_c',  gx:-36, gz:46, kind:'yellow' },
    { id:'j_bn_e',  gx:-32, gz:46, kind:'blue'   },
    { id:'j_bn_sw', gx:-40, gz:50, kind:'blue'   },
    { id:'j_bn_s',  gx:-36, gz:50, kind:'red'    },
    { id:'j_bn_se', gx:-32, gz:50, kind:'yellow' },

    { id:'j_in_border', gx:-50, gz:21, kind:'yellow' },
    { id:'j_in_nw',     gx:-69, gz:11, kind:'blue'   },
    { id:'j_in_n',      gx:-59, gz:11, kind:'yellow' },
    { id:'j_in_ne',     gx:-54, gz:11, kind:'green'  },
    { id:'j_in_c1',     gx:-64, gz:16, kind:'yellow' },
    { id:'j_in_e1',     gx:-54, gz:16, kind:'blue'   },
    { id:'j_in_c2',     gx:-64, gz:21, kind:'green'  },
    { id:'j_in_c3',     gx:-59, gz:21, kind:'blue'   },
    { id:'j_in_w2',     gx:-64, gz:26, kind:'yellow' },
    { id:'j_in_e2',     gx:-54, gz:26, kind:'blue'   },
    { id:'j_in_sw1',    gx:-69, gz:31, kind:'blue'   },
    { id:'j_in_s1',     gx:-59, gz:31, kind:'green'  },
    { id:'j_in_e3',     gx:-54, gz:31, kind:'yellow' },
    { id:'j_in_sw2',    gx:-69, gz:36, kind:'yellow' },
    { id:'j_in_s2',     gx:-59, gz:36, kind:'blue'   }
];

CITIES.forEach(c => {
    c.x = c.gx * GRID_UNIT;
    c.z = c.gz * GRID_UNIT;
});
JUNCTIONS.forEach(j => {
    j.x = j.gx * GRID_UNIT;
    j.z = j.gz * GRID_UNIT;
});

const GRID_BOUNDS = {
    minGx: -73,
    maxGx: 38,
    minGz: -41,
    maxGz: 61
};

// ==========================================
// 鉄道路線＆圧縮海路ルート定義 [idA, idB, isSea]
// ==========================================
const ROUTES = [
    ['j_hk_nw','j_hk_n',false], ['j_hk_n','j_hk_ne',false],
    ['j_hk_w','sapporo',false], ['sapporo','j_hk_e',false],
    ['hakodate','j_hk_s',false], ['j_hk_s','j_hk_se',false],
    ['j_hk_nw','j_hk_w',false], ['j_hk_w','hakodate',false],
    ['j_hk_n','sapporo',false], ['sapporo','j_hk_s',false],
    ['j_hk_ne','j_hk_e',false], ['j_hk_e','j_hk_se',false],
    ['hakodate','aomori',true],

    ['j_th_nw','aomori',false], ['aomori','j_th_ne',false],
    ['akita','j_th_c1',false], ['j_th_c1','morioka',false],
    ['yamagata','j_th_c2',false], ['j_th_c2','sendai',false],
    ['j_th_sw','fukushima',false], ['fukushima','j_th_se',false],
    ['j_th_nw','akita',false], ['akita','yamagata',false], ['yamagata','j_th_sw',false],
    ['aomori','j_th_c1',false], ['j_th_c1','j_th_c2',false], ['j_th_c2','fukushima',false],
    ['j_th_ne','morioka',false], ['morioka','sendai',false], ['sendai','j_th_se',false],
    ['j_th_sw','maebashi',false], ['fukushima','utsunomiya',false], ['j_th_se','mito',false],
    ['niigata','j_th_sw',false],

    ['maebashi','utsunomiya',false], ['utsunomiya','mito',false],
    ['j_kt_w','saitama',false], ['saitama','j_kt_e',false],
    ['kofu','tokyo',false], ['tokyo','chiba',false],
    ['shizuoka','yokohama',false],
    ['yokohama','j_kt_bay',true],
    ['maebashi','j_kt_w',false], ['j_kt_w','kofu',false], ['kofu','shizuoka',false],
    ['utsunomiya','saitama',false], ['saitama','tokyo',false], ['tokyo','yokohama',false],
    ['mito','j_kt_e',false], ['j_kt_e','chiba',false], ['chiba','j_kt_bay',false],

    ['kanazawa','toyama',false], ['toyama','niigata',false],
    ['fukui','j_cb_n',false], ['j_cb_n','nagano',false], ['nagano','maebashi',false],
    ['j_cb_w','gifu',false], ['gifu','j_cb_c',false], ['j_cb_c','j_kt_w',false],
    ['otsu','nagoya',false], ['nagoya','j_cb_s',false], ['j_cb_s','kofu',false],
    ['j_kk_e','tsu',false], ['tsu','j_cb_se',false], ['j_cb_se','shizuoka',false],
    ['kanazawa','fukui',false], ['fukui','j_cb_w',false], ['j_cb_w','otsu',false], ['otsu','j_kk_e',false],
    ['toyama','j_cb_n',false], ['j_cb_n','gifu',false], ['gifu','nagoya',false], ['nagoya','tsu',false],
    ['niigata','nagano',false], ['nagano','j_cb_c',false], ['j_cb_c','j_cb_s',false], ['j_cb_s','j_cb_se',false],

    ['j_kk_nw','j_kk_n',false], ['j_kk_n','j_cb_w',false],
    ['kobe','kyoto',false], ['kyoto','otsu',false],
    ['osaka','nara',false], ['nara','j_kk_e',false],
    ['wakayama','j_kk_s',false], ['j_kk_s','j_kk_se',false],
    ['j_kk_nw','kobe',false], ['kobe','osaka',false], ['osaka','wakayama',false],
    ['j_kk_n','kyoto',false], ['kyoto','nara',false], ['nara','j_kk_s',false],
    ['j_kk_e','j_kk_se',false],

    ['j_cg_nw','matsue',false], ['matsue','tottori',false], ['tottori','j_kk_nw',false],
    ['j_cg_w','yamaguchi',false], ['yamaguchi','hiroshima',false], ['hiroshima','okayama',false], ['okayama','kobe',false],
    ['j_cg_nw','yamaguchi',false], ['matsue','hiroshima',false], ['tottori','okayama',false],

    ['hiroshima','matsuyama',true],
    ['okayama','takamatsu',true],
    ['takamatsu','osaka',true],
    ['tokushima','wakayama',true],
    ['matsuyama','j_sk_n',false], ['j_sk_n','takamatsu',false],
    ['j_sk_sw','kochi',false], ['kochi','tokushima',false],
    ['matsuyama','j_sk_sw',false], ['j_sk_n','kochi',false], ['takamatsu','tokushima',false],

    ['j_cg_w','fukuoka',true],
    ['oita','matsuyama',true],
    ['saga','fukuoka',false], ['fukuoka','oita',false],
    ['nagasaki','kumamoto',false], ['kumamoto','miyazaki',false],
    ['j_ks_sw','kagoshima',false], ['kagoshima','j_ks_se',false],
    ['saga','nagasaki',false], ['nagasaki','j_ks_sw',false],
    ['fukuoka','kumamoto',false], ['kumamoto','kagoshima',false],
    ['oita','miyazaki',false], ['miyazaki','j_ks_se',false],
    ['kagoshima','naha',true],
    ['naha','j_ok_e',false], ['j_ok_s','j_ok_se',false],
    ['naha','j_ok_s',false], ['j_ok_e','j_ok_se',false],

    ['busan','saga',true],
    ['jeju','nagasaki',true],
    ['incheon','seoul',false], ['seoul','j_kr_ne',false],
    ['j_kr_w','daejeon',false], ['daejeon','j_kr_e',false],
    ['j_kr_sw','j_kr_c',false], ['j_kr_c','daegu',false],
    ['gwangju','j_kr_s',false], ['j_kr_s','busan',false],
    ['incheon','j_kr_w',false], ['j_kr_w','j_kr_sw',false], ['j_kr_sw','gwangju',false],
    ['seoul','daejeon',false], ['daejeon','j_kr_c',false], ['j_kr_c','j_kr_s',false],
    ['j_kr_ne','j_kr_e',false], ['j_kr_e','daegu',false], ['daegu','busan',false],
    ['j_kr_s','j_jeju_w',true], ['busan','jeju',true],
    ['j_jeju_w','jeju',false], ['j_jeju_sw','j_jeju_se',false],
    ['j_jeju_w','j_jeju_sw',false], ['jeju','j_jeju_se',false],

    ['taipei','naha',true],
    ['j_jeju_se','hsinchu',true],
    ['j_tw_nw','hsinchu',false], ['hsinchu','taipei',false],
    ['taichung','j_tw_c',false], ['j_tw_c','hualien',false],
    ['tainan','kaohsiung',false], ['kaohsiung','j_tw_se',false],
    ['j_tw_nw','taichung',false], ['taichung','tainan',false],
    ['hsinchu','j_tw_c',false], ['j_tw_c','kaohsiung',false],
    ['taipei','hualien',false], ['hualien','j_tw_se',false],

    ['haiphong','taichung',true],
    ['hue','tainan',true],
    ['j_vn_nw','hanoi',false], ['hanoi','haiphong',false],
    ['j_vn_w1','j_vn_c1',false], ['j_vn_c1','hue',false],
    ['j_vn_w2','j_vn_c2',false], ['j_vn_c2','danang',false],
    ['j_vn_w3','hochiminh',false], ['hochiminh','nhatrang',false],
    ['cantho','j_vn_s',false], ['j_vn_s','j_vn_se',false],
    ['j_vn_nw','j_vn_w1',false], ['j_vn_w1','j_vn_w2',false], ['j_vn_w2','j_vn_w3',false], ['j_vn_w3','cantho',false],
    ['hanoi','j_vn_c1',false], ['j_vn_c1','j_vn_c2',false], ['j_vn_c2','hochiminh',false], ['hochiminh','j_vn_s',false],
    ['haiphong','hue',false], ['hue','danang',false], ['danang','nhatrang',false], ['nhatrang','j_vn_se',false],

    ['cantho','kotabharu',true],
    ['j_vn_se','kotakinabalu',true],
    ['kotabharu','j_bn_nw',true],
    ['johorbahru','j_bn_sw',true],
    ['penang','j_my_n',false], ['j_my_n','kotabharu',false],
    ['j_my_w','kualalumpur',false], ['kualalumpur','j_my_e',false],
    ['malacca','j_my_s',false], ['j_my_s','johorbahru',false],
    ['penang','j_my_w',false], ['j_my_w','malacca',false],
    ['j_my_n','kualalumpur',false], ['kualalumpur','j_my_s',false],
    ['kotabharu','j_my_e',false], ['j_my_e','johorbahru',false],
    ['j_my_s','j_sg_w',true], ['johorbahru','singapore',true],
    ['j_sg_w','singapore',false], ['j_sg_sw','j_sg_se',false],
    ['j_sg_w','j_sg_sw',false], ['singapore','j_sg_se',false],
    ['j_bn_nw','kotakinabalu',false], ['kotakinabalu','j_bn_ne',false],
    ['j_bn_w','j_bn_c',false], ['j_bn_c','j_bn_e',false],
    ['j_bn_sw','j_bn_s',false], ['j_bn_s','j_bn_se',false],
    ['j_bn_nw','j_bn_w',false], ['j_bn_w','j_bn_sw',false],
    ['kotakinabalu','j_bn_c',false], ['j_bn_c','j_bn_s',false],
    ['j_bn_ne','j_bn_e',false], ['j_bn_e','j_bn_se',false],

    ['kolkata','j_in_border',false], ['j_in_border','j_vn_nw',false],
    ['chennai','penang',true],
    ['j_in_nw','delhi',false], ['delhi','j_in_n',false], ['j_in_n','j_in_ne',false],
    ['jaipur','j_in_c1',false], ['j_in_c1','agra',false], ['agra','j_in_e1',false],
    ['ahmedabad','j_in_c2',false], ['j_in_c2','j_in_c3',false], ['j_in_c3','kolkata',false],
    ['mumbai','j_in_w2',false], ['j_in_w2','hyderabad',false], ['hyderabad','j_in_e2',false],
    ['j_in_sw1','bengaluru',false], ['bengaluru','j_in_s1',false], ['j_in_s1','j_in_e3',false],
    ['j_in_sw2','cochin',false], ['cochin','j_in_s2',false], ['j_in_s2','chennai',false],
    ['j_in_nw','jaipur',false], ['jaipur','ahmedabad',false], ['ahmedabad','mumbai',false], ['mumbai','j_in_sw1',false], ['j_in_sw1','j_in_sw2',false],
    ['delhi','j_in_c1',false], ['j_in_c1','j_in_c2',false], ['j_in_c2','j_in_w2',false], ['j_in_w2','bengaluru',false], ['bengaluru','cochin',false],
    ['j_in_n','agra',false], ['agra','j_in_c3',false], ['j_in_c3','hyderabad',false], ['hyderabad','j_in_s1',false], ['j_in_s1','j_in_s2',false],
    ['j_in_ne','j_in_e1',false], ['j_in_e1','kolkata',false], ['kolkata','j_in_e2',false], ['j_in_e2','j_in_e3',false], ['j_in_e3','chennai',false]
];

// ==========================================
// グリッド空き区画内・名所＆名産品配置座標（全84カ所）
// ==========================================
const LANDMARK_SPOTS = {
    furanoLavender:    { gx: 26.5, gz: -34.0, isSea: false, scale: 1.40 },
    sapporoClock:      { gx: 31.5, gz: -34.0, isSea: false, scale: 1.45 },
    goryokaku:         { gx: 26.5, gz: -30.0, isSea: false, scale: 1.45 },
    kushiroCrab:       { gx: 31.5, gz: -30.0, isSea: false, scale: 1.45 },
    akitaNamahage:     { gx: 22.0, gz: -22.0, isSea: false, scale: 1.40 },
    aomoriApple:       { gx: 27.0, gz: -22.0, isSea: false, scale: 1.50 },
    yamagataCherry:    { gx: 22.0, gz: -18.0, isSea: false, scale: 1.45 },
    sendaiDate:        { gx: 27.0, gz: -18.0, isSea: false, scale: 1.45 },
    fukushimaAkabeko:  { gx: 22.0, gz: -14.0, isSea: false, scale: 1.40 },
    moriokaWanko:      { gx: 27.0, gz: -14.0, isSea: false, scale: 1.45 },
    nikkoGate:         { gx: 22.0, gz: -10.0, isSea: false, scale: 1.40 },
    utsunomiyaGyoza:   { gx: 27.0, gz: -10.0, isSea: false, scale: 1.45 },
    kusatsuOnsen:      { gx: 22.0, gz: -6.0,  isSea: false, scale: 1.40 },
    mitoNatto:         { gx: 27.0, gz: -6.0,  isSea: false, scale: 1.40 },
    asakusaKaminarimon:{ gx: 22.0, gz: -2.0,  isSea: false, scale: 1.45 },
    tokyoTower:        { gx: 27.0, gz: -2.0,  isSea: false, scale: 1.50 },
    mtFuji:            { gx: 22.0, gz: 2.0,   isSea: false, scale: 1.38 },
    kanazawaLamp:      { gx: 10.0, gz: -10.0, isSea: false, scale: 1.45 },
    niigataOnigiri:    { gx: 14.0, gz: -10.0, isSea: false, scale: 1.40 },
    fukuiDino:         { gx: 10.0, gz: -6.0,  isSea: false, scale: 1.45 },
    shirakawago:       { gx: 14.0, gz: -6.0,  isSea: false, scale: 1.40 },
    nagoyaCastle:      { gx: 14.0, gz: -2.0,  isSea: false, scale: 1.40 },
    kofuGrapes:        { gx: 18.0, gz: -2.0,  isSea: false, scale: 1.45 },
    iseShrine:         { gx: 10.0, gz: 2.0,   isSea: false, scale: 1.40 },
    shizuokaTea:       { gx: 18.0, gz: 2.0,   isSea: false, scale: 1.40 },
    kobePortTower:     { gx: 2.0,  gz: -2.0,  isSea: false, scale: 1.45 },
    kyotoPagoda:       { gx: 6.0,  gz: -2.0,  isSea: false, scale: 1.40 },
    tsutenkaku:        { gx: 2.0,  gz: 2.0,   isSea: false, scale: 1.40 },
    naraDaibutsu:      { gx: 6.0,  gz: 2.0,   isSea: false, scale: 1.40 },
    wakayamaPanda:     { gx: 6.0,  gz: 6.0,   isSea: false, scale: 1.40 },
    izumoShrine:       { gx: -12.0, gz: -2.0, isSea: false, scale: 1.40 },
    tottoriDunes:      { gx: -7.0,  gz: -2.0, isSea: false, scale: 1.45 },
    okayamaPeach:      { gx: -2.0,  gz: -2.0, isSea: false, scale: 1.45 },
    itsukushima:       { gx: -7.0,  gz: 2.0,  isSea: true,  scale: 1.55 },
    dogoOnsen:         { gx: -8.5,  gz: 6.0,  isSea: false, scale: 1.15 },
    sanukiUdon:        { gx: -5.5,  gz: 6.0,  isSea: false, scale: 1.20 },
    fukuokaTower:      { gx: -20.0, gz: 6.0,  isSea: false, scale: 1.40 },
    beppuJigoku:       { gx: -16.0, gz: 6.0,  isSea: false, scale: 1.40 },
    nagasakiWindmill:  { gx: -20.0, gz: 10.0, isSea: false, scale: 1.40 },
    sakurajima:        { gx: -16.0, gz: 10.0, isSea: false, scale: 1.32 },
    shuriCastle:       { gx: -16.5, gz: 18.5, isSea: false, scale: 1.15 },

    seoulTower:        { gx: -30.0, gz: -6.0, isSea: false, scale: 1.40 },
    gyeongbokgung:     { gx: -34.0, gz: -2.0, isSea: false, scale: 1.40 },
    daegu83:           { gx: -30.0, gz: -2.0, isSea: false, scale: 1.40 },
    bibimbapPot:       { gx: -34.0, gz: 2.0,  isSea: false, scale: 1.40 },
    kpopStage:         { gx: -30.0, gz: 2.0,  isSea: false, scale: 1.40 },
    busanBridge:       { gx: -25.0, gz: 6.0,  isSea: true,  scale: 1.45 },
    jejuDolhareu:      { gx: -30.0, gz: 9.5,  isSea: false, scale: 1.25 },

    jiufenLantern:     { gx: -30.0, gz: 19.0, isSea: false, scale: 1.40 },
    taipei101:         { gx: -26.0, gz: 19.0, isSea: false, scale: 1.40 },
    taichungBoba:      { gx: -30.0, gz: 23.0, isSea: false, scale: 1.45 },
    kaohsiungTwin:     { gx: -26.0, gz: 23.0, isSea: false, scale: 1.40 },
    taiwanMango:       { gx: -22.0, gz: 23.0, isSea: false, scale: 1.35 },

    hanoiTurtle:       { gx: -43.5, gz: 23.0, isSea: false, scale: 1.45 },
    vietnamPho:        { gx: -38.5, gz: 23.0, isSea: false, scale: 1.45 },
    halongRocks:       { gx: -34.0, gz: 23.0, isSea: true,  scale: 1.35 },
    sapaTerrace:       { gx: -43.5, gz: 27.0, isSea: false, scale: 1.45 },
    danangDragon:      { gx: -38.5, gz: 27.0, isSea: false, scale: 1.40 },
    hoianLantern:      { gx: -43.5, gz: 31.0, isSea: false, scale: 1.45 },
    vietnamCoffee:     { gx: -38.5, gz: 31.0, isSea: false, scale: 1.45 },
    hcmChurch:         { gx: -43.5, gz: 35.0, isSea: false, scale: 1.40 },

    penangBridge:      { gx: -52.0, gz: 44.0, isSea: false, scale: 1.35 },
    petronas:          { gx: -48.0, gz: 44.0, isSea: false, scale: 1.45 },
    malaccaShip:       { gx: -52.0, gz: 48.0, isSea: false, scale: 1.40 },
    malaysiaDurian:    { gx: -38.0, gz: 44.0, isSea: false, scale: 1.45 },
    kinabalu:          { gx: -34.0, gz: 44.0, isSea: false, scale: 1.35 },
    blueMosque:        { gx: -38.0, gz: 48.0, isSea: false, scale: 1.40 },
    orangutanTree:     { gx: -34.0, gz: 48.0, isSea: false, scale: 1.40 },
    marinaBay:         { gx: -48.0, gz: 54.5, isSea: false, scale: 1.25 },
    merlion:           { gx: -53.2, gz: 54.5, isSea: true,  scale: 1.40 },

    qutbMinar:         { gx: -66.5, gz: 13.5, isSea: false, scale: 1.50 },
    tajMahal:          { gx: -56.5, gz: 13.5, isSea: false, scale: 1.50 },
    pinkPalace:        { gx: -66.5, gz: 18.5, isSea: false, scale: 1.50 },
    indiaCurry:        { gx: -61.5, gz: 18.5, isSea: false, scale: 1.50 },
    darjeelingTea:     { gx: -56.5, gz: 18.5, isSea: false, scale: 1.45 },
    indiaElephant:     { gx: -66.5, gz: 23.5, isSea: false, scale: 1.48 },
    gangesGhat:        { gx: -61.5, gz: 23.5, isSea: false, scale: 1.48 },
    howrahBridge:      { gx: -56.5, gz: 23.5, isSea: false, scale: 1.45 },
    gatewayIndia:      { gx: -66.5, gz: 28.5, isSea: false, scale: 1.50 },
    bollywoodClapper:  { gx: -61.5, gz: 28.5, isSea: false, scale: 1.50 },
    lotusTemple:       { gx: -56.5, gz: 28.5, isSea: false, scale: 1.45 },
    keralaBoat:        { gx: -66.5, gz: 33.5, isSea: false, scale: 1.45 },
    isroRocket:        { gx: -61.5, gz: 33.5, isSea: false, scale: 1.50 },
    chennaiTemple:     { gx: -56.5, gz: 33.5, isSea: false, scale: 1.50 }
};

const AIRPORT_FACILITY_SPOTS = {
    tokyo:       { gx: 27.0,  gz: 2.0  },
    osaka:       { gx: 2.0,   gz: 6.0  },
    seoul:       { gx: -34.0, gz: -6.0 },
    taipei:      { gx: -22.0, gz: 18.5 },
    hochiminh:   { gx: -38.5, gz: 35.0 },
    kualalumpur: { gx: -48.0, gz: 48.0 },
    singapore:   { gx: -42.6, gz: 54.5 },
    delhi:       { gx: -61.5, gz: 13.5 }
};

const LAYER_Y = {
    SEA: 0.0,
    LAND: 1.0,
    RAIL_BASE: 1.08,
    RAIL_TIE: 1.15,
    RAIL_METAL: 1.23,
    TILE_BASE: 1.27,
    TILE_RIM: 1.32,
    TILE_TOP: 1.36,
    KART: 1.40
};

/**
 * ==========================================
 * 3. オリジナルSVGイラストキャラクター生成
 * ==========================================
 */
function getCharacterSVG(type, suitColor = '#00f0ff') {
if (type === 'fere') {
        // フェレ：FERE.jpeg があれば優先表示、ない場合はフェレットのオリジナルSVGを表示
        return `
        <div class="w-full h-full flex items-end justify-center">
            <img src="FERE.jpeg" alt="" class="w-full h-full max-w-[168px] max-h-[168px] object-cover object-top rounded-full border-4 border-emerald-300 bg-slate-950 shadow-[0_6px_22px_rgba(52,211,153,0.85)]" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='block';" />
            <div style="display:none;" class="w-full h-full">
                <svg viewBox="0 0 180 180" class="w-full h-full drop-shadow-[0_6px_18px_rgba(52,211,153,0.8)]">
                    <defs>
                        <radialGradient id="fereAura" cx="50%" cy="50%" r="50%">
                            <stop offset="0%" stop-color="#34d399" stop-opacity="0.45"/>
                            <stop offset="65%" stop-color="#0ea5e9" stop-opacity="0.22"/>
                            <stop offset="100%" stop-color="#020617" stop-opacity="0"/>
                        </radialGradient>
                        <linearGradient id="fereFur" x1="0%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stop-color="#fffbeb"/>
                            <stop offset="70%" stop-color="#fde68a"/>
                            <stop offset="100%" stop-color="#d6bfa2"/>
                        </linearGradient>
                    </defs>
                    <circle cx="90" cy="92" r="80" fill="url(#fereAura)"/>
                    <path d="M126 154 Q166 140 162 96 Q158 76 144 86 Q138 112 122 134 Z" fill="#5c4033" stroke="#0f172a" stroke-width="4.5" stroke-linejoin="round"/>
                    <path d="M46 174 C44 128 58 106 88 106 C118 106 132 128 134 174 Z" fill="url(#fereFur)" stroke="#0f172a" stroke-width="4.5"/>
                    <ellipse cx="64" cy="144" rx="13" ry="18" fill="#5c4033" stroke="#0f172a" stroke-width="3.8" transform="rotate(-14 64 144)"/>
                    <ellipse cx="114" cy="144" rx="13" ry="18" fill="#5c4033" stroke="#0f172a" stroke-width="3.8" transform="rotate(14 114 144)"/>
                    <rect x="64" y="130" width="52" height="34" rx="7" fill="#0f172a" stroke="#38bdf8" stroke-width="3"/>
                    <rect x="69" y="135" width="42" height="24" rx="3" fill="#0c4a6e"/>
                    <text x="90" y="152" text-anchor="middle" fill="#fef08a" font-family="sans-serif" font-weight="900" font-size="14">🛒EC</text>
                    <circle cx="52" cy="54" r="15" fill="#fffbeb" stroke="#0f172a" stroke-width="4.2"/>
                    <circle cx="53" cy="55" r="8" fill="#fda4af"/>
                    <circle cx="128" cy="54" r="15" fill="#fffbeb" stroke="#0f172a" stroke-width="4.2"/>
                    <circle cx="127" cy="55" r="8" fill="#fda4af"/>
                    <ellipse cx="90" cy="82" rx="46" ry="38" fill="#fffbeb" stroke="#0f172a" stroke-width="4.8"/>
                    <path d="M48 76 C56 62 76 64 90 74 C104 64 124 62 132 76 C126 92 108 94 94 86 L90 82 L86 86 C72 94 54 92 48 76 Z" fill="#6b4423"/>
                    <circle cx="70" cy="79" r="7.5" fill="#0f172a"/>
                    <circle cx="67.5" cy="76.5" r="2.6" fill="#ffffff"/>
                    <circle cx="110" cy="79" r="7.5" fill="#0f172a"/>
                    <circle cx="107.5" cy="76.5" r="2.6" fill="#ffffff"/>
                    <ellipse cx="56" cy="94" rx="7" ry="4" fill="#fda4af" opacity="0.7"/>
                    <ellipse cx="124" cy="94" rx="7" ry="4" fill="#fda4af" opacity="0.7"/>
                    <ellipse cx="90" cy="92" rx="6.5" ry="4.5" fill="#fb7185" stroke="#0f172a" stroke-width="2"/>
                    <path d="M80 100 Q90 108 100 100" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
                    <line x1="32" y1="88" x2="50" y2="91" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>
                    <line x1="30" y1="97" x2="50" y2="97" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>
                    <line x1="148" y1="88" x2="130" y2="91" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>
                    <line x1="150" y1="97" x2="130" y2="97" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>
                    <text x="148" y="42" text-anchor="middle" fill="#34d399" stroke="#0f172a" stroke-width="1.2" font-family="sans-serif" font-weight="900" font-size="26">♠</text>
                    <text x="32" y="44" text-anchor="middle" fill="#fde047" stroke="#0f172a" stroke-width="1" font-family="sans-serif" font-weight="900" font-size="18">♠</text>
                </svg>
            </div>
        </div>`;
    }

if (type === 'noah') {
        // NoaH：NoaH.jpg があれば優先表示、ない場合はラッパを吹く天使の美少女SVGを表示
        return `
        <div class="w-full h-full flex items-end justify-center">
            <img src="NoaH.jpg" alt="" class="w-full h-full max-w-[168px] max-h-[168px] object-cover object-top rounded-full border-4 border-sky-300 bg-slate-950 shadow-[0_6px_22px_rgba(56,189,248,0.85)]" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='block';" />
            <div style="display:none;" class="w-full h-full">
                <svg viewBox="0 0 180 180" class="w-full h-full drop-shadow-[0_6px_20px_rgba(56,189,248,0.85)]">
                    <defs>
                        <radialGradient id="noahAura" cx="50%" cy="48%" r="50%">
                            <stop offset="0%" stop-color="#fef08a" stop-opacity="0.55"/>
                            <stop offset="55%" stop-color="#38bdf8" stop-opacity="0.28"/>
                            <stop offset="100%" stop-color="#0f172a" stop-opacity="0"/>
                        </radialGradient>
                        <linearGradient id="noahHair" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stop-color="#fef9c3"/>
                            <stop offset="55%" stop-color="#fde047"/>
                            <stop offset="100%" stop-color="#f59e0b"/>
                        </linearGradient>
                        <linearGradient id="noahWing" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stop-color="#ffffff"/>
                            <stop offset="70%" stop-color="#e0f2fe"/>
                            <stop offset="100%" stop-color="#bae6fd"/>
                        </linearGradient>
                        <linearGradient id="noahTrumpet" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stop-color="#eab308"/>
                            <stop offset="55%" stop-color="#fef08a"/>
                            <stop offset="100%" stop-color="#f59e0b"/>
                        </linearGradient>
                    </defs>
                    <circle cx="88" cy="88" r="82" fill="url(#noahAura)"/>
                    <path d="M58 104 C28 96 10 72 14 50 C26 56 38 62 48 70 C24 68 12 82 18 98 C30 98 42 98 52 104 C28 106 20 120 28 134 C40 130 50 122 58 114 Z" fill="url(#noahWing)" stroke="#38bdf8" stroke-width="2.6" stroke-linejoin="round"/>
                    <path d="M112 98 C134 86 150 64 148 44 C138 52 128 58 118 66 C138 64 150 76 146 90 C136 92 126 94 116 98 C134 102 142 114 136 126 C126 124 118 118 110 110 Z" fill="url(#noahWing)" stroke="#38bdf8" stroke-width="2.6" stroke-linejoin="round"/>
                    <ellipse cx="82" cy="22" rx="28" ry="7.5" fill="none" stroke="#facc15" stroke-width="5"/>
                    <ellipse cx="82" cy="22" rx="28" ry="7.5" fill="none" stroke="#fef9c3" stroke-width="2"/>
                    <path d="M46 66 C38 96 36 132 48 164 C66 158 102 158 118 164 C126 132 124 96 116 66 C112 40 98 30 82 30 C64 30 50 42 46 66 Z" fill="url(#noahHair)" stroke="#78350f" stroke-width="3.2" stroke-linejoin="round"/>
                    <path d="M50 176 C54 134 66 122 84 122 C102 122 114 134 118 176 Z" fill="#ffffff" stroke="#0f172a" stroke-width="3.6" stroke-linejoin="round"/>
                    <path d="M64 126 Q84 138 104 126 L108 142 Q84 150 60 142 Z" fill="#e0f2fe" stroke="#38bdf8" stroke-width="2.2" stroke-linejoin="round"/>
                    <circle cx="84" cy="138" r="5" fill="#facc15" stroke="#92400e" stroke-width="1.8"/>
                    <path d="M68 152 Q84 160 100 152" fill="none" stroke="#facc15" stroke-width="3" stroke-linecap="round"/>
                    <rect x="76" y="108" width="14" height="16" rx="6" fill="#fde2cc" stroke="#7c2d12" stroke-width="2.4"/>
                    <path d="M54 76 C54 48 110 48 110 76 C110 102 96 115 82 115 C68 115 54 102 54 76 Z" fill="#fff1e6" stroke="#7c2d12" stroke-width="3.2"/>
                    <ellipse cx="66" cy="94" rx="7.5" ry="4" fill="#fda4af" opacity="0.55"/>
                    <ellipse cx="98" cy="94" rx="7.5" ry="4" fill="#fda4af" opacity="0.55"/>
                    <ellipse cx="70" cy="83" rx="7.2" ry="8.5" fill="#ffffff" stroke="#1e293b" stroke-width="2"/>
                    <ellipse cx="71" cy="84" rx="5.2" ry="6.6" fill="#0284c7"/>
                    <ellipse cx="71" cy="85.5" rx="3.4" ry="4" fill="#38bdf8"/>
                    <circle cx="71" cy="83.5" r="2.2" fill="#0f172a"/>
                    <circle cx="68.5" cy="80" r="2.2" fill="#ffffff"/>
                    <circle cx="73" cy="87" r="1.1" fill="#ffffff"/>
                    <path d="M62 76 Q70 71 78 76" fill="none" stroke="#1e293b" stroke-width="2.8" stroke-linecap="round"/>
                    <ellipse cx="95" cy="83" rx="7.2" ry="8.5" fill="#ffffff" stroke="#1e293b" stroke-width="2"/>
                    <ellipse cx="94" cy="84" rx="5.2" ry="6.6" fill="#0284c7"/>
                    <ellipse cx="94" cy="85.5" rx="3.4" ry="4" fill="#38bdf8"/>
                    <circle cx="94" cy="83.5" r="2.2" fill="#0f172a"/>
                    <circle cx="91.5" cy="80" r="2.2" fill="#ffffff"/>
                    <circle cx="96" cy="87" r="1.1" fill="#ffffff"/>
                    <path d="M87 76 Q95 71 103 76" fill="none" stroke="#1e293b" stroke-width="2.8" stroke-linecap="round"/>
                    <path d="M63 69 Q70 66 76 69" fill="none" stroke="#92400e" stroke-width="2" stroke-linecap="round"/>
                    <path d="M89 69 Q95 66 102 69" fill="none" stroke="#92400e" stroke-width="2" stroke-linecap="round"/>
                    <path d="M50 74 C50 42 66 32 82 32 C98 32 114 42 114 74 C108 60 102 54 96 62 C90 52 82 60 76 66 C70 56 62 60 56 68 Z" fill="url(#noahHair)" stroke="#78350f" stroke-width="3" stroke-linejoin="round"/>
                    <path d="M52 68 Q46 94 54 118" fill="none" stroke="#78350f" stroke-width="3" stroke-linecap="round"/>
                    <path d="M112 68 Q118 94 110 118" fill="none" stroke="#78350f" stroke-width="3" stroke-linecap="round"/>
                    <circle cx="88" cy="102" r="3.4" fill="#fb7185" stroke="#881337" stroke-width="1.6"/>
                    <g transform="rotate(-14 92 102)">
                        <rect x="88" y="98" width="44" height="7" rx="3" fill="url(#noahTrumpet)" stroke="#78350f" stroke-width="2.4"/>
                        <path d="M130 98 L156 84 L156 119 L130 105 Z" fill="url(#noahTrumpet)" stroke="#78350f" stroke-width="2.6" stroke-linejoin="round"/>
                        <ellipse cx="156" cy="101.5" rx="4.5" ry="17.5" fill="#fef08a" stroke="#78350f" stroke-width="2.4"/>
                        <ellipse cx="156" cy="101.5" rx="2.2" ry="11.5" fill="#ca8a04"/>
                        <path d="M108 105 L108 128 L120 122 L132 128 L132 105 Z" fill="#38bdf8" stroke="#fef08a" stroke-width="2" stroke-linejoin="round"/>
                        <path d="M120 110 L122 115 L127 115 L123 118 L124 123 L120 120 L116 123 L117 118 L113 115 L118 115 Z" fill="#fef08a"/>
                    </g>
                    <ellipse cx="98" cy="112" rx="7" ry="5.5" fill="#fff1e6" stroke="#7c2d12" stroke-width="2.4"/>
                    <ellipse cx="114" cy="106" rx="6.5" ry="5" fill="#fff1e6" stroke="#7c2d12" stroke-width="2.4"/>
                    <path d="M158 76 Q168 82 166 94" fill="none" stroke="#fef08a" stroke-width="3" stroke-linecap="round"/>
                    <path d="M164 68 Q176 78 174 96" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round" opacity="0.85"/>
                    <path d="M26 30 L28 36 L34 38 L28 40 L26 46 L24 40 L18 38 L24 36 Z" fill="#fef08a"/>
                    <path d="M154 34 L156 39 L161 41 L156 43 L154 48 L152 43 L147 41 L152 39 Z" fill="#fef08a"/>
                    <path d="M148 136 L150 140 L154 142 L150 144 L148 148 L146 144 L142 142 L146 140 Z" fill="#7dd3fc"/>
                </svg>
            </div>
        </div>`;
    }

    if (type === 'angel') {
        // ファミコン風8ビットドット絵：羽を生やしてラッパを吹いて飛ぶ子供の天使
        return `
        <svg viewBox="0 0 24 24" shape-rendering="crispEdges" class="w-full h-full drop-shadow-[0_6px_18px_rgba(250,204,21,0.85)]">
            <!-- キラキラ星＆音符（8bit） -->
            <rect x="2" y="3" width="1" height="1" fill="#fef08a"/>
            <rect x="1" y="4" width="3" height="1" fill="#facc15"/>
            <rect x="2" y="5" width="1" height="1" fill="#fef08a"/>
            <rect x="20" y="3" width="2" height="1" fill="#38bdf8"/>
            <rect x="20" y="4" width="1" height="3" fill="#38bdf8"/>
            <rect x="19" y="6" width="2" height="2" fill="#38bdf8"/>
            <rect x="22" y="13" width="1" height="1" fill="#fef08a"/>
            <rect x="21" y="14" width="3" height="1" fill="#facc15"/>
            <rect x="22" y="15" width="1" height="1" fill="#fef08a"/>

            <!-- 頭上の光輪（天使の輪） -->
            <rect x="7" y="1" width="6" height="1" fill="#facc15"/>
            <rect x="6" y="2" width="1" height="1" fill="#facc15"/>
            <rect x="13" y="2" width="1" height="1" fill="#facc15"/>
            <rect x="7" y="2" width="6" height="1" fill="#fef9c3"/>

            <!-- 左の白い羽（大きく広げた翼） -->
            <rect x="1" y="7" width="4" height="1" fill="#ffffff"/>
            <rect x="1" y="8" width="6" height="1" fill="#ffffff"/>
            <rect x="2" y="9" width="6" height="1" fill="#e0f2fe"/>
            <rect x="3" y="10" width="5" height="1" fill="#ffffff"/>
            <rect x="4" y="11" width="4" height="1" fill="#bae6fd"/>
            <rect x="5" y="12" width="3" height="1" fill="#e0f2fe"/>

            <!-- 金髪（ドット） -->
            <rect x="7" y="4" width="6" height="1" fill="#f59e0b"/>
            <rect x="6" y="5" width="8" height="2" fill="#facc15"/>
            <rect x="6" y="7" width="2" height="2" fill="#f59e0b"/>
            <rect x="13" y="7" width="1" height="1" fill="#f59e0b"/>

            <!-- 顔（ドット肌色・目・ほっぺ） -->
            <rect x="8" y="7" width="5" height="4" fill="#fed7aa"/>
            <rect x="10" y="8" width="1" height="1" fill="#0f172a"/>
            <rect x="12" y="8" width="1" height="1" fill="#0f172a"/>
            <rect x="9" y="9" width="1" height="1" fill="#fb7185"/>

            <!-- 黄金のラッパ（右向きに吹いている） -->
            <rect x="13" y="9" width="4" height="2" fill="#eab308"/>
            <rect x="17" y="8" width="2" height="4" fill="#facc15"/>
            <rect x="19" y="7" width="2" height="6" fill="#fef08a"/>
            <rect x="21" y="7" width="1" height="6" fill="#ca8a04"/>
            <rect x="14" y="9" width="5" height="1" fill="#fef9c3"/>

            <!-- 白いローブ（空を飛ぶポーズ） -->
            <rect x="8" y="11" width="5" height="5" fill="#ffffff"/>
            <rect x="7" y="13" width="6" height="4" fill="#f8fafc"/>
            <rect x="6" y="15" width="6" height="3" fill="#e0f2fe"/>
            <!-- 黄金の帯 -->
            <rect x="8" y="13" width="5" height="1" fill="#facc15"/>
            <!-- ラッパを支える手 -->
            <rect x="12" y="11" width="3" height="1" fill="#fed7aa"/>
            <!-- 浮いている小さな足 -->
            <rect x="5" y="18" width="2" height="2" fill="#fed7aa"/>
            <rect x="9" y="18" width="2" height="2" fill="#fed7aa"/>

            <!-- 足元の雲（8bit） -->
            <rect x="4" y="21" width="14" height="2" fill="#e0f2fe"/>
            <rect x="6" y="20" width="10" height="1" fill="#ffffff"/>
        </svg>`;
    }
    if (type === 'gambleman') {
        // ルーレット＋株チャート＋仮想通貨をイメージしたギャンブルマン
        return `
        <svg viewBox="0 0 180 180" class="w-full h-full drop-shadow-[0_6px_20px_rgba(16,185,129,0.85)]">
            <defs>
                <radialGradient id="gmBg" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stop-color="#065f46" stop-opacity="0.7"/>
                    <stop offset="100%" stop-color="#020617" stop-opacity="0.9"/>
                </radialGradient>
            </defs>
            <!-- 背景ルーレット盤 -->
            <circle cx="90" cy="92" r="78" fill="url(#gmBg)" stroke="#facc15" stroke-width="5"/>
            <circle cx="90" cy="92" r="66" fill="none" stroke="#dc2626" stroke-width="10" stroke-dasharray="17 17"/>
            <circle cx="90" cy="92" r="66" fill="none" stroke="#0f172a" stroke-width="10" stroke-dasharray="17 17" stroke-dashoffset="17"/>
            <circle cx="90" cy="92" r="56" fill="#064e3b" stroke="#fde047" stroke-width="3"/>

            <!-- 右肩上がりの株価ネオンチャート -->
            <polyline points="24,132 50,114 70,124 98,86 122,96 154,48" fill="none" stroke="#4ade80" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
            <polygon points="158,42 144,47 154,57" fill="#4ade80"/>
            <!-- ローソク足アクセント -->
            <rect x="46" y="106" width="8" height="20" rx="2" fill="#22c55e" stroke="#052e16" stroke-width="1.5"/>
            <rect x="66" y="114" width="8" height="18" rx="2" fill="#ef4444" stroke="#450a0a" stroke-width="1.5"/>
            <rect x="118" y="84" width="8" height="22" rx="2" fill="#22c55e" stroke="#052e16" stroke-width="1.5"/>

            <!-- 投資家シルエット＆シルクハット -->
            <path d="M52 170 C56 130 124 130 128 170 Z" fill="#1e293b" stroke="#0f172a" stroke-width="4"/>
            <polygon points="84,132 96,132 94,166 90,172 86,166" fill="#ef4444"/>
            <circle cx="90" cy="98" r="28" fill="#fed7aa" stroke="#0f172a" stroke-width="4"/>
            <!-- シルクハット -->
            <rect x="54" y="66" width="72" height="10" rx="5" fill="#0f172a" stroke="#facc15" stroke-width="2.5"/>
            <rect x="64" y="34" width="52" height="34" rx="6" fill="#0f172a" stroke="#facc15" stroke-width="2.5"/>
            <rect x="64" y="56" width="52" height="8" fill="#ef4444"/>
            <!-- 怪しいサングラス＆ニヤリ笑み -->
            <rect x="66" y="88" width="22" height="12" rx="3" fill="#020617" stroke="#facc15" stroke-width="2"/>
            <rect x="92" y="88" width="22" height="12" rx="3" fill="#020617" stroke="#facc15" stroke-width="2"/>
            <line x1="88" y1="93" x2="92" y2="93" stroke="#facc15" stroke-width="2.5"/>
            <path d="M76 112 Q90 124 106 110" fill="none" stroke="#0f172a" stroke-width="3.8" stroke-linecap="round"/>

            <!-- 仮想通貨コイン（左右に浮遊） -->
            <circle cx="34" cy="54" r="20" fill="#f59e0b" stroke="#fef08a" stroke-width="3.5"/>
            <text x="34" y="62" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-weight="900" font-size="24">₿</text>
            <circle cx="148" cy="128" r="18" fill="#38bdf8" stroke="#e0f2fe" stroke-width="3"/>
            <text x="148" y="135" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-weight="900" font-size="20">¥</text>
        </svg>`;
    }
    if (type === 'jiji') {
        // 巨大金庫をイメージした「ジジ」
        return `
        <svg viewBox="0 0 180 180" class="w-full h-full drop-shadow-[0_6px_20px_rgba(250,204,21,0.85)]">
            <defs>
                <linearGradient id="vaultBody" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#64748b"/>
                    <stop offset="50%" stop-color="#334155"/>
                    <stop offset="100%" stop-color="#1e293b"/>
                </linearGradient>
                <radialGradient id="goldShine" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stop-color="#fef08a" stop-opacity="0.95"/>
                    <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
                </radialGradient>
            </defs>
            <!-- 背後の黄金オーラ -->
            <circle cx="90" cy="90" r="82" fill="url(#goldShine)" opacity="0.45"/>
            <!-- 金庫の脚 -->
            <rect x="34" y="152" width="22" height="16" rx="4" fill="#0f172a"/>
            <rect x="124" y="152" width="22" height="16" rx="4" fill="#0f172a"/>
            <!-- 金庫本体 -->
            <rect x="24" y="24" width="132" height="134" rx="16" fill="url(#vaultBody)" stroke="#0f172a" stroke-width="6"/>
            <!-- 内扉枠 -->
            <rect x="38" y="38" width="104" height="106" rx="10" fill="#475569" stroke="#cbd5e1" stroke-width="3.5"/>
            <!-- ヒンジ（蝶番） -->
            <rect x="20" y="48" width="12" height="22" rx="4" fill="#94a3b8" stroke="#0f172a" stroke-width="3"/>
            <rect x="20" y="110" width="12" height="22" rx="4" fill="#94a3b8" stroke="#0f172a" stroke-width="3"/>
            <!-- ジジの渋い眉＆目（金庫上部にコミカル配置） -->
            <path d="M52 54 Q66 48 76 58" fill="none" stroke="#f8fafc" stroke-width="5.5" stroke-linecap="round"/>
            <path d="M128 54 Q114 48 104 58" fill="none" stroke="#f8fafc" stroke-width="5.5" stroke-linecap="round"/>
            <circle cx="66" cy="64" r="5" fill="#0f172a"/>
            <circle cx="114" cy="64" r="5" fill="#0f172a"/>
            <!-- 黄金のダイヤルハンドル -->
            <circle cx="90" cy="102" r="28" fill="#1e293b" stroke="#facc15" stroke-width="6"/>
            <circle cx="90" cy="102" r="10" fill="#facc15" stroke="#0f172a" stroke-width="3"/>
            <line x1="90" y1="74" x2="90" y2="130" stroke="#fde047" stroke-width="5" stroke-linecap="round"/>
            <line x1="62" y1="102" x2="118" y2="102" stroke="#fde047" stroke-width="5" stroke-linecap="round"/>
            <circle cx="90" cy="102" r="6" fill="#0f172a"/>
            <!-- 溢れ出す10億円の札束＆金貨 -->
            <rect x="116" y="128" width="44" height="24" rx="4" fill="#22c55e" stroke="#052e16" stroke-width="3" transform="rotate(-12 138 140)"/>
            <rect x="132" y="128" width="10" height="24" fill="#fef08a" transform="rotate(-12 138 140)"/>
            <circle cx="42" cy="144" r="12" fill="#facc15" stroke="#92400e" stroke-width="3"/>
            <text x="42" y="149" text-anchor="middle" fill="#78350f" font-family="sans-serif" font-weight="900" font-size="14">¥</text>
        </svg>`;
    }
    if (type === 'kage') {
        return `
        <div class="w-full h-full flex items-end justify-center">
            <img src="KAGE.webp" alt="" class="w-full h-full max-w-[168px] max-h-[168px] object-cover object-top rounded-full border-4 border-rose-600 bg-slate-950 shadow-[0_6px_24px_rgba(225,29,72,0.85)]" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='block';" />
            <div style="display:none;" class="w-full h-full">
                <svg viewBox="0 0 200 200" class="w-full h-full drop-shadow-[0_6px_20px_rgba(225,29,72,0.85)]">
                    <defs>
                        <radialGradient id="kageBgAura" cx="50%" cy="46%" r="50%">
                            <stop offset="0%" stop-color="#9f1239" stop-opacity="0.45"/>
                            <stop offset="65%" stop-color="#1e1b4b" stop-opacity="0.28"/>
                            <stop offset="100%" stop-color="#020617" stop-opacity="0"/>
                        </radialGradient>
                        <radialGradient id="kageEyeCore" cx="50%" cy="50%" r="52%">
                            <stop offset="0%" stop-color="#fff7ed"/>
                            <stop offset="35%" stop-color="#ff3b30"/>
                            <stop offset="80%" stop-color="#dc2626"/>
                            <stop offset="100%" stop-color="#7f1d1d"/>
                        </radialGradient>
                        <linearGradient id="kageSmoke" x1="0%" y1="100%" x2="0%" y2="0%">
                            <stop offset="0%" stop-color="#52525b" stop-opacity="0.55"/>
                            <stop offset="60%" stop-color="#27272a" stop-opacity="0.32"/>
                            <stop offset="100%" stop-color="#09090b" stop-opacity="0"/>
                        </linearGradient>
                        <filter id="kageRedGlow" x="-40%" y="-40%" width="180%" height="180%">
                            <feGaussianBlur stdDeviation="3.2" result="blur"/>
                            <feMerge>
                                <feMergeNode in="blur"/>
                                <feMergeNode in="SourceGraphic"/>
                            </feMerge>
                        </filter>
                    </defs>

                    <circle cx="100" cy="96" r="88" fill="url(#kageBgAura)"/>
                    <path d="M34 142 C18 118 26 96 18 74 C28 84 36 74 34 54 C42 74 36 96 46 118 Z" fill="url(#kageSmoke)"/>
                    <path d="M166 144 C182 118 174 90 182 64 C172 78 164 68 166 44 C156 68 164 96 154 120 Z" fill="url(#kageSmoke)"/>
                    <circle cx="38" cy="54" r="1.8" fill="#18181b"/>
                    <circle cx="26" cy="86" r="1.4" fill="#27272a"/>
                    <circle cx="164" cy="48" r="2.0" fill="#18181b"/>
                    <circle cx="176" cy="82" r="1.5" fill="#27272a"/>

                    <path d="M100 18 C64 18 46 42 40 72 C32 104 14 114 10 134 C22 128 32 124 38 116 C28 136 16 150 18 168 C28 156 38 144 46 134 C40 154 34 170 42 186 C52 172 58 154 64 142 L136 142 C142 154 148 172 158 186 C166 170 160 154 154 134 C162 144 172 156 182 168 C184 150 172 136 162 116 C168 124 178 128 190 134 C186 114 168 104 160 72 C154 42 136 18 100 18 Z" fill="#060609" stroke="#18181b" stroke-width="2"/>
                    <path d="M88 112 L88 126 C68 130 58 144 52 194 L148 194 C142 144 132 130 112 126 L112 112 Z" fill="#050507" stroke="#27272a" stroke-width="1.6"/>
                    <path d="M68 146 Q100 138 132 146" fill="none" stroke="#27272a" stroke-width="1.4" opacity="0.65"/>
                    <path d="M64 62 C64 94 78 116 100 118 C122 116 136 94 136 62 C136 38 120 26 100 26 C80 26 64 38 64 62 Z" fill="#040406"/>
                    <path d="M64 46 C58 64 58 88 64 114 L73 108 C69 88 70 68 72 52 Z" fill="#09090d" stroke="#27272a" stroke-width="1"/>
                    <path d="M136 46 C142 64 142 88 136 114 L127 108 C131 88 130 68 128 52 Z" fill="#09090d" stroke="#27272a" stroke-width="1"/>
                    <path d="M63 58 C65 30 80 20 100 20 C120 20 135 30 137 58 C130 62 124 62 119 59 L117 65 L112 60 C107 64 102 64 98 60 L95 66 L90 61 C84 64 78 64 73 59 L70 64 Z" fill="#09090d" stroke="#27272a" stroke-width="1.2"/>

                    <path d="M72 34 C82 26 118 26 128 34" fill="none" stroke="#52525b" stroke-width="2" stroke-linecap="round" opacity="0.5"/>
                    <path d="M56 78 C46 96 34 108 24 118" fill="none" stroke="#3f3f46" stroke-width="1.5" stroke-linecap="round" opacity="0.5"/>
                    <path d="M144 78 C154 96 166 108 176 118" fill="none" stroke="#3f3f46" stroke-width="1.5" stroke-linecap="round" opacity="0.5"/>

                    <g filter="url(#kageRedGlow)">
                        <path d="M72 72 Q84 70 93 80 Q82 87 72 78 Z" fill="url(#kageEyeCore)"/>
                        <path d="M128 72 Q116 70 107 80 Q118 87 128 78 Z" fill="url(#kageEyeCore)"/>
                        <path d="M124 74 C132 70 137 62 146 56 C141 66 138 72 128 77 Z" fill="#ef4444" opacity="0.82"/>
                    </g>
                    <circle cx="84" cy="78" r="2.2" fill="#ffffff" opacity="0.9"/>
                    <circle cx="116" cy="78" r="2.2" fill="#ffffff" opacity="0.9"/>

                    <g filter="url(#kageRedGlow)">
                        <path d="M76 92 Q100 114 124 92 Q100 103 76 92 Z" fill="#ef4444"/>
                    </g>
                    <path d="M81 96 L85 101 L89 98 L93 104 L97 99 L100 105 L103 99 L107 104 L111 98 L115 101 L119 96" fill="none" stroke="#1c0508" stroke-width="1.7" stroke-linejoin="miter"/>
                </svg>
            </div>
        </div>`;
    }
    if (type === 'homunculus') {
        return `
        <div class="w-full h-full flex items-end justify-center">
            <img src="flask.jpeg" alt="" class="w-full h-full max-w-[168px] max-h-[168px] object-cover object-center rounded-full border-4 border-purple-400 bg-slate-950 shadow-[0_6px_22px_rgba(168,85,247,0.85)]" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='block';" />
            <div style="display:none;" class="w-full h-full">
                <svg viewBox="0 0 400 460" class="w-full h-full drop-shadow-[0_0_24px_rgba(168,85,247,0.85)]">
                    <defs>
                        <radialGradient id="flaskGlow" cx="50%" cy="62%" r="46%">
                            <stop offset="0%" stop-color="#c084fc" stop-opacity="0.45"/>
                            <stop offset="65%" stop-color="#581c87" stop-opacity="0.28"/>
                            <stop offset="100%" stop-color="#0f172a" stop-opacity="0.65"/>
                        </radialGradient>
                        <linearGradient id="corkGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stop-color="#92400e"/>
                            <stop offset="50%" stop-color="#d97706"/>
                            <stop offset="100%" stop-color="#78350f"/>
                        </linearGradient>
                        <radialGradient id="eyeIris" cx="50%" cy="50%" r="50%">
                            <stop offset="0%" stop-color="#ef4444"/>
                            <stop offset="65%" stop-color="#b91c1c"/>
                            <stop offset="100%" stop-color="#450a0a"/>
                        </radialGradient>
                    </defs>
                    <path d="M162 28 L238 28 L230 92 L170 92 Z" fill="url(#corkGrad)" stroke="#1e293b" stroke-width="7" stroke-linejoin="round"/>
                    <line x1="176" y1="44" x2="196" y2="44" stroke="#451a03" stroke-width="4" stroke-linecap="round" opacity="0.5"/>
                    <line x1="204" y1="64" x2="222" y2="64" stroke="#451a03" stroke-width="4" stroke-linecap="round" opacity="0.5"/>
                    <path d="M156 84 L244 84 L244 104 L232 104 L232 162 C304 186 336 254 328 326 C320 398 266 436 200 436 C134 436 80 398 72 326 C64 254 96 186 168 162 L168 104 L156 104 Z" fill="url(#flaskGlow)" stroke="#e2e8f0" stroke-width="9" stroke-linejoin="round"/>
                    <rect x="148" y="78" width="104" height="22" rx="11" fill="rgba(226,232,240,0.35)" stroke="#f8fafc" stroke-width="7"/>
                    <g id="creature">
                        <ellipse cx="200" cy="306" rx="86" ry="92" fill="#020617" opacity="0.35"/>
                        <path d="M138 308 C108 304 92 276 96 248 C98 236 108 236 110 248 C111 258 114 260 117 244 C119 234 128 236 128 250 C128 260 132 262 135 250 C138 240 146 244 144 260 C142 276 146 290 156 298 Z" fill="#09090b" stroke="#000000" stroke-width="4" stroke-linejoin="round"/>
                        <path d="M262 308 C292 304 308 276 304 248 C302 236 292 236 290 248 C289 258 286 260 283 244 C281 234 272 236 272 250 C272 260 268 262 265 250 C262 240 254 244 256 260 C258 276 254 290 244 298 Z" fill="#09090b" stroke="#000000" stroke-width="4" stroke-linejoin="round"/>
                        <path d="M200 206 C246 206 274 244 272 296 C271 334 258 364 242 384 C232 372 224 396 210 398 C198 400 194 378 184 394 C170 392 162 368 152 380 C134 360 128 328 128 296 C126 244 154 206 200 206 Z" fill="#09090b" stroke="#000000" stroke-width="5" stroke-linejoin="round"/>
                        <path d="M168 214 Q158 190 176 202 Q194 176 206 198 Q228 182 232 214" fill="#09090b"/>
                        <ellipse cx="200" cy="276" rx="34" ry="26" fill="#f8fafc" stroke="#000000" stroke-width="5"/>
                        <circle cx="200" cy="276" r="17" fill="url(#eyeIris)" stroke="#450a0a" stroke-width="2.5"/>
                        <ellipse cx="200" cy="276" rx="5" ry="12" fill="#020617"/>
                        <circle cx="192" cy="268" r="5" fill="#ffffff"/>
                        <circle cx="208" cy="283" r="2.5" fill="#fecaca"/>
                        <path d="M150 326 Q200 364 250 326 Q200 344 150 326 Z" fill="#f8fafc" stroke="#000000" stroke-width="4" stroke-linejoin="round"/>
                        <line x1="168" y1="328" x2="164" y2="345" stroke="#000000" stroke-width="3.5" stroke-linecap="round"/>
                        <line x1="184" y1="334" x2="182" y2="352" stroke="#000000" stroke-width="3.5" stroke-linecap="round"/>
                        <line x1="200" y1="336" x2="200" y2="355" stroke="#000000" stroke-width="3.5" stroke-linecap="round"/>
                        <line x1="216" y1="334" x2="218" y2="352" stroke="#000000" stroke-width="3.5" stroke-linecap="round"/>
                        <line x1="232" y1="328" x2="236" y2="345" stroke="#000000" stroke-width="3.5" stroke-linecap="round"/>
                    </g>
                    <path d="M114 242 C100 282 100 338 122 376" fill="none" stroke="#ffffff" stroke-width="10" stroke-linecap="round" opacity="0.48"/>
                    <path d="M126 212 C121 220 118 226 116 232" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" opacity="0.55"/>
                    <path d="M292 264 C302 296 300 334 286 364" fill="none" stroke="#e9d5ff" stroke-width="6" stroke-linecap="round" opacity="0.32"/>
                </svg>
            </div>
        </div>`;
    }
    if (type === 'matia') {
        return `
        <svg viewBox="0 0 180 180" class="w-full h-full drop-shadow-[0_6px_16px_rgba(234,88,12,0.75)]">
            <path d="M132 158 Q166 146 158 112" fill="none" stroke="#1e293b" stroke-width="14" stroke-linecap="round"/>
            <path d="M150 132 Q161 122 158 112" fill="none" stroke="#d97706" stroke-width="12" stroke-linecap="round"/>
            <path d="M46 175 C50 124 130 124 134 175 Z" fill="#fffbf5" stroke="#0f172a" stroke-width="5"/>
            <path d="M51 154 C62 140 78 148 74 172 L47 172 Z" fill="#d97706"/>
            <path d="M110 144 C122 142 132 152 133 172 L106 172 Z" fill="#1e293b"/>
            <polygon points="48,70 40,22 78,48" fill="#d97706" stroke="#0f172a" stroke-width="4.5" stroke-linejoin="round"/>
            <polygon points="52,58 47,34 68,49" fill="#fda4af"/>
            <polygon points="132,70 140,22 102,48" fill="#1e293b" stroke="#0f172a" stroke-width="4.5" stroke-linejoin="round"/>
            <polygon points="128,58 133,34 112,49" fill="#fda4af"/>
            <ellipse cx="90" cy="86" rx="46" ry="42" fill="#fffbf5" stroke="#0f172a" stroke-width="5"/>
            <path d="M47 76 C50 50 74 44 88 46 C84 62 66 72 47 76 Z" fill="#d97706"/>
            <path d="M133 78 C130 50 108 44 96 46 C100 64 116 74 133 78 Z" fill="#1e293b"/>
            <rect x="60" y="123" width="60" height="10" rx="5" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>
            <circle cx="90" cy="135" r="8.5" fill="#facc15" stroke="#0f172a" stroke-width="3"/>
            <line x1="85" y1="136" x2="95" y2="136" stroke="#0f172a" stroke-width="2"/>
            <path d="M58 84 Q71 79 83 85 Q71 95 58 84 Z" fill="#fef08a" stroke="#0f172a" stroke-width="2.8"/>
            <ellipse cx="73" cy="86" rx="2.8" ry="6.2" fill="#0f172a"/>
            <circle cx="71.5" cy="83.5" r="1.4" fill="#ffffff"/>
            <path d="M55 81 Q70 79 85 85" fill="none" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>
            <path d="M97 85 Q109 79 122 84 Q109 95 97 85 Z" fill="#fef08a" stroke="#0f172a" stroke-width="2.8"/>
            <ellipse cx="111" cy="86" rx="2.8" ry="6.2" fill="#0f172a"/>
            <circle cx="109.5" cy="83.5" r="1.4" fill="#ffffff"/>
            <path d="M95 85 Q110 79 125 81" fill="none" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>
            <path d="M58 74 Q70 72 82 76" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
            <path d="M98 75 Q111 67 123 72" fill="none" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
            <polygon points="86,94 94,94 90,98.5" fill="#fb7185" stroke="#0f172a" stroke-width="1.5"/>
            <line x1="90" y1="98.5" x2="90" y2="105" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
            <path d="M73 105 Q92 110 112 97" fill="none" stroke="#0f172a" stroke-width="3.8" stroke-linecap="round"/>
            <path d="M109 95 Q114 96 114 101" fill="none" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/>
            <polygon points="101,103 105,110 108,100" fill="#ffffff" stroke="#0f172a" stroke-width="2" stroke-linejoin="round"/>
            <line x1="34" y1="88" x2="52" y2="91" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/>
            <line x1="32" y1="98" x2="52" y2="98" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/>
            <line x1="146" y1="88" x2="128" y2="91" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/>
            <line x1="148" y1="98" x2="128" y2="98" stroke="#0f172a" stroke-width="2.5" stroke-linecap="round"/>
        </svg>`;
    }
    if (type === 'bonby') {
        return `
        <svg viewBox="0 0 180 180" class="w-full h-full drop-shadow-[0_6px_16px_rgba(250,204,21,0.75)]">
            <path d="M26 52 Q18 42 28 36 Q35 30 42 38 Q48 44 38 52 L44 58 L32 54 Z" fill="#f8fafc" stroke="#0f172a" stroke-width="2.5" stroke-linejoin="round"/>
            <path d="M154 52 Q162 42 152 36 Q145 30 138 38 Q132 44 142 52 L136 58 L148 54 Z" fill="#f8fafc" stroke="#0f172a" stroke-width="2.5" stroke-linejoin="round"/>
            <path d="M40 112 Q24 114 23 94" fill="none" stroke="#0f172a" stroke-width="15" stroke-linecap="round"/>
            <path d="M40 112 Q24 114 23 94" fill="none" stroke="#facc15" stroke-width="8.5" stroke-linecap="round"/>
            <circle cx="23" cy="91" r="10.5" fill="#facc15" stroke="#0f172a" stroke-width="3.8"/>
            <path d="M18 90 Q23 86 28 90" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
            <path d="M140 110 Q158 116 149 136" fill="none" stroke="#0f172a" stroke-width="15" stroke-linecap="round"/>
            <path d="M140 110 Q158 116 149 136" fill="none" stroke="#facc15" stroke-width="8.5" stroke-linecap="round"/>
            <circle cx="147" cy="137" r="9.5" fill="#facc15" stroke="#0f172a" stroke-width="3.8"/>
            <circle cx="90" cy="96" r="56" fill="#facc15" stroke="#0f172a" stroke-width="5.5"/>
            <path d="M48 64 Q60 47 82 45" fill="none" stroke="#fef9c3" stroke-width="7" stroke-linecap="round" opacity="0.8"/>
            <path d="M46 126 Q90 154 134 126" fill="none" stroke="#eab308" stroke-width="7" stroke-linecap="round" opacity="0.6"/>
            <path d="M119 56 Q123 62 118 65 M128 54 Q124 60 129 63 M120 69 Q124 64 129 68" fill="none" stroke="#ef4444" stroke-width="3.2" stroke-linecap="round"/>
            <ellipse cx="56" cy="116" rx="10" ry="6" fill="#fb7185" opacity="0.7"/>
            <ellipse cx="124" cy="116" rx="10" ry="6" fill="#fb7185" opacity="0.7"/>
            <ellipse cx="67" cy="92" rx="13" ry="12" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>
            <circle cx="71" cy="93" r="6" fill="#0f172a"/>
            <circle cx="69" cy="90.5" r="2.2" fill="#ffffff"/>
            <ellipse cx="113" cy="92" rx="13" ry="12" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>
            <circle cx="109" cy="93" r="6" fill="#0f172a"/>
            <circle cx="107" cy="90.5" r="2.2" fill="#ffffff"/>
            <path d="M51 74 L81 84" stroke="#0f172a" stroke-width="5.5" stroke-linecap="round"/>
            <path d="M129 74 L99 84" stroke="#0f172a" stroke-width="5.5" stroke-linecap="round"/>
            <line x1="32" y1="88" x2="46" y2="90" stroke="#0f172a" stroke-width="6.5" stroke-linecap="round"/>
            <line x1="148" y1="88" x2="134" y2="90" stroke="#0f172a" stroke-width="6.5" stroke-linecap="round"/>
            <circle cx="67" cy="93" r="20" fill="rgba(255,255,255,0.16)" stroke="#1e293b" stroke-width="6.5"/>
            <circle cx="113" cy="93" r="20" fill="rgba(255,255,255,0.16)" stroke="#1e293b" stroke-width="6.5"/>
            <path d="M87 92 Q90 88 93 92" fill="none" stroke="#1e293b" stroke-width="6" stroke-linecap="round"/>
            <path d="M55 83 Q60 79 65 81" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>
            <path d="M101 83 Q106 79 111 81" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>
            <path d="M74 126 Q90 116 106 126 Q90 132 74 126 Z" fill="#ffffff" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>
            <line x1="78" y1="125" x2="102" y2="125" stroke="#0f172a" stroke-width="2"/>
        </svg>`;
    }
    if (type === 'king') {
        return `
        <svg viewBox="0 0 180 180" class="w-full h-full drop-shadow-[0_6px_18px_rgba(147,51,234,0.85)]">
            <path d="M36 108 Q25 124 27 148" fill="none" stroke="#0f172a" stroke-width="15" stroke-linecap="round"/>
            <path d="M36 108 Q25 124 27 148" fill="none" stroke="#7e22ce" stroke-width="8.5" stroke-linecap="round"/>
            <ellipse cx="27" cy="151" rx="8.5" ry="10" fill="#7e22ce" stroke="#0f172a" stroke-width="3.5"/>
            <path d="M144 108 Q155 124 153 148" fill="none" stroke="#0f172a" stroke-width="15" stroke-linecap="round"/>
            <path d="M144 108 Q155 124 153 148" fill="none" stroke="#7e22ce" stroke-width="8.5" stroke-linecap="round"/>
            <ellipse cx="153" cy="151" rx="8.5" ry="10" fill="#7e22ce" stroke="#0f172a" stroke-width="3.5"/>
            <circle cx="90" cy="96" r="56" fill="#7e22ce" stroke="#0f172a" stroke-width="5.5"/>
            <path d="M48 64 Q60 47 82 45" fill="none" stroke="#d8b4fe" stroke-width="7" stroke-linecap="round" opacity="0.65"/>
            <path d="M46 126 Q90 154 134 126" fill="none" stroke="#581c87" stroke-width="7" stroke-linecap="round" opacity="0.65"/>
            <path d="M55 72 Q68 69 78 65" fill="none" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>
            <path d="M125 72 Q112 69 102 65" fill="none" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round"/>
            <path d="M54 93 L81 93 A13.5 11 0 0 1 54 93 Z" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>
            <circle cx="67" cy="96" r="5" fill="#0f172a"/>
            <circle cx="65.5" cy="94.5" r="1.8" fill="#ffffff"/>
            <line x1="53" y1="93" x2="82" y2="93" stroke="#0f172a" stroke-width="4.2" stroke-linecap="round"/>
            <path d="M56 107 Q67 111 78 107" fill="none" stroke="#3b0764" stroke-width="2" stroke-linecap="round"/>
            <path d="M99 93 L126 93 A13.5 11 0 0 1 99 93 Z" fill="#ffffff" stroke="#0f172a" stroke-width="2.5"/>
            <circle cx="113" cy="96" r="5" fill="#0f172a"/>
            <circle cx="111.5" cy="94.5" r="1.8" fill="#ffffff"/>
            <line x1="98" y1="93" x2="127" y2="93" stroke="#0f172a" stroke-width="4.2" stroke-linecap="round"/>
            <path d="M102 107 Q113 111 124 107" fill="none" stroke="#3b0764" stroke-width="2" stroke-linecap="round"/>
            <line x1="32" y1="88" x2="46" y2="90" stroke="#0f172a" stroke-width="6.5" stroke-linecap="round"/>
            <line x1="148" y1="88" x2="134" y2="90" stroke="#0f172a" stroke-width="6.5" stroke-linecap="round"/>
            <circle cx="67" cy="93" r="20" fill="rgba(216,180,254,0.16)" stroke="#1e293b" stroke-width="6.5"/>
            <circle cx="113" cy="93" r="20" fill="rgba(216,180,254,0.16)" stroke="#1e293b" stroke-width="6.5"/>
            <path d="M87 92 Q90 88 93 92" fill="none" stroke="#1e293b" stroke-width="6" stroke-linecap="round"/>
            <path d="M55 83 Q60 79 65 81" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.65"/>
            <path d="M101 83 Q106 79 111 81" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.65"/>
            <path d="M77 128 Q90 116 103 128 Q90 125 77 128 Z" fill="#1e1b4b" stroke="#0f172a" stroke-width="3.2" stroke-linejoin="round"/>
            <path d="M84 134 Q90 132 96 134" fill="none" stroke="#0f172a" stroke-width="2.2" stroke-linecap="round"/>
        </svg>`;
    }
    if (type === 'president_happy' || type === 'president_panic') {
        const isPanic = (type === 'president_panic');
        return `
        <svg viewBox="0 0 180 180" class="w-full h-full drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]">
            <path d="M38 175 C42 128 64 118 90 118 C116 118 138 128 142 175 Z" fill="${suitColor}" stroke="#0f172a" stroke-width="5"/>
            <polygon points="78,120 102,120 90,152" fill="#ffffff"/>
            <polygon points="86,124 94,124 96,158 90,166 84,158" fill="#facc15" stroke="#0f172a" stroke-width="2.5"/>
            <circle cx="90" cy="78" r="42" fill="#fed7aa" stroke="#0f172a" stroke-width="5"/>
            <path d="M48 70 C50 30 130 30 132 70 C118 54 62 54 48 70 Z" fill="#1e293b" stroke="#0f172a" stroke-width="4"/>
            <rect x="56" y="42" width="68" height="16" rx="8" fill="#38bdf8" stroke="#0f172a" stroke-width="3.5"/>
            <rect x="64" y="46" width="22" height="5" rx="2.5" fill="#e0f2fe"/>
            ${isPanic ? `
                <circle cx="74" cy="80" r="8" fill="#fff" stroke="#0f172a" stroke-width="3"/>
                <circle cx="74" cy="80" r="2.5" fill="#0f172a"/>
                <circle cx="106" cy="80" r="8" fill="#fff" stroke="#0f172a" stroke-width="3"/>
                <circle cx="106" cy="80" r="2.5" fill="#0f172a"/>
                <ellipse cx="90" cy="102" rx="12" ry="9" fill="#ef4444" stroke="#0f172a" stroke-width="3"/>
                <path d="M126 60 Q135 72 126 80 Q118 72 126 60 Z" fill="#38bdf8" stroke="#0f172a" stroke-width="2.5"/>
            ` : `
                <path d="M64 80 Q74 68 84 80" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
                <path d="M96 80 Q106 68 116 80" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>
                <path d="M72 95 Q90 115 108 95 Z" fill="#ef4444" stroke="#0f172a" stroke-width="3.5"/>
                <circle cx="62" cy="92" r="6" fill="#fb7185" opacity="0.65"/>
                <circle cx="118" cy="92" r="6" fill="#fb7185" opacity="0.65"/>
            `}
        </svg>`;
    }
    // デフォルト（guide：進行・決算・案内担当 AKARI）
    return `
    <div class="w-full h-full flex items-end justify-center">
        <img src="AKARI.jpg" alt="" class="w-full h-full max-w-[168px] max-h-[168px] object-cover object-top rounded-full border-4 border-amber-300 bg-slate-950 shadow-[0_6px_18px_rgba(251,191,36,0.75)]" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='block';" />
        <div style="display:none;" class="w-full h-full">
            <svg viewBox="0 0 180 180" class="w-full h-full drop-shadow-[0_6px_16px_rgba(251,191,36,0.65)]">
                <path d="M24 176 C22 140 34 118 52 114 L60 176 Z" fill="#27272a" stroke="#0f172a" stroke-width="4" stroke-linejoin="round"/>
                <path d="M40 76 C36 30 62 12 90 12 C118 12 144 30 140 76 C142 104 134 118 124 122 L56 122 C46 118 38 104 40 76 Z" fill="#2b2e3b" stroke="#0f172a" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M48 118 Q90 106 132 118 L138 134 Q90 124 42 134 Z" fill="#555b3c" stroke="#0f172a" stroke-width="4" stroke-linejoin="round"/>
                <path d="M36 176 C40 132 56 118 90 118 C124 118 140 132 144 176 Z" fill="#6b704b" stroke="#0f172a" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M68 118 L112 118 L110 176 L70 176 Z" fill="#f5efe6" stroke="#0f172a" stroke-width="3.5"/>
                <path d="M74 122 Q90 130 106 122" fill="none" stroke="#d6cec2" stroke-width="3" stroke-linecap="round"/>
                <path d="M84 134 Q90 142 84 150 Q90 158 84 166" fill="none" stroke="#d6cec2" stroke-width="2.5" stroke-linecap="round"/>
                <path d="M96 134 Q90 142 96 150 Q90 158 96 166" fill="none" stroke="#d6cec2" stroke-width="2.5" stroke-linecap="round"/>
                <path d="M68 120 L65 176" fill="none" stroke="#454a30" stroke-width="3"/>
                <path d="M112 120 L115 176" fill="none" stroke="#454a30" stroke-width="3"/>
                <path d="M53 121 L47 166" fill="none" stroke="#18181b" stroke-width="9" stroke-linecap="round"/>
                <rect x="44" y="142" width="11" height="7" rx="1.5" fill="#52525b" stroke="#0f172a" stroke-width="1.8"/>
                <polygon points="94,136 132,142 125,176 88,176" fill="#94a3b8" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>
                <polygon points="98,139 135,145 129,176 92,176" fill="#f8fafc" stroke="#0f172a" stroke-width="3" stroke-linejoin="round"/>
                <ellipse cx="94" cy="158" rx="9" ry="7" fill="#fde2cc" stroke="#0f172a" stroke-width="2.8"/>
                <path d="M56 154 L86 156 L86 169 L56 168 Z" fill="#6b704b" stroke="#0f172a" stroke-width="3.5" stroke-linejoin="round"/>
                <rect x="81" y="154" width="7" height="14" rx="2" fill="#f5efe6" stroke="#0f172a" stroke-width="2.2"/>
                <rect x="81" y="106" width="18" height="16" rx="6" fill="#fbd7bd" stroke="#0f172a" stroke-width="3"/>
                <ellipse cx="126" cy="84" rx="6" ry="9" fill="#fde2cc" stroke="#0f172a" stroke-width="3"/>
                <path d="M54 74 C54 46 126 46 126 74 C126 102 108 114 90 114 C72 114 54 102 54 74 Z" fill="#fde2cc" stroke="#0f172a" stroke-width="4"/>
                <ellipse cx="70" cy="93" rx="10" ry="5.5" fill="#fb7185" opacity="0.45"/>
                <ellipse cx="110" cy="93" rx="10" ry="5.5" fill="#fb7185" opacity="0.45"/>
                <ellipse cx="73" cy="83" rx="8.5" ry="7.5" fill="#ffffff" stroke="#0f172a" stroke-width="2.2"/>
                <circle cx="74" cy="83.5" r="5.5" fill="#6d4c3d"/>
                <circle cx="74" cy="84" r="2.8" fill="#291810"/>
                <circle cx="71.5" cy="81" r="2" fill="#ffffff"/>
                <path d="M64 78 Q73 73 82 78" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round"/>
                <ellipse cx="107" cy="83" rx="8.5" ry="7.5" fill="#ffffff" stroke="#0f172a" stroke-width="2.2"/>
                <circle cx="106" cy="83.5" r="5.5" fill="#6d4c3d"/>
                <circle cx="106" cy="84" r="2.8" fill="#291810"/>
                <circle cx="103.5" cy="81" r="2" fill="#ffffff"/>
                <path d="M98 78 Q107 73 116 78" fill="none" stroke="#0f172a" stroke-width="3.2" stroke-linecap="round"/>
                <path d="M63 70 Q72 67 80 70" fill="none" stroke="#2b2e3b" stroke-width="2.5" stroke-linecap="round"/>
                <path d="M100 70 Q108 67 117 70" fill="none" stroke="#2b2e3b" stroke-width="2.5" stroke-linecap="round"/>
                <path d="M84 100 Q90 104 96 100" fill="none" stroke="#881337" stroke-width="2.6" stroke-linecap="round"/>
                <circle cx="73" cy="84" r="13.5" fill="rgba(255,255,255,0.14)" stroke="#1e293b" stroke-width="3.8"/>
                <circle cx="107" cy="84" r="13.5" fill="rgba(255,255,255,0.14)" stroke="#1e293b" stroke-width="3.8"/>
                <path d="M86.5 83 Q90 80 93.5 83" fill="none" stroke="#1e293b" stroke-width="3.5" stroke-linecap="round"/>
                <line x1="56" y1="81" x2="60" y2="82" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/>
                <line x1="120" y1="82" x2="125" y2="80" stroke="#1e293b" stroke-width="3.2" stroke-linecap="round"/>
                <path d="M46 66 C48 30 72 18 90 18 C114 18 134 34 134 70 C128 56 122 52 114 58 C108 50 96 58 84 64 C74 58 64 62 56 72 C52 68 48 68 46 66 Z" fill="#2b2e3b" stroke="#0f172a" stroke-width="4" stroke-linejoin="round"/>
                <path d="M62 34 Q78 24 102 28" fill="none" stroke="#64748b" stroke-width="4" stroke-linecap="round" opacity="0.65"/>
                <path d="M46 62 Q43 86 52 108" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
                <path d="M134 64 Q138 88 128 110" fill="none" stroke="#0f172a" stroke-width="4" stroke-linecap="round"/>
            </svg>
        </div>
    </div>`;
}

/**
 * ==========================================
 * 4. 立体キューブ型サイコロSVG生成（黒に赤字・1〜10対応）
 * ==========================================
 */
function getDiceSVG(value, { size = 104, rolling = false, tilt = 0, bounceY = 0, uid = '0' } = {}) {
    const valStr = String(value);
    const isTwoDigit = valStr.length >= 2;
    const fontSize = isTwoDigit ? 40 : 48;
    const isMax = Number(value) === 10 && !rolling;
    const rimColor = isMax ? '#f87171' : '#dc2626';
    const textFill = isMax ? '#ff2e4c' : '#ef4444';
    const glowCss = rolling
        ? 'drop-shadow(0 6px 10px rgba(0,0,0,0.85))'
        : (isMax
            ? 'drop-shadow(0 0 18px rgba(239,68,68,0.95)) drop-shadow(0 6px 12px rgba(0,0,0,0.9))'
            : 'drop-shadow(0 0 10px rgba(220,38,38,0.55)) drop-shadow(0 6px 12px rgba(0,0,0,0.85))');

    return `
    <div style="width:${size}px;height:${size}px;transform:translateY(${bounceY}px) rotate(${tilt}deg);transition:transform 65ms ease-out;filter:${glowCss};" class="inline-flex items-center justify-center shrink-0 select-none">
        <svg viewBox="0 0 120 120" class="w-full h-full overflow-visible">
            <defs>
                <linearGradient id="diceTop_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#3f3f46"/>
                    <stop offset="100%" stop-color="#18181b"/>
                </linearGradient>
                <linearGradient id="diceSide_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#18181b"/>
                    <stop offset="100%" stop-color="#050507"/>
                </linearGradient>
                <linearGradient id="diceFace_${uid}" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#27272a"/>
                    <stop offset="45%" stop-color="#111115"/>
                    <stop offset="100%" stop-color="#050507"/>
                </linearGradient>
                <radialGradient id="diceInner_${uid}" cx="35%" cy="28%" r="72%">
                    <stop offset="0%" stop-color="#ffffff" stop-opacity="0.14"/>
                    <stop offset="55%" stop-color="#ffffff" stop-opacity="0.02"/>
                    <stop offset="100%" stop-color="#000000" stop-opacity="0.35"/>
                </radialGradient>
            </defs>

            <path d="M18 26 L34 10 Q38 6 44 6 L100 6 Q108 6 110 12 L94 28 Z"
                  fill="url(#diceTop_${uid})" stroke="#09090b" stroke-width="2.5" stroke-linejoin="round"/>
            <path d="M94 28 L110 12 Q114 16 114 22 L114 82 Q114 88 110 92 L94 108 Z"
                  fill="url(#diceSide_${uid})" stroke="#09090b" stroke-width="2.5" stroke-linejoin="round"/>
            <path d="M22 25 L36 11 Q39 8 44 8 L99 8" fill="none" stroke="#71717a" stroke-width="1.6" stroke-linecap="round" opacity="0.65"/>

            <rect x="8" y="24" width="88" height="88" rx="16"
                  fill="url(#diceFace_${uid})" stroke="${rimColor}" stroke-width="3.2"/>
            <rect x="11" y="27" width="82" height="82" rx="13"
                  fill="url(#diceInner_${uid})" stroke="#27272a" stroke-width="1.2"/>
            <path d="M20 33 Q40 30 62 31" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0.22"/>

            <text x="52" y="72" text-anchor="middle" dominant-baseline="central"
                  fill="#000000" opacity="0.7"
                  font-family="'Orbitron', 'M PLUS Rounded 1c', sans-serif"
                  font-weight="900" font-size="${fontSize}" dx="2" dy="3">${valStr}</text>
            <text x="52" y="72" text-anchor="middle" dominant-baseline="central"
                  fill="${textFill}" stroke="#fecaca" stroke-width="0.9" paint-order="stroke"
                  font-family="'Orbitron', 'M PLUS Rounded 1c', sans-serif"
                  font-weight="900" font-size="${fontSize}">${valStr}</text>
        </svg>
    </div>`;
}
