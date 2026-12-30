// 前端本機冒煙測試（無 API）：node tests/frontend-smoke.mjs
// 用最小 DOM stub 載入 config/seed/score-logic/app，驗證種子內容完整渲染。
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.error('FAIL:', n); } };

function makeEl(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', checked: false, disabled: false, style: {},
    querySelectorAll: () => [], scrollIntoView() {}, click() {},
    setAttribute() {}, getAttribute: () => null
  };
}
const elements = {};
const store = {};
const sandbox = {
  console, setTimeout, clearTimeout, AbortController,
  localStorage: {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  },
  fetch: () => Promise.reject(new Error('no network in smoke test')),
  document: {
    title: '',
    getElementById: id => (elements[id] = elements[id] || makeEl(id))
  }
};
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
for (const f of ['js/config.js', 'js/seed.js', 'js/score-logic.js', 'js/app.js']) {
  vm.runInContext(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), sandbox, { filename: f });
}
const html = elements.app.innerHTML;
const checks = [
  '第一次拿拍，也能打得起來', '我是初學者', '我是學校師生', '認識匹克球', '規則圖解',
  '下手揮、打對角、過廚房', '基礎技術', '第三球下切', '初學者軌：照著練就好',
  '第 4 週', '器材怎麼選', '第一次上場指南', '30 分鐘練習菜單', '學校師生軌',
  'LESSON 6', '人多場地少實作版', '學習單與技能檢核表', '課堂投影模式',
  '吳源豐 教練', '中華民國匹克球總會 丙級教練證', '常見問題', '計分練習器',
  '規則測驗：10 題', '內建備援內容'
];
checks.forEach(s => ok(html.includes(s), '首頁渲染含「' + s + '」'));
ok(!html.includes('報名方式') && !html.includes('聯絡方式'), '首頁無招生/聯絡欄位');
for (const img of ['assets/hero.jpg', 'assets/paddle.jpg', 'assets/school.jpg']) {
  ok(html.includes('src="' + img + '"'), '首頁渲染情境圖 ' + img);
}
ok(html.includes('四位球員在室內藍色球場') && html.includes('手握匹克球拍') && html.includes('國小學生在校園球場'), '三張情境圖 alt 文字已渲染');
ok(elements['score-box'].innerHTML.includes('0-0-2'), '計分器開局 0-0-2 已渲染');
ok(elements['quiz-box'].innerHTML.length > 50, '測驗已渲染題目');
ok(elements['progress-box'].innerHTML.includes('初學者總進度'), '進度紀錄已渲染');
ok(elements['projection-box'].innerHTML.includes('Step 1 / 9'), '投影模式 9 步已渲染');
console.log(`\n前端冒煙測試：${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
