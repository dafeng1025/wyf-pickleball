// 管理介面：密碼登入、區塊編輯、存草稿／發布／捨棄、歷史還原、匯出匯入、改密碼。
(function () {
  'use strict';
  var CONFIG = window.PICKLEBALL_CONFIG || {};
  var API = CONFIG.API_URL || '';
  var app = document.getElementById('admin-app');
  var token = sessionStorage.getItem('pickleball-admin-token') || '';
  var state = { blocks: [], quiz: [], selected: null, working: null, dirty: false, history: null, msg: null };
  var SECTION_NAMES = { site: '網站設定', hero: '首頁', about: '認識匹克球', rules: '規則', technique: '技術卡', beginner: '初學者', lesson: '教案', faq: '常見問題', coach: '教練介紹', practice: '互動練習' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function md(s) { return esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>'); }
  function api(payload) {
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    }).then(function (r) { return r.json(); });
  }
  function setMsg(type, text) { state.msg = { type: type, text: text }; }
  function statusBadge(item) {
    if (!item.published && item.draft) return '<span class="badge new">草稿未發布</span>';
    if (item.draft) return '<span class="badge draft">有未發布修改</span>';
    return '<span class="badge pub">已發布</span>';
  }
  function unpublishedCount() {
    return state.blocks.filter(function (b) { return b.draft; }).length +
      state.quiz.filter(function (q) { return q.draft; }).length;
  }

  function render() {
    if (!API || API.indexOf('PASTE_') === 0) {
      app.innerHTML = '<div class="wrap"><div class="card"><h1>尚未設定後端網址</h1>' +
        '<p>請先完成 GAS 部署，再把 Web App 網址填入 <code>js/config.js</code> 的 <code>API_URL</code>，重新上傳到 GitHub。步驟見 README.md。</p></div></div>';
      return;
    }
    if (!token) { renderLogin(); return; }
    renderMain();
  }
  function renderLogin() {
    app.innerHTML = '<div class="wrap" style="max-width:460px"><div class="card"><h1>管理登入</h1>' +
      (state.msg ? '<div class="banner ' + state.msg.type + '">' + esc(state.msg.text) + '</div>' : '') +
      '<label>管理密碼<input type="password" id="login-pw" autocomplete="current-password"></label>' +
      '<p><button class="btn primary" id="login-btn" style="width:100%">登入</button></p>' +
      '<p class="muted">登入效期 2 小時，關閉分頁即失效。忘記密碼請依 README 在 GAS 編輯器重設。</p></div></div>';
    var btn = document.getElementById('login-btn');
    function doLogin() {
      btn.disabled = true;
      api({ action: 'login', password: document.getElementById('login-pw').value }).then(function (res) {
        btn.disabled = false;
        if (res.ok) {
          token = res.data.token;
          sessionStorage.setItem('pickleball-admin-token', token);
          setMsg('good', '登入成功。');
          loadBlocks();
        } else { setMsg('bad', res.message || '登入失敗。'); renderLogin(); }
      }).catch(function () { btn.disabled = false; setMsg('bad', '無法連線後端，請確認 API 網址與部署。'); renderLogin(); });
    }
    btn.onclick = doLogin;
    document.getElementById('login-pw').onkeydown = function (e) { if (e.key === 'Enter') doLogin(); };
  }
  function logout(msg) {
    token = ''; sessionStorage.removeItem('pickleball-admin-token');
    state.selected = null; state.working = null;
    if (msg) setMsg('warn', msg);
    render();
  }
  function loadBlocks() {
    api({ action: 'listBlocks', token: token }).then(function (res) {
      if (!res.ok) { logout(res.message || '登入已過期，請重新登入。'); return; }
      state.blocks = res.data.blocks || [];
      state.quiz = res.data.quiz || [];
      renderMain();
    }).catch(function () { setMsg('bad', '無法連線後端。'); renderMain(); });
  }
  function selectedItem() {
    if (!state.selected) return null;
    var list = state.selected.type === 'quiz' ? state.quiz : state.blocks;
    var idField = state.selected.type === 'quiz' ? 'quiz_id' : 'key';
    for (var i = 0; i < list.length; i++) if (list[i][idField] === state.selected.id) return list[i];
    return null;
  }
  function selectItem(type, id) {
    if (state.dirty && !confirm('目前編輯有未存草稿的變更，確定要離開嗎？')) return;
    state.selected = { type: type, id: id };
    var item = selectedItem();
    state.working = item ? JSON.parse(JSON.stringify(item.draft || item.published || {})) : null;
    state.dirty = false; state.history = null;
    renderMain();
  }
  function renderMain() {
    var n = unpublishedCount();
    var tree = '';
    var sections = {};
    state.blocks.forEach(function (b) { (sections[b.section] = sections[b.section] || []).push(b); });
    Object.keys(SECTION_NAMES).forEach(function (sec) {
      if (!sections[sec]) return;
      tree += '<h4>' + esc(SECTION_NAMES[sec]) + '</h4>' + sections[sec]
        .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); })
        .map(function (b) {
          var active = state.selected && state.selected.type === 'block' && state.selected.id === b.key;
          return '<button class="tree-item' + (active ? ' active' : '') + '" data-select="block:' + esc(b.key) + '">' +
            esc(b.title) + ' ' + statusBadge(b) + '<br><span class="muted">' + esc(b.key) + '</span></button>';
        }).join('');
    });
    tree += '<h4>測驗題庫</h4>' + state.quiz.map(function (q) {
      var active = state.selected && state.selected.type === 'quiz' && state.selected.id === q.quiz_id;
      var label = (q.draft || q.published || {}).topic || q.quiz_id;
      return '<button class="tree-item' + (active ? ' active' : '') + '" data-select="quiz:' + esc(q.quiz_id) + '">' +
        esc(q.quiz_id) + ' ' + esc(label) + ' ' + statusBadge(q) + '</button>';
    }).join('');
    app.innerHTML = '<div class="wrap"><div class="row" style="justify-content:space-between"><h1>匹克球教學網站管理</h1>' +
      '<span><button class="btn" id="export-btn">匯出備份</button> <label class="btn" style="display:inline-block">匯入備份<input type="file" id="import-file" accept=".json,application/json" hidden></label> ' +
      '<button class="btn" id="pw-btn">更改密碼</button> <button class="btn" id="logout-btn">登出</button></span></div>' +
      (state.msg ? '<div class="banner ' + state.msg.type + '">' + esc(state.msg.text) + '</div>' : '') +
      (n ? '<div class="banner warn">有 ' + n + ' 個區塊／題目有未發布草稿，記得逐一發布或捨棄。</div>' : '') +
      '<div class="layout"><div class="card tree">' + tree +
      '<p><button class="btn small" id="new-block">＋ 新增區塊</button> <button class="btn small" id="new-quiz">＋ 新增題目</button></p></div>' +
      '<div id="editor">' + renderEditor() + '</div></div></div>';
    bindMain();
  }

  // ---------- 通用欄位編輯器 ----------
  function fieldHtml(path, value, label) {
    var p = esc(JSON.stringify(path));
    if (Array.isArray(value)) {
      var items = value.map(function (v, i) {
        return '<div class="arr-item">' + fieldHtml(path.concat(i), v, label + ' ' + (i + 1)) +
          '<div class="row"><button class="btn small" data-arr="up:' + p + ':' + i + '">↑ 上移</button>' +
          '<button class="btn small" data-arr="down:' + p + ':' + i + '">↓ 下移</button>' +
          '<button class="btn small danger" data-arr="del:' + p + ':' + i + '">刪除</button></div></div>';
      }).join('');
      return '<fieldset><legend>' + esc(label) + '</legend>' + items +
        '<button class="btn small" data-arr="add:' + p + '">＋ 新增一項</button></fieldset>';
    }
    if (value && typeof value === 'object') {
      return '<fieldset><legend>' + esc(label) + '</legend>' +
        Object.keys(value).map(function (k) { return fieldHtml(path.concat(k), value[k], k); }).join('') + '</fieldset>';
    }
    if (typeof value === 'boolean') {
      return '<label><input type="checkbox" data-path="' + p + '" data-type="boolean"' + (value ? ' checked' : '') + ' style="width:auto"> ' + esc(label) + '</label>';
    }
    if (typeof value === 'number') {
      return '<label>' + esc(label) + '<input type="number" data-path="' + p + '" data-type="number" value="' + value + '"></label>';
    }
    var s = String(value == null ? '' : value);
    if (s.length > 60 || s.indexOf('\n') >= 0) {
      return '<label>' + esc(label) + '<textarea data-path="' + p + '" data-type="string">' + esc(s) + '</textarea></label>';
    }
    return '<label>' + esc(label) + '<input type="text" data-path="' + p + '" data-type="string" value="' + esc(s) + '"></label>';
  }
  function getAt(obj, path) { return path.reduce(function (o, k) { return o == null ? o : o[k]; }, obj); }
  function setAt(obj, path, value) {
    var parent = getAt(obj, path.slice(0, -1));
    if (parent != null) parent[path[path.length - 1]] = value;
  }
  function collectWorking() {
    document.querySelectorAll('#editor [data-path]').forEach(function (el) {
      var path = JSON.parse(el.getAttribute('data-path'));
      var type = el.getAttribute('data-type');
      var v = type === 'boolean' ? el.checked : type === 'number' ? Number(el.value) : el.value;
      setAt(state.working, path, v);
    });
  }
  function previewHtml(body) {
    if (!body) return '<p class="muted">（尚未發布，訪客看不到）</p>';
    function renderValue(v, label) {
      if (Array.isArray(v)) return '<div><strong>' + esc(label) + '</strong><ul>' + v.map(function (x) {
        return '<li>' + (x && typeof x === 'object' ? renderValue(x, '') : md(x)) + '</li>';
      }).join('') + '</ul></div>';
      if (v && typeof v === 'object') return Object.keys(v).map(function (k) { return renderValue(v[k], k); }).join('');
      return '<p>' + (label ? '<strong>' + esc(label) + '：</strong>' : '') + md(v) + '</p>';
    }
    return renderValue(body, '');
  }
  function renderEditor() {
    var item = selectedItem();
    if (!item) return '<div class="card"><p>從左邊清單選一個區塊或題目開始編輯。改完先「存草稿」，確認預覽後按「發布上線」，訪客重新整理就會看到新內容。</p></div>';
    var isQuiz = state.selected.type === 'quiz';
    var title = isQuiz ? state.selected.id + ' ' + ((item.draft || item.published || {}).topic || '') : item.title;
    var h = '<div class="card"><h2>' + esc(title) + ' ' + statusBadge(item) + '</h2>' +
      '<p class="muted">已發布版號 ' + (item.version || 0) + '・最後發布 ' + esc(item.updated_at || '—') +
      '・最後存草稿 ' + esc(item.draft_updated_at || '—') + (state.dirty ? '・<strong>有未存草稿的變更</strong>' : '') + '</p>' +
      '<div id="fields">' + fieldHtml([], state.working || {}, isQuiz ? '題目內容' : '區塊內容') + '</div>' +
      '<div class="row" style="margin-top:1rem">' +
      '<button class="btn" id="save-draft">存草稿</button>' +
      '<button class="btn primary" id="publish-btn">發布上線</button>' +
      '<button class="btn danger" id="discard-btn">捨棄草稿</button>' +
      '<button class="btn" id="history-btn">歷史版本</button></div>' +
      '<p class="muted">文字支援簡易格式：**粗體**、換行。不支援 HTML，輸入的標籤會顯示為純文字。</p></div>';
    h += '<div class="card"><h3>對照預覽</h3><div class="preview-grid">' +
      '<div><h4>目前編輯（草稿版）</h4><div class="preview" id="preview-draft">' + previewHtml(state.working) + '</div></div>' +
      '<div><h4>目前已發布版（訪客看到的）</h4><div class="preview">' + previewHtml(item.published) + '</div></div></div></div>';
    if (state.history) {
      h += '<div class="card"><h3>已發布歷史版本</h3>' + (state.history.length
        ? state.history.map(function (x) {
            return '<p>版號 ' + x.version + '・發布於 ' + esc(x.published_at || '—') + '・備份於 ' + esc(x.saved_at) +
              '（' + esc(x.note) + '） <button class="btn small" data-restore="' + esc(x.history_id) + '">還原到草稿</button></p>';
          }).join('')
        : '<p class="muted">還沒有歷史版本（第一次發布後才會產生備份）。</p>') + '</div>';
    }
    return h;
  }
  function refreshEditor() {
    var ed = document.getElementById('editor');
    if (ed) { ed.innerHTML = renderEditor(); bindEditor(); }
  }
  function afterAction(res, okMsg) {
    if (res.ok) { setMsg('good', okMsg); state.dirty = false; loadBlocks(); }
    else if (res.error === 'unauthorized') logout(res.message);
    else { setMsg('bad', res.message || '操作失敗。'); renderMain(); }
  }
  function bindEditor() {
    var item = selectedItem();
    if (!item) return;
    var isQuiz = state.selected.type === 'quiz';
    document.querySelectorAll('#editor [data-path]').forEach(function (el) {
      el.oninput = function () {
        state.dirty = true;
        collectWorking();
        var pv = document.getElementById('preview-draft');
        if (pv) pv.innerHTML = previewHtml(state.working);
      };
    });
    document.querySelectorAll('#editor [data-arr]').forEach(function (btn) {
      btn.onclick = function () {
        collectWorking();
        var parts = btn.getAttribute('data-arr').split(':');
        var op = parts[0], path = JSON.parse(parts.slice(1, -1).join(':') || parts[1]);
        // data-arr 格式 op:JSON路徑[:index]，JSON 內含冒號需重組
        var raw = btn.getAttribute('data-arr');
        var firstColon = raw.indexOf(':');
        op = raw.slice(0, firstColon);
        var rest = raw.slice(firstColon + 1);
        var idx = null;
        if (op !== 'add') {
          var lastColon = rest.lastIndexOf(':');
          idx = Number(rest.slice(lastColon + 1));
          rest = rest.slice(0, lastColon);
        }
        path = JSON.parse(rest);
        var arr = getAt(state.working, path);
        if (!Array.isArray(arr)) return;
        if (op === 'add') {
          var sample = arr.length ? JSON.parse(JSON.stringify(arr[arr.length - 1])) : '';
          if (sample && typeof sample === 'object') {
            Object.keys(sample).forEach(function (k) { sample[k] = typeof sample[k] === 'number' ? 0 : Array.isArray(sample[k]) ? [] : ''; });
          } else sample = '';
          arr.push(sample);
        } else if (op === 'del') arr.splice(idx, 1);
        else if (op === 'up' && idx > 0) { var t = arr[idx - 1]; arr[idx - 1] = arr[idx]; arr[idx] = t; }
        else if (op === 'down' && idx < arr.length - 1) { var t2 = arr[idx + 1]; arr[idx + 1] = arr[idx]; arr[idx] = t2; }
        state.dirty = true;
        refreshEditor();
      };
    });
    document.getElementById('save-draft').onclick = function () {
      collectWorking();
      var payload = isQuiz
        ? { action: 'saveQuizDraft', token: token, quiz: state.working }
        : { action: 'saveDraft', token: token, key: item.key, body: state.working, base_version: item.version, title: item.title, sort: item.sort, enabled: item.enabled };
      api(payload).then(function (res) { afterAction(res, '草稿已儲存（尚未上線）。'); });
    };
    document.getElementById('publish-btn').onclick = function () {
      if (state.dirty && !confirm('有未存草稿的變更。發布的是上次存的草稿，未存的變更不會上線。確定繼續？')) return;
      if (!item.draft) { setMsg('warn', '沒有草稿可發布，請先存草稿。'); renderMain(); return; }
      if (!confirm('確定發布「' + (item.title || state.selected.id) + '」？發布後訪客重新整理即可看到新內容。')) return;
      api(isQuiz
        ? { action: 'publishQuiz', token: token, quiz_id: item.quiz_id }
        : { action: 'publishBlock', token: token, key: item.key })
        .then(function (res) { afterAction(res, '已發布上線。'); });
    };
    document.getElementById('discard-btn').onclick = function () {
      if (!confirm('確定捨棄草稿？草稿內容將刪除、無法回復；公開網站不受影響。')) return;
      api(isQuiz
        ? { action: 'discardQuizDraft', token: token, quiz_id: item.quiz_id }
        : { action: 'discardDraft', token: token, key: item.key })
        .then(function (res) {
          if (res.ok && !item.published) state.selected = null;
          afterAction(res, '草稿已捨棄。');
        });
    };
    document.getElementById('history-btn').onclick = function () {
      api({ action: 'listHistory', token: token, key: state.selected.id }).then(function (res) {
        if (res.ok) { state.history = res.data.history; refreshEditor(); }
        else setMsg('bad', res.message || '讀取歷史失敗。'), renderMain();
      });
    };
    document.querySelectorAll('[data-restore]').forEach(function (btn) {
      btn.onclick = function () {
        if (!confirm('把這個歷史版本還原到草稿？現有草稿會被取代；還原後需預覽確認再按發布才會上線。')) return;
        api({ action: 'restoreToDraft', token: token, key: state.selected.id, history_id: btn.getAttribute('data-restore') })
          .then(function (res) { afterAction(res, '已還原到草稿，請預覽確認後再發布。'); });
      };
    });
  }
  function bindMain() {
    document.querySelectorAll('[data-select]').forEach(function (btn) {
      btn.onclick = function () {
        var v = btn.getAttribute('data-select');
        var i = v.indexOf(':');
        selectItem(v.slice(0, i), v.slice(i + 1));
      };
    });
    document.getElementById('logout-btn').onclick = function () {
      token = '';
      sessionStorage.removeItem('pickleball-admin-token');
      state.selected = null; state.working = null; state.dirty = false;
      app.innerHTML = '<div class="wrap" style="max-width:460px"><div class="card center">' +
        '<h1>登出成功</h1><p class="muted">正在回到網站首頁…</p>' +
        '<p><a class="btn primary" href="index.html">立即前往</a></p></div></div>';
      setTimeout(function () { window.location.href = 'index.html'; }, 1200);
    };
    document.getElementById('new-block').onclick = function () {
      var key = prompt('新區塊代碼（小寫英文、數字、. 與 -，例如 beginner.note）：');
      if (!key) return;
      var title = prompt('區塊名稱（管理介面顯示）：', key) || key;
      api({ action: 'saveDraft', token: token, key: key, section: key.split('.')[0], title: title, body: { heading: title, paragraphs: [''] } })
        .then(function (res) { afterAction(res, '新區塊草稿已建立（尚未發布，訪客看不到）。'); });
    };
    document.getElementById('new-quiz').onclick = function () {
      var id = 'q' + String(state.quiz.length + 1).padStart(2, '0') + '-' + Date.now().toString(36);
      api({ action: 'saveQuizDraft', token: token, quiz: { quiz_id: id, topic: '新主題', question: '新題目？', options: ['選項一', '選項二'], answer_index: 0, explanation: '', sort: state.quiz.length + 1, enabled: true } })
        .then(function (res) { afterAction(res, '新題目草稿已建立（尚未發布）。'); });
    };
    document.getElementById('export-btn').onclick = function () {
      api({ action: 'exportAll', token: token }).then(function (res) {
        if (!res.ok) { setMsg('bad', res.message || '匯出失敗。'); renderMain(); return; }
        var blob = new Blob([JSON.stringify(res.data, null, 1)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'pickleball-backup.json';
        a.click();
        URL.revokeObjectURL(a.href);
        setMsg('good', '備份已下載（不含密碼雜湊）。');
        renderMain();
      });
    };
    document.getElementById('import-file').onchange = function (e) {
      var file = e.target.files[0];
      if (!file) return;
      var publish = confirm('匯入備份：按「確定」直接發布覆寫；按「取消」改為匯入到草稿（逐區確認後發布）。匯入前會自動全量備份現行已發布版。');
      file.text().then(function (text) {
        var payload;
        try { payload = JSON.parse(text); } catch (err) { setMsg('bad', '檔案不是正確的 JSON。'); renderMain(); return; }
        api({ action: 'importAll', token: token, payload: payload, mode: publish ? 'publish' : 'draft' })
          .then(function (res) { afterAction(res, '匯入完成（' + (publish ? '已發布' : '進草稿') + '）。'); });
      });
    };
    document.getElementById('pw-btn').onclick = function () {
      var current = prompt('輸入目前密碼：');
      if (current == null) return;
      var next = prompt('輸入新密碼（至少 8 碼）：');
      if (next == null) return;
      var again = prompt('再輸入一次新密碼：');
      if (next !== again) { setMsg('bad', '兩次新密碼不一致，未更改。'); renderMain(); return; }
      api({ action: 'changePassword', token: token, current_password: current, new_password: next }).then(function (res) {
        if (res.ok) logout('密碼已更改，請用新密碼重新登入。');
        else { setMsg('bad', res.message || '改密碼失敗。'); renderMain(); }
      });
    };
    bindEditor();
  }

  render();
  if (token && API && API.indexOf('PASTE_') !== 0) loadBlocks();
})();
