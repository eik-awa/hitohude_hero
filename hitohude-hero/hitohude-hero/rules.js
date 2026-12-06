// ===== ひとふで勇者: ルール部分（画面に依存しない） =====
// 盤面・勇者・敵の状態と、1ターンの進行だけを扱う。描画や音は app.js 側。
// 乱数は状態(S.seed)に持たせた疑似乱数を使う。同じ状態から同じ操作をすれば必ず同じ結果になるため、
// 「アプリを終了して1手をやり直す」ことで盤面や祝福を引き直せない(セーブの整合性のため)。
//
// ステージ制: 100ステージ(10ステージごとに1章・章の最後がボス)。1つのステージで完結し、勇者は育たない(強さはステージごとに決まっている)。
// 盤面はステージ番号と難しさで決まる(乱数の種が固定)。同じ動きをすれば、補充されるマスまで毎回同じになる → 工夫して少ないターンでクリアすると星3。
// 敵の強さ・勇者の強さ・星の基準ターンは balance.js(tools/balance.js がシミュレーションで割り出した表)に合わせる:
//   ふつうの敵 = 1ターンに1.2体→0.9体倒せる強さ(線の長さは無制限・連撃あり) / ボス = ふつうの一筆で4〜5回(1ターンに4割まで)
//   1回の挑戦で死ぬ率(難しさは DIFFS):
//     ふつう = ふつうのステージ 0.2%→12%・ボス 1%→61%(深くなるほど) / むずかしい = ふつうのステージ 約3〜6割・ボス 約9割
'use strict';
(function (root) {
const GW = 6, GH = 6, CH_LEN = 10, LAST_FLOOR = 100, SAVE_VERSION = 4, GUARD_MIN = 12;

const P = { // 調整したい数値はここに集める(敵の強さの表は balance.js)
  heroHp: 20, heroAtk: 2,
  wSword: 38, wHeart: 12, wShield: 10, wSwordLuck: 8,
  maxLen: 0,          // 1回でなぞれるマス数(0 = 制限なし)。長い線の代わりに敵のHPを高くしてある
  comboStep: 0.25, comboMax: 3, // 連撃: 1本の線で倒すたびに剣の威力 ×1.25, ×1.5 …(最大×3)
  bossCap: 0.4,       // ボスは1ターンに最大HPの4割までしか削れない(連撃の勢いでも一発で倒せないように)
  // 第1章(ステージ1〜9)の敵の強くなり方。1 = まっすぐ。小さいほど序盤から早く強くなる
  introRamp: 1,
  // エンドレス(ステージ101〜)。grow: 数字の伸び(勇者も敵も同じだけ。1ステージあたり) /
  // relHp・relAtk: 敵だけの手ごわさの上がり幅(ゆっくり上がって頭打ち) / scale: 頭打ちまでの速さ(ステージ数) / bossAtk: エンドレスのボスの攻撃(第10章のボスの強さに対して)
  endless: { grow: 0.02, relHp: 0.1, relAtk: 0.1, scale: 600, bossAtk: 0.9 },
  // エンドレスの盤面づくり: 解けるか確かめる自動プレイの探す幅・試す回数(1つの盤面あたり)・作り直す盤面の数
  solveWidth: 20, solveTries: 3, endlessTries: 12,
  // エンドレスの星3の基準: 盤面を作るときに最短クリアを探す強さ(スマホで重くならないよう軽め)
  endlessSearch: { beam: 20, branch: 4, width: 10, maxTurns: 30 },
};
// ---- 難しさ(ふつう / むずかしい)。同じ100ステージを、敵の強さを変えて遊ぶ(S.diff)。星も難しさごとに別 ----
// 「むずかしい」は「ふつう」のステージ100(魔竜)をクリアすると選べる(app.js)。
// 敵の強さの表は難しさごとに balance.js にある(tools/balance.js が割り出す。死ぬ率の目標は tools/balance.js の CURVES)。
// P: ルールの数値のうち難しさで変わるもの / CURVE: 章ごとの値(左から第1章〜第10章)。手で細かく直してよい
const DIFFS = {
  normal: { name: 'ふつう',
    // はじめの敵はそろって構える / ステージ1はやさしい導入。ステージ1の最初の敵は3体まで(1本目の線でノルマに届かないように)
    P: { openCd: 99, firstFloorHp: 1, firstFloorEnemies: 3 },
    CURVE: {
      heart:  [12, 12, 11, 11, 10, 10, 9, 9, 8, 8],                  // ハートマスの出やすさ(剣マスは wSword)
    } },
  hard: { name: 'むずかしい',
    // openCd: 階のはじめの敵は、攻撃までの残りターンを openCd〜最大 でばらす(すぐ動く敵もいる。ボスはそのまま)
    // firstFloorHp: ステージ1の敵のHPにかける倍率(導入の最初のスライムだけは HP3 のまま)。ステージ1でも油断すると負けるように
    P: { openCd: 2, firstFloorHp: 5, firstFloorEnemies: 99 },
    CURVE: {
      heart:  [12, 12, 11, 11, 10, 10, 9, 9, 8, 8],
    } },
};
const diffOf = S => (S && S.diff === 'hard') ? 'hard' : 'normal';
function dp(S) { return DIFFS[diffOf(S)].P; }
function curve(key, f, S) { return DIFFS[diffOf(S)].CURVE[key][Math.min(9, chapterOf(f))]; }
// 敵の強さの表(難しさごと)。tools/balance.js がシミュレーションの統計から割り出した値を balance.js に書き出す。無ければこの既定値を使う。
// hp/atk: 章ごとに [章の1階目, 章の9階目] の倍率(間は直線でつなぐ。ボスの階は9階目と同じ) / atkF: 敵の攻撃の倍率を1階ごとに(1〜100階。あればこちらを使う)
// boss: ボスのHP倍率 / bossAtk: ボスの階の敵(ボスとお供)の攻撃にかける倍率
// kit: ステージごとの勇者の強さ(1〜100) / stars: ステージごとの [星3の上限ターン, 星2の上限ターン] / seedSalt: 盤面を引き直したステージの種のずらし
const BAL_DEFAULT = {
  normal: {
    hp: [[1,21.09],[12.3,46.6],[19.61,32.96],[47.76,78.22],[40.57,62.3],[45.98,79.36],[50.64,90.01],[43.8,81.53],[109.87,137.32],[81.48,116.07]],
    atk: [[1,3.89],[25.34,9.76],[24.15,10.08],[34.28,15.1],[49.68,28.72],[62.63,20.08],[53.31,31.94],[60.71,48.07],[73.7,45.49],[66.63,62.62]],
    atkF: [1,10.88,11.62,10.81,9.46,7.86,6.34,5.03,3.89,3.89,25.34,22.52,20,17.75,15.76,13.97,12.37,11.01,9.76,9.76,24.15,22.05,20.03,18.08,16.28,14.61,13.02,11.51,10.08,10.08,34.28,31,28.05,25.34,22.88,20.62,18.62,16.77,15.1,15.1,49.68,46.43,43.39,40.59,37.92,35.37,33.01,30.78,28.72,28.72,62.63,54.92,48,41.88,36.44,31.58,27.28,23.45,20.08,20.08,53.31,50.01,46.93,44.01,41.3,38.71,36.3,34.07,31.94,31.94,60.71,59.05,57.37,55.79,54.19,52.66,51.09,49.58,48.07,48.07,73.7,69.81,65.95,62.3,58.7,55.22,51.86,48.63,45.49,45.49,66.63,66.29,65.86,65.44,64.98,64.48,63.89,63.25,62.62,62.62],
    boss: [0.49,0.34,1.01,0.62,0.91,0.78,1.08,1.19,0.81,1.08],
    bossAtk: [3.59,1.65,1.79,1.63,1.38,2,1.68,1.1,1.46,1.23],
    kit: [{"atk":2,"maxhp":20,"swordPow":1,"shieldPow":1,"heartPow":3,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":5,"maxhp":32,"swordPow":2,"shieldPow":2,"heartPow":6,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":8,"maxhp":36,"swordPow":2,"shieldPow":2,"heartPow":7,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":9,"maxhp":40,"swordPow":3,"shieldPow":3,"heartPow":8,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":11,"maxhp":46,"swordPow":3,"shieldPow":3,"heartPow":9,"refund":1,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":13,"maxhp":50,"swordPow":3,"shieldPow":3,"heartPow":10,"refund":1,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":15,"maxhp":54,"swordPow":4,"shieldPow":3,"heartPow":11,"refund":1,"vamp":2,"zanshin":0,"swordLuck":0},{"atk":16,"maxhp":58,"swordPow":5,"shieldPow":4,"heartPow":11,"refund":1,"vamp":2,"zanshin":0,"swordLuck":1},{"atk":18,"maxhp":62,"swordPow":5,"shieldPow":5,"heartPow":13,"refund":1,"vamp":2,"zanshin":0,"swordLuck":1},{"atk":19,"maxhp":66,"swordPow":5,"shieldPow":5,"heartPow":14,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":21,"maxhp":72,"swordPow":5,"shieldPow":5,"heartPow":15,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":22,"maxhp":74,"swordPow":6,"shieldPow":6,"heartPow":17,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":23,"maxhp":76,"swordPow":6,"shieldPow":6,"heartPow":18,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":24,"maxhp":80,"swordPow":6,"shieldPow":6,"heartPow":18,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":25,"maxhp":82,"swordPow":7,"shieldPow":6,"heartPow":19,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":26,"maxhp":86,"swordPow":7,"shieldPow":6,"heartPow":20,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":27,"maxhp":92,"swordPow":7,"shieldPow":6,"heartPow":21,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":29,"maxhp":94,"swordPow":7,"shieldPow":7,"heartPow":22,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":30,"maxhp":98,"swordPow":8,"shieldPow":8,"heartPow":23,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":32,"maxhp":100,"swordPow":8,"shieldPow":8,"heartPow":24,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":34,"maxhp":106,"swordPow":8,"shieldPow":8,"heartPow":25,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":34,"maxhp":110,"swordPow":8,"shieldPow":8,"heartPow":25,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":36,"maxhp":112,"swordPow":8,"shieldPow":8,"heartPow":27,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":37,"maxhp":116,"swordPow":8,"shieldPow":8,"heartPow":27,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":39,"maxhp":120,"swordPow":8,"shieldPow":8,"heartPow":28,"refund":3,"vamp":3,"zanshin":1,"swordLuck":2},{"atk":40,"maxhp":124,"swordPow":9,"shieldPow":9,"heartPow":28,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":42,"maxhp":130,"swordPow":9,"shieldPow":9,"heartPow":29,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":43,"maxhp":132,"swordPow":9,"shieldPow":9,"heartPow":30,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":44,"maxhp":136,"swordPow":9,"shieldPow":9,"heartPow":32,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":47,"maxhp":140,"swordPow":9,"shieldPow":9,"heartPow":33,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":50,"maxhp":148,"swordPow":9,"shieldPow":9,"heartPow":34,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":51,"maxhp":148,"swordPow":10,"shieldPow":9,"heartPow":35,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":53,"maxhp":154,"swordPow":10,"shieldPow":10,"heartPow":35,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":54,"maxhp":160,"swordPow":10,"shieldPow":10,"heartPow":36,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":56,"maxhp":166,"swordPow":11,"shieldPow":10,"heartPow":37,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":58,"maxhp":168,"swordPow":11,"shieldPow":11,"heartPow":38,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":59,"maxhp":172,"swordPow":11,"shieldPow":11,"heartPow":39,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":62,"maxhp":176,"swordPow":11,"shieldPow":11,"heartPow":40,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":64,"maxhp":182,"swordPow":11,"shieldPow":11,"heartPow":42,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":66,"maxhp":190,"swordPow":11,"shieldPow":11,"heartPow":43,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":68,"maxhp":194,"swordPow":12,"shieldPow":12,"heartPow":44,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":71,"maxhp":198,"swordPow":12,"shieldPow":12,"heartPow":46,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":72,"maxhp":204,"swordPow":12,"shieldPow":12,"heartPow":47,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":74,"maxhp":212,"swordPow":12,"shieldPow":12,"heartPow":49,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":76,"maxhp":214,"swordPow":12,"shieldPow":12,"heartPow":51,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":78,"maxhp":216,"swordPow":12,"shieldPow":12,"heartPow":51,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":79,"maxhp":230,"swordPow":12,"shieldPow":12,"heartPow":52,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":82,"maxhp":238,"swordPow":12,"shieldPow":12,"heartPow":53,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":83,"maxhp":242,"swordPow":12,"shieldPow":12,"heartPow":55,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":86,"maxhp":246,"swordPow":13,"shieldPow":13,"heartPow":56,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":91,"maxhp":260,"swordPow":13,"shieldPow":13,"heartPow":58,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":91,"maxhp":262,"swordPow":13,"shieldPow":13,"heartPow":58,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":93,"maxhp":262,"swordPow":13,"shieldPow":13,"heartPow":60,"refund":3,"vamp":7,"zanshin":1,"swordLuck":2},{"atk":94,"maxhp":266,"swordPow":14,"shieldPow":13,"heartPow":60,"refund":3,"vamp":7,"zanshin":1,"swordLuck":2},{"atk":98,"maxhp":268,"swordPow":14,"shieldPow":13,"heartPow":63,"refund":3,"vamp":7,"zanshin":1,"swordLuck":2},{"atk":98,"maxhp":272,"swordPow":14,"shieldPow":13,"heartPow":63,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":101,"maxhp":274,"swordPow":14,"shieldPow":13,"heartPow":65,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":103,"maxhp":276,"swordPow":14,"shieldPow":14,"heartPow":67,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":105,"maxhp":282,"swordPow":14,"shieldPow":14,"heartPow":69,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":107,"maxhp":294,"swordPow":15,"shieldPow":14,"heartPow":71,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":115,"maxhp":302,"swordPow":15,"shieldPow":15,"heartPow":72,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":117,"maxhp":306,"swordPow":15,"shieldPow":15,"heartPow":72,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":119,"maxhp":308,"swordPow":15,"shieldPow":15,"heartPow":75,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":122,"maxhp":320,"swordPow":15,"shieldPow":15,"heartPow":76,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":122,"maxhp":326,"swordPow":15,"shieldPow":15,"heartPow":79,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":125,"maxhp":330,"swordPow":15,"shieldPow":15,"heartPow":80,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":126,"maxhp":340,"swordPow":15,"shieldPow":15,"heartPow":81,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":129,"maxhp":350,"swordPow":15,"shieldPow":15,"heartPow":82,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":130,"maxhp":360,"swordPow":15,"shieldPow":15,"heartPow":83,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":133,"maxhp":366,"swordPow":15,"shieldPow":15,"heartPow":85,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":136,"maxhp":370,"swordPow":16,"shieldPow":16,"heartPow":88,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":140,"maxhp":370,"swordPow":16,"shieldPow":16,"heartPow":89,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":141,"maxhp":374,"swordPow":16,"shieldPow":16,"heartPow":90,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":143,"maxhp":386,"swordPow":17,"shieldPow":16,"heartPow":92,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":145,"maxhp":398,"swordPow":17,"shieldPow":16,"heartPow":95,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":147,"maxhp":402,"swordPow":17,"shieldPow":17,"heartPow":95,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":148,"maxhp":410,"swordPow":17,"shieldPow":17,"heartPow":95,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":151,"maxhp":416,"swordPow":17,"shieldPow":17,"heartPow":98,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":154,"maxhp":426,"swordPow":17,"shieldPow":17,"heartPow":98,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":156,"maxhp":428,"swordPow":17,"shieldPow":17,"heartPow":99,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":161,"maxhp":436,"swordPow":17,"shieldPow":17,"heartPow":101,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":164,"maxhp":444,"swordPow":17,"shieldPow":17,"heartPow":102,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":165,"maxhp":456,"swordPow":17,"shieldPow":17,"heartPow":103,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":167,"maxhp":462,"swordPow":17,"shieldPow":17,"heartPow":107,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":169,"maxhp":474,"swordPow":18,"shieldPow":18,"heartPow":107,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":172,"maxhp":480,"swordPow":18,"shieldPow":18,"heartPow":113,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":175,"maxhp":488,"swordPow":18,"shieldPow":18,"heartPow":116,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":178,"maxhp":500,"swordPow":18,"shieldPow":18,"heartPow":118,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":182,"maxhp":506,"swordPow":18,"shieldPow":18,"heartPow":118,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":183,"maxhp":510,"swordPow":18,"shieldPow":18,"heartPow":118,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":189,"maxhp":528,"swordPow":18,"shieldPow":18,"heartPow":123,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":190,"maxhp":530,"swordPow":18,"shieldPow":18,"heartPow":124,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":193,"maxhp":540,"swordPow":19,"shieldPow":18,"heartPow":125,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":193,"maxhp":550,"swordPow":19,"shieldPow":18,"heartPow":125,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":196,"maxhp":556,"swordPow":19,"shieldPow":19,"heartPow":126,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":198,"maxhp":564,"swordPow":19,"shieldPow":19,"heartPow":127,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":200,"maxhp":566,"swordPow":19,"shieldPow":19,"heartPow":128,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":203,"maxhp":580,"swordPow":19,"shieldPow":19,"heartPow":131,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":205,"maxhp":592,"swordPow":20,"shieldPow":19,"heartPow":133,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":208,"maxhp":594,"swordPow":20,"shieldPow":20,"heartPow":135,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2}],
    stars: [[3,4],[4,5],[4,5],[4,6],[5,7],[6,8],[5,6],[6,8],[7,9],[6,12],[4,5],[4,5],[4,5],[4,6],[5,7],[5,7],[7,10],[7,11],[6,7],[4,11],[4,5],[4,6],[4,6],[4,6],[4,7],[5,9],[7,13],[7,9],[6,10],[4,10],[4,6],[4,5],[4,7],[6,9],[4,6],[5,7],[6,9],[5,10],[5,9],[8,15],[4,6],[4,6],[4,10],[5,7],[4,7],[7,10],[5,8],[5,8],[6,12],[6,29],[4,6],[4,5],[5,7],[5,7],[5,10],[6,9],[5,9],[6,8],[6,13],[8,41],[6,8],[4,5],[4,8],[6,8],[6,10],[6,10],[7,10],[7,10],[7,9],[6,16],[5,7],[4,5],[4,6],[6,9],[5,7],[6,9],[7,11],[5,7],[7,14],[9,24],[4,6],[5,10],[5,8],[5,7],[6,12],[6,13],[6,9],[7,9],[6,9],[7,25],[5,7],[4,10],[5,8],[5,7],[7,11],[6,8],[4,6],[5,7],[7,15],[8,29]],
    seedSalt: [99,122,1,7,11,0,3,0,0,0,0,11,0,0,0,1,3,0,0,0,9,2,1,0,2,0,1,3,0,0,8,0,1,0,0,1,0,0,0,0,0,0,24,1,0,15,0,0,0,0,10,0,6,5,0,2,0,0,0,0,9,0,2,0,3,34,0,0,0,0,118,1,10,11,19,9,10,0,0,0,0,28,0,0,3,0,6,0,0,0,0,13,0,0,0,10,0,0,0,0],
  },
  hard: {
    hp: [[2.19,25.16],[22.51,43.13],[19.15,28.33],[38.28,63.6],[30.04,66.99],[44.36,84.34],[61.34,103.94],[49.84,81.19],[102.25,127.23],[60.53,113.41]],
    atk: [[9.89,28.01],[93.93,47.76],[77.43,36.5],[123.77,35.55],[149.62,74],[108.1,76.11],[157.18,68.3],[132.53,74.63],[99.97,59.85],[132.85,72.79]],
    atkF: [9.89,16.16,28.78,18.96,27.42,28.9,18.52,23.04,28.01,28.01,93.93,52.97,106.54,34.98,57.15,38.36,19.37,38.35,47.76,47.76,77.43,69.99,94.23,40.8,144.77,51.07,45.16,33.93,36.5,36.5,123.77,51.04,158.81,106.47,71.33,80.97,39.95,43.94,35.55,35.55,149.62,405.43,102.48,83.76,81.1,85.28,42.01,268.64,74,74,108.1,141.62,102.92,84.87,40.16,86.62,44.95,45.14,76.11,76.11,157.18,97.99,92.92,83.06,59.86,77.65,99.2,40.29,68.3,68.3,132.53,217.62,119.05,73.1,132.17,92.18,62.84,100.82,74.63,74.63,84.97,81.6,135.74,98.08,145.83,96.82,113.17,54.06,50.87,50.87,132.85,207.17,121.41,63.71,74.58,83.97,98.59,88.12,72.79,72.79],
    boss: [0.48,0.32,1.25,0.69,1,0.98,0.82,0.99,1.16,1.08],
    bossAtk: [0.88,0.74,0.97,1.64,0.66,0.76,1.02,0.85,1.35,1.17],
    kit: [{"atk":2,"maxhp":20,"swordPow":1,"shieldPow":1,"heartPow":3,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":5,"maxhp":24,"swordPow":1,"shieldPow":1,"heartPow":4,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":7,"maxhp":32,"swordPow":2,"shieldPow":2,"heartPow":5,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":9,"maxhp":36,"swordPow":2,"shieldPow":2,"heartPow":7,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":11,"maxhp":46,"swordPow":3,"shieldPow":3,"heartPow":8,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":13,"maxhp":50,"swordPow":4,"shieldPow":3,"heartPow":9,"refund":0,"vamp":0,"zanshin":0,"swordLuck":0},{"atk":14,"maxhp":50,"swordPow":4,"shieldPow":3,"heartPow":10,"refund":0,"vamp":2,"zanshin":0,"swordLuck":0},{"atk":16,"maxhp":54,"swordPow":4,"shieldPow":4,"heartPow":12,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":18,"maxhp":58,"swordPow":5,"shieldPow":4,"heartPow":13,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":20,"maxhp":68,"swordPow":5,"shieldPow":5,"heartPow":14,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":22,"maxhp":72,"swordPow":5,"shieldPow":5,"heartPow":15,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":22,"maxhp":72,"swordPow":5,"shieldPow":5,"heartPow":16,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":24,"maxhp":78,"swordPow":6,"shieldPow":6,"heartPow":16,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":25,"maxhp":82,"swordPow":7,"shieldPow":6,"heartPow":17,"refund":1,"vamp":2,"zanshin":1,"swordLuck":1},{"atk":26,"maxhp":86,"swordPow":7,"shieldPow":6,"heartPow":19,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":26,"maxhp":88,"swordPow":7,"shieldPow":6,"heartPow":20,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":28,"maxhp":92,"swordPow":7,"shieldPow":6,"heartPow":20,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":29,"maxhp":98,"swordPow":7,"shieldPow":7,"heartPow":21,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":30,"maxhp":102,"swordPow":8,"shieldPow":7,"heartPow":22,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":30,"maxhp":108,"swordPow":8,"shieldPow":8,"heartPow":22,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":33,"maxhp":114,"swordPow":8,"shieldPow":8,"heartPow":24,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":34,"maxhp":120,"swordPow":8,"shieldPow":8,"heartPow":24,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":35,"maxhp":124,"swordPow":8,"shieldPow":8,"heartPow":25,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":37,"maxhp":128,"swordPow":8,"shieldPow":8,"heartPow":26,"refund":1,"vamp":2,"zanshin":1,"swordLuck":2},{"atk":38,"maxhp":130,"swordPow":9,"shieldPow":9,"heartPow":28,"refund":3,"vamp":3,"zanshin":1,"swordLuck":2},{"atk":40,"maxhp":134,"swordPow":9,"shieldPow":9,"heartPow":28,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":41,"maxhp":138,"swordPow":9,"shieldPow":9,"heartPow":29,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":42,"maxhp":142,"swordPow":9,"shieldPow":9,"heartPow":30,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":44,"maxhp":146,"swordPow":9,"shieldPow":9,"heartPow":31,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":45,"maxhp":148,"swordPow":9,"shieldPow":9,"heartPow":31,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":50,"maxhp":160,"swordPow":9,"shieldPow":9,"heartPow":34,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":52,"maxhp":160,"swordPow":10,"shieldPow":9,"heartPow":35,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":54,"maxhp":168,"swordPow":10,"shieldPow":10,"heartPow":35,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":55,"maxhp":170,"swordPow":11,"shieldPow":10,"heartPow":36,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":56,"maxhp":172,"swordPow":11,"shieldPow":10,"heartPow":36,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":58,"maxhp":176,"swordPow":11,"shieldPow":10,"heartPow":38,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":60,"maxhp":184,"swordPow":11,"shieldPow":11,"heartPow":38,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":61,"maxhp":186,"swordPow":11,"shieldPow":11,"heartPow":42,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":64,"maxhp":190,"swordPow":11,"shieldPow":11,"heartPow":42,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":65,"maxhp":198,"swordPow":11,"shieldPow":11,"heartPow":43,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":69,"maxhp":204,"swordPow":12,"shieldPow":12,"heartPow":44,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":69,"maxhp":214,"swordPow":12,"shieldPow":12,"heartPow":45,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":71,"maxhp":222,"swordPow":12,"shieldPow":12,"heartPow":48,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":73,"maxhp":226,"swordPow":12,"shieldPow":12,"heartPow":49,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":73,"maxhp":232,"swordPow":12,"shieldPow":12,"heartPow":51,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":75,"maxhp":238,"swordPow":12,"shieldPow":12,"heartPow":52,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":79,"maxhp":244,"swordPow":12,"shieldPow":12,"heartPow":52,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":81,"maxhp":248,"swordPow":13,"shieldPow":13,"heartPow":55,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":82,"maxhp":254,"swordPow":13,"shieldPow":13,"heartPow":56,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":84,"maxhp":262,"swordPow":13,"shieldPow":13,"heartPow":57,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":89,"maxhp":276,"swordPow":13,"shieldPow":13,"heartPow":61,"refund":3,"vamp":6,"zanshin":1,"swordLuck":2},{"atk":91,"maxhp":278,"swordPow":13,"shieldPow":13,"heartPow":61,"refund":3,"vamp":7,"zanshin":1,"swordLuck":2},{"atk":92,"maxhp":280,"swordPow":14,"shieldPow":13,"heartPow":62,"refund":3,"vamp":7,"zanshin":1,"swordLuck":2},{"atk":94,"maxhp":284,"swordPow":14,"shieldPow":14,"heartPow":62,"refund":3,"vamp":7,"zanshin":1,"swordLuck":2},{"atk":94,"maxhp":288,"swordPow":14,"shieldPow":14,"heartPow":63,"refund":4,"vamp":9,"zanshin":1,"swordLuck":2},{"atk":94,"maxhp":290,"swordPow":14,"shieldPow":14,"heartPow":63,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":97,"maxhp":298,"swordPow":14,"shieldPow":14,"heartPow":67,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":99,"maxhp":300,"swordPow":15,"shieldPow":14,"heartPow":68,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":102,"maxhp":304,"swordPow":15,"shieldPow":15,"heartPow":68,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":104,"maxhp":308,"swordPow":15,"shieldPow":15,"heartPow":69,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":113,"maxhp":318,"swordPow":15,"shieldPow":15,"heartPow":71,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":114,"maxhp":326,"swordPow":15,"shieldPow":15,"heartPow":72,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":117,"maxhp":326,"swordPow":15,"shieldPow":15,"heartPow":74,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":119,"maxhp":332,"swordPow":15,"shieldPow":15,"heartPow":76,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":121,"maxhp":338,"swordPow":15,"shieldPow":15,"heartPow":77,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":124,"maxhp":344,"swordPow":15,"shieldPow":15,"heartPow":78,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":124,"maxhp":354,"swordPow":16,"shieldPow":16,"heartPow":78,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":125,"maxhp":356,"swordPow":16,"shieldPow":16,"heartPow":79,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":127,"maxhp":362,"swordPow":16,"shieldPow":16,"heartPow":83,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":129,"maxhp":376,"swordPow":16,"shieldPow":16,"heartPow":85,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":133,"maxhp":380,"swordPow":16,"shieldPow":16,"heartPow":86,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":136,"maxhp":388,"swordPow":16,"shieldPow":16,"heartPow":89,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":138,"maxhp":392,"swordPow":16,"shieldPow":16,"heartPow":92,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":139,"maxhp":392,"swordPow":17,"shieldPow":16,"heartPow":95,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":141,"maxhp":402,"swordPow":17,"shieldPow":16,"heartPow":96,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":142,"maxhp":420,"swordPow":17,"shieldPow":17,"heartPow":96,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":143,"maxhp":424,"swordPow":17,"shieldPow":17,"heartPow":96,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":146,"maxhp":424,"swordPow":17,"shieldPow":17,"heartPow":98,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":147,"maxhp":444,"swordPow":17,"shieldPow":17,"heartPow":102,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":150,"maxhp":446,"swordPow":17,"shieldPow":17,"heartPow":105,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":158,"maxhp":456,"swordPow":18,"shieldPow":18,"heartPow":107,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":160,"maxhp":456,"swordPow":18,"shieldPow":18,"heartPow":108,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":164,"maxhp":464,"swordPow":18,"shieldPow":18,"heartPow":109,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":164,"maxhp":478,"swordPow":18,"shieldPow":18,"heartPow":109,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":169,"maxhp":486,"swordPow":18,"shieldPow":18,"heartPow":110,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":171,"maxhp":496,"swordPow":18,"shieldPow":18,"heartPow":111,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":175,"maxhp":512,"swordPow":18,"shieldPow":18,"heartPow":117,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":178,"maxhp":522,"swordPow":18,"shieldPow":18,"heartPow":117,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":179,"maxhp":526,"swordPow":18,"shieldPow":18,"heartPow":118,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":180,"maxhp":526,"swordPow":18,"shieldPow":18,"heartPow":120,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":186,"maxhp":544,"swordPow":18,"shieldPow":18,"heartPow":126,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":187,"maxhp":548,"swordPow":18,"shieldPow":18,"heartPow":127,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":187,"maxhp":562,"swordPow":19,"shieldPow":19,"heartPow":128,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":190,"maxhp":572,"swordPow":19,"shieldPow":19,"heartPow":128,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":194,"maxhp":572,"swordPow":20,"shieldPow":19,"heartPow":132,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":197,"maxhp":578,"swordPow":20,"shieldPow":20,"heartPow":132,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":197,"maxhp":598,"swordPow":20,"shieldPow":20,"heartPow":132,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":200,"maxhp":606,"swordPow":20,"shieldPow":20,"heartPow":133,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":203,"maxhp":610,"swordPow":20,"shieldPow":20,"heartPow":133,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2},{"atk":205,"maxhp":628,"swordPow":20,"shieldPow":20,"heartPow":141,"refund":6,"vamp":13,"zanshin":1,"swordLuck":2}],
    stars: [[10,13],[5,6],[5,6],[7,8],[6,7],[6,7],[7,9],[9,13],[9,14],[4,10],[4,5],[4,5],[4,5],[5,7],[5,7],[5,7],[7,11],[6,8],[7,9],[6,12],[4,6],[4,6],[4,5],[6,7],[5,6],[4,6],[6,7],[5,9],[5,6],[7,21],[4,5],[4,5],[4,5],[5,6],[4,5],[4,5],[6,9],[4,8],[5,7],[5,15],[4,5],[4,5],[4,6],[4,6],[5,7],[4,5],[7,16],[4,5],[4,5],[11,28],[4,6],[4,5],[4,6],[4,6],[6,8],[5,6],[5,8],[7,12],[5,10],[17,72],[4,6],[5,6],[4,6],[5,6],[7,15],[5,7],[4,7],[6,11],[6,7],[8,25],[4,7],[4,5],[5,6],[5,6],[5,6],[6,7],[7,9],[5,6],[8,13],[9,12],[4,6],[5,7],[4,6],[4,5],[5,6],[5,9],[5,6],[5,11],[4,8],[9,62],[4,6],[4,5],[6,8],[8,12],[6,10],[6,7],[4,5],[5,6],[7,16],[12,34]],
    seedSalt: [0,24,25,0,0,38,2,2,0,4,35,5,33,10,3,34,0,5,0,0,36,90,0,26,47,0,19,0,8,0,15,0,0,17,5,26,0,0,0,0,17,25,0,0,0,0,0,62,2,0,0,43,0,28,0,8,0,0,0,8,10,1,10,0,9,0,112,0,0,0,0,0,0,0,0,0,0,0,0,0,3,0,17,0,30,0,18,0,0,0,65,22,0,0,5,0,23,0,0,0],
  },
};
const okBal = b => b && Array.isArray(b.hp && b.hp[0]); // 形の違う古い表は使わない
const BALS = {};
for (const k of ['normal', 'hard']) {
  const src = root.BALANCE && (okBal(root.BALANCE[k]) ? root.BALANCE[k] : k === 'normal' && okBal(root.BALANCE) ? root.BALANCE : null);
  BALS[k] = Object.assign({ bossAtk: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] }, BAL_DEFAULT[k], src || {});
}
const balOf = S => BALS[diffOf(S)];
const BAL = BALS.normal; // 画面の飾り(タイトルの背景など)用

// ---- 敵の種類(数値は地下1階相当。実際は階に応じて強くなる) ----
// armor: {剣}がこの値に届かないと触れない / ghost: その線で先に1体倒していないと触れない(赤く光る攻撃直前は触れる)
// boom: 倒すとまわり8マスへの爆発ダメージ / heal: 毎ターンとなりの仲間を回復 / healAll: 毎ターン自分以外の全員を回復
// burn: 攻撃のたびに剣を灰にする本数 / drain: 攻撃のたびに自分のHPを最大の6%回復 / pierce: 盾を無視する / summon: 攻撃のたびに呼ぶ仲間
const ETYPES = {
  slime: { hp: 3, atk: 1, cd: 3, exp: 2 },
  bat: { hp: 2, atk: 1, cd: 2, exp: 2 },
  skel: { hp: 6, atk: 2, cd: 3, exp: 3 },
  bomb: { hp: 3, atk: 4, cd: 4, exp: 3, boom: 6 },
  beetle: { hp: 4, atk: 2, cd: 3, exp: 3, armor: 3 },
  ghost: { hp: 4, atk: 2, cd: 3, exp: 3, ghost: true },
  golem: { hp: 10, atk: 3, cd: 4, exp: 5 },
  shaman: { hp: 4, atk: 1, cd: 3, exp: 3, heal: 2 },
  fire: { hp: 3, atk: 2, cd: 2, exp: 3, burn: 1 },
  drake: { hp: 6, atk: 2, cd: 2, exp: 5 },
  king: { boss: true, hp: 16, atk: 3, cd: 3, exp: 12, summon: 'slime' },
  vampire: { boss: true, hp: 16, atk: 3, cd: 3, exp: 14, drain: true },
  general: { boss: true, hp: 16, atk: 4, cd: 3, exp: 16, armor: 3 },
  bombking: { boss: true, hp: 16, atk: 4, cd: 3, exp: 18, summon: 'bomb' },
  stag: { boss: true, hp: 16, atk: 4, cd: 3, exp: 18, armor: 3 },
  lich: { boss: true, hp: 16, atk: 4, cd: 3, exp: 20, ghost: true, summon: 'skel' },
  titan: { boss: true, hp: 16, atk: 3, cd: 4, exp: 22, pierce: true },
  priest: { boss: true, hp: 16, atk: 4, cd: 3, exp: 22, healAll: 2, summon: 'skel' },
  ifrit: { boss: true, hp: 16, atk: 4, cd: 3, exp: 24, burn: 3 },
  dragon: { boss: true, hp: 16, atk: 4, cd: 3, exp: 30, burn: 3, summon: 'fire' },
};
const ENAME = {
  slime: 'スライム', bat: 'コウモリ', skel: 'ガイコツ', bomb: 'バクダン', beetle: 'カブトムシ', ghost: 'ゴースト',
  golem: 'ゴーレム', shaman: 'まじない師', fire: '火の精', drake: 'ドラゴンの子',
  king: 'キングスライム', vampire: 'ヴァンパイア', general: 'ガイコツ将軍', bombking: 'バクダン大将', stag: 'クワガタ大将',
  lich: '亡霊の王', titan: '巨神像', priest: '大司祭', ifrit: 'イフリート', dragon: '魔竜',
};

// ---- 章(10階ごと)。enemies は出現の重み。新しい敵が主役で、前の章の敵も少し混ざる ----
const CHAPTERS = [
  { name: '苔の洞窟', star: 'slime', boss: 'king', enemies: { slime: 1 }, hint: '剣を集めて敵へ。{剣}がHP以上なら倒せる' },
  { name: 'コウモリの巣', star: 'bat', boss: 'vampire', enemies: { bat: 5, slime: 3 }, hint: '赤く光った敵から先に倒そう' },
  { name: '骨の回廊', star: 'skel', boss: 'general', enemies: { skel: 5, bat: 2, slime: 2 }, hint: 'ガイコツは硬い。剣を多めに拾おう' },
  { name: '火薬の坑道', star: 'bomb', boss: 'bombking', enemies: { bomb: 3, skel: 3, slime: 3, bat: 2 }, hint: 'バクダンの爆発で、まわりの敵も倒せる' },
  { name: '甲虫の森', star: 'beetle', boss: 'stag', enemies: { beetle: 5, skel: 2, bat: 2, bomb: 1.5 }, hint: '鎧の数値まで{剣}をためてから' },
  { name: '幽霊屋敷', star: 'ghost', boss: 'lich', enemies: { ghost: 4, slime: 3, skel: 2, beetle: 1.5, bomb: 1 }, hint: 'ゴーストは、先に1体倒した勢いで斬る' },
  { name: '岩の神殿', star: 'golem', boss: 'titan', enemies: { golem: 3, beetle: 2, ghost: 2, bat: 2, bomb: 1.5, slime: 2 }, hint: '一撃が重い。{盾}をためておこう' },
  { name: '呪いの祭壇', star: 'shaman', boss: 'priest', enemies: { shaman: 3, skel: 3, golem: 2, ghost: 2, bat: 2 }, hint: 'まじない師は回復役。真っ先に倒そう' },
  { name: '灼熱の底', star: 'fire', boss: 'ifrit', enemies: { fire: 4, bomb: 2, beetle: 2, shaman: 1.5, golem: 1.5, bat: 2 }, hint: '剣を灰にされる前に使い切ろう' },
  { name: '竜の巣', star: 'drake', boss: 'dragon', enemies: { drake: 4, fire: 2, ghost: 2, golem: 2, shaman: 1.5, beetle: 1.5, bomb: 1.5 }, hint: 'ステージ100に魔竜が待つ' },
];

// ステージの既定ルール。レッスンはこれを部分的に上書きする。
const STAGE_RULES = { enemyAct: true, refill: true, refillEnemies: true, stairs: true, walkEmpty: false, maxLen: P.maxLen };

function chapterOf(f) { return Math.min(9, Math.floor((Math.max(1, f) - 1) / CH_LEN)); }   // 0〜9(エンドレスは第10章の形をくり返す)
function chapterInfo(f) { return isEndless(f) ? ENDLESS : CHAPTERS[chapterOf(f)]; }
// ---- エンドレス(ステージ101〜): 挑戦のたびにランダムな盤面。全部の章の敵が混ざり、10ステージごとのボスは10体が順にめぐる ----
// 敵と勇者の数字は endGrow だけ伸ばし(どちらも同じ)、敵だけ endRel だけ手ごわくする(ゆっくり上がって頭打ち。1500を越えても勝てないほどにはならない)
const ENDLESS = { name: '果てなき深淵', enemies: { slime: 1, bat: 1.5, skel: 1.5, bomb: 1.5, beetle: 1.5, ghost: 1.5, golem: 1.5, shaman: 1.5, fire: 1.5, drake: 2 }, hint: 'どこまで行けるか。盤面は挑戦のたびに変わる' };
function isEndless(f) { return f > LAST_FLOOR; }
function endGrow(f) { return isEndless(f) ? 1 + (f - LAST_FLOOR) * P.endless.grow : 1; }
function endRel(f, k) { return isEndless(f) ? 1 + P.endless[k] * (1 - Math.exp(-(f - LAST_FLOOR) / P.endless.scale)) : 1; }
function baseFloor(f) { return isEndless(f) ? 9 * CH_LEN + floorInChapter(f) + 1 : f; } // 表を引くときの代わりのステージ(第10章の同じ位置)
function isBossFloor(f) { return f % CH_LEN === 0; }
function floorInChapter(f) { return (f - 1) % CH_LEN; }
function quotaFor(f) { return 5 + Math.floor(floorInChapter(f) / 3); }         // 5,5,5,6,6,6,7,7,7
function table(arr, f, ramp) { // 章ごとの [1階目, 9階目] を直線でつなぐ(ramp: 敵の表は第1章だけ introRamp のカーブ)
  const [a, b] = arr[chapterOf(f)], i = Math.min(8, floorInChapter(f));
  return a + (b - a) * rampT(i / 8, ramp && chapterOf(f) === 0);
}
function rampT(t, on) { return on ? Math.pow(t, P.introRamp) : t; }
function hpMul(f, S) { return table(balOf(S).hp, f, true) * endGrow(f) * endRel(f, 'relHp'); }
// 連撃の倍率(その線で、すでに倒した数 k)。{剣}×倍率 が実際の威力になる
function comboMul(k) { return Math.min(P.comboMax, 1 + P.comboStep * k); }
// このターンにボスへ与えられる残りのダメージ(ボス以外は制限なし)
function capLeft(e, dealt) { return e.boss ? Math.max(0, Math.ceil(e.maxhp * P.bossCap) - (dealt || 0)) : Infinity; }
// 鎧は勇者の{剣}で届く高さにする
function armorMul(f, S) { return hpMul(f, S); }
// 敵の攻撃の倍率。1〜100階は1階ごとの表(atkF。ボスの階は9階目と同じ)、なければ章ごとの2点の表
// pinch: ステージごとの攻撃の上乗せ(章の6〜10ステージ目。星3の最短の道すじが、HPぎりぎりでやっと通るように。tools/balance.js の pinch が割り出す。エンドレスには効かない)
function atkMul(f, S) { const B = balOf(S); return (B.atkF ? B.atkF[baseFloor(f) - 1] : table(B.atk, f, true)) * endGrow(f) * endRel(f, 'relAtk') * pinchOf(f, B); }
function pinchOf(f, B) { return !isEndless(f) && B.pinch && B.pinch[f - 1] || 1; }
function bossMul(f, S) { const B = balOf(S), c = chapterOf(f); return B.boss[Math.min(c, B.boss.length - 1)] || 1; }
function guardMax(h) { return Math.max(GUARD_MIN, Math.floor(h.maxhp / 2)); }
function coinValue(S) { return S.hero.coinPow; } // コインはレッスンにだけ出る

// ---- 疑似乱数(mulberry32)。状態は S.seed(32bit整数)----
function rnd(S) {
  let t = (S.seed = (S.seed + 0x6D2B79F5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(S, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(S) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function pickWeighted(S, w) {
  let tot = 0; for (const k in w) tot += w[k];
  let r = rnd(S) * tot;
  for (const k in w) { if (r < w[k]) return k; r -= w[k]; }
  return Object.keys(w)[0];
}
function newSeed() { return (Math.random() * 4294967296) | 0; } // レッスン用
// ステージの乱数の種。ステージ番号と難しさで決まる(毎回同じ盤面)
// seedSalt(balance.js)で、ステージごとに盤面を引き直せる(1本の線で倒し切れてしまう盤面などを避けるため。tools/balance.js reseed)
function stageSeed(no, diff) {
  const salt = ((BALS[diff === 'hard' ? 'hard' : 'normal'].seedSalt || [])[no - 1]) | 0;
  return (Math.imul(no, 2654435761) ^ (diff === 'hard' ? 0x5bd1e995 : 0x27d4eb2f) ^ Math.imul(salt, 0x9e3779b1)) | 0;
}

function newHero() {
  return { x: 2, y: 4, hp: P.heroHp, maxhp: P.heroHp, atk: P.heroAtk, guard: 0, gold: 0,
    swordPow: 1, heartPow: 3, coinPow: 1, shieldPow: 1, refund: 0, vamp: 0, zanshin: 0, swordLuck: 0 };
}
// そのステージの勇者(育たない。強さは balance.js の kit。HPは満タンから)
const KIT_KEYS = ['atk', 'maxhp', 'swordPow', 'shieldPow', 'heartPow', 'refund', 'vamp', 'zanshin', 'swordLuck'];
const GROW_KEYS = ['atk', 'maxhp', 'swordPow', 'shieldPow', 'heartPow', 'refund', 'vamp']; // エンドレスで敵と同じだけ伸ばす数字
function heroFor(no, diff) {
  const h = newHero(), k = (BALS[diff === 'hard' ? 'hard' : 'normal'].kit || [])[baseFloor(no) - 1];
  if (k) for (const key of KIT_KEYS) if (k[key] != null) h[key] = k[key];
  if (isEndless(no)) for (const key of GROW_KEYS) if (h[key]) h[key] = Math.round(h[key] * endGrow(no));
  h.hp = h.maxhp;
  return h;
}
// ステージを始める(やり直しも同じ: 毎回まったく同じ盤面から)
function buildStage(no, diff, sd) {
  const S = { mode: 'stage', v: SAVE_VERSION, diff, seed: sd, rules: Object.assign({}, STAGE_RULES),
    hero: heroFor(no, diff), floor: 0, grid: [], kills: 0, quota: 0, stairs: false, bossDead: false, overtime: 0, turn: 0,
    phase: 'play', reviveUsed: false, result: null, tut: null, stats: { kills: 0, bestCombo: 0, turns: 0 } };
  startFloor(S, no);
  return S;
}
// エンドレス(ステージ101〜)は、seed を渡さなければ挑戦のたびにランダムな盤面になる。
// そのときは「クリアできると確かめた盤面」だけを出す(solvable で最後まで遊んでみて、クリアできなければ別の種で作り直す)。
// seed を渡したとき(セーブの続き・シミュレーション)は、その盤面をそのまま作る
function newStage(no, diff, seed) {
  diff = diff === 'hard' ? 'hard' : 'normal'; no = Math.max(1, no | 0);
  if (!isEndless(no)) return buildStage(no, diff, stageSeed(no, diff));
  if (seed != null) return buildStage(no, diff, seed | 0);
  const base = newSeed();
  let S = null;
  for (let k = 0; k < P.endlessTries; k++) {
    S = buildStage(no, diff, (base + Math.imul(k, 0x9e3779b1)) | 0);
    // 最短クリアを探す。見つかれば解ける盤面で、そのターン数が星3の基準(ぎりぎりのライン)
    const r = minTurnSearch(S, P.endlessSearch);
    if (r) { S.par = [r.turns, r.turns + Math.max(2, Math.ceil(r.turns * 0.5))]; return S; }
    if (solvable(S)) return S; // 探索で見つからなくても解ける盤面なら使う(星なし)
  }
  return S; // まれに見つからなければ最後の盤面(ふつうは1〜2回で見つかる)
}

// ---- 解けるかの確認(上手な自動プレイ。tools/stage_sim.js の skilled と同じ考え方) ----
// 盤面と同じ乱数のまま、自動プレイで最後まで遊んでみる。クリアできれば、その手順どおりに遊べば必ず勝てる(= 解ける盤面)。
// 1回目はいつもいちばん良い線、2回目以降はときどき2番手の線も選んで、別の道すじも試す。
function botScore(S, p, R) {
  const h = S.hero; let sc = 0;
  for (const key in R.marks) { if (R.marks[key] !== 'kill') continue; const [x, y] = key.split(',').map(Number); sc += S.grid[y][x].boss ? 400 : 40 + (S.stairs ? 0 : 10); }
  if (R.bump && R.bump.dmg) { const e = S.grid[R.bump.y][R.bump.x]; sc += (e.boss ? 160 : 25) * R.bump.dmg / e.maxhp; }
  if (R.taken >= h.hp) sc -= 1e5;
  sc -= 70 * R.taken / h.hp;
  sc += 40 * Math.min(R.heal, h.maxhp - h.hp) / h.maxhp;
  if (!R.incoming) sc += 0.5 * R.guardGain;
  if (R.stairs) sc += 130 + 25 * S.overtime + (h.hp < h.maxhp * 0.4 ? 60 : 0);
  return sc - p.length * 0.05;
}
function botCandidates(S, width, count = 4) { // 点の高い順に、終点のちがう線を最大 count 本
  const h = S.hero, out = []; let layer = [[]];
  for (let d = 0; d < 22 && layer.length; d++) {
    const next = [];
    for (const pth of layer) {
      const last = pth.length ? pth[pth.length - 1] : [h.x, h.y];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = last[0] + dx, y = last[1] + dy;
        if (!canAdd(S, pth, x, y)) continue;
        const p = pth.concat([[x, y]]), R = sim(S, p), sc = botScore(S, p, R);
        out.push({ p, sc });
        if (!R.ended) next.push({ p, k: sc + R.pool * 4 });
      }
    }
    next.sort((a, b) => b.k - a.k); layer = next.slice(0, width).map(o => o.p);
  }
  if (out.length) out.push({ p: [], sc: botScore(S, [], sim(S, [])) + 20 }); // 力をためる
  out.sort((a, b) => b.sc - a.sc);
  const seen = new Set(), res = [];
  for (const o of out) { const end = o.p[o.p.length - 1] + ''; if (seen.has(end)) continue; seen.add(end); res.push(o.p); if (res.length >= count) break; }
  if (!res.length) res.push([]);
  return res;
}
// ---- 階段への道: 敵と岩を通らずに階段まで行ける一番短い道(なければ null)。「階段へ」ボタンと最短探索で使う ----
function stairsPath(S) {
  if (!S || S.phase !== 'play' || !S.stairs || !S.rules.stairs) return null;
  let goal = null; eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.k === 'stairs') goal = x + ',' + y; });
  if (!goal) return null;
  const h = S.hero, from = { [h.x + ',' + h.y]: null }, q = [[h.x, h.y]];
  while (q.length) {
    const [x, y] = q.shift();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy, k = nx + ',' + ny;
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= GW || ny >= GH || k in from) continue;
      const t = S.grid[ny][nx];
      if (t && (t.k === 'enemy' || t.k === 'rock')) continue;
      if (!t && !S.rules.walkEmpty) continue;
      if (gapBlocked(S, x, y, nx, ny)) continue;
      from[k] = x + ',' + y;
      if (k === goal) {
        const p = []; for (let c = k; c && c !== h.x + ',' + h.y; c = from[c]) p.unshift(c.split(',').map(Number));
        for (let i = 0; i < p.length; i++) if (!canAdd(S, p.slice(0, i), p[i][0], p[i][1])) return null;
        return p;
      }
      if (!t || t.k !== 'stairs') q.push([nx, ny]);
    }
  }
  return null;
}
// ---- 最短クリアの探索(星3の基準づくり) ----
// 1ターンごとに有望な線をいくつも試して盤面を枝分かれさせ、クリアに近い盤面だけを残して先を読む。
// 乱数は状態に入っているので、見つかった手順どおりに動けば同じターン数で必ずクリアできる(= 星3がぎりぎり取れるライン)
function stateKey(S) {
  let k = S.hero.x + ',' + S.hero.y + '|' + S.kills + '|' + S.hero.hp + '|' + S.hero.guard + '|' + (S.hero.charge || 0) + '|';
  eachCell((x, y) => { const t = S.grid[y][x]; k += t ? t.k.charAt(0) + (t.k === 'enemy' ? t.hp + ':' + t.cd : '') : '.'; });
  return k;
}
function progressOf(S) { // クリアに近いほど高い
  const h = S.hero; let v = 0;
  if (isBossFloor(S.floor) && S.mode === 'stage') { const b = findBoss(S); v += b ? (1 - b.hp / b.maxhp) * 1200 : 1200; }
  else v += Math.min(S.kills, S.quota) * 200;
  if (S.stairs) v += stairsPath(S) ? 4000 : 2000;
  return v + 60 * h.hp / h.maxhp + 2 * (h.charge || 0);
}
function minTurnSearch(S0, o) {
  o = Object.assign({ beam: 40, branch: 5, width: 14, maxTurns: 40 }, o || {});
  const clone = X => { const T = JSON.parse(JSON.stringify(X)); T.rules = Object.assign({}, X.rules); return T; };
  let layer = [clone(S0)];
  for (let d = 1; d <= o.maxTurns && layer.length; d++) {
    const next = [], seen = new Set();
    for (const S of layer) {
      const cands = botCandidates(S, o.width, o.branch), route = stairsPath(S);
      if (route) cands.unshift(route);
      for (const p of cands) {
        const T = clone(S); for (const _ of turn(T, p)) { }
        if (T.phase === 'clear') return { turns: d };
        if (T.phase !== 'play') continue;
        const k = stateKey(T); if (seen.has(k)) continue; seen.add(k);
        next.push({ T, v: progressOf(T) });
      }
    }
    next.sort((a, b) => b.v - a.v); layer = next.slice(0, o.beam).map(x => x.T);
  }
  return null;
}
function solvable(S0, tries = P.solveTries) {
  for (let t = 0; t < tries; t++) {
    const S = JSON.parse(JSON.stringify(S0)); S.rules = Object.assign({}, STAGE_RULES);
    for (let n = 0; S.phase === 'play' && n < 80; n++) {
      const c = botCandidates(S, P.solveWidth), i = t && ((n * 7 + t * 3) % 4 === 0) ? 1 : 0; // 2回目以降はときどき2番手
      for (const _ of turn(S, c[Math.min(i, c.length - 1)])) { }
    }
    if (S.phase === 'clear') return true;
  }
  return false;
}
// ---- 星: クリアしたターン数で決まる。[星3の上限, 星2の上限] は balance.js の stars(自動プレイで割り出す) ----
function starTurns(no, diff, S) {
  if (isEndless(no)) return (S && S.par) || [99, 99]; // エンドレスは盤面ごとの基準
  const t = (BALS[diff === 'hard' ? 'hard' : 'normal'].stars || [])[no - 1]; return t || [99, 99];
}
function starsFor(no, diff, turns, S) { const [t3, t2] = starTurns(no, diff, S); return turns <= t3 ? 3 : turns <= t2 ? 2 : 1; }
// ---- ステージ選択: どのステージが選べるか。prog = { ステージ番号: { stars, best } }(その難しさの記録) ----
function totalStars(prog) { let n = 0; for (const k in prog || {}) n += (prog[k] && prog[k].stars) || 0; return n; }
function cleared(prog, no) { return !!(prog && prog[no] && prog[no].stars > 0); }
// 章 c(0〜9)が開いているか: 前の章のボスを倒していれば開く(星の数は関係しない)
function chapterOpen(prog, c) { return c === 0 || cleared(prog, c * CH_LEN); }
// ステージが選べるか: 章が開いていて、章の中では前のステージをクリアしている
function stageOpen(prog, no) {
  const c = chapterOf(no), i = floorInChapter(no);
  return chapterOpen(prog, c) && (i === 0 || cleared(prog, no - 1));
}

