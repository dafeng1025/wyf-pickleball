/**
 * 匹克球教學網站 GAS 後端
 * 前端 GitHub Pages -> 本 Web App -> Google Sheets（Content/Settings/History/Quiz）
 * 部署步驟見 repo 的 README.md。密碼只存加鹽雜湊於 Settings 表，不存明文。
 * 種子資料在 Seed.gs（與 seed/seed.json 同源，由 tools/sync-seed.mjs 產生）。
 */
var SHEETS = {
  Content: ['key', 'section', 'title', 'published_json', 'draft_json', 'status', 'sort', 'enabled', 'updated_at', 'draft_updated_at', 'version'],
  Settings: ['key', 'value', 'updated_at'],
  History: ['history_id', 'key', 'published_json', 'version', 'published_at', 'saved_at', 'note'],
  Quiz: ['quiz_id', 'published_json', 'draft_json', 'status', 'updated_at', 'draft_updated_at', 'version']
};
var SECTIONS = ['site', 'hero', 'about', 'rules', 'technique', 'beginner', 'lesson', 'faq', 'coach', 'practice'];
var TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 小時
var MAX_FAILS = 5, LOCK_MS = 10 * 60 * 1000, HISTORY_KEEP = 20, MAX_JSON_CHARS = 45000;

/* ================= 初次設定（在 GAS 編輯器手動執行） ================= */
/** 建立四張表＋匯入種子內容（已發布）。重跑不會覆蓋既有內容。 */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(SHEETS[name]);
  });
  if (!getSetting_('content_version')) setSetting_('content_version', '1');
  var content = readTable_('Content');
  if (content.rows.length === 0 && typeof SEED_DATA !== 'undefined') {
    SEED_DATA.blocks.forEach(function (b) {
      appendRow_('Content', {
        key: b.key, section: b.section, title: b.title,
        published_json: JSON.stringify(b.body), draft_json: '', status: 'published',
        sort: b.sort || 0, enabled: b.enabled !== false,
        updated_at: nowStr_(), draft_updated_at: '', version: 1
      });
    });
    (SEED_DATA.quiz || []).forEach(function (q) {
      appendRow_('Quiz', {
        quiz_id: q.quiz_id, published_json: JSON.stringify(q), draft_json: '',
        status: 'published', updated_at: nowStr_(), draft_updated_at: '', version: 1
      });
    });
  }
  clearPublicCache_();
  Logger.log('setup 完成：四張表已就緒，種子內容已匯入（若原本已有內容則未覆蓋）。下一步執行 setAdminPasswordFromEditor 設定管理密碼。');
}

/**
 * 初次設定／重設管理密碼：
 * 1) 把下面 NEW_PASSWORD 改成你要的密碼（至少 8 碼）
 * 2) 在 GAS 編輯器執行本函數
 * 3) 執行成功後，立刻把密碼刪掉、改回空字串並存檔（不要讓明文留在程式碼）
 * 密碼只以加鹽雜湊寫入 Sheets 的 Settings 表。
 */
function setAdminPasswordFromEditor() {
  var NEW_PASSWORD = ''; // ← 執行前填入，執行後立刻清空
  if (!NEW_PASSWORD) throw new Error('請先把 NEW_PASSWORD 改成你要的密碼再執行；執行後記得清空。');
  setAdminPassword_(NEW_PASSWORD);
  Logger.log('管理密碼已設定（雜湊已寫入 Settings 表）。請立刻把 NEW_PASSWORD 清空並存檔。');
}

/* ================= HTTP 入口 ================= */
function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || 'content';
    if (action === 'version') {
      return jsonOut_({ ok: true, data: { content_version: Number(getSetting_('content_version') || 1), updated_at: getSetting_('content_updated_at') || '' } });
    }
    if (action === 'content') return jsonOut_({ ok: true, data: publicContent_() });
    return jsonOut_({ ok: false, error: 'unknown_action', message: '不支援的讀取動作。' });
  } catch (err) {
    return jsonOut_({ ok: false, error: 'server_error', message: '後端暫時無法讀取內容。' });
  }
}

