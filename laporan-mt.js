(() => {
'use strict';
if (window.__LaporanMT) { window.__LaporanMT(); return; }
if (!/(^|\.)(elnusagps|petrofingps)\.com$/i.test(location.hostname)) {
  alert('Laporan MT hanya berjalan di elnusagps.com / petrofingps.com.');
  return;
}
const VERSION = 'v1.14';
const plateKey = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); /* B 9084 SFW = B9084SFW = B-9084-SFW */
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const isVisible = (el) => {
  if (!el || !el.isConnected) return false;
  const s = getComputedStyle(el);
  if (s.display === 'none' || s.visibility === 'hidden') return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LATLNG_RE = /(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/;
const PLATE_RE = /^[A-Z]{1,2}\s?\d{1,4}\s?[A-Z]{1,3}$/;

/* Cari elemen terkecil yang terlihat dan teksnya persis sama */
/* Cepat: telusuri text node saja (tidak membaca textContent tiap div besar, yang bisa membuat halaman macet) */
const byText = (re, root = document) => {
  const start = root === document ? document.body : root;
  if (!start) return null;
  const tw = document.createTreeWalker(start, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = tw.nextNode())) {
    const v = n.nodeValue;
    if (!v || v.length > 200 || !re.test(clean(v))) continue;
    const el = n.parentElement;
    if (el && (!box || !box.contains(el)) && isVisible(el)) return el;
  }
  /* cadangan: teks terpecah di beberapa node, cek elemen kecil saja */
  const els = start.querySelectorAll('a, button, span, label, td, p');
  for (let i = 0; i < els.length; i++) {
    const e = els[i];
    if (e.childElementCount > 3) continue;
    const t = e.textContent;
    if (t.length < 200 && re.test(clean(t)) && (!box || !box.contains(e)) && isVisible(e)) return e;
  }
  return null;
};

/* Panel detail kendaraan = kontainer terkecil yang memuat "See on GoogleMaps" dan "Latest Update" */
function findPanel() {
  const gm = byText(/^See on Google ?Maps$/i);
  if (!gm) return null;
  let el = gm;
  while (el && el !== document.body) {
    const t = el.textContent || '';
    if (/Latest Update/i.test(t) && /Track Replay|Last Position/i.test(t)) return el;
    el = el.parentElement;
  }
  return gm.closest('div');
}

function readLatLng(panel) {
  const links = $$('a', panel);
  for (const a of links) {
    const m = LATLNG_RE.exec(decodeURIComponent(a.getAttribute('href') || '')) || LATLNG_RE.exec(clean(a.textContent));
    if (m) return `${m[1]}, ${m[2]}`;
  }
  const m = LATLNG_RE.exec(clean(panel.textContent));
  return m ? `${m[1]}, ${m[2]}` : '';
}

function readPlate(panel) {
  const el = $$('*', panel).find((e) => e.children.length === 0 && PLATE_RE.test(clean(e.textContent).toUpperCase()) && isVisible(e));
  return el ? clean(el.textContent).toUpperCase() : '';
}

function readLatest(panel) {
  const lab = byText(/^Latest Update\s*:?$/i, panel);
  const row = lab && lab.parentElement;
  const v = clean((row ? row.innerText || row.textContent : '').replace(/^\s*Latest Update\s*:?/i, ''));
  if (v && v.length < 60) return v;
  const m = /Latest Update\s*:?\s*(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}[ ,]+\d{2}:\d{2}(?::\d{2})?)/i.exec(clean(panel.textContent));
  return m ? m[1] : '';
}

/* ===== Live Streaming (CCTV): modal "Live Streaming" + notifikasi "device offline" ===== */
function findLive() {
  /* coba semua teks "Live Streaming" / "Call Cabin" / "- Cam 1" yang terlihat (menu samping juga bisa bertuliskan Live Streaming) */
  if (!document.body) return null;
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seeds = []; let n;
  while ((n = tw.nextNode())) {
    const v = clean(n.nodeValue);
    if (!v || v.length > 80 || !/^live\s*streaming$|call\s*cabin|-\s*cam\s*\d/i.test(v)) continue;
    const el = n.parentElement;
    if (el && (!box || !box.contains(el)) && isVisible(el)) seeds.push(el);
  }
  let best = null;
  for (const s of seeds) {
    let el = s;
    while (el && el !== document.body) {
      const t = el.textContent || '';
      const r = el.getBoundingClientRect();
      if (/cam\s*\d/i.test(t) && /call\s*cabin|live\s*streaming/i.test(t) && r.width > 250 && r.height > 200 && r.width < innerWidth * 0.98) {
        if (!best || r.width * r.height < best.r.width * best.r.height) best = { el, r };
        break;
      }
      el = el.parentElement;
    }
  }
  return best ? best.el : null;
}
function livePlate(live) {
  const m = /CALL CABIN\s*([A-Z]{1,2}\s?\d{1,4}\s?[A-Z]{1,3})\b/i.exec(clean(live && live.textContent));
  if (m) return clean(m[1]).toUpperCase();
  const c = /([A-Z]{1,2}\s?\d{1,4}\s?[A-Z]{1,3})\s*-\s*Cam\s*\d/i.exec(clean(live && live.textContent));
  return c ? clean(c[1]).toUpperCase() : '';
}
function offlineToasts() {
  const out = [];
  if (!document.body) return out;
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = tw.nextNode()) && out.length < 40) {
    if (!/device offline/i.test(n.nodeValue || '')) continue;
    const el = n.parentElement;
    if (!el || (box && box.contains(el)) || !isVisible(el)) continue;
    const card = el.parentElement && el.parentElement.getBoundingClientRect().width < 500 ? el.parentElement : el;
    out.push(card);
  }
  return out;
}
/* area screenshot CCTV: modal Live Streaming + notifikasi device offline di sampingnya */
function liveRect() {
  const live = findLive();
  if (!live) return null;
  const r = live.getBoundingClientRect();
  const u = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  offlineToasts().forEach((e) => { const b = e.getBoundingClientRect(); u.left = Math.min(u.left, b.left); u.top = Math.min(u.top, b.top); u.right = Math.max(u.right, b.right); u.bottom = Math.max(u.bottom, b.bottom); });
  const pad = 6;
  return { left: Math.max(0, u.left - pad), top: Math.max(0, u.top - pad), right: Math.min(innerWidth, u.right + pad), bottom: Math.min(innerHeight, u.bottom + pad) };
}

