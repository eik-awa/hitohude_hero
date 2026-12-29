// ===== ひとふで勇者: 画面・演出・音・ネイティブ連携 =====
// ルールは rules.js(window.HH)。ここは「見せ方」と「画面の流れ」だけを持つ。
'use strict';
const { GW, GH, LESSONS, LAST_FLOOR } = HH;
const floorLabel = f => 'ステージ' + f;
function floorHint(f) {
  if (f === 1) return '勇者から指でなぞろう。剣を集めて、敵にぶつかれ！';
  if (f === 2) return '岩は通れない。続けて倒すほど剣が強くなる（連撃）';
  if (HH.isBossFloor(f)) return 'ボスは1ターンに4割まで。お供を倒した連撃の勢いで削ろう';
  return HH.chapterInfo(f).hint;
}
const eachCell = HH.eachCell;
const $ = id => document.getElementById(id);
const cv = $('cv');
let ctx = cv.getContext('2d'); // アイコン生成のときだけ一時的に差し替える

// 章ごとの景色。並びは rules.js の CHAPTERS と同じ。
const THEMES = [
  { bg: '#0d1c1a', cell: '#17302c' }, // 苔の洞窟
  { bg: '#141226', cell: '#221f3d' }, // コウモリの巣
  { bg: '#1a1724', cell: '#2a2538' }, // 骨の回廊
  { bg: '#1f1710', cell: '#33261a' }, // 火薬の坑道
  { bg: '#0f1d12', cell: '#1b3320' }, // 甲虫の森
  { bg: '#121522', cell: '#1f2438' }, // 幽霊屋敷
  { bg: '#1b1a16', cell: '#2e2c25' }, // 岩の神殿
  { bg: '#1d0f1f', cell: '#321a35' }, // 呪いの祭壇
  { bg: '#221010', cell: '#3a1b18' }, // 灼熱の底
  { bg: '#1e140c', cell: '#352314' }, // 竜の巣
];
const LESSON_THEME = { bg: '#10202a', cell: '#1a3340' };
const KCOL = { sword: '#cfe0f2', heart: '#ff6b81', coin: '#ffcf4a', shield: '#5cc3ea', stairs: '#ffe27a', ash: '#888', rock: '#8a8478', floor: '#888' };
const ECOL = { slime: '#5fd27a', bat: '#a77be6', skel: '#f1ead8', bomb: '#ff9a3c', golem: '#b59a7e', king: '#48d9c0', general: '#ff6b5a', dragon: '#ff5340',
  beetle: '#5a78e0', ghost: '#dfe6ff', shaman: '#9b6fe0', fire: '#ff8a3c', drake: '#5fc46a', vampire: '#c03a5a', bombking: '#7fcf4a',
  stag: '#c0703a', lich: '#b49cff', titan: '#8aa6c0', priest: '#f2e6c8', ifrit: '#ff5a2a' };
const TILE_NAME = { sword: '剣', heart: 'ハート', coin: 'コイン', shield: '盾', stairs: '階段', ash: '灰', rock: '岩', floor: '空きマス' };
// 敵の説明(実際の数値入り)。はじめて出会ったときのカードと、長押しの説明で使う。
const ENEMY_INFO = {
  slime: e => '基本の敵。点がなくなると体当たりしてくる。',
  bat: e => 'せっかちで、' + e.cdMax + 'ターンごとに噛みついてくる。HPは低め。',
  skel: e => 'HPが高く、なかなか倒れない。剣をたくさん集めてから挑もう。',
  bomb: e => '倒すと爆発し、まわり8マスの敵に' + e.boom + 'ダメージ。放っておくと、点がなくなったとき自爆して' + e.atk + 'ダメージ（自爆すると消える）。',
  golem: e => '動きは遅いが、一撃が重い。HPも高い。盾でガードを固めておこう。',
  king: e => 'ボス。攻撃のたびに、仲間のスライムを呼び出す。一度で倒せなくても、ぶつかって少しずつ削ろう。',
  general: e => 'ボス。鎧' + e.armor + '：{剣}' + e.armor + '以上でないと、はじかれる。',
  dragon: e => '最後のボス。攻撃のたびに剣を灰にし、火の精を呼ぶ。これまでのコツをすべて使おう。',
  beetle: e => '鎧' + e.armor + '：{剣}' + e.armor + '以上でないと、はじかれる。',
  ghost: e => 'ふだんはすり抜ける。同じ線で先に1体倒した勢いがあるか、赤く光っている（攻撃の直前）ときだけ斬れる。爆発は当たる。',
  shaman: e => '毎ターン、となりの仲間のHPを' + e.heal + '回復する。まわりを削っても回復されるので、真っ先に倒そう。',
  fire: e => '攻撃のたびに、盤面の剣を1本灰にする。剣はためこまず、早めに使おう。',
  drake: e => 'ドラゴンの子ども。2ターンごとに攻撃し、一撃も重い。赤く光ったら最優先で。',
  vampire: e => 'ボス。噛みつくたびに、自分のHPを' + Math.ceil(e.maxhp * 0.06) + '回復する。間をあけず、続けて削ろう。',
  bombking: e => 'ボス。攻撃のたびにバクダンを呼ぶ。バクダンの爆発はボスにも当たる。うまく巻きこもう。',
  stag: e => 'ボス。鎧' + e.armor + '：{剣}' + e.armor + '以上でないと、はじかれる。',
  lich: e => 'ボス。ゴーストと同じく、先に1体倒すか、赤く光っているときしか斬れない。呼び出すガイコツを足がかりにしよう。',
  titan: e => 'ボス。攻撃が {盾} をつらぬく（盾で防げない）。ハートを拾いながら戦おう。',
  priest: e => 'ボス。毎ターン、自分以外の全員のHPを' + e.healAll + '回復する。手下にかまわず本体を狙おう。',
  ifrit: e => 'ボス。攻撃のたびに剣を' + e.burn + '本まで灰にする。剣を拾ったら、すぐに使い切ろう。',
};
const TILE_INFO = {
  sword: h => '拾うと {剣} +' + h.swordPow + '。ぶつかった敵にその数だけダメージ（そのターンだけ）。',
  heart: h => '拾うと HP +' + h.heartPow + '。',
  coin: h => '拾うと +' + HH.coinValue(S) + 'G（レッスンにだけ出てくる）。',
  shield: h => '拾うと {盾} +' + h.shieldPow + '（最大' + HH.guardMax(h) + '）。敵の攻撃を先に受け止める。',
  stairs: h => 'なぞるとステージクリア。階段が出たあとは、敵が少しずつ強くなる。道が開いていれば、階段をタップするか画面下の「階段へ」で自動で進める。',
  ash: h => '炎で焼けた剣。拾っても何も起きないが、通り道にはなる。',
  rock: h => '通れない。岩と岩のななめのすき間もすり抜けられない。バクダンの爆発で壊せる。',
  floor: h => '何もないマス。通り道にはなる。',
};

// ---------------------------------------------------------------------
// 保存(localStorage)。読み書きに失敗しても遊べるようにすべて try で包む。
// ---------------------------------------------------------------------
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } },
};
function loadMeta() {
  let m = null;
  try { m = JSON.parse(store.get('hh-meta', 'null')); } catch (e) { }
  m = Object.assign({ runs: 0, clearN: 0, sinceAd: 0, lastInterAt: 0, lessons: [], seen: [], rewardAd: null, reviewAsked: false, tutDone: false }, m || {});
  // ステージの記録: prog[難しさ][ステージ番号] = { stars: いちばん多く取った星, best: いちばん少ないターン数 }
  if (!m.prog || typeof m.prog !== 'object') m.prog = {};
  for (const d of ['normal', 'hard']) if (!m.prog[d] || typeof m.prog[d] !== 'object') m.prog[d] = {};
  // エンドレス(ステージ101〜): endless = 到達したステージ(クリアしたか、負けて先へ進んだところ。難しさごと。0 = まだ) / endlessWins = クリアした回数
  if (!m.endless || typeof m.endless !== 'object') m.endless = {};
  if (!m.endlessWins || typeof m.endlessWins !== 'object') m.endlessWins = {};
  if (!m.endlessStar3 || typeof m.endlessStar3 !== 'object') m.endlessStar3 = {}; // エンドレスで星3を取った回数
  for (const d of ['normal', 'hard']) { m.endless[d] = Math.max(0, m.endless[d] | 0); m.endlessWins[d] = Math.max(0, m.endlessWins[d] | 0); m.endlessStar3[d] = Math.max(0, m.endlessStar3[d] | 0); }
  for (const k of ['best', 'clears', 'hardOpen', 'bestHard', 'clearsHard', 'stars', 'bestTurns']) delete m[k]; // 冒険モードのころの記録は使わない
  if (!m.failed || typeof m.failed !== 'object') m.failed = {}; // 計測用: クリアする前に一度でも倒れたステージ。failed[難しさ][ステージ番号] = 1
  for (const d of ['normal', 'hard']) if (!m.failed[d] || typeof m.failed[d] !== 'object') m.failed[d] = {};
  m.lessons = (m.lessons || []).filter(id => HH.LESSONS.some(l => l.id === id));
  return m;
}
const meta = loadMeta();
function saveMeta() { store.set('hh-meta', JSON.stringify(meta)); }
// BGM は曲そのものを小さく混ぜる(BGM_MIX)。スライダーは70%が初期値で、効果音を邪魔しない大きさになる。
// 前の版の設定は一度だけ移す: v1 = 初期値60・混ぜる強さ0.55 / v2 = 初期値35・0.4。初期値のままなら新しい初期値へ、
// 自分で変えた音量は、聞こえる大きさが変わらないように換算する。
const BGM_DEFAULT = 70, BGM_MIX = 0.2;
if (store.get('hh-vol3', null) == null) {
  const raw = store.get('hh-bgm-v', null), v2 = store.get('hh-vol2', null) != null;
  let v = BGM_DEFAULT;
  if (raw != null && String(raw) !== (v2 ? '35' : '60')) v = Math.min(100, Math.round(+raw * (v2 ? 0.4 : 0.55) / BGM_MIX / 5) * 5);
  store.set('hh-bgm-v', String(v)); store.set('hh-vol3', '1');
}
const cfg = {
  bgm: clampVol(store.get('hh-bgm-v', BGM_DEFAULT)), se: clampVol(store.get('hh-se-v', 80)),
  haptic: store.get('hh-haptic', '1') !== '0', sleep: store.get('hh-sleep', '1') !== '0',
};
function clampVol(v) { v = parseInt(v, 10); return isNaN(v) ? 60 : Math.max(0, Math.min(100, v)); }

// 冒険の途中経過。1手ごと・休憩所の操作ごとに保存する(アプリを終了しても続きから)。
function saveRunState(st) { if (st && st.mode === 'stage') store.set('hh-run', HH.serialize(st)); }
function saveRun() { saveRunState(S); }
function loadRun() { try { const v = store.get('hh-run', null); return v ? HH.deserialize(v) : null; } catch (e) { return null; } }
function clearRun() { store.del('hh-run'); }


// ---------------------------------------------------------------------
// ネイティブ(iOS)との連携。ブラウザで開いたときは何もしない。
// ---------------------------------------------------------------------
const NATIVE = (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.appReady) ? window.webkit.messageHandlers : null;
function post(name, body) { try { if (NATIVE && NATIVE[name]) NATIVE[name].postMessage(body || {}); } catch (e) { } }
function track(event, params) { post('progress', Object.assign({ event }, params || {})); }
// 節目のイベント(1台につき1回。GA4 ではイベント数 = 届いた人数になる)
// ・固定のステージ: 10,20,…,100(各章のボス)を初めてクリアしたとき(recordClear で送る)
// ・エンドレス: 到達ステージが 200,300,…(100ごと)を初めて越えたとき。from < m <= to の節目をすべて送る
function trackEndlessMilestones(d, from, to) {
  for (let m = (Math.floor(Math.max(from, LAST_FLOOR) / 100) + 1) * 100; m <= to; m += 100) track('milestone', { name: d + '_' + m });
}
// まだクリアしていない固定のステージで、初めて倒れたとき(1台につき、難しさとステージごとに1回)。
// 名前に入れて送るのは、Firebase の「イベント」の一覧だけで、どこで詰まるかを数えられるようにするため。
// ・「ふつう」の1〜30: ステージごと(first_fail_normal_s07)
// ・それより先と「むずかしい」: 章ごと(first_fail_normal_c04)。イベントの種類を増やしすぎないため。章の中の別のステージで倒れれば、また数える
function trackFirstFail() {
  const no = S.floor, d = S.diff === 'hard' ? 'hard' : 'normal', p2 = n => String(n).padStart(2, '0');
  if (HH.isEndless(no) || meta.failed[d][no] || (prog(d)[no] && prog(d)[no].stars)) return;
  meta.failed[d][no] = 1; saveMeta();
  track('first_fail', { name: d + (d === 'normal' && no <= 30 ? '_s' + p2(no) : '_c' + p2(HH.chapterOf(no) + 1)) });
}

function buzz(s) { if (cfg.haptic && !demo.quiet) post('haptic', { s }); }
let consentApplicable = false;
window.__setConsentApplicable__ = v => { consentApplicable = !!v; if (overlayFn === showSettings) refresh(); };

// ---- リワード広告(1日5回まで。日付の区切りは日本時間0時)----
const FAKE_ADS = /[?&]fakeads=1/.test(location.search); // ブラウザでの確認用
const AD_LIMIT = 5, AD_WATCHDOG_MS = 180000;
const jstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
// 開発者の端末(debug-config.js に登録した端末。ネイティブが __hhDebugDevice__ を立てる)とブラウザの ?fakeads=1 では、広告まわりを試せる
const devAds = () => !!window.__hhDebugDevice__ || FAKE_ADS;
function adLeft() { if (devAds()) return AD_LIMIT; const r = meta.rewardAd; return (!r || r.date !== jstDay()) ? AD_LIMIT : Math.max(0, AD_LIMIT - r.count); }
function adConsume() { const d = jstDay(), r = meta.rewardAd; meta.rewardAd = { date: d, count: (r && r.date === d ? r.count : 0) + 1 }; saveMeta(); }
function adsSupported() { return FAKE_ADS || !!(NATIVE && NATIVE.rewardAd); }
// showing: 広告の表示が始まった(ネイティブの __onRewardAdShowing__)。ここから先は再生時間なので見張りで打ち切らない。
// late: 見張りで打ち切った依頼。打ち切った後に届いた視聴完了も受け付ける(実際に最後まで見ているため)。
// (深海戦航で、見張りが再生時間まで数えて報酬が一度も付かない不具合が実際に起きたため)
const ad = { pending: null, askedAt: 0, fail: null, showing: false, late: null };
function requestAd(context) {
  if (ad.pending || adLeft() <= 0) return;
  ad.pending = context; ad.fail = null; ad.askedAt = Date.now(); ad.showing = false; ad.late = null; refresh();
  track('reward_tap', { context });
  if (FAKE_ADS) { // ブラウザ: 広告が音を奪った状態をまねる(音を止めて、3秒後に閉じる)
    if (AC) AC.suspend().catch(() => { });
    setTimeout(() => window.__onRewardAdResult__(context, 'rewarded'), 3000); return;
  }
  post('rewardAd', { action: 'show', context });
}
window.__onRewardAdShowing__ = (context) => { if (ad.pending === context) ad.showing = true; };
window.__onRewardAdResult__ = (context, result) => {
  wakeAudio(); // 広告のあとに音が止まったままにならないように
  const r = result === true ? 'rewarded' : result === false ? 'unavailable' : String(result || 'unavailable');
  if (ad.pending !== context) {
    const late = r === 'rewarded' && !ad.pending && ad.late === context;
    if (!late) { // 別の画面へ移ったあとに届いた結果は使わない
      if (r === 'rewarded') track('reward_lost', { context, reason: 'not_pending' });
      return;
    }
    ad.fail = null;
  }
  ad.pending = null; ad.askedAt = 0; ad.showing = false; ad.late = null;
  track('reward_ad_result', { context, result: r });
  if (r !== 'rewarded') { ad.fail = r; refresh(); return; }
  lastRewardAt = Date.now(); // 直後に区切りの広告を重ねない
  adConsume();
  let granted = false;
  if (context === 'hint') {
    if (S.mode === 'stage' && screen === 'game' && S.phase === 'play') {
      granted = true;
      hintWay = demoPick(); hintSig = hintKey();
      resumeGame(); sfx.level(); buzz('light');
      toast(hintWay.length ? '光る点線が、この手番のおすすめ。なぞるのは自分で' : 'この手番は、勇者をタップして力をためるのがおすすめ', 2600);
    } else refresh();
  }
  if (context === 'revive') {
    if (S.mode === 'stage' && HH.revive(S)) {
      granted = true;
      saveRun(); closeOverlay();
      eachCell((x, y) => { const t = S.grid[y][x]; if (t) t._born = performance.now(); });
      sfx.level(); buzz('success'); fx.flash = { c: '255,226,122', a: 0.45 };
      banner('復活！', 'HP全回復'); fx.hint = ''; infoDirty = true;
    } else refresh();
  }
  // 計測: 視聴完了で報酬を渡せたか。ネイティブの reward_ad_completed と突き合わせて検知する。
  track(granted ? 'reward_granted' : 'reward_lost', granted ? { context } : { context, reason: 'screen_changed' });
};
setInterval(() => { // ネイティブから結果が返らないまま固まったときの保険
  if (ad.pending && !ad.showing && Date.now() - ad.askedAt > AD_WATCHDOG_MS) { ad.late = ad.pending; ad.pending = null; ad.fail = 'timeout'; refresh(); }
}, 5000);
// ---- 区切りの広告(インタースティシャル)の基準 ----
// ・前回の区切りの広告から、ステージを5回クリアしたら出す(ステージ番号には結び付けない。やり直しのクリアも数える)。
//   出すのは、クリア画面から次へ進むとき(次のステージへ / もう一度 / ステージ選択)。数えた回数はアプリを閉じても残る(meta.sinceAd)
// ・出さないとき: レビューのお願いを出したクリア(次のクリアに持ち越す) / 復活の広告を見てから3分以内 / 前の区切りの広告から3分以内 / レッスン
// ・ネイティブが出せなかったら(読み込めていない等)、待たずにすぐ進み、回数は数え直さない(次のクリアでまた出す)
// リワード広告(復活)は、プレイヤーが自分で選んだときだけ。1日5回まで・1回の挑戦で1度まで。
const INTER_EVERY = 5, INTER_AFTER_REWARD_MS = 180000, INTER_MIN_GAP_MS = 180000, INTER_WATCHDOG_MS = 90000;
let lastRewardAt = 0, interDone = null;
function interstitialSupported() { return FAKE_ADS || !!(NATIVE && NATIVE.interstitial); }
function interstitialDue() {
  const now = Date.now();
  return (meta.sinceAd || 0) >= INTER_EVERY && interstitialSupported() && now - lastRewardAt > INTER_AFTER_REWARD_MS && now - (meta.lastInterAt || 0) > INTER_MIN_GAP_MS;
}
function maybeInterstitial(then) {
  if (!interstitialDue()) { then(); return; }
  const clearN = meta.sinceAd || 0;
  busy = true; fx.fade = 1; // 広告のあいだは盤面を暗くして触れないように
  let finished = false;
  const go = shown => {
    if (finished) return; finished = true; interDone = null; busy = false;
    track('interstitial_result', { clears: clearN, shown: !!shown });
    if (shown) { wakeAudio(); meta.sinceAd = 0; meta.lastInterAt = Date.now(); saveMeta(); } // 出せたら数え直す
    then();
  };
  interDone = go;
  setTimeout(() => go(false), INTER_WATCHDOG_MS); // ネイティブから返事がないときの保険
  if (FAKE_ADS) { if (AC) AC.suspend().catch(() => { }); toast('（ここで区切りの広告）', 1500); setTimeout(() => go(true), 1500); return; }
  post('interstitial', { floor: S.floor, clears: clearN });
}
window.__onInterstitialDone__ = shown => { if (interDone) interDone(shown); };
function adFailNote() {
  if (!ad.fail || ad.pending) return '';
  const t = ad.fail === 'dismissed' ? '報酬を受け取るには、広告を最後まで視聴してください。'
    : ad.fail === 'nofill' ? 'ただいま表示できる広告がありません。少し時間をおいてお試しください。'
      : ad.fail === 'nonetwork' ? '通信状態をご確認のうえ、もう一度お試しください。'
        : '広告を読み込めませんでした。広告ブロック機能などをお使いの場合は、一時的にオフにしてお試しください。';
  return '<p class="err">' + t + '</p>';
}
function adButton(context, label, sub) {
  const loading = ad.pending === context;
  return '<button class="btn ad" data-act="ad:' + context + '"' + (ad.pending ? ' disabled' : '') + '>' +
    (loading ? '広告を読み込み中…' : '▶ ' + label) + '<small>' + (sub ? sub + ' ・ ' : '') + '本日あと' + adLeft() + '回</small></button>' + adFailNote();
}

