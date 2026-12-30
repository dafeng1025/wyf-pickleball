# 匹克球教學網站（GitHub Pages ＋ GAS ＋ Google Sheets）

雙軌教學網站：一般初學者（入門 4 週）＋學校師生（國小／國中各 6 節教案），含規則圖解、技術卡、計分練習器、規則測驗、進度打勾（存訪客裝置）。
文字內容存在 Google Sheets，管理員在 `admin.html` 改字：**先存草稿、按發布才上線**，不用改程式、不用重新部署前端。
不含課程資訊、聯絡方式、報名連結等招生欄位。

## 架構

```text
訪客瀏覽器 ──▶ GitHub Pages（index.html 公開網站 / admin.html 管理介面 / assets/ 照片）
                    │ HTTPS
                    ▼
               GAS Web App（gas/Code.gs ＋ gas/Seed.gs，以擁有者身分執行）
                    ▼
               Google Sheets（Content / Settings / History / Quiz，只限擁有者存取）
進度打勾只存訪客裝置 localStorage，不進後端。
```

## 檔案說明

| 路徑 | 說明 |
|---|---|
| `index.html`＋`css/styles.css`＋`js/app.js` | 公開網站，資料驅動渲染；先顯示內建種子，再抓 GAS 已發布內容覆蓋 |
| `admin.html`＋`css/admin.css`＋`js/admin.js` | 管理介面（noindex，密碼登入） |
| `js/config.js` | 填 GAS Web App 網址（部署步驟 7） |
| `js/seed.js`／`gas/Seed.gs` | 由 `seed/seed.json` 產生的種子資料，**不要手改** |
| `seed/seed.json` | 種子資料單一來源；改了要跑 `node tools/sync-seed.mjs` 同步 |
| `gas/Code.gs`、`gas/appsscript.json` | GAS 後端程式（repo 內是備份，實際執行在 GAS 後台） |
| `assets/coach.jpg` | 教練照片（公開） |
| `assets/hero.jpg`／`assets/paddle.jpg`／`assets/school.jpg` | 情境原圖：首頁雙打／球拍與球卡／學校分組原則卡（公開）；顯示路徑與替代文字在種子資料 `photo`／`photo_alt` 欄位，可在管理介面改 |
| `tests/` | 本機測試：`node tests/run-tests.mjs`、`node tests/frontend-smoke.mjs` |

## 部署步驟（一步一步）

### 1. 建公開 GitHub repo 並上傳檔案
1. GitHub 右上「＋」→ New repository，名稱自訂（例如 `pickleball`），選 **Public**，不要勾選產生 README（本包已有）。
2. 把本資料夾**全部檔案**上傳到 repo 根目錄（網頁版 Add file → Upload files，或用 git push）。
3. ⚠️ 公開 repo 注意：程式碼、教練姓名照片、全部已發布文字都公開；**絕不把管理密碼、Token、Sheets 連結放進 repo**（本包沒有，之後也不要加）。

### 2. 開 GitHub Pages
repo → Settings → Pages → Build and deployment → Source 選「Deploy from a branch」，Branch 選 `main`、資料夾選 `/ (root)` → Save。
等一兩分鐘，頁面上方會出現網站網址（形如 `https://你的帳號.github.io/repo名稱/`）。
此時開啟網站應已能看到完整內容（內建備援種子），管理頁會顯示「尚未設定後端網址」，屬正常。

### 3. 建 Google Sheets 資料庫
1. Google 雲端硬碟新建一份試算表（名稱自訂，例如「匹克球網站資料庫」）。
2. **確認分享權限只限你自己**：不要開啟連結分享、不要加其他人（裡面有密碼雜湊）。
3. 工作表不用先建，下一步的 `setup()` 會自動建 Content／Settings／History／Quiz 四張表。

### 4. 貼 GAS 程式
1. 在該試算表選單：擴充功能 → Apps Script，開啟 GAS 編輯器。
2. 預設的 `Code.gs` 全部刪掉，貼上本包 `gas/Code.gs` 全文。
3. 左側「檔案」旁的 ＋ → 指令碼，名稱填 `Seed`，貼上本包 `gas/Seed.gs` 全文。
4. （可選）專案設定 → 勾選「在編輯器中顯示 appsscript.json」，把內容換成本包 `gas/appsscript.json`（時區 Asia/Taipei、Web App 權限已設定）。

### 5. 執行 setup 匯入種子內容
GAS 編輯器上方函數下拉選 `setup` → 執行。第一次會要求授權（用你的 Google 帳號允許）。
完成後回 Sheets 看：四張表已建立，Content 有全部區塊、Quiz 有 10 題，狀態都是已發布。
重跑 `setup` 不會覆蓋既有內容。

