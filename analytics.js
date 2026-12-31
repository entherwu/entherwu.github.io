/* GA4 瀏覽追蹤（說明見 README）
   - 只在正式網址 entherwu.github.io 執行
   - 開過 /?me=1 的瀏覽器不計入；/?me=0 可恢復計入
   - 每個案例（hash 路由）算一次獨立瀏覽；首頁段落錨點 #home-* 都算首頁 */
(function () {
  var ID = 'G-NJ23MD5XX7';
  if (location.hostname !== 'entherwu.github.io' || window.top !== window) return;

  var KEY = 'ew-no-track';
  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }

  var q = new URLSearchParams(location.search), me = q.get('me');
  if (me === '1' || me === '0') {
    var ok = true;
    try { me === '1' ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch (e) { ok = false; }
    q.delete('me');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    toast(!ok ? '無法儲存設定，這個瀏覽器仍會被計入（可能是無痕模式）'
      : me === '1' ? '已設定：這個瀏覽器之後的瀏覽不會被計入' : '已恢復：這個瀏覽器之後的瀏覽會被計入');
  }
  if (get(KEY) === '1') return;

  function toast(t) {
    function add() {
      var d = document.createElement('div');
      d.setAttribute('role', 'status');
      d.textContent = t;
      d.style.cssText = 'position:fixed;left:50%;bottom:32px;transform:translateX(-50%);z-index:9999;max-width:calc(100vw - 32px);box-sizing:border-box;padding:14px 22px;border-radius:12px;background:#6155F5;color:#fff;font-size:15px;line-height:1.5;box-shadow:0 8px 30px rgba(0,0,0,.35)';
      document.body.appendChild(d);
      setTimeout(function () { d.remove(); }, 8000);
    }
    document.body ? add() : document.addEventListener('DOMContentLoaded', add);
  }

  /* 固定用中文名稱，英文版的瀏覽也會合併在同一列 */
  var PAGES = {
    taskergo: '案例 01 TaskerGo',
    subscription: '案例 02 訂閱制',
    data: '案例 03 數據基礎建設',
    matching: '案例 04 媒合效率',
    strategy: '案例 05 企業服務專區',
    research: '案例 06 產業白皮書',
    payment: '案例 07 第三方金流',
    chickpt: '案例 08 小雞上工',
    bear: '案例 09 518 熊班',
    cv: '履歷'
  };
  var isPaper = /\/whitepaper\.html$/.test(location.pathname);

  function current(first) {
    /* utm 參數只放在第一次瀏覽，供 GA4 判斷來源 */
    var base = location.origin + '/', qs = first ? location.search : '';
    if (isPaper) return { url: base + 'whitepaper.html' + qs, title: '白皮書全文' };
    var h = location.hash.slice(1);
    if (h === 'design') h = 'chickpt'; /* 舊連結 #design 會轉到小雞上工，這裡先算成同一頁 */
    var known = Object.prototype.hasOwnProperty.call(PAGES, h);
    return { url: base + (known ? h : '') + qs, title: known ? PAGES[h] : '首頁' };
  }

  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }
  window.gtag = window.gtag || gtag;

  var page = current(true);

  /* 這個 GA4 資源開啟了「忽略重複的網頁設定」，config 的參數（含 send_page_view:false）不會生效，
     載入時一定會自動送出一次 page_view，標題直接讀 document.title。
     所以第一次瀏覽交給 GA4 自動送，這裡只讓它讀到案例名稱；瀏覽器分頁上的標題不受影響。 */
  var td = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
  Object.defineProperty(document, 'title', {
    configurable: true,
    get: function () { return page.title; },
    set: function (v) { td.set.call(document, v); }
  });

  /* 切換中英文會重新載入同一頁，不應多算一次瀏覽：
     切換前留下記號，載入後先暫停送出，等 GA4 自動的那次 page_view 過去再恢復。 */
  var LANG = 'ew-lang-switch', off = 'ga-disable-' + ID, switched = false;
  try { switched = sessionStorage.getItem(LANG) === '1'; sessionStorage.removeItem(LANG); } catch (e) {}
  if (switched) window[off] = true;
  function resume() { window[off] = false; }

  gtag('js', new Date());
  gtag('set', { page_location: page.url, page_title: page.title });
  gtag('config', ID);

  window.addEventListener('hashchange', function () {
    var next = current(false);
    if (next.title === page.title) return;
    resume();
    var from = page.url;
    gtag('event', 'user_engagement'); /* 先結算停留時間，才會記在離開的那一頁 */
    page = next;
    gtag('set', { page_location: next.url, page_title: next.title, page_referrer: from });
    gtag('event', 'page_view');
  });

  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('a,button');
    if (!t) return;
    if (t.matches('.lang-sw')) { try { sessionStorage.setItem(LANG, '1'); } catch (x) {} return; }
    /* 下載履歷由 GA4 內建的 file_download 事件記錄 */
    if (t.id === 'cvBrowserPrint') gtag('event', 'resume_print');
    else if (t.matches('.wp-open,.wp-full')) gtag('event', 'whitepaper_open');
  }, true);

  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
  if (switched) s.onload = s.onerror = function () { setTimeout(resume, 1000); };
  document.head.appendChild(s);
})();