// ---------------------------------------------------------------------
// 音: 効果音(合成音)と BGM(合成のチップチューン)。音量は別々に調整できる。
// ---------------------------------------------------------------------
let AC = null, seBus = null, bgmBus = null, duckBus = null; // duckBus: BGM 曲だけを通す(ジングル中に下げる)
function ac() {
  if (!AC) {
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch (e) { } // 他アプリの音楽と共存させる
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      seBus = AC.createGain(); bgmBus = AC.createGain(); duckBus = AC.createGain();
      seBus.connect(AC.destination); bgmBus.connect(AC.destination); duckBus.connect(bgmBus); applyVolumes();
      loadJingle();
    } catch (e) { AC = null; }
  }
  // iOS では広告や別アプリから戻ると 'interrupted' になる(suspended だけ見ていると戻らない)
  if (AC && AC.state !== 'running' && AC.state !== 'closed' && !document.hidden) AC.resume().catch(() => { });
  return AC;
}
// 音を起こし直す(タップ・画面が戻った・広告が閉じたとき)。resume しても動かない AudioContext は作り直す。
let waking = false;
function wakeAudio() {
  if (document.hidden || waking) return;
  if (AC && AC.state === 'closed') resetAudio();
  if (!AC || AC.state === 'running') { ac(); updateMusic(); return; }
  waking = true;
  const done = () => setTimeout(() => {
    waking = false;
    if (document.hidden) return;
    if (AC && AC.state !== 'running') { resetAudio(); ac(); }
    updateMusic();
  }, 350);
  AC.resume().then(done, done);
}
function resetAudio() {
  try { if (AC && AC.state !== 'closed') AC.close().catch(() => { }); } catch (e) { }
  AC = null; seBus = bgmBus = duckBus = null; jingle.buf = null; jingle.loading = false;
  fileBgm.src = null; fileBgm.cur = null; fileBgm.gain = null; musicStop();
}
window.hhAudioResume = wakeAudio; // ネイティブから呼ぶ(割り込みが終わった・アプリが前面に戻った)
// BGM は効果音の邪魔をしないよう控えめに混ぜる
function applyVolumes() { if (!AC) return; seBus.gain.value = cfg.se / 100 * 1.3; bgmBus.gain.value = cfg.bgm / 100 * BGM_MIX; }
function tone(f, d, o = {}) {
  const bus = o.bus || seBus;
  if (!AC || (bus === seBus && cfg.se === 0) || (demo.quiet && !o.ui)) return; // タイトルのデモは無音(ボタンの音だけ鳴らす)
  try {
    const t = o.t != null ? o.t : AC.currentTime + (o.at || 0), os = AC.createOscillator(), g = AC.createGain();
    os.type = o.type || 'square'; os.frequency.setValueAtTime(f, t);
    if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + d);
    g.gain.setValueAtTime(o.v || 0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    os.connect(g); g.connect(bus); os.start(t); os.stop(t + d + 0.02);
  } catch (e) { }
}
function noise(d, v = 0.12, fq = 1400, o = {}) {
  const bus = o.bus || seBus;
  if (!AC || (bus === seBus && cfg.se === 0) || demo.quiet) return;
  try {
    const n = Math.floor(AC.sampleRate * d), b = AC.createBuffer(1, n, AC.sampleRate), a = b.getChannelData(0);
    for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    const src = AC.createBufferSource(), g = AC.createGain(), fl = AC.createBiquadFilter();
    fl.type = o.hp ? 'highpass' : 'lowpass'; fl.frequency.value = fq; g.gain.value = v;
    src.buffer = b; src.connect(fl); fl.connect(g); g.connect(bus); src.start(o.t != null ? o.t : 0);
  } catch (e) { }
}
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
const note = n => 392 * Math.pow(2, SCALE[Math.min(n, SCALE.length - 1)] / 12);
const sfx = {
  tick: n => { tone(note(n) / 2, 0.06, { type: 'triangle', v: 0.11 }); tone(note(n), 0.04, { type: 'triangle', v: 0.05 }); }, // なぞる音(小さなスピーカーでも聞こえるよう上の音も重ねる)
  pick: n => tone(note(n), 0.09, { type: 'square', v: 0.04 }),
  coin: n => { tone(note(n) * 2, 0.06, { v: 0.03 }); tone(note(n) * 3, 0.1, { v: 0.03, at: 0.05 }); },
  heal: () => { tone(523, 0.1, { type: 'sine', v: 0.08 }); tone(784, 0.16, { type: 'sine', v: 0.08, at: 0.07 }); },
  shield: () => tone(220, 0.12, { type: 'triangle', v: 0.09, to: 330 }),
  hit: d => { noise(0.09, 0.2 + Math.min(0.15, d * 0.01), 2400); tone(190, 0.1, { to: 60, v: 0.09 }); },
  kill: c => { noise(0.16, 0.2, 900); tone(330 * Math.pow(1.19, c), 0.14, { v: 0.06, to: 660 * Math.pow(1.19, c) }); },
  boom: () => { noise(0.4, 0.32, 500); tone(90, 0.35, { to: 30, v: 0.14, type: 'sawtooth' }); },
  hurt: () => { noise(0.14, 0.25, 700); tone(140, 0.2, { to: 50, v: 0.1, type: 'sawtooth' }); },
  block: () => { tone(880, 0.05, { v: 0.05 }); tone(660, 0.08, { v: 0.05, at: 0.04 }); },
  level: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { v: 0.06, at: i * 0.07 })),
  stairs: () => [659, 784, 988].forEach((f, i) => tone(f, 0.2, { type: 'triangle', v: 0.08, at: i * 0.09 })),
  descend: () => [523, 440, 349, 262].forEach((f, i) => tone(f, 0.1, { type: 'triangle', v: 0.07, at: i * 0.06 })),
  dead: () => [330, 262, 196, 131].forEach((f, i) => tone(f, 0.25, { type: 'sawtooth', v: 0.06, at: i * 0.13 })),
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, { v: 0.06, at: i * 0.11 })),
  ui: () => tone(660, 0.05, { v: 0.04, ui: true }),
  combo: k => [0, 4, 7].forEach((st, i) => tone(523 * Math.pow(2, (st + 2 * k) / 12), 0.09, { type: 'square', v: 0.035, at: 0.04 + i * 0.045 })),
};

// ---- BGM: 8分音符ずつ先読みして鳴らす小さなシーケンサ ----
const midi = n => 440 * Math.pow(2, (n - 69) / 12);
const TRACKS = {
  calm: { bpm: 84, chords: [[48, [60, 64, 67]], [41, [60, 65, 69]], [43, [59, 62, 67]], [48, [60, 64, 67]]],
    mel: [72, -1, -1, 74, 76, -1, 72, -1, 77, -1, 76, -1, 74, -1, 72, -1, 71, -1, 74, -1, 79, -1, 77, 74, 72, -1, -1, -1, -1, -1, -1, -1] },
  field: { bpm: 96, chords: [[45, [57, 60, 64]], [41, [57, 60, 65]], [48, [55, 60, 64]], [43, [55, 59, 62]], [45, [57, 60, 64]], [41, [57, 60, 65]], [43, [55, 59, 62]], [40, [56, 59, 64]]],
    mel: [69, -1, 72, -1, 71, 69, 67, -1, 65, -1, 69, -1, 67, 65, 64, -1, 64, -1, 67, -1, 72, -1, 71, 69, 67, -1, -1, -1, 62, -1, -1, -1,
      72, -1, 71, 72, 76, -1, 74, 72, 69, -1, 72, -1, 71, 69, 65, -1, 67, -1, 64, 67, 71, -1, 74, -1, 71, -1, -1, -1, 68, -1, -1, -1] },
  boss: { bpm: 132, hat: true, chords: [[38, [62, 65, 69]], [46, [58, 62, 65]], [48, [60, 64, 67]], [45, [57, 61, 64]]],
    mel: [74, -1, 74, 72, 74, -1, 77, -1, 74, -1, 70, -1, 69, -1, 70, -1, 72, -1, 72, 70, 72, -1, 76, -1, 73, -1, -1, -1, 69, -1, -1, -1] },
};
const music = { cur: null, step: 0, t: 0, timer: null };
function musicPlay(name) {
  if (cfg.bgm === 0 || !name) { musicStop(); return; }
  if (!ac()) return;
  if (music.cur === name && music.timer) return;
  music.cur = name; music.step = 0; music.t = AC.currentTime + 0.1;
  if (!music.timer) music.timer = setInterval(musicTick, 30);
}
function musicStop() { if (music.timer) clearInterval(music.timer); music.timer = null; music.cur = null; }
function musicTick() {
  if (!AC || AC.state !== 'running') return;
  const tr = TRACKS[music.cur]; if (!tr) return;
  const sd = 60 / tr.bpm / 2;
  if (music.t < AC.currentTime - 0.2) music.t = AC.currentTime + 0.05;
  while (music.t < AC.currentTime + 0.15) {
    const s = music.step, i = s % 8, [root, tri] = tr.chords[Math.floor(s / 8) % tr.chords.length], bus = duckBus, t = music.t;
    if (i % 2 === 0) tone(midi(root + (tr.hat && i % 4 === 2 ? 12 : 0)), sd * 1.7, { type: 'triangle', v: 0.09, t, bus });
    tone(midi(tri[[0, 1, 2, 1][i % 4]]), sd * 0.8, { type: 'triangle', v: 0.026, t, bus });
    const m = tr.mel[s % tr.mel.length]; if (m > 0) tone(midi(m), sd * 1.6, { type: 'square', v: 0.022, t, bus });
    if (tr.hat && i % 2 === 1) noise(0.04, 0.05, 6000, { hp: true, t, bus });
    music.step++; music.t += sd;
  }
}
function wantedTrack() {
  if (screen !== 'game') return 'calm';
  if (S.mode === 'lesson') return 'calm';
  return HH.isBossFloor(S.floor) && !S.bossDead ? 'boss' : 'field';
}

// ---- 曲ファイルのBGM(つなぎ目なしでループ)。曲がない・読めないときは上の合成BGMを使う ----
// 曲の最初に音が鳴る位置(から lead 秒戻した所)を頭にして、loopSec 秒ぶんをループする。
// loopSec は小節の区切りに合わせる(= 小節数 × 240 ÷ BPM)。曲の最後の無音・余韻はループに含めない。
const BGM_FILES = {
  // 約183秒の曲。音は0.1秒目から180.0秒目まで(84BPMで63小節 / 96BPMで72小節のどちらでも180.0秒)
  village: { src: 'The_First_Village.mp3', loopSec: 180.0, lead: 0.106 },
};
// 場面(合成BGMの名前) → 流す曲。曲が増えたら、ここを書き換える(例: boss: 'boss1')。
const BGM_FOR = { calm: 'village', field: 'village', boss: 'village' };
const fileBgm = { cache: {}, loading: {}, failed: {}, cur: null, src: null, gain: null };

function loadBgm(key) {
  if (fileBgm.cache[key] || fileBgm.loading[key] || fileBgm.failed[key]) return;
  fileBgm.loading[key] = true;
  const T = BGM_FILES[key], xhr = new XMLHttpRequest(); // file:// でも読めるよう fetch ではなく XHR
  const fail = e => { fileBgm.failed[key] = true; delete fileBgm.loading[key]; console.warn('BGM load failed:', key, e); updateMusic(); };
  xhr.open('GET', T.src); xhr.responseType = 'arraybuffer';
  xhr.onload = () => {
    if (!xhr.response || (xhr.status && xhr.status >= 400)) return fail(xhr.status);
    AC.decodeAudioData(xhr.response, buf => {
      fileBgm.cache[key] = prepLoop(buf, T); delete fileBgm.loading[key]; updateMusic();
    }, fail);
  };
  xhr.onerror = fail; xhr.send();
}
// ループの頭と終わりを決め、つなぎ目のプツッという音を消すために両端へごく短いフェードをかける
function prepLoop(buf, T) {
  const sr = buf.sampleRate, d0 = buf.getChannelData(0);
  let lead = 0; while (lead < d0.length && Math.abs(d0[lead]) < 0.01) lead++;
  const loopStart = Math.max(0, lead / sr - T.lead);
  const loopEnd = Math.min(buf.duration, loopStart + (T.loopSec || T.bars * 240 / T.bpm));
  const f = Math.floor(sr * 0.006), s0 = Math.floor(loopStart * sr), s1 = Math.floor(loopEnd * sr);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < f; i++) { const k = i / f; if (s0 + i < d.length) d[s0 + i] *= k; if (s1 - 1 - i >= 0) d[s1 - 1 - i] *= k; }
  }
  return { buffer: buf, loopStart, loopEnd };
}
function filePlay(key) {
  if (fileBgm.cur === key && fileBgm.src) return;
  fileStop(0.5);
  const L = fileBgm.cache[key], src = AC.createBufferSource(), g = AC.createGain(), t = AC.currentTime;
  src.buffer = L.buffer; src.loop = true; src.loopStart = L.loopStart; src.loopEnd = L.loopEnd;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.4);
  src.connect(g); g.connect(duckBus); src.start(t + 0.02, L.loopStart);
  fileBgm.cur = key; fileBgm.src = src; fileBgm.gain = g;
}
function fileStop(fade = 0.3) {
  const { src, gain } = fileBgm; if (!src) return;
  fileBgm.src = null; fileBgm.cur = null;
  try {
    const t = AC.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + fade); src.stop(t + fade + 0.05);
  } catch (e) { }
}
function updateMusic() {
  const name = wantedTrack(), key = BGM_FOR[name];
  if (cfg.bgm === 0 || !name) { musicStop(); fileStop(); return; }
  if (!ac()) return;
  if (key && BGM_FILES[key] && !fileBgm.failed[key]) {
    musicStop(); // 合成BGMは止める(読み込み中は無音で、読み終わったら流れ始める)
    if (fileBgm.cache[key]) filePlay(key); else loadBgm(key);
    return;
  }
  fileStop(); musicPlay(name);
}

// ---- クリアのジングル(短い曲ファイル)。BGM の音量で鳴らし、鳴っている間は BGM を下げる ----
const JINGLE_SRC = 'stage_clear_01.mp3', JINGLE_DUCK = 0.25, JINGLE_VOL = 0.4; // VOL: 曲ファイル自体が大きいので4割に絞る
const jingle = { buf: null, loading: false, failed: false };
function loadJingle() {
  if (!AC || jingle.buf || jingle.loading || jingle.failed) return;
  jingle.loading = true;
  const ctx = AC, xhr = new XMLHttpRequest(), fail = e => { jingle.loading = false; jingle.failed = true; console.warn('jingle load failed:', e); };
  xhr.open('GET', JINGLE_SRC); xhr.responseType = 'arraybuffer';
  xhr.onload = () => {
    if (!xhr.response || (xhr.status && xhr.status >= 400)) return fail(xhr.status);
    ctx.decodeAudioData(xhr.response, b => { jingle.loading = false; if (ctx === AC) jingle.buf = b; }, fail);
  };
  xhr.onerror = fail; xhr.send();
}
// 鳴らせたら true。BGM が 0・まだ読めていない・タイトルのデモ中は false(呼び出し側で効果音を鳴らす)
function playJingle() {
  if (!ac() || cfg.bgm === 0 || demo.quiet || AC.state !== 'running') return false;
  if (!jingle.buf) { loadJingle(); return false; }
  try {
    const t = AC.currentTime, d = jingle.buf.duration, src = AC.createBufferSource(), vol = AC.createGain(), g = duckBus.gain;
    vol.gain.value = JINGLE_VOL; src.buffer = jingle.buf; src.connect(vol); vol.connect(bgmBus); src.start(t + 0.01);
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(JINGLE_DUCK, t + 0.08);
    g.setValueAtTime(JINGLE_DUCK, t + d); g.linearRampToValueAtTime(1, t + d + 0.8);
    return true;
  } catch (e) { return false; }
}

// ---------------------------------------------------------------------
// 状態
// ---------------------------------------------------------------------
let S, screen = 'title', s = 64, dpr = 1, now = 0, busy = false, dragging = false, path = [], pv = null, infoDirty = true, turnN = 0, dragWarn = '';
const fx = { parts: [], floats: [], marks: [], shake: 0, flash: null, fade: 0, hv: { x: 2, y: 4 }, off: { x: 0, y: 0 }, pool: null, mul: 1, combo: null, hurtT: 0, hint: '' };
const tweens = [];

const sleep = ms => new Promise(r => setTimeout(r, ms));
function tween(obj, key, to, ms) { return new Promise(res => tweens.push({ obj, key, from: obj[key], to, t0: performance.now(), ms, res })); }
const C = (x, y) => [(x + 0.5) * s, (y + 0.5) * s];
function burst(x, y, color, n, sp = 3, size = 4) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = sp * (0.4 + Math.random()); fx.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, g: 0.18, life: 1, d: 0.03 + Math.random() * 0.03, color, size: size * (0.6 + Math.random() * 0.8) }); }
}
function floatText(x, y, text, color, size = 18, vy = -0.9) { fx.floats.push({ x, y, text, color, size, vy, life: 1 }); }
function hitMark(x, y, r, color) { fx.marks.push({ x, y, r, color, t0: now, rot: Math.random() * 3 }); }
function banner(text, sub) { if (demo.quiet) return; const b = $('banner'); b.innerHTML = '<b>' + text + '</b>' + (sub ? '<span>' + fmt(sub) + '</span>' : ''); b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
let toastT = 0;
function toast(t, ms = 1800) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), ms); }

