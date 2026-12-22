'use strict';

/**
 * ==========================================
 * オーディオエンジン（SFアンビエントBGM ＋ 柔らかSF効果音）
 * ==========================================
 */
let audioCtx = null;
let bgmMasterGain = null;
let seMasterGain = null;
let ambientBus = null;
let seBus = null;
let ambientDelay = null;
let bgmEnabled = true;
let seEnabled = true;

let bgmPadTimer = null;
let bgmBellTimer = null;
let chordIndex = 0;

// 浮遊感のあるアンビエント・コード進行（MIDIノート番号）
// Cmaj9 -> Am9 -> Fmaj9 -> Em7 -> Dm9 -> G6sus4
const AMBIENT_CHORDS = [
    { root: 48, notes: [60, 64, 67, 71, 74] }, // Cmaj9
    { root: 45, notes: [57, 60, 64, 67, 71] }, // Am9
    { root: 41, notes: [53, 57, 60, 64, 67] }, // Fmaj9
    { root: 40, notes: [52, 55, 59, 62, 67] }, // Em7
    { root: 50, notes: [53, 57, 60, 64, 69] }, // Dm9
    { root: 43, notes: [55, 60, 62, 64, 69] }  // G6sus4
];

// BGM・SE共通の心地よいペンタトニック／メジャースケール
const AMBIENT_BELL_NOTES = [72, 74, 76, 79, 81, 83, 84, 86, 88];
const SE_SCALE_NOTES = [60, 62, 64, 67, 69, 72, 74, 76, 79];

function ensureAudio() {
    try {
        if (!audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return null;
            audioCtx = new Ctx();

            // BGMマスター音量（game.js側のトグル基準値 0.16 に合わせる）
            bgmMasterGain = audioCtx.createGain();
            bgmMasterGain.gain.value = bgmEnabled ? 0.16 : 0.0;
            bgmMasterGain.connect(audioCtx.destination);

            // アンビエント用空間エフェクト（ローパス＋柔らかディレイ）
            ambientBus = audioCtx.createGain();
            ambientBus.gain.value = 1.0;

            const masterFilter = audioCtx.createBiquadFilter();
            masterFilter.type = 'lowpass';
            masterFilter.frequency.value = 1900;
            masterFilter.Q.value = 0.7;

            ambientDelay = audioCtx.createDelay(2.0);
            ambientDelay.delayTime.value = 0.55;

            const delayFeedback = audioCtx.createGain();
            delayFeedback.gain.value = 0.42;

            const delayFilter = audioCtx.createBiquadFilter();
            delayFilter.type = 'lowpass';
            delayFilter.frequency.value = 1100;

            const wetGain = audioCtx.createGain();
            wetGain.gain.value = 0.45;

            // BGMドライ音（直接音）
            ambientBus.connect(masterFilter);
            masterFilter.connect(bgmMasterGain);

            // BGMウェット音（空間エコー）
            ambientBus.connect(ambientDelay);
            ambientDelay.connect(delayFilter);
            delayFilter.connect(delayFeedback);
            delayFeedback.connect(ambientDelay);
            delayFilter.connect(wetGain);
            wetGain.connect(bgmMasterGain);

            // SEマスター音量（game.js側のトグル基準値 0.28 に合わせる）
            seMasterGain = audioCtx.createGain();
            seMasterGain.gain.value = seEnabled ? 0.28 : 0.0;
            seMasterGain.connect(audioCtx.destination);

            // SE用ソフトバス（高域の角を丸めるローパス＋うっすら空間エコー）
            seBus = audioCtx.createGain();
            seBus.gain.value = 1.0;

            const seFilter = audioCtx.createBiquadFilter();
            seFilter.type = 'lowpass';
            seFilter.frequency.value = 3200;
            seFilter.Q.value = 0.6;

            const seDelay = audioCtx.createDelay(1.0);
            seDelay.delayTime.value = 0.22;

            const seDelayFb = audioCtx.createGain();
            seDelayFb.gain.value = 0.24;

            const seWet = audioCtx.createGain();
            seWet.gain.value = 0.25;

            seBus.connect(seFilter);
            seFilter.connect(seMasterGain);

            seBus.connect(seDelay);
            seDelay.connect(seDelayFb);
            seDelayFb.connect(seDelay);
            seDelay.connect(seWet);
            seWet.connect(seMasterGain);
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    } catch (e) {
        return null;
    }
}

function midiToFreq(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
}

// ゆっくり広がるパッド和音を1回分鳴らす
function playAmbientPad(chord) {
    if (!audioCtx || !ambientBus || !bgmEnabled) return;
    const now = audioCtx.currentTime;
    const attack = 2.6;
    const hold = 3.2;
    const release = 3.8;
    const totalDur = attack + hold + release;

    // 1. 深いサブベース（ルート音）
    {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToFreq(chord.root), now);

        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.32, now + attack);
        g.gain.setValueAtTime(0.32, now + attack + hold);
        g.gain.exponentialRampToValueAtTime(0.0001, now + totalDur);

        osc.connect(g);
        g.connect(ambientBus);
        osc.start(now);
        osc.stop(now + totalDur + 0.1);
    }

    // 2. 音数を絞った3音ボイシング
    const pickIndices = [0, 1, 3];
    if (Math.random() < 0.5) pickIndices[2] = 4;

    pickIndices.forEach((idx, i) => {
        const note = chord.notes[idx % chord.notes.length];
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();

        osc.type = (i === 0) ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(midiToFreq(note), now);
        osc.detune.setValueAtTime((i - 1) * 4.5, now);

        const peak = (osc.type === 'triangle') ? 0.11 : 0.16;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(peak, now + attack + i * 0.25);
        g.gain.setValueAtTime(peak, now + attack + hold);
        g.gain.exponentialRampToValueAtTime(0.0001, now + totalDur);

        osc.connect(g);
        g.connect(ambientBus);
        osc.start(now);
        osc.stop(now + totalDur + 0.1);
    });
}

