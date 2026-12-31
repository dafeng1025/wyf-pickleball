// 匹克球教學網站前端：資料驅動渲染。先用內建種子立即顯示，再向 GAS 抓已發布內容覆蓋。
(function () {
  'use strict';
  var SEED = window.PICKLEBALL_SEED;
  var CONFIG = window.PICKLEBALL_CONFIG || {};
  var data = JSON.parse(JSON.stringify(SEED));
  var live = false;
  var app = document.getElementById('app');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // 簡易 Markdown 子集：**粗體**、換行。先跳脫再套用，防 XSS。
  function md(s) {
    return esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
  }
  function tpl(s, vars) {
    return String(s || '').replace(/\{(\w+)\}/g, function (_, k) { return vars[k] == null ? '' : vars[k]; });
  }
  function block(key) {
    for (var i = 0; i < data.blocks.length; i++) if (data.blocks[i].key === key) return data.blocks[i].body || {};
    return {};
  }
  function blocksBy(section) {
    return data.blocks.filter(function (b) { return b.section === section && b.enabled !== false; })
      .sort(function (a, b) { return (a.sort || 0) - (b.sort || 0); });
  }
  function paras(arr) { return (arr || []).map(function (p) { return '<p>' + md(p) + '</p>'; }).join(''); }
  function list(arr) { return '<ul>' + (arr || []).map(function (x) { return '<li>' + md(x) + '</li>'; }).join('') + '</ul>'; }
  function subnav(items) {
    return '<div class="subnav">' + (items || []).map(function (x) {
      return '<a href="' + esc(x[1]) + '">' + esc(x[0]) + '</a>';
    }).join('') + '</div>';
  }
  function qa(items) {
    return (items || []).map(function (x) {
      return '<details><summary>' + esc(x.q) + '</summary><p>' + md(x.a) + '</p></details>';
    }).join('');
  }
  function groups(gs) {
    return (gs || []).map(function (g) {
      var photo = g.photo ? '<img class="card-photo" src="' + esc(g.photo) + '" alt="' + esc(g.photo_alt || '') + '" loading="lazy" onerror="this.remove()">' : '';
      return '<div class="card">' + photo + '<h3>' + esc(g.title) + '</h3>' + paras(g.paragraphs) + (g.list ? list(g.list) : '') + '</div>';
    }).join('');
  }

  // ---------- 計分練習器狀態 ----------
  var Score = window.PickleballScore;
  var game = Score.createGame(11, 'A');
  var rallyLog = [];
  // ---------- 測驗狀態 ----------
  var quizState = null;
  // ---------- 進度（localStorage） ----------
  var LS_KEY = 'pickleball-progress-v1';
  var progress = { beginner: {}, school: {}, quiz: { best: null, attempts: 0 } };
  var storageOK = true, storageFail = false;
  try {
    var raw = localStorage.getItem(LS_KEY);
    if (raw) progress = Object.assign(progress, JSON.parse(raw));
  } catch (e) { storageOK = false; }
  function saveProgress() {
    if (!storageOK) return;
    try { localStorage.setItem(LS_KEY, JSON.stringify(progress)); }
    catch (e) { storageFail = true; renderProgress(); }
  }
  // ---------- 其他 UI 狀態 ----------
  var ui = { rule: 'serve', techFilter: 'all', menu: 'solo', level: 'elem', projLevel: 'elem', projLesson: 1, projStep: 0, printPreview: false };

  function courtSVG(highlight, labels, marks) {
    // 直式球場：上/下發球區、中央廚房區與球網
    var hl = function (zone) { return highlight === zone ? '#fbbf24' : (zone === 'kitchen' ? '#fde68a' : '#bfdbfe'); };
    var serveFill = highlight === 'serve' ? '#fbbf24' : '#bfdbfe';
    var kitchenFill = highlight === 'kitchen' ? '#fb923c' : '#fde68a';
    var s = '<svg class="court" viewBox="0 0 300 460" role="img" aria-label="球場圖：中央球網、兩側廚房區與四個發球區">';
    s += '<rect x="30" y="10" width="240" height="440" fill="#93c5fd" stroke="#17324a" stroke-width="3"/>';
    // 發球區（上下各左右）
    [[30, 10], [150, 10], [30, 330], [150, 330]].forEach(function (p) {
      s += '<rect x="' + p[0] + '" y="' + p[1] + '" width="120" height="120" fill="' + serveFill + '" stroke="#fff" stroke-width="2"/>';
    });
    // 廚房區
    s += '<rect x="30" y="130" width="240" height="90" fill="' + kitchenFill + '" stroke="#fff" stroke-width="2"/>';
    s += '<rect x="30" y="240" width="240" height="90" fill="' + kitchenFill + '" stroke="#fff" stroke-width="2"/>';
    if (highlight === 'bounce') {
      s += '<circle cx="90" cy="70" r="16" fill="#f59e0b"/><text x="90" y="76" text-anchor="middle" font-weight="bold">1</text>';
      s += '<circle cx="210" cy="390" r="16" fill="#f59e0b"/><text x="210" y="396" text-anchor="middle" font-weight="bold">2</text>';
    }
    if (highlight === 'scoring') {
      s += '<circle cx="90" cy="390" r="20" fill="#0e7c86"/><text x="90" y="397" text-anchor="middle" fill="#fff" font-weight="bold" font-size="18">5</text>';
      s += '<circle cx="210" cy="70" r="20" fill="#64748b"/><text x="210" y="77" text-anchor="middle" fill="#fff" font-weight="bold" font-size="18">3</text>';
    }
    s += '<line x1="20" y1="230" x2="280" y2="230" stroke="#17324a" stroke-width="5"/>';
    if (labels) {
      s += '<text x="90" y="75" text-anchor="middle">' + esc(labels[0]) + '</text>';
      s += '<text x="210" y="395" text-anchor="middle">' + esc(labels[0]) + '</text>';
      s += '<text x="150" y="180" text-anchor="middle">' + esc(labels[1]) + '</text>';
      s += '<text x="150" y="290" text-anchor="middle">' + esc(labels[1]) + '</text>';
      s += '<text x="150" y="222" text-anchor="middle" font-weight="bold">' + esc(labels[2]) + '</text>';
    }
    if (marks) {
      // marks: {server:{x,y,label}, receiver:{x,y,label}}
      s += '<circle cx="' + marks.server.x + '" cy="' + marks.server.y + '" r="17" fill="#0e7c86"/><text x="' + marks.server.x + '" y="' + (marks.server.y + 6) + '" text-anchor="middle" fill="#fff" font-weight="bold">' + esc(marks.server.label) + '</text>';
      s += '<circle cx="' + marks.receiver.x + '" cy="' + marks.receiver.y + '" r="17" fill="#f59e0b"/><text x="' + marks.receiver.x + '" y="' + (marks.receiver.y + 6) + '" text-anchor="middle" font-weight="bold">' + esc(marks.receiver.label) + '</text>';
    }
    return s + '</svg>';
  }

  function render() {
    var site = block('site.basic'), hero = block('hero.main');
    document.title = site.page_title || document.title;
    var h = '';
    h += '<header class="site"><div class="bar"><a class="brand" href="#top">' + esc(site.brand) + '</a><nav class="main">' +
      (site.nav || []).map(function (n) {
        var hide = (n[1] === '#coach' || n[1] === '#faq') ? ' class="hide-m"' : '';
        return '<a' + hide + ' href="' + esc(n[1]) + '">' + esc(n[0]) + '</a>';
      }).join('') + '</nav></div></header><main id="top">';
    // Hero
    h += '<section><p class="kicker">' + esc(hero.kicker) + '</p><h1>' + esc(hero.heading) + '</h1><p class="lead">' + md(hero.lead) + '</p>' +
      '<p><span class="badge">🏆 ' + esc(hero.badge) + '</span></p>' +
      (hero.photo
        ? '<figure class="scene-photo"><img src="' + esc(hero.photo) + '" alt="' + esc(hero.photo_alt || '') + '" onerror="this.closest(\'figure\').remove()">' +
          (hero.caption ? '<figcaption>' + esc(hero.caption) + '</figcaption>' : '') + '</figure>'
        : '<p class="muted">' + esc(hero.caption) + '</p>') +
      '<div class="hero-grid">';
    ['hero.beginner', 'hero.school'].forEach(function (k) {
      var e = block(k);
      h += '<a class="entry" href="' + esc(e.target) + '"><h3>' + esc(e.heading) + '</h3><p>' + md(e.text) + '</p><div class="tags">' +
        (e.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div></a>';
    });
    h += '</div><div class="stats">' + (hero.stats || []).map(function (s) {
      return '<div class="stat"><b>' + esc(s[0]) + '</b><span>' + esc(s[1]) + '</span></div>';
    }).join('') + '</div></section>';
    h += renderAbout() + renderRules() + renderTech() + renderBeginner() + renderSchool() + renderCoach() + renderFaq() + renderPractice();
    h += '</main><footer class="site"><p>' + esc(site.footer) + '</p><p>' + esc(live ? site.live_note : site.fallback_note) + ' <a class="admin-link" href="admin.html" title="管理員登入">管理</a></p></footer>';
    app.innerHTML = h;
    bind();
    renderScore(); renderQuiz(); renderProgress(); renderProjection();
  }

  function renderAbout() {
    var b = block('about.intro');
    return '<section id="about"><h2>' + esc(b.heading) + '</h2>' + paras(b.paragraphs) +
      '<div class="grid3">' + groups(b.cards) + '</div></section>';
  }
  function renderRules() {
    var intro = block('rules.intro');
    var keys = { serve: 'rules.serve', bounce: 'rules.double-bounce', kitchen: 'rules.kitchen', scoring: 'rules.scoring' };
    var cur = block(keys[ui.rule]);
    var btns = Object.keys(keys).map(function (k) {
      return '<button class="chip' + (ui.rule === k ? ' active' : '') + '" data-rule="' + k + '">' + esc(intro.labels[k]) + '</button>';
    }).join('');
    return '<section id="rules"><h2>' + esc(intro.heading) + '</h2>' + paras(intro.paragraphs) +
      '<div class="btnrow">' + btns + '</div><div class="grid2"><div class="court-wrap">' +
      courtSVG(ui.rule, intro.court_labels) + '</div><div class="card"><h3>' + esc(cur.heading) + '</h3>' +
      paras(cur.paragraphs) + '<p class="mnemonic">口訣：' + esc(cur.mnemonic) + '</p></div></div></section>';
  }
  function renderTech() {
    var intro = block('technique.intro');
    var cards = blocksBy('technique').filter(function (b) { return b.key.indexOf('technique.card-') === 0; });
    var btns = (intro.filters || []).map(function (f) {
      return '<button class="chip' + (ui.techFilter === f[0] ? ' active' : '') + '" data-techfilter="' + esc(f[0]) + '">' + esc(f[1]) + '</button>';
    }).join('');
    var L = intro.labels || {};
    var html = cards.filter(function (c) {
      return ui.techFilter === 'all' || (c.body.tags || []).indexOf(ui.techFilter) >= 0;
    }).map(function (c, i) {
      var b = c.body;
      return '<details><summary>' + String(i + 1).padStart(2, '0') + ' ' + esc(b.name) + ' <span class="muted">' + esc(b.english) + '</span></summary>' +
        '<p class="muted">' + esc(intro.detail_title) + '</p><h4>' + esc(L.points) + '</h4>' + list(b.points) +
        '<h4>' + esc(L.mistakes) + '</h4>' + list(b.mistakes) + '<h4>' + esc(L.practice) + '</h4>' + list(b.practice) + '</details>';
    }).join('');
    return '<section id="tech"><h2>' + esc(intro.heading) + '</h2>' + paras(intro.paragraphs) +
      '<div class="btnrow">' + btns + '</div>' + html + '</section>';
  }

  function renderBeginner() {
    var intro = block('beginner.intro'), L = intro.labels || {};
    var h = '<section id="beginner"><h2>' + esc(intro.heading) + '</h2>' + paras(intro.paragraphs) + subnav(intro.subnav);
    h += '<h3 id="weeks">' + esc(intro.weeks_heading) + '</h3><p>' + md(intro.weeks_intro) + '</p>';
    [1, 2, 3, 4].forEach(function (w) {
      var b = block('beginner.week-' + w);
      h += '<details><summary>第 ' + w + ' 週｜' + esc(b.heading) + ' <span class="muted">' + esc(b.subtitle) + '</span></summary>' +
        '<h4>' + esc(L.goals) + '</h4>' + list(b.goals) + '<h4>' + esc(L.flow) + '</h4><div class="table-scroll"><table>' +
        (b.flow || []).map(function (f) { return '<tr><th>' + esc(f[0]) + '</th><td>' + md(f[1]) + '</td></tr>'; }).join('') + '</table></div>' +
        '<h4>' + esc(L.drills) + '</h4>' + (b.drills || []).map(function (d, i) {
          return '<p><strong>練習 ' + (i + 1) + '：' + esc(d.name) + '</strong><br>' + md(d.detail) + '<br><span class="muted">' + esc(L.standard) + '：' + esc(d.standard) + '</span></p>';
        }).join('') +
        (b.reminder ? '<h4>' + esc(L.reminder) + '</h4>' + list(b.reminder) : '') +
        '<h4>' + esc(L.fixes) + '</h4>' + list(b.fixes) + '<h4>' + esc(L.homework) + '</h4>' + list(b.homework) + '</details>';
    });
    var gear = block('beginner.gear');
    h += '<h3 id="gear">' + esc(gear.heading) + '</h3>' + paras(gear.paragraphs) + '<div class="grid3">' + groups(gear.groups) + '</div>' +
      '<div class="card"><h3>' + esc(gear.checklist_title) + '</h3>' + list(gear.checklist) + '</div>';
    var first = block('beginner.first-time');
    h += '<h3 id="first-time">' + esc(first.heading) + '</h3>' + paras(first.paragraphs) + '<div class="grid2">' + groups(first.groups) + '</div>';
    var solo = block('beginner.menu-solo'), pair = block('beginner.menu-pair');
    var menu = ui.menu === 'solo' ? solo : pair;
    h += '<h3 id="menu">' + esc(solo.heading) + '</h3>' + paras(solo.paragraphs) + '<div class="btnrow">' +
      (solo.toggle || []).map(function (t) {
        return '<button class="toggle' + (ui.menu === t[0] ? ' active' : '') + '" data-menu="' + esc(t[0]) + '">' + esc(t[1]) + '</button>';
      }).join('') + '</div>' + (menu.items || []).map(function (it) {
        return '<div class="card" style="margin:.5rem 0"><strong>' + esc(it.title) + '</strong><p>' + md(it.detail) + '</p></div>';
      }).join('');
    var faq = block('faq.beginner');
    h += '<h3 id="beginner-faq">' + esc(faq.heading) + '</h3>' + paras(faq.paragraphs) + qa(faq.qa) + '</section>';
    return h;
  }

  function lessons(level) {
    return blocksBy('lesson').filter(function (b) { return b.body.level === level; });
  }
  function renderSchool() {
    var intro = block('school.intro'), L = intro.labels || {};
    var h = '<section id="school"><h2>' + esc(intro.heading) + '</h2>' + paras(intro.paragraphs) + subnav(intro.subnav);
    h += '<h3 id="lessons">' + esc(intro.lessons_heading) + '</h3><p>' + md(intro.lessons_intro) + '</p><div class="btnrow">' +
      (intro.toggle || []).map(function (t) {
        return '<button class="toggle' + (ui.level === t[0] ? ' active' : '') + '" data-level="' + esc(t[0]) + '">' + esc(t[1]) + '</button>';
      }).join('') + '</div>';
    lessons(ui.level).forEach(function (b) {
      var x = b.body;
      h += '<details><summary>LESSON ' + x.lesson + '｜' + esc(x.heading) + ' <span class="muted">' + esc(x.subtitle) + '</span></summary>' +
        '<h4>' + esc(L.goal) + '</h4><p>' + md(x.goal) + '</p><h4>' + esc(L.equipment) + '</h4><p>' + md(x.equipment) + '</p>' +
        '<h4>' + esc(L.flow) + '</h4><div class="table-scroll"><table>' +
        (x.flow || []).map(function (f) { return '<tr><th>' + f[0] + ' 分鐘</th><th>' + esc(f[1]) + '</th><td>' + md(f[2]) + '</td></tr>'; }).join('') + '</table></div>' +
        '<h4>' + esc(L.cues) + '</h4>' + list(x.cues) + '<h4>' + esc(L.safety) + '</h4><p>' + md(x.safety) + '</p>' +
        '<h4>' + esc(L.assessment) + '</h4><p>' + md(x.assessment) + '</p></details>';
    });
    h += '<p class="muted">' + md(intro.note) + '</p>';
    var cr = block('lesson.crowded');
    h += '<h3 id="crowded">' + esc(cr.heading) + '</h3>' + paras(cr.paragraphs) + '<div class="grid2">' + groups(cr.groups) + '</div>' +
      '<h4>' + esc(cr.rotation_title) + '</h4><p>' + md(cr.rotation_note) + '</p><div class="table-scroll"><table>' +
      (cr.rotation || []).map(function (row, i) {
        return '<tr>' + row.map(function (c) { return i === 0 ? '<th>' + esc(c) + '</th>' : '<td>' + esc(c) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</table></div><p>' + md(cr.one_court) + '</p><div class="grid2">' +
      (cr.stations || []).map(function (s) { return '<div class="card"><h4>' + esc(s.title) + '</h4><p>' + md(s.detail) + '</p></div>'; }).join('') +
      '</div><h4>球拍輪用原則</h4>' + list(cr.paddle_sharing);
    h += renderSheets() + renderProjectionShell();
    var faq = block('faq.teacher');
    h += '<h3 id="teacher-faq">' + esc(faq.heading) + '</h3>' + paras(faq.paragraphs) + qa(faq.qa) + '</section>';
    return h;
  }
  function renderSheets() {
    var w = block('lesson.worksheet'), c = block('lesson.checklist');
    var h = '<section id="sheets" style="padding-top:1rem"><h3>' + esc(w.heading) + '</h3>' + paras(w.paragraphs) +
      '<p class="no-print"><button class="ghost" id="print-preview-btn">' + esc(w.preview_button) + '</button></p>';
    if (ui.printPreview) {
      h += '<div class="banner no-print">' + esc(w.preview_note) + ' <button class="ghost" id="print-preview-end">' + esc(w.preview_end) + '</button></div>';
    }
    h += '<div class="sheet"><h3>' + esc(w.sheet_title) + '</h3><p>' + (w.fields || []).map(esc).join('　') + '</p>' +
      '<h4>' + esc(w.fill_title) + '</h4><ol>' + (w.fill || []).map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ol>' +
      '<h4>' + esc(w.court_title) + '</h4><p>' + esc(w.court_note) + '</p>' +
      '<div class="court-wrap" style="max-width:320px">' + courtSVG('', ['②', '③', '①']) + '<p class="center muted">④ 底線</p></div>' +
      '<h4>' + esc(w.self_title) + '</h4>' + (w.self_check || []).map(function (s) {
        return '<p>☐ ' + esc(s) + '</p>';
      }).join('') + '<h4>' + esc(w.reflection_title) + '</h4><p class="line"></p><p class="line"></p></div>';
    h += '<div class="sheet"><h3>' + esc(c.sheet_title) + '</h3><p>' + (c.fields || []).map(esc).join('　') + '</p><p>' + md(c.note) + '</p>' +
      '<div class="table-scroll"><table><tr><th>檢核項目</th><th>達成情形</th><th>常見錯誤／下節修正</th></tr>' +
      (c.rows || []).map(function (r) {
        return '<tr><td>' + esc(r) + '</td><td>' + (c.options || []).map(esc).join('　') + '</td><td class="line"></td></tr>';
      }).join('') + '</table></div></div></section>';
    return h;
  }
  function projectionSlides() {
    var p = block('lesson.projection'), L = p.labels || {};
    var ls = lessons(ui.projLevel);
    var lesson = ls[ui.projLesson - 1] ? ls[ui.projLesson - 1].body : {};
    var levelName = ui.projLevel === 'elem' ? '國小版' : '國中版';
    var slides = [
      { big: L.today + (lesson.heading || ''), sub: levelName + '第 ' + ui.projLesson + ' 節・' + (lesson.subtitle || '') },
      { big: L.goal, sub: lesson.goal || '' }
    ];
    (lesson.flow || []).forEach(function (f) { slides.push({ big: f[1] + '（' + f[0] + ' 分鐘）', sub: f[2] }); });
    slides.push({ big: L.remember, sub: (lesson.cues || []).join(' ') });
    slides.push({ big: L.safety, sub: lesson.safety || '' });
    return slides;
  }
  function renderProjectionShell() {
    var p = block('lesson.projection'), L = p.labels || {};
    var opts = lessons(ui.projLevel).map(function (b) {
      return '<option value="' + b.body.lesson + '"' + (ui.projLesson === b.body.lesson ? ' selected' : '') + '>第 ' + b.body.lesson + ' 節：' + esc(b.body.heading) + '</option>';
    }).join('');
    return '<h3 id="projection">' + esc(p.heading) + '</h3>' + paras(p.paragraphs) +
      '<p><label>' + esc(L.level) + ' <select id="proj-level">' +
      (p.levels || []).map(function (lv) {
        return '<option value="' + esc(lv[0]) + '"' + (ui.projLevel === lv[0] ? ' selected' : '') + '>' + esc(lv[1]) + '</option>';
      }).join('') + '</select></label> <label>' + esc(L.lesson) + ' <select id="proj-lesson">' + opts + '</select></label></p>' +
      '<div id="projection-box"></div>';
  }
  function renderProjection() {
    var box = document.getElementById('projection-box');
    if (!box) return;
    var p = block('lesson.projection'), L = p.labels || {};
    var slides = projectionSlides();
    ui.projStep = Math.max(0, Math.min(ui.projStep, slides.length - 1));
    var s = slides[ui.projStep];
    box.innerHTML = '<div class="projection"><div class="big-text">' + esc(s.big) + '</div><div class="sub">' + esc(s.sub) + '</div></div>' +
      '<div class="dots">' + slides.map(function (_, i) { return '<i class="' + (i === ui.projStep ? 'on' : '') + '"></i>'; }).join('') + '</div>' +
      '<p class="center"><button class="ghost" id="proj-prev">' + esc(L.prev) + '</button> <strong>' + esc(L.step) + ' ' + (ui.projStep + 1) + ' / ' + slides.length + '</strong> <button class="ghost" id="proj-next">' + esc(L.next) + '</button></p>';
    document.getElementById('proj-prev').onclick = function () { ui.projStep--; renderProjection(); };
    document.getElementById('proj-next').onclick = function () { ui.projStep++; renderProjection(); };
  }
  function renderCoach() {
    var c = block('coach.profile');
    var h = '<section id="coach"><h2>' + esc(c.heading) + '</h2><div class="coach"><img src="' + esc(c.photo) + '" alt="' + esc(c.photo_alt) + '">' +
      '<div><h3>' + esc(c.name) + '</h3><p>' + md(c.philosophy) + '</p>' + list(c.credentials) + '</div></div>';
    var ex = block('coach.experience');
    var items = (ex.items || []).filter(function (it) { return it && (it.title || it.text); })
      .slice().sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    if (items.length) {
      h += '<h3 class="exp-heading">' + esc(ex.heading || '授課經歷與公告') + '</h3>';
      if (ex.intro) h += '<p class="muted">' + md(ex.intro) + '</p>';
      h += '<div class="exp-list">' + items.map(function (it) {
        return '<article class="exp-item">' + (it.date ? '<time>' + esc(it.date) + '</time>' : '') +
          '<div>' + (it.title ? '<h4>' + esc(it.title) + '</h4>' : '') +
          (it.text ? '<p>' + md(it.text) + '</p>' : '') + '</div></article>';
      }).join('') + '</div>';
    }
    return h + '</section>';
  }
  function renderFaq() {
    var f = block('faq.main');
    return '<section id="faq"><h2>' + esc(f.heading) + '</h2>' + qa(f.qa) + '</section>';
  }

  function renderPractice() {
    var intro = block('practice.intro'), sc = block('practice.score'), L = sc.labels || {};
    var h = '<section id="practice"><h2>' + esc(intro.heading) + '</h2>' + paras(intro.paragraphs) + subnav(intro.subnav);
    h += '<h3 id="score-trainer">' + esc(sc.heading) + '</h3>' + paras(sc.paragraphs) +
      '<p><label>' + esc(L.target) + ' <select id="score-target">' +
      (sc.target_options || [11]).map(function (t) { return '<option value="' + t + '">' + t + ' 分</option>'; }).join('') +
      '</select></label> <label>' + esc(L.first) + ' <select id="score-first">' +
      (sc.first_options || []).map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('') +
      '</select></label></p><div id="score-box"></div>';
    var q = block('practice.quiz');
    h += '<h3 id="quiz">' + esc(q.heading) + '</h3>' + paras(q.paragraphs) + '<div id="quiz-box"></div>';
    h += '<h3 id="progress"></h3><div id="progress-box"></div></section>';
    return h;
  }
  function serverWord(n) { return n === 1 ? '一' : '二'; }
  function renderScore() {
    var box = document.getElementById('score-box');
    if (!box) return;
    var sc = block('practice.score'), L = sc.labels || {}, T = sc.templates || {};
    var g = game;
    function teamCard(team) {
      var state = g.winner === team ? L.winner
        : g.serving === team ? L.serving + '・' + (g.server === 1 ? L.server1 : L.server2) : L.receiving;
      return '<div class="team' + (g.serving === team && !g.winner ? ' serving' : '') + '"><div>' +
        esc(team === 'A' ? L.team_a : L.team_b) + '</div><div class="pts">' + g.score[team] + '</div><div class="state">' + esc(state) + '</div></div>';
    }
    var call = g.winner ? T.finished_call : Score.callOf(g);
    var reading = g.winner
      ? tpl(T.finished_reading, { winner: g.winner, a: g.score.A, b: g.score.B })
      : tpl(T.call_reading, { serveScore: g.score[g.serving], receiveScore: g.score[Score.other(g.serving)], server: serverWord(g.server) });
    var side = Score.sideOf(g);
    var posText = g.winner ? '' : tpl(T.position, {
      team: g.serving, server: serverWord(g.server), side: side === 'right' ? L.right : L.left,
      score: g.score[g.serving], parity: g.score[g.serving] % 2 === 0 ? L.even : L.odd
    });
    // 站位圖：發球方在下方、接發方在上方對角
    var serverX = side === 'right' ? 210 : 90;
    var marks = g.winner ? null : {
      server: { x: serverX, y: 415, label: L.server_mark },
      receiver: { x: serverX === 210 ? 90 : 210, y: 45, label: L.receiver_mark }
    };
    box.innerHTML =
      '<div class="scoreboard">' + teamCard('A') + '<div><div class="muted">' + esc(L.call_title) + '</div><div class="call">' + esc(call) + '</div><div class="muted">' + esc(reading) + '</div></div>' + teamCard('B') + '</div>' +
      (g.winner ? '<p class="banner">' + esc(tpl(T.winner_banner, { winner: g.winner, a: g.score.A, b: g.score.B })) + '</p>' : '') +
      '<div class="btnrow"><button class="big" id="win-a" ' + (g.winner ? 'disabled' : '') + '>' + esc(L.win_a) + '</button>' +
      '<button class="big alt" id="win-b" ' + (g.winner ? 'disabled' : '') + '>' + esc(L.win_b) + '</button></div>' +
      '<p><button class="ghost" id="score-undo">' + esc(L.undo) + '</button> <button class="ghost" id="score-restart">' + esc(L.restart) + '</button></p>' +
      '<div class="grid2"><div class="court-wrap"><h4>' + esc(L.position_title) + '（' + esc(g.serving) + ' 隊發球）</h4>' +
      courtSVG('', [L.kitchen ? '' : '', L.kitchen, ''], marks) + '<p>' + esc(posText) + '</p><p class="muted">' + esc(sc.position_note) + '</p></div>' +
      '<div class="card"><h4>' + esc(L.history_title) + '</h4>' +
      (rallyLog.length ? '<ol>' + rallyLog.slice(-6).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>'
        : '<p class="muted">' + esc(L.history_empty) + '</p>') +
      '<p class="muted">' + esc(sc.side_change_note) + '</p></div></div>';
    document.getElementById('win-a').onclick = function () { doRally('A'); };
    document.getElementById('win-b').onclick = function () { doRally('B'); };
    document.getElementById('score-undo').onclick = function () {
      var r = Score.undo(game);
      if (r) rallyLog.push(tpl(T.undo, r));
      renderScore();
    };
    document.getElementById('score-restart').onclick = function () { resetGame(); };
  }
  function resetGame() {
    var t = document.getElementById('score-target'), f = document.getElementById('score-first');
    game = Score.createGame(t ? +t.value : 11, f ? f.value : 'A');
    var T = block('practice.score').templates || {};
    rallyLog = [tpl(T.opening, { first: game.first })];
    renderScore();
  }
  function doRally(winner) {
    var sc = block('practice.score'), L = sc.labels || {}, T = sc.templates || {};
    var ev = Score.rally(game, winner);
    if (ev.type === 'finished') return;
    var vars = { winner: winner, a: ev.a, b: ev.b, serving: ev.servingBefore, next: ev.serving, team: ev.serving, server: serverWord(ev.server), side: ev.side === 'right' ? L.right : L.left };
    var msg = '';
    if (ev.type === 'point') msg = tpl(T.point, vars);
    else if (ev.type === 'second-server') msg = tpl(T.second_server, vars);
    else if (ev.type === 'side-out-opening') msg = tpl(T.side_out_opening, vars);
    else msg = tpl(T.side_out, vars);
    if (ev.gameWinner) msg += tpl(T.win_suffix, { winner: ev.gameWinner, target: game.target });
    else if (ev.deuce) msg += tpl(T.deuce_suffix, { target: game.target, lead: ev.lead });
    rallyLog.push(msg);
    if (ev.sideChange) rallyLog.push(tpl(T.side_change, { threshold: ev.threshold }));
    renderScore();
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function startQuiz() {
    var qs = shuffle((data.quiz || []).filter(function (q) { return q.enabled !== false; })).map(function (q) {
      var opts = shuffle(q.options.map(function (text, i) { return { text: text, correct: i === q.answer_index }; }));
      return { topic: q.topic, question: q.question, explanation: q.explanation, options: opts };
    });
    quizState = { qs: qs, idx: 0, correct: 0, answered: false, wrongTopics: [], recorded: false };
    renderQuiz();
  }
  function renderQuiz() {
    var box = document.getElementById('quiz-box');
    if (!box) return;
    if (!quizState) { startQuiz(); return; }
    var q = block('practice.quiz'), L = q.labels || {};
    var st = quizState, total = st.qs.length;
    if (st.idx >= total) {
      if (!st.recorded) {
        st.recorded = true;
        progress.quiz.attempts += 1;
        if (progress.quiz.best == null || st.correct > progress.quiz.best) progress.quiz.best = st.correct;
        saveProgress(); renderProgress();
      }
      var comment = '';
      (q.comments || []).slice().sort(function (a, b) { return b.min - a.min; }).some(function (c) {
        if (st.correct >= c.min) { comment = c.text; return true; } return false;
      });
      box.innerHTML = '<div class="card center"><h4>' + esc(L.done) + '</h4><div class="call">' + st.correct + ' / ' + total + '</div><p>' + esc(comment) + '</p>' +
        (st.wrongTopics.length
          ? '<p><strong>' + esc(L.review_title) + '</strong>' + st.wrongTopics.map(esc).join('、') + '</p>'
          : '<p>' + esc(L.all_correct) + '</p>') +
        '<p class="muted">' + esc(tpl(L.recorded, { best: progress.quiz.best, total: total, attempts: progress.quiz.attempts })) + '</p>' +
        '<button class="ghost" id="quiz-retry">' + esc(L.retry) + '</button></div>';
      document.getElementById('quiz-retry').onclick = startQuiz;
      return;
    }
    var cur = st.qs[st.idx];
    box.innerHTML = '<div class="card"><p class="muted">' + esc(tpl(L.question_of, { n: st.idx + 1, total: total })) + '・' + esc(cur.topic) +
      '・' + esc(tpl(L.correct_so_far, { n: st.correct })) + '</p><h4>' + esc(cur.question) + '</h4>' +
      cur.options.map(function (o, i) {
        var cls = '';
        if (st.answered && o.correct) cls = ' correct';
        else if (st.answered && st.picked === i) cls = ' wrong';
        return '<button class="quiz-opt' + cls + '" data-opt="' + i + '" ' + (st.answered ? 'disabled' : '') + '>' + 'ABCD'[i] + '. ' + esc(o.text) + '</button>';
      }).join('') +
      (st.answered
        ? '<div class="feedback ' + (cur.options[st.picked].correct ? 'good' : 'bad') + '"><strong>' +
          esc(cur.options[st.picked].correct ? L.correct : L.wrong) + '</strong><p>' + md(cur.explanation) + '</p></div>' +
          '<button class="ghost" id="quiz-next">' + esc(st.idx === total - 1 ? L.see_result : L.next) + '</button>'
        : '') + '</div>';
    box.querySelectorAll('[data-opt]').forEach(function (btn) {
      btn.onclick = function () {
        st.picked = +btn.getAttribute('data-opt');
        st.answered = true;
        if (cur.options[st.picked].correct) st.correct++;
        else st.wrongTopics.push(cur.topic);
        renderQuiz();
      };
    });
    var next = document.getElementById('quiz-next');
    if (next) next.onclick = function () { st.idx++; st.answered = false; st.picked = null; renderQuiz(); };
  }

  function pct(done, total) { return total ? Math.round(done / total * 100) : 0; }
  function renderProgress() {
    var box = document.getElementById('progress-box');
    var head = document.getElementById('progress');
    if (!box) return;
    var p = block('practice.progress');
    if (head) head.textContent = p.heading || '';
    var h = paras(p.paragraphs) + '<p class="muted">' + esc(p.local_note) + '</p>';
    if (!storageOK) h += '<p class="banner">' + esc(p.storage_warning) + '</p>';
    else if (storageFail) h += '<p class="banner">' + esc(p.storage_fail) + '</p>';
    // 初學者
    var totalB = 0, doneB = 0;
    var weeksHtml = (p.beginner_items || []).map(function (week, wi) {
      var items = week.slice(1), done = 0;
      var rows = items.map(function (label, ii) {
        var id = 'b-w' + (wi + 1) + '-' + (ii + 1);
        var checked = !!progress.beginner[id];
        if (checked) done++;
        return '<label class="check-item"><input type="checkbox" data-progress="beginner:' + id + '"' + (checked ? ' checked' : '') + '><span>' +
          esc(label) + (ii === items.length - 1 ? ' <span class="tag">' + esc(p.homework_tag) + '</span>' : '') + '</span></label>';
      }).join('');
      totalB += items.length; doneB += done;
      return '<div class="card" style="margin:.6rem 0"><h4>第 ' + (wi + 1) + ' 週｜' + esc(week[0]) +
        (done === items.length ? ' <span class="badge">' + esc(p.week_done) + '</span>' : '') + '</h4>' +
        '<div class="progressbar"><i style="width:' + pct(done, items.length) + '%"></i></div>' +
        '<p class="muted">' + pct(done, items.length) + '%・' + esc(tpl(p.done_count, { done: done, total: items.length })) + '</p>' + rows + '</div>';
    }).join('');
    h += '<h4>' + esc(p.beginner_heading) + '</h4><p>' + md(p.beginner_intro) + '</p>' +
      '<p><strong>' + esc(p.total_label) + '</strong> ' + pct(doneB, totalB) + '%・' + esc(tpl(p.done_count, { done: doneB, total: totalB })) + '</p>' +
      '<div class="progressbar"><i style="width:' + pct(doneB, totalB) + '%"></i></div>' +
      (doneB === totalB && totalB ? '<p class="banner">' + esc(p.all_done) + '</p>' : '') + weeksHtml;
    // 學校
    h += '<h4>' + esc(p.school_heading) + '</h4><p>' + md(p.school_intro) + '</p><div class="grid2">';
    [['elem', p.elem_label], ['junior', p.junior_label]].forEach(function (lv) {
      var ls = lessons(lv[0]), done = 0;
      var rows = ls.map(function (b) {
        var id = 's-' + lv[0] + '-' + b.body.lesson;
        var checked = !!progress.school[id];
        if (checked) done++;
        return '<label class="check-item"><input type="checkbox" data-progress="school:' + id + '"' + (checked ? ' checked' : '') + '><span>第 ' +
          b.body.lesson + ' 節：' + esc(b.body.heading) + esc(p.taught_suffix) + '</span></label>';
      }).join('');
      h += '<div class="card"><h4>' + esc(lv[1]) + (done === ls.length && ls.length ? ' <span class="badge">' + esc(p.all_taught) + '</span>' : '') + '</h4>' +
        '<div class="progressbar"><i style="width:' + pct(done, ls.length) + '%"></i></div><p class="muted">' + pct(done, ls.length) + '%・' +
        esc(tpl(p.taught_count, { done: done, total: ls.length })) + '</p>' + rows + '</div>';
    });
    h += '</div>';
    // 測驗最佳成績
    var totalQ = (data.quiz || []).length;
    h += '<h4>' + esc(p.quiz_heading) + '</h4><p>' + md(p.quiz_intro) + '</p><div class="card center">';
    if (progress.quiz.best == null) h += '<div class="call">—</div><p class="muted">' + esc(p.quiz_empty) + '</p>';
    else h += '<div class="call">' + progress.quiz.best + ' / ' + totalQ + '</div><p>' +
      esc(tpl(p.quiz_record, { best: progress.quiz.best, total: totalQ, attempts: progress.quiz.attempts })) + '</p><p class="muted">' +
      esc(progress.quiz.best >= totalQ ? p.quiz_perfect : p.quiz_again) + '</p>';
    h += '</div><p><button class="ghost" id="progress-clear">' + esc(p.clear_button) + '</button></p><div id="progress-msg"></div>';
    box.innerHTML = h;
    box.querySelectorAll('[data-progress]').forEach(function (cb) {
      cb.onchange = function () {
        var parts = cb.getAttribute('data-progress').split(':');
        progress[parts[0]][parts[1]] = cb.checked;
        saveProgress(); renderProgress();
      };
    });
    document.getElementById('progress-clear').onclick = function () {
      var msg = document.getElementById('progress-msg');
      msg.innerHTML = '<div class="feedback bad"><strong>' + esc(p.clear_title) + '</strong><p>' + esc(p.clear_text) + '</p>' +
        '<button class="ghost" id="clear-cancel">' + esc(p.clear_cancel) + '</button> <button class="ghost" id="clear-confirm">' + esc(p.clear_confirm) + '</button></div>';
      document.getElementById('clear-cancel').onclick = function () { msg.innerHTML = ''; };
      document.getElementById('clear-confirm').onclick = function () {
        progress = { beginner: {}, school: {}, quiz: { best: null, attempts: 0 } };
        saveProgress(); renderProgress();
        var m2 = document.getElementById('progress-msg');
        if (m2) m2.innerHTML = '<p class="banner">' + esc(p.cleared) + '</p>';
      };
    };
  }

  function bind() {
    app.querySelectorAll('[data-rule]').forEach(function (b) {
      b.onclick = function () { ui.rule = b.getAttribute('data-rule'); render(); document.getElementById('rules').scrollIntoView(); };
    });
    app.querySelectorAll('[data-techfilter]').forEach(function (b) {
      b.onclick = function () { ui.techFilter = b.getAttribute('data-techfilter'); render(); document.getElementById('tech').scrollIntoView(); };
    });
    app.querySelectorAll('[data-menu]').forEach(function (b) {
      b.onclick = function () { ui.menu = b.getAttribute('data-menu'); render(); document.getElementById('menu').scrollIntoView(); };
    });
    app.querySelectorAll('[data-level]').forEach(function (b) {
      b.onclick = function () { ui.level = b.getAttribute('data-level'); render(); document.getElementById('lessons').scrollIntoView(); };
    });
    var pp = document.getElementById('print-preview-btn');
    if (pp) pp.onclick = function () { ui.printPreview = true; render(); document.getElementById('sheets').scrollIntoView(); };
    var pe = document.getElementById('print-preview-end');
    if (pe) pe.onclick = function () { ui.printPreview = false; render(); document.getElementById('sheets').scrollIntoView(); };
    var pl = document.getElementById('proj-level');
    if (pl) pl.onchange = function () { ui.projLevel = pl.value; ui.projLesson = 1; ui.projStep = 0; render(); document.getElementById('projection').scrollIntoView(); };
    var pj = document.getElementById('proj-lesson');
    if (pj) pj.onchange = function () { ui.projLesson = +pj.value; ui.projStep = 0; renderProjection(); };
    var st = document.getElementById('score-target');
    if (st) st.onchange = resetGame;
    var sf = document.getElementById('score-first');
    if (sf) sf.onchange = resetGame;
  }

  function applyRemote(remote) {
    if (!remote || !Array.isArray(remote.blocks)) return false;
    var byKey = {};
    data.blocks.forEach(function (b) { byKey[b.key] = b; });
    remote.blocks.forEach(function (rb) {
      if (byKey[rb.key]) { byKey[rb.key].body = rb.body; byKey[rb.key].enabled = rb.enabled !== false; if (rb.title) byKey[rb.key].title = rb.title; }
      else data.blocks.push(rb);
    });
    if (Array.isArray(remote.quiz) && remote.quiz.length) data.quiz = remote.quiz;
    if (remote.content_version) data.content_version = remote.content_version;
    return true;
  }
  function fetchRemote() {
    var url = CONFIG.API_URL || '';
    if (!url || url.indexOf('PASTE_') === 0) return;
    // 先用 localStorage 快取的已發布內容
    try {
      var cached = localStorage.getItem('pickleball-content-cache-v1');
      if (cached && applyRemote(JSON.parse(cached))) { live = true; render(); }
    } catch (e) { /* 快取壞掉就用種子 */ }
    var ctrl = ('AbortController' in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
    fetch(url + (url.indexOf('?') >= 0 ? '&' : '?') + 'action=content', ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { return r.json(); })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        if (res && res.ok && applyRemote(res.data)) {
          live = true;
          try { localStorage.setItem('pickleball-content-cache-v1', JSON.stringify(res.data)); } catch (e) {}
          quizState = null;
          render();
        }
      })
      .catch(function () { /* 失敗就維持備援內容 */ });
  }

  // 回到頂端浮動按鈕（捲動超過一屏才出現）
  if (document.createElement && document.body && document.body.appendChild) {
  var topBtn = document.createElement('button');
  topBtn.type = 'button';
  topBtn.className = 'back-to-top no-print';
  topBtn.textContent = '↑';
  topBtn.title = '回到頂端';
  topBtn.setAttribute('aria-label', '回到頂端');
  topBtn.onclick = function () { window.scrollTo({ top: 0, behavior: 'smooth' }); };
  document.body.appendChild(topBtn);
  function toggleTopBtn() { topBtn.classList.toggle('show', window.scrollY > 600); }
  window.addEventListener('scroll', toggleTopBtn, { passive: true });
  toggleTopBtn();
  }

  render();
  resetGame();
  fetchRemote();
})();
