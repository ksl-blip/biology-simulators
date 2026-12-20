# Aristo MC Challenge

DSE 生物科選擇題挑戰網頁，題庫來自 Aristo Biology MC Question Bank（中英合共 **5,166** 題；中文 2,583／英文 2,583）。

## 功能

- 題目語言：中文／English／中英混合
- 按冊、章節、難度（易／中／難）篩選
- 題數：10／20／30／50／100／全部符合
- 計時模式：易 30 秒、中 45 秒、難 60 秒（可關閉變練習模式）
- 隨機出題、即時對答案、顯示正解、提示、解題（如有）
- 錯題自動儲存，可「錯題重練」
- 本機最佳分數、鍵盤快捷鍵（A–D／1–4／H／Enter）
- 手機／平板／電腦響應式版面

## 檔案

- `index.html`：版面
- `styles.css`：樣式
- `app.js`：出題／計時／計分／錯題邏輯
- `data.js`：題庫資料（`window.MC_QUESTIONS`，5,166 題）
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

## 圖片狀態

Aristo 題庫有 1,789 題標記「有圖」；現時已附圖嘅係先前抽取嘅樣本題（12 題有實際圖片檔，另有部分題目有解題樣本）。其餘圖片題在 App 會顯示「圖片整理中」，並提供「略過此題」按鈕；下一階段會批次由原檔 PDF／DOCX 渲染裁切補齊全部圖片。