function doPost(e) {
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var action = req.action || '';
    if (action === 'login') return jsonOut_(login_(req.password));
    // 其餘全部要有效 Token
    if (!verifyToken_(req.token)) {
      return jsonOut_({ ok: false, error: 'unauthorized', message: '登入已過期或無效，請重新登入。' });
    }
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) return jsonOut_({ ok: false, error: 'busy', message: '後端忙碌中，請稍後再試。' });
    try {
      switch (action) {
        case 'changePassword': return jsonOut_(changePassword_(req));
        case 'listBlocks': return jsonOut_({ ok: true, data: listBlocks_() });
        case 'saveDraft': return jsonOut_(saveDraft_(req));
        case 'publishBlock': case 'publish': return jsonOut_(publishBlock_(req.key));
        case 'discardDraft': return jsonOut_(discardDraft_(req.key));
        case 'saveQuizDraft': return jsonOut_(saveQuizDraft_(req.quiz));
        case 'publishQuiz': return jsonOut_(publishQuiz_(req.quiz_id));
        case 'discardQuizDraft': return jsonOut_(discardQuizDraft_(req.quiz_id));
        case 'listHistory': return jsonOut_({ ok: true, data: { history: listHistory_(req.key) } });
        case 'restoreToDraft': return jsonOut_(restoreToDraft_(req.key, req.history_id));
        case 'exportAll': return jsonOut_({ ok: true, data: exportAll_() });
        case 'importAll': return jsonOut_(importAll_(req.payload, req.mode));
        default: return jsonOut_({ ok: false, error: 'unknown_action', message: '不支援的操作。' });
      }
    } finally { lock.releaseLock(); }
  } catch (err) {
    return jsonOut_({ ok: false, error: 'server_error', message: '操作失敗：' + (err && err.message ? err.message : '未知錯誤') });
  }
}
function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ================= 公開內容（只回已發布，絕不含草稿/Settings） ================= */
function publicContent_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('public_content');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var blocks = readTable_('Content').rows
    .filter(function (r) { return r.published_json && truthy_(r.enabled); })
    .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); })
    .map(function (r) {
      return { key: r.key, section: r.section, title: r.title, sort: Number(r.sort) || 0, version: Number(r.version) || 1, enabled: true, body: safeParse_(r.published_json, {}) };
    });
  var quiz = readTable_('Quiz').rows
    .filter(function (r) { return r.published_json; })
    .map(function (r) { return safeParse_(r.published_json, null); })
    .filter(function (q) { return q && q.enabled !== false; })
    .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
  var data = {
    content_version: Number(getSetting_('content_version') || 1),
    updated_at: getSetting_('content_updated_at') || '',
    blocks: blocks, quiz: quiz
  };
  try { cache.put('public_content', JSON.stringify(data), 300); } catch (e) {}
  return data;
}
function clearPublicCache_() { try { CacheService.getScriptCache().remove('public_content'); } catch (e) {} }

