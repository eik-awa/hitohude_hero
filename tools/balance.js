// ステージの難易度を、シミュレーションの統計から割り出す。
//   node tools/balance.js calibrate [回数] [1ステージの挑戦数] [調整幅] … 敵の表を調整し、星の基準を割り出して balance.js に書き、レポートも作る
//   node tools/balance.js stars [1ステージの挑戦数]                    … 星の基準ターンだけ割り出し直す
//   node tools/balance.js report [1ステージの挑戦数]                   … 今の balance.js のままレポートだけ作り直す
//   node tools/balance.js rescue                                       … ほとんど勝てないステージだけ敵を弱め、星とレポートを作り直す
//   node tools/balance.js reseed [ステージ番号…]                       … 1本の線で倒し切れる・星3が短すぎる盤面を引き直し、星とレポートを作り直す
//   node tools/balance.js tighten [ステージ番号…]                      … 星3を「特定の道すじでしか届かない」くらいに。すなおな盤面を選び直す
//   node tools/balance.js verify                                       … 全ステージがクリアできるか確かめ、できない盤面は引き直す(NO_FIX=1 で確かめるだけ)
// 難しさは環境変数 DIFF で選ぶ(なし = ふつう / DIFF=hard = むずかしい)。レポートは docs/balance_report.md(ふつう)/ balance_report_hard.md
// FREEZE=1 を付けると、敵のHPとボスのHPを動かさず攻撃だけを合わせる(HPと攻撃を同時に動かすと行ったり来たりするときの仕上げに)
//
// ステージは1つで完結し、勇者は育たない(強さはステージごとの kit)。盤面はステージごとに毎回同じ。
// 同じステージを、迷い方(どの線を選ぶか)だけ変えて何度も挑戦させ、次の数字に合わせる。ふつうの人(casual)の遊び方が基準:
//   1. 倒すペース: 階段が出るまで1ターンに CURVE.kpt 体倒せる(敵のHPで合わせる)
//   2. ボス: ふつうの一筆で CURVE.bossStrokes 回(ボスのHPで合わせる)。ルールでも1ターンに最大HPの4割までしか削れない
//   3. 緊張感: 1回の挑戦で死ぬ率を、ふつうのステージは CURVE.death(章の [1ステージ目, 9ステージ目])、ボスは CURVE.bossDeath に合わせる。
//      敵の攻撃(atkF)とボスのステージの攻撃(bossAtk)で合わせる。合わせ方(method)は
//        chapter … 章ごとに死ぬ率をまとめて比べ、章の中の傾きは被ダメージの比 SAW.taken で決める(死ぬ率が低く、1ステージでは数が足りないとき)
//        floor   … ステージごとに死ぬ率を比べる(死ぬ率が高く、1ステージでも数が足りるとき)
//   4. 星: クリアしたターン数で決まる。星3 = 自動プレイが見つけたいちばん短いターン数(工夫しないと届かない)、
//      星2 = ふつうの人のクリアの中央値。星1 = クリア
// 表は章ごとに [1ステージ目, 9ステージ目] の2つの値で、間は直線でつなぐ(rules.js の table)。敵の攻撃だけはステージごと(atkF)。
// ルール側の難しさごとの設定は rules.js の DIFFS。
'use strict';
const fs = require('fs'), path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const ROOT = path.resolve(__dirname, '..');
const RULES = path.join(ROOT, 'hitohude-hero/hitohude-hero/rules.js');
const OUT_JS = path.join(ROOT, 'hitohude-hero/hitohude-hero/balance.js');
const DOCS = path.join(ROOT, 'docs');

const MODE = process.env.DIFF === 'hard' ? 'hard' : 'normal';
const FREEZE = !!process.env.FREEZE;
// 難しさごと・章ごとの目標(左から第1章〜第10章)。細かく直してよい
const CURVES = {
  normal: { // ふつう: 序盤はほぼ負けず、深くなるほど負ける。終盤のボスは何度か挑んでやっと倒す
    method: 'chapter', deathPrior: 150, bossPrior: 30,
    kpt:   [1.2, 1.17, 1.13, 1.1, 1.07, 1.03, 1.0, 0.97, 0.93, 0.9],                      // 階段が出るまで1ターンに倒せる数
    // ふつうのステージを1回挑戦して死ぬ率。章ごとに [1ステージ目, 9ステージ目](method: chapter では章の平均を合わせる)
    death: [[0.002, 0.002], [0.004, 0.004], [0.008, 0.008], [0.015, 0.015], [0.023, 0.023], [0.036, 0.036], [0.05, 0.05], [0.069, 0.069], [0.096, 0.096], [0.122, 0.122]],
    bossDeath: [0.01, 0.02, 0.05, 0.09, 0.13, 0.2, 0.27, 0.35, 0.45, 0.61],               // ボスのステージを1回挑戦して死ぬ率
    bossStrokes: [4, 4, 4, 4, 4, 5, 5, 5, 5, 5],                                          // ボスを倒すのに要る一筆の数(中央値)
  },
  hard: { // むずかしい: ステージ1から3割は負け、ボスは9割負ける
    method: 'floor', deathPrior: 20, bossPrior: 10,
    kpt:   [0.85, 1.17, 1.13, 1.1, 1.07, 1.03, 1.0, 0.97, 0.93, 0.9],                     // 第1章は敵を硬めにして、序盤から油断すると負けるように
    death: [[0.3, 0.55], [0.31, 0.56], [0.32, 0.57], [0.33, 0.58], [0.34, 0.59], [0.35, 0.6], [0.36, 0.61], [0.37, 0.62], [0.38, 0.63], [0.4, 0.65]],
    bossDeath: [0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9, 0.9],
    bossStrokes: [4, 4, 4, 4, 4, 5, 5, 5, 5, 5],
  },
};
const CURVE = CURVES[MODE];
const SAW = { kpt: [1.1, 0.9], taken: [0.8, 1.2] }; // 章の中の波: [1ステージ目, 9ステージ目] の倍率(倒せる数・被ダメージ)
const chapterOf = f => Math.floor((f - 1) / 10);
const TARGET = { kpt: (c, end) => CURVE.kpt[c] * SAW.kpt[end ? 1 : 0], bossStrokes: c => CURVE.bossStrokes[c], oneShotQ: 0.995, oneShotK: 1.2,
  deathFloor: f => { const c = chapterOf(f), i = Math.min(8, (f - 1) % 10); return CURVE.death[c][0] + (CURVE.death[c][1] - CURVE.death[c][0]) * i / 8; }, // ステージごとの目標
  death: c => (CURVE.death[c][0] + CURVE.death[c][1]) / 2, bossDeath: c => CURVE.bossDeath[c],
  deathPrior: CURVE.deathPrior, bossPrior: CURVE.bossPrior }; // 死ぬ率は数が少ないとぶれるので、目標の値で「deathPrior 回ぶん」ならしてから比べる
// 死ぬ率の比べ方: オッズ(死ぬ/生き残る)の比で比べる(9割のような高い率でも効きすぎない)
const oddsGap = (t, est) => (t / (1 - t)) / (Math.max(1e-3, est) / Math.max(1e-3, 1 - est));
const STAGES = [...Array(100)].map((_, i) => i + 1), BOSS_STAGES = STAGES.filter(f => f % 10 === 0);