/* Alamat: cache per titik (dibulatkan ~10 m), klik Show Address sedini mungkin, selesai begitu teks muncul */
const ADDR_KEY = 'laporanMT:addr:v1';
const addrKey = (ll) => { const m = LATLNG_RE.exec(ll || ''); return m ? (+m[1]).toFixed(4) + ',' + (+m[2]).toFixed(4) : ''; };
function addrCacheGet(ll) { try { return (JSON.parse(sessionStorage.getItem(ADDR_KEY) || '{}'))[addrKey(ll)] || ''; } catch (e) { return ''; } }
function addrCachePut(ll, v) {
  const k = addrKey(ll); if (!k || !v) return;
  try { const c = JSON.parse(sessionStorage.getItem(ADDR_KEY) || '{}'); c[k] = v; const ks = Object.keys(c); ks.slice(0, Math.max(0, ks.length - 200)).forEach((x) => delete c[x]); sessionStorage.setItem(ADDR_KEY, JSON.stringify(c)); } catch (e) {}
}
function readAddress(panel, ll) {
  const cached = addrCacheGet(ll);
  if (cached) return Promise.resolve(cached);
  const findLabel = () => byText(/^Address\s*:?$/i, panel.isConnected ? panel : document);
  let addrLabel = findLabel();
  const valueNear = () => {
    if (!addrLabel || !addrLabel.isConnected) addrLabel = findLabel(); /* baris alamat bisa dirender ulang */
    if (!addrLabel) return '';
    const row = addrLabel.parentElement;
    return clean((row ? row.innerText || row.textContent : '').replace(/^Address\s*:?/i, ''));
  };
  const ok = (v) => v && !/^Show Address$/i.test(v) && !/loading|memuat/i.test(v);
  const v0 = valueNear();
  if (ok(v0)) { addrCachePut(ll, v0); return Promise.resolve(v0); }
  const btn = byText(/^Show Address$/i, panel);
  if (!btn) return Promise.resolve('');
  return new Promise((resolve) => {
    const root = panel.isConnected ? panel : document.body;
    let done = false;
    const finish = (v) => { if (done) return; done = true; mo.disconnect(); clearTimeout(to); if (v) addrCachePut(ll, v); resolve(v || ''); };
    const mo = new MutationObserver(() => { const v = valueNear(); if (ok(v)) finish(v); });
    mo.observe(root, { childList: true, subtree: true, characterData: true });
    const to = setTimeout(() => { const v = valueNear(); finish(ok(v) ? v : ''); }, 15000);
    btn.click();
  });
}

/* ===== Deteksi kondisi dari warna bucket di Vehicle List ===== */
const COLOR_KONDISI = { HIJAU: 'MUATAN', BIRU: 'KOSONG', MERAH: 'DI BENGKEL', KUNING: 'BONGKAR', NONE: 'DI DEPOT' };
function parseRGB(str) {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/.exec(str || '');
  if (!m) return null;
  const a = m[4] == null ? 1 : parseFloat(m[4]);
  if (a < 0.3) return null;
  return [+m[1], +m[2], +m[3]];
}
function colorName(rgb) {
  if (!rgb) return null;
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (d === 0) return null;
  const sat = d / (1 - Math.abs(2 * l - 1));
  if (sat < 0.25 || l < 0.1 || l > 0.92) return null; /* putih/abu = tanpa bucket */
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 20 || h >= 330) return 'MERAH';
  if (h < 70) return 'KUNING';
  if (h < 170) return 'HIJAU';
  if (h < 260) return 'BIRU';
  return null;
}
function hexToRGB(h) {
  h = String(h || '').trim();
  let m = /^#([0-9a-f]{3})$/i.exec(h);
  if (m) return m[1].split('').map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})/i.exec(h);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].substr(i, 2), 16));
  return parseRGB(h);
}
function detectBucket(plate) {
  if (!plate) return { color: null, found: false };
  const key = plateKey(plate);
  /* Vehicle List: <span class="vehicle-name-text is-bucket" style="--bucket-color:#02de11">B 9287 SFW</span> */
  const span = $$('.vehicle-name-text').find((e) => plateKey(e.getAttribute('title') || e.textContent) === key);
  if (!span) return { color: null, found: false };
  const row = span.closest('tr') || span;
  const raw = span.style.getPropertyValue('--bucket-color') || getComputedStyle(span).getPropertyValue('--bucket-color');
  if (!span.classList.contains('is-bucket') || !clean(raw)) return { color: null, found: true, row, raw: '' };
  return { color: colorName(hexToRGB(raw)), found: true, row, raw: clean(raw) };
}


