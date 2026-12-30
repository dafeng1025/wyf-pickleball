// 本機測試：node tests/run-tests.mjs（在 repo 根目錄執行）
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; } else { fail++; console.error('FAIL:', name); } }
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name + ' (got ' + JSON.stringify(a) + ')'); }

/* ---------- 1. 種子資料完整性與單一來源 ---------- */
const seed = JSON.parse(readFileSync(new URL('../seed/seed.json', import.meta.url), 'utf8'));
const seedJs = readFileSync(new URL('../js/seed.js', import.meta.url), 'utf8');
const seedGs = readFileSync(new URL('../gas/Seed.gs', import.meta.url), 'utf8');
ok(seedJs.includes(JSON.stringify(seed)), 'js/seed.js 與 seed.json 同源');
ok(seedGs.includes(JSON.stringify(seed)), 'gas/Seed.gs 與 seed.json 同源');
const keys = seed.blocks.map(b => b.key);
eq(new Set(keys).size, keys.length, '區塊 key 不重複');
eq(seed.blocks.filter(b => b.key.startsWith('technique.card-')).length, 7, '技術卡 7 張');
eq(seed.blocks.filter(b => /^beginner\.week-\d$/.test(b.key)).length, 4, '初學者 4 週');
eq(seed.blocks.filter(b => b.body.level === 'elem').length, 6, '國小 6 節');
eq(seed.blocks.filter(b => b.body.level === 'junior').length, 6, '國中 6 節');
seed.blocks.filter(b => b.body.level).forEach(b => {
  eq(b.body.flow.reduce((s, f) => s + f[0], 0), 40, b.key + ' 流程合計 40 分鐘');
});
eq(seed.quiz.length, 10, '測驗 10 題');
seed.quiz.forEach(q => ok(q.options.length >= 2 && q.answer_index >= 0 && q.answer_index < q.options.length, q.quiz_id + ' 正解有效'));
const seedText = JSON.stringify(seed);
ok(!/報名|聯絡方式|課程費用|價格/.test(seedText.replace('不推薦品牌', '')), '種子無招生/聯絡/價格欄位');
ok(seedText.includes('吳源豐') && seedText.includes('中華民國匹克球總會 丙級教練證'), '教練姓名與證照在種子內');
for (const img of ['assets/hero.jpg', 'assets/paddle.jpg', 'assets/school.jpg', 'assets/coach.jpg']) {
  ok(seedText.includes(img), '種子含圖片路徑 ' + img);
  ok(existsSync(new URL('../' + img, import.meta.url)), '圖片檔存在 ' + img);
}

/* ---------- 2. 計分邏輯 ---------- */
const Score = require('../js/score-logic.js');
let g = Score.createGame(11, 'A');
eq(Score.callOf(g), '0-0-2', '開局喊分 0-0-2');
eq(Score.sideOf(g), 'right', '0 分站右發球區');
let ev = Score.rally(g, 'B'); // 開局失分直接換邊
eq(ev.type, 'side-out-opening', '開局失分直接換邊');
eq([g.serving, g.server, Score.callOf(g)], ['B', 1, '0-0-1'], '換 B 隊一號發球');
ev = Score.rally(g, 'A'); // 接發贏球不得分，一號換二號
eq([ev.type, g.score.B, g.server], ['second-server', 0, 2], '接發贏球不得分、一號換二號');
ev = Score.rally(g, 'B'); // 發球方得分
eq([ev.type, g.score.B, Score.sideOf(g)], ['point', 1, 'left'], '得分後奇數站左邊');
ev = Score.rally(g, 'A'); // 二號失分換邊
eq([ev.type, g.serving, g.server], ['side-out', 'A', 1], '二號失分換邊');
// 10-10、11-10 未結束、12-10 結束
g = Score.createGame(11, 'A'); g.score = { A: 10, B: 10 }; g.serving = 'A'; g.server = 1; g.opening = false;
Score.rally(g, 'A'); eq([g.score.A, g.winner], [11, null], '11-10 未結束（需領先 2 分）');
Score.rally(g, 'A'); eq(g.winner, 'A', '12-10 結束');
// 復原
g = Score.createGame(11, 'A'); Score.rally(g, 'A'); Score.rally(g, 'A');
const un = Score.undo(g); eq([un.a, Score.callOf(g)], [1, '1-0-2'], '復原上一球');
eq([Score.threshold(Score.createGame(11)), Score.threshold(Score.createGame(15)), Score.threshold(Score.createGame(21))], [6, 8, 11], '換邊門檻 6/8/11');