// 星3の基準を探す強さ(rules.js の minTurnSearch)。広いほど短い手順が見つかる(作業用スレッドでも同じ強さを使うので、ここで決める)
const SEARCH = { beam: 60, branch: 6, width: 16, maxTurns: 40 };
if (!isMainThread) { // ---- 作業用スレッド: 渡されたステージと迷い方の種で遊ばせる ----
  const R = require('./stage_sim');
  const H = R.load(RULES, workerData.bal), M = R.makeSim(H);
  if (workerData.kind === 'search') { // 最短クリアの探索(星3の基準)
    parentPort.postMessage(workerData.jobs.map(no => { const r = H.minTurnSearch(H.newStage(no, workerData.diff), SEARCH); return { no, turns: r ? r.turns : 0 }; }));
    return;
  }
  if (workerData.kind === 'pinch') { // 攻撃の上乗せ(pinch)の候補を測る。盤面の種と倍率ごとに、bal を作り直して遊ばせる
    const out = [];
    for (const j of workerData.jobs) {
      const all = JSON.parse(JSON.stringify(workerData.bal)), b = all[workerData.diff];
      b.seedSalt = (b.seedSalt || Array(100).fill(0)).slice(); b.seedSalt[j.no - 1] = j.salt;
      b.pinch = (b.pinch || Array(100).fill(1)).slice(); b.pinch[j.no - 1] = j.m;
      const H2 = R.load(RULES, all), M2 = R.makeSim(H2), S = H2.newStage(j.no, workerData.diff);
      const first = j.no % 10 === 0 ? 0 : firstStrokeMax(H2, S);
      const r = marginSearch(H2, S);
      const cas = [...Array(j.n)].map((_, i) => M2.playStage(j.no, workerData.diff, 'casual', 4242 + i * 13));
      const K = M2.playStage(j.no, workerData.diff, 'skilled', 1);
      const cl = cas.filter(F => F.cleared).map(F => F.turns).sort((a, b) => a - b);
      // 星3の基準 = 探索と自動プレイのいちばん短いクリア。余裕 = その手数で勝てたもののうち、途中の最小HPがいちばん高いもの
      const wins = cas.concat([K]).filter(F => F.cleared).map(F => ({ turns: F.turns, margin: F.minHp }));
      if (r) wins.push(r);
      const t3 = wins.length ? Math.min(...wins.map(w => w.turns)) : 0, margin = t3 ? Math.max(...wins.filter(w => w.turns === t3).map(w => w.margin)) : NaN;
      out.push(Object.assign({}, j, { first, quota: S.quota, t3, margin, searchT: r ? r.turns : 0,
        death: cas.filter(F => F.died).length / j.n, clear: cl.length / j.n, med: cl.length ? cl[cl.length >> 1] : 0,
        star3: t3 ? cas.filter(F => F.cleared && F.turns <= t3).length / j.n : 0, skilled: K.cleared ? K.turns : 0, skilledHp: K.minHp }));
    }
    parentPort.postMessage(out);
    return;
  }
  parentPort.postMessage(workerData.jobs.map(j => M.playStage(j.no, workerData.diff, j.bot, j.seed)));
  return;
}
// 最短クリアの探索(minTurnSearch と同じ考え方)で、いちばん少ないターン数と、その手数で勝てる道すじのうち「途中の最小HP」がいちばん高いもの(= 余裕)を返す。
// 残す盤面の選び方を2通り(クリアへの近さだけ / HPも重く見る)試して、短いほう・余裕の大きいほうを取る
function marginSearch(H, S0, o) {
  o = Object.assign({}, SEARCH, o || {});
  const clone = X => { const T = JSON.parse(JSON.stringify(X)); T.rules = Object.assign({}, X.rules); return T; };
  let best = null;
  for (const hpW of [0, 400]) {
    const s0 = clone(S0); s0._mh = s0.hero.hp;
    let layer = [s0];
    for (let d = 1; d <= o.maxTurns && layer.length; d++) {
      if (best && d > best.turns) break;
      const next = [], seen = new Set(); let m = -1;
      for (const S of layer) {
        const cands = H.botCandidates(S, o.width, o.branch), route = H.stairsPath(S);
        if (route) cands.unshift(route);
        for (const p of cands) {
          const T = clone(S); for (const _ of H.turn(T, p)) { }
          T._mh = Math.min(S._mh, Math.max(0, T.hero.hp));
          if (T.phase === 'clear') { m = Math.max(m, T._mh / T.hero.maxhp); continue; }
          if (T.phase !== 'play') continue;
          const k = T.hero.x + ',' + T.hero.y + '|' + T.kills + '|' + T.hero.hp + '|' + T.hero.guard + '|' + (T.hero.charge || 0) + '|' + JSON.stringify(T.grid);
          if (seen.has(k)) continue; seen.add(k);
          next.push({ T, v: H.progressOf(T) + hpW * T._mh / T.hero.maxhp });
        }
      }
      if (m >= 0) { if (!best || d < best.turns || m > best.margin) best = { turns: d, margin: m }; break; }
      next.sort((a, b) => b.v - a.v); layer = next.slice(0, o.beam).map(x => x.T);
    }
  }
  return best;
}

const NW = Math.max(2, require('os').cpus().length - 1);
function searchStages(bal, stages = STAGES) { // ステージごとの最短クリアのターン数(見つからなければ 0)
  const chunks = [...Array(NW)].map(() => []); stages.forEach((no, i) => chunks[i % NW].push(no));
  const all = withMode(bal);
  return Promise.all(chunks.filter(c => c.length).map(js => new Promise((res, rej) => {
    const w = new Worker(__filename, { workerData: { bal: all, diff: MODE, jobs: js, kind: 'search' } });
    w.on('message', res); w.on('error', rej);
  }))).then(a => { const by = {}; for (const r of a.flat()) by[r.no] = r.turns; return by; });
}
let FULL = null; // balance.js の全体(難しさごと)。調整はこのうち MODE の表だけを動かす
const withMode = bal => Object.assign({}, FULL || {}, { [MODE]: bal });
// 各ステージを n 回ずつ遊ばせる。結果はステージごとの配列
function runStages(bal, bot, n, seed0, stages = STAGES) {
  const jobs = [];
  for (const no of stages) for (let i = 0; i < n; i++) jobs.push({ no, bot, seed: seed0 + no * 1009 + i });
  const chunks = [...Array(NW)].map(() => []);
  jobs.forEach((j, i) => chunks[i % NW].push(j));
  const all = withMode(bal);
  return Promise.all(chunks.filter(c => c.length).map(js => new Promise((res, rej) => {
    const w = new Worker(__filename, { workerData: { bal: all, diff: MODE, jobs: js } });
    w.on('message', res); w.on('error', rej);
  }))).then(a => { const by = {}; for (const F of a.flat()) (by[F.no] = by[F.no] || []).push(F); return by; });
}

