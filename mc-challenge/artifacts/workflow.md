# Aristo MC Challenge — 工作流程紀錄

## 1. 題庫整理
- 來源：`ST0021_Aristo_ALL_MC_extracted`（原始 zip 解壓）
- 解析 DOCX / DOC / PDF 題目與題組，產生：
  - `Aristo_MC_qbank.xlsx`（5,166 題中英，基本題庫）
  - `Aristo_MC_game_qbank.xlsx`（遊戲題庫，含章節、難度、技能、標籤、圖片標記等欄位）
- 現時網站題庫：5,166 題（中文 2,583、英文 2,583）。

## 2. Google Sheet 即時題庫
- 已將 `Aristo_MC_game_qbank.xlsx` 上載至 Google Drive，另存為原生 Google Sheet `Aristo_MC_game_qbank`。
- 分享權限：知道連結的任何人（檢視者）。
- Google Sheet ID：`1fErWvEl7emfNQZ-ov77qMI32xkW-W-xQZCmI1mgEGVw`
- App 用 `gviz/tq` JSONP 讀取「遊戲題庫」分頁；失敗時 fallback 到內建 `data.js`。

## 3. 圖片抽取
- 來源 PDF：
  - 較新 DOCX 已有 PDF：`ST0021_Aristo_ALL_MC_extracted/.../*.pdf`
  - 舊 DOC 先轉 DOCX，再用 LibreOffice 轉 PDF：`.tmp/aristo_pdf_full/...`
- 每題以 PyMuPDF 找 `|!|題目ID|!|` 位置及選項 A 位置，取圖形區域（image rects + 附近 drawings + 圖內文字標籤），以 150 dpi 裁切。
- 難題處理：
  - 選項圖片／多圖：聯集同一題 block 內圖片
  - 跨頁或同頁上方群組圖：用上一頁最後一組圖形或同頁上方圖形補回
  - 圖片題少於 36 題：模擬卷用全部題目，滿分按實際題數

## 4. QA／完整性清理
- 第一輪 QA 移除：全白圖、極小碎片、長寬比異常、文字表格誤判。
- 第二輪完整性檢查：逐張 PIL 驗證可讀取、非空白、尺寸合理、檔名對應 manifest；移除 12 張全白及 20 張過小碎片。
- 後備補回 97 題，第二輪以同頁上方／上一頁／向量圖群組再補回 101 題；最後 11 題以針對性裁切（同頁窄圖、下一頁圖形、反應式、棒形圖、照片）補齊，共 **1,789／1,789（100%）**。
- 缺失清單 `Aristo_MC_images_missing.csv` 現時只有表頭（0 題）。

## 5. App 與部署
- Repo：`ksl-blip/biology-simulators`，資料夾：`mc-challenge/`
- 公開網址：https://ksl-blip.github.io/biology-simulators/mc-challenge/
- 功能：
  - 練習模式（5/10/20/30 題、每題 60 秒、錯題優先重現、連續答對兩次清除、⭐ 標記）
  - 進階篩選（中／英／混合、冊、章節、難度）
  - 我的數據（正確率、強弱項、統計圖、測驗紀錄）
  - 自選課題模擬卷（章號 1–43，最多 36 題、36 分鐘，獨立報告）
  - 老師後台（本機示範：名單匯入、切換身份、全班統計、逐題作答分佈）
- PR 紀錄：#31–#38（詳見 GitHub repo）。

## 6. 待辦
- 人手抽查少量自動裁切圖片（可能包含多餘文字或近似群組圖）
- 人手抽查 AI 生成解題（未逐題覆核）
- 跨裝置 Google 登入／老師後台（需要雲端後端）

## 7. 解題生成
- 以 DeepSeek API（`deepseek-chat`）分批生成 5,166 題解題（每批 12 題，JSON 物件回應）。
- 先以現有 32 題樣本為基礎，其餘 5,134 題生成；再針對語言不一致（EN 含中文／ZH 非中文）的 1,085 題重新生成，全部通過語言檢查。
- 產物：`explanations.js`（App 載入用）及 `artifacts/explanations.json`（下載用）；App 只會在 Google Sheet 解題欄空白時套用，Sheet 有內容時優先採用 Sheet。