// ---------- 演出：出来事ひとつずつ ----------
async function animate(ev) {
  const h = S.hero;
  if (ev.pool != null && ev.pool !== fx.pool) { fx.pool = ev.pool; infoDirty = true; }
  if (ev.mul != null && ev.mul !== fx.mul) { fx.mul = ev.mul; infoDirty = true; }
  switch (ev.t) {
    case 'move': {
      const ms = Math.max(34, 66 - turnN * 3); turnN++;
      tween(fx.hv, 'x', ev.x, ms); await tween(fx.hv, 'y', ev.y, ms); break;
    }
    case 'pick': {
      const [x, y] = C(ev.x, ev.y);
      burst(x, y, KCOL[ev.k], 7, 2.6, 3.5);
      if (ev.k === 'sword') { sfx.pick(ev.n); floatText(x, y - 8, '+' + ev.val, '#eaf2fb', 15); }
      else if (ev.k === 'coin') { sfx.coin(ev.n); floatText(x, y - 8, '+' + ev.val + 'G', '#ffcf4a', 15); }
      else if (ev.k === 'heart') { sfx.heal(); floatText(x, y - 8, ev.val ? '+' + ev.val : '満タン', '#7dffa0', 17); }
      else if (ev.k === 'shield') { sfx.shield(); floatText(x, y - 8, ev.val ? 'ガード+' + ev.val : 'ガード最大', '#8fdcff', 14); }
      else sfx.tick(ev.n);
      break;
    }
    case 'hit': {
      const [x, y] = C(ev.x, ev.y), col = ECOL[ev.e.type];
      if (!ev.blast) {
        const dx = ev.x - h.x, dy = ev.y - h.y, m = Math.hypot(dx, dy) || 1;
        tween(fx.off, 'x', dx / m * 0.42, 45); await tween(fx.off, 'y', dy / m * 0.42, 45);
      }
      const hs = 55 + Math.min(110, ev.dmg * 5) + (ev.kill ? 35 : 0);
      sfx.hit(ev.dmg); hitMark(x, y, s * (0.5 + Math.min(0.5, ev.dmg * 0.03)), '#fff7d0');
      burst(x, y, col, 6 + Math.min(10, ev.dmg), 4, 4); burst(x, y, '#1a1a1a', 4, 3, 3);
      ev.e._shake = { until: now + hs + 90, mag: 4 + Math.min(7, ev.dmg * 0.5) };
      fx.shake = Math.max(fx.shake, 2 + Math.min(8, ev.dmg * 0.4));
      floatText(x + (Math.random() * 10 - 5), y - s * 0.3, '-' + ev.dmg, '#fff', 20 + Math.min(10, ev.dmg * 0.5), -1.3);
      if (ev.capped) floatText(x, y - s * 0.7, 'ガード！', '#ffd0a0', 15, -0.6); // ボスは1ターンに最大HPの4割まで(残りは防がれる)
      await sleep(hs); // ヒットストップ
      if (!ev.blast) { tween(fx.off, 'x', 0, 70); tween(fx.off, 'y', 0, 70); if (!ev.kill) await sleep(90); }
      break;
    }
    case 'kill': {
      const [x, y] = C(ev.x, ev.y), col = ECOL[ev.e.type], big = ev.e.boss;
      sfx.kill(ev.combo); buzz(big ? 'heavy' : 'light'); burst(x, y, col, big ? 40 : 16, big ? 7 : 5, big ? 7 : 5); burst(x, y, '#fff', 6, 3, 3);
      fx.flash = { c: '255,255,255', a: big ? 0.6 : 0.14 }; fx.shake = Math.max(fx.shake, big ? 14 : 5);
      if (ev.combo >= 2) { // 連撃: 数が増えるほど大きく・明るく・高い音に
        const k = Math.min(8, ev.combo), col = k >= 5 ? '#ff5d73' : k >= 3 ? '#ff9a3c' : '#ffb347';
        floatText(x, y - s * 0.55, ev.combo + '連撃！', col, 20 + k * 3, -0.7);
        floatText(x, y - s * 0.15, '剣×' + ev.mul, '#ffe27a', 13 + k, -0.9);
        sfx.combo(k); fx.shake = Math.max(fx.shake, 4 + k); if (k >= 3) fx.flash = { c: '255,170,80', a: 0.1 + 0.03 * k };
        fx.combo = { n: ev.combo, mul: ev.mul, t0: now };
      }
      if (ev.heal) floatText((h.x + 0.5) * s, (h.y + 0.5) * s, '+' + ev.heal, '#7dffa0', 14);
      if (big) { banner(ev.e.name + ' 撃破！'); sfx.win(); await sleep(500); } else await sleep(50);
      infoDirty = true; break;
    }
    case 'rubble': { for (const [x, y] of ev.cells) { const [cx, cy] = C(x, y); burst(cx, cy, '#8a8478', 14, 4, 5); burst(cx, cy, '#3a3530', 8, 3, 4); } floatText(...C(ev.cells[0][0], ev.cells[0][1]), '岩がくだけた', '#d8d0c0', 14); await sleep(90); break; }
    case 'charge': {
      const [x, y] = C(h.x, h.y);
      sfx.level(); buzz('medium'); burst(x, y, '#ffe27a', 18, 4, 4);
      for (const [rx, ry] of ev.rubble) { const [cx, cy] = C(rx, ry); burst(cx, cy, '#8a8478', 14, 4, 5); }
      floatText(x, y - s * 0.5, '力をためた！ 次の剣+' + ev.bonus, '#ffe27a', 15, -0.6);
      if (ev.rubble.length) floatText(x, y - s * 0.1, '岩がくだけた', '#d8d0c0', 13, -0.8);
      await sleep(260); break;
    }
    case 'boom': {
      const [x, y] = C(ev.x, ev.y);
      sfx.boom(); buzz('heavy'); fx.flash = { c: '255,220,160', a: 0.45 }; fx.shake = 13;
      hitMark(x, y, s * 1.5, '#ffb347'); burst(x, y, '#ff9a3c', 26, 7, 6); burst(x, y, '#3a3030', 14, 4, 7);
      await sleep(110); break;
    }
    case 'zanshin': floatText((h.x + 0.5) * s, (h.y + 0.2) * s, '{盾}+' + ev.val, '#8fdcff', 14); break;
    case 'clang': { const [x, y] = C(ev.x, ev.y); sfx.block(); floatText(x, y - 10, ev.ghost ? 'すり抜けた' : 'はじかれた', '#ccc', 15); await sleep(160); break; }
    case 'attack': {
      const [x, y] = C(ev.x, ev.y), [hx, hy] = C(h.x, h.y);
      if (ev.bomb) { sfx.boom(); hitMark(x, y, s * 1.4, '#ffb347'); burst(x, y, '#ff9a3c', 24, 7, 6); burst(x, y, '#3a3030', 12, 4, 7); }
      else { const dx = hx - x, dy = hy - y, m = Math.hypot(dx, dy) || 1; ev.e._lunge = { dx: dx / m, dy: dy / m, t0: now, ms: 230 }; await sleep(100); }
      if (ev.dmg > 0) {
        sfx.hurt(); buzz('medium'); fx.flash = { c: '255,50,50', a: 0.28 + Math.min(0.25, ev.dmg * 0.02) }; fx.shake = Math.max(fx.shake, 5 + Math.min(9, ev.dmg * 0.6)); fx.hurtT = now;
        hitMark(hx, hy, s * 0.55, '#ff7a7a'); burst(hx, hy, '#ff5a5a', 8, 4, 4);
        floatText(hx, hy - s * 0.35, '-' + ev.dmg, '#ff6b6b', 22, -1.2);
      } else { sfx.block(); floatText(hx, hy - s * 0.35, 'ガード！', '#8fdcff', 17); burst(hx, hy, '#8fdcff', 6, 3, 3); }
      if (ev.pierce && ev.dmg > 0) floatText(hx, hy - s * 0.75, 'ガードをつらぬいた', '#8fdcff', 13);
      await sleep(ev.dmg > 0 ? 190 : 130); infoDirty = true; break;
    }
    case 'summon': { const t = S.grid[ev.y][ev.x]; if (t) t._born = now; sfx.shield(); burst(...C(ev.x, ev.y), ECOL[ev.type] || '#fff', 10, 3, 4); floatText(...C(ev.x, ev.y), HH.ENAME[ev.type] + 'が現れた', '#7dffd0', 12); await sleep(140); break; }
    case 'heal': { sfx.heal(); for (const [x, y] of ev.cells) { const [cx, cy] = C(x, y); burst(cx, cy, '#7dffa0', 6, 2, 3); } floatText(GW * s / 2, GH * s * 0.45, '敵が回復した', '#7dffa0', 15); await sleep(160); break; }
    case 'drain': { const [x, y] = C(ev.x, ev.y); sfx.heal(); burst(x, y, '#ff5d73', 8, 2.5, 3); floatText(x, y - s * 0.3, '+' + ev.val, '#ff8fa0', 16); await sleep(120); break; }
    case 'burn': { sfx.boom(); for (const [x, y] of ev.cells) { burst(...C(x, y), '#ff7a3c', 12, 4, 5); const t = S.grid[y][x]; if (t) t._born = now; } floatText(GW * s / 2, GH * s / 2, '剣が灰になった', '#ff9a6b', 17); await sleep(220); break; }
    case 'stairs': {
      const [x, y] = C(ev.x, ev.y), t = S.grid[ev.y][ev.x]; if (t) t._born = now;
      sfx.stairs(); burst(x, y, '#ffe27a', 22, 5, 5); banner('階段があらわれた');
      fx.hint = '光る階段までなぞると次の階へ'; await sleep(260); break;
    }
    case 'descend': if (!playJingle()) sfx.descend(); await tween(fx, 'fade', 1, 260); break; // 階・レッスンのクリア
    case 'spawn': { ev.cells.forEach(([x, y], i) => { const t = S.grid[y][x]; if (t) t._born = now + i * 16; }); await sleep(Math.min(170, ev.cells.length * 16 + 50)); break; }
    case 'clear': { banner('クリア！'); if (!playJingle()) sfx.win(); buzz('success'); fx.flash = { c: '255,226,122', a: 0.4 }; await sleep(700); break; }
    case 'timeup': { sfx.dead(); buzz('error'); banner('ターン切れ'); await sleep(700); break; }
    case 'dead': { sfx.dead(); buzz('error'); fx.flash = { c: '255,0,0', a: 0.6 }; fx.shake = 16; burst(...C(h.x, h.y), '#ff5a5a', 30, 6, 6); await sleep(750); break; }
  }
}

async function playTurn(p) {
  busy = true; turnN = 0; fx.pool = S.hero.atk + HH.chargeBonus(S.hero); fx.mul = 1; fx.combo = null; S.tut = null; infoDirty = true; hideTip();
  // 先に結果を計算して保存しておく(乱数は状態に入っているので、演出後の盤面と必ず一致する)。
  // 演出の途中でアプリが終了されても、1手をやり直して結果を選び直すことはできない。
  if (S.mode === 'stage') { const c = HH.deserialize(HH.serialize(S)); for (const _ of HH.turn(c, p)) { } saveRunState(c); }
  try { for (const ev of HH.turn(S, p)) await animate(ev); }
  finally { fx.pool = null; busy = false; infoDirty = true; }
  afterTurn();
}
function afterTurn() {
  updateMusic();
  if (S.mode === 'lesson') {
    if (S.phase === 'clear') { completeLesson(S.lessonId); show(showLessonClear); return; }
    if (S.phase === 'fail') { show(showLessonFail); return; }
    const L = S.lesson;
    fx.hint = S.stairs ? '光る階段までなぞると、レッスンクリア！' : L.hints ? L.hints[Math.min(S.turn, L.hints.length - 1)] : ''; infoDirty = true;
    return;
  }
  if (S.phase === 'clear') {
    clearRun(); clearInfo = recordClear(); sfx.win();
    if (HH.isBossFloor(S.floor) && !meta.reviewAsked && clearInfo.first) { // はじめてボスを倒したとき、レビューをお願いする(このクリアでは広告を出さない)
      meta.reviewAsked = true; clearInfo.review = true; saveMeta(); setTimeout(() => post('requestReview', {}), 1500);
    }
    show(showStageClear); return;
  }
  saveRun();
  if (S.phase === 'dead') {
    track('death', { stage: S.floor, diff: S.diff, turn: S.turn, enemyId: S.killedBy || '', boss: HH.isBossFloor(S.floor) });
    trackFirstFail();
    if (canReviveByAd()) track('reward_offer', { context: 'revive' }); // 復活の動画のボタンを出した回数(倒れた1回につき1回。画面の描き直しでは数えない)
    show(showDead);
  } else { if (!S.stairs) fx.hint = ''; infoDirty = true; checkNewEnemies(); }
}

// ---------------------------------------------------------------------
// 描画
// ---------------------------------------------------------------------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function circ(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); }
function txt(t, x, y, size, fill, align = 'center', stroke = '#0b0b12', lw = 4) {
  ctx.font = 'bold ' + size + 'px DotGothic16, sans-serif'; ctx.textAlign = align; ctx.textBaseline = 'middle';
  if (stroke) { ctx.lineWidth = lw; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.strokeText(t, x, y); }
  ctx.fillStyle = fill; ctx.fillText(t, x, y);
}
function eyes(x, y, gap, r, col = '#fff', pupil = '#111') { for (const d of [-1, 1]) { ctx.fillStyle = col; circ(x + d * gap, y, r); ctx.fill(); ctx.fillStyle = pupil; circ(x + d * gap + 0.6, y + 0.6, r * 0.5); ctx.fill(); } }