function eachCell(fn) { for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) fn(x, y); }
function countEnemies(S) { let n = 0; eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.k === 'enemy') n++; }); return n; }
function findBoss(S) { let b = null; eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.boss) b = t; }); return b; }
function emptyGrid() { const g = []; for (let y = 0; y < GH; y++) g.push(new Array(GW).fill(null)); return g; }
function dist(a, h) { return Math.max(Math.abs(a[0] - h.x), Math.abs(a[1] - h.y)); }
function neighbors(x, y) {
  const r = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue; const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < GW && ny < GH) r.push([nx, ny]);
  }
  return r;
}

// 階の強さに合わせて敵を作る(数値の倍率は balance.js の表)
function makeEnemy(S, type) {
  const f = S.floor;
  if (!type) { // 鎧の敵とゴーストは盤面に2体まで(並ぶと壁になって先へ進めなくなるため)
    const w = Object.assign({}, chapterInfo(f).enemies), n = {};
    eachCell((x, y) => { const t = S.grid[y] && S.grid[y][x]; if (t && t.k === 'enemy' && !t.boss) n[t.type] = (n[t.type] || 0) + 1; });
    for (const k of Object.keys(w)) if ((ETYPES[k].armor || ETYPES[k].ghost) && (n[k] || 0) >= 2 && Object.keys(w).length > 1) delete w[k];
    type = pickWeighted(S, w);
  }
  const A = S.adapt || { hp: 1, atk: 1, armor: 1 };
  const bf = isBossFloor(f) ? balOf(S).bossAtk[Math.min(9, chapterOf(f))] * (isEndless(f) ? P.endless.bossAtk : 1) : 1; // ボスの階はボスもお供も攻撃が重い
  const B = ETYPES[type], hm = hpMul(f, S) * A.hp * (f === 1 ? dp(S).firstFloorHp : 1) * (1 + (S.overtime || 0) * 0.02), am = atkMul(f, S) * A.atk * bf * (1 + (S.overtime || 0) * 0.01);
  const e = { k: 'enemy', type, name: ENAME[type], hp: Math.max(1, Math.round(B.hp * hm * (B.boss ? bossMul(f, S) : 1))), atk: Math.max(1, Math.round(B.atk * am)),
    cdMax: B.cd };
  if (B.boss) e.boss = true;
  if (B.armor) e.armor = Math.max(2, Math.round(B.armor * armorMul(f, S) * A.armor));
  if (B.boom) e.boom = Math.round(B.boom * hm);
  if (B.heal) e.heal = Math.max(1, Math.round(B.heal * hm));
  if (B.healAll) e.healAll = Math.max(1, Math.round(B.healAll * hm));
  for (const k of ['ghost', 'burn', 'drain', 'pierce', 'summon']) if (B[k]) e[k] = B[k];
  e.maxhp = e.hp; e.cd = e.cdMax;
  return e;
}
// レッスン用: 数値を指定して敵を作る
function makeEnemyFrom(spec) {
  const e = Object.assign({ k: 'enemy', cdMax: 3, exp: 2 }, spec);
  e.name = e.name || ENAME[e.type];
  e.maxhp = e.hp; if (e.cd == null) e.cd = e.cdMax;
  if (e.type === 'bomb' && e.boom == null) e.boom = e.atk;
  return e;
}
function bossTypeFor(f) {
  if (isEndless(f)) return CHAPTERS[(f / CH_LEN - 1) % CHAPTERS.length].boss; // エンドレスはボスが順にめぐる
  return CHAPTERS[chapterOf(f)].boss;
}