/* ---------- 3. GAS 後端（mock Sheets） ---------- */
class Sheet {
  constructor(name) { this.name = name; this.rows = []; }
  getLastRow() { return this.rows.length; }
  appendRow(r) { this.rows.push(r.slice()); }
  getDataRange() { const rows = this.rows; return { getValues: () => rows.map(r => r.slice()) }; }
  getRange(row, col, nr, nc) {
    const rows = this.rows;
    return { setValues(vals) { for (let i = 0; i < nr; i++) rows[row - 1 + i] = vals[i].slice(); } };
  }
  deleteRow(r) { this.rows.splice(r - 1, 1); }
}
const sheets = {};
const props = {}, cacheStore = {};
const sandbox = {
  console, Logger: { log() {} },
  SpreadsheetApp: { getActiveSpreadsheet: () => ({
    getSheetByName: n => sheets[n] || null,
    insertSheet: n => (sheets[n] = new Sheet(n))
  }) },
  PropertiesService: { getScriptProperties: () => ({
    getProperty: k => (k in props ? props[k] : null),
    setProperty: (k, v) => { props[k] = String(v); },
    deleteProperty: k => { delete props[k]; }
  }) },
  CacheService: { getScriptCache: () => ({
    get: k => cacheStore[k] || null,
    put: (k, v) => { cacheStore[k] = v; },
    remove: k => { delete cacheStore[k]; }
  }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: s => ({ setMimeType() { return s; } }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: 'SHA_256' }, Charset: { UTF_8: 'UTF_8' },
    computeDigest: (algo, s) => Array.from(crypto.createHash('sha256').update(s, 'utf8').digest()).map(b => b > 127 ? b - 256 : b),
    computeHmacSha256Signature: (s, key) => Array.from(crypto.createHmac('sha256', key).update(s).digest()).map(b => b > 127 ? b - 256 : b),
    base64EncodeWebSafe: v => Buffer.from(Array.isArray(v) ? v.map(b => b & 0xff) : v, Array.isArray(v) ? undefined : 'utf8').toString('base64url'),
    base64DecodeWebSafe: s => Array.from(Buffer.from(s, 'base64url')),
    newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes.map(b => b & 0xff)).toString('utf8') }),
    getUuid: () => crypto.randomUUID(),
    formatDate: (d) => d.toISOString().slice(0, 19).replace('T', ' ')
  }
};
vm.createContext(sandbox);
vm.runInContext(readFileSync(new URL('../gas/Seed.gs', import.meta.url), 'utf8'), sandbox);
vm.runInContext(readFileSync(new URL('../gas/Code.gs', import.meta.url), 'utf8'), sandbox);
const post = obj => JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify(obj) } }));
const get = action => JSON.parse(sandbox.doGet({ parameter: { action } }));