/* ================= 管理操作 ================= */
function listBlocks_() {
  var blocks = readTable_('Content').rows.map(function (r) {
    return {
      key: r.key, section: r.section, title: r.title, sort: Number(r.sort) || 0,
      enabled: truthy_(r.enabled), status: r.draft_json ? 'draft' : 'published',
      published: r.published_json ? safeParse_(r.published_json, null) : null,
      draft: r.draft_json ? safeParse_(r.draft_json, null) : null,
      version: Number(r.version) || 0, updated_at: r.updated_at || '', draft_updated_at: r.draft_updated_at || ''
    };
  });
  var quiz = readTable_('Quiz').rows.map(function (r) {
    return {
      quiz_id: r.quiz_id, status: r.draft_json ? 'draft' : 'published',
      published: r.published_json ? safeParse_(r.published_json, null) : null,
      draft: r.draft_json ? safeParse_(r.draft_json, null) : null,
      version: Number(r.version) || 0, updated_at: r.updated_at || '', draft_updated_at: r.draft_updated_at || ''
    };
  });
  return { blocks: blocks, quiz: quiz, content_version: Number(getSetting_('content_version') || 1) };
}
function validateBody_(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return '內容格式不正確（需為物件）。';
  var s = JSON.stringify(body);
  if (s.length > MAX_JSON_CHARS) return '內容太長，請拆小或刪減。';
  return null;
}
function saveDraft_(req) {
  var key = String(req.key || '');
  if (!/^[a-z0-9][a-z0-9.\-]*$/.test(key)) return fail_('bad_key', '區塊代碼格式不正確。');
  var err = validateBody_(req.body);
  if (err) return fail_('bad_body', err);
  var table = readTable_('Content');
  var row = findRow_(table, 'key', key);
  if (row && req.base_version != null && Number(row.version) !== Number(req.base_version)) {
    return fail_('conflict', '這個區塊已被發布更新（版號不同），請重新載入再修改，避免互相覆蓋。');
  }
  if (!row) {
    var section = String(req.section || key.split('.')[0]);
    if (SECTIONS.indexOf(section) < 0) return fail_('bad_section', '不支援的區塊分類。');
    appendRow_('Content', {
      key: key, section: section, title: String(req.title || key),
      published_json: '', draft_json: JSON.stringify(req.body), status: 'draft',
      sort: Number(req.sort) || 99, enabled: req.enabled !== false,
      updated_at: '', draft_updated_at: nowStr_(), version: 0
    });
  } else {
    updateRow_('Content', table, row, {
      draft_json: JSON.stringify(req.body), status: 'draft', draft_updated_at: nowStr_(),
      title: req.title ? String(req.title) : row.title,
      sort: req.sort != null ? Number(req.sort) : row.sort,
      enabled: req.enabled != null ? !!req.enabled : row.enabled
    });
  }
  return { ok: true, data: { key: key, status: 'draft', draft_updated_at: nowStr_() } };
}
function publishBlock_(key) {
  var table = readTable_('Content');
  var row = findRow_(table, 'key', String(key || ''));
  if (!row) return fail_('not_found', '找不到這個區塊。');
  if (!row.draft_json) return fail_('no_draft', '這個區塊沒有草稿可發布。');
  var err = validateBody_(safeParse_(row.draft_json, null));
  if (err) return fail_('bad_body', err);
  if (row.published_json) backupHistory_(row.key, row.published_json, row.version, row.updated_at, '發布前自動備份');
  var newVersion = (Number(row.version) || 0) + 1;
  updateRow_('Content', table, row, {
    published_json: row.draft_json, draft_json: '', status: 'published',
    version: newVersion, updated_at: nowStr_(), draft_updated_at: ''
  });
  bumpContentVersion_(); clearPublicCache_();
  return { ok: true, data: { key: row.key, version: newVersion, updated_at: nowStr_() } };
}
function discardDraft_(key) {
  var table = readTable_('Content');
  var row = findRow_(table, 'key', String(key || ''));
  if (!row) return fail_('not_found', '找不到這個區塊。');
  if (!row.published_json) { deleteRow_('Content', table, row); }
  else updateRow_('Content', table, row, { draft_json: '', status: 'published', draft_updated_at: '' });
  return { ok: true, data: { key: row.key } };
}
function validateQuiz_(q) {
  if (!q || typeof q !== 'object') return '題目格式不正確。';
  if (!/^[A-Za-z0-9_\-]+$/.test(String(q.quiz_id || ''))) return '題目代碼格式不正確。';
  if (!q.question || !Array.isArray(q.options) || q.options.length < 2) return '題目與至少兩個選項必填。';
  if (typeof q.answer_index !== 'number' || q.answer_index < 0 || q.answer_index >= q.options.length) return '正解編號不正確。';
  if (JSON.stringify(q).length > MAX_JSON_CHARS) return '題目內容太長。';
  return null;
}
function saveQuizDraft_(q) {
  var err = validateQuiz_(q);
  if (err) return fail_('bad_quiz', err);
  var table = readTable_('Quiz');
  var row = findRow_(table, 'quiz_id', q.quiz_id);
  if (!row) {
    appendRow_('Quiz', { quiz_id: q.quiz_id, published_json: '', draft_json: JSON.stringify(q), status: 'draft', updated_at: '', draft_updated_at: nowStr_(), version: 0 });
  } else {
    updateRow_('Quiz', table, row, { draft_json: JSON.stringify(q), status: 'draft', draft_updated_at: nowStr_() });
  }
  return { ok: true, data: { quiz_id: q.quiz_id, status: 'draft' } };
}
function publishQuiz_(quizId) {
  var table = readTable_('Quiz');
  var row = findRow_(table, 'quiz_id', String(quizId || ''));
  if (!row) return fail_('not_found', '找不到這題。');
  if (!row.draft_json) return fail_('no_draft', '這題沒有草稿可發布。');
  var err = validateQuiz_(safeParse_(row.draft_json, null));
  if (err) return fail_('bad_quiz', err);
  if (row.published_json) backupHistory_(row.quiz_id, row.published_json, row.version, row.updated_at, '題庫發布前自動備份');
  var newVersion = (Number(row.version) || 0) + 1;
  updateRow_('Quiz', table, row, { published_json: row.draft_json, draft_json: '', status: 'published', version: newVersion, updated_at: nowStr_(), draft_updated_at: '' });
  bumpContentVersion_(); clearPublicCache_();
  return { ok: true, data: { quiz_id: row.quiz_id, version: newVersion } };
}
function discardQuizDraft_(quizId) {
  var table = readTable_('Quiz');
  var row = findRow_(table, 'quiz_id', String(quizId || ''));
  if (!row) return fail_('not_found', '找不到這題。');
  if (!row.published_json) deleteRow_('Quiz', table, row);
  else updateRow_('Quiz', table, row, { draft_json: '', status: 'published', draft_updated_at: '' });
  return { ok: true, data: { quiz_id: row.quiz_id } };
}
function backupHistory_(key, publishedJson, version, publishedAt, note) {
  appendRow_('History', {
    history_id: Utilities.getUuid(), key: key, published_json: publishedJson,
    version: Number(version) || 0, published_at: publishedAt || '', saved_at: nowStr_(), note: note || ''
  });
  // 每區塊保留最近 HISTORY_KEEP 版
  var table = readTable_('History');
  var mine = table.rows.filter(function (r) { return r.key === key; });
  if (mine.length > HISTORY_KEEP) {
    mine.slice(0, mine.length - HISTORY_KEEP).forEach(function (r) {
      var t2 = readTable_('History');
      var row = findRow_(t2, 'history_id', r.history_id);
      if (row) deleteRow_('History', t2, row);
    });
  }
}
function listHistory_(key) {
  return readTable_('History').rows
    .filter(function (r) { return r.key === String(key || ''); })
    .map(function (r) {
      return { history_id: r.history_id, key: r.key, version: Number(r.version) || 0, published_at: r.published_at || '', saved_at: r.saved_at || '', note: r.note || '' };
    }).reverse();
}
function restoreToDraft_(key, historyId) {
  var hist = findRow_(readTable_('History'), 'history_id', String(historyId || ''));
  if (!hist || hist.key !== String(key || '')) return fail_('not_found', '找不到這個歷史版本。');
  var isQuiz = !!findRow_(readTable_('Quiz'), 'quiz_id', String(key));
  if (isQuiz) {
    var qt = readTable_('Quiz'), qr = findRow_(qt, 'quiz_id', String(key));
    updateRow_('Quiz', qt, qr, { draft_json: hist.published_json, status: 'draft', draft_updated_at: nowStr_() });
  } else {
    var ct = readTable_('Content'), cr = findRow_(ct, 'key', String(key));
    if (!cr) return fail_('not_found', '找不到這個區塊。');
    updateRow_('Content', ct, cr, { draft_json: hist.published_json, status: 'draft', draft_updated_at: nowStr_() });
  }
  return { ok: true, data: { key: String(key), status: 'draft' } };
}
function exportAll_() {
  var data = listBlocks_();
  return { exported_at: nowStr_(), content_version: data.content_version, blocks: data.blocks, quiz: data.quiz };
}
function importAll_(payload, mode) {
  if (!payload || !Array.isArray(payload.blocks)) return fail_('bad_import', '匯入格式不正確（需含 blocks 陣列）。');
  var publish = mode === 'publish';
  // 匯入前全量備份現行已發布版
  readTable_('Content').rows.forEach(function (r) {
    if (r.published_json) backupHistory_(r.key, r.published_json, r.version, r.updated_at, '匯入前全量備份');
  });
  readTable_('Quiz').rows.forEach(function (r) {
    if (r.published_json) backupHistory_(r.quiz_id, r.published_json, r.version, r.updated_at, '匯入前全量備份');
  });
  var count = 0;
  payload.blocks.forEach(function (b) {
    var body = b.draft || b.published || b.body;
    if (!b.key || validateBody_(body)) return;
    var table = readTable_('Content');
    var row = findRow_(table, 'key', b.key);
    var fields = publish
      ? { published_json: JSON.stringify(body), draft_json: '', status: 'published', version: (row ? Number(row.version) || 0 : 0) + 1, updated_at: nowStr_(), draft_updated_at: '' }
      : { draft_json: JSON.stringify(body), status: 'draft', draft_updated_at: nowStr_() };
    if (!row) {
      appendRow_('Content', Object.assign({
        key: b.key, section: SECTIONS.indexOf(b.section) >= 0 ? b.section : String(b.key).split('.')[0],
        title: b.title || b.key, published_json: '', sort: b.sort || 99, enabled: b.enabled !== false, version: 0, updated_at: ''
      }, fields));
    } else updateRow_('Content', table, row, fields);
    count++;
  });
  (payload.quiz || []).forEach(function (q) {
    var item = q.draft || q.published || q;
    if (validateQuiz_(item)) return;
    var table = readTable_('Quiz');
    var row = findRow_(table, 'quiz_id', item.quiz_id);
    var fields = publish
      ? { published_json: JSON.stringify(item), draft_json: '', status: 'published', version: (row ? Number(row.version) || 0 : 0) + 1, updated_at: nowStr_(), draft_updated_at: '' }
      : { draft_json: JSON.stringify(item), status: 'draft', draft_updated_at: nowStr_() };
    if (!row) appendRow_('Quiz', Object.assign({ quiz_id: item.quiz_id, published_json: '', version: 0, updated_at: '' }, fields));
    else updateRow_('Quiz', table, row, fields);
    count++;
  });
  if (publish) { bumpContentVersion_(); clearPublicCache_(); }
  return { ok: true, data: { imported: count, mode: publish ? 'publish' : 'draft' } };
}
function bumpContentVersion_() {
  setSetting_('content_version', String(Number(getSetting_('content_version') || 1) + 1));
  setSetting_('content_updated_at', nowStr_());
}
function fail_(code, message) { return { ok: false, error: code, message: message }; }