## 8. 學生登入
- 首次使用會顯示全螢幕登入閘門；以學校 Google 帳戶（`@fss.edu.hk`）直接登入（Google Identity Services ID token），只讀取電郵、姓名及頭像，不要求 Drive 權限。
- 登入時驗證 Google ID token 的 issuer、audience、`email_verified`、`hd` 及 `@fss.edu.hk` 電郵；非學校帳戶被拒。由 Google 個人檔案自動抽取中文姓名（CJK）及 English Name；reload 後以 localStorage session 保持登入，登出後再按 Google 登入。
- 只容許系統「可登入名單」（`aristo_mc_login_allowlist_v1`）內的電郵登入；預設已內置 `ksl@fss.edu.hk` 及 23 位學生名單（舊瀏覽器首次載入會自動合併一次，之後移除不會再自動加回）；老師後台每行只需輸入 `電郵,姓名`（例如 `233429@fss.edu.hk,陳歡璽`），亦可只填電郵用 Google 名稱，登入時優先採用名單姓名。
- 學生首次 Google 登入後即建立對應 profile 並套用名單班別，老師後台「全班完成情況」會自動顯示學生姓名（即使未開始答題）；老師後台白名單成員自動容許登入。
- 學生編號由電郵地址首六個數字擷取（例如 `s123456@fss.edu.hk` → `123456`）；老師後台全班表新增「學生編號」欄，學生主頁亦顯示班別及學生編號。可登入名單 chip 亦會顯示學號方便核對。
- 老師後台另設白名單（`aristo_mc_teacher_whitelist_v1`），預設只有 `ksl@fss.edu.hk`（管理員電郵不可移除）；只有白名單內電郵見到及進入老師後台。
- 白名單老師可在老師後台一次過新增／逐個移除可進入後台的電郵（只接受 `@fss.edu.hk`）。
- 老師後台的全班完成情況及逐題作答分佈只計學生：自動排除老師白名單帳戶（按帳戶中文姓名對應 profile）及預設「同學」示範 profile。
- 登記後以 `aristo_mc_accounts_v1`／`aristo_mc_session_v1` 存入瀏覽器 localStorage；未登出時重載頁面毋須再登入。
- 登出會清除 session（保留已登記帳戶）；再按 Google 登入即可；每個帳戶對應自己的進度 profile。
- 設定：`google-config.js` 的 `MC_GOOGLE_CLIENT_ID` 使用 GitHub Pages 已授權的公開 OAuth Client ID；可日後換成專用 client。限制：session、可登入名單及老師白名單只存於該裝置瀏覽器，不跨裝置同步。

## 9. 學習統計補強（參考 DSE BIO MC Challenge Apps Script 版）
- 完成比率：全題庫／按冊／按章節；中英版本以題目 ID 後綴視為同一題（共 2,589 題組）；練習或模擬卷答過均計入。
- 各章節表現：全部 43 章，按正確率由弱至強排序（未做過排後），顯示作答次數、正確率及完成率；每張卡可一鍵練習該章節最多 10 題（使用目前語言篩選）。
- 各技巧表現：全部技巧（正規化中英名稱），按正確率排序，可一鍵練習最多 10 題。
- 待溫錯題／我的標記：列出題號、章節、題幹及錯誤次數／標記，提供一鍵重做（最多 10 題）。
- 最近分數：最近 24 次測驗分數柱狀圖（練習及模擬卷），配每次測驗紀錄。
- 未能直接照搬：參考版的「全港答對率」及 DSE 年份模式；Aristo 題庫 `cityAccuracy` 全空、`year` 只代表來源版本（2021/2022/2024），並非 DSE 考試年份。

## 10. 圖片選項題與題目編號
- 偵測選項為圖片佔位（`[圖片選項]`、`[圖片] [圖片]`、空白、單字母 A–D）的題目（共 123 題）；選項按鈕只顯示 A／B／C／D，不顯示佔位文字，題目圖片照常顯示。
- 重新抽取該 123 題原檔完整題目區塊：裁切範圍由題幹圖形／選項 A 開始至選項 D 圖形或文字結尾，包含 P/Q 表頭、A–D 選項表格、選項曲線圖／裝置圖／反應式等，修正舊圖只含題幹圖而漏選項內容。
- 跨頁處理：18 題題目區塊延伸至下一頁（例如選項 D 在下一頁）；逐頁裁切同一水平範圍後垂直拼接（加 16px 白邊），確保 A–D 全部選項完整。
- 分圖處理：123 題選項圖作為主圖；有獨立題幹圖／題組圖的 40 題另存 `ARISTO-<LANG>-<QID>-stem.webp`（同一頁題幹圖 31 題、題組共用圖 9 題，包括跨頁／前頁共用圖），由 `image-option-sets.js` 設定顯示順序（先 stem 後 options），App 以垂直方式顯示兩張圖。其餘 83 題本身只有一幅選項圖，維持單圖。
- 全題庫圖片審核：核對 1,789 題有圖題及全部題目，補回 35 題圖片在下一頁／跨頁的圖，以及 7 題沒有標記 `有圖` 但題幹引用「上圖／圖中」的共用圖（例如 BCCMB0120000078、BCCMB0120000065、BCEMB0200200043）；有兩幅圖的題目以 `image-option-sets.js` 清單順序顯示。
- 舊版 `.doc` 重抽：LibreOffice 轉 PDF 遺漏部分 WMF 曲線／圖形，改用 WPS COM 轉換全部 61 份舊版 MC `.doc` 為 PDF，再以同一圖片抽取流程重抽 1,144 題（包括圖表、裝置、食物網、譜系圖），並更新 `image_option_sets` 顯示清單；4 題實際無圖的題目由 `MC_HIDE_IMAGE` 隱藏。
- 兩張圖題目補漏／拆分：再核對全部有圖題，補回 11 題漏第二幅圖／錯圖，並把 8 題原本合併成一張的兩幅圖拆開顯示；顯示清單現時 97 題有兩張圖（總圖片清單 1,328 題）。
- 正解／你揀／錯題回顧／模擬卷回顧只顯示字母；混合題只隱藏圖片佔位選項，其餘文字選項保留。
- 每題題目上方顯示「題目編號：<ID>」可選取複製；錯題回顧及待溫／標記清單亦顯示同一 ID。
