// 上線前檢查：用詞、斜線格式、中英文同步、跑版
// 執行：cd checks && npm install && npm run check
// 規則都在 rules.json，改規則不用動這支程式
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.SITE_ROOT || path.join(HERE, '..'));
const OUT = path.join(HERE, 'out');
const RULES = JSON.parse(fs.readFileSync(path.join(HERE, 'rules.json'), 'utf8'));
const GROUPS = ['用詞', '斜線格式', '中英文同步', '跑版'];
const CJK = /[\u3000-\u9fff\uff00-\uffef]/;

const found = new Map();
function report(group, text, why, where) {
  const key = [group, text, why].join('\n');
  if (!found.has(key)) found.set(key, { group, text, why, where: new Set() });
  found.get(key).where.add(where);
}

/* ---------- 1. 用詞 ---------- */
function checkTerms(text, where) {
  for (const r of RULES['用詞']) {
    const m = text.match(new RegExp(r['找']));
    if (m) report('用詞', around(text, m.index, m[0].length), r['說明'], where);
  }
}

/* ---------- 2. 斜線格式 ---------- */
function checkSlashes(text, where) {
  const full = text.indexOf('／');
  if (full >= 0) report('斜線格式', around(text, full, 1), '全形斜線請改半形「/」，前後加空格', where);
  // 網址與路徑不算
  const t = text.replace(/https?:\/\/\S+/g, (s) => ' '.repeat(s.length)).replace(/(^|[\s(（])\/[\w-][^\s)）]*/g, (s) => ' '.repeat(s.length));
  for (const m of t.matchAll(/\//g)) {
    const a = t[m.index - 1] ?? ' ', b = t[m.index + 1] ?? ' ';
    if (/\d/.test(a) && /\d/.test(b)) continue; // 日期
    if (!/\s/.test(a) || !/\s/.test(b)) report('斜線格式', around(text, m.index, 1), '斜線前後要各留一個空格', where);
  }
}

/* ---------- 3. 中英文同步 ---------- */
function numbers(text, units) {
  const re = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${Object.keys(units).join('|')})?`, 'g');
  return [...text.matchAll(re)].map((m) => +(parseFloat(m[1].replace(/,/g, '')) * (units[m[2]] ?? 1)).toFixed(3));
}
function checkPair(zh, en) {
  const where = '中英對照表';
  // 「10 月」在英文會寫成 October；「82 折」在英文是 18% off
  const src = zh.replace(/\d+\s*月/g, '').replace(/(\d\d)\s*折/g, (_, n) => 100 - n + ' ');
  const have = new Set(numbers(en, { 'K\\b': 1, 'k\\b': 1, 'M\\b': 1 }).concat(numbers(en.replace(/(\d)\s*[Kk]\b/g, '$1千').replace(/(\d)\s*(M\b|million\b)/g, '$1百萬'), { '百萬': 1e6, '千': 1e3 })));
  const miss = numbers(src, { '萬': 1e4, '億': 1e8 }).filter((n) => n >= 10 && !have.has(n));
  if (miss.length) report('中英文同步', short(zh), `中文的數字 ${miss.join('、')} 在英文裡找不到：「${short(en)}」`, where);
  if (RULES['中英名稱例外'].some((s) => zh.startsWith(s))) return;
  for (const [name, want] of Object.entries(RULES['中英名稱']))
    if (new RegExp(name).test(zh) && !en.toLowerCase().includes(want.toLowerCase()))
      report('中英文同步', short(zh), `英文應使用固定名稱「${want}」：「${short(en)}」`, where);
}

/* ---------- 在瀏覽器裡執行 ---------- */
// 取出頁面上所有文字，包含目前沒顯示的頁面與圖片說明
function readTexts(visibleOnly) {
  const out = [];
  const place = (e) => e.closest('.view')?.id.replace('v-', '#') ?? '共用區塊';
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode()); ) {
    const e = n.nodeType === 1 ? n : n.parentElement;
    if (e.closest('script,style,noscript') || (visibleOnly && !e.checkVisibility({ visibilityProperty: true }))) continue;
    if (n.nodeType === 3) { if (n.nodeValue.trim()) out.push([n.nodeValue.trim(), place(e)]); continue; }
    for (const a of ['alt', 'aria-label', 'title', 'placeholder', 'data-l'])
      if (e.getAttribute(a)) out.push([e.getAttribute(a).trim(), place(e)]);
  }
  return out;
}
// 選單、個人簡介裡的捷徑，都要和各段大標一致
function readNav() {
  const clean = (s) => s.replace(/\s+/g, '');
  return [...document.querySelectorAll('#v-home h2[data-title]')].flatMap((h) => {
    const id = h.closest('[id]').id, en = document.documentElement.lang === 'en';
    const title = en ? h.dataset.title : h.textContent;
    const links = [...document.querySelectorAll(`nav.main a[href="#${id}"], #home-profile .hero-cta a[href="#${id}"]`)];
    if (!links.some((a) => a.closest('nav'))) return [{ title, label: '（選單沒有這一段）' }];
    return links.flatMap((a) => {
      const full = a.querySelector('.nl-d') ?? a, brief = a.querySelector('.nl-m');
      const bad = [];
      if (clean(full.textContent) !== clean(title)) bad.push({ title, label: full.textContent.trim() });
      if (brief && !clean(title).includes(clean(brief.textContent))) bad.push({ title, label: brief.textContent.trim() });
      return bad;
    });
  });
}
function readLayout() {
  const vw = document.documentElement.clientWidth, bad = [], seen = new Set();
  const add = (e, text, why) => { if (seen.has(e)) return; seen.add(e); e.setAttribute('data-check-bad', ''); bad.push({ text: text.trim().replace(/\s+/g, ' '), why }); };
  const wide = document.scrollingElement.scrollWidth - vw;
  if (wide > 1) bad.push({ text: '整頁', why: `內容比螢幕寬 ${wide}px，會出現左右捲動` });
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode()); ) {
    const e = n.parentElement;
    if (!n.nodeValue.trim() || e.closest('script,style,[aria-hidden="true"],[inert]') || !e.checkVisibility({ visibilityProperty: true })) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    const b = r.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    let skip = false, cut = '';
    for (let p = e; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p), c = p.getBoundingClientRect();
      if (/auto|scroll/.test(s.overflowX) && p.scrollWidth > p.clientWidth) { skip = true; break; }
      if (c.width <= 2 || c.height <= 2) { skip = true; break; } // 只給螢幕報讀器的文字
      if (s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none') { skip = true; break; } // 刻意用「…」收尾
      if (/hidden|clip/.test(s.overflowX) && (b.right > c.right + 2 || b.left < c.left - 2)) cut = '左右';
      if (/hidden|clip/.test(s.overflowY) && (b.bottom > c.bottom + 4 || b.top < c.top - 4)) cut ||= '上下';
      if (s.position === 'fixed') break;
    }
    if (skip) continue;
    if (b.right > vw + 1 || b.left < -1) add(e, n.nodeValue, '文字超出螢幕');
    else if (cut) add(e, n.nodeValue, `文字的${cut}被切掉`);
  }
  for (const e of document.querySelectorAll('img:not([alt=""]),table,iframe,button')) {
    if (!e.checkVisibility({ visibilityProperty: true }) || e.closest('[aria-hidden="true"],[inert]')) continue;
    const b = e.getBoundingClientRect();
    if (b.right <= vw + 1 && b.left >= -1) continue;
    let p = e.parentElement;
    while (p && !(/auto|scroll/.test(getComputedStyle(p).overflowX) && p !== document.body && p !== document.documentElement)) p = p.parentElement;
    if (!p) add(e, e.alt || e.title || e.textContent.slice(0, 40) || e.tagName, '圖片、表格或按鈕超出螢幕');
  }
  for (const i of document.images)
    if (i.checkVisibility() && i.complete && !i.naturalWidth) add(i, i.alt || i.src, '圖片沒有顯示');
  return bad;
}