function genTile(S, drop) {
  const f = S.floor, h = S.hero, n = countEnemies(S), boss = isBossFloor(f) && S.mode === 'stage';
  if (S.rules.refillEnemies && !(S.stairs && drop)) {
    const i = floorInChapter(f), c = Math.min(chapterOf(f), 9);
    const minE = boss ? 2 : 3, maxE = boss ? 5 : Math.min(4 + Math.floor(i / 3) + (c >= 5 ? 1 : 0), 7);
    let pE = 0.24 + 0.015 * i + 0.01 * c;
    if (n < minE) pE = 1; if (n >= maxE) pE = 0;
    if (rnd(S) < pE) return S.mode === 'stage' ? makeEnemy(S) : makeEnemyFrom(Object.assign({ type: 'slime' }, ETYPES.slime));
  }
  const w = { sword: P.wSword + P.wSwordLuck * h.swordLuck, heart: S.mode === 'stage' ? curve('heart', f, S) : P.wHeart, shield: P.wShield };
  return { k: pickWeighted(S, w) };
}

// ---- 地形(2階から)。岩はその階のあいだ残り、どの道を通るか・誰から倒すかを考えさせる ----
// 岩と岩の「ななめのすき間」もすり抜けられない(gapBlocked)。バクダンの爆発で、となりの岩は壊せる。
function rocksFor(f) {
  if (f < 2) return 0;
  const i = floorInChapter(f), c = chapterOf(f);
  if (isBossFloor(f)) return 4 + (c >= 5 ? 1 : 0);
  return Math.min(7, 3 + Math.floor(i / 3) + (c >= 2 ? 1 : 0) + (c >= 6 ? 1 : 0)); // 3〜7個
}
const isRock = (S, x, y) => x >= 0 && y >= 0 && x < GW && y < GH && !!S.grid[y][x] && S.grid[y][x].k === 'rock';
function gapBlocked(S, ax, ay, bx, by) { return ax !== bx && ay !== by && isRock(S, bx, ay) && isRock(S, ax, by); }
function rockPattern(S, n, h) {
  const cells = [], add = (x, y) => { if (x >= 0 && y >= 0 && x < GW && y < GH && !(x === h.x && y === h.y) && !cells.some(c => c[0] === x && c[1] === y)) cells.push([x, y]); };
  const kind = Math.floor(rnd(S) * 4), ri = k => Math.floor(rnd(S) * k);
  if (kind === 0) { // まっすぐな壁(すき間が1つ)
    const vert = rnd(S) < 0.5, line = 1 + ri(4), gap = ri(GW);
    for (let i = 0; i < GW; i++) if (i !== gap) vert ? add(line, i) : add(i, line);
  } else if (kind === 1) { // L字の壁
    const cx = 1 + ri(4), cy = 1 + ri(4), dx = rnd(S) < 0.5 ? 1 : -1, dy = rnd(S) < 0.5 ? 1 : -1, len = 2 + ri(2);
    add(cx, cy); for (let i = 1; i <= len; i++) { add(cx + dx * i, cy); add(cx, cy + dy * i); }
  } else if (kind === 2) { // ななめの壁(すき間はすり抜けられない)
    const sx = ri(GW), up = rnd(S) < 0.5;
    for (let i = 0; i < GW; i++) add(up ? sx + i : sx - i, 1 + i);
  } else { // 柱を点々と
    for (let i = 0; i < n; i++) add(ri(GW), ri(GH));
  }
  shuffle(S, cells);
  while (cells.length < n) add(ri(GW), ri(GH));
  return cells.slice(0, n);
}
// 勇者から岩以外の全マスへ行けるか(ななめのすき間の決まりも含めて)。skip のマスは通れないものとして数える
function allReachable(S, h, skip) {
  const start = skip === h.x + ',' + h.y ? null : [h.x, h.y];
  let open = 0, first = start; eachCell((x, y) => { if (!isRock(S, x, y) && skip !== x + ',' + y) { open++; if (!first) first = [x, y]; } });
  const seen = new Set([first[0] + ',' + first[1]]), q = [first];
  while (q.length) {
    const [x, y] = q.pop();
    for (const [nx, ny] of neighbors(x, y)) {
      const k = nx + ',' + ny;
      if (seen.has(k) || k === skip || isRock(S, nx, ny) || gapBlocked(S, x, y, nx, ny)) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  return seen.size === open;
}
// どの1マスがふさがっても(敵が居座っても)残りがつながっているか。袋小路や「出口が1つだけの壁」を作らない
function noChokepoint(S, h) {
  let ok = true;
  eachCell((x, y) => { if (ok && !isRock(S, x, y) && !allReachable(S, h, x + ',' + y)) ok = false; });
  return ok;
}
function placeRocks(S, f) {
  const h = S.hero;
  for (let n = rocksFor(f); n > 0; n--) { // 条件に合う形が見つからなければ、岩を1つ減らしてやり直す
    for (let tries = 0; tries < 30; tries++) {
      const cells = rockPattern(S, n, h);
      for (const [x, y] of cells) S.grid[y][x] = { k: 'rock' };
      // 勇者のまわりが岩だらけにならないように(最初の一手は選べるように)
      const free = neighbors(h.x, h.y).filter(([x, y]) => !isRock(S, x, y) && !gapBlocked(S, h.x, h.y, x, y)).length;
      if (free >= 3 && allReachable(S, h) && noChokepoint(S, h)) return;
      for (const [x, y] of cells) S.grid[y][x] = null;
    }
  }
}
// 力をためる: 勇者をタップしてひと休みすると、となりの岩が砕け、次の線の{剣}が「もとの{剣}の半分」ずつ増える(重ねられる)。
// 動けないとき(詰み防止)にも、重い敵に備えるときにも使う
function chargeBonus(h) { return Math.ceil(h.atk * 0.5 * (h.charge || 0)); }

function startFloor(S, f) {
  const h = S.hero;
  S.floor = f; S.kills = 0; S.quota = quotaFor(f); S.stairs = false; S.bossDead = false; S.overtime = 0; S.phase = 'play'; S.tut = null;
  S.drops = {};
  S.adapt = { hp: 1, atk: 1, armor: 1 }; // ステージの敵の強さは、ステージ番号と難しさだけで決まる
  S.grid = emptyGrid();
  if (S.mode === 'stage' && f >= 2) placeRocks(S, f);
  const order = []; eachCell((x, y) => { if (!(x === h.x && y === h.y) && !S.grid[y][x]) order.push([x, y]); });
  if (isBossFloor(f)) { // ボスは勇者から一番遠い所に
    order.sort((a, b) => dist(b, h) - dist(a, h));
    const bc = order[0];
    S.grid[bc[1]][bc[0]] = makeEnemy(S, bossTypeFor(f));
  }
  for (const [x, y] of shuffle(S, order.slice())) if (!S.grid[y][x]) S.grid[y][x] = genTile(S);
  if (S.mode === 'stage') eachCell((x, y) => { // はじめの敵の構えをばらす
    const t = S.grid[y][x];
    const o = dp(S).openCd;
    if (t && t.k === 'enemy' && !t.boss && t.cdMax > o) t.cd = o + Math.floor(rnd(S) * (t.cdMax - o + 1));
  });
  if (f === 1) { // 導入: 最初の一手を必ず気持ちよく決められる盤面
    h.x = 2; h.y = 4; S.grid[4][2] = null;
    S.grid[3][2] = { k: 'sword' }; S.grid[2][3] = { k: 'sword' }; S.grid[2][4] = { k: 'sword' };
    const e = S.grid[1][4] = makeEnemy(S, 'slime');
    e.hp = e.maxhp = ETYPES.slime.hp; e.cd = e.cdMax; // 用意した最初の一手({剣}5)で必ず倒せる
    S.tut = [[2, 3], [3, 2], [4, 2], [4, 1]];
    if (S.mode === 'stage') { // 最初の敵の数を抑える(多い分は剣に)
      let n = 0, max = dp(S).firstFloorEnemies;
      eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.k === 'enemy' && t !== e) { if (++n >= max) S.grid[y][x] = { k: 'sword' }; } });
    }
  }
}