// ---- 統計の道具 ----
function wquantile(samples, q) { // samples: [value, weight]
  if (!samples.length) return NaN;
  const s = samples.slice().sort((a, b) => a[0] - b[0]);
  const tot = s.reduce((a, x) => a + x[1], 0); let acc = 0;
  for (const [v, w] of s) { acc += w; if (acc >= q * tot) return v; }
  return s[s.length - 1][0];
}
const quantile = (a, q) => wquantile(a.map(v => [v, 1]), q);
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
const r2 = x => Math.round(x * 100) / 100;
// ステージ f が表のどの値に効くか。表は章ごとの [1ステージ目, 9ステージ目] で、i 番目の値は 章 floor(i/2) の 始め(偶数)/終わり(奇数)
function anchorsOf(f) {
  const c = chapterOf(f), t = Math.min(8, (f - 1) % 10) / 8;
  return t ? [[2 * c, 1 - t], [2 * c + 1, t]] : [[2 * c, 1]];
}
const flat = arr => arr.flat();
const pairs = a => [...Array(10)].map((_, c) => [a[2 * c], a[2 * c + 1]]);
function table(arr, f) { const [a, b] = arr[chapterOf(f)], i = Math.min(8, (f - 1) % 10); return a + (b - a) * i / 8; }

function measure(by) {
  const A = [...Array(20)].map(() => ({ taken: [], qk: 0, qt: 0 }));
  const boss = [...Array(10)].map(() => ({ dmg: [], strokes: [], tries: 0, died: 0, cleared: 0 }));
  const ch = [...Array(10)].map(() => ({ tries: 0, died: 0 }));
  const st = [...Array(100)].map(() => ({ tries: 0, died: 0 }));
  for (const no of STAGES) for (const F of by[no] || []) {
    st[no - 1].tries++; if (F.died) st[no - 1].died++;
    if (F.boss) {
      const b = boss[chapterOf(no)];
      b.tries++; if (F.died) b.died++; if (F.cleared) { b.cleared++; b.strokes.push(F.bossStrokes); }
      for (const d of F.bossDmg) if (d > 0) b.dmg.push(d);
      continue;
    }
    ch[chapterOf(no)].tries++; if (F.died) ch[chapterOf(no)].died++;
    for (const [i, w] of anchorsOf(no)) {
      if (F.qTurns && no > 1) { A[i].qk += F.qKills * w; A[i].qt += F.qTurns * w; } // ステージ1は導入なので、倒すペースの目標から外す
      A[i].taken.push([F.taken / F.maxhp, w]);
    }
  }
  const wmean = s => { let a = 0, b = 0; for (const [v, w] of s) { a += v * w; b += w; } return b ? a / b : NaN; };
  return {
    anchors: A.map(a => ({ kpt: a.qk / a.qt, taken: wmean(a.taken) })), chapters: ch, stages: st,
    boss: boss.map(b => ({ tries: b.tries, died: b.died, cleared: b.cleared, med: quantile(b.dmg, 0.5), p98: quantile(b.dmg, TARGET.oneShotQ), strokes: quantile(b.strokes, 0.5) })),
  };
}

async function calibrate() {
  let bal = loadBal();
  const iters = +process.argv[3] || 14, N = +process.argv[4] || 40;
  for (let it = 1; it <= iters; it++) {
    const d0 = +process.argv[5] || 0.7, damp = it <= 4 ? d0 : it <= 9 ? Math.min(d0, 0.5) : 0.3;
    // ボスのステージは盤面が1つしかなく、攻撃の少しの差で勝ち負けが大きく変わるので、多めに挑戦させる
    // 攻撃の上乗せ(pinch。章の6〜10ステージ目のぎりぎりの星3)は外して測る(章ごとの死ぬ率の土台を合わせ、pinch はその上に乗せる)
    const flatBal = Object.assign({}, bal, { pinch: undefined });
    const by = await runStages(flatBal, 'casual', N, 100000 * it), byBoss = await runStages(flatBal, 'casual', N * 3, 100000 * it + 50000, BOSS_STAGES);
    for (const no of BOSS_STAGES) by[no] = (by[no] || []).concat(byBoss[no] || []);
    const m = measure(by);
    const hp = flat(bal.hp), bm = bal.boss.slice();
    // 倒すペースが目標より速ければ敵のHPを上げ、遅ければ下げる(攻撃の調整とぶつからないよう半分の歩幅)
    if (!FREEZE) for (let i = 0; i < 20; i++) {
      const a = m.anchors[i];
      if (isFinite(a.kpt)) hp[i] *= Math.pow(Math.min(1.5, Math.max(0.7, a.kpt / TARGET.kpt(Math.floor(i / 2), i % 2))), damp / 2);
    }
    // 敵の攻撃(ステージごと)。死ぬ率が目標より低ければ上げ、高ければ下げる
    const atkF = bal.atkF.slice();
    if (CURVE.method === 'chapter') for (let c = 0; c < 10; c++) {
      const C = m.chapters[c], t = TARGET.death(c), K = TARGET.deathPrior;
      if (C.tries < 30) continue;
      const est = (C.died + K * t) / (C.tries + K), level = Math.min(1.5, Math.max(0.75, Math.pow(t / Math.max(1e-4, est), 0.5)));
      // 章の中の傾き: 1ステージ目と9ステージ目の被ダメージの比を SAW.taken の比へ(章全体の高さは変えない)
      const s0 = m.anchors[2 * c], s1 = m.anchors[2 * c + 1];
      const r0 = isFinite(s0.taken) ? SAW.taken[0] / Math.max(0.02, s0.taken) : 1, r1 = isFinite(s1.taken) ? SAW.taken[1] / Math.max(0.02, s1.taken) : 1, g = Math.sqrt(r0 * r1);
      const sh0 = Math.min(1.2, Math.max(0.83, r0 / g)), sh1 = Math.min(1.2, Math.max(0.83, r1 / g));
      for (let i = 0; i < 9; i++) atkF[10 * c + i] *= Math.pow(level * Math.pow(sh0, 1 - i / 8) * Math.pow(sh1, i / 8), damp);
    }
    else for (const f of STAGES) {
      if (f % 10 === 0) continue; // ボスのステージは 9ステージ目の値 × bossAtk
      const a = m.stages[f - 1], t = TARGET.deathFloor(f), K = TARGET.deathPrior;
      if (a.tries < 15) continue;
      const est = (a.died + K * t) / (a.tries + K), raw = a.died / a.tries;
      // 死ぬ率は攻撃に敏感なので小さな歩幅で。ただし、ほぼ必ず負ける/ほぼ負けないステージは大きく動かす(勝てない盤面を残さない)
      const lo = raw >= 0.95 ? 0.6 : 0.85, hi = raw <= 0.03 ? 1.4 : 1.2;
      atkF[f - 1] *= Math.pow(Math.min(hi, Math.max(lo, Math.pow(oddsGap(t, est), 0.2))), raw >= 0.95 || raw <= 0.03 ? Math.max(damp, 0.7) : damp);
    }
    for (let f = 10; f <= 100; f += 10) atkF[f - 1] = atkF[f - 2];
    const atk = [...Array(10)].flatMap((_, c) => [atkF[10 * c], atkF[10 * c + 8]]); // 2点の表(画面の表示用)もそろえる
    hp[0] = Math.max(1, hp[0]); // ステージ1の最初のスライムは rules.js で HP3 に固定(用意した最初の一手で必ず倒せる)
    if (MODE === 'normal') { hp[0] = 1; atkF[0] = 1; atk[0] = 1; } // ふつうのステージ1は導入。最初のスライムは HP3・攻撃1 のまま
    for (let i = 1; i < 20; i += 2) hp[i] = Math.max(hp[i], hp[i - 1]); // 章の中でHPは下がらない
    // ボスのステージの攻撃: ボスで死ぬ率を目標へ
    const bA = bal.bossAtk.slice();
    for (let c = 0; c < 10; c++) {
      const b = m.boss[c], t = TARGET.bossDeath(c), K = TARGET.bossPrior;
      if (b.tries < 10) continue;
      const est = (b.died + K * t) / (b.tries + K);
      bA[c] = Math.min(6, Math.max(0.5, bA[c] * Math.pow(Math.min(1.2, Math.max(0.85, Math.pow(oddsGap(t, est), 0.2))), damp)));
    }
    // ボスのHP: 一筆で倒すのに要った回数(中央値)を目標へ。ただし強い一筆(上位0.5%)の1.2倍は下回らない
    if (!FREEZE) for (let c = 0; c < 10; c++) {
      const b = m.boss[c], f = 10 * (c + 1), cur = bm[c] * 16 * table(bal.hp, f);
      if (!b.cleared || !isFinite(b.med)) continue;
      const byStrokes = isFinite(b.strokes) && b.strokes > 0 ? cur * Math.pow(TARGET.bossStrokes(c) / b.strokes, 0.8) : cur;
      const target = Math.max(byStrokes, TARGET.oneShotK * b.p98);
      bm[c] = Math.exp(Math.log(cur) * (1 - damp) + Math.log(target) * damp) / (16 * table(pairs(hp), f));
    }
    bal = Object.assign({}, bal, { hp: pairs(hp.map(r2)), atk: pairs(atk.map(r2)), atkF: atkF.map(r2), boss: bm.map(x => r2(Math.max(0.3, x))), bossAtk: bA.map(r2) });
    writeBal(bal); // 途中で止めても、ここまでの調整を残す
    const pc = (d, t) => Math.round(100 * d) + '/' + Math.round(100 * t);
    console.log('iter', it, 'kills/turn', m.anchors.map(a => isFinite(a.kpt) ? a.kpt.toFixed(2) : '-').join(' '));
    console.log('       death ch1', [...Array(9)].map((_, i) => { const a = m.stages[i]; return pc(a.died / Math.max(1, a.tries), TARGET.deathFloor(i + 1)); }).join(' '));
    console.log('       death', m.chapters.map((C, c) => pc(C.died / Math.max(1, C.tries), TARGET.death(c))).join(' '));
    console.log('       bossDeath', m.boss.map((b, c) => pc(b.died / Math.max(1, b.tries), TARGET.bossDeath(c))).join(' '), ' bossStrokes', m.boss.map(b => b.strokes).join(','));
  }
  bal = await rescue(bal);
  bal = await computeStars(bal);
  writeBal(bal);
  console.log('wrote', OUT_JS);
  if ((await verify()).length) return; // 解けない盤面を引き直したら、そこで星とレポートも作り直している
  await report(bal, +process.env.REPORT_N || 60);
}