/* ===== Nama AMT dari Google Spreadsheet ===== */
const SHEET_URL = '';  /* bisa diisi langsung di sini, atau lewat tombol "Sumber AMT" di kotak laporan */
const AMT_CACHE = 'laporanMT:amt'; /* isinya dicatat dengan VERSION: data dari versi lain otomatis dibuang */
function parseCSV(txt) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < txt.length; i++) {
    const c = txt[i];
    if (q) { if (c === '"') { if (txt[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === '\t') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
/* tanggal+jam gateout -> angka untuk dibandingkan (dd/mm/yyyy, yyyy-mm-dd, "7 Des 2026", serial) */
const BULAN = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MEI: 5, MAY: 5, JUN: 6, JUL: 7, AGU: 8, AGT: 8, AUG: 8, SEP: 9, OKT: 10, OCT: 10, NOV: 11, DES: 12, DEC: 12 };
function toStamp(dateStr, timeStr, fmt) {
  const d = clean(dateStr), t = clean(timeStr);
  let y, mo, da, m;
  if ((m = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(d))) { y = +m[1]; mo = +m[2]; da = +m[3]; }
  else if ((m = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(d))) {
    y = +m[3]; if (y < 100) y += 2000;
    const a = +m[1], b = +m[2], now = Date.now();
    /* tanggal di masa depan (lebih dari 1 hari) tidak mungkin untuk gateout. Contoh 12/11/2026 = 12 Nov, bukan 11 Des. */
    const future = (dd, mm) => new Date(y, mm - 1, dd).getTime() > now + 864e5;
    const ok = (dd, mm) => mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31;
    const dist = (dd, mm) => { if (!ok(dd, mm)) return Infinity; const t = new Date(y, mm - 1, dd).getTime(); return future(dd, mm) ? 1e15 + t - now : now - t; };
    /* format sheet (dd/mm atau mm/dd) dipakai lebih dulu, kecuali hasilnya tidak valid atau di masa depan */
    if (fmt === 'dmy' && ok(a, b) && !future(a, b)) { da = a; mo = b; }
    else if (fmt === 'mdy' && ok(b, a) && !future(b, a)) { da = b; mo = a; }
    else if (dist(a, b) <= dist(b, a)) { da = a; mo = b; } else { da = b; mo = a; }
  }
  else if ((m = /(\d{1,2})[\s-]+([A-Za-z]{3})[A-Za-z]*[\s-]+(\d{2,4})/.exec(d))) { da = +m[1]; mo = BULAN[m[2].toUpperCase()] || 0; y = +m[3]; }
  else return null;
  if (y < 100) y += 2000;
  const tm = /(\d{1,2})[:.](\d{2})(?::(\d{2}))?/.exec(t || d) || [0, 0, 0, 0];
  return ((((y * 100 + mo) * 100 + da) * 100 + +tm[1]) * 100 + +tm[2]) * 100 + (+tm[3] || 0);
}
const MAX_HARI = 7;
let MIN_STAMP = 0;
/* Wilayah = nama daerah di kolom USER tanpa "RTC n", mis. "RTC 1 Samarinda" -> SAMARINDA */
const regionOf = (u) => clean(String(u || '').toUpperCase().replace(/\bRTC\b|\bUSER\b|[0-9]+|[-_.,]/g, ' '));
const curRegion = () => 'SEMUA'; /* tanpa filter wilayah: tiap daerah memakai link sheet-nya sendiri */
function buildAMTMap(rows, region) {
  region = (region || curRegion()).toUpperCase();
  { const m = new Date(Date.now() - MAX_HARI * 864e5); MIN_STAMP = ((((m.getFullYear() * 100 + m.getMonth() + 1) * 100 + m.getDate()) * 100) * 100) * 100; }
  const isPlateHdr = (c) => /NOPOL|NO\.?\s*POL|PLAT|NO\.?\s*KENDARAAN|NOMOR\s*POLISI/i.test(c);
  const hi = rows.findIndex((r) => r.some(isPlateHdr));
  if (hi < 0) throw new Error('Kolom NOPOL tidak ditemukan di sheet');
  const h = rows[hi].map((c) => clean(c).toUpperCase());
  const notPhone = (c) => !/HP|TELP|PHONE|WA\b|NIK|NIP|ID\b/.test(c);
  const ip = h.findIndex(isPlateHdr);
  const i1 = h.findIndex((c) => /AMT\s*-?\s*1\b|AMT\s*I\b|^DRIVER\b|PENGEMUDI|SOPIR|^AMT$/.test(c) && notPhone(c));
  const i2 = h.findIndex((c, i) => i !== i1 && /AMT\s*-?\s*2\b|AMT\s*II\b|CO-?\s*DRIVER|KERNET|HELPER|^AMT$/.test(c) && notPhone(c));
  if (i1 < 0 && i2 < 0) throw new Error('Kolom AMT 1 / AMT 2 tidak ditemukan di sheet');
  const iu = h.findIndex((c) => /^USER|USER\b/.test(c));
  const iDate = h.findIndex((c) => /TANGGAL|TGL|DATE/.test(c) && /GATE|OUT|KELUAR/.test(c));
  const iDate2 = iDate >= 0 ? iDate : h.findIndex((c) => /TANGGAL|TGL|DATE/.test(c));
  const iTime = h.findIndex((c, i) => i !== iDate2 && /JAM|TIME|WAKTU/.test(c));
  /* Format tanggal per sheet: kalau ada tanggal dengan angka pertama > 12 berarti dd/mm, angka kedua > 12 berarti mm/dd.
     Kalau dua-duanya muncul (campur) atau tidak ada petunjuk, tiap baris ditebak: terdekat dengan hari ini, bukan masa depan. */
  let fmt = null;
  if (iDate2 >= 0) {
    let dmy = 0, mdy = 0;
    rows.slice(hi + 1).forEach((r) => { const m = /^\D*(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(clean(r[iDate2])); if (!m) return; if (+m[1] > 12 && +m[2] <= 12) dmy++; else if (+m[2] > 12 && +m[1] <= 12) mdy++; });
    if (dmy && !mdy) fmt = 'dmy'; else if (mdy && !dmy) fmt = 'mdy'; else if (dmy && mdy) fmt = dmy >= mdy * 10 ? 'dmy' : mdy >= dmy * 10 ? 'mdy' : null;
  }
  const map = {}, best = {}, stat = { rows: rows.length - hi - 1, rtc: 0, old: 0 }, regions = {};
  rows.slice(hi + 1).forEach((r, idx) => {
    const k = plateKey(r[ip]);
    if (!k) return;
    if (iu >= 0) {
      const rg = regionOf(r[iu]); if (rg) regions[rg] = 1;
      if (region !== 'SEMUA' && rg !== region) return; /* hanya wilayah yang dipilih */
    }
    const nm = (v) => { v = clean(v); return /^[-–—.\s]*$/.test(v) ? '' : v; }; /* "-" = kosong */
    const a1 = i1 >= 0 ? nm(r[i1]) : '', a2 = i2 >= 0 ? nm(r[i2]) : '';
    if (!a1 && !a2) return;
    const st = iDate2 >= 0 ? toStamp(r[iDate2], iTime >= 0 ? r[iTime] : '', fmt) : null;
    stat.rtc++;
    if (st != null && st < MIN_STAMP) { stat.old++; return; } /* hanya data gateout 7 hari terakhir */
    const score = [st == null ? -1 : st, idx]; /* gateout terbaru; kalau sama/kosong, baris paling bawah */
    const prev = best[k];
    if (!prev || score[0] > prev[0] || (score[0] === prev[0] && score[1] > prev[1])) { best[k] = score; map[k] = [a1, a2, clean(r[iDate2] || ''), clean(iTime >= 0 ? r[iTime] || '' : '')]; }
  });
  map.__cols = { nopol: h[ip], amt1: h[i1], amt2: h[i2], user: h[iu], tanggal: h[iDate2], jam: h[iTime] };
  map.__idx = { hi, ip, i1, i2, iu, iDate2, iTime };
  map.__stat = stat;
  map.__fmt = fmt || 'tebak';
  map.__regions = Object.keys(regions).sort();
  map.__region = region;
  return map;
}
function sheetCsvUrl(u) {
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(u || '');
  if (!m) return u; /* mungkin sudah link CSV publish */
  if (/\/d\/e\//.test(u)) return u.replace(/\/pub(html)?\b.*$/, '/pub?output=csv');
  const g = /[#&?]gid=(\d+)/.exec(u);
  return `https://docs.google.com/spreadsheets/d/${m[1]}/gviz/tq?tqx=out:csv${g ? '&gid=' + g[1] : ''}`; /* gviz mengizinkan CORS */
}
function loadAMTCache() { try { const r = JSON.parse(sessionStorage.getItem(AMT_CACHE) || 'null'); return r && r.ver === VERSION ? r : null; } catch (e) { return null; } }
const colLetter = (i) => { let r = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) r = String.fromCharCode(65 + (i - 1) % 26) + r; return r; };
/* Query ringkas: hanya kolom yang dipakai + hanya User Samarinda, diproses di server Google */
function slimQuery(idx, region) {
  if (!idx || idx.hi !== 0) return null;
  const cols = [idx.iDate2, idx.iTime, idx.iu, idx.ip, idx.i1, idx.i2].filter((i) => i >= 0);
  const sel = cols.map(colLetter).join(', ');
  const where = idx.iu >= 0 && region !== 'SEMUA' ? ` where upper(${colLetter(idx.iu)}) contains '${region.replace(/'/g, '')}'` : '';
  return `select ${sel}${where}`;
}
async function fetchCSV(url, tq) {
  let u = sheetCsvUrl(url);
  if (tq) u += (u.includes('?') ? '&' : '?') + 'tq=' + encodeURIComponent(tq);
  const res = await fetch(u, { credentials: 'omit', cache: 'no-store' });
  if (!res.ok) throw new Error('Sheet tidak bisa dibuka (HTTP ' + res.status + '). Pastikan aksesnya "Anyone with the link".');
  const txt = await res.text();
  if (/^\s*</.test(txt)) throw new Error('Sheet belum dibuka untuk umum (yang terbaca halaman login).');
  return txt;
}
let amtInflight = null;
function refreshAMT(url) {
  if (amtInflight) return amtInflight;
  amtInflight = (async () => {
    const old = loadAMTCache(), region = curRegion();
    const tq = old && old.url === url && old.map && (old.map.__regions || []).length && slimQuery(old.map.__idx, region);
    let map = null;
    if (tq) { try { map = buildAMTMap(parseCSV(await fetchCSV(url, tq)), region); map.__idx = old.map.__idx; map.__regions = old.map.__regions; } catch (e) { map = null; } }
    if (!map) map = buildAMTMap(parseCSV(await fetchCSV(url)), region); /* pertama kali / cadangan: unduh penuh (sekaligus mengenali daftar wilayah) */
    const rec = { ver: VERSION, url, t: Date.now(), region, map };
    try { sessionStorage.setItem(AMT_CACHE, JSON.stringify(rec)); } catch (e) {}
    return rec;
  })().finally(() => { amtInflight = null; });
  return amtInflight;
}
/* mulai unduh segera saat bookmark diklik, paralel dengan membaca halaman */
const AMT_FRESH_MS = 5 * 60e3;
function prefetchAMT() {
  const c = loadAMTCache();
  const u = (c && c.url) || prefs.sheetUrl || SHEET_URL;
  if (u && (!c || c.region !== curRegion() || Date.now() - c.t > AMT_FRESH_MS)) refreshAMT(u).catch(() => {});
}


/* ===== Screenshot otomatis (peta + panel detail) ===== */
function captureRect(panel) {
  /* Lebar = selebar panel detail (tanpa sidebar kiri, tombol kontrol peta, dan Vehicle List),
     tinggi = dari atas peta sampai bawah panel detail */
  const map = document.querySelector('.leaflet-container');
  const m = map && isVisible(map) ? map.getBoundingClientRect() : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  if (!panel) return m;
  const p = panel.getBoundingClientRect(), pad = 8;
  const r = { left: Math.max(m.left, p.left - pad), right: Math.min(m.right, p.right + pad), top: m.top, bottom: Math.min(innerHeight, p.bottom + pad) };
  r.left = Math.max(0, r.left); r.top = Math.max(0, r.top); r.right = Math.min(innerWidth, r.right);
  return r;
}
let SS_STREAM = null; /* dipakai ulang selama tab dibagikan, supaya izin cukup sekali */
async function grabScreenshot(panel, hideEl, rect) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) throw new Error('Browser ini tidak mendukung screenshot otomatis (pakai Chrome/Edge terbaru).');
  if (!SS_STREAM || !SS_STREAM.getVideoTracks().some((t) => t.readyState === 'live')) {
    SS_STREAM = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser', frameRate: 5 }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude' });
    SS_STREAM.getVideoTracks()[0].addEventListener('ended', () => { SS_STREAM = null; });
  }
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.srcObject = SS_STREAM;
  await video.play();
  const prevVis = hideEl.style.visibility;
  hideEl.style.visibility = 'hidden';
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await sleep(250); /* tunggu frame baru tanpa kotak laporan */
  const vw = video.videoWidth, vh = video.videoHeight;
  const full = document.createElement('canvas'); full.width = vw; full.height = vh;
  full.getContext('2d').drawImage(video, 0, 0, vw, vh);
  hideEl.style.visibility = prevVis;
  video.srcObject = null;
  const sx = vw / innerWidth, sy = vh / innerHeight;
  const r = rect || captureRect(panel);
  const c = document.createElement('canvas');
  c.width = Math.round((r.right - r.left) * sx); c.height = Math.round((r.bottom - r.top) * sy);
  c.getContext('2d').drawImage(full, r.left * sx, r.top * sy, c.width, c.height, 0, 0, c.width, c.height);
  /* perkecil supaya ringan dikirim di WA (maks. lebar 1280 px) */
  let out = c;
  if (c.width > 1280) { out = document.createElement('canvas'); out.width = 1280; out.height = Math.round(c.height * 1280 / c.width); const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, out.width, out.height); }
  return new Promise((res) => out.toBlob((b) => res(b), 'image/png'));
}
async function copyImage(blob) {
  if (!window.ClipboardItem || !navigator.clipboard || !navigator.clipboard.write) return false;
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return true; } catch (e) { return false; }
}