// ---- 先読み（なぞっている最中の予測。盤面は書き換えない）----
function sim(S, path) {
  const h = S.hero, gmax = guardMax(h);
  const R = { pool: h.atk + chargeBonus(h), total: h.atk + chargeBonus(h), heal: 0, gold: 0, guard: h.guard, guardGain: 0, kills: 0, bump: null, clang: false, stairs: false, ended: false, marks: {}, taken: 0, incoming: 0, dealt: 0 };
  const hp = new Map(), dead = new Set(), bossDealt = new Map();
  const getHp = e => hp.has(e) ? hp.get(e) : e.hp;
  const dealTo = (e, d) => { if (e.boss) bossDealt.set(e, (bossDealt.get(e) || 0) + d); };
  const kill = (e, x, y) => {
    dead.add(e); R.kills++; R.pool += h.refund; R.total += h.refund; R.heal += h.vamp; R.marks[x + ',' + y] = 'kill';
    if (e.type === 'bomb') for (const [nx, ny] of neighbors(x, y)) {
      const t = S.grid[ny][nx];
      if (t && t.k === 'enemy' && !dead.has(t)) { const d = Math.min(e.boom, capLeft(t, bossDealt.get(t))), v = getHp(t) - d; dealTo(t, d); if (v <= 0) kill(t, nx, ny); else { hp.set(t, v); R.marks[nx + ',' + ny] = 'hurt'; } }
    }
  };
  for (const [x, y] of path) {
    const t = S.grid[y][x];
    if (!t || dead.has(t)) continue;
    if (t.k === 'sword') { R.pool += h.swordPow; R.total += h.swordPow; }
    else if (t.k === 'heart') R.heal += h.heartPow;
    else if (t.k === 'coin') R.gold += coinValue(S);
    else if (t.k === 'shield') { R.guard += h.shieldPow; R.guardGain += h.shieldPow; }
    else if (t.k === 'stairs') { R.stairs = true; R.ended = true; break; }
    else if (t.k === 'enemy') {
      const v = getHp(t), mul = comboMul(R.kills), eff = Math.floor(R.pool * mul);
      if ((t.armor && eff < t.armor) || (t.ghost && R.kills === 0 && !solid(t, S))) { R.clang = true; R.ended = true; R.bump = { x, y, dmg: 0 }; break; }
      const cap = capLeft(t, bossDealt.get(t));
      if (eff >= v && v <= cap) { R.pool -= Math.ceil(v / mul); R.dealt += v; dealTo(t, v); kill(t, x, y); }
      else { const d = Math.min(eff, cap); hp.set(t, v - d); dealTo(t, d); R.bump = { x, y, dmg: d, capped: eff > cap }; R.dealt += d; R.pool = 0; R.ended = true; break; }
    }
  }
  R.mul = comboMul(R.kills); R.eff = Math.floor(R.pool * R.mul); // 次の一撃の倍率と威力(画面の表示用)
  if (h.zanshin && !R.stairs) R.guard += Math.floor(R.pool / 2);
  R.guard = Math.min(gmax, R.guard);
  R.cleared = S.mode === 'lesson' && goalWouldClear(S, dead);
  let pierce = 0;
  if (!R.stairs && !R.cleared && S.rules.enemyAct) eachCell((x, y) => {
    const t = S.grid[y][x];
    if (t && t.k === 'enemy' && !dead.has(t) && t.cd - 1 <= 0) { R.incoming += t.atk; if (t.pierce) pierce += t.atk; }
  });
  R.taken = pierce + Math.max(0, R.incoming - pierce - R.guard);
  return R;
}
function goalWouldClear(S, dead) {
  let left = 0, bossLeft = false;
  eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.k === 'enemy' && !dead.has(t)) { left++; if (t.boss) bossLeft = true; } });
  return S.goal === 'boss' ? !bossLeft && !!findBoss(S) : S.goal === 'killAll' ? left === 0 : false;
}