/* ---------- 小工具 ---------- */
const short = (s, n = 60) => (s.length > n ? s.slice(0, n) + '…' : s);
function around(s, i, len) {
  const a = Math.max(0, i - 14), b = Math.min(s.length, i + len + 14);
  return (a ? '…' : '') + s.slice(a, b) + (b < s.length ? '…' : '');
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((q, r) => {
  const file = path.join(ROOT, path.normalize('/' + decodeURIComponent(q.url.split('?')[0])).replace(/\/$/, '/index.html'));
  fs.readFile(file, (err, body) => { r.writeHead(err ? 404 : 200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }); r.end(body); });
});

/* ---------- 開始檢查 ---------- */
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome' });
fs.rmSync(OUT, { recursive: true, force: true });
const noEnglish = RULES['沒有英文版的頁面'];
let screens = 0;

async function open(lang, width, file = '') {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript((l) => { try { localStorage.setItem('ew-lang', l); } catch {} }, lang);
  const page = await ctx.newPage();
  const where = file || '網站';
  page.on('pageerror', (e) => report('跑版', short(e.message, 120), '網頁程式出錯', where));
  page.on('response', (r) => r.status() >= 400 && r.url().startsWith(BASE) && report('跑版', decodeURI(r.url().slice(BASE.length)), '檔案不存在，圖片或功能會壞掉', where));
  await page.goto(BASE + file, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  return page;
}
// 英文版畫面上看得到的中文（只給中文版用的隱藏短句不算）
const keep = [...RULES['英文版可保留的中文']].sort((a, b) => b.length - a.length);
async function checkLeftover(page) {
  for (const [text, place] of await page.evaluate(readTexts, true))
    if (CJK.test(keep.reduce((t, k) => t.replaceAll(k, ''), text))) report('中英文同步', short(text), '英文版還是中文，對照表缺這一句', place);
}
async function layout(page, lang, width, name) {
  await page.evaluate(async () => {
    const imgs = [...document.images].filter((i) => i.checkVisibility());
    imgs.forEach((i) => (i.loading = 'eager'));
    await Promise.race([Promise.all(imgs.map((i) => i.decode().catch(() => {}))), new Promise((ok) => setTimeout(ok, 5000))]);
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  });
  screens++;
  if (lang === 'en') await checkLeftover(page);
  const bad = await page.evaluate(readLayout);
  for (const b of bad) report('跑版', short(b.text), b.why, `${name}（${lang === 'en' ? '英文' : '中文'}，寬 ${width}）`);
  if (bad.length) {
    fs.mkdirSync(OUT, { recursive: true });
    await page.addStyleTag({ content: '[data-check-bad]{outline:3px solid red!important}' });
    await page.screenshot({ path: path.join(OUT, `${name.replace(/\W/g, '')}-${lang}-${width}.png`), fullPage: true });
  }
}

try {
  // 文字類檢查：每種語言讀一次就夠
  for (const file of ['', ...noEnglish]) {
    const page = await open('zh', 1440, file);
    for (const [text, place] of await page.evaluate(readTexts)) {
      const where = file || place;
      checkTerms(text, where);
      checkSlashes(text, where);
    }
    if (!file) {
      for (const n of await page.evaluate(readNav)) report('用詞', `選單「${n.label}」`, `和大標「${n.title}」不一致`, '首頁中文選單');
      const dict = JSON.parse(await page.evaluate(() => document.getElementById('i18n-data').textContent));
      for (const [zh, en] of Object.entries(dict)) checkPair(zh, en);
    }
    await page.context().close();
  }
  const en = await open('en', 1440);
  for (const n of await en.evaluate(readNav)) report('用詞', `選單「${n.label}」`, `和大標「${n.title}」不一致`, '首頁英文選單');
  const routes = await en.evaluate(() => [...document.querySelectorAll('.view')].map((v) => '#' + v.id.replace('v-', '')));
  await en.context().close();

  // 各種寬度同時檢查，節省時間
  await Promise.all(RULES['檢查寬度'].map(async (width) => {
    for (const lang of ['zh', 'en']) {
      const page = await open(lang, width);
      for (const r of routes) {
        await page.evaluate((h) => { location.hash = h; }, r);
        await page.waitForFunction((v) => document.getElementById(v).classList.contains('on'), 'v-' + r.slice(1));
        await layout(page, lang, width, r);
      }
      await page.context().close();
    }
    for (const file of noEnglish) {
      const page = await open('zh', width, file);
      await layout(page, 'zh', width, file);
      await page.context().close();
    }
  }));
} finally {
  await browser.close();
  server.close();
}

/* ---------- 結果 ---------- */
const known = RULES['已知問題'], usedKnown = new Set();
const items = [...found.values()].map((f) => {
  const k = known.find((s) => f.text === s);
  if (k) usedKnown.add(k);
  return { ...f, known: !!k };
});
const block = items.filter((i) => !i.known);
const lines = [`# 上線前檢查：${block.length ? `${block.length} 個問題要處理` : '通過'}`, ''];
for (const g of GROUPS) {
  const own = items.filter((i) => i.group === g), n = own.filter((i) => !i.known).length;
  lines.push(`## ${n ? '❌' : '✅'} ${g}${n ? `（${n}）` : ''}`);
  for (const i of own) {
    const w = [...i.where];
    lines.push(`- ${i.known ? '（已知，不擋）' : ''}\`${i.text.replace(/[`\n]/g, ' ')}\`：${i.why}。位置：${w.slice(0, 4).join('、')}${w.length > 4 ? ` 等 ${w.length} 處` : ''}`);
  }
  lines.push('');
}
for (const k of known) if (!usedKnown.has(k)) lines.push(`- 「${k}」已經修好，可以從 rules.json 的「已知問題」移除`);
lines.push(`共檢查 ${screens} 個畫面。`);
console.log(lines.join('\n'));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
process.exitCode = block.length ? 1 : 0;
