/*
  即時題庫設定（Google Sheet）
  ------------------------------------------------------------
  想做到「喺 Google Sheet 改題目 → 網站 Refresh 即見」：
  1. 將題庫上載／匯入 Google Drive，用 Google Sheets 打開；
  2. 分享設定為「知道連結的任何人可檢視」；
  3. 將下面 sheetId 填上 Google Sheet 網址入面嘅 ID
     （例如 https://docs.google.com/spreadsheets/d/【這段ID】/edit）；
  4. Commit / 上載一次，之後改 Google Sheet 內容就唔需要再改網頁。

  唔填 sheetId 或者 Google Sheet 讀取失敗時，網站會自動用返
  data.js 內建題庫（5,166 題），唔會白畫面。

  欄位：直接用 Aristo_MC_game_qbank.xlsx「遊戲題庫」分頁嘅欄名即可；
  另外支援即時圖片 URL 欄：
    題幹圖片URL、選項A圖片URL、選項B圖片URL、選項C圖片URL、選項D圖片URL、
    或者 圖片連結1／圖片連結2／圖片URL（多張用 ; 分隔）
*/
window.MC_SHEET_CONFIG = {
  sheetId: '1fErWvEl7emfNQZ-ov77qMI32xkW-W-xQZCmI1mgEGVw',
  sheetName: '遊戲題庫',
  gid: '',
};