// ---- 救済: ほとんど勝てないステージを残さない ----
// ふつうの人のクリア率が、ふつうのステージで10%・ボスで3%を下回るステージは、敵の攻撃を少しずつ下げて測り直す
async function rescue(bal, n = 40) {
  for (let round = 1; round <= 8; round++) {
    const by = await runStages(bal, 'casual', n, 700000 + round * 3571);
    const bad = STAGES.filter(no => { const A = by[no] || [], cl = A.filter(F => F.cleared).length / Math.max(1, A.length); return cl < (no % 10 === 0 ? 0.03 : 0.1); });
    if (!bad.length) break;
    console.log('rescue round', round, 'stages', bad.join(','));
    const atkF = bal.atkF.slice(), bA = bal.bossAtk.slice(), pn = (bal.pinch || Array(100).fill(1)).slice();
    for (const no of bad) {
      if (pn[no - 1] > 1) pn[no - 1] = r2(Math.max(1, pn[no - 1] * 0.9)); // ぎりぎりの星3のステージは、上乗せのほうを弱める
      else if (no % 10 === 0) bA[chapterOf(no)] = r2(bA[chapterOf(no)] * 0.9);
      else { atkF[no - 1] = r2(atkF[no - 1] * 0.85); if (no % 10 === 9) atkF[no] = atkF[no - 1]; } // 9ステージ目はボスのステージの基準も兼ねる
    }
    bal = Object.assign({}, bal, { atkF, bossAtk: bA, pinch: pn });
    writeBal(bal);
  }
  return bal;
}

// ---- 星の基準ターン ----
// 星3 = 最短クリアの探索(rules.js の minTurnSearch)と、いろいろな遊び方の挑戦で見つかった、いちばん短いクリアのターン数
// 星2 = ふつうの人のクリアの中央値(切り上げ)。星3より1ターン以上長くする
async function computeStars(bal, n) {
  n = n || +process.env.STAR_N || 40;
  const res = {};
  for (const [bot, k] of [['skilled', 1], ['casual', n], ['careless', Math.ceil(n / 2)], ['beginner', Math.ceil(n / 2)]]) res[bot] = await runStages(bal, bot, k, 500000);
  // クリアがほとんど出なかったステージ(9割負けるボスなど)は、クリアが見つかるまで多めに挑戦させる
  for (let round = 1; round <= 3; round++) {
    const few = STAGES.filter(no => (res.casual[no] || []).filter(F => F.cleared).length < 5);
    if (!few.length) break;
    const more = await runStages(bal, 'casual', 150 * round, 600000 + round * 7919, few);
    for (const no of few) res.casual[no] = (res.casual[no] || []).concat(more[no] || []);
    console.log('stars: extra attempts for', few.join(','));
  }
  // 星3 = 最短クリアの探索で見つかったターン数(自動プレイの最短と比べて短いほう)。見つかった手順どおりに動けば必ず取れる、ぎりぎりのライン
  const found = await searchStages(bal);
  const stars = STAGES.map(no => {
    const all = Object.values(res).flatMap(by => (by[no] || []).filter(F => F.cleared).map(F => F.turns));
    if (found[no]) all.push(found[no]);
    const cas = (res.casual[no] || []).filter(F => F.cleared).map(F => F.turns);
    if (!all.length) return [99, 99];
    const t3 = Math.min(...all), t2 = Math.max(t3 + 1, Math.ceil(quantile(cas.length ? cas : all, 0.5)));
    return [t3, t2];
  });
  console.log('stars', stars.slice(0, 20).map(s => s.join('/')).join(' '), '...');
  return Object.assign({}, bal, { stars });
}