/* ================= 密碼與 Token ================= */
function hashPassword_(password, salt) {
  var value = salt + ':' + String(password);
  for (var i = 0; i < 1000; i++) {
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8);
    value = bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
  }
  return value;
}
function setAdminPassword_(password) {
  if (!password || String(password).length < 8) throw new Error('管理密碼至少 8 碼。');
  var salt = Utilities.getUuid().replace(/-/g, '');
  setSetting_('admin_password_salt', salt);
  setSetting_('admin_password_hash', hashPassword_(password, salt));
  setSetting_('admin_password_updated_at', nowStr_());
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('login_fails'); props.deleteProperty('login_locked_until');
}
function checkPassword_(password) {
  var hash = getSetting_('admin_password_hash'), salt = getSetting_('admin_password_salt');
  if (!hash || !salt) return false;
  return hashPassword_(password, salt) === hash;
}
function tokenSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('token_secret');
  if (!secret) { secret = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('token_secret', secret); }
  return secret;
}
function passwordFingerprint_() {
  // 用雜湊前段當指紋：改密碼（換鹽）後指紋必變，舊 Token 立即失效（不靠時間解析度）。
  return String(getSetting_('admin_password_hash') || '').slice(0, 16);
}
function issueToken_() {
  var payload = { exp: Date.now() + TOKEN_TTL_MS, pw: passwordFingerprint_() };
  var body = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, tokenSecret_()));
  return { token: body + '.' + sig, expires_at: payload.exp };
}
function verifyToken_(token) {
  if (!token || typeof token !== 'string') return false;
  var parts = token.split('.');
  if (parts.length !== 2) return false;
  var expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], tokenSecret_()));
  if (expected !== parts[1]) return false;
  try {
    var payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
    if (!payload.exp || Date.now() > payload.exp) return false;
    if ((payload.pw || '') !== passwordFingerprint_()) return false; // 改密碼後舊 Token 失效
    return true;
  } catch (e) { return false; }
}
function login_(password) {
  var props = PropertiesService.getScriptProperties();
  var lockedUntil = Number(props.getProperty('login_locked_until') || 0);
  if (Date.now() < lockedUntil) {
    return fail_('locked', '登入失敗次數過多，暫時鎖定，請 10 分鐘後再試。');
  }
  if (!getSetting_('admin_password_hash')) {
    return fail_('not_setup', '尚未設定管理密碼，請先在 GAS 編輯器執行 setAdminPasswordFromEditor。');
  }
  if (!checkPassword_(password)) {
    var fails = Number(props.getProperty('login_fails') || 0) + 1;
    if (fails >= MAX_FAILS) {
      props.setProperty('login_locked_until', String(Date.now() + LOCK_MS));
      props.deleteProperty('login_fails');
      return fail_('locked', '登入失敗次數過多，暫時鎖定 10 分鐘。');
    }
    props.setProperty('login_fails', String(fails));
    return fail_('bad_password', '密碼不正確。');
  }
  props.deleteProperty('login_fails'); props.deleteProperty('login_locked_until');
  var issued = issueToken_();
  return { ok: true, data: { token: issued.token, expires_at: issued.expires_at } };
}
function changePassword_(req) {
  if (!checkPassword_(req.current_password)) return fail_('bad_password', '目前密碼不正確。');
  if (!req.new_password || String(req.new_password).length < 8) return fail_('weak_password', '新密碼至少 8 碼。');
  setAdminPassword_(req.new_password);
  return { ok: true, data: { changed_at: nowStr_() } };
}