const ICON = {
  sword() {
    ctx.save(); ctx.rotate(0.7);
    ctx.fillStyle = '#eaf2fb'; ctx.beginPath(); ctx.moveTo(0, -27); ctx.lineTo(4, -21); ctx.lineTo(4, 8); ctx.lineTo(-4, 8); ctx.lineTo(-4, -21); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8fa6bf'; ctx.beginPath(); ctx.moveTo(0, -27); ctx.lineTo(0, 8); ctx.lineTo(-4, 8); ctx.lineTo(-4, -21); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffcf4a'; rr(-11, 7, 22, 5, 2); ctx.fill();
    ctx.fillStyle = '#7a4a2a'; ctx.fillRect(-2.5, 12, 5, 9);
    ctx.fillStyle = '#ffcf4a'; circ(0, 23, 3.4); ctx.fill();
    ctx.restore();
  },
  heart() {
    ctx.fillStyle = '#ff5d73'; ctx.beginPath(); ctx.moveTo(0, 17); ctx.bezierCurveTo(-30, -4, -15, -26, 0, -9); ctx.bezierCurveTo(15, -26, 30, -4, 0, 17); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-8, -9, 4, 2.6, -0.6, 0, 6.2832); ctx.fill();
  },
  coin() {
    ctx.fillStyle = '#b8860b'; circ(0, 2, 16); ctx.fill(); ctx.fillStyle = '#ffcf4a'; circ(0, 0, 16); ctx.fill();
    ctx.strokeStyle = '#d9a520'; ctx.lineWidth = 2.5; circ(0, 0, 10.5); ctx.stroke();
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.ellipse(-6, -7, 4, 2.2, -0.7, 0, 6.2832); ctx.fill();
  },
  shield() {
    ctx.beginPath(); ctx.moveTo(-15, -17); ctx.lineTo(15, -17); ctx.lineTo(15, 2); ctx.quadraticCurveTo(13, 16, 0, 23); ctx.quadraticCurveTo(-13, 16, -15, 2); ctx.closePath();
    ctx.fillStyle = '#3f9fd0'; ctx.fill(); ctx.strokeStyle = '#e8f6ff'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#e8f6ff'; ctx.fillRect(-2, -15, 4, 34); ctx.fillRect(-13, -6, 26, 4);
  },
  ash() { ctx.fillStyle = '#6a6470'; for (const [x, y, r] of [[-8, 6, 7], [6, 8, 8], [0, -4, 6]]) { circ(x, y, r); ctx.fill(); } ctx.fillStyle = '#8d8794'; circ(-2, -6, 3); ctx.fill(); },
  stairs() {
    const p = 0.75 + 0.25 * Math.sin(now / 180);
    ctx.fillStyle = 'rgba(255,226,122,' + (0.25 * p) + ')'; circ(0, 0, 29); ctx.fill();
    for (let i = 0; i < 4; i++) { ctx.fillStyle = ['#fff3b8', '#ffe27a', '#e0b84a', '#a8862e'][i]; ctx.fillRect(-20 + i * 10, -18 + i * 9, 40 - i * 10, 9); }
    ctx.fillStyle = '#12121a'; ctx.beginPath(); ctx.moveTo(14, 12); ctx.lineTo(22, 12); ctx.lineTo(18, 20); ctx.closePath(); ctx.fill();
  },
};
function slimeBody(col, dark) {
  const q = 1 + 0.05 * Math.sin(now / 260);
  ctx.save(); ctx.scale(1 / q, q);
  ctx.beginPath(); ctx.moveTo(-17, 8); ctx.quadraticCurveTo(-19, -18, 0, -18); ctx.quadraticCurveTo(19, -18, 17, 8); ctx.quadraticCurveTo(0, 14, -17, 8); ctx.closePath();
  ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.ellipse(-8, -10, 4, 2.5, -0.5, 0, 6.2832); ctx.fill();
  eyes(0, -3, 6, 3.6); ctx.restore();
}
const ENEMY = {
  slime() { slimeBody('#5fd27a', '#1d5a2e'); },
  bat() {
    const f = Math.sin(now / 90) * 0.35;
    for (const d of [-1, 1]) { ctx.save(); ctx.scale(d, 1); ctx.rotate(f); ctx.fillStyle = '#7b4fc4'; ctx.beginPath(); ctx.moveTo(5, -6); ctx.lineTo(25, -16); ctx.lineTo(22, -3); ctx.lineTo(17, -6); ctx.lineTo(14, 2); ctx.lineTo(9, -2); ctx.closePath(); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = '#a77be6'; circ(0, -3, 10); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-8, -9); ctx.lineTo(-6, -18); ctx.lineTo(-2, -11); ctx.moveTo(8, -9); ctx.lineTo(6, -18); ctx.lineTo(2, -11); ctx.fill();
    eyes(0, -4, 4, 2.6, '#ffe27a', '#b00');
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-3, 2); ctx.lineTo(-1.5, 6); ctx.lineTo(0, 2); ctx.lineTo(1.5, 6); ctx.lineTo(3, 2); ctx.fill();
  },
  skel() {
    ctx.fillStyle = '#f1ead8'; circ(0, -8, 14); ctx.fill(); rr(-8, 2, 16, 9, 2); ctx.fill();
    ctx.fillStyle = '#15121c'; circ(-5.5, -8, 4); ctx.fill(); circ(5.5, -8, 4); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(-2, 1); ctx.lineTo(2, 1); ctx.fill();
    ctx.fillRect(-4.5, 5, 1.5, 6); ctx.fillRect(-0.75, 5, 1.5, 6); ctx.fillRect(3, 5, 1.5, 6);
  },
  bomb() {
    ctx.fillStyle = '#24242c'; circ(0, -2, 15); ctx.fill(); ctx.strokeStyle = '#55556a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(6, -15); ctx.quadraticCurveTo(12, -24, 17, -20); ctx.stroke();
    ctx.fillStyle = Math.sin(now / 50) > 0 ? '#ffe27a' : '#ff7a3c'; circ(17, -20, 3.6 + Math.sin(now / 70)); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-9, -7); ctx.lineTo(-2, -3); ctx.lineTo(-9, -1); ctx.moveTo(9, -7); ctx.lineTo(2, -3); ctx.lineTo(9, -1); ctx.fill();
  },
  golem() {
    ctx.fillStyle = '#8d7b68'; rr(-16, -21, 32, 30, 5); ctx.fill(); ctx.strokeStyle = '#4d4034'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#6f6052'; ctx.fillRect(-16, -2, 12, 4); ctx.fillRect(4, 3, 12, 3); ctx.fillRect(-3, -21, 3, 8);
    ctx.fillStyle = '#ffd24a'; ctx.fillRect(-10, -12, 7, 4); ctx.fillRect(3, -12, 7, 4);
  },
  king() {
    ctx.save(); ctx.scale(1.2, 1.2); ctx.translate(0, 2); slimeBody('#48d9c0', '#12604f');
    ctx.fillStyle = '#ffcf4a'; ctx.beginPath(); ctx.moveTo(-10, -17); ctx.lineTo(-11, -27); ctx.lineTo(-5, -22); ctx.lineTo(0, -29); ctx.lineTo(5, -22); ctx.lineTo(11, -27); ctx.lineTo(10, -17); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff5d73'; circ(0, -21, 2); ctx.fill(); ctx.restore();
  },
  general() {
    ctx.save(); ctx.scale(1.15, 1.15); ctx.translate(0, 2); ENEMY.skel();
    ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(0, -10, 15, Math.PI, 0); ctx.lineTo(15, -8); ctx.lineTo(-15, -8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffcf4a'; ctx.beginPath(); ctx.moveTo(-13, -14); ctx.lineTo(-22, -28); ctx.lineTo(-8, -20); ctx.moveTo(13, -14); ctx.lineTo(22, -28); ctx.lineTo(8, -20); ctx.fill();
    ctx.restore();
  },
  dragon() {
    ctx.fillStyle = '#c93327'; ctx.beginPath(); ctx.moveTo(-20, -12); ctx.lineTo(-12, -28); ctx.lineTo(-7, -16); ctx.lineTo(7, -16); ctx.lineTo(12, -28); ctx.lineTo(20, -12); ctx.lineTo(13, 8); ctx.lineTo(0, 13); ctx.lineTo(-13, 8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#6b1410'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#ff7a3c'; ctx.beginPath(); ctx.moveTo(-8, 3); ctx.lineTo(8, 3); ctx.lineTo(4, 11); ctx.lineTo(-4, 11); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.moveTo(-14, -9); ctx.lineTo(-4, -5); ctx.lineTo(-12, -2); ctx.moveTo(14, -9); ctx.lineTo(4, -5); ctx.lineTo(12, -2); ctx.fill();
    ctx.fillStyle = '#111'; circ(-8, -5.5, 1.6); ctx.fill(); circ(8, -5.5, 1.6); ctx.fill();
    ctx.fillStyle = 'rgba(255,' + (140 + 80 * Math.sin(now / 80) | 0) + ',60,.9)'; circ(-3, 7, 1.8); ctx.fill(); circ(3, 7, 1.8); ctx.fill();
  },
};
// ---- 第4章以降の敵(ボスは、その章の敵に冠・角・色などを足して作る) ----
function crown(y, col = '#ffcf4a') {
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-9, y); ctx.lineTo(-10, y - 9); ctx.lineTo(-4.5, y - 5); ctx.lineTo(0, y - 11); ctx.lineTo(4.5, y - 5); ctx.lineTo(10, y - 9); ctx.lineTo(9, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff5d73'; circ(0, y - 4, 1.8); ctx.fill();
}
function beetleBody(shell, dark, jaw) {
  ctx.strokeStyle = dark; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  for (const d of [-1, 1]) for (const yy of [-2, 5, 12]) { ctx.beginPath(); ctx.moveTo(d * 12, yy); ctx.lineTo(d * 19, yy + 4); ctx.stroke(); }
  ctx.fillStyle = shell; ctx.beginPath(); ctx.ellipse(0, 3, 14, 13, 0, 0, 6.2832); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 16); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.ellipse(-6, -1, 2.6, 5.5, 0.3, 0, 6.2832); ctx.fill();
  ctx.fillStyle = dark; circ(0, -12, 7); ctx.fill();
  if (jaw) { ctx.strokeStyle = '#ffcf4a'; ctx.lineWidth = 3.2; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * 4, -16); ctx.quadraticCurveTo(d * 13, -24, d * 4, -29); ctx.stroke(); } }
  else { ctx.strokeStyle = '#a9bbff'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(0, -17); ctx.quadraticCurveTo(3, -25, -3, -29); ctx.stroke(); }
  eyes(0, -12, 3.6, 1.9, '#ffe27a', '#111');
}
function ghostBody(col, eye) {
  const f = Math.sin(now / 300) * 2;
  ctx.save(); ctx.translate(0, f);
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-14, 12); ctx.lineTo(-14, -6); ctx.arc(0, -6, 14, Math.PI, 0); ctx.lineTo(14, 12);
  for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(14 - i * 7 - 3.5, 6, 14 - (i + 1) * 7, 12);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = eye;
  ctx.beginPath(); ctx.ellipse(-5, -7, 2.8, 4, 0, 0, 6.2832); ctx.fill(); ctx.beginPath(); ctx.ellipse(5, -7, 2.8, 4, 0, 0, 6.2832); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 2, 3, 2.2, 0, 0, 6.2832); ctx.fill();
  ctx.restore();
}
function robeBody(robe, trim, glow) {
  ctx.fillStyle = robe; ctx.beginPath(); ctx.moveTo(-15, 16); ctx.quadraticCurveTo(-14, -20, 0, -22); ctx.quadraticCurveTo(14, -20, 15, 16); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = trim; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#1a1026'; ctx.beginPath(); ctx.ellipse(0, -6, 8, 9, 0, 0, 6.2832); ctx.fill();
  ctx.fillStyle = glow; circ(-3, -6, 1.9); ctx.fill(); circ(3, -6, 1.9); ctx.fill();
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(18, 16); ctx.lineTo(18, -16); ctx.stroke();
  ctx.fillStyle = glow; circ(18, -19, 4 + Math.sin(now / 200) * 0.8); ctx.fill();
}
function flameBody(outer, inner, w = 1) {
  const fl = Math.sin(now / 90) * 1.6;
  ctx.fillStyle = outer; ctx.beginPath(); ctx.moveTo(0, -23 + fl); ctx.bezierCurveTo(11 * w, -10, 16 * w, 0, 12 * w, 9); ctx.quadraticCurveTo(0, 18, -12 * w, 9); ctx.bezierCurveTo(-16 * w, 0, -9 * w, -9, 0, -23 + fl); ctx.fill();
  ctx.fillStyle = inner; ctx.beginPath(); ctx.moveTo(0, -10 - fl); ctx.bezierCurveTo(6 * w, -3, 9 * w, 3, 6 * w, 9); ctx.quadraticCurveTo(0, 13, -6 * w, 9); ctx.bezierCurveTo(-9 * w, 3, -5 * w, -3, 0, -10 - fl); ctx.fill();
  ctx.fillStyle = '#3a1a10'; circ(-4, 2, 1.9); ctx.fill(); circ(4, 2, 1.9); ctx.fill();
}
function dragonHead(col, dark, eye) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-20, -12); ctx.lineTo(-12, -28); ctx.lineTo(-7, -16); ctx.lineTo(7, -16); ctx.lineTo(12, -28); ctx.lineTo(20, -12); ctx.lineTo(13, 8); ctx.lineTo(0, 13); ctx.lineTo(-13, 8); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = 2.5; ctx.stroke();
  ctx.fillStyle = eye; ctx.beginPath(); ctx.moveTo(-14, -9); ctx.lineTo(-4, -5); ctx.lineTo(-12, -2); ctx.moveTo(14, -9); ctx.lineTo(4, -5); ctx.lineTo(12, -2); ctx.fill();
  ctx.fillStyle = '#111'; circ(-8, -5.5, 1.6); ctx.fill(); circ(8, -5.5, 1.6); ctx.fill();
}
Object.assign(ENEMY, {
  beetle() { beetleBody('#2b3f8f', '#13204d', false); },
  stag() { ctx.save(); ctx.scale(1.15, 1.15); ctx.translate(0, 2); beetleBody('#7a3a1c', '#3a1a0c', true); ctx.restore(); },
  ghost() { ghostBody('#e8ecff', '#2a2a4a'); },
  lich() { ctx.save(); ctx.scale(1.15, 1.15); ctx.translate(0, 3); ghostBody('#b9a6ff', '#1c0f3a'); crown(-19); ctx.restore(); },
  shaman() { robeBody('#6b3fa0', '#3d2260', '#7dffa0'); },
  priest() {
    ctx.save(); ctx.scale(1.12, 1.12); ctx.translate(0, 2); robeBody('#e8e0c8', '#ffcf4a', '#ffe27a');
    ctx.fillStyle = '#ffcf4a'; ctx.beginPath(); ctx.moveTo(-7, -19); ctx.lineTo(0, -31); ctx.lineTo(7, -19); ctx.closePath(); ctx.fill(); ctx.restore();
  },
  fire() { flameBody('#ff7a3c', '#ffd24a'); },
  ifrit() {
    ctx.save(); ctx.scale(1.2, 1.2); ctx.translate(0, 1); flameBody('#e8331c', '#ff9a3c', 1.1);
    ctx.fillStyle = '#3a1a10'; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * 6, -12); ctx.lineTo(d * 14, -24); ctx.lineTo(d * 10, -10); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  },
  drake() { ctx.save(); ctx.scale(0.85, 0.85); ctx.translate(0, 4); dragonHead('#4fae5a', '#1f5a28', '#ffe27a'); ctx.restore(); },
  vampire() {
    const f = Math.sin(now / 110) * 0.3;
    for (const d of [-1, 1]) { ctx.save(); ctx.scale(d, 1); ctx.rotate(f); ctx.fillStyle = '#3a1020'; ctx.beginPath(); ctx.moveTo(4, -8); ctx.lineTo(28, -18); ctx.lineTo(24, -2); ctx.lineTo(18, -6); ctx.lineTo(15, 4); ctx.lineTo(8, 0); ctx.closePath(); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = '#7a1028'; ctx.beginPath(); ctx.moveTo(-13, 16); ctx.lineTo(-10, -2); ctx.lineTo(10, -2); ctx.lineTo(13, 16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e9dce8'; circ(0, -8, 10); ctx.fill();
    ctx.fillStyle = '#1a1020'; ctx.beginPath(); ctx.moveTo(-10, -12); ctx.quadraticCurveTo(0, -24, 10, -12); ctx.lineTo(0, -15); ctx.closePath(); ctx.fill();
    eyes(0, -8, 4, 2.3, '#ff3a3a', '#300');
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-3, -2); ctx.lineTo(-2, 2); ctx.lineTo(-1, -2); ctx.moveTo(1, -2); ctx.lineTo(2, 2); ctx.lineTo(3, -2); ctx.fill();
  },
  bombking() {
    ctx.fillStyle = '#6fbf4a'; for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(d * 10, -8); ctx.lineTo(d * 22, -14); ctx.lineTo(d * 12, -1); ctx.closePath(); ctx.fill(); }
    circ(0, -4, 13); ctx.fill(); ctx.strokeStyle = '#2e5a1e'; ctx.lineWidth = 2.5; ctx.stroke();
    eyes(0, -7, 5, 2.6, '#ffe27a', '#111');
    ctx.fillStyle = '#fff'; ctx.fillRect(-6, 1, 12, 4); ctx.strokeStyle = '#2e5a1e'; ctx.lineWidth = 1; for (let i = -3; i <= 3; i += 3) { ctx.beginPath(); ctx.moveTo(i, 1); ctx.lineTo(i, 5); ctx.stroke(); }
    crown(-16);
    ctx.save(); ctx.translate(15, 13); ctx.scale(0.45, 0.45); ENEMY.bomb(); ctx.restore();
  },
  titan() {
    ctx.save(); ctx.scale(1.18, 1.18); ctx.translate(0, 2);
    ctx.fillStyle = '#6f88a0'; rr(-16, -21, 32, 30, 5); ctx.fill(); ctx.strokeStyle = '#33465a'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = '#566e86'; ctx.fillRect(-16, -2, 12, 4); ctx.fillRect(4, 3, 12, 3); ctx.fillRect(-3, -21, 3, 8);
    ctx.fillStyle = 'rgba(120,230,255,' + (0.75 + 0.25 * Math.sin(now / 160)) + ')'; ctx.fillRect(-10, -12, 7, 4); ctx.fillRect(3, -12, 7, 4);
    crown(-21, '#cfd8e6'); ctx.restore();
  },
});
ENEMY.dragon = function () {
  dragonHead('#c93327', '#6b1410', '#ffe27a');
  ctx.fillStyle = '#ff7a3c'; ctx.beginPath(); ctx.moveTo(-8, 3); ctx.lineTo(8, 3); ctx.lineTo(4, 11); ctx.lineTo(-4, 11); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,' + (140 + 80 * Math.sin(now / 80) | 0) + ',60,.9)'; circ(-3, 7, 1.8); ctx.fill(); circ(3, 7, 1.8); ctx.fill();
};

function heroSprite(guard) {
  ctx.strokeStyle = '#eaf2fb'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(14, 10); ctx.lineTo(23, -12); ctx.stroke();
  ctx.strokeStyle = '#ffcf4a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(10, 5); ctx.lineTo(19, 9); ctx.stroke();
  ctx.fillStyle = '#3f7bd9'; rr(-11, 2, 22, 18, 6); ctx.fill(); ctx.fillStyle = '#ffcf4a'; ctx.fillRect(-11, 10, 22, 3);
  ctx.fillStyle = '#ffd9b3'; circ(0, -7, 11); ctx.fill();
  ctx.fillStyle = '#d7dde6'; ctx.beginPath(); ctx.arc(0, -8, 12, Math.PI * 1.05, Math.PI * 1.95); ctx.lineTo(12, -8); ctx.lineTo(-12, -8); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ff5d73'; ctx.beginPath(); ctx.moveTo(0, -19); ctx.quadraticCurveTo(10, -30, 14, -20); ctx.quadraticCurveTo(7, -22, 3, -17); ctx.fill();
  ctx.fillStyle = '#1a1a26'; circ(-4, -4, 1.8); ctx.fill(); circ(4, -4, 1.8); ctx.fill();
  if (guard) { ctx.strokeStyle = 'rgba(143,220,255,.75)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 2, 25, -2.6, -0.5); ctx.stroke(); }
}

// ---------- ドット絵(sprites.js)を描く ----------
// 各キャラは2コマ: 2コマ目(alt)があればそれと交互に、なければ1ドット上下に揺れる。目(e)はときどき閉じる。
const PAL_BASE = { k: '#17131d', e: '#17131d', w: '#f3eee2' };
const PIX = {};
function expandRows(def, rows) {
  if (!def.mirror) return rows;
  return rows.map(r => r + r.split('').reverse().join('').slice(def.mirror === 'odd' ? 1 : 0));
}
function paintRows(rows, pal) {
  const w = Math.max(...rows.map(r => r.length)), c = document.createElement('canvas'); c.width = w; c.height = rows.length;
  const g = c.getContext('2d');
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const col = pal[r[x]]; if (r[x] !== '.' && col) { g.fillStyle = col; g.fillRect(x, y, 1, 1); } } });
  return c;
}
function buildPix() {
  for (const [k, def] of Object.entries(window.SPRITES || {})) {
    const pal = Object.assign({}, PAL_BASE, def.pal), palB = Object.assign({}, pal, def.altPal || {});
    const A = expandRows(def, def.map), B = def.alt ? expandRows(def, def.alt) : (def.altPal ? A : null);
    const shut = p => def.blink ? Object.assign({}, p, { e: pal[def.blink] }) : null;
    PIX[k] = {
      f: [paintRows(A, pal), B ? paintRows(B, palB) : null],
      b: def.blink ? [paintRows(A, shut(pal)), B ? paintRows(B, shut(palB)) : null] : null,
      bob: !B,
    };
  }
}
// x=0 を中心に、足元を y=base にそろえて描く。縦横の大きい方が box に収まる大きさにする(1ドットは最大3)。
function drawPix(name, frame, blink, box, base) {
  const P = PIX[name]; if (!P) return false;
  const img = (blink && P.b && (P.b[frame] || P.b[0])) || P.f[frame] || P.f[0], f0 = P.f[0];
  const px = Math.min(3, box / Math.max(f0.width, f0.height)), w = img.width * px, h = img.height * px, dy = P.bob && frame === 1 ? -px : 0;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, -w / 2, base - h + dy, w, h);
  return true;
}
// マスごとに少しずらして動かす(全員そろって揺れないように)。攻撃直前は速く動く。
function animFrame(x, y, fast) { const ph = ((x * 7 + y * 13) % 10) / 5; return Math.floor(now / (fast ? 170 : 430) + ph) % 2; }
function animBlink(x, y) { return (now + ((x * 5 + y * 11) % 10) * 340) % 3400 < 140; }

function drawTile(t, x, y, th) {
  if (t._born && now < t._born) return;
  let k = 1; if (t._born) { const p = Math.min(1, (now - t._born) / 190); k = p < 1 ? 1 + 0.35 * Math.sin(p * Math.PI) - (1 - p) * 0.9 : 1; if (k < 0.05) k = 0.05; }
  let [cx, cy] = C(x, y);
  if (t._shake && now < t._shake.until) { const m = t._shake.mag * Math.min(1, (t._shake.until - now) / 120) * s / 64; cx += (Math.random() * 2 - 1) * m; cy += (Math.random() * 2 - 1) * m * 0.5; }
  if (t._lunge) { const p = (now - t._lunge.t0) / t._lunge.ms; if (p < 1) { const a = Math.sin(p * Math.PI) * s * 0.4; cx += t._lunge.dx * a; cy += t._lunge.dy * a; } else t._lunge = null; }
  const u = s / 64, key = x + ',' + y, mark = pv && pv.marks[key], inPath = dragging && path.some(p => p[0] === x && p[1] === y);
  ctx.save(); ctx.translate(cx, cy); ctx.scale(u * k, u * k);
  const en = t.k === 'enemy', acts = S.rules.enemyAct, danger = en && acts && t.cd <= 1;
  rr(-29.5, -29.5, 59, 59, 4);
  if (t.k === 'floor') { ctx.globalAlpha = 0.4; ctx.fillStyle = th.cell; ctx.fill(); ctx.globalAlpha = 1; if (inPath) { ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 2; ctx.stroke(); } ctx.restore(); return; }
  ctx.fillStyle = t.k === 'rock' ? '#0000' : en ? (danger ? 'rgba(' + (120 + 50 * Math.sin(now / 130) | 0) + ',28,36,1)' : '#33203a') : th.cell; ctx.fill();
  if (t.boss) { ctx.strokeStyle = '#ffcf4a'; ctx.lineWidth = 2.5; ctx.stroke(); }
  else if (danger) { ctx.strokeStyle = '#ff5a5a'; ctx.lineWidth = 2.5; ctx.stroke(); }
  else if (inPath) { ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 2; ctx.stroke(); }
  if (en) {
    ctx.save(); if (mark === 'kill') ctx.globalAlpha = 0.45; else if (t.ghost && !danger && acts) ctx.globalAlpha = 0.55;
    if (!drawPix(t.type, animFrame(x, y, danger), animBlink(x, y), t.boss ? 52 : 46, 15)) { ctx.translate(0, -4); ENEMY[t.type](); }
    ctx.restore();
    if (acts) { // 攻撃までのターン数
      for (let i = 0; i < t.cdMax; i++) { ctx.fillStyle = i < t.cd ? (danger ? '#ff5a5a' : '#ffb347') : 'rgba(255,255,255,.14)'; circ(-23 + i * 8, -23, 3); ctx.fill(); }
      if (danger) txt('!', 22, -20, 17, '#ff5a5a');
    }
    if (t.armor) txt('鎧' + t.armor, 13, -21, t.armor > 99 ? 9 : 11, '#cfd8e6', 'center', '#0b0b12', 3);
    // 攻撃力（左・赤）とHP（右・白）
    ctx.fillStyle = '#ff6b6b'; ctx.beginPath(); ctx.moveTo(-26, 26); ctx.lineTo(-22, 15); ctx.lineTo(-18, 26); ctx.closePath(); ctx.fill();
    txt(String(t.atk), -16, 21, t.atk > 99 ? 12 : 14, '#ff8f8f', 'left');
    txt(String(Math.max(0, t.hp)), 26, 20, t.hp > 999 ? 12 : t.hp > 99 ? 14 : 17, '#fff', 'right');
    if (t.heal || t.healAll) txt('+', -22, 2, 14, '#7dffa0'); if (t.pierce) txt('貫', -21, 2, 11, '#8fdcff', 'center', '#0b0b12', 3);
    if (mark === 'kill') { ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-18, -18); ctx.lineTo(18, 14); ctx.moveTo(18, -18); ctx.lineTo(-18, 14); ctx.stroke(); }
    else if (mark === 'hurt') { ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 3; circ(0, -4, 22); ctx.stroke(); }
  } else {
    if (t.k === 'stairs') { const p = 0.6 + 0.4 * Math.sin(now / 200); rr(-29.5, -29.5, 59, 59, 4); ctx.strokeStyle = 'rgba(255,226,122,' + p + ')'; ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = 'rgba(255,226,122,' + (0.12 * p) + ')'; ctx.fill(); } // 光る階段
    if (!drawPix(t.k, 0, false, t.k === 'rock' ? 44 : 38, t.k === 'rock' ? 18 : 16) && ICON[t.k]) ICON[t.k]();
    const h = S.hero, v = t.k === 'sword' ? h.swordPow : t.k === 'shield' ? h.shieldPow : 0;
    if (v > 1) txt('+' + v, 25, 21, 13, KCOL[t.k], 'right');
  }
  ctx.restore();
}