const TAIL = ' . mohon dibantu pemantauan bersama team.';
/* [kalimat sudah dikonfirmasi AMT, kalimat belum ada justifikasi] */
const JUSTIFIKASI = {
  istirahat: ['Berhenti di area tersebut konfirmasi AMT singgah istirahat', 'Berhenti di area tersebut indikasi singgah istirahat, belum ada justifikasi, AMT tidak dapat dihubungi'],
  makan: ['Berhenti di area tersebut konfirmasi AMT singgah makan', 'Berhenti di area tersebut indikasi singgah makan, belum ada justifikasi, AMT tidak dapat dihubungi'],
  merokok: ['Berhenti di area tersebut konfirmasi AMT singgah merokok', 'Berhenti di area tersebut indikasi singgah merokok, belum ada justifikasi, AMT tidak dapat dihubungi'],
  rumah: ['Berhenti di area tersebut konfirmasi AMT singgah di rumah', 'Berhenti di area rumah AMT, belum ada justifikasi, AMT tidak dapat dihubungi'],
  garasi: ['Berhenti di area tersebut konfirmasi MT parkir di garasi', 'Berhenti di area garasi, belum ada justifikasi, AMT tidak dapat dihubungi'],
  belum: [null, 'Berhenti di area tersebut belum ada justifikasi, AMT tidak dapat dihubungi']
};
const JUST_LABEL = { istirahat: 'Istirahat', makan: 'Makan', merokok: 'Merokok', rumah: 'Di rumah', garasi: 'Di garasi', belum: 'Area tidak diketahui' };
const isBelum = () => prefs.just === 'belum';
const justText = (k) => { const e = JUSTIFIKASI[k] || JUSTIFIKASI.istirahat; return (e[0] || e[1]) + TAIL; };
function fillJustOptions(sel) {
  sel.innerHTML = '';
  Object.keys(JUST_LABEL).forEach((k) => { const o = document.createElement('option'); o.value = k; o.textContent = JUST_LABEL[k]; sel.appendChild(o); });
}
/* tanda kuning kalau nama AMT bukan dari gateout hari ini */
function showAMTSource(el, from, cached) {
  const st = from ? toStamp(from.split(' ')[0], '') : null;
  const t = new Date(), today = (t.getFullYear() * 100 + t.getMonth() + 1) * 100 + t.getDate();
  const day = st == null ? null : Math.floor(st / 1e6);
  const old = day != null && day < today;
  el.textContent = old
    ? `⚠ Nama AMT dari gateout ${from}, bukan hari ini. Pastikan AMT-nya masih sama sebelum dikirim.`
    : `Nama AMT dari gateout ${from || 'terbaru'}${cached ? ' (tersimpan)' : ''}.`;
  el.style.cssText = old ? 'margin-top:4px;font-size:12px;color:#7a5b00;background:#fff3b0;border:1px solid #f0d264;border-radius:6px;padding:4px 6px' : 'margin-top:4px;color:#666;font-size:12px';
  if (prefs.jenis && prefs.jenis !== 'korlap') el.style.display = 'none';
}
function greeting(pick) {
  if (pick && pick !== 'otomatis') return pick;
  const h = new Date().getHours();
  return h >= 4 && h < 11 ? 'pagi' : h >= 11 && h < 18 ? 'siang' : 'malam';
}