// 余白にポツンと響くクリスタル・ベル音
function playAmbientBell() {
    if (!audioCtx || !ambientBus || !bgmEnabled) return;
    if (Math.random() < 0.35) return;

    const now = audioCtx.currentTime;
    const note = AMBIENT_BELL_NOTES[Math.floor(Math.random() * AMBIENT_BELL_NOTES.length)];
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(midiToFreq(note), now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);

    osc.connect(g);
    g.connect(ambientBus);
    osc.start(now);
    osc.stop(now + 2.9);
}

function scheduleNextBell() {
    if (!bgmPadTimer) return;
    const delayMs = 2400 + Math.random() * 2800;
    bgmBellTimer = setTimeout(() => {
        if (audioCtx && audioCtx.state === 'running' && bgmEnabled) {
            playAmbientBell();
        }
        scheduleNextBell();
    }, delayMs);
}

function startBGM() {
    const ctx = ensureAudio();
    if (!ctx) return;
    if (bgmPadTimer) return;

    playAmbientPad(AMBIENT_CHORDS[chordIndex]);
    chordIndex = (chordIndex + 1) % AMBIENT_CHORDS.length;

    bgmPadTimer = setInterval(() => {
        if (!audioCtx || audioCtx.state !== 'running') return;
        if (bgmEnabled) {
            playAmbientPad(AMBIENT_CHORDS[chordIndex]);
            chordIndex = (chordIndex + 1) % AMBIENT_CHORDS.length;
        }
    }, 6400);

    scheduleNextBell();
}

function stopBGM() {
    if (bgmPadTimer) {
        clearInterval(bgmPadTimer);
        bgmPadTimer = null;
    }
    if (bgmBellTimer) {
        clearTimeout(bgmBellTimer);
        bgmBellTimer = null;
    }
}

function duckBGM(ms = 1400) {
    if (!audioCtx || !bgmMasterGain || !bgmEnabled) return;
    const now = audioCtx.currentTime;
    bgmMasterGain.gain.cancelScheduledValues(now);
    bgmMasterGain.gain.setTargetAtTime(0.05, now, 0.08);
    bgmMasterGain.gain.setTargetAtTime(0.16, now + ms / 1000, 0.35);
}