function drawHero() {
  const h = S.hero, u = s / 64, bob = Math.sin(now / 300) * 1.5;
  // 保険: 動いていないのに絵の位置と本当の勇者がずれていたら、本当の位置に戻す(ずれたままだと、見えている勇者からなぞれない)
  if (!busy && (fx.hv.x !== h.x || fx.hv.y !== h.y) && !tweens.some(w => w.obj === fx.hv)) { fx.hv.x = h.x; fx.hv.y = h.y; }
  const cx = (fx.hv.x + 0.5 + fx.off.x) * s, cy = (fx.hv.y + 0.5 + fx.off.y) * s;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(u, u);
  if (!busy && !dragging && S.phase === 'play') { const p = (now / 900) % 1; ctx.strokeStyle = 'rgba(255,226,122,' + (0.7 * (1 - p)) + ')'; ctx.lineWidth = 3; circ(0, 0, 20 + p * 14); ctx.stroke(); }
  if (now - fx.hurtT < 260 && Math.floor(now / 40) % 2) ctx.globalAlpha = 0.35;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(0, 23, 15, 4.5, 0, 0, 6.2832); ctx.fill();
  const moving = busy && tweens.some(w => w.obj === fx.hv);
  if (PIX.hero) { // 進んでいる間は足踏み、止まっている間は小さく上下に揺れる
    if (!moving && Math.floor(now / 520) % 2) ctx.translate(0, -2.2);
    drawPix('hero', moving ? Math.floor(now / 90) % 2 : 0, !moving && now % 3100 < 130, 44, 22);
    if (h.guard > 0) { ctx.strokeStyle = 'rgba(143,220,255,.75)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 2, 25, -2.6, -0.5); ctx.stroke(); }
  } else { ctx.translate(0, bob); heroSprite(h.guard > 0); }
  ctx.restore();
  const pool = dragging && pv ? pv.eff : null; // 連撃の倍率をかけた、次の一撃の威力
  if (pool != null && path.length) {
    let bx, by;
    const l = path[path.length - 1], lt = S.grid[l[1]][l[0]], en = lt && lt.k === 'enemy' && pv.bump;
    const q = en && path.length > 1 ? path[path.length - 2] : en ? [h.x, h.y] : l;[bx, by] = C(q[0], q[1]); by -= s * 0.62;
    by = Math.max(by, 14 * u + 2);
    const w = 56 * u, hh = 26 * u; bx = Math.max(w / 2 + 2, Math.min(GW * s - w / 2 - 2, bx));
    rr(bx - w / 2, by - hh / 2, w, hh, 3 * u); ctx.fillStyle = '#ffe27a'; ctx.fill(); ctx.strokeStyle = '#12121a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save(); ctx.translate(bx - 13 * u, by); ctx.scale(u, u); drawPix('sword', 0, false, 20, 10); ctx.restore(); // 剣のアイコン + 数字
    txt(String(pool), bx + 11 * u, by + 1, 17 * u, '#12121a', 'center', null);
    if (pv.mul > 1) { // 連撃の倍率の札
      const mw = 40 * u, mh = 20 * u, right = bx + w / 2 + mw / 2 + 2 * u <= GW * s - 2, mx = right ? bx + w / 2 + mw / 2 + 2 * u : bx - w / 2 - mw / 2 - 2 * u, my = by; // 吹き出しの横(はみ出すなら左)
      rr(mx - mw / 2, my - mh / 2, mw, mh, 3 * u); ctx.fillStyle = pv.mul >= 2 ? '#ff5d73' : '#ff9a3c'; ctx.fill(); ctx.strokeStyle = '#12121a'; ctx.lineWidth = 2; ctx.stroke();
      txt('×' + pv.mul, mx, my + 1, 12 * u, '#fff', 'center', null);
    }
  }
}

// ---- ヒント(動画): この手番のおすすめの一筆を点線で見せる。なぞっている間は隠し、手番が進んだら消す ----
let hintWay = null, hintSig = '';
const hintKey = () => S ? S.floor + ':' + S.turn + ':' + S.hero.x + ',' + S.hero.y + ':' + S.hero.hp : '';
const canHintByAd = () => adsSupported() && adLeft() > 0 && S && S.mode === 'stage' && S.phase === 'play' && HH.hasMove(S);
function drawHintWay() {
  if (!hintWay || !hintWay.length) return;
  if (hintSig !== hintKey() || S.phase !== 'play') { hintWay = null; return; }
  if (dragging || busy) return;
  const h = S.hero, pts = [C(h.x, h.y)].concat(hintWay.map(p => C(p[0], p[1])));
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.55 + 0.35 * Math.abs(Math.sin(now / 420)); // ゆっくり明滅させて、自分のなぞりと見分ける
  ctx.setLineDash([s * 0.16, s * 0.14]); ctx.lineDashOffset = -now / 40;
  for (const [w, c] of [[s * 0.16, 'rgba(10,10,18,.6)'], [s * 0.08, '#8fe9ff']]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); }
  ctx.setLineDash([]); const [ex, ey] = pts[pts.length - 1]; ctx.fillStyle = '#8fe9ff'; ctx.beginPath(); ctx.arc(ex, ey, s * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawPath() {
  if (!dragging || !path.length) return;
  const h = S.hero, pts = [C(h.x, h.y)].concat(path.map(p => C(p[0], p[1])));
  ctx.save(); if (cancelHot) ctx.globalAlpha = 0.3; // キャンセルしかけている線は薄く
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [w, c] of [[s * 0.2, 'rgba(10,10,18,.75)'], [s * 0.11, '#ffe27a']]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); }
  if (pv && pv.bump && pv.bump.dmg > 0) { const [x, y] = C(pv.bump.x, pv.bump.y); txt('-' + pv.bump.dmg, x, y - s * 0.05, s * 0.34, '#ffb347'); }
  ctx.restore();
}

let overlayOpen = false;
function guideVisible() {
  if (!S.tut || busy || dragging || screen !== 'game' || overlayOpen || S.phase !== 'play') return false;
  return true;
}
function drawTut() {
  if (!guideVisible()) return;
  const h = S.hero, pts = [C(h.x, h.y)].concat(S.tut.map(p => C(p[0], p[1])));
  const T = 2200, p = (now % T) / T, q = Math.min(1, p / 0.75) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(q)), f = q - i;
  ctx.strokeStyle = 'rgba(255,226,122,.5)'; ctx.lineWidth = s * 0.09; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash([s * 0.02, s * 0.2]);
  ctx.beginPath(); pts.forEach((pt, j) => j ? ctx.lineTo(pt[0], pt[1]) : ctx.moveTo(pt[0], pt[1])); ctx.stroke(); ctx.setLineDash([]);
  const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, y = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f;
  ctx.fillStyle = 'rgba(255,255,255,' + (p > 0.85 ? (1 - p) / 0.15 * 0.8 : 0.8) + ')'; circ(x, y, s * 0.17); ctx.fill();
  ctx.strokeStyle = 'rgba(255,226,122,.9)'; ctx.lineWidth = 3; circ(x, y, s * 0.24); ctx.stroke();
}

function theme() { return S.mode === 'lesson' ? LESSON_THEME : THEMES[(HH.isEndless(S.floor) ? Math.floor((S.floor - 1) / HH.CH_LEN) : HH.chapterOf(S.floor)) % THEMES.length]; } // エンドレスは10ステージごとに景色をめぐらせる
// 描画ループ。1フレームで例外が起きても、次のフレームは必ず予約する(画面が固まらないように)。
function frame(t) {
  requestAnimationFrame(frame);
  try { drawFrame(t); } catch (e) { if (!frame.warned) { frame.warned = true; console.error(e); } }
}
function drawFrame(t) {
  now = t;
  for (let i = tweens.length - 1; i >= 0; i--) { const w = tweens[i], p = Math.min(1, (performance.now() - w.t0) / w.ms); w.obj[w.key] = w.from + (w.to - w.from) * p; if (p >= 1) { tweens.splice(i, 1); w.res(); } }
  const th = theme(), W = GW * s, H = GH * s;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = th.bg; ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (fx.shake > 0.3) { ctx.translate(fx.shake > 4 ? (Math.random() * 2 - 1) * fx.shake * 0.7 : 0, (Math.random() * 2 - 1) * fx.shake); fx.shake *= 0.86; } else fx.shake = 0;
  // 空きマスもうっすら描いて、盤面のマス目が分かるようにする
  ctx.fillStyle = 'rgba(255,255,255,.035)';
  eachCell((x, y) => { if (!S.grid[y][x]) { rr(x * s + s * 0.04, y * s + s * 0.04, s * 0.92, s * 0.92, s * 0.06); ctx.fill(); } });
  eachCell((x, y) => { const tl = S.grid[y][x]; if (tl) drawTile(tl, x, y, th); });
  drawTut(); drawHintWay(); drawPath(); drawHero();
  for (let i = fx.marks.length - 1; i >= 0; i--) {
    const m = fx.marks[i], p = (now - m.t0) / 170; if (p >= 1) { fx.marks.splice(i, 1); continue; }
    ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.rot);
    for (const [lw, c] of [[7, '#12121a'], [3.5, m.color]]) {
      ctx.strokeStyle = c; ctx.lineWidth = lw * (1 - p * 0.6); ctx.lineCap = 'round'; ctx.beginPath();
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, r0 = m.r * (0.25 + p * 0.5), r1 = m.r * (0.55 + p * 0.6) * (k % 2 ? 0.7 : 1); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); }
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,' + (1 - p) + ')'; ctx.lineWidth = 3; circ(0, 0, m.r * (0.3 + p * 0.7)); ctx.stroke(); ctx.restore();
  }
  for (let i = fx.parts.length - 1; i >= 0; i--) {
    const q = fx.parts[i]; q.x += q.vx; q.y += q.vy; q.vy += q.g; q.vx *= 0.96; q.life -= q.d; if (q.life <= 0) { fx.parts.splice(i, 1); continue; }
    ctx.fillStyle = q.color; ctx.globalAlpha = Math.min(1, q.life * 1.6); const z = q.size * (0.4 + q.life * 0.6) * s / 64; ctx.fillRect(q.x - z / 2, q.y - z / 2, z, z);
  }
  ctx.globalAlpha = 1;
  for (let i = fx.floats.length - 1; i >= 0; i--) {
    const f = fx.floats[i]; f.y += f.vy; f.vy *= 0.94; f.life -= 0.018; if (f.life <= 0) { fx.floats.splice(i, 1); continue; }
    ctx.globalAlpha = Math.min(1, f.life * 2.2); const z = f.size * s / 64 * (f.life > 0.9 ? 1 + (f.life - 0.9) * 5 : 1);
    const half = Math.min(W / 2, z * f.text.length * 0.55); // 全角文字は1文字ぶんの幅がある。盤面の外で切れないよう内側に寄せる
    txt(f.text, Math.max(half, Math.min(W - half, f.x)), Math.max(z, f.y), z, f.color);
  }
  ctx.globalAlpha = 1; ctx.restore();
  if (fx.flash) { ctx.fillStyle = 'rgba(' + fx.flash.c + ',' + fx.flash.a + ')'; ctx.fillRect(0, 0, W, H); fx.flash.a *= 0.8; if (fx.flash.a < 0.02) fx.flash = null; }
  if (fx.fade > 0.01) { ctx.fillStyle = 'rgba(5,5,10,' + fx.fade + ')'; ctx.fillRect(0, 0, W, H); }
  hud();
}

// ---------- アイコン(説明画面・HUD 用に、盤面と同じ絵を画像にする) ----------
const IMG = {};
function makeIcon(draw, size = 96, zoom = 1.35) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), keep = ctx; ctx = g;
  try { g.translate(size / 2, size / 2 + 2); g.scale(zoom * size / 96, zoom * size / 96); draw(); } catch (e) { } finally { ctx = keep; }
  return c.toDataURL();
}
function buildIcons() {
  buildPix();
  for (const k of Object.keys(ICON)) IMG[k] = makeIcon(() => { if (!drawPix(k, 0, false, 40, 16)) ICON[k](); });
  for (const k of Object.keys(ENEMY)) IMG[k] = makeIcon(() => { if (!drawPix(k, 0, false, PIX[k] && HH.ETYPES[k] && HH.ETYPES[k].boss ? 46 : 42, 18)) { ctx.translate(0, -2); ENEMY[k](); } });
  for (const k of Object.keys(PIX)) if (!IMG[k]) IMG[k] = makeIcon(() => drawPix(k, 0, false, 42, 18)); // 岩など
  IMG.floor = makeIcon(() => { rr(-22, -22, 44, 44, 4); ctx.fillStyle = '#22302e'; ctx.fill(); ctx.strokeStyle = '#f2e6c833'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]); });
  IMG.hero = makeIcon(() => { if (!drawPix('hero', 0, false, 42, 20)) heroSprite(false); });
  IMG.heroBig = makeIcon(() => { if (!drawPix('hero', 0, false, 42, 20)) heroSprite(false); }, 240, 1.6);
}
// 文中・HUD 用の小さなアイコン。余白なしでドット絵をそのまま4倍にした画像を使う(縮めても形がつぶれない)
const ICT = {};
function tightIcon(k) {
  if (ICT[k]) return ICT[k];
  const P = PIX[k]; if (!P) return IMG[k];
  const f = P.f[0], c = document.createElement('canvas'); c.width = f.width * 4; c.height = f.height * 4;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(f, 0, 0, c.width, c.height);
  return (ICT[k] = c.toDataURL());
}
const ic = k => '<img class="ic" src="' + tightIcon(k) + '" alt="">';
// 文章中の {剣} {盾} を、盤面と同じドット絵のアイコンにする(数値は「剣アイコン＋数字」で示す)
const fmt = t => String(t).replace(/\{剣\}/g, ic('sword')).replace(/\{盾\}/g, ic('shield'));

// ---------------------------------------------------------------------
// HUD と、盤面の下の案内
// ---------------------------------------------------------------------
let hudSig = '', depthSig = '';
function lessonIndex(id) { return LESSONS.findIndex(l => l.id === id); }
function goalText() { // レッスンの目標
  const L = S.lesson, n = HH.countEnemies(S);
  if (L.goal === 'stairs') return S.stairs ? '階段までなぞろう' : '敵を' + S.quota + '体倒して階段を出そう（あと' + Math.max(0, S.quota - S.kills) + '体）';
  return L.goal === 'killAll' && n > 1 && !L.requireKill && !L.limit ? L.goalText + '（あと' + n + '体）' : L.goalText;
}
function hud() {
  const h = S.hero, lesson = S.mode === 'lesson';
  let left = '';
  if (!lesson) left = HH.isBossFloor(S.floor) ? (S.bossDead ? '階段へ' : 'ボスを倒せ') : (S.stairs ? '階段へ' : 'あと' + Math.max(0, S.quota - S.kills) + '体');
  else if (S.limit) left = '残り' + Math.max(0, S.limit - S.turn) + 'ターン';
  const sn = lesson ? null : starNow();
  const sig = [S.mode, S.diff, S.lessonId, S.floor, left, h.hp, h.maxhp, h.guard, S.turn, sn && sn.n, h.atk, h.swordPow, screen, lesson ? goalText() : ''].join('|');
  if (sig !== hudSig) {
    hudSig = sig;
    $('floorName').textContent = lesson ? 'レッスン' + (lessonIndex(S.lessonId) + 1) + '　' + S.lesson.title : floorLabel(S.floor) + '　' + HH.chapterInfo(S.floor).name + (isHard(S) ? '（むずかしい）' : '');
    $('quota').textContent = left; $('quota').hidden = !left;
    $('quota').className = /階段/.test(left) ? 'go' : lesson && S.limit && S.limit - S.turn <= 1 ? 'warn' : '';
    $('hpFill').style.width = (h.hp / h.maxhp * 100) + '%'; $('hpFill').className = h.hp <= h.maxhp * 0.3 ? 'low' : '';
    $('hpTxt').textContent = 'HP ' + h.hp + ' / ' + h.maxhp;
    $('guard').innerHTML = ic('shield') + '<span>' + h.guard + '</span>'; $('guard').className = h.guard ? 'on' : '';
    // ステージ: 経験値のかわりに、いまのターン数と取れる星(あと何ターンで星が減るか)
    $('lv').textContent = lesson ? '' : S.turn + 'ターン'; $('lv').hidden = lesson;
    $('expBar').hidden = true; $('gold').hidden = lesson;
    $('atk').innerHTML = ic('sword') + '<span>' + h.atk + (h.swordPow > 1 ? '<small style="opacity:.7">（' + ic('sword') + '+' + h.swordPow + '）</small>' : '') + '</span>';
    if (!lesson) $('gold').innerHTML = sn ? '<span class="starnow s' + sn.n + '">' + starStr(sn.n) + (sn.left ? '<small> あと' + sn.left + 'ターン</small>' : '') + '</span>'
      : '';
    if (lesson) $('goalTxt').innerHTML = fmt('目標：' + goalText());
    document.body.style.background = theme().bg;
  }
  const dsig = lesson ? 'L' : String(S.floor);
  if (depthSig !== dsig) {
    depthSig = dsig; let o = '';
    if (!lesson && S.floor <= LAST_FLOOR) { // 今の章の10階ぶん(最後がボス)
      const c = HH.chapterOf(S.floor), f0 = c * HH.CH_LEN + 1;
      o = '<b class="ch">第' + (c + 1) + '章</b>';
      for (let f = f0; f < f0 + HH.CH_LEN; f++) o += '<i class="' + (f === S.floor ? 'cur' : HH.cleared(prog(S.diff), f) ? 'done' : '') + (HH.isBossFloor(f) ? ' boss' : '') + '"></i>';
    } else if (!lesson) o = '<b class="ch">果てなき深淵</b><span>到達 ' + floorLabel(Math.max(LAST_FLOOR, meta.endless[S.diff === 'hard' ? 'hard' : 'normal'] || 0)) + '</span>';
    $('depth').innerHTML = o; $('depth').hidden = lesson; $('goal').hidden = !lesson;
  }
  if (infoDirty) { infoDirty = false; $('info').innerHTML = fmt(infoHtml()); }
  updateStairsBtn();
}
function infoHtml() {
  if (busy && fx.pool != null) return '<b class="pw big">{剣} ' + fx.pool + (fx.mul > 1 ? '<small class="mul">連撃 ×' + fx.mul + '</small>' : '') + '</b>';
  if (S.phase !== 'play') return '';
  if (dragging && pv) {
    if (cancelHot) return '<span class="warn">ここで指をはなすと、なぞりをキャンセル</span>';
    const R = pv;
    if (!path.length) return '<span class="hint">となりのマスへ指をすべらせる' + (S.rules.maxLen ? '（' + S.rules.maxLen + 'マスまで）' : '') + '</span>';
    const used = R.kills || (R.bump && R.bump.dmg);
    const o = ['<b class="pw">{剣} ' + (used ? R.total + '<small style="opacity:.75"> 残り' + R.eff + '</small>' : R.eff) + (R.mul > 1 ? '<small class="mul">×' + R.mul + '</small>' : '') + '</b>'];
    if (R.kills) o.push('<b class="kl">' + R.kills + '体たおす' + (R.kills > 1 ? '（' + R.kills + '連撃）' : '') + '</b>');
    if (R.bump && R.bump.dmg) o.push('<b class="kl">' + R.bump.dmg + 'ダメージ' + (R.bump.capped ? '（ガード）' : '') + '</b>');
    if (R.heal) o.push('<span class="hl">HP+' + R.heal + '</span>');
    if (R.guardGain) o.push('<span class="gu">{盾}+' + R.guardGain + '</span>');
    if (S.rules.enemyAct && R.incoming) o.push('<b class="' + (R.taken ? 'bad' : 'ok') + '">' + (R.taken ? '被ダメージ ' + R.taken : '{盾}で防げる') + '</b>');
    if (R.cleared) o.push('<b class="ok">クリア！</b>');
    if (R.gold) o.push('<span class="gd">+' + R.gold + 'G</span>');
    if (R.stairs) o.push('<b class="ok">クリア！</b>');
    if (dragWarn) o.push('<span class="warn">' + dragWarn + '</span>');
    else if (S.rules.maxLen) o.push('<span class="sub">あと' + (S.rules.maxLen - path.length) + 'マス</span>');
    else if (S.mode === 'lesson') o.push('<span class="sub">指をはなすと実行 ・ 戻ると取り消し</span>');
    return o.join('');
  }
  const R = HH.sim(S, []);
  if (!HH.hasMove(S)) return '<span class="warn">どこにも進めない。勇者をタップすると力をためる（となりの岩も砕ける・1ターン進む）</span>';
  return '<span class="hint">' + (fx.hint || '') + '</span>' + (R.incoming ? '<b class="' + (R.taken ? 'bad' : 'ok') + '">次の被ダメージ ' + R.taken + '</b>' : '');
}