/* ================= Sheets 小工具 ================= */
function sheet_(name) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(SHEETS[name]); }
  return sh;
}
function readTable_(name) {
  var sh = sheet_(name);
  var values = sh.getDataRange().getValues();
  var headers = values.length ? values[0].map(String) : SHEETS[name].slice();
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    if (values[i].every(function (v) { return v === '' || v == null; })) continue;
    var row = { _row: i + 1 };
    headers.forEach(function (h, j) { row[h] = values[i][j]; });
    rows.push(row);
  }
  return { sheet: sh, headers: headers, rows: rows };
}
function findRow_(table, field, value) {
  for (var i = 0; i < table.rows.length; i++) if (String(table.rows[i][field]) === String(value)) return table.rows[i];
  return null;
}
function appendRow_(name, obj) {
  var headers = SHEETS[name];
  sheet_(name).appendRow(headers.map(function (h) { return obj[h] == null ? '' : obj[h]; }));
}
function updateRow_(name, table, row, fields) {
  Object.keys(fields).forEach(function (k) { row[k] = fields[k]; });
  var values = table.headers.map(function (h) { return row[h] == null ? '' : row[h]; });
  table.sheet.getRange(row._row, 1, 1, values.length).setValues([values]);
}
function deleteRow_(name, table, row) { table.sheet.deleteRow(row._row); }
function getSetting_(key) {
  var row = findRow_(readTable_('Settings'), 'key', key);
  return row ? String(row.value) : '';
}
function setSetting_(key, value) {
  var table = readTable_('Settings');
  var row = findRow_(table, 'key', key);
  if (row) updateRow_('Settings', table, row, { value: value, updated_at: nowStr_() });
  else appendRow_('Settings', { key: key, value: value, updated_at: nowStr_() });
}
function truthy_(v) { return v === true || String(v).toUpperCase() === 'TRUE' || v === 1; }
function safeParse_(s, fallback) { try { return JSON.parse(s); } catch (e) { return fallback; } }
function nowStr_() { return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss'); }