// 柔らかいアタックと減衰を持つSFトーン再生ヘルパー
function playSoftTone(freq, dur, type = 'sine', vol = 0.22, delay = 0, attack = 0.012, endFreq = null) {
    if (!seEnabled) return;
    const ctx = ensureAudio();
    if (!ctx || !seBus) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(g);
    g.connect(seBus);
    osc.start(t);
    osc.stop(t + dur + 0.04);
}

// アンビエントBGMに馴染む柔らかSF効果音セット
const sfx = {
    // ホログラムのガラスを軽くタップする音
    click() {
        playSoftTone(784, 0.075, 'sine', 0.16, 0, 0.006, 988);
    },
    // マス移動：音階に沿った軽やかなパルス
    step() {
        const note = SE_SCALE_NOTES[Math.floor(Math.random() * 5) + 2];
        playSoftTone(midiToFreq(note), 0.085, 'sine', 0.14, 0, 0.008);
    },
    // サイコロ回転：柔らかなクリスタル・ルーレット音
    dice() {
        const note = SE_SCALE_NOTES[Math.floor(Math.random() * SE_SCALE_NOTES.length)];
        playSoftTone(midiToFreq(note), 0.065, 'triangle', 0.12, 0, 0.006);
    },
    // プラス駅・物件購入：透明感のある2音チャイム
    coin() {
        playSoftTone(midiToFreq(76), 0.24, 'sine', 0.18, 0, 0.01);
        playSoftTone(midiToFreq(83), 0.36, 'sine', 0.20, 0.08, 0.01);
        playSoftTone(midiToFreq(88), 0.42, 'triangle', 0.07, 0.08, 0.015);
    },
    // マイナス駅・不発：角のない柔らかい下降トーン
    bad() {
        playSoftTone(midiToFreq(57), 0.26, 'triangle', 0.18, 0, 0.015, midiToFreq(53));
        playSoftTone(midiToFreq(52), 0.38, 'sine', 0.20, 0.14, 0.02, midiToFreq(47));
    },
    // 移動カード・ワープ発動：滑らかなSF加速スイープ
    boost() {
        playSoftTone(240, 0.45, 'triangle', 0.16, 0, 0.04, 880);
        playSoftTone(480, 0.50, 'sine', 0.14, 0.05, 0.05, 1320);
    },
    // 国際線フライト離陸：空間を滑空する柔らかな和音上昇
    flight() {
        duckBGM(1600);
        playSoftTone(midiToFreq(55), 0.65, 'sine', 0.18, 0, 0.08, midiToFreq(60));
        playSoftTone(midiToFreq(64), 0.70, 'triangle', 0.12, 0.12, 0.08, midiToFreq(72));
        playSoftTone(midiToFreq(71), 0.85, 'sine', 0.15, 0.24, 0.08, midiToFreq(79));
    },
    // 目的地到着・独占・決算：透き通るSFクリスタル・ファンファーレ（Cmaj9）
    fanfare() {
        duckBGM(1800);
        const notes = [60, 64, 67, 71, 74, 79];
        notes.forEach((m, i) => {
            const isLast = (i === notes.length - 1);
            playSoftTone(midiToFreq(m), isLast ? 0.95 : 0.35, 'sine', isLast ? 0.22 : 0.17, i * 0.09, 0.012);
            playSoftTone(midiToFreq(m + 12), isLast ? 0.85 : 0.25, 'triangle', 0.06, i * 0.09, 0.015);
        });
    },
    // ボンビー・大魔王襲来：深みのある不穏な低音パルス
    danger() {
        duckBGM(1800);
        const notes = [45, 44, 42, 38];
        notes.forEach((m, i) => {
            playSoftTone(midiToFreq(m), 0.36, 'triangle', 0.24, i * 0.14, 0.02, midiToFreq(m - 1));
            playSoftTone(midiToFreq(m - 12), 0.42, 'sine', 0.26, i * 0.14, 0.02);
        });
    }
};