// ---------- 「階段へ」ボタン: 敵と岩を通らずに階段まで行ける道があれば、押すとその道をなぞって進む ----------
// 道は一番短いもの(なぞりの決まり: 8方向・同じマスは2回通れない・岩と岩のななめのすき間は通れない)。敵がいるマスは通らない
function stairsPath() {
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
      if (HH.gapBlocked(S, x, y, nx, ny)) continue;
      from[k] = x + ',' + y;
      if (k === goal) { // 道を組み立てて、なぞりの決まりどおりに通れるかを最後に確かめる
        const p = []; for (let c = k; c && c !== h.x + ',' + h.y; c = from[c]) p.unshift(c.split(',').map(Number));
        for (let i = 0; i < p.length; i++) if (!HH.canAdd(S, p.slice(0, i), p[i][0], p[i][1])) return null;
        return p;
      }
      if (!t || t.k !== 'stairs') q.push([nx, ny]);
    }
  }
  return null;
}
let stairsSig = '', stairsWay = null;
function updateStairsBtn() {
  const b = $('stairsBtn'); if (!b) return;
  const show = !!S && screen === 'game' && S.phase === 'play' && S.stairs && !busy && !dragging && !overlayOpen;
  // 盤面の中身が変わったら作り直す(ターンが進まなくても、広告の復活などで盤面が変わることがある)
  let board = ''; if (show) eachCell((x, y) => { const t = S.grid[y][x]; board += t ? t.k.charAt(0) + (t.k === 'enemy' ? t.hp : '') : '.'; });
  const sig = show ? [S.floor, S.turn, S.hero.x, S.hero.y, board].join('|') : 'off';
  if (sig === stairsSig) return;
  stairsSig = sig; b.hidden = !show; if (!show) { stairsWay = null; return; }
  stairsWay = stairsPath();
  b.disabled = !stairsWay;
  b.innerHTML = '階段へ' + (stairsWay ? '' : '<small>道がふさがっている</small>');
}
$('stairsBtn').addEventListener('click', () => {
  ac(); if (busy || dragging || overlayOpen || screen !== 'game' || !stairsWay) return;
  const p = stairsWay; stairsWay = null; stairsSig = ''; sfx.ui(); $('stairsBtn').hidden = true;
  playTurn(p);
});

// ---------- 長押し・タップでの説明 ----------
let tipArm = false; // ポップアップを出した指とは別の、あらためてのタップで閉じる
function showTip(x, y, extra) {
  const t = S.grid[y] && S.grid[y][x], h = S.hero; let html;
  if (x === h.x && y === h.y) {
    html = '<img src="' + IMG.hero + '"><div><h4>勇者</h4><div class="st">HP ' + h.hp + '/' + h.maxhp + ' ・ {剣}' + h.atk + ' ・ {盾}' + h.guard + '</div>剣1本ごとに {剣} +' + h.swordPow + '</div>';
  } else if (t && t.k === 'enemy') {
    const turns = S.rules.enemyAct ? (t.cd <= 1 ? '<b style="color:#ff6b6b;font-weight:normal">このターンの終わりに攻撃！</b>' : 'あと' + t.cd + 'ターンで攻撃') : '攻撃してこない';
    html = '<img src="' + IMG[t.type] + '"><div><h4>' + t.name + (t.boss ? '（ボス）' : '') + '</h4><div class="st">HP ' + t.hp + '/' + t.maxhp + ' ・ 攻撃 ' + t.atk + (t.armor ? ' ・ 鎧 ' + t.armor : '') + ' ・ ' + turns + '</div>' + ENEMY_INFO[t.type](t) + '</div>';
  } else if (t) {
    html = '<img src="' + IMG[t.k] + '"><div><h4>' + TILE_NAME[t.k] + '</h4>' + TILE_INFO[t.k](h) + (extra ? '<div class="st">' + extra + '</div>' : '') + '</div>';
  } else return;
  const el = $('tip'); el.innerHTML = '<div class="card">' + fmt(html) + '<button class="xbtn" aria-label="閉じる">✕</button></div>';
  el.hidden = false; tipArm = false; document.body.classList.add('dim');
}
function hideTip() { const el = $('tip'); if (el.hidden) return; el.hidden = true; if (!overlayOpen) document.body.classList.remove('dim'); }
// どこをタップしても閉じる(×ボタンも同じ)
$('tip').addEventListener('pointerdown', () => { tipArm = true; });
$('tip').addEventListener('click', () => { if (!tipArm) return; tipArm = false; ac(); sfx.ui(); hideTip(); });

// ---------------------------------------------------------------------
// 入力
// ---------------------------------------------------------------------
function cellAt(e) {
  const r = cv.getBoundingClientRect(), gx = (e.clientX - r.left) / r.width * GW, gy = (e.clientY - r.top) / r.height * GH;
  const x = Math.floor(gx), y = Math.floor(gy);
  return { x, y, near: Math.hypot(gx - x - 0.5, gy - y - 0.5) < 0.46 };
}
function setPath(p) { path = p; pv = dragging ? HH.sim(S, path) : null; infoDirty = true; $('cancelZone').classList.toggle('on', dragging && path.length > 0); }
// 盤面の下の「✕」に指を合わせると、はなしたときに線をキャンセルする
let cancelHot = false;
function overCancel(e) {
  const r = $('cancelZone').querySelector('.cz').getBoundingClientRect(), cx = (r.left + r.right) / 2;
  return e.clientY >= r.top - 18 && Math.abs(e.clientX - cx) <= r.width / 2 + 28;
}
function setCancelHot(v) {
  if (v === cancelHot) return;
  cancelHot = v; $('cancelZone').classList.toggle('hot', v); infoDirty = true;
  if (v) { buzz('light'); sfx.block(); }
}
let press = null;
cv.addEventListener('pointerdown', e => {
  ac(); hideTip();
  if (busy || S.phase !== 'play' || screen !== 'game' || overlayOpen) return;
  e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (err) { }
  const c = cellAt(e), h = S.hero; dragWarn = '';
  clearTimeout(press && press.timer); press = { x: e.clientX, y: e.clientY, timer: 0 };
  const isHero = c.x === h.x && c.y === h.y;
  if (isHero || HH.canAdd(S, [], c.x, c.y)) {
    dragging = true; setPath(isHero ? [] : [[c.x, c.y]]); if (!isHero) sfx.tick(0);
    // 長押し(指を動かさずに少し待つ)で、そのマスの説明を出す。なぞりは取り消す。
    press.timer = setTimeout(() => {
      if (!dragging || path.length > (isHero ? 0 : 1)) return;
      dragging = false; setPath([]); showTip(c.x, c.y); buzz('light');
    }, 450);
  } else if (c.x >= 0 && c.y >= 0 && c.x < GW && c.y < GH && S.grid[c.y][c.x] && S.grid[c.y][c.x].k === 'stairs') {
    // 階段をタップ: 敵と岩を通らずに行ける道があれば、指をはなしたときに自動で階段まで進む(長押しなら説明)
    stairsTap = { x: c.x, y: c.y };
    press.timer = setTimeout(() => { if (!stairsTap) return; stairsTap = null; showTip(c.x, c.y); buzz('light'); }, 450);
  } else if (c.x >= 0 && c.y >= 0 && c.x < GW && c.y < GH && S.grid[c.y][c.x]) {
    showTip(c.x, c.y, 'なぞりは勇者（光る輪）から始めよう');
  }
});
let stairsTap = null;
function tapStairs() {
  const way = stairsPath();
  if (!way) { toast('階段への道がふさがっている（敵か岩がじゃま）'); sfx.block(); buzz('light'); return; }
  stairsWay = null; stairsSig = ''; sfx.ui(); $('stairsBtn').hidden = true;
  playTurn(way);
}
cv.addEventListener('pointermove', e => {
  if (press && press.timer && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 12) { clearTimeout(press.timer); press.timer = 0; stairsTap = null; }
  if (!dragging) return; e.preventDefault();
  setCancelHot(path.length > 0 && overCancel(e)); if (cancelHot) return;
  const c = cellAt(e), h = S.hero, n = path.length; if (!c.near) return;
  const back = n >= 2 ? path[n - 2] : [h.x, h.y];
  if (n && c.x === back[0] && c.y === back[1]) { dragWarn = ''; setPath(path.slice(0, -1)); sfx.tick(Math.max(0, n - 2)); return; }
  const last = n ? path[n - 1] : [h.x, h.y];
  if (c.x === last[0] && c.y === last[1]) return;
  const chk = HH.addCheck(S, path, c.x, c.y);
  if (chk.ok) { dragWarn = ''; setPath(path.concat([[c.x, c.y]])); sfx.tick(n); }
  else {
    const w = chk.why === 'armor' ? '鎧' + chk.armor + '：{剣}があと' + (chk.armor - chk.pool) + '足りない'
      : chk.why === 'ghost' ? 'すり抜ける：先に1体倒すか、赤いときに'
      : chk.why === 'nopower' ? '{剣}0：先に剣を拾おう'
        : chk.why === 'twice' ? '同じマスは通れない'
          : chk.why === 'len' ? '1回になぞれるのは' + chk.max + 'マスまで'
            : chk.why === 'rock' ? '岩は通れない'
              : chk.why === 'gap' ? '岩のすき間は、ななめに通れない' : '';
    if (w && w !== dragWarn) { dragWarn = w; infoDirty = true; }
  }
});
function endDrag(go) {
  if (press) { clearTimeout(press.timer); press = null; }
  if (stairsTap) { stairsTap = null; if (go && !busy && S.phase === 'play' && !overlayOpen) tapStairs(); return; }
  if (cancelHot) { setCancelHot(false); if (dragging) { go = false; toast('なぞりをキャンセルした'); } }
  if (!dragging) return;
  dragging = false; const p = path; setPath([]); dragWarn = '';
  if (go && !p.length) { // 勇者をタップ: 力をためる(1ターン進む。レッスンでも)。動けるときは誤操作を防ぐため2回タップで
    if (!HH.hasMove(S) || (chargeAsk && now - chargeAsk < 2500)) { chargeAsk = 0; playTurn([]); return; }
    chargeAsk = now; toast('もう一度タップで力をためる（1ターン使う）'); return;
  }
  if (!go || !p.length) return;
  const L = S.mode === 'lesson' && S.lesson;
  if (L && L.requireKill && HH.sim(S, p).kills < L.requireKill) { // レッスン: 目的を果たせない線は実行しない
    fx.hint = L.requireHint; infoDirty = true; sfx.block(); buzz('light'); toast('もう一度！');
    return;
  }
  playTurn(p);
}
cv.addEventListener('pointerup', () => endDrag(true));
cv.addEventListener('pointercancel', () => endDrag(false));

// ---------------------------------------------------------------------
// 全画面パネル(タイトル・ステージ選択・メニューなど)
// ---------------------------------------------------------------------
let overlayFn = null, stack = [];
// opt.head / opt.foot は固定(スクロールしない)。まん中の html だけがスクロールする。opt.x は右上の×ボタンの動作。
// 戦闘画面の上(solid でない)では、盤面をグレーアウトして中央にポップアップで出す。
function overlay(html, solid, opt) {
  opt = opt || {};
  const o = $('overlay'), ob = o.querySelector('.ov-body'), keep = overlayFn === o._fn && ob ? ob.scrollTop : 0;
  hideTip(); if (dragging) endDrag(false);
  o.className = (solid ? 'solid' : '') + (opt.cls ? ' ' + opt.cls : '');
  o.innerHTML = '<div class="box' + (opt.x ? ' hasx' : '') + (opt.box ? ' ' + opt.box : '') + '">' + (opt.x ? '<button class="xbtn" data-act="' + opt.x + '" aria-label="閉じる">✕</button>' : '') +
    (opt.head ? '<div class="ov-head">' + fmt(opt.head) + '</div>' : '') + '<div class="ov-body">' + fmt(html) + '</div>' +
    (opt.foot ? '<div class="ov-foot">' + fmt(opt.foot) + '</div>' : '') + '</div>';
  o.hidden = false; overlayOpen = true; o.querySelector('.ov-body').scrollTop = keep; o._fn = overlayFn;
  document.body.classList.toggle('dim', !solid && screen === 'game');
}
function show(fn) { overlayFn = fn; fn(); }
function sub(fn) { stack.push(overlayFn); show(fn); }
function refresh() { if (overlayFn && overlayOpen) overlayFn(); }
function closeOverlay() { const o = $('overlay'); o.hidden = true; o.innerHTML = ''; overlayOpen = false; overlayFn = null; o._fn = null; stack = []; infoDirty = true; document.body.classList.remove('dim'); }
function back() { const prev = stack.pop(); if (prev) show(prev); else resumeGame(); }
// パネルを閉じて盤面に戻る。クリア・失敗の画面の途中なら、その画面に戻す。
function resumeGame() {
  closeOverlay();
  if (screen !== 'game') { show(showTitle); return; }
  const p = S.phase;
  if (p === 'dead') show(showDead);
  else if (p === 'clear') show(S.mode === 'stage' ? showStageClear : showLessonClear); else if (p === 'fail') show(showLessonFail);
  else if (enemyQueue.length) show(showEnemyCard);
}

const isHard = st => !!st && st.diff === 'hard';
// ---- ステージの記録・星 ----
const prog = d => meta.prog[d === 'hard' ? 'hard' : 'normal'];
const hardOpen = () => HH.cleared(prog('normal'), LAST_FLOOR); // 「むずかしい」は「ふつう」のステージ100(魔竜)をクリアすると選べる
// エンドレス(果てなき深淵): その難しさのステージ100をクリアすると開く。挑めるのは「到達したステージの次」まで。
// 負けても次のステージへ進める(ステージ番号は戻らない)
const endlessOpen = d => HH.cleared(prog(d), LAST_FLOOR);
const endlessNext = d => Math.max(LAST_FLOOR, meta.endless[d === 'hard' ? 'hard' : 'normal'] || 0) + 1;
const canPlay = (no, d) => HH.isEndless(no) ? endlessOpen(d) && no <= endlessNext(d) : HH.stageOpen(prog(d), no);
const starStr = n => '★'.repeat(n) + '☆'.repeat(3 - n);
// いまのターン数で取れる星(遊んでいる間の表示用)。エンドレスは盤面ごとの基準(S.par)。なければ星なし
function starNow() {
  if (HH.isEndless(S.floor) && !S.par) return null;
  const [t3, t2] = HH.isEndless(S.floor) ? S.par : HH.starTurns(S.floor, S.diff), t = S.turn;
  return t < t3 ? { n: 3, left: t3 - t } : t < t2 ? { n: 2, left: t2 - t } : { n: 1, left: 0 };
}
// クリアを記録する。新しく開いた章・難しさがあれば、その知らせを返す
function recordClear() {
  if (HH.isEndless(S.floor)) { // エンドレス: 星はなく、どこまで進んだかだけを残す
    const d = S.diff === 'hard' ? 'hard' : 'normal', best = meta.endless[d] || 0, no = S.floor;
    meta.endless[d] = Math.max(best, no); meta.endlessWins[d] = (meta.endlessWins[d] || 0) + 1; trackEndlessMilestones(d, best, no);
    if (S.result.stars === 3) meta.endlessStar3[d] = (meta.endlessStar3[d] || 0) + 1;
    meta.clearN = (meta.clearN || 0) + 1; meta.sinceAd = (meta.sinceAd || 0) + 1; saveMeta();
    track('endless_clear', { stage: no, diff: S.diff, turns: S.result.turns });
    return { first: no > best, newBest: no > best, news: no > best ? ['到達 ' + floorLabel(no) + '！'] : [] };
  }
  const P = prog(S.diff), r = S.result, no = S.floor, old = P[no] || { stars: 0, best: 0 };
  const chOpen = [...Array(10)].map((_, c) => HH.chapterOpen(P, c)), wasHard = hardOpen();
  const rec = { stars: Math.max(old.stars || 0, r.stars), best: old.best ? Math.min(old.best, r.turns) : r.turns };
  P[no] = rec; meta.clearN = (meta.clearN || 0) + 1; meta.sinceAd = (meta.sinceAd || 0) + 1; saveMeta();
  const news = [];
  for (let c = 1; c < 10; c++) if (!chOpen[c] && HH.chapterOpen(P, c)) news.push('第' + (c + 1) + '章「' + HH.CHAPTERS[c].name + '」が開いた！');
  if (!wasHard && hardOpen()) news.push('「むずかしい」が選べるようになった！');
  if (no === LAST_FLOOR && !old.stars) news.push('「果てなき深淵」が開いた！ステージ101から先は、どこまでも続く');
  track('stage_clear', { stage: no, diff: S.diff, turns: r.turns, stars: r.stars, best: rec.best });
  if (!old.stars && no % 10 === 0) track('milestone', { name: (S.diff === 'hard' ? 'hard' : 'normal') + '_' + no });
  return { first: !old.stars, newBest: !old.best || r.turns < old.best, more: r.stars > (old.stars || 0), news };
}

