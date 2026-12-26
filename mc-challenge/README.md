# Aristo MC Challenge

DSE 生物科選擇題挑戰網頁，題庫來自 Aristo Biology MC Question Bank（中英合共 **5,166** 題；中文 2,583／英文 2,583）。

## 功能

- 以老師現有 Apps Script「DSE BIO MC Challenge」為藍本再加強
- 個人稱呼；主頁儀表板：累計正確率、完成次數、待溫錯題、我的標記
- 過去答錯嘅題目會優先重現；連續答對兩次先會移出「待溫錯題」
- 出題範圍：全部題目／待溫錯題／我的標記／未做過
- 每次題數：5／10／20／30 題（預設 10 題）
- 每題限時 60 秒，亦可關閉計時做練習模式
- 答題時可 ⭐ 標記題目、睇提示、即時對答案、顯示正解／解題
- **5,166 題解題已補齊**：由 DeepSeek API 分批生成、按題目語言檢查（繁體中文／English），以 `explanations.js` 載入；Google Sheet 解題欄如已有內容會優先採用，未逐題人手覆核
- **學校 Google 帳戶登入＋可登入名單＋老師後台白名單**：直接用 `@fss.edu.hk` 學校 Google 帳戶登入（Google Identity Services ID token；只讀取學校電郵、姓名及頭像，不存取 Drive）；**只容許系統「可登入名單」內的電郵登入**（預設已內置 `ksl@fss.edu.hk` 及 23 位學生名單；老師後台每行只需輸入 `電郵,姓名` 例如 `233429@fss.edu.hk,陳歡璽`，亦可只填電郵用 Google 名稱，移除後即不能再登入）。登入時自動使用名單姓名；**學生編號取自電郵地址首六個數字**（例如 `s123456@fss.edu.hk` → `123456`），學生登入後老師後台資料庫會自動顯示其姓名／學生編號／班別（即使未開始答題），學生主頁亦會顯示班別及學生編號；未登出以 localStorage 保持登入。老師後台只限「老師後台白名單」內的電郵進入（預設 `ksl@fss.edu.hk`；白名單老師亦可直接登入並進入後台）；管理員電郵不可移除。Google OAuth Client ID 設定在 `google-config.js`（公開資料，不是密碼）。
- 老師後台的全班統計及逐題作答分佈會自動排除老師白名單帳戶的資料，以及預設「同學」示範資料，只計學生數據。
- **強化學習統計（參考 DSE BIO MC Challenge）**：「我的數據」新增完成比率（全題庫／按冊／按章節；中英版本視為同一題，任何練習或模擬卷答過均計入）、各章節及技巧表現（弱項優先排序，可一鍵開始該範圍最多 10 題）、待溫錯題／已標記題目清單及一鍵重做、最近 24 次分數圖表；並保留原有強項弱項、模擬卷獨立報告、逐題分佈及歷史紀錄。
- 進階篩選：題目語言（中／英／混合）、冊、章節、難度
- 模擬卷模式：自選課題（以章號分，例如第 1 章、第 2 章…）、最多 36 題、36 分鐘、按課題獨立表現報告（與練習分開統計，未作答當 0 分；課題少於 36 題時用該課全部題目）
- 我的數據：累計正確率／題數／用時／測驗次數、強項與弱項（課次／技巧）、統計圖、每次測驗紀錄
- 老師後台（本機示範）：匯入／清除／刪除學生名單、切換學生身份、全班完成情況、分數、用時、逐題作答分佈、重算統計
- 本機最佳分數、錯題回顧、鍵盤快捷鍵（A–D／1–4／H／Enter）
- 手機／平板／電腦響應式版面

## 檔案

- `index.html`：版面
- `styles.css`：樣式
- `app.js`：出題／計時／計分／錯題邏輯
- `data.js`：題庫資料（`window.MC_QUESTIONS`，5,166 題）
- `sheet-config.js`：Google Sheet 即時題庫設定
- `images/`：已抽取嘅題目圖片
- `favicon.svg`：網站圖示

## 本機使用

直接雙擊 `index.html` 即可（因為題庫用 `data.js` 載入，唔受 `file://` CORS 限制）。

或起本機 server：

```powershell
python -m http.server 8765
# 開 http://127.0.0.1:8765/mc-challenge/
```

## GitHub Pages

呢個資料夾會放喺 `ksl-blip/biology-simulators` 的 `mc-challenge/`：

`https://ksl-blip.github.io/biology-simulators/mc-challenge/`