function loadBal() {
  const src = fs.readFileSync(OUT_JS, 'utf8'), w = {};
  new Function('window', src)(w);
  FULL = w.BALANCE || {};
  if (!FULL[MODE] || !FULL[MODE].kit) throw new Error('balance.js に ' + MODE + ' の表(kit)がありません');
  return FULL[MODE];
}
function writeBal(bal) {
  FULL = withMode(bal);
  fs.writeFileSync(OUT_JS, '// tools/balance.js が、自動で遊ばせた結果の統計から割り出した表(手で直さず、再計算すること)。難しさごと(normal = ふつう / hard = むずかしい)\n' +
    '// hp/atk: 章ごとの [1ステージ目, 9ステージ目] の倍率(間は直線でつなぐ) / atkF: 敵の攻撃の倍率をステージごとに(1〜100。ボスのステージは9ステージ目と同じ)\n' +
    '// boss: 各章のボスのHP倍率 / bossAtk: ボスのステージの攻撃の倍率 / kit: ステージごとの勇者の強さ / stars: ステージごとの [星3の上限ターン, 星2の上限ターン]\n' +
    'window.BALANCE = ' + JSON.stringify(FULL) + ';\n');
}

// ---- レポート ----
async function report(bal, n) {
  bal = bal || loadBal();
  const N = n || +process.argv[3] || 60, bots = ['skilled', 'casual', 'careless', 'beginner'], res = {};
  for (const b of bots) res[b] = await runStages(bal, b, b === 'skilled' ? 1 : N, 900000);
  const H = require('./stage_sim').load(RULES, withMode(bal)), DN = H.DIFFS[MODE].name;
  const NAME = { skilled: '上手', casual: 'ふつう', careless: '油断', beginner: '初心者' };
  const pct = x => isFinite(x) ? Math.round(x * 100) + '%' : '-', pct1 = x => isFinite(x) ? (x * 100).toFixed(1) + '%' : '-', f1 = x => isFinite(x) ? x.toFixed(1) : '-';
  const rate = (arr, fn) => arr.length ? arr.filter(fn).length / arr.length : NaN;
  // ステージごとの数字
  const stg = no => {
    const C = res.casual[no] || [], [t3, t2] = bal.stars[no - 1];
    const o = { no, t3, t2, kit: bal.kit[no - 1], death: {}, star3: {}, med: quantile(C.filter(F => F.cleared).map(F => F.turns), 0.5), taken: mean(C.map(F => F.taken / F.maxhp)) };
    for (const b of bots) { const A = res[b][no] || []; o.death[b] = rate(A, F => F.died); o.star3[b] = rate(A, F => F.cleared && F.turns <= t3); }
    o.dist = [3, 2, 1].map(k => rate(C, F => F.cleared && F.stars === k)).concat([rate(C, F => !F.cleared)]);
    return o;
  };
  const S = STAGES.map(stg);
  const chap = c => {
    const nn = S.slice(10 * c, 10 * c + 9), bo = S[10 * c + 9];
    const avg = (arr, k, b) => mean(arr.map(s => b ? s[k][b] : s[k]));
    return { normal: Object.fromEntries(bots.map(b => [b, avg(nn, 'death', b)])), boss: bo.death, star3: Object.fromEntries(bots.map(b => [b, avg(S.slice(10 * c, 10 * c + 10), 'star3', b)])),
      dist: [0, 1, 2, 3].map(k => mean(S.slice(10 * c, 10 * c + 10).map(s => s.dist[k]))) };
  };
  const CH = [...Array(10)].map((_, c) => chap(c));
  let md = '# 難易度の統計レポート（ステージ・' + DN + '）\n\n自動生成（`' + (MODE === 'hard' ? 'DIFF=hard ' : '') + 'node tools/balance.js report`）。作成日: ' + new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) + '（日本時間）\n\n' +
    '100ステージを、4種類の遊び方で各 ' + N + ' 回ずつ（上手は迷わないので1回）挑戦させた結果です。盤面はステージごとに毎回同じで、変わるのは自動プレイの迷い方だけです（広告での復活は使わない前提）。\n\n' +
    '- **上手**: よく探して、いつも一番よい線を選ぶ\n- **ふつう**: よさそうな線を選ぶが、ときどき2番手・3番手を選ぶ（60% / 25% / 15%）\n' +
    '- **油断**: ふつうと同じだが、**4ターンに1回は敵の攻撃（赤く光る敵・次の被ダメージ）を見ずに**線を選ぶ\n' +
    '- **初心者**: あまり探さず迷いやすい（45% / 30% / 25%）\n\n' +
    '## 目標\n\n調整は「ふつう」の遊び方に合わせています。目標は `tools/balance.js` の `CURVES`、ルール側の設定は `rules.js` の `DIFFS`。\n\n' +
    '1. **1回の挑戦で死ぬ率**を、下の表の目標に合わせる（' + (MODE === 'hard' ? 'ステージ1から約3割、章の終わりに向けて上げ、ボスは約9割。ステージごとに' : '序盤はほぼ負けず、深くなるほど上げる。章ごとに') + '敵の攻撃とボスのステージの攻撃を決める）\n' +
    '2. **倒すペース**: 階段が出るまで1ターンに倒せる数（敵のHPで合わせる）\n' +
    '3. **ボス**: ふつうの一筆で下の表の回数（ボスのHPで合わせる）。ボスは1ターンに最大HPの4割までしか削れない\n' +
    '4. **星**: クリアしたターン数で決まる。**星3** = いろいろな遊び方で何度も挑戦して見つかった、いちばん短いターン数。**星2** = ふつうの人のクリアの中央値。**星1** = クリア\n\n' +
    '| 章 | ' + [...Array(10)].map((_, i) => i + 1).join(' | ') + ' |\n|---|' + '---|'.repeat(10) + '\n' +
    '| ふつうのステージで死ぬ率（1→9ステージ目） | ' + CURVE.death.map(d => d[0] === d[1] ? pct1(d[0]) : pct1(d[0]) + '→' + pct1(d[1])).join(' | ') + ' |\n' +
    '| ボスで死ぬ率 | ' + CURVE.bossDeath.map(pct).join(' | ') + ' |\n' +
    '| 1ターンに倒せる数 | ' + CURVE.kpt.join(' | ') + ' |\n' +
    '| ボスを倒す一筆の数 | ' + CURVE.bossStrokes.join(' | ') + ' |\n\n' +
    '## 章ごとのまとめ\n\n死ぬ率は1回の挑戦あたり（ふつうのステージ9つの平均 / ボス）。星3は「1回の挑戦で星3が取れた率」。星の分かれ方は「ふつう」の挑戦のうち、星3 / 星2 / 星1 / 失敗の割合。\n\n' +
    '| 章 | ふつうのステージで死ぬ率（目標）: ' + bots.map(b => NAME[b]).join(' / ') + ' | ボスで死ぬ率（目標）: ' + bots.map(b => NAME[b]).join(' / ') + ' | 星3が取れた率: ' + bots.map(b => NAME[b]).join(' / ') + ' | 星の分かれ方（ふつう） |\n|---|---|---|---|---|\n';
  for (let c = 0; c < 10; c++) {
    const x = CH[c];
    md += '| ' + (c + 1) + ' ' + H.CHAPTERS[c].name + ' | （' + pct1(TARGET.death(c)) + '）' + bots.map(b => pct1(x.normal[b])).join(' / ') + ' | （' + pct(TARGET.bossDeath(c)) + '）' + bots.map(b => pct(x.boss[b])).join(' / ') +
      ' | ' + bots.map(b => pct(x.star3[b])).join(' / ') + ' | ★3 ' + pct(x.dist[0]) + '・★2 ' + pct(x.dist[1]) + '・★1 ' + pct(x.dist[2]) + '・失敗 ' + pct(x.dist[3]) + ' |\n';
  }
  md += '\n## ステージごと\n\n| ステージ | 勇者 {剣} / 最大HP | 星3 / 星2（ターン以内） | ふつうのクリア（中央値） | 死ぬ率（目標）: ふつう / 上手 / 初心者 | 星3が取れた率: 上手 / ふつう / 初心者 | 被ダメージ（ふつう） |\n|---|---|---|---|---|---|---|\n';
  for (const s of S) {
    const tgt = s.no % 10 === 0 ? TARGET.bossDeath(chapterOf(s.no)) : TARGET.deathFloor(s.no);
    md += '| ' + s.no + (s.no % 10 === 0 ? ' ' + H.ENAME[H.CHAPTERS[chapterOf(s.no)].boss] : '') + ' | ' + s.kit.atk + ' / ' + s.kit.maxhp + ' | ' + s.t3 + ' / ' + s.t2 + ' | ' + f1(s.med) +
      ' | （' + pct1(tgt) + '）' + pct1(s.death.casual) + ' / ' + pct(s.death.skilled) + ' / ' + pct1(s.death.beginner) + ' | ' + pct(s.star3.skilled) + ' / ' + pct(s.star3.casual) + ' / ' + pct(s.star3.beginner) + ' | ' + pct(s.taken) + ' |\n';
  }
  const pr = a => a[0] + ' → ' + a[1];
  md += '\n## 敵の強さの表（balance.js）\n\n各章の1ステージ目→9ステージ目の倍率。敵の基本の数値（rules.js の ETYPES）にこの倍率をかけます（攻撃はステージごとの atkF）。\n\n' +
    '| 章 | ' + H.CHAPTERS.map((c, i) => (i + 1)).join(' | ') + ' |\n|---|' + '---|'.repeat(10) + '\n' +
    '| HP倍率 | ' + bal.hp.map(pr).join(' | ') + ' |\n| 攻撃倍率 | ' + bal.atk.map(pr).join(' | ') + ' |\n' +
    '| ボス | ' + H.CHAPTERS.map(c => H.ENAME[c.boss]).join(' | ') + ' |\n| ボスHP倍率 | ' + bal.boss.join(' | ') + ' |\n' +
    '| ボスのHP | ' + H.CHAPTERS.map((c, i) => Math.round(16 * bal.hp[i][1] * bal.boss[i])).join(' | ') + ' |\n' +
    '| ボスのステージの攻撃 | ' + bal.bossAtk.map(x => '×' + x).join(' | ') + ' |\n';
  fs.mkdirSync(DOCS, { recursive: true });
  const OUT = MODE === 'hard' ? 'balance_report_hard' : 'balance_report';
  fs.writeFileSync(path.join(DOCS, OUT + '.md'), md);
  const csv = ['stage,boss,hero_sword,hero_maxhp,star3_turns,star2_turns,casual_median_turns,target_death_rate,' + bots.map(b => 'death_rate_' + b).join(',') + ',' + bots.map(b => 'star3_rate_' + b).join(',') + ',casual_star3,casual_star2,casual_star1,casual_fail,casual_damage_taken'];
  for (const s of S) csv.push([s.no, s.no % 10 === 0 ? 1 : 0, s.kit.atk, s.kit.maxhp, s.t3, s.t2, f1(s.med), (s.no % 10 === 0 ? TARGET.bossDeath(chapterOf(s.no)) : TARGET.deathFloor(s.no)).toFixed(3),
    ...bots.map(b => s.death[b].toFixed(3)), ...bots.map(b => s.star3[b].toFixed(3)), ...s.dist.map(x => x.toFixed(3)), s.taken.toFixed(3)].join(','));
  fs.writeFileSync(path.join(DOCS, OUT + '.csv'), '﻿' + csv.join('\n') + '\n');
  console.log('wrote', path.join(DOCS, OUT + '.md'));
  console.log('chapter | normal-stage death% target / ' + bots.join(' / ') + ' | boss death% target / ' + bots.join(' / ') + ' | star3% ' + bots.join(' / ') + ' | casual ★3/★2/★1/fail');
  for (let c = 0; c < 10; c++) { const x = CH[c]; console.log(' ', c + 1, pct1(TARGET.death(c)), bots.map(b => pct1(x.normal[b])).join(' '), '|', pct(TARGET.bossDeath(c)), bots.map(b => pct(x.boss[b])).join(' '), '|', bots.map(b => pct(x.star3[b])).join(' '), '|', x.dist.map(pct).join(' ')); }
  console.log('  stages 1-10 casual death:', S.slice(0, 10).map(s => pct1(s.death.casual)).join(' '));
  console.log('  stars (t3/t2) 1-20:', S.slice(0, 20).map(s => s.t3 + '/' + s.t2).join(' '));
}