const KEY = 'laporanMT:prefs:v1';
/* localStorage dipakai bersama elnusagps: kalau penuh, elnusagps sendiri bisa gagal terbuka.
   Simpan hanya pengaturan kecil di sana; cache AMT & alamat di sessionStorage. Bersihkan sisa versi lama. */
try { Object.keys(localStorage).filter((k) => k.startsWith('laporanMT:') && k !== KEY).forEach((k) => localStorage.removeItem(k)); } catch (e) {}
try { Object.keys(sessionStorage).filter((k) => k.startsWith('laporanMT:amt:')).forEach((k) => sessionStorage.removeItem(k)); } catch (e) {}
const prefs = (() => {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { p = {}; }
  if (typeof p !== 'object' || Array.isArray(p)) p = {};
  /* validasi: buang nilai rusak / di luar layar */
  const num = (v, lo, hi) => (typeof v === 'number' && isFinite(v) && v >= lo && v <= hi) ? v : undefined;
  p.w = num(p.w, 300, Math.max(320, innerWidth - 10));
  p.ph = num(p.ph, 80, Math.max(100, innerHeight - 200));
  if (!p.pos || num(p.pos.x, 0, innerWidth - 60) === undefined || num(p.pos.y, 0, innerHeight - 40) === undefined) delete p.pos;
  if (typeof p.min !== 'boolean') p.min = false;
  if (!['otomatis', 'pagi', 'siang', 'malam'].includes(p.salam)) delete p.salam;
  delete p.customJust; /* fitur tambah keterangan sudah dihapus */
  if (typeof p.just !== 'string') delete p.just;
  if (!['korlap', 'cctv', 'gps'].includes(p.jenis)) p.jenis = 'korlap';
  if (typeof p.sheetUrl !== 'string') delete p.sheetUrl;
  if (typeof p.region !== 'string' || !p.region.trim()) delete p.region;
  return p;
})();
const savePrefs = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) {} };

const JENIS = { korlap: 'Korlap · MT berhenti', cctv: 'IKS · CCTV offline', gps: 'IKS · GPS delay' };
function buildText(d) {
  if (d.jenis === 'cctv') return `Tolong dibantu tim, nopol ${d.plate || '-'} terkendala CCTV offline.\nTerima kasih`;
  if (d.jenis === 'gps') return `Tolong dibantu tim, nopol ${d.plate || '-'} terkendala GPS delay.\nTerima kasih`;
  const lines = [
    `Selamat ${greeting(d.salam)}, ${isBelum() ? 'mohon konfirmasinya' : 'mohon dibantu pantau bersama'} untuk MT dengan detail berikut:`,
    '',
    `Nopol : ${d.plate}`,
    `Kondisi : ${d.kondisi || '(BELUM DIPILIH)'}`,
    `AMT 1 : ${d.amt1 || '-'}`,
    `AMT 2 : ${d.amt2 || '-'}`,
    `Alamat : ${d.address || '-'}`,
    `Latlong : ${d.latlng}`,
    '',
    `${d.reason}`,
    'terima kasih'
  ];
  return lines.join('\n');
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
  ta.remove(); return ok;
}

