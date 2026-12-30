// 單一來源：seed/seed.json -> js/seed.js（前端內建備援）＋ gas/Seed.gs（GAS 種子匯入）
// 用法：node tools/sync-seed.mjs（在 repo 根目錄執行）
import { readFileSync, writeFileSync } from 'node:fs';
const seed = JSON.parse(readFileSync(new URL('../seed/seed.json', import.meta.url), 'utf8'));
const json = JSON.stringify(seed);
writeFileSync(new URL('../js/seed.js', import.meta.url),
  '// 由 tools/sync-seed.mjs 從 seed/seed.json 產生，請勿手改。\nwindow.PICKLEBALL_SEED = ' + json + ';\n');
writeFileSync(new URL('../gas/Seed.gs', import.meta.url),
  '// 由 tools/sync-seed.mjs 從 seed/seed.json 產生，請勿手改。\nvar SEED_DATA = ' + json + ';\n');
console.log('seed synced:', seed.blocks.length, 'blocks,', seed.quiz.length, 'quiz');