// ---- タイトル ----
function showTitle() {
  screen = 'title'; stack = []; updateMusic();
  const run = loadRun(), done = LESSONS.filter(l => meta.lessons.includes(l.id)).length, total = LESSONS.length;
  const fresh = !done && !run && !meta.runs, cont = run && run.mode === 'stage' && (run.phase === 'play' || run.phase === 'dead');
  let o = '<div class="t-top"><h1 class="logo">ひとふで勇者</h1><p class="t-sub">指でなぞって、一筆で斬りぬけろ</p></div><div class="t-bot">';
  if (fresh) o += '<button class="btn main" data-act="lessonIntro:l1">チュートリアル</button><button class="btn" data-act="stages">ステージをえらぶ</button>';
  else {
    if (cont) o += '<button class="btn main" data-act="stageContinue">つづきから<small>' + (isHard(run) ? '【むずかしい】' : '') + floorLabel(run.floor) + '（' + HH.chapterInfo(run.floor).name + '）</small></button>';
    o += '<button class="btn' + (cont ? '' : ' main') + '" data-act="stages">ステージをえらぶ</button>' +
      '<button class="btn" data-act="lessons">チュートリアル' + (done < total ? '<span class="badge">' + done + ' / ' + total + '</span>' : ' ✓') + '</button>';
  }
  o += '<div class="btns2"><button class="btn ghost" data-act="help">遊び方</button><button class="btn ghost" data-act="settings">設定</button></div></div>';
  overlay(o, true, { cls: 'demo', box: 'title' });
  demoStart(); demoPlace();
}
// デモの盤面を、ロゴとボタンのあいだに収める(入りきらなければ縮める)
function demoPlace() {
  const app = $('app'), o = $('overlay');
  app.style.transform = '';
  const a = o.querySelector('.t-top'), b = o.querySelector('.t-bot');
  if (!a || !b || !document.body.classList.contains('titlemode')) return;
  const top = a.getBoundingClientRect().bottom + 6, bot = b.getBoundingClientRect().top - 6, st = $('stage').getBoundingClientRect();
  const k = Math.max(0.55, Math.min(1, (bot - top) / st.height)), cy = (top + bot) / 2, my = (st.top + st.bottom) / 2;
  app.style.transformOrigin = '50% ' + (my - app.getBoundingClientRect().top) + 'px';
  app.style.transform = 'translateY(' + Math.round(cy - my) + 'px) scale(' + k.toFixed(3) + ')';
}

// ---- タイトルの背景: 本物のステージを、先を読む自動プレイが少ないターンでクリアしてみせるデモ ----
// 本物のルール(HH.turn)・本物の盤面(ふつう)と描画をそのまま使う。音・振動・バナーは出さず、保存・記録にも触れない。
// クリアしたら盤面に星とターン数を出して、次の章のステージへ。
const demo = { token: 0, running: false, quiet: false, turns: 0, ch: Math.floor(Math.random() * 10) };
const DIRS8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
function demoActive() { return screen !== 'game' && overlayFn === showTitle && !document.hidden; }
function demoStart() {
  if (demo.running) return;
  demo.running = true; demo.quiet = true; document.body.classList.add('titlemode'); demoBoard();
  demoLoop(++demo.token);
}
function demoStop() { // ゲームを始めるとき。走っているデモは次の区切りで止まる
  if (!demo.running) return;
  demo.token++; demo.running = false; demo.quiet = false; document.body.classList.remove('titlemode'); $('app').style.transform = '';
  busy = false; dragging = false; path = []; pv = null; fx.pool = null; fx.parts.length = 0; fx.floats.length = 0; fx.marks.length = 0;
}
// 章ごとに景色を変えながら、ボス以外のステージを順に見せる(勇者も敵も本物の強さ)
function demoBoard() {
  demo.ch = (demo.ch + 1) % 10; demo.turns = 0; demo.done = false;
  const no = demo.ch * HH.CH_LEN + 1 + Math.floor(Math.random() * (HH.CH_LEN - 1));
  S = HH.newStage(no, 'normal'); S.tut = null;
  enterBoard('', '');
}
// 線の点数(tools/stage_sim.js の上手な自動プレイと同じ考え方): 倒す・ボスを削る・傷つかない・階段へ急ぐ
function demoScore(p, R) {
  const h = S.hero; let sc = 0;
  for (const key in R.marks) { if (R.marks[key] !== 'kill') continue; const [x, y] = key.split(',').map(Number); sc += S.grid[y][x].boss ? 400 : 40 + (S.stairs ? 0 : 10); }
  if (R.bump && R.bump.dmg) { const e = S.grid[R.bump.y][R.bump.x]; sc += (e.boss ? 160 : 25) * R.bump.dmg / e.maxhp; }
  if (R.taken >= h.hp) sc -= 1e5;
  sc -= 70 * R.taken / h.hp;
  sc += 40 * Math.min(R.heal, h.maxhp - h.hp) / h.maxhp;
  if (!R.incoming) sc += 0.5 * R.guardGain;
  if (R.stairs) sc += 130 + 25 * S.overtime;
  return sc - p.length * 0.05;
}
// いちばん点の高い線を探す(長さごとに上位の線だけ残しながら広げる)
function demoPick() {
  const h = S.hero; let layer = [[]], best = null;
  for (let d = 0; d < 16 && layer.length; d++) {
    const next = [];
    for (const pth of layer) {
      const last = pth.length ? pth[pth.length - 1] : [h.x, h.y];
      for (const [dx, dy] of DIRS8) {
        const x = last[0] + dx, y = last[1] + dy;
        if (!HH.canAdd(S, pth, x, y)) continue;
        const p = pth.concat([[x, y]]), R = HH.sim(S, p), sc = demoScore(p, R);
        if (!best || sc > best.sc) best = { p, sc };
        if (!R.ended) next.push({ p, k: sc + R.pool * 4 });
      }
    }
    next.sort((a, b) => b.k - a.k); layer = next.slice(0, 12).map(o => o.p);
  }
  return best ? best.p : []; // どこにも進めなければ力をためる
}
async function demoLoop(token) {
  await sleep(900);
  while (demo.token === token) {
    if (!demoActive() || busy) { await sleep(300); continue; }
    if (S.phase !== 'play' || demo.turns >= 40) { // クリア・力尽きた・長引いた → 次のステージへ
      if (S.phase === 'clear' && !demo.done) {
        demo.done = true;
        const cx = GW * s / 2, cy = GH * s / 2;
        floatText(cx, cy, starStr(S.result.stars), '#ffe27a', 34, -0.25);
        await sleep(1600); if (demo.token !== token) return;
      }
      fx.fade = 0; await tween(fx, 'fade', 1, 400); if (demo.token !== token) return; demoBoard(); await sleep(700); continue;
    }
    const p = demoPick();
    dragging = true; setPath([]);
    for (let i = 1; i <= p.length; i++) { await sleep(120); if (demo.token !== token) return; setPath(p.slice(0, i)); }
    await sleep(360); if (demo.token !== token) return;
    dragging = false; setPath([]);
    busy = true; fx.pool = S.hero.atk + HH.chargeBonus(S.hero); fx.mul = 1;
    try { for (const ev of HH.turn(S, p)) { if (demo.token !== token) return; await animate(ev); } }
    finally { if (demo.token === token) { busy = false; fx.pool = null; } }
    demo.turns++;
    await sleep(700);
  }
}

// ---- チュートリアル ----
function showLessons() {
  screen = 'title'; updateMusic();
  const nextId = (LESSONS.find(l => !meta.lessons.includes(l.id)) || {}).id;
  let o = '<div class="lessons">';
  LESSONS.forEach((l, i) => {
    const d = meta.lessons.includes(l.id);
    o += '<button class="' + (d ? 'done' : '') + (l.id === nextId ? ' next' : '') + '" data-act="lessonIntro:' + l.id + '"><span class="no">' + (d ? '✓' : i + 1) + '</span><span><b>' + l.title + '</b><small>' + l.sub + '</small></span></button>';
  });
  o += '</div>';
  const foot = (nextId ? '' : '<button class="btn main" data-act="stages">ステージへ</button>') + '<button class="btn ghost" data-act="toTitle">タイトルへ</button>';
  overlay(o, true, { head: '<h2>チュートリアル</h2>', foot });
}
let introId = 'l1';
function showLessonIntro() {
  const L = LESSONS.find(l => l.id === introId), i = lessonIndex(introId);
  const head = '<p class="rec">レッスン ' + (i + 1) + ' / ' + LESSONS.length + '</p><h2>' + L.title + '</h2>';
  let o = '';
  if (L.enemyIntro) {
    const sp = Object.values(L.legend).find(e => e.type === L.enemyIntro), e = Object.assign({ name: HH.ENAME[L.enemyIntro], cdMax: 3 }, sp);
    o += '<div class="enemycard"><img src="' + IMG[L.enemyIntro] + '"><div><b>' + e.name + '</b><p>' + ENEMY_INFO[L.enemyIntro](e) + '</p></div></div>';
  }
  o += '<div class="intro">' + L.intro.map(t => '<p><span>' + t + '</span></p>').join('') + '</div>';
  overlay(o, true, { head, foot: '<button class="btn main" data-act="lessonStart:' + L.id + '">やってみる</button><button class="btn ghost" data-act="lessons">レッスン一覧へ</button>' });
}
function startLesson(id) {
  demoStop(); S = HH.newLesson(id); screen = 'game'; ad.fail = null;
  const L = S.lesson;
  eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.k === 'enemy' && !meta.seen.includes(t.type)) meta.seen.push(t.type); });
  saveMeta(); closeOverlay(); layout();
  enterBoard('レッスン' + (lessonIndex(id) + 1), L.title);
  fx.hint = L.hints ? L.hints[0] : ''; infoDirty = true;
  track('lesson_start', { lesson: id });
}
function completeLesson(id) {
  if (!meta.lessons.includes(id)) meta.lessons.push(id);
  track('lesson_clear', { lesson: id });
  if (!meta.tutDone && LESSONS.every(l => meta.lessons.includes(l.id))) { meta.tutDone = true; track('tutorial_complete', {}); }
  saveMeta();
}
function showLessonClear() {
  const L = S.lesson, i = lessonIndex(L.id), next = LESSONS[i + 1];
  const head = '<h2 class="win">クリア！</h2><p class="rec">レッスン' + (i + 1) + '　' + L.title + '</p>';
  let foot = next ? '<button class="btn main" data-act="lessonIntro:' + next.id + '">次のレッスンへ<small>' + next.title + '</small></button>'
    : '<button class="btn main" data-act="stages">ステージへ<small>100ステージ・少ないターンで星3をめざす</small></button>';
  foot += '<div class="btns2"><button class="btn ghost" data-act="lessonStart:' + L.id + '">もう一度</button><button class="btn ghost" data-act="lessons">レッスン一覧</button></div>';
  overlay('<div class="intro"><p><span>' + L.clear + '</span></p></div>', false, { head, foot });
}
function showLessonFail() {
  const turns = S.failReason === 'turns';
  overlay('<p class="lead">' +
    (turns ? '先に攻撃してくる敵から倒し、<br>剣を拾いながら次の敵へ向かおう。' : '赤く光った敵は、このターンの終わりに攻撃してきます。<br>盾を拾ったり、先に倒したりして身を守ろう。') + '</p>', false,
    { head: '<h2 class="bad">' + (turns ? 'ターン切れ…' : 'やられてしまった…') + '</h2>', foot: '<button class="btn main" data-act="lessonStart:' + S.lessonId + '">もう一度</button><button class="btn ghost" data-act="lessons">レッスン一覧</button>' });
}

// ---- ステージ選択 ----
const sel = { diff: 'normal', ch: 0 }; // ステージ選択でいま見ている難しさと章
function showStages() {
  screen = 'title'; updateMusic();
  if (sel.diff === 'hard' && !hardOpen()) sel.diff = 'normal';
  const P = prog(sel.diff);
  let head = '<h2>ステージをえらぶ</h2>';
  if (hardOpen()) head += '<div class="tabs">' + ['normal', 'hard'].map(d => '<button class="' + (d === sel.diff ? 'on' : '') + '" data-act="selDiff:' + d + '">' + HH.DIFFS[d].name + '　★' + HH.totalStars(prog(d)) + '</button>').join('') + '</div>';
  let o = '<div class="chaps">';
  for (let c = 0; c < 10; c++) {
    const open = HH.chapterOpen(P, c), got = [...Array(10)].reduce((n, _, i) => n + ((P[10 * c + i + 1] || {}).stars || 0), 0);
    o += '<button class="' + (c === sel.ch ? 'on' : '') + (open ? '' : ' lock') + '" data-act="selCh:' + c + '"><b>' + (open ? c + 1 : '🔒') + '</b><small>' + (open ? '★' + got : '') + '</small></button>';
  }
  o += '</div>';
  const eo = endlessOpen(sel.diff);
  o += '<button class="endlessbtn' + (sel.ch === 10 ? ' on' : '') + (eo ? '' : ' lock') + '" data-act="selCh:10"><b>' + (eo ? '∞' : '🔒') + '</b>果てなき深淵</button>';
  const c = sel.ch, ch = HH.CHAPTERS[Math.min(c, 9)];
  if (c === 10) { // エンドレス
    o += '<h3 class="chname">果てなき深淵</h3>';
    if (!eo) o += '<p class="lead lockmsg">ステージ100（' + HH.ENAME[HH.CHAPTERS[9].boss] + '）を倒すと開きます</p>';
    else {
      const dk = sel.diff === 'hard' ? 'hard' : 'normal', best = meta.endless[dk] || 0, wins = meta.endlessWins[dk] || 0, s3 = meta.endlessStar3[dk] || 0, nx = endlessNext(sel.diff);
      o += '<p class="lead lockmsg">ステージ101から先は、どこまでも続く。<br>盤面は挑戦のたびに変わり、負けても先へ進める</p>' +
        (best ? '<p class="rec" style="text-align:center">到達　' + floorLabel(best) + '・クリア ' + wins + '回・★3 ' + s3 + '回</p>' : '') +
        '<button class="btn main" data-act="play:' + nx + '">' + floorLabel(nx) + 'へ挑む</button>';
    }
    overlay(o, true, { head, foot: '<button class="btn ghost" data-act="toTitle">タイトルへ</button>' });
    return;
  }
  o += '<h3 class="chname">第' + (c + 1) + '章　' + ch.name + '</h3>';
  if (!HH.chapterOpen(P, c)) {
    o += '<p class="lead lockmsg">第' + c + '章のボス（' + floorLabel(c * HH.CH_LEN) + '）を倒すと開きます</p>';
  } else {
    o += '<div class="stages">';
    for (let i = 1; i <= HH.CH_LEN; i++) {
      const no = c * HH.CH_LEN + i, r = P[no], open = HH.stageOpen(P, no), boss = HH.isBossFloor(no);
      o += '<button class="' + (open ? '' : 'lock') + (boss ? ' boss' : '') + (r && r.stars === 3 ? ' perfect' : '') + '" data-act="play:' + no + '"' + (open ? '' : ' disabled') + '>' +
        '<b>' + (open ? no : '🔒') + '</b><small>' + (boss ? 'ボス' : '') + '</small><i>' + (r ? starStr(r.stars) : open ? '☆☆☆' : '') + '</i></button>';
    }
    o += '</div>';
  }
  overlay(o, true, { head, foot: '<button class="btn ghost" data-act="toTitle">タイトルへ</button>' });
}
// ステージを始める(やり直しも同じ: いつも同じ盤面から)
function startStage(no, diff) {
  demoStop(); S = HH.newStage(no, diff); screen = 'game'; ad.fail = null; enemyQueue = []; meta.runs++; saveMeta();
  sel.diff = S.diff; sel.ch = HH.isEndless(no) ? 10 : HH.chapterOf(no);
  closeOverlay(); layout(); enterFloor(); saveRun();
  track('stage_start', { stage: no, diff: S.diff });
}
// クリア画面から次へ進むとき(区切りの広告の基準は maybeInterstitial のところ)
function afterClear(go) { closeOverlay(); if (clearInfo && clearInfo.review) go(); else maybeInterstitial(go); }
function continueStage() {
  const run = loadRun(); if (!run) { show(showTitle); return; }
  demoStop(); S = run; screen = 'game'; ad.fail = null; enemyQueue = []; closeOverlay(); layout();
  enterBoard(S.phase === 'play' ? floorLabel(S.floor) : '', S.phase === 'play' ? 'つづきから' : '');
  fx.hint = floorHint(S.floor); infoDirty = true;
  if (S.phase !== 'play') { fx.fade = 0.6; resumeGame(); }
}
function enterFloor() {
  const boss = HH.findBoss(S), ch = HH.chapterInfo(S.floor), tag = isHard(S) ? '　【むずかしい】' : '';
  enterBoard(floorLabel(S.floor), (boss ? 'ボス：' + boss.name : HH.isEndless(S.floor) ? ch.name : '第' + (HH.chapterOf(S.floor) + 1) + '章　' + ch.name) + tag);
  fx.hint = floorHint(S.floor); infoDirty = true;
  checkNewEnemies();
}
function enterBoard(title, sub) {
  // 前の盤面(タイトルのデモなど)の演出が残っていると、勇者の絵の位置をあとから書き換えてしまう(絵と本当の勇者がずれる)。先に全部止める
  for (let i = tweens.length - 1; i >= 0; i--) { const w = tweens[i]; if (w.obj === fx.hv || w.obj === fx.off || w.obj === fx) { tweens.splice(i, 1); w.res(); } }
  const h = S.hero; fx.hv.x = h.x; fx.hv.y = h.y; fx.off.x = fx.off.y = 0; fx.parts.length = 0; fx.floats.length = 0; fx.marks.length = 0;
  fx.pool = null; fx.flash = null; dragging = false; path = []; pv = null; dragWarn = ''; hideTip();
  let i = 0; eachCell((x, y) => { const t = S.grid[y][x]; if (t) t._born = performance.now() + 120 + (i++) * 9; });
  hudSig = ''; depthSig = ''; infoDirty = true;
  fx.fade = 1; tween(fx, 'fade', 0, 300);
  if (title) banner(title, sub);
  updateMusic();
}
// はじめて出会う敵は、軽い説明カードを出す(一度見たら出さない)
let enemyQueue = [];
function checkNewEnemies() {
  if (S.mode !== 'stage' || S.phase !== 'play') return;
  eachCell((x, y) => { const t = S.grid[y][x]; if (t && t.k === 'enemy' && !meta.seen.includes(t.type)) { meta.seen.push(t.type); enemyQueue.push(t); } });
  if (!enemyQueue.length) return;
  saveMeta(); if (!overlayOpen) show(showEnemyCard);
}
function showEnemyCard() {
  const e = enemyQueue[0]; if (!e) { closeOverlay(); return; }
  overlay('<p class="rec">' + (e.boss ? 'ボスがあらわれた！' : 'はじめて出会う敵') + '</p><div class="enemycard"><img src="' + IMG[e.type] + '"><div><b>' + e.name + '</b><p>' + ENEMY_INFO[e.type](e) + '</p></div></div>' +
    '<p class="note">長押しで、いつでも説明</p>', false, { x: 'enemyOk', foot: '<button class="btn main" data-act="enemyOk">わかった</button>' });
}
// ---- クリア・力尽きた ----
let clearInfo = null; // いまのクリアの記録(画面を開き直しても同じものを出す)
function showStageClear() {
  const r = S.result, no = S.floor, ci = clearInfo || {}, endless = HH.isEndless(no);
  const next = canPlay(no + 1, S.diff);
  const head = '<h2 class="win">' + floorLabel(no) + ' クリア！</h2>' + (r.stars ? '<p class="bigstars">' + starStr(r.stars) + '</p>' : '');
  let o = '';
  for (const m of ci.news || []) o += '<p class="lead"><b>' + m + '</b></p>';
  let foot = next ? '<button class="btn main" data-act="nextStage">次のステージへ<small>' + floorLabel(no + 1) + '</small></button>' : '';
  foot += endless ? '<button class="btn ghost" data-act="stages">ステージ選択</button>'
    : '<div class="btns2"><button class="btn' + (next ? ' ghost' : ' main') + '" data-act="again">もう一度</button><button class="btn ghost" data-act="stages">ステージ選択</button></div>';
  overlay(o, false, { head, foot });
}
const canReviveByAd = () => adsSupported() && !S.reviveUsed && adLeft() > 0;
function showDead() {
  const can = canReviveByAd();
  let foot = can ? adButton('revive', '広告を見て、その場で復活', 'HP全回復・ターンはそのまま数える（1回の挑戦で1度まで）') : '';
  const endless = HH.isEndless(S.floor), dis = ad.pending ? ' disabled' : '';
  if (endless) foot += '<button class="btn main" data-act="skipStage"' + dis + '>次のステージへ<small>' + floorLabel(S.floor + 1) + '</small></button>' +
    '<div class="btns2"><button class="btn ghost" data-act="again"' + dis + '>別の盤面でもう一度</button><button class="btn ghost" data-act="stages"' + dis + '>ステージ選択</button></div>';
  else foot += '<button class="btn main" data-act="again"' + dis + '>もう一度<small>' + floorLabel(S.floor) + 'のはじめから（いつも同じ盤面）</small></button>' +
    '<button class="btn ghost" data-act="stages"' + dis + '>ステージ選択</button>';
  overlay('<p class="lead">' + floorLabel(S.floor) + '</p><p class="note">' + (endless ? '負けても、ステージは戻らない。次のステージへ進もう' : '盤面はいつも同じ。どの敵が先に攻撃してくるか、覚えておこう') + '</p>', false, { head: '<h2 class="bad">力尽きた…</h2>', foot });
}

