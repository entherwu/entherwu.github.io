# 吳凡舒 Enther Wu — 產品營運 Portfolio

個人作品集網站（靜態 HTML），由 GitHub Pages 發布。

- `index.html`：主站（單頁、hash 路由，含中英切換）
- `dashboard.html`：數據儀表板展示版（模擬數據）
- `whitepaper.html`：白皮書閱讀頁
- `atelier.css`、`atelier.js`、`scrollbars.css`：新版視覺與互動；根目錄的 PNG 為背景圖
- `img/`、`files/`：圖片與履歷 PDF

## 瀏覽追蹤（GA4）

- `analytics.js` 由 `index.html` 與 `whitepaper.html` 載入，評估 ID 為 `G-NJ23MD5XX7`，只在正式網址執行。
- 排除自己：在每個常用的瀏覽器開一次 `https://entherwu.github.io/?me=1`；恢復計入開 `?me=0`。
- 新增案例頁時，要在 `analytics.js` 的 `PAGES` 加上對應的 hash 與名稱，否則會被算成首頁。
- 切換中英文會重新載入頁面，`analytics.js` 會略過那一次自動瀏覽，不重複計算。