### 6. 設定管理密碼
1. 回 GAS 編輯器開 `Code.gs`，找到 `setAdminPasswordFromEditor`，把 `NEW_PASSWORD = ''` 改成你的密碼（至少 8 碼，不要用生日或常用密碼）。
2. 函數下拉選 `setAdminPasswordFromEditor` → 執行。
3. **立刻把密碼刪掉、改回空字串並存檔**（不要讓明文留在程式碼）。
密碼只以加鹽雜湊存在 Sheets 的 Settings 表（`admin_password_hash` 等三列），明文不存任何地方。
忘記密碼：重跑本步驟即可重設。

### 7. 部署 Web App 並填回前端
1. GAS 編輯器右上「部署」→ 新增部署作業 → 類型選「網頁應用程式」。
2. 執行身分：**我（擁有者）**；存取權：**任何人**。→ 部署，複製產生的網頁應用程式網址（`https://script.google.com/macros/s/…/exec`）。
3. 把網址填入 repo 的 `js/config.js` 的 `API_URL`（取代 `PASTE_GAS_WEB_APP_URL_HERE`），上傳回 GitHub。
   這個網址不是密鑰，公開無妨；安全靠密碼驗證與草稿隔離。
4. 之後若改了 `gas/Code.gs`：貼回 GAS 後台 →「部署」→ 管理部署作業 → 編輯 → 版本選「新版本」→ 部署（網址不變）。

### 8. 驗收清單（照著勾）
- [ ] 開公開網站：雙軌入口、規則、技術卡、4 週、教案、教練介紹內容完整，頁尾顯示「內容由後端即時提供」。
- [ ] 開 `admin.html`：用管理密碼登入成功；錯密碼被拒。
- [ ] **草稿不外洩測試**：改任一區塊標題 → 存草稿 → 重新整理公開網站仍是舊文字。
- [ ] **發布測試**：按「發布上線」→ 重新整理公開網站看到新文字；狀態標籤回「已發布」。
- [ ] **捨棄測試**：再改一次存草稿 → 捨棄草稿 → 公開網站全程不變。
- [ ] **還原測試**：歷史版本 → 還原到草稿 → 預覽確認 → 發布 → 網站回到舊文字。
- [ ] **改密碼測試**：管理介面改密碼 → 自動登出 → 舊密碼不能登入、新密碼可以。
- [ ] 計分練習器按幾球、規則測驗答完 10 題、進度打勾後重新整理還在。
- [ ] 手機開公開網站與管理頁，版面與按鈕正常。
- [ ] Sheets 分享權限仍只限你自己；repo 內搜不到密碼。

## 日常維護

- **改文字**：`admin.html` 登入 → 選區塊 → 改欄位 → 存草稿 → 對照預覽 → 發布上線。清單上方會提醒有幾個未發布草稿。
- **備份**：管理介面「匯出備份」下載 JSON（不含密碼雜湊），定期存一份到自己電腦；「匯入備份」可還原（預設進草稿，確認後發布；匯入前自動全量備份）。
- **換教練照片**：把新照片覆蓋 repo 的 `assets/coach.jpg` 並上傳（公開檔案）。
- **換情境圖**：覆蓋 repo 的 `assets/hero.jpg`（首頁）、`assets/paddle.jpg`（球拍與球卡）、`assets/school.jpg`（學校分組原則卡）並上傳；或在管理介面改對應區塊的 `photo` 路徑與 `photo_alt` 替代文字後發布（新圖檔要先上傳到 repo）。
- **改程式**：前端檔案改完上傳 GitHub 即生效（Pages 重新發布需短暫時間）；GAS 改完依步驟 7-4 重新部署新版本，並同步更新 repo 的 `gas/` 備份。
- **改種子資料**（一般不需要）：改 `seed/seed.json` 後跑 `node tools/sync-seed.mjs`，再上傳 `js/seed.js` 與 `gas/Seed.gs`；注意種子只是備援與初次匯入，線上內容以 Sheets 為準。

## 限制與注意

- GAS 免費配額與回應延遲：後端暫時不可用時，網站自動顯示內建備援內容，不會空白，但可能不是最新文字。
- Sheets 不是正式資料庫：管理員只有一人、寫入量小沒問題；不要直接在 Sheets 改內容字（格式易改壞），一律用管理介面。
- 測驗答案會送到前端判分，有心人看得到，定位為教學練習，不用於正式考試。
- 發布後訪客重新整理才看到新內容，已開啟頁面不即時推送。