// ---- メニュー・設定・遊び方 ----
function showMenu() {
  let o = '<button class="btn main" data-act="resume">つづける</button>';
  if (S.mode === 'lesson') o += '<button class="btn" data-act="lessonStart:' + S.lessonId + '">やり直す</button><button class="btn" data-act="lessons">レッスン一覧</button>';
  else o += '<div class="btns2"><button class="btn" data-act="again">やり直す<small>同じ盤面のはじめから</small></button><button class="btn" data-act="stages">ステージ選択</button></div>';
  if (canHintByAd()) o += adButton('hint', '広告を見て、おすすめの一筆を見る', 'この手番だけ・なぞるのは自分');
  o += '<div class="btns2"><button class="btn" data-act="help">遊び方</button><button class="btn" data-act="settings">設定</button></div>' +
    '<button class="btn ghost" data-act="toTitle">タイトルへ' + (S.mode === 'stage' ? '<small>このステージは途中から続けられます</small>' : '') + '</button>';
  overlay(o, false, { head: '<h2>メニュー</h2>', x: 'resume' });
}
function showSettings() {
  const tog = (k, on) => '<button class="tog' + (on ? ' on' : '') + '" data-act="toggle:' + k + '">' + (on ? 'ON' : 'OFF') + '</button>';
  const vol = (k, label) => '<div class="it"><span>' + label + '</span><span class="val" id="v-' + k + '">' + (cfg[k] ? cfg[k] + '%' : 'OFF') + '</span></div>' +
    '<input type="range" min="0" max="100" step="5" data-set="' + k + '" value="' + cfg[k] + '" style="--v:' + cfg[k] + '%">';
  let o = '<div class="set"><div class="sec">音</div>' + vol('bgm', 'BGM') + vol('se', '効果音');
  if (NATIVE) o += '<div class="sec">操作</div>' +
    '<div class="it"><span>振動<small>敵を倒したとき・ダメージを受けたとき</small></span>' + tog('haptic', cfg.haptic) + '</div>' +
    '<div class="it"><span>画面スリープ防止<small>遊んでいる間、画面を暗くしない</small></span>' + tog('sleep', cfg.sleep) + '</div>';
  o += '<div class="sec">その他</div>' +
    '<div class="it"><span>プライバシーポリシー</span><button class="tog" data-act="privacy">開く</button></div>';
  if (consentApplicable) o += '<div class="it"><span>広告の同意設定を管理<small>パーソナライズ広告への同意</small></span><button class="tog" data-act="consent">開く</button></div>';
  if (NATIVE) o += '<div class="it"><span>レビューを書く<small>感想をお聞かせください</small></span><button class="tog" data-act="review">開く</button></div>';
  // ほかのアプリ(同じ開発者のゲーム)。タップで App Store のページを開く
  const apps = window.HH_OTHER_APPS || [];
  if (apps.length) {
    o += '<div class="sec">ほかのアプリ</div><p class="oa-lead">同じ開発者のゲームです。タップすると App Store が開きます。</p>';
    for (const a of apps) {
      const wide = a.shotShape === 'wide';
      o += '<button class="oa" data-act="otherApp:' + a.slug + '" data-app="' + a.slug + '">' +
        '<div class="oa-head"><img src="' + a.icon + '" alt=""><div><span class="oa-name">' + a.name + '</span><span class="oa-genre">' + a.genre + '</span></div></div>' +
        '<div class="oa-catch">' + a.catch + '</div>' +
        '<div class="oa-body' + (wide ? ' wide' : '') + '"><div class="oa-points">' + a.points.map(t => '<span>・' + t + '</span>').join('') + '</div>' +
        '<img class="oa-shot" src="' + a.shot + '" alt=""></div>' +
        '<div class="oa-go">App Store で見る</div></button>';
    }
  }
  o += '</div><p class="ver">ひとふで勇者 ver ' + (window.hhAppVersion || 'web') + '</p>';
  overlay(o, screen !== 'game', { head: '<h2>設定</h2>', foot: '<button class="btn" data-act="back">閉じる</button>', x: 'back' });
}
let chargeAsk = 0; // 「もう一度タップで力をためる」の受付時刻
let helpTab = 'basic';
function showHelp() {
  const tabs = [['basic', '基本'], ['tiles', 'マス'], ['enemy', '敵'], ['adv', 'ステージ']];
  const gi = (img, html) => '<div class="gi">' + (img ? '<img src="' + IMG[img] + '">' : '') + '<div>' + html + '</div></div>';
  let body = '';
  if (helpTab === 'basic') body =
    gi('hero', '<b>勇者から指でなぞる</b>と道すじができ、指をはなすと一気に進みます。たて・よこ・ななめの8方向。同じマスは2回通れません。') +
    gi('sword', '<b>剣</b>を拾うと {剣} が増えます（画面上の {剣} の数からスタート）。そのターンかぎり。') +
    gi('slime', '敵にぶつかると {剣} の数だけダメージ。<b>{剣} がHP以上なら倒して</b>、残りで線を続けられます。足りなければ<b>削って止まります</b>。') +
    gi(null, '1本の線で続けて倒すと<b>連撃</b>。倒すたびに剣の威力が <b>×1.25、×1.5…</b>（最大×3）と上がります。弱い敵から倒して、勢いで強い敵へ。') +
    gi(null, '敵の上の<b>点</b>＝攻撃までのターン数。<b>赤く光ったら</b>このターンの終わりに攻撃が来ます。左下の赤い数字が敵の攻撃、右下の白い数字がHP。') +
    gi(null, 'なぞっている間、盤面の下に<b>結果の予想</b>が出ます。来た道を戻ると取り消し。勇者まで戻すか、画面下の<b>✕</b>に指を合わせてはなすとキャンセル。') +
    gi(null, '勇者を<b>2回タップ</b>すると<b>力をためる</b>（1ターン使う）。となりの岩が砕け、次の線の {剣} が増えます。重ねてためることもできます。') +
    gi(null, 'マスを<b>長押し</b>すると、敵やマスのくわしい説明が見られます。');
  else if (helpTab === 'tiles') body = ['sword', 'heart', 'shield', 'stairs', 'rock', 'ash', 'floor'].map(k => gi(k, '<b>' + TILE_NAME[k] + '</b>　' + TILE_INFO[k](S.hero))).join('');
  else if (helpTab === 'enemy') { // まだ開いていない章の敵は見せない(どちらかの難しさで開いた章だけ)
    const open = i => HH.chapterOpen(prog('normal'), i) || HH.chapterOpen(prog('hard'), i);
    body = HH.CHAPTERS.map((ch, i) => {
      if (!open(i)) return '';
      const e = HH.makeEnemy({ floor: i * HH.CH_LEN + 1 }, ch.star), bo = HH.makeEnemy({ floor: (i + 1) * HH.CH_LEN }, ch.boss);
      return '<div class="sec2">第' + (i + 1) + '章　' + ch.name + '</div>' +
        gi(ch.star, '<b>' + e.name + '</b>　' + ENEMY_INFO[ch.star](e)) + gi(ch.boss, '<b>' + bo.name + '</b>　' + ENEMY_INFO[ch.boss](bo));
    }).join('');
    if (HH.CHAPTERS.some((_, i) => !open(i))) body += gi(null, 'この先の章の敵は、章を開くと見られます。');
  }
  else body =
    gi('stairs', '決められた数の敵を倒すと<b>階段</b>があらわれます。なぞると<b>ステージクリア</b>。階段が出たあとは、敵が少しずつ強くなります。敵や岩を通らずに行けるときは、<b>階段をタップ</b>するか画面下の<b>「階段へ」</b>で、自動で階段まで進めます。') +
    gi(null, '<b>少ないターンでクリアするほど星が増えます</b>（★1〜★3）。遊んでいる間、上に「いま取れる星」と、あと何ターンで星が減るかが出ます。') +
    gi(null, '盤面は<b>いつも同じ</b>。同じ動きをすれば、補充されるマスまで同じです。どの順で倒せば早いか、どこで遠回りしたかを考えて、★3をめざそう。') +
    gi('hero', '勇者の強さはステージごとに決まっていて、<b>育ちません</b>。どのステージからでも、同じ条件で挑戦できます。') +
    gi('sword', '線は<b>何マスでも</b>なぞれます。なぞったマスには新しいマスが補充されます（階段が出るまで）。') +
    gi('rock', 'ステージ2からは<b>岩</b>の地形。岩も、岩と岩のななめのすき間も通れません。バクダンの爆発で壊せます。') +
    gi('king', '10ステージごとに章が変わり、章の最後（10ステージ目）に<b>ボス</b>。ボスは<b>1ターンに最大HPの4割まで</b>しか削れず、それ以上は<b>ガード</b>されます。何回かに分けて削ろう。') +
    gi(null, '章の中は、前のステージをクリアすると次へ進めます。章の最後の<b>ボスを倒すと、次の章</b>が遊べるようになります。星は、少ないターンでクリアできたかの記録です。') +
    gi(null, 'ステージ100（魔竜）をクリアすると<b>むずかしい</b>が選べるようになります。同じ100ステージを、強い敵で遊べます。') +
    gi(null, 'ステージ100をクリアすると<b>果てなき深淵</b>が開きます。ステージ101から先は、どこまでも続き、盤面は挑戦のたびに変わります。負けても、別の盤面でもう一度挑むか、<b>そのまま次のステージへ</b>進めます。ステージは戻らないので、どこまで行けるか挑戦しよう。');
  overlay('<div class="guide">' + body + '</div>', screen !== 'game', {
    head: '<h2>遊び方</h2><div class="tabs">' + tabs.map(([k, n]) => '<button class="' + (k === helpTab ? 'on' : '') + '" data-act="tab:' + k + '">' + n + '</button>').join('') + '</div>',
    foot: '<button class="btn" data-act="back">閉じる</button>', x: 'back' });
}

// ---- パネルのボタン ----
$('overlay').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return; ac(); sfx.ui();
  const [a, v] = b.dataset.act.split(':');
  switch (a) {
    case 'lessons': stack = []; show(showLessons); break;
    case 'lessonIntro': introId = v; stack = []; show(showLessonIntro); break;
    case 'lessonStart': startLesson(v); break;
    case 'stages': {
      stack = []; if (S.mode === 'stage' && screen === 'game' && S.phase === 'play') saveRun();
      if (S.mode === 'stage' && screen === 'game' && S.phase === 'clear') { afterClear(() => show(showStages)); break; }
      closeOverlay(); show(showStages); break;
    }
    case 'selDiff': sel.diff = v === 'hard' ? 'hard' : 'normal'; refresh(); break;
    case 'selCh': sel.ch = Math.max(0, Math.min(10, +v || 0)); refresh(); break;
    case 'play': if (canPlay(+v, sel.diff)) startStage(+v, sel.diff); break;
    case 'again': { const no = S.floor, d = S.diff; if (S.phase === 'clear') afterClear(() => startStage(no, d)); else startStage(no, d); break; }
    case 'nextStage': { const no = S.floor + 1, d = S.diff; if (canPlay(no, d)) afterClear(() => startStage(no, d)); break; }
    case 'skipStage': { // エンドレスで負けたとき: このステージを越えたことにして、次のステージへ(ステージ番号は戻らない)
      if (!HH.isEndless(S.floor) || S.phase !== 'dead') break;
      const no = S.floor, d = S.diff === 'hard' ? 'hard' : 'normal';
      trackEndlessMilestones(d, meta.endless[d] || 0, no);
      meta.endless[d] = Math.max(meta.endless[d] || 0, no); saveMeta(); clearRun();
      track('endless_skip', { stage: no, diff: d });
      startStage(no + 1, d); break;
    }
    case 'stageContinue': continueStage(); break;
    case 'help': sub(showHelp); break;
    case 'settings': sub(showSettings); break;
    case 'tab': helpTab = v; $('overlay')._fn = null; refresh(); break; // タブを変えたら先頭から
    case 'back': back(); break;
    case 'resume': resumeGame(); break;
    case 'toTitle': if (S.mode === 'stage' && screen === 'game' && S.phase !== 'clear') saveRun(); closeOverlay(); show(showTitle); break;
    case 'enemyOk': enemyQueue.shift(); if (enemyQueue.length) refresh(); else resumeGame(); break;
    case 'ad': requestAd(v); break;
    case 'toggle': {
      cfg[v] = !cfg[v]; store.set('hh-' + v, cfg[v] ? '1' : '0');
      if (v === 'sleep') post('settings', { sleep: cfg.sleep });
      if (v === 'haptic' && cfg.haptic) buzz('light');
      refresh(); break;
    }
    case 'privacy': post('openURL', { url: 'https://eik-awa.github.io/privacy_policy/' }); if (!NATIVE) window.open('https://eik-awa.github.io/privacy_policy/', '_blank'); break;
    case 'consent': closeOverlay(); setTimeout(() => { post('privacy', { action: 'manageConsent' }); resumeGame(); }, 250); break;
    case 'review': post('requestReview', {}); break;
    case 'otherApp': {
      const app = (window.HH_OTHER_APPS || []).find(x => x.slug === v); if (!app) break;
      const url = 'https://apps.apple.com/jp/app/id' + app.id;
      track('other_app_open', { app: app.slug, from: 'settings' });
      post('openURL', { url }); if (!NATIVE) window.open(url, '_blank');
      break;
    }
  }
});
$('overlay').addEventListener('input', e => {
  const k = e.target.dataset && e.target.dataset.set; if (!k) return;
  const v = clampVol(e.target.value); cfg[k] = v; store.set('hh-' + k + '-v', v);
  e.target.style.setProperty('--v', v + '%'); const lab = $('v-' + k); if (lab) lab.textContent = v ? v + '%' : 'OFF';
  ac(); applyVolumes(); if (k === 'bgm') updateMusic();
});
$('overlay').addEventListener('change', e => { if (e.target.dataset && e.target.dataset.set === 'se') sfx.pick(3); });
$('menuBtn').addEventListener('click', () => {
  ac(); if (busy || overlayOpen || screen !== 'game') return; sfx.ui();
  if (canHintByAd()) track('reward_offer', { context: 'hint' }); // ヒントの動画のボタンを出した回数(メニューを開いた1回につき1回)
  show(showMenu);
});
$('goalRetry').addEventListener('click', () => {
  ac(); if (busy || overlayOpen || screen !== 'game') return; sfx.ui();
  if (S.mode === 'lesson') startLesson(S.lessonId);
});

// ---------------------------------------------------------------------
// 画面サイズ・アプリの出入り・起動
// ---------------------------------------------------------------------
function layout() { hudSig = ''; depthSig = ''; hud(); resize(); }
function resize() {
  const vw = Math.min(window.innerWidth, 520), vh = window.innerHeight;
  const top = $('hud').getBoundingClientRect().bottom, bot = $('info').offsetHeight + $('cancelZone').offsetHeight;
  s = Math.max(36, Math.floor(Math.min((vw - 12) / GW, (vh - top - bot - 12) / GH, 86)));
  dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = GW * s * dpr; cv.height = GH * s * dpr; cv.style.width = GW * s + 'px'; cv.style.height = GH * s + 'px';
  $('app').style.width = GW * s + 'px';
}
window.addEventListener('resize', () => { resize(); if (demo.running) demoPlace(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (AC) AC.suspend().catch(() => { });
    if (dragging) endDrag(false);
  } else wakeAudio();
});
window.addEventListener('pageshow', () => wakeAudio());
window.addEventListener('focus', () => wakeAudio());
document.addEventListener('pointerdown', () => wakeAudio(), { passive: true });
// 長押しメニュー(画像の保存など)とドラッグを出さない
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('dragstart', e => e.preventDefault());

function boot() {
  buildIcons();
  S = HH.newStage(1, 'normal'); // タイトルの背景用
  layout(); show(showTitle);
  requestAnimationFrame(frame);
  post('appReady', {}); post('settings', { sleep: cfg.sleep });
  track('user_props', { stars: HH.totalStars(prog('normal')), starsHard: HH.totalStars(prog('hard')) });
}
(document.fonts && document.fonts.load ? document.fonts.load('16px DotGothic16').catch(() => { }) : Promise.resolve()).then(boot);
window.__game = { get S() { return S; }, set S(v) { S = v; }, get fx() { return fx; }, playTurn, get busy() { return busy; }, meta, fileBgm, get AC() { return AC; }, startStage, enterFloor, saveRun };