// 次のマスを道すじに足せるか。足せない理由も返す(画面の案内用)。
function addCheck(S, path, x, y) {
  const h = S.hero;
  if (x < 0 || y < 0 || x >= GW || y >= GH) return { ok: false };
  if (x === h.x && y === h.y) return { ok: false };
  const last = path.length ? path[path.length - 1] : [h.x, h.y];
  if (Math.max(Math.abs(last[0] - x), Math.abs(last[1] - y)) !== 1) return { ok: false };
  for (const p of path) if (p[0] === x && p[1] === y) return { ok: false, why: 'twice' };
  if (S.rules.maxLen && path.length >= S.rules.maxLen) return { ok: false, why: 'len', max: S.rules.maxLen };
  const t = S.grid[y][x];
  if (t && t.k === 'rock') return { ok: false, why: 'rock' };
  if (gapBlocked(S, last[0], last[1], x, y)) return { ok: false, why: 'gap' };
  if (!t && !S.rules.walkEmpty) return { ok: false };
  const R = sim(S, path);
  if (R.ended) return { ok: false, why: 'ended' };
  if (t && t.k === 'enemy' && R.marks[x + ',' + y] !== 'kill') {
    if (R.pool <= 0) return { ok: false, why: 'nopower' };
    if (t.armor && R.eff < t.armor) return { ok: false, why: 'armor', armor: t.armor, pool: R.eff };
    if (t.ghost && R.kills === 0 && !solid(t, S)) return { ok: false, why: 'ghost' };
  }
  return { ok: true };
}
function canAdd(S, path, x, y) { return addCheck(S, path, x, y).ok; }
// ゴーストは攻撃の直前(赤く光っているとき)だけ実体化して、連撃なしでも触れられる
function solid(t, S) { return S.rules.enemyAct && t.cd <= 1; }
// 勇者がどこにも進めないか。そのときは勇者をタップしてひと休み(1ターン進める)できる。
function hasMove(S) { const h = S.hero; for (const [x, y] of neighbors(h.x, h.y)) if (canAdd(S, [], x, y)) return true; return false; } // canAdd がすき間も見る
function goalCleared(S) {
  if (S.mode !== 'lesson') return false;
  if (S.goal === 'boss') return S.bossDead;
  if (S.goal === 'killAll') return countEnemies(S) === 0;
  return false; // 'stairs' は階段をくだった時点で判定する
}