// ---- 盤面の引き直し: 1本の線で倒し切れてしまう・星3が短すぎる盤面を、別の種(seedSalt)の盤面に替える ----
// 対象は、星3の基準が MIN_T3 ターン未満のステージ(引数でステージ番号を指定してもよい)。候補の種ごとに
//   1本目の線でノルマに届かない(幅の広い探索で確かめる) / 自動プレイの最短クリアが MIN_T3 ターン以上 / ふつうの人の死ぬ率が目標に近い
// を見て、条件を満たすもののうち死ぬ率がいちばん目標に近い盤面を選ぶ。ステージ1(ふつう)は rules.js で最初の敵を減らしているので対象外
const MIN_T3 = 4, SALTS = +process.env.SALTS || 24;
function firstStrokeMax(H, S, width = 400, depth = 24) { // 1本の線で倒せる最大の数
  const h = S.hero; let layer = [[]], best = 0;
  for (let d = 0; d < depth && layer.length; d++) {
    const next = [];
    for (const pth of layer) {
      const last = pth.length ? pth[pth.length - 1] : [h.x, h.y];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = last[0] + dx, y = last[1] + dy;
        if (!H.canAdd(S, pth, x, y)) continue;
        const p = pth.concat([[x, y]]), R = H.sim(S, p);
        best = Math.max(best, R.kills);
        if (!R.ended) next.push({ p, v: R.kills * 100 + R.pool * 3 - p.length * 0.1 });
      }
    }
    next.sort((a, b) => b.v - a.v);
    layer = next.slice(0, width).map(o => o.p);
  }
  return best;
}
async function reseed(list) {
  let bal = loadBal();
  const arg = list || process.argv.slice(3).map(Number).filter(Boolean);
  const targets = arg.length ? arg : STAGES.filter(no => no % 10 && !(MODE === 'normal' && no === 1) && bal.stars[no - 1][0] < MIN_T3);
  console.log('reseed targets', targets.join(','));
  const logit = p => Math.log(Math.max(0.01, Math.min(0.99, p)) / (1 - Math.max(0.01, Math.min(0.99, p))));
  for (const no of targets) {
    const boss = no % 10 === 0, t = boss ? TARGET.bossDeath(chapterOf(no)) : TARGET.deathFloor(no), cur = (bal.seedSalt || [])[no - 1] | 0;
    let best = null;
    for (let k = 0; k <= SALTS; k++) {
      const salt = k === 0 ? cur : cur + k, seedSalt = (bal.seedSalt || Array(100).fill(0)).slice(); seedSalt[no - 1] = salt;
      const cand = Object.assign({}, bal, { seedSalt });
      const H = require('./stage_sim').load(RULES, withMode(cand)), S = H.newStage(no, MODE);
      const first = boss ? 0 : firstStrokeMax(H, S);
      if (first >= S.quota) continue; // 1本目の線でノルマに届く盤面はだめ(ボスは1ターンに4割までしか削れないので見ない)
      const all = [];
      for (const [bot, n] of [['skilled', 1], ['casual', 40], ['careless', 20], ['beginner', 20]]) all.push(...((await runStages(cand, bot, n, 800000 + salt * 101, [no]))[no] || []).map(F => Object.assign(F, { bot })));
      const clears = all.filter(F => F.cleared), cas = all.filter(F => F.bot === 'casual');
      if (clears.length < 5) continue;
      const minT = Math.min(...clears.map(F => F.turns)), d = cas.filter(F => F.died).length / Math.max(1, cas.length);
      const ok = (boss || minT >= MIN_T3), score = Math.abs(logit(d) - logit(t));
      if (k === 0) console.log('  stage', no, 'now: salt', salt, 'first stroke', first + '/' + S.quota, 'min clear', minT, 'death', Math.round(100 * d) + '%');
      if (ok && (!best || score < best.score)) best = { salt, score, minT, d, first };
    }
    if (best) {
      bal.seedSalt = (bal.seedSalt || Array(100).fill(0)).slice(); bal.seedSalt[no - 1] = best.salt;
      console.log('  stage', no, '→ salt', best.salt, 'first stroke', best.first, 'min clear', best.minT, 'death', Math.round(100 * best.d) + '%（目標 ' + Math.round(100 * t) + '%）');
    } else console.log('  stage', no, '→ 条件に合う盤面が見つからず、そのまま');
    writeBal(bal);
  }
  bal = await computeStars(bal); writeBal(bal); console.log('wrote', OUT_JS);
  await report(bal, +process.env.REPORT_N || 60);
}
// ---- 解けるかの確認: 固定の盤面(ステージ1〜100)が、どれもクリアできることを確かめる ----
// 上手な自動プレイ(rules.js の solvable。3通りの道すじ)で最後まで遊び、だめならほかの遊び方でも80回ずつ挑戦させる。
// 一度もクリアできなかったステージは、盤面を引き直す(reseed)。NO_FIX=1 なら確かめるだけ
async function verify() {
  const bal = loadBal(), H = require('./stage_sim').load(RULES, withMode(bal));
  const bad = STAGES.filter(no => !H.solvable(H.newStage(no, MODE), 3));
  let unsolved = bad;
  if (bad.length) {
    const tried = {};
    for (const bot of ['casual', 'careless', 'beginner']) { const by = await runStages(bal, bot, 80, 990000, bad); for (const no of bad) tried[no] = (tried[no] || []).concat(by[no] || []); }
    unsolved = bad.filter(no => !tried[no].some(F => F.cleared));
  }
  console.log('verify', MODE, '上手な自動プレイで解けた:', 100 - bad.length + '/100', '| ほかの遊び方でもクリアできなかった:', unsolved.length ? unsolved.join(',') : 'なし');
  if (unsolved.length && !process.env.NO_FIX) await reseed(unsolved);
  return unsolved;
}
// ---- 星3を限定的にする: すなおに遊んでも最短にたどり着いてしまう盤面を、特定の道すじを見つけないと届かない盤面に替える ----
// ステージごとに、最短クリアの探索で星3の基準(最短ターン)を求め、ふつうの人の自動プレイ40回のうち何回それに届くか(星3の率)を測る。
// 率が STAR3_MAX を超えるステージは、種を変えた盤面を試し、率が STAR3_MAX 以下で、負ける率が目標に近く、
// 1本目の線でノルマに届かない(ボスは見ない)盤面を選ぶ。最後に星・解けるかの確認・レポートを作り直す
const STAR3_MAX = +process.env.STAR3_MAX || 0.1;
async function evalStage(bal, no, salt) {
  const seedSalt = (bal.seedSalt || Array(100).fill(0)).slice(); seedSalt[no - 1] = salt;
  const cand = Object.assign({}, bal, { seedSalt }), H = require('./stage_sim').load(RULES, withMode(cand)), S = H.newStage(no, MODE);
  const boss = no % 10 === 0;
  if (!boss && firstStrokeMax(H, S) >= S.quota) return null;
  const r = H.minTurnSearch(S, SEARCH); if (!r) return null;
  const cas = (await runStages(cand, 'casual', 40, 880000 + salt * 37, [no]))[no] || [];
  const rate = cas.filter(F => F.cleared && F.turns <= r.turns).length / Math.max(1, cas.length), d = cas.filter(F => F.died).length / Math.max(1, cas.length);
  return { salt, t3: r.turns, rate, d, clears: cas.filter(F => F.cleared).length };
}
async function tighten() {
  let bal = loadBal();
  const arg = process.argv.slice(3).map(Number).filter(Boolean), list = arg.length ? arg : STAGES;
  const logit = p => Math.log(Math.max(0.01, Math.min(0.99, p)) / (1 - Math.max(0.01, Math.min(0.99, p))));
  let changed = 0, kept = 0;
  for (const no of list) {
    const boss = no % 10 === 0, t = boss ? TARGET.bossDeath(chapterOf(no)) : TARGET.deathFloor(no), cur = (bal.seedSalt || [])[no - 1] | 0;
    const now = await evalStage(bal, no, cur);
    if (now && now.rate <= STAR3_MAX) { kept++; continue; }
    const minT = boss ? 0 : no === 1 ? 3 : 4;
    let best = null;
    for (let k = 1; k <= SALTS; k++) {
      const c = await evalStage(bal, no, cur + k);
      if (!c || c.clears < 3 || c.t3 < minT) continue;
      const score = Math.abs(logit(c.d) - logit(t)) + 6 * Math.max(0, c.rate - STAR3_MAX);
      if (!best || score < best.score) best = Object.assign(c, { score });
      if (c.rate <= STAR3_MAX && Math.abs(logit(c.d) - logit(t)) < 0.4) break; // 十分よい盤面が見つかった
    }
    const pct = x => Math.round(100 * x) + '%';
    if (best && (!now || best.rate < now.rate)) {
      bal.seedSalt = (bal.seedSalt || Array(100).fill(0)).slice(); bal.seedSalt[no - 1] = best.salt; changed++; writeBal(bal);
      console.log('  stage', no, '星3の率', now ? pct(now.rate) : '-', '→', pct(best.rate), '(星3', best.t3 + 'ターン・死ぬ率', pct(best.d), '目標', pct(t) + ')');
    } else console.log('  stage', no, 'そのまま(星3の率', now ? pct(now.rate) : '-', ')');
  }
  console.log('tighten', MODE, '選び直した', changed, '・もともと限定的', kept);
  bal = await computeStars(bal); writeBal(bal); console.log('wrote', OUT_JS);
  if ((await verify()).length) return;
  await report(bal, +process.env.REPORT_N || 60);
}
// ---- ぎりぎりの星3: 章の6〜10ステージ目を「HPぎりぎりで最短の道すじを通さないと星3が取れない」盤面にする ----
// ステージごとに、盤面の種(seedSalt)と敵の攻撃の上乗せ(pinch)の組み合わせを試し、
//   ふつうの人の死ぬ率が PINCH.death(ボスは PINCH.bossDeath)以下で、クリアは PINCH.minClear 以上、1本目の線でノルマに届かない
// ものの中から、星3の道すじの余裕(途中の最小HP ÷ 最大HP)が PINCH.margin に近いものを選ぶ。最後に星・解けるかの確認・レポートを作り直す。
// 攻撃の上乗せは atkF とは別の表(pinch)なので、calibrate(章ごとの死ぬ率合わせ)は pinch を外して測る
const PINCH = {
  from: 6,                                                                    // 章の何ステージ目から(6〜10)
  margin: [0.3, 0.27, 0.24, 0.21, 0.18, 0.16, 0.15, 0.14, 0.13, 0.12],        // 星3の道すじの余裕の目標(章ごと。低い章は少しゆるめ)
  death: [0.1, 0.12, 0.15, 0.18, 0.2, 0.23, 0.26, 0.29, 0.32, 0.35],          // ふつうの人の死ぬ率の上限(6〜9ステージ目。低い章は星2まではふつうに取れるように低め)
  bossDeath: [0.1, 0.1, 0.12, 0.15, 0.2, 0.27, 0.35, 0.43, 0.53, 0.68],       // ボスの死ぬ率の上限
  minClear: 0.4,                                                              // ふつうの人のクリア率の下限(星2が取れるように)
  star3: 0.15,                                                                // ふつうの人がたまたま星3に届く率の上限(すなおに遊んで届く盤面は選ばない)
  ms: [1, 1.15, 1.3, 1.5, 1.75, 2, 2.4, 2.8, 3.3, 4, 5],                       // 試す攻撃の倍率
  salts: +process.env.PINCH_SALTS || 10, n: +process.env.PINCH_N || 60,
};
const isPinchStage = no => (no - 1) % 10 + 1 >= PINCH.from;
function runPinchJobs(bal, jobs) {
  const chunks = [...Array(NW)].map(() => []); jobs.forEach((j, i) => chunks[i % NW].push(j));
  const all = withMode(bal);
  return Promise.all(chunks.filter(c => c.length).map(js => new Promise((res, rej) => {
    const w = new Worker(__filename, { workerData: { bal: all, diff: MODE, jobs: js, kind: 'pinch' } });
    w.on('message', res); w.on('error', rej);
  }))).then(a => a.flat());
}
async function pinch() {
  let bal = loadBal();
  const arg = process.argv.slice(3).map(Number).filter(Boolean), list = arg.length ? arg : STAGES.filter(isPinchStage);
  const base = Object.assign({}, bal, { pinch: Array(100).fill(1) });
  const jobs = [];
  for (const no of list) {
    const cur = (bal.seedSalt || [])[no - 1] | 0;
    for (let k = 0; k <= PINCH.salts; k++) for (const m of PINCH.ms) jobs.push({ no, salt: cur + k, m, n: PINCH.n });
  }
  console.log('pinch', MODE, 'stages', list.join(','), 'jobs', jobs.length);
  const res = process.env.PINCH_LOAD ? JSON.parse(fs.readFileSync(process.env.PINCH_LOAD, 'utf8')).filter(r => list.includes(r.no)) : await runPinchJobs(base, jobs);
  if (process.env.PINCH_DUMP) fs.writeFileSync(process.env.PINCH_DUMP, JSON.stringify(res));
  const pinchArr = (bal.pinch || Array(100).fill(1)).slice(), seedSalt = (bal.seedSalt || Array(100).fill(0)).slice();
  const pct = x => isFinite(x) ? Math.round(100 * x) + '%' : '-';
  for (const no of list) {
    const c = chapterOf(no), boss = no % 10 === 0, cap = boss ? PINCH.bossDeath[c] : PINCH.death[c], tgt = PINCH.margin[c];
    const cur = (bal.seedSalt || [])[no - 1] | 0;
    const now = res.find(r => r.no === no && r.salt === cur && r.m === 1);
    const ok = res.filter(r => r.no === no && r.t3 && (boss || (r.first < r.quota && r.t3 >= 4)) && r.death <= cap && r.clear >= PINCH.minClear && r.star3 <= PINCH.star3);
    // 余裕が目標より大きいほど減点。目標の4割より小さすぎても少し減点(ぎりぎりすぎて見つけにくい)。上手な自動プレイが死ぬ盤面も減点。同じくらいなら今の盤面・小さい倍率
    const score = r => Math.max(0, r.margin - tgt) * 4 + Math.max(0, tgt * 0.4 - r.margin) + (r.skilled ? 0 : 0.15) + (r.salt !== cur ? 0.02 : 0) + 0.01 * (r.m - 1);
    ok.sort((a, b) => score(a) - score(b));
    const b = ok[0];
    if (!b) { console.log('  stage', no, '条件に合う組み合わせなし(そのまま)'); continue; }
    pinchArr[no - 1] = b.m; seedSalt[no - 1] = b.salt;
    console.log('  stage', no, '余裕', now ? pct(now.margin) : '-', '→', pct(b.margin), '(目標', pct(tgt) + ') 倍率×' + b.m, b.salt !== cur ? '盤面 ' + cur + '→' + b.salt : '',
      '| 星3', b.t3 + 'T・ふつうの中央値', b.med + 'T・死ぬ率', pct(b.death), '(上限', pct(cap) + ')・上手', b.skilled ? b.skilled + 'T' : '死', '星3の率', pct(b.star3));
  }
  bal = Object.assign({}, bal, { pinch: pinchArr, seedSalt });
  writeBal(bal);
  if (process.env.PINCH_DRY) return;
  bal = await computeStars(bal); writeBal(bal); console.log('wrote', OUT_JS);
  if ((await verify()).length) return;
  await report(bal, +process.env.REPORT_N || 60);
}
async function rescueOnly() { let bal = loadBal(); bal = await rescue(bal); bal = await computeStars(bal); writeBal(bal); console.log('wrote', OUT_JS); await report(bal, +process.env.REPORT_N || 60); }
async function starsOnly() { let bal = loadBal(); bal = await computeStars(bal, +process.argv[3] || 0); writeBal(bal); console.log('wrote', OUT_JS); }
({ report: () => report(), stars: starsOnly, rescue: rescueOnly, reseed: () => reseed(), verify, tighten, pinch }[process.argv[2]] || calibrate)().catch(e => { console.error(e); process.exit(1); });