let box = null;
async function run(auto) {
  try { prefetchAMT(); } catch (e) {}
  const panel = findPanel();
  const live = findLive();
  if (!panel && !live) {
    if (auto) return;
    /* belum ada kendaraan dipilih: tampilkan kotak kecil dan tunggu nopol diklik */
    if (box) box.remove();
    box = document.createElement('div');
    box.style.cssText = 'position:fixed;top:80px;right:20px;z-index:2147483647;width:280px;background:#fff;color:#222;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.25);font:13px/1.4 system-ui,sans-serif;padding:10px 12px';
    box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><b>Laporan MT Berhenti <span style="font-weight:400;color:#888;font-size:11px">' + VERSION + '</span></b><button data-x style="border:0;background:none;font-size:18px;cursor:pointer">×</button></div><div style="color:#666;margin-top:4px">Klik nopol di Vehicle List atau di peta. Kotak laporan akan terbuka otomatis.</div>';
    document.body.appendChild(box);
    box.querySelector('[data-x]').onclick = () => { box.remove(); box = null; stopWatch(); };
    WATCH.plate = ''; WATCH.panel = null; startWatch();
    return;
  }
  const d = {
    plate: (live && livePlate(live)) || (panel ? readPlate(panel) : ''),
    latlng: panel ? readLatLng(panel) : '',
    latest: panel ? readLatest(panel) : '',
    jenis: prefs.jenis,
    amt1: '',
    amt2: '',
    bucket: null,
    address: '',
    kondisi: '',
    reason: justText(prefs.just || 'istirahat')
  };
  const addrP = panel ? readAddress(panel, d.latlng).catch(() => '') : Promise.resolve(''); /* mulai sekarang, paralel */
  const applyAMT = (rec) => {
    const hit = rec && rec.map && rec.map[plateKey(d.plate)];
    if (hit) { d.amt1 = hit[0] || d.amt1; d.amt2 = hit[1] || d.amt2; d.amtFrom = clean((hit[2] || '') + ' ' + (hit[3] || '')); }
    return !!hit;
  };
  let amtRec = loadAMTCache();
  if (amtRec && amtRec.region !== curRegion()) amtRec = null;
  const amtUrl = (amtRec && amtRec.url) || prefs.sheetUrl || SHEET_URL;
  let amtHit = applyAMT(amtRec);
  if (box) box.remove();
  box = document.createElement('div');
  box.style.cssText = 'position:fixed;top:80px;right:20px;z-index:2147483647;width:380px;background:#fff;color:#222;border-radius:10px;box-shadow:0 8px 30px rgba(0,0,0,.25);font:13px/1.4 system-ui,sans-serif;padding:12px';
  box.innerHTML = `
    <div data-h title="Geser untuk memindahkan" style="display:flex;justify-content:space-between;align-items:center;margin:-12px -12px 8px;padding:10px 12px;background:#f2f4f7;border-radius:10px 10px 0 0;cursor:move;user-select:none"><b data-t>⠿ Laporan MT Berhenti <span style="font-weight:400;color:#888;font-size:11px">${VERSION}</span></b><span style="display:flex;gap:2px"><button data-m title="Minimize / buka" style="border:0;background:none;font-size:18px;cursor:pointer;width:26px">–</button><button data-x title="Tutup" style="border:0;background:none;font-size:18px;cursor:pointer;width:26px">×</button></span></div>
    <div style="margin:0 0 8px;display:flex;align-items:center;gap:6px">Jenis laporan <select data-jn style="flex:1;min-width:0;font-weight:600"></select></div>
    <div data-korlap>
    <label style="margin-right:12px">Salam <select data-g style="margin-left:6px"><option value="otomatis">Otomatis</option><option value="pagi">Pagi</option><option value="siang">Siang</option><option value="malam">Malam</option></select></label><label>Kondisi <select data-k style="margin-left:6px"><option value="">— pilih —</option><option>MUATAN</option><option>KOSONG</option><option>BONGKAR</option><option>DI BENGKEL</option><option>DI DEPOT</option></select></label>
    <div style="margin:8px 0 4px;display:flex;align-items:center;gap:6px">Keterangan <select data-j style="flex:1;min-width:0"></select></div>
    <textarea data-r rows="3" style="width:100%;box-sizing:border-box"></textarea>
    </div>
    <div style="margin:8px 0 4px">Pratinjau (bisa diedit)</div>
    <textarea data-p rows="14" style="width:100%;box-sizing:border-box;font-family:inherit"></textarea>
    <div style="display:flex;gap:8px;margin-top:8px"><button data-c style="flex:1;padding:8px;background:#25D366;color:#fff;border:0;border-radius:6px;cursor:pointer;font-weight:600">Salin ke clipboard</button><button data-a title="Atur link spreadsheet nama AMT" style="padding:8px;border:1px solid #ccc;background:#fff;border-radius:6px;cursor:pointer">Sumber AMT</button></div>
    <div data-s style="margin-top:6px;color:#666;font-size:12px"></div>
    <div data-am style="margin-top:4px;color:#666;font-size:12px"></div>
    <div style="display:flex;gap:8px;margin-top:8px"><button data-ss style="flex:1;padding:8px;background:#1f6feb;color:#fff;border:0;border-radius:6px;cursor:pointer;font-weight:600"></button><button data-si style="display:none;padding:8px;border:1px solid #1f6feb;color:#1f6feb;background:#fff;border-radius:6px;cursor:pointer">Salin gambar</button></div>
    <img data-sp style="display:none;width:100%;margin-top:6px;border:1px solid #ddd;border-radius:6px">
    <div data-as style="display:none;margin-top:8px;border-top:1px solid #eee;padding-top:8px">
      <div style="margin-bottom:4px">Link Google Spreadsheet (akses "Anyone with the link")</div>
      <input data-au style="width:100%;box-sizing:border-box" placeholder="https://docs.google.com/spreadsheets/d/...">
      <div style="display:flex;gap:6px;margin-top:6px"><button data-ar style="flex:1;padding:6px;cursor:pointer">Simpan &amp; muat ulang data</button></div>
    </div>`;
  document.body.appendChild(box);
  const q = (s) => box.querySelector(s);
  if (prefs.pos) { /* jaga supaya kotak tidak tersimpan di luar layar */
    const x = Math.min(Math.max(0, prefs.pos.x), Math.max(0, innerWidth - 120)), y = Math.min(Math.max(0, prefs.pos.y), Math.max(0, innerHeight - 60));
    box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.right = 'auto';
  }
  (() => {
    const h = q('[data-h]');
    h.addEventListener('pointerdown', (ev) => {
      if (ev.target.closest('button')) return;
      ev.preventDefault();
      const r = box.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
      const move = (e) => {
        const x = Math.min(Math.max(0, e.clientX - dx), innerWidth - 60);
        const y = Math.min(Math.max(0, e.clientY - dy), innerHeight - 40);
        box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.right = 'auto';
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        const b = box.getBoundingClientRect(); prefs.pos = { x: Math.round(b.left), y: Math.round(b.top) }; savePrefs();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
  })();
  q('[data-k]').value = d.kondisi;
  const ssLabel = () => (d.jenis === 'cctv' ? '📷 Screenshot Live Streaming' : d.jenis === 'gps' ? '📷 Screenshot panel detail' : '📷 Screenshot peta + detail');
  Object.keys(JENIS).forEach((k) => { const o = document.createElement('option'); o.value = k; o.textContent = JENIS[k]; q('[data-jn]').appendChild(o); });
  q('[data-jn]').value = d.jenis;
  const applyJenis = () => {
    const kor = d.jenis === 'korlap';
    q('[data-korlap]').style.display = kor ? '' : 'none';
    q('[data-am]').style.display = kor ? '' : 'none';
    q('[data-a]').style.display = kor ? '' : 'none';
    q('[data-ss]').textContent = ssLabel();
  };
  q('[data-jn]').onchange = () => { d.jenis = prefs.jenis = q('[data-jn]').value; savePrefs(); applyJenis(); render(); if (d.jenis !== 'korlap') q('[data-s]').textContent = d.jenis === 'cctv' ? 'Buka Live di elnusagps, lalu klik Screenshot Live Streaming.' : 'Klik Screenshot panel detail, lalu salin teksnya.'; };
  fillJustOptions(q('[data-j]'));
  if (!JUST_LABEL[prefs.just]) prefs.just = 'istirahat';
  q('[data-j]').value = prefs.just || 'istirahat';
  q('[data-r]').value = d.reason;
  q('[data-j]').onchange = () => { prefs.just = q('[data-j]').value; savePrefs(); q('[data-r]').value = justText(prefs.just); render(); };
  const render = () => { d.salam = q('[data-g]').value; d.kondisi = q('[data-k]').value; d.reason = q('[data-r]').value; q('[data-p]').value = buildText(d); };
  q('[data-g]').value = prefs.salam || 'otomatis';
  q('[data-g]').onchange = () => { prefs.salam = q('[data-g]').value; savePrefs(); render(); };
  q('[data-k]').onchange = render; q('[data-r]').oninput = render; /* edit manual hanya untuk laporan ini */
  const setMin = (m) => {
    Array.from(box.children).forEach((c) => { if (c.hasAttribute('data-h')) return; if (m) { if (c.style.display !== 'none' || c.dataset.min !== '1') c.dataset.disp = c.style.display; c.style.display = 'none'; c.dataset.min = '1'; } else if (c.dataset.min === '1') { c.style.display = c.dataset.disp || ''; c.dataset.min = ''; } });
    box.style.width = m ? '260px' : (prefs.w || 380) + 'px';
    box.querySelectorAll('[data-rz]').forEach((h) => { h.style.display = m ? 'none' : 'block'; });
    q('[data-h]').style.marginBottom = m ? '-12px' : '8px';
    q('[data-m]').textContent = m ? '▢' : '–';
    q('[data-t]').innerHTML = m ? `⠿ Laporan MT · ${d.plate || ''}` : `⠿ Laporan MT Berhenti <span style="font-weight:400;color:#888;font-size:11px">${VERSION}</span>`;
    prefs.min = m; savePrefs();
  };
  /* tarik tepi kiri/kanan untuk melebarkan */
  box.style.width = (prefs.w || 380) + 'px';
  ['l', 'r'].forEach((side) => {
    const h = document.createElement('div');
    h.setAttribute('data-rz', side); h.title = 'Tarik untuk mengubah lebar';
    h.style.cssText = `position:absolute;top:0;bottom:0;${side === 'l' ? 'left' : 'right'}:0;width:8px;cursor:ew-resize;z-index:1`;
    box.appendChild(h);
    h.addEventListener('pointerdown', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const r0 = box.getBoundingClientRect(), x0 = ev.clientX;
      box.style.left = r0.left + 'px'; box.style.right = 'auto';
      const move = (e) => {
        const dx = e.clientX - x0;
        let w = side === 'r' ? r0.width + dx : r0.width - dx;
        w = Math.max(300, Math.min(innerWidth - 20, w));
        box.style.width = w + 'px';
        if (side === 'l') box.style.left = Math.max(0, r0.right - w) + 'px';
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        const b = box.getBoundingClientRect(); prefs.w = Math.round(b.width); prefs.pos = { x: Math.round(b.left), y: Math.round(b.top) }; savePrefs();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
  });
  /* tarik tepi atas/bawah untuk meninggikan (kotak pratinjau ikut membesar) */
  const pv = q('[data-p]');
  if (prefs.ph) pv.style.height = prefs.ph + 'px';
  box.style.maxHeight = (innerHeight - 10) + 'px'; box.style.overflowY = 'auto';
  ['t', 'b'].forEach((side) => {
    const h = document.createElement('div');
    h.setAttribute('data-rz', side); h.title = 'Tarik untuk mengubah tinggi';
    h.style.cssText = `position:absolute;left:10px;right:10px;${side === 't' ? 'top' : 'bottom'}:0;height:8px;cursor:ns-resize;z-index:1`;
    box.appendChild(h);
    h.addEventListener('pointerdown', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const r0 = box.getBoundingClientRect(), y0 = ev.clientY, ph0 = pv.getBoundingClientRect().height;
      box.style.top = r0.top + 'px';
      const move = (e) => {
        let dy = e.clientY - y0; if (side === 't') dy = -dy;
        const maxGrow = side === 't' ? r0.top : innerHeight - r0.bottom;
        dy = Math.min(dy, maxGrow);
        const ph = Math.max(80, ph0 + dy);
        pv.style.height = ph + 'px';
        if (side === 't') box.style.top = Math.max(0, r0.top - (ph - ph0)) + 'px';
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        const b = box.getBoundingClientRect(); prefs.ph = Math.round(pv.getBoundingClientRect().height); prefs.pos = { x: Math.round(b.left), y: Math.round(b.top) }; savePrefs();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    });
  });
  q('[data-m]').onclick = () => setMin(!prefs.min);
  q('[data-h]').addEventListener('dblclick', () => setMin(!prefs.min));
  applyJenis();
  if (prefs.min) setMin(true);
  q('[data-x]').onclick = () => { box.remove(); box = null; stopWatch(); };
  WATCH.plate = plateKey(d.plate); WATCH.panel = panel; startWatch();
  let shotBlob = null;
  const ssBtn = q('[data-ss]'), siBtn = q('[data-si]'), sp = q('[data-sp]');
  ssBtn.onclick = async () => {
    ssBtn.disabled = true; ssBtn.textContent = 'Mengambil screenshot…';
    try {
      let rect = null;
      let full = false;
      if (d.jenis === 'cctv') { rect = liveRect(); if (!rect) { full = true; rect = { left: 0, top: 0, right: innerWidth, bottom: innerHeight }; } }
      if (d.jenis === 'gps') { const pn = findPanel() || panel; if (!pn || !pn.isConnected) throw new Error('panel detail kendaraan belum terbuka. Klik nopol dulu.'); const b = pn.getBoundingClientRect(), pad = 6; rect = { left: Math.max(0, b.left - pad), top: Math.max(0, b.top - pad), right: Math.min(innerWidth, b.right + pad), bottom: Math.min(innerHeight, b.bottom + pad) }; }
      shotBlob = await grabScreenshot(findPanel() || panel, box, rect);
      if (sp.src) URL.revokeObjectURL(sp.src);
      sp.src = URL.createObjectURL(shotBlob); sp.style.display = 'block'; siBtn.style.display = 'block';
      const ok = await copyImage(shotBlob);
      if (full) q('[data-s]').textContent = 'Jendela Live Streaming tidak terdeteksi, jadi seluruh layar yang difoto. ' + (ok ? 'Gambar sudah tersalin.' : 'Klik "Salin gambar".'); else
      q('[data-s]').textContent = ok ? 'Screenshot tersalin. Paste di WhatsApp, lalu klik "Salin ke clipboard" untuk teksnya.' : 'Screenshot siap. Klik "Salin gambar" untuk menyalin.';
    } catch (e) {
      q('[data-s]').textContent = 'Screenshot gagal: ' + (e && e.name === 'NotAllowedError' ? 'izin berbagi tab ditolak.' : (e && e.message));
    }
    ssBtn.disabled = false; ssBtn.textContent = ssLabel();
  };
  siBtn.onclick = async () => {
    if (!shotBlob) return;
    q('[data-s]').textContent = (await copyImage(shotBlob)) ? 'Gambar tersalin. Paste di WhatsApp.' : 'Gagal menyalin gambar. Klik kanan pratinjau gambar > Copy Image.';
  };
  q('[data-c]').onclick = async () => {
    const ok = await copy(q('[data-p]').value);
    q('[data-s]').textContent = ok ? 'Tersalin. Tinggal paste di grup WhatsApp.' : 'Gagal menyalin, salin manual dari kotak pratinjau.';
  };
  q('[data-au]').value = amtUrl || '';
  q('[data-a]').onclick = () => { const e = q('[data-as]'); const open = e.style.display === 'none'; e.style.display = open ? 'block' : 'none'; if (open) { e.scrollIntoView({ block: 'nearest' }); q('[data-au]').focus(); } };
  const afterAMT = (rec, how) => { amtRec = rec; d.amt1 = ''; d.amt2 = ''; const hit = applyAMT(rec); render(); q('[data-s]').textContent = `Data AMT ${how}: ${Object.keys(rec.map).filter((k) => !k.startsWith('__')).length} nopol (kolom: ${Object.entries(rec.map.__cols || {}).map(([a, b]) => a + '=' + (b || '-')).join(', ')}).` + (hit ? '' : ` ${d.plate} tidak ada di sheet.`); };
  q('[data-ar]').onclick = async () => {
    const u = clean(q('[data-au]').value); if (!u) return;
    prefs.sheetUrl = u; savePrefs();
    q('[data-s]').textContent = 'Memuat spreadsheet…';
    try { afterAMT(await refreshAMT(u), 'dimuat dari spreadsheet'); }
    catch (e) { q('[data-s]').textContent = 'Gagal memuat sheet: ' + e.message + ''; }
  };
  /* segarkan cache di latar jika lebih dari 1 jam */
  if (amtHit) showAMTSource(q('[data-am]'), d.amtFrom, true);
  if (amtUrl && (amtInflight || !amtRec || Date.now() - amtRec.t > AMT_FRESH_MS || (!amtHit && Date.now() - amtRec.t > 60e3))) {
    const am = q('[data-am]');
    am.textContent = 'Memuat nama AMT dari spreadsheet…';
    const n = (rec) => Object.keys(rec.map).filter((k) => !k.startsWith('__')).length;
    const st = (rec) => { const x = rec.map.__stat || {}; const f = { dmy: ', tanggal dd/mm', mdy: ', tanggal mm/dd' }[rec.map.__fmt] || ''; return `${x.rows || 0} baris dibaca, ${n(rec)} nopol dalam 7 hari${f}`; };
    refreshAMT(amtUrl).then((rec) => {
      amtRec = rec;
      if (applyAMT(rec)) { amtHit = true; render(); showAMTSource(am, d.amtFrom, false); }
      else am.textContent = `${d.plate} tidak ditemukan di sheet (${st(rec)}).`;
    }).catch((e) => { am.textContent = 'Gagal memuat sheet AMT: ' + (e && e.message === 'Failed to fetch' ? 'diblokir browser/elnusagps (CORS/CSP).' : (e && e.message)); });
  }
  const bk = detectBucket(d.plate);
  d.bucket = bk.color || (bk.found ? 'NONE' : null);
  if (d.bucket) d.kondisi = COLOR_KONDISI[d.bucket];
  q('[data-k]').value = d.kondisi;
  const miss = [];
  if (!d.bucket) miss.push('warna bucket (nopol tidak terlihat di Vehicle List, buka grupnya atau pilih Kondisi manual)');
  if (!d.plate) miss.push('nopol');
  if (!amtUrl && !d.amt1 && !d.amt2) miss.push('nama AMT (atur link sheet lewat tombol Sumber AMT)');
  if (!d.latlng) miss.push('latlong');
  render();
  q('[data-s]').textContent = 'Mengambil alamat…';
  d.address = await addrP;
  if (!d.address) miss.push('alamat');
  render();
  const bInfo = d.bucket ? `Bucket: ${d.bucket === 'NONE' ? 'tanpa warna' : d.bucket} → ${d.kondisi}. ` : '';
  if (d.jenis !== 'korlap') { q('[data-s]').textContent = d.plate ? `Nopol ${d.plate} terbaca. Ambil screenshot, lalu salin teksnya.` : 'Nopol tidak terbaca, isi manual di pratinjau.'; return; }
  q('[data-s]').textContent = bInfo + (miss.length ? `Tidak terbaca: ${miss.join(', ')}. Cek pratinjau sebelum disalin.` : 'Data lengkap. Cek lalu klik Salin.');
}
/* ===== Kotak tetap terbuka: otomatis ganti data saat nopol lain diklik ===== */
const WATCH = { plate: '', panel: null, busy: false, on: false, timers: [] };
function stopWatch() {
  WATCH.timers.forEach(clearTimeout); WATCH.timers = [];
  if (WATCH.on) { document.removeEventListener('click', onPageClick, true); document.removeEventListener('keydown', onPageKey, true); WATCH.on = false; }
}
async function checkPlate() {
  if (!box || WATCH.busy) return;
  let p = WATCH.panel && WATCH.panel.isConnected && isVisible(WATCH.panel) ? WATCH.panel : findPanel();
  if (!p) return;
  WATCH.panel = p;
  const k = plateKey(readPlate(p));
  if (k && k !== WATCH.plate) {
    WATCH.plate = k; WATCH.busy = true;
    try { await safeRun(true); } finally { WATCH.busy = false; }
  }
}
/* hanya bereaksi setelah ada klik di halaman (bukan di kotak laporan); panel butuh waktu untuk berganti */
function onPageKey(e) { if (e.key === 'Enter') onPageClick(e); }
function onPageClick(e) {
  if (!box || box.contains(e.target)) return;
  WATCH.timers.forEach(clearTimeout);
  WATCH.timers = [300, 900, 2000, 3500].map((ms) => setTimeout(checkPlate, ms));
}
function startWatch() {
  if (WATCH.on) return;
  document.addEventListener('click', onPageClick, true);
  document.addEventListener('keydown', onPageKey, true); /* pilih kendaraan lewat Search + Enter */
  WATCH.on = true;
}
/* kalau gagal karena data tersimpan rusak: hapus data laporanMT lalu coba sekali lagi */
function resetStored() { [localStorage, sessionStorage].forEach((st) => { try { Object.keys(st).filter((k) => k.startsWith('laporanMT:')).forEach((k) => st.removeItem(k)); } catch (e) {} }); Object.keys(prefs).forEach((k) => delete prefs[k]); }
async function safeRun(auto) {
  try { await run(auto); }
  catch (e) {
    console.warn('[Laporan MT] gagal, mereset data tersimpan:', e);
    resetStored(); if (box) { box.remove(); box = null; }
    try { await run(auto); } catch (e2) { console.error('[Laporan MT]', e2); if (!auto) alert('Laporan MT gagal dibuka: ' + (e2 && e2.message)); }
  }
}
window.__LaporanMT = () => safeRun();
safeRun();
})();