// ---- 1ターンの進行。盤面を書き換えながら、演出用の出来事を順に返す ----
function* turn(S, path) {
  const h = S.hero, c = { pool: h.atk + chargeBonus(h), combo: 0, n: 0 };
  if (path.length) h.charge = 0;
  else { // その場でひと休み → 力をためる。となりの岩も砕ける
    const rubble = neighbors(h.x, h.y).filter(([x, y]) => isRock(S, x, y));
    for (const [x, y] of rubble) S.grid[y][x] = null;
    h.charge = (h.charge || 0) + 1;
    yield { t: 'charge', bonus: chargeBonus(h), rubble };
  }
  const eff = () => Math.floor(c.pool * comboMul(c.combo)), mul = () => comboMul(c.combo);
  c.bossDealt = new Map(); // このターンにボスへ与えたダメージ(上限つき)
  let stairs = false;
  S.turn++; S.stats.turns++;
  for (const [x, y] of path) {
    const t = S.grid[y][x];
    if (!t || t.k === 'ash') { if (t) S.grid[y][x] = null; h.x = x; h.y = y; yield { t: 'move', x, y }; continue; } // 灰は踏むと消える(勇者の足元に残さない。あとで補充される)
    if (t.k === 'floor') { S.grid[y][x] = null; h.x = x; h.y = y; yield { t: 'move', x, y }; continue; } // 何もないマス(通ったあとは敵がわくこともある)
    if (t.k === 'enemy') {
      if (t.armor && eff() < t.armor) { yield { t: 'clang', x, y }; break; }
      if (t.ghost && c.combo === 0 && !solid(t, S)) { yield { t: 'clang', x, y, ghost: true }; break; }
      const m = mul(), cap = capLeft(t, c.bossDealt.get(t));
      if (eff() >= t.hp && t.hp <= cap) {
        const d = t.hp; c.pool -= Math.ceil(d / m); t.hp = 0;
        yield { t: 'hit', x, y, e: t, dmg: d, kill: true, mul: m, pool: eff() };
        yield* killEnemy(S, x, y, t, c);
        h.x = x; h.y = y; yield { t: 'move', x, y, pool: eff(), mul: mul() };
      } else {
        const d = Math.min(eff(), cap), capped = eff() > cap; t.hp -= d; c.pool = 0;
        if (t.boss) c.bossDealt.set(t, (c.bossDealt.get(t) || 0) + d);
        yield { t: 'hit', x, y, e: t, dmg: d, kill: false, mul: m, pool: 0, capped };
        break;
      }
    } else {
      S.grid[y][x] = null; h.x = x; h.y = y; c.n++;
      yield { t: 'move', x, y };
      let val = 0;
      if (t.k === 'sword') { c.pool += h.swordPow; val = h.swordPow; }
      else if (t.k === 'heart') { val = Math.min(h.heartPow, h.maxhp - h.hp); h.hp += val; }
      else if (t.k === 'coin') { val = coinValue(S); h.gold += val; }
      else if (t.k === 'shield') { val = Math.min(h.shieldPow, guardMax(h) - h.guard); h.guard += val; }
      else if (t.k === 'stairs') stairs = true;
      yield { t: 'pick', k: t.k, x, y, n: c.n, val, pool: eff(), mul: mul() };
      if (stairs) break;
    }
  }
  if (c.combo > S.stats.bestCombo) S.stats.bestCombo = c.combo;
  if (stairs) {
    S.phase = 'clear';
    if (S.mode === 'stage') S.result = { turns: S.turn, stars: isEndless(S.floor) && !S.par ? 0 : starsFor(S.floor, S.diff, S.turn, S) }; // クリアしたターン数で星(エンドレスは盤面ごとの基準。なければ星なし)
    yield { t: 'descend' };
    return;
  }
  if (h.zanshin && c.pool > 1) {
    const g = Math.min(Math.floor(c.pool / 2), guardMax(h) - h.guard);
    if (g > 0) { h.guard += g; yield { t: 'zanshin', val: g }; }
  }
  if (goalCleared(S)) { S.phase = 'clear'; yield { t: 'clear' }; return; } // レッスン: 目標を達成したら敵の番を待たずに終わる
  // 敵の番
  if (S.rules.enemyAct) {
    const list = [];
    eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.k === 'enemy') list.push([x, y, t]); });
    for (const a of list) a[2].cd--;
    const healed = [];
    for (const [x, y, e] of list) {
      if (e.heal) for (const [nx, ny] of neighbors(x, y)) {
        const t = S.grid[ny][nx];
        if (t && t.k === 'enemy' && t.hp < t.maxhp) { t.hp = Math.min(t.maxhp, t.hp + e.heal); healed.push([nx, ny]); }
      }
      if (e.healAll) for (const [ax, ay, t] of list) if (t !== e && t.hp > 0 && t.hp < t.maxhp) { t.hp = Math.min(t.maxhp, t.hp + e.healAll); healed.push([ax, ay]); }
    }
    if (healed.length) yield { t: 'heal', cells: healed };
    for (const [x, y, e] of list) {
      if (e.cd > 0) continue;
      e.cd = e.cdMax;
      const bomb = e.type === 'bomb';
      if (bomb) S.grid[y][x] = null;
      const dmg = e.atk, ab = e.pierce ? 0 : Math.min(h.guard, dmg);
      h.guard -= ab; h.hp -= dmg - ab;
      yield { t: 'attack', x, y, e, dmg: dmg - ab, absorbed: ab, bomb, pierce: !!e.pierce };
      if (h.hp <= 0) { h.hp = 0; S.phase = S.mode === 'lesson' ? 'fail' : 'dead'; S.failReason = 'dead'; S.killedBy = e.type; yield { t: 'dead' }; return; }
      if (e.drain && e.hp < e.maxhp) { const v = Math.min(e.maxhp - e.hp, Math.ceil(e.maxhp * 0.06)); e.hp += v; yield { t: 'drain', x, y, val: v }; }
      if (e.summon) {
        const cs = []; eachCell((cx, cy) => { const t = S.grid[cy][cx]; if (t && t.k !== 'enemy' && t.k !== 'stairs' && t.k !== 'rock') cs.push([cx, cy]); });
        if (cs.length && countEnemies(S) < 5) {
          const [cx, cy] = cs[Math.floor(rnd(S) * cs.length)];
          S.grid[cy][cx] = S.mode === 'stage' ? makeEnemy(S, e.summon) : makeEnemyFrom(Object.assign({ type: e.summon }, ETYPES[e.summon]));
          yield { t: 'summon', x: cx, y: cy, type: e.summon };
        }
      }
      if (e.burn) {
        const cs = []; eachCell((cx, cy) => { const t = S.grid[cy][cx]; if (t && t.k === 'sword') cs.push([cx, cy]); });
        const burn = shuffle(S, cs).slice(0, e.burn);
        for (const [cx, cy] of burn) S.grid[cy][cx] = { k: 'ash' };
        if (burn.length) yield { t: 'burn', cells: burn };
      }
    }
  }
  yield* afterEnemies(S);
  if (S.limit && S.turn >= S.limit && S.phase === 'play') { S.phase = 'fail'; S.failReason = 'turns'; yield { t: 'timeup' }; }
}