sandbox.setup();
ok(sheets.Content.rows.length === seed.blocks.length + 1, 'setup 匯入全部區塊');
ok(sheets.Quiz.rows.length === 11, 'setup 匯入 10 題');
let pub = get('content');
ok(pub.ok && pub.data.blocks.length === seed.blocks.length, '公開 API 回全部已發布區塊');
ok(!JSON.stringify(pub).includes('admin_password'), '公開回應不含 Settings/密碼欄位');
// 未設密碼不能登入；設密碼後雜湊存 Sheets 且非明文
eq(post({ action: 'login', password: 'x' }).error, 'not_setup', '未設密碼回 not_setup');
sandbox.setAdminPassword_('test-password-123');
const settingsText = JSON.stringify(sheets.Settings.rows);
ok(settingsText.includes('admin_password_hash') && !settingsText.includes('test-password-123'), '密碼加鹽雜湊存 Settings、無明文');
eq(post({ action: 'login', password: 'wrong-password' }).error, 'bad_password', '錯密碼被拒');
const login = post({ action: 'login', password: 'test-password-123' });
ok(login.ok && login.data.token, '正確密碼登入取得 Token');
const token = login.data.token;
eq(post({ action: 'listBlocks', token: 'bad.token' }).error, 'unauthorized', '假 Token 被拒');
// 草稿不外洩
const hero = seed.blocks.find(b => b.key === 'hero.beginner');
const draftBody = { ...hero.body, heading: '草稿標題不應外洩' };
ok(post({ action: 'saveDraft', token, key: 'hero.beginner', body: draftBody, base_version: 1 }).ok, '存草稿成功');
pub = get('content');
ok(!JSON.stringify(pub).includes('草稿標題不應外洩'), '存草稿後公開 API 查不到草稿');
ok(JSON.stringify(pub).includes(hero.body.heading), '公開站仍是舊已發布文字');
// 版號衝突
eq(post({ action: 'saveDraft', token, key: 'hero.beginner', body: draftBody, base_version: 99 }).error, 'conflict', 'base_version 衝突被拒');
// 發布
ok(post({ action: 'publishBlock', token, key: 'hero.beginner' }).ok, '發布成功');
pub = get('content');
ok(JSON.stringify(pub).includes('草稿標題不應外洩'), '發布後公開 API 是新文字');
ok(sheets.History.rows.length >= 2, '發布前舊版已備份 History');
// 歷史還原進草稿（不直接上線）
const hist = post({ action: 'listHistory', token, key: 'hero.beginner' }).data.history;
ok(hist.length >= 1, '歷史清單有版本');
ok(post({ action: 'restoreToDraft', token, key: 'hero.beginner', history_id: hist[0].history_id }).ok, '還原到草稿成功');
pub = get('content');
ok(JSON.stringify(pub).includes('草稿標題不應外洩'), '還原進草稿後公開站不變');
ok(post({ action: 'discardDraft', token, key: 'hero.beginner' }).ok, '捨棄草稿成功');
// 題庫草稿/發布
const q = { ...seed.quiz[0], question: '草稿題目不應外洩？' };
ok(post({ action: 'saveQuizDraft', token, quiz: q }).ok, '題庫存草稿');
ok(!JSON.stringify(get('content')).includes('草稿題目不應外洩'), '題庫草稿不外洩');
ok(post({ action: 'publishQuiz', token, quiz_id: q.quiz_id }).ok, '題庫發布');
ok(JSON.stringify(get('content')).includes('草稿題目不應外洩'), '題庫發布後生效');
// 匯出不含雜湊；匯入進草稿
const exp = post({ action: 'exportAll', token });
ok(exp.ok && !JSON.stringify(exp).includes('admin_password'), '匯出備份不含密碼雜湊');
ok(post({ action: 'importAll', token, payload: exp.data, mode: 'draft' }).ok, '匯入進草稿成功');
// 改密碼：舊 Token 失效、新密碼可登入
ok(post({ action: 'changePassword', token, current_password: 'test-password-123', new_password: 'new-password-456' }).ok, '改密碼成功');
eq(post({ action: 'listBlocks', token }).error, 'unauthorized', '改密碼後舊 Token 失效');
eq(post({ action: 'login', password: 'test-password-123' }).error, 'bad_password', '舊密碼失效');
ok(post({ action: 'login', password: 'new-password-456' }).ok, '新密碼可登入');
// 登入失敗鎖定
sandbox.setAdminPassword_('lock-test-789');
for (let i = 0; i < 5; i++) post({ action: 'login', password: 'nope-nope' });
eq(post({ action: 'login', password: 'lock-test-789' }).error, 'locked', '失敗 5 次鎖定 10 分鐘');

console.log(`\n測試結果：${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