## 快速更新題目內容（Google Sheet 即時同步）

唔想每次改完題目都要改 HTML／重新上載，可以用 Google Sheet 做即時題庫：

1. 將 `Aristo_MC_game_qbank.xlsx` 的「遊戲題庫」分頁上載到 Google Drive，用 Google Sheets 打開。
2. 分享設定：**知道連結的任何人可檢視**。
3. 複製 Google Sheet 網址入面嘅 ID，填去 `sheet-config.js`：
   ```js
   window.MC_SHEET_CONFIG = {
     sheetId: '你的GoogleSheetID',
     sheetName: '遊戲題庫',
     gid: '',
   };
   ```
4. 之後直接喺 Google Sheet 加題／改字／改答案／改解題，網站 Refresh 就會讀最新內容，**唔需要再改網頁或重新上載**。
5. 如果 Google Sheet 暫時連唔到，網站會自動用返 `data.js` 內建題庫，唔會白畫面。

### 快速加新題目

只需在 Google Sheet 加一行，欄名跟「遊戲題庫」分頁（題目ID、語言、冊、章號、題幹、A、B、C、D、正解…）。另外支援圖片 URL 欄，方便新題目唔使改 GitHub：

- `題幹圖片URL`、`選項A圖片URL`、`選項B圖片URL`、`選項C圖片URL`、`選項D圖片URL`
- 或 `圖片連結1`、`圖片連結2`、`圖片URL`（多張用 `;` 分隔）
- 貼 Google Drive 分享連結都得，App 會自動轉做 thumbnail 顯示（記得檔案要「知道連結者可檢視」）
- 新題目可以填 `解題`、`提示`、`題組指示`、`題組資料/表格`；留空都唔會壞。

### 本機 Excel 重新產生（可選）

如果仍然想用 Excel 做離線版本，改完 `Aristo_MC_game_qbank.xlsx` 後重新產生 `data.js` 就可以；在線版建議用上面 Google Sheet 方法。

## 與 Apps Script 版本的分別

- 題庫：GitHub 版用之前產生嘅 `Aristo_MC_game_qbank.xlsx`／「遊戲題庫」分頁（中英雙語 **5,166 題**）；Apps Script 版現時為 539 題 DSE 歷屆題。
- 登入／名單：Apps Script 版用 Google 帳戶、老師名單同步；GitHub 靜態版目前用**本機 localStorage** 儲存多個學生 Profile、稱呼、班別、進度、錯題、標記、測驗紀錄（同一部裝置同一瀏覽器會保留），唔需要登入。
- 老師後台：本機示範可匯入名單、切換學生身份、查看全班統計與逐題分佈；跨裝置／真 Google 登入需要再接雲端資料庫。
- 自選年份模式：由於 Aristo 試算表冇完整 DSE 年份分組，改為**自選課題模式**（以章號分，最多 36 題、36 分鐘；課題少於 36 題時用該課全部題目），統計方式同原版一樣獨立計算。
- 全港答對率：Aristo 試算表呢欄為空，所以暫時未顯示。
- 題目更新：GitHub 版已支援 **Google Sheet 即時同步**，改 Sheet 後 Refresh 即見。

## 圖片狀態

Aristo 題庫有 1,789 題標記「有圖」。已由原檔 PDF 渲染＋自動裁切，批次抽取並經 QA／完整性清理後，再以「同頁上方／上一頁圖形／向量圖群組／下一頁圖形」備用方式補回，最後 11 題以針對性裁切（反應式、棒形圖、照片、窄圖）補齊，現時有 **1,789 題圖片（100%）**（WebP，約 30 MB）放入 `images/`；命名規則係 `ARISTO-<語言>-<題目ID>.webp`（例如 `ARISTO-ZH-BCCMB0070000018.webp`）。當 Google Sheet 嘅 `圖片檔名` 欄空白，App 會自動按呢個命名載入圖片。

QA／完整性檢查曾移除 **114 張**有問題圖片（極端長寬比／過小碎片／文字表格誤判／12 張全白圖／20 張過小碎片）；所有 1,789 題有圖題現已全部附圖，沒有「圖片整理中」缺失題。缺失清單 `Aristo_MC_images_missing.csv` 現時只有表頭（0 題）。自動裁切已包含大部分圖形內文字標籤，但部分跨頁／多圖／選項圖片題仍可能包含少量多餘文字或近似群組圖，可日後人手抽查修正。
