// ステージを自動で遊ばせて、1回の挑戦ごとの数字を集める部品。tools/balance.js から使う。
// 盤面はステージ番号と難しさで決まる(毎回同じ)。自動プレイの迷い方(どの線を選ぶか)だけを乱数で変えて、何度も挑戦させる。
// 遊び方(bot)は4種類:
//   skilled  … 上手な人。よく探して、いつも一番よい線を選ぶ(迷わないので、同じステージでは毎回同じ結果)
//   casual   … ふつうの人。よさそうな線を選ぶが、ときどき2番手・3番手を選ぶ(60% / 25% / 15%)
//   careless … 油断する人。ふつうの人と同じだが、4ターンに1回は敵の攻撃(赤く光る敵・次の被ダメージ)を見ずに線を選ぶ
//   beginner … 初心者。あまり探さず、迷いやすい(45% / 30% / 25%)
'use strict';
const path = require('path');

const MAX_TURNS = 200; // これより長いステージは打ち切る(終わらない盤面の保険)
const BOTS = {
  skilled: { width: 60, pick: [1] },
  casual: { width: 25, pick: [0.6, 0.25, 0.15] },
  careless: { width: 25, pick: [0.6, 0.25, 0.15], slip: 0.25 },
  beginner: { width: 10, pick: [0.45, 0.3, 0.25] },
};

function load(rulesPath, balance) {
  globalThis.window = globalThis;
  if (balance) globalThis.BALANCE = balance; else delete globalThis.BALANCE;
  delete require.cache[require.resolve(path.resolve(rulesPath))];
  require(path.resolve(rulesPath));
  return globalThis.HH;
}

function makeSim(H) {
  const run = (S, p) => { for (const _ of H.turn(S, p)) { } };
  function score(S, p, R, blind) { // blind: 敵の攻撃を見ていない(油断)
    const h = S.hero; let sc = 0;
    for (const key in R.marks) {
      if (R.marks[key] !== 'kill') continue;
      const [x, y] = key.split(',').map(Number), e = S.grid[y][x];
      sc += e.boss ? 400 : 40 + (S.stairs ? 0 : 10);
    }
    if (R.bump && R.bump.dmg) { const e = S.grid[R.bump.y][R.bump.x]; sc += (e.boss ? 160 : 25) * R.bump.dmg / e.maxhp; }
    if (!blind) {
      if (R.taken >= h.hp) sc -= 1e5;
      sc -= 70 * R.taken / h.hp;
    }
    sc += 40 * Math.min(R.heal, h.maxhp - h.hp) / h.maxhp;
    if (!R.incoming) sc += 0.5 * R.guardGain;
    // 階段が出たら、居残らずに階段へ向かう(通り道の敵は倒していく)
    if (R.stairs) sc += 130 + 25 * S.overtime + (h.hp < h.maxhp * 0.4 ? 60 : 0);
    return sc - p.length * 0.05;
  }
  // 線の候補を、長さごとに上位 width 本ずつ残しながら広げて探す(長さの上限がなければ DEPTH マスまで探す)
  const DEPTH = H.P.maxLen || 22;
  function candidates(S, width, blind) {
    const h = S.hero, out = [];
    let layer = [[]];
    for (let d = 0; d < DEPTH && layer.length; d++) {
      const next = [];
      for (const pth of layer) {
        const last = pth.length ? pth[pth.length - 1] : [h.x, h.y];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const x = last[0] + dx, y = last[1] + dy;
          if (!H.canAdd(S, pth, x, y)) continue;
          const p = pth.concat([[x, y]]), R = H.sim(S, p), sc = score(S, p, R, blind);
          out.push({ p, sc });
          if (!R.ended) next.push({ p, k: sc + R.pool * 4 });
        }
      }
      next.sort((a, b) => b.k - a.k);
      layer = next.slice(0, width).map(o => o.p);
    }
    // 力をためる(ひと休み): 倒せる線がないときの選択肢。次の線の{剣}が増える
    if (out.length) out.push({ p: [], sc: score(S, [], H.sim(S, []), blind) + 20 });
    out.sort((a, b) => b.sc - a.sc);
    const seen = new Set(), res = [];
    for (const o of out) {
      const end = o.p[o.p.length - 1] + '';
      if (seen.has(end)) continue; seen.add(end); res.push(o.p);
      if (res.length >= 4) break;
    }
    if (!res.length) res.push([]); // どこにも進めない → ひと休み
    return res;
  }

  // 1回の挑戦を最後(クリアか力尽きるまで)遊ばせる。botSeed は迷い方の乱数(盤面には効かない)
  function playStage(no, diff, bot, botSeed) {
    const cfg = BOTS[bot];
    let r = (botSeed * 2654435761 + 977) >>> 0;
    const rand = () => { r = (r * 1664525 + 1013904223) >>> 0; return r / 4294967296; };
    const S = H.newStage(no, diff, H.isEndless && H.isEndless(no) ? (botSeed * 7919 + no * 31) | 0 : undefined), h = S.hero; // エンドレスは挑戦ごとに盤面も変わる
    const F = { no, boss: H.isBossFloor(no), maxhp: h.maxhp, turns: 0, taken: 0, qTurns: 0, qKills: 0, turnKills: [],
      bossStrokes: 0, bossDmg: [], bossHp: 0, minHp: 1, rests: 0, cleared: false, died: false };
    const b0 = H.findBoss(S); if (b0) F.bossHp = b0.maxhp;
    while (S.phase === 'play' && F.turns < MAX_TURNS) {
      const c = candidates(S, cfg.width, !!cfg.slip && rand() < cfg.slip);
      const u = rand(); let i = 0, acc = 0;
      for (; i < cfg.pick.length - 1; i++) { acc += cfg.pick[i]; if (u < acc) break; }
      const p = c[Math.min(i, c.length - 1)];
      const boss = H.findBoss(S), bossHpBefore = boss ? boss.hp : 0, hp0 = h.hp, hadStairs = S.stairs, k0 = S.kills;
      if (!p.length) F.rests++;
      run(S, p); F.turns++; F.turnKills.push(S.kills - k0);
      if (!hadStairs) { F.qTurns++; F.qKills = S.kills; } // 階段が出るまでのターン数と倒した数
      F.taken += Math.max(0, hp0 - h.hp);
      F.minHp = Math.min(F.minHp, Math.max(0, h.hp) / h.maxhp);
      if (boss) {
        const after = H.findBoss(S), d = bossHpBefore - (after ? after.hp : 0);
        if (d > 0) { F.bossStrokes++; F.bossDmg.push(d); }
      }
    }
    F.cleared = S.phase === 'clear'; F.died = S.phase === 'dead'; F.stuck = S.phase === 'play';
    if (F.cleared) F.stars = S.result.stars;
    return F;
  }
  return { run, candidates, playStage };
}

module.exports = { BOTS, MAX_TURNS, load, makeSim };