// 敵の番のあと: 階段の出現と、空いたマスの補充
function* afterEnemies(S) {
  const h = S.hero;
  if (S.stairs) S.overtime++;
  const cleared = (isBossFloor(S.floor) && S.mode === 'stage') ? S.bossDead : S.kills >= S.quota;
  if (S.rules.stairs && !S.stairs && cleared) {
    let cs = []; eachCell((x, y) => { if (!S.grid[y][x] && !(x === h.x && y === h.y)) cs.push([x, y]); });
    if (!cs.length) eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.k !== 'enemy') cs.push([x, y]); });
    if (cs.length) {
      shuffle(S, cs); cs.sort((a, b) => dist(b, h) - dist(a, h));
      const [x, y] = cs[0];
      S.grid[y][x] = { k: 'stairs' }; S.stairs = true;
      yield { t: 'stairs', x, y };
    }
  }
  if (S.rules.refill) {
    const cells = [];
    const drops = S.drops || {};
    eachCell((x, y) => { if (!S.grid[y][x] && !(x === h.x && y === h.y)) { S.grid[y][x] = genTile(S, drops[x + ',' + y]); delete drops[x + ',' + y]; cells.push([x, y]); } });
    yield { t: 'spawn', cells };
  }
}

function* killEnemy(S, x, y, e, c) {
  const h = S.hero;
  S.grid[y][x] = null; c.combo++; S.kills++; S.stats.kills++;
  (S.drops = S.drops || {})[x + ',' + y] = 1; // 倒した敵のマスには、階段のあとでもアイテムが落ちる
  if (e.boss) S.bossDead = true;
  c.pool += h.refund;
  const heal = Math.min(h.vamp, h.maxhp - h.hp); h.hp += heal;
  yield { t: 'kill', x, y, e, combo: c.combo, heal, mul: comboMul(c.combo), pool: Math.floor(c.pool * comboMul(c.combo)) };
  if (e.type === 'bomb') {
    yield { t: 'boom', x, y };
    const rubble = neighbors(x, y).filter(([nx, ny]) => isRock(S, nx, ny)); // 爆発でとなりの岩が壊れる
    for (const [nx, ny] of rubble) S.grid[ny][nx] = null;
    if (rubble.length) yield { t: 'rubble', cells: rubble };
    for (const [nx, ny] of neighbors(x, y)) {
      const t = S.grid[ny][nx];
      if (t && t.k === 'enemy') {
        const d = Math.min(t.hp, e.boom, capLeft(t, c.bossDealt && c.bossDealt.get(t))); t.hp -= d;
        if (t.boss && c.bossDealt) c.bossDealt.set(t, (c.bossDealt.get(t) || 0) + d);
        yield { t: 'hit', x: nx, y: ny, e: t, dmg: d, kill: t.hp <= 0, blast: true, pool: Math.floor(c.pool * comboMul(c.combo)) };
        if (t.hp <= 0) yield* killEnemy(S, nx, ny, t, c);
      }
    }
  }
}

// 広告での復活: その場でHP全回復(ターン数はそのまま数える)。すぐ攻撃が来ないよう敵の構えを戻し、止まっていた補充を済ませる。
function revive(S) {
  if (S.phase !== 'dead' || S.reviveUsed) return false; // 1回の挑戦につき1度まで
  const h = S.hero;
  h.hp = h.maxhp; S.phase = 'play'; S.reviveUsed = true;
  eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.k === 'enemy') t.cd = t.cdMax; });
  for (const _ of afterEnemies(S)) { /* 演出なしで反映 */ }
  return true;
}
// =====================================================================
// チュートリアル(レッスン)
// 盤面は文字の地図で書く: . 空き / H 勇者 / s 剣 / h ハート / c コイン / g 盾 / r 岩 / 大文字 = legend の敵
// =====================================================================
const LESSONS = [
  {
    id: 'l1', title: 'ひと筆で斬る', sub: 'なぞって進む・剣を集める',
    intro: [
      '勇者から指をはなさずに<b>なぞる</b>と、その道すじを一気に進みます。',
      '<b>剣</b>を拾うたびに {剣} が増え、敵にぶつかるとその数だけダメージ。',
      '<b>{剣} が敵のHP（右下の白い数字）以上</b>なら倒せます。',
    ],
    goal: 'killAll', goalText: 'スライムを倒そう', requireKill: 1,
    requireHint: 'スライムまで、指をはなさずになぞりきろう',
    rules: { enemyAct: false, refill: false, refillEnemies: false, stairs: false },
    map: ['. . . . . .', '. . . . . .', '. . . . . .', 'H s s s A .', '. . . . . .', '. . . . . .'],
    legend: { A: { type: 'slime', hp: 5, atk: 1 } },
    guide: [[1, 3], [2, 3], [3, 3], [4, 3]],
    hints: ['光る線のとおりに、勇者から指でなぞってみよう'],
    clear: '{剣}2 ＋ 剣3本 ＝ <b>{剣}5</b>。<br>HP5のスライムを、ちょうど倒せました。',
  },
  {
    id: 'l2', title: '曲がって連撃', sub: '8方向に曲げる・まとめて倒す',
    intro: [
      '線は<b>たて・よこ・ななめ</b>の8方向に曲げられます。同じマスは2回通れません。',
      '敵を倒しても、<b>残った {剣} で線を続けられます</b>。1本の線で何体も倒すと<b>連撃</b>！',
      '連撃のたびに剣の威力が <b>×1.25、×1.5…</b> と上がります。弱い敵から倒して、勢いで強い敵へ。',
      'なぞっている途中で、来た道を戻ると取り消せます。',
    ],
    goal: 'killAll', goalText: '1本の線で2体とも倒そう', requireKill: 2,
    requireHint: '2体とも、1本の線でつなげよう（ななめにも進めます）',
    rules: { enemyAct: false, refill: false, refillEnemies: false, stairs: false },
    map: ['. . . B . .', '. . . . s .', '. . . . s .', '. . s A c .', '. s h . . .', 'H c . . . .'],
    legend: { A: { type: 'slime', hp: 3, atk: 1 }, B: { type: 'slime', hp: 3, atk: 1 } },
    guide: [[1, 4], [2, 3], [3, 3], [4, 2], [4, 1], [3, 0]],
    hints: ['剣を拾いながら、ななめに曲がって2体をつなごう'],
    clear: '1本の線で2体倒すと<b>連撃</b>。2体目からは剣の威力が上がります。<br>ハートを拾うとHPが回復します（コインはレッスンだけのおまけ）。',
  },
  {
    id: 'l3', title: 'スライムの反撃', sub: '攻撃の合図・盾・削って倒す', enemyIntro: 'slime',
    intro: [
      '敵の上の<b>点</b>は、攻撃までのターン数。なぞるたびに1つ減ります。',
      '点が残り1つで<b>赤く光ったら</b>、このターンの終わりに攻撃が来ます。左下の<b>赤い数字</b>が敵の攻撃。',
      '<b>盾</b>を拾うと {盾} がたまり、攻撃を先に受け止めます。',
      '{剣} が足りなくても、ぶつかれば<b>HPを削れます</b>（線はそこで止まります）。',
    ],
    goal: 'killAll', goalText: 'スライムを倒そう（2回に分けてOK）',
    rules: { enemyAct: true, refill: false, refillEnemies: false, stairs: false },
    map: ['. . . . . .', '. . s A . .', '. s g s . .', '. g . s . .', '. . H . . .', '. . . . . .'],
    legend: { A: { type: 'slime', hp: 8, atk: 3, cd: 1, cdMax: 3 } },
    guide: [[3, 3], [3, 2], [2, 2], [1, 2], [2, 1], [3, 1]],
    hints: ['剣と盾を拾ってからぶつかろう。このスライムは赤く光っている＝すぐ攻撃してくる',
      'HPを削った！ {盾} でダメージも減らせた。となりのスライムにもう一度ぶつかろう'],
    clear: '削ってから倒すのも立派な作戦。<br>赤く光った敵は先に倒すか、盾で守りを固めよう。',
  },
  {
    id: 'l4', title: 'バクダン', sub: '爆発でまとめて倒す', enemyIntro: 'bomb',
    intro: [
      '<b>バクダン</b>を倒すと爆発して、<b>まわり8マス</b>の敵にダメージを与えます。',
      'なぞっている間、巻きこんで倒せる敵には<b>×印</b>が出ます。',
      'ただし放っておくと、点が0になったとき<b>自爆</b>して大ダメージ。早めに片付けよう。',
    ],
    goal: 'killAll', goalText: 'バクダンの爆発で、4体まとめて倒そう', requireKill: 4,
    requireHint: 'バクダンを倒して、まわりの3体を巻きこもう',
    rules: { enemyAct: true, refill: false, refillEnemies: false, stairs: false },
    map: ['. . . . . .', '. A . B . .', '. . X . . .', '. C s . . .', '. . s . . .', '. . H . . .'],
    legend: {
      X: { type: 'bomb', hp: 3, atk: 8, boom: 6, cdMax: 4 },
      A: { type: 'slime', hp: 5, atk: 2 }, B: { type: 'slime', hp: 5, atk: 2 }, C: { type: 'slime', hp: 5, atk: 2 },
    },
    guide: [[2, 4], [2, 3], [2, 2]],
    hints: ['バクダンまでなぞると、まわりの敵に×印が出るのを確かめてみよう'],
    clear: 'バクダンの爆発で4体まとめて撃破！<br>ステージでは<b>第4章（ステージ31〜）</b>から現れます。',
  },
  {
    id: 'l7', title: 'すり抜けるゴースト', sub: '先に1体倒してから触れる', enemyIntro: 'ghost',
    intro: [
      '<b>ゴースト</b>は、ふつうにぶつかっても<b>すり抜けてしまいます</b>。',
      '同じ線で<b>先に別の敵を1体倒してから</b>なら、触れて斬れます（連撃の勢いが必要）。',
      'バクダンの爆発なら、そのまま当たります。',
    ],
    goal: 'killAll', goalText: '先にスライムを倒し、その勢いでゴーストを斬ろう', requireKill: 2,
    requireHint: 'スライムを倒してから、同じ線のままゴーストへ',
    rules: { enemyAct: false, refill: false, refillEnemies: false, stairs: false },
    map: ['. . . . . .', '. . G . . .', '. . s . . .', '. s A . . .', '. . s . . .', '. . H . . .'],
    legend: { G: { type: 'ghost', hp: 3, atk: 2, ghost: true }, A: { type: 'slime', hp: 2, atk: 1 } },
    guide: [[2, 4], [1, 3], [2, 3], [2, 2], [2, 1]],
    hints: ['スライムを倒すまでは、ゴーストに触れられない。まずスライムへ'],
    clear: '連撃の勢いでゴーストを撃破！<br>ステージでは<b>第6章（ステージ51〜）</b>から現れます。',
  },
  {
    id: 'l8', title: '誰から倒す？', sub: '攻撃の順番を読む', enemyIntro: 'bat',
    intro: [
      '<b>先に攻撃してくる敵</b>（点が少ない・赤く光っている敵）から倒すと、ダメージを受けずに済みます。',
      '<b>岩</b>は通れません。岩と岩の<b>ななめのすき間</b>もすり抜けられないので、道すじを考えよう。',
      '剣が少なく、1本の線では2体とも倒せません。<b>どちらから倒すか</b>が勝負です。',
    ],
    goal: 'killAll', goalText: '2ターン以内に、2体とも倒そう', limit: 2,
    rules: { enemyAct: true, refill: false, refillEnemies: false, stairs: false, walkEmpty: true },
    // 剣は5本。1本の線で全部拾っても{剣}は7までで、2体(8必要)は倒し切れない。攻撃が来る順に、1体ずつ倒す
    map: ['. . A . . .', '. . r s . .', '. . r s B .', 's . . . . .', '. s . s . .', '. . H . . .'],
    legend: { A: { type: 'bat', hp: 4, atk: 3, cd: 1, cdMax: 2 }, B: { type: 'slime', hp: 4, atk: 1, cd: 3, cdMax: 3 } },
    guide: [[1, 4], [0, 3], [0, 2], [1, 1], [2, 0]],
    hints: ['コウモリは赤く光っている＝すぐ攻撃してくる。先にコウモリへ',
      '次はスライム。右の剣を拾いながら向かおう'],
    clear: '攻撃が来る順に倒せば、ダメージを受けません。',
  },
  {
    id: 'l9', title: '力をためる', sub: '勇者をタップ・岩を砕く',
    intro: [
      'どこにも進めないときや、敵が硬くて{剣}が足りないときは、<b>勇者をタップ</b>して<b>力をためる</b>（1ターン使う）。',
      '力をためると、<b>となりの岩が砕け</b>、次の線の {剣} が増えます。何回か続けてためると、さらに増えます。',
    ],
    goal: 'killAll', goalText: '力をためて、スライムを倒そう',
    rules: { enemyAct: true, refill: false, refillEnemies: false, stairs: false, walkEmpty: true },
    // 勇者は岩に囲まれて動けない。力をためると岩が砕け、{剣}2+1(ためた分)+1(剣) = 4 でスライム(HP4)をちょうど倒せる
    map: ['. . . . . .', '. . A . . .', '. . s . . .', '. r r r . .', '. r H r . .', '. r r r . .'],
    legend: { A: { type: 'slime', hp: 4, atk: 1, cd: 3, cdMax: 3 } },
    hints: ['まわりは岩で動けない。勇者をタップして力をためよう',
      '岩が砕けた！ためた力で剣を拾い、スライムへ'],
    clear: '力をためると岩が砕け、{剣}も増えます。動けないときや、あと少し{剣}が足りないときに使おう。',
  },
  {
    id: 'l5', title: '階段でクリア', sub: 'ノルマ・階段・補充',
    intro: [
      'ステージでは、<b>決められた数の敵</b>を倒すと<b>階段</b>があらわれます。',
      '階段までなぞるとクリア。それまでは、なぞったマスに新しいマスが補充され、敵もまた現れます。',
      '残りの数は、画面右上の<b>「あと○体」</b>で確かめられます。',
    ],
    goal: 'stairs', quota: 2,
    rules: { enemyAct: true, refill: true, refillEnemies: true, stairs: true },
    map: ['c s h s c g', 's A s c s s', 'g s s s B c', 's h c s s s', 'c s H s g h', 's c s h s c'],
    legend: { A: { type: 'slime', hp: 3, atk: 1 }, B: { type: 'slime', hp: 4, atk: 1 } },
    hints: ['敵を2体倒すと階段があらわれるよ'],
    clear: '少ないターンでクリアするほど、星が増えます。<br>10ステージごとに景色と敵が変わり、章の最後にボスが待っています。',
  },
  {
    id: 'l6', title: 'よろいのボス', sub: 'ボスは削って倒す・鎧', enemyIntro: 'general',
    intro: [
      'ボスは一度で倒せなくても大丈夫。ぶつかって<b>少しずつ削ろう</b>（1ターンに削れるのは最大HPの<b>4割まで</b>）。',
      '<b>ガイコツ将軍</b>には<b>鎧</b>があり、{剣} が鎧の数値に届かないと、はじかれて近づけません。',
      '剣を集めて <b>{剣}5以上</b> にしてから挑もう。',
    ],
    goal: 'boss', goalText: 'ガイコツ将軍を倒そう',
    rules: { enemyAct: true, refill: true, refillEnemies: false, stairs: false },
    map: ['c s s s s h', 's g s s B s', 's s c s s g', 'h s s g s s', 's s c s s c', 'H s s h s s'],
    legend: { B: { type: 'general', boss: true, hp: 14, atk: 3, armor: 5, cdMax: 3 } },
    hints: ['剣を3本以上拾って、{剣}5以上でぶつかろう'],
    clear: 'ボス撃破！ これでチュートリアルは完了です。<br>ステージ100の<b>魔竜</b>をめざそう。',
  },
];

function newLesson(id, seed) {
  const L = LESSONS.find(l => l.id === id);
  const S = { mode: 'lesson', lesson: L, lessonId: id, seed: seed == null ? newSeed() : seed,
    rules: Object.assign({}, STAGE_RULES, { maxLen: 0 }, L.rules), hero: newHero(), floor: 1, grid: emptyGrid(), goal: L.goal,
    kills: 0, quota: L.quota || 99, stairs: false, bossDead: false, overtime: 0, turn: 0, phase: 'play', limit: L.limit || 0,
    endless: false, offers: [], extraPick: 0, tut: L.guide ? L.guide.slice() : null,
    stats: { kills: 0, bestCombo: 0, turns: 0 } };
  L.map.forEach((row, y) => row.trim().split(/\s+/).forEach((ch, x) => {
    if (ch === 'H') { S.hero.x = x; S.hero.y = y; }
    else if (ch === 's') S.grid[y][x] = { k: 'sword' };
    else if (ch === 'h') S.grid[y][x] = { k: 'heart' };
    else if (ch === 'c') S.grid[y][x] = { k: 'coin' };
    else if (ch === 'g') S.grid[y][x] = { k: 'shield' };
    else if (ch === 'r') S.grid[y][x] = { k: 'rock' };
    else if (L.legend && L.legend[ch]) S.grid[y][x] = makeEnemyFrom(L.legend[ch]);
  }));
  return S;
}

// 保存用: 演出用の一時情報(_ で始まるキー)とレッスン定義の実体を除いて文字列にする
function serialize(S) { return JSON.stringify(S, (k, v) => (k.charAt(0) === '_' || k === 'lesson') ? undefined : v); }
function deserialize(str) {
  const S = JSON.parse(str);
  if (!S || !S.hero || !Array.isArray(S.grid) || S.grid.length !== GH) return null;
  if (S.mode === 'stage' && S.v !== SAVE_VERSION) return null; // 冒険モードのころのセーブは引き継がない
  if (S.mode === 'lesson') S.lesson = LESSONS.find(l => l.id === S.lessonId);
  if (typeof S.seed !== 'number') S.seed = newSeed();
  S.rules = S.mode === 'stage' ? Object.assign({}, STAGE_RULES) : Object.assign({}, STAGE_RULES, S.rules || {});
  return S;
}

root.HH = { GW, GH, CH_LEN, LAST_FLOOR, P, DIFFS, BALS, BAL, diffOf, ENAME, ETYPES, CHAPTERS, ENDLESS, LESSONS, isEndless,
  isBossFloor, quotaFor, chapterOf, chapterInfo, floorInChapter, bossTypeFor, hpMul, atkMul, bossMul, guardMax,
  coinValue, newHero, heroFor, newStage, solvable, minTurnSearch, stairsPath, starTurns, starsFor, totalStars, cleared, chapterOpen, stageOpen, newLesson, eachCell, countEnemies, findBoss,
  makeEnemy, sim, addCheck, comboMul, capLeft, chargeBonus, noChokepoint, rocksFor, gapBlocked, allReachable, canAdd, hasMove, turn, revive,
  goalCleared, serialize, deserialize, rnd, botCandidates, progressOf };
})(typeof window !== 'undefined' ? window : globalThis);
