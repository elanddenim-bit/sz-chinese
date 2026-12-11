// =========================================================
// 🕶 G2 오늘 — Even Realities G2 안경에 '아침 화면'과 '다음 일정' (GET /g2/day · POST /g2/day/data)
//  2026-12-11 소유자: 출근 전(07:00) 아침 화면 + 낮에는 다음 일정만, 탭하면 그다음. 15분마다 새로 받음(안경↔폰 BLE 가 좁아서).
//  GET  /g2/day          Even Hub 미니앱 화면(폰) + 안경 576×288 글자 화면. 초대 코드 pb-code(박비서와 같음), 주인 전용(usage:owner)
//  POST /g2/day/data     본문 {code}(text/plain JSON — 미리 묻기(preflight) 없이) → {today, dow, hm, todos{total,done,high}, first, events[], allday[], brief[3], at}
//                        CORS 는 * — 비공개 빌드(.ehpk)로 올린 앱의 출처(origin)를 미리 알 수 없어서. 인증은 본문의 초대 코드 + 주인 해시.
//  데이터: To-Do-List(Supabase workdata, 공간 코드 KV todo:ws — todo.js loadDb) · 출장 브리핑 KV brief:<해시> trips · Open-Meteo 광저우 날씨(캐시 30분)
//  아침 요약 3줄은 코드가 만든다(AI 없음): 날씨 → 출장(오늘·내일) 또는 종일 일정 → 중요 할 일. Claude Duet 아침 브리핑은 서버에서 읽을 수 없음.
//  안경 화면은 9줄까지(시뮬레이터 기준 10줄째는 잘림).
//  안경 조작: 탭 = 아침 화면이면 다음 일정 / 다음 일정이면 그다음 · 위로 스와이프 = 앞으로(맨 앞이면 아침 화면) · 아래로 = 그다음 · 두 번 탭 = 닫기
//  비공개 빌드: voice/g2pack/build.mjs 가 이 화면을 SDK 와 함께 dist/ 로 풀어 놓음 → evenhub pack → hub.evenrealities.com Builds 에 업로드
//  [필수] Anthropic 호출 없음, 외부 CDN 없음(SDK 는 /g2-sdk.js 같은 도메인).
// =========================================================
import { loadDb } from "./todo.js";
import { BRUTAL_CSS } from "./brutal.js";

const DRE = /^\d{4}-\d{2}-\d{2}$/;
const DOW = "일월화수목금토";
const pad2 = (n) => String(n).padStart(2, "0");
const cnIso = (ms) => new Date((ms || Date.now()) + 8 * 3600e3).toISOString();
const addDays = (d, n) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dowOf = (d) => DOW[new Date(d + "T00:00:00Z").getUTCDay()];
const hmAdd = (hm, min) => { const [h, m] = hm.split(":").map(Number); const x = Math.min(23 * 60 + 59, h * 60 + m + min); return pad2(Math.floor(x / 60)) + ":" + pad2(x % 60); };
const HDR = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const out = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: HDR });

// "제목 (~15:00) @장소" → {title, place, end}
function parseTitle(raw) {
  let s = String(raw || "").replace(/\s+/g, " ").trim(), place = "", end = "";
  const m = s.match(/\(~\s*(\d{1,2}):(\d{2})\)/);
  if (m) { end = pad2(+m[1]) + ":" + m[2]; s = s.replace(m[0], " ").replace(/\s+/g, " ").trim(); }
  const i = s.lastIndexOf(" @");
  if (i > 0) { place = s.slice(i + 2).trim(); s = s.slice(0, i).trim(); }
  else if (s.startsWith("@")) { place = s.slice(1).trim(); s = place; }
  return { title: s.slice(0, 80), place: place.slice(0, 60), end };
}

async function weather() {
  try {
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=23.13&longitude=113.32&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=Asia%2FShanghai&forecast_days=1",
      { cf: { cacheTtl: 1800, cacheEverything: true }, signal: AbortSignal.timeout(6000) });
    const x = (await r.json()).daily;
    if (!x || !x.time || !x.time.length) return "";
    const c = x.weather_code[0];
    const w = c === 0 ? "맑음" : c <= 3 ? "구름" : c <= 48 ? "안개" : c <= 57 ? "이슬비" : c <= 67 ? "비" : c <= 77 ? "눈" : c <= 82 ? "소나기" : c <= 86 ? "눈" : "뇌우";
    const rain = x.precipitation_probability_max[0];
    return "광저우 " + w + " " + Math.round(x.temperature_2m_min[0]) + "~" + Math.round(x.temperature_2m_max[0]) + "°" + (rain != null && rain >= 20 ? " · 강수 " + rain + "%" : "");
  } catch { return ""; }
}

function tripLine(trips, today) {
  const tom = addDays(today, 1);
  const legs = (Array.isArray(trips) ? trips : []).filter((x) => x && !x.stayOnly && (x.d === today || x.d === tom));
  const go = legs.find((x) => x.how !== "stay") || null;
  if (go) {
    const route = [go.from, go.to].filter(Boolean).join("→");
    return "출장 " + (go.d === today ? "오늘" : "내일") + (go.t ? " " + go.t : "") + (go.no ? " " + go.no : "") + (route ? " " + route : "");
  }
  const st = legs.find((x) => x.d === today && x.how === "stay");
  return st ? "출장 중 · " + (st.to || st.from || "") : "";
}

export async function g2DayData(env, h) {
  let o = await env.KV.get("usage:owner");
  if (!o) { await env.KV.put("usage:owner", h); o = h; }
  if (o !== h) return { error: "not_owner", detail: "G2 오늘은 주인만 볼 수 있어요." };
  const k = await env.KV.get("todo:ws");
  if (!k) return { error: "no_todo", detail: "TO-DO 공간 코드가 서버에 없어요(todo:ws)." };
  const [db, wx, bdoc] = await Promise.all([loadDb(k).catch(() => null), weather(), env.KV.get("brief:" + h, "json").catch(() => null)]);
  if (!db) return { error: "todo_read", detail: "TO-DO 를 못 읽었어요." };

  const iso = cnIso(), today = iso.slice(0, 10), hm = iso.slice(11, 16);
  const events = [], allday = [];
  // 오늘~6일 뒤: 시각 있는 TO-DO(안 끝난 것) + 시각이 앞에 붙은 일정, 종일 일정은 오늘 것만
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    for (const t of ((db.days || {})[d] || {}).todos || []) {
      if (!t || t.done || !/^\d{1,2}:\d{2}$/.test(t.time || "")) continue;
      const tm = pad2(+t.time.split(":")[0]) + ":" + t.time.split(":")[1], p = parseTitle(t.text);
      events.push({ d, t: tm, end: p.end > tm ? p.end : hmAdd(tm, 30), title: p.title, place: p.place, hi: t.priority === "high" ? 1 : 0 });
    }
  }
  const hi7 = addDays(today, 6);
  for (const s of db.sched || []) {
    if (!s || !DRE.test(s.start || "") || !DRE.test(s.end || "") || s.end < today || s.start > hi7) continue;
    const tm = String(s.title || "").match(/^(\d{1,2}):(\d{2})\s+(.*)$/);
    if (tm && s.start >= today) {
      const p = parseTitle(tm[3]), t = pad2(+tm[1]) + ":" + tm[2];
      events.push({ d: s.start, t, end: p.end > t ? p.end : hmAdd(t, 60), title: p.title, place: p.place, hi: 0 });
    } else if (s.start <= today) {
      const p = parseTitle(tm ? tm[3] : s.title);
      allday.push({ title: p.title, place: p.place, to: s.end !== today ? s.end : "" });
    }
  }
  events.sort((a, b) => (a.d + a.t).localeCompare(b.d + b.t));
  const firstToday = events.find((e) => e.d === today) || null;
  const upcoming = events.filter((e) => e.d > today || e.end > hm).slice(0, 14);

  const td = (((db.days || {})[today] || {}).todos || []).filter(Boolean);
  const todos = { total: td.length, done: td.filter((t) => t.done).length, high: td.filter((t) => !t.done && t.priority === "high").length };
  const highs = td.filter((t) => !t.done && t.priority === "high").map((t) => parseTitle(t.text).title);
  const opens = td.filter((t) => !t.done).map((t) => parseTitle(t.text).title);

  const brief = [];
  if (wx) brief.push(wx);
  const trip = tripLine(bdoc && bdoc.trips, today);
  if (trip) brief.push(trip);
  else if (allday.length) brief.push("종일 · " + allday[0].title + (allday.length > 1 ? " 외 " + (allday.length - 1) : ""));
  if (highs.length) brief.push("중요 · " + highs[0] + (highs.length > 1 ? " 외 " + (highs.length - 1) + "건" : ""));
  else if (opens.length) brief.push("할 일 · " + opens[0] + (opens.length > 1 ? " 외 " + (opens.length - 1) + "건" : ""));
  const lastToday = events.filter((e) => e.d === today).pop();
  if (brief.length < 3 && lastToday) brief.push("오늘 마지막 일정 " + lastToday.t);
  if (brief.length < 3 && trip && allday.length) brief.push("종일 · " + allday[0].title);

  return { ok: true, at: Date.now(), today, dow: dowOf(today), hm, todos, first: firstToday, events: upcoming, allday: allday.slice(0, 4), brief: brief.slice(0, 3) };
}

// worker.js 에서 다른 라우트보다 먼저 부름 — 자기 CORS(*)를 씀
export async function g2DayRoute(req, env, allowed, hash) {
  if (req.method === "OPTIONS") return new Response(null, { headers: HDR });
  if (req.method !== "POST") return out({ error: "not_found" }, 404);
  let b = {};
  try { b = JSON.parse(await req.text()); } catch { return out({ error: "bad_json" }, 400); }
  if (!allowed(env, b.code)) return out({ error: "not_allowed" }, 403);
  try {
    const r = await g2DayData(env, await hash(String(b.code).trim()));
    return out(r, r.error === "not_owner" ? 403 : r.error ? 502 : 200);
  } catch (e) { return out({ error: "server", detail: String((e && e.message) || e).slice(0, 160) }, 500); }
}

export const G2DAY_HTML = String.raw`<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#EFE8DE">
<title>G2 오늘</title>
<style>${BRUTAL_CSS}
main{max-width:640px;margin:0 auto;padding:14px 16px calc(env(safe-area-inset-bottom) + 40px)}
pre#lens{background:#061209;border:var(--bw) solid var(--k);box-shadow:var(--sh) var(--sh) 0 var(--sh-c);color:#38ff6e;border-radius:var(--rad);padding:10px 12px;font:12px/1.38 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;min-height:150px;margin:0}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.st{font:13px/1.5 var(--body);color:var(--k2);margin-top:10px;min-height:20px}
.hint{font:13px/1.7 var(--body);color:var(--k2);margin-top:8px}
.hint b{color:var(--k)}
.hide{display:none}
#gate p{margin:0 0 10px}
</style></head><body>
<header class="bh"><a class="bq" href="https://voice.zhnote.net/hub" aria-label="도구함">‹</a><div style="flex:1"><h1 class="ttl ko">G2 오늘</h1><div class="sub" id="conn">연결 중…</div></div></header>
<div class="bz"></div>
<main>
  <section id="gate" class="bc hide"><p id="gmsg">박비서 초대 코드를 넣어 주세요</p><input class="bi" id="ci" placeholder="초대 코드" autocomplete="off"><div class="row"><button class="bb o" id="cs">열기</button></div></section>
  <section id="app" class="hide">
    <div class="bl"><b>안경 화면</b><small id="mode"></small></div>
    <pre id="lens"></pre>
    <div class="row">
      <button class="bb y" id="vMorning">아침 화면</button>
      <button class="bb" id="vNext">다음 일정</button>
      <button class="bb o" id="rf">지금 새로 받기</button>
      <button class="bp" id="cc">코드 바꾸기</button>
    </div>
    <div class="st" id="st"></div>
    <div class="bl"><b>쓰는 법</b></div>
    <div class="hint">
      <b>탭</b> — 아침 화면에서는 다음 일정으로, 다음 일정에서는 그다음 일정으로<br>
      <b>위로 스와이프</b> — 하나 앞으로(맨 앞이면 아침 화면) · <b>아래로</b> — 그다음<br>
      <b>두 번 탭</b> — 닫기 · 15분마다, 그리고 앱으로 돌아올 때 새로 받습니다<br>
      9시 반 전에 열면 아침 화면, 그 뒤에는 다음 일정부터 보여 줍니다.
    </div>
  </section>
</main>
<script type="module">
import { waitForEvenAppBridge, TextContainerProperty, CreateStartUpPageContainer, TextContainerUpgrade } from '/g2-sdk.js';

var API = 'https://voice.zhnote.net';
if (location.hostname !== 'voice.zhnote.net') { var bk = document.querySelector('a.bq'); if (bk) bk.style.visibility = 'hidden'; }
var REFRESH = 15 * 60e3;
var $ = function (i) { return document.getElementById(i); };
var CODE = '';
try { CODE = localStorage.getItem('pb-code') || ''; } catch (e) {}
try { var q = new URLSearchParams(location.search).get('code'); if (q) { CODE = q.trim(); localStorage.setItem('pb-code', CODE); } } catch (e) {}

var D = null, lastOk = 0, err = '', loading = false;
var view = '', idx = 0, chosen = false, sent = '', bridge = null, pageReady = false, scrollLock = 0;
try { var c = JSON.parse(localStorage.getItem('g2day-cache') || 'null'); if (c && c.data) { D = c.data; lastOk = c.t || 0; } } catch (e) {}

// ---------- 글자 폭(안경 firmware 글꼴 어림: 좁은 글자 13px, 한글·한자 24px) ----------
var W = 556;
function cw(ch) { var c = ch.charCodeAt(0); if (c === 32) return 7; if (c < 0x2E80) return 13; return 24; }
function px(s) { var w = 0; for (var i = 0; i < s.length; i++) w += cw(s.charAt(i)); return w; }
function fit(s, maxPx) {
  s = String(s == null ? '' : s).replace(/[\n\r\t]+/g, ' ');
  maxPx = maxPx || W;
  if (px(s) <= maxPx) return s.replace(/ +$/, '');
  var o = '', w = 0, lim = maxPx - 13;
  for (var i = 0; i < s.length; i++) { var c = cw(s.charAt(i)); if (w + c > lim) break; o += s.charAt(i); w += c; }
  return o.replace(/ +$/, '') + '…';
}
function wrap(s, maxLines) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  var lines = [], cur = '', w = 0, i;
  for (i = 0; i < s.length; i++) {
    var ch = s.charAt(i), c = cw(ch);
    if (ch === ' ' && !cur) continue;
    if (w + c > W - 13) { lines.push(cur.replace(/\s+$/, '')); cur = ''; w = 0; if (lines.length >= maxLines) break; if (ch === ' ') continue; }
    cur += ch; w += c;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (px(s) > (W - 13) * maxLines && lines.length) lines[lines.length - 1] = fit(lines[lines.length - 1] + '…');
  return lines.slice(0, maxLines);
}
function rule(head) { return head; } // 가로줄(─)은 시뮬레이터에서 폭이 커서 줄이 넘어가 뺌

// ---------- 시간 ----------
function cnNow() { var s = new Date(Date.now() + 8 * 3600e3).toISOString(); return { d: s.slice(0, 10), hm: s.slice(11, 16) }; }
function mins(d, hm) { return Date.parse(d + 'T' + hm + ':00Z') / 60000; }
function dayLabel(d) {
  var n = cnNow();
  if (d === n.d) return '오늘';
  var t = new Date(Date.parse(n.d + 'T00:00:00Z') + 86400e3).toISOString().slice(0, 10);
  var dw = '일월화수목금토'.charAt(new Date(d + 'T00:00:00Z').getUTCDay());
  if (d === t) return '내일(' + dw + ')';
  return (+d.slice(5, 7)) + '/' + (+d.slice(8, 10)) + '(' + dw + ')';
}
function rel(e) {
  var n = cnNow(), now = mins(n.d, n.hm), st = mins(e.d, e.t), en = mins(e.d, e.end || e.t);
  if (st <= now && now < en) return '지금 진행 중';
  var m = st - now;
  if (m < 5) return '곧 시작';
  if (m < 60) return '약 ' + Math.round(m / 5) * 5 + '분 뒤';
  if (e.d !== n.d) return dayLabel(e.d);
  var h = Math.floor(m / 60), r = m % 60;
  return h + '시간' + (r >= 30 ? ' 반' : '') + ' 뒤';
}
function upcoming() {
  if (!D || !D.events) return [];
  var n = cnNow();
  return D.events.filter(function (e) { return e.d > n.d || (e.d === n.d && (e.end || e.t) > n.hm); });
}
function hmOf(t) { var s = new Date(t + 8 * 3600e3).toISOString(); return s.slice(11, 16); }
function staleTag() {
  if (err && lastOk) return '! ' + hmOf(lastOk) + ' 기준';
  if (lastOk && Date.now() - lastOk > 40 * 60e3) return '! ' + hmOf(lastOk) + ' 기준';
  return '';
}

// ---------- 안경 글 ----------
function morningLines() {
  var n = cnNow(), o = [];
  var head = '아침 · ' + (+n.d.slice(5, 7)) + '/' + (+n.d.slice(8, 10)) + '(' + '일월화수목금토'.charAt(new Date(n.d + 'T00:00:00Z').getUTCDay()) + ')';
  var st = staleTag(); if (st) head += ' ' + st;
  o.push(rule(head));
  if (!D) { o.push(err ? '못 받았어요: ' + fit(err, 400) : '불러오는 중…'); return o; }
  var td = D.today === n.d ? D.todos : null;
  if (td) o.push('오늘 할 일 ' + td.total + '개' + (td.high ? ' · 중요 ' + td.high : '') + (td.done ? ' · 끝 ' + td.done : ''));
  else o.push('오늘 할 일 —');
  var f = D.today === n.d ? D.first : null;
  if (f) {
    o.push(fit('첫 일정 ' + f.t + ' ' + f.title));
    if (f.place) o.push(fit('   @ ' + f.place));
  } else {
    var u = upcoming()[0];
    o.push(u ? fit('오늘 정한 시각 없음 · 다음 ' + dayLabel(u.d) + ' ' + u.t) : '오늘 정한 시각 일정 없음');
  }
  o.push('');
  var b = D.brief || [];
  for (var i = 0; i < b.length; i++) o.push(fit('· ' + b[i]));
  while (o.length < 8) o.push('');
  o.push('탭: 다음 일정');
  return o.slice(0, 9);
}
function nextLines() {
  var o = [], list = upcoming(), st = staleTag();
  if (!D) { o.push(rule('다음 일정')); o.push(err ? '못 받았어요: ' + fit(err, 400) : '불러오는 중…'); return o; }
  if (!list.length) {
    o.push(rule('다음 일정' + (st ? ' ' + st : '')));
    o.push('7일 안에 시각 정한 일정이 없어요');
    return o;
  }
  if (idx >= list.length) idx = 0;
  var e = list[idx];
  o.push(rule((idx ? '그다음 ' + (idx + 1) + '/' + list.length : '다음 일정') + ' · ' + rel(e) + (st ? ' ' + st : '')));
  o.push(fit(dayLabel(e.d) + ' ' + e.t + (e.end ? '~' + e.end : '') + (e.hi ? '  [중요]' : '')));
  var tl = wrap(e.title, 2);
  for (var i = 0; i < tl.length; i++) o.push(tl[i]);
  if (e.place) o.push(fit('@ ' + e.place));
  o.push('');
  var nx = list[idx + 1];
  if (nx) o.push(fit('그다음 ' + (nx.d !== e.d ? dayLabel(nx.d) + ' ' : '') + nx.t + ' ' + nx.title));
  var n = cnNow(), left = list.filter(function (x) { return x.d === n.d; }).length;
  var td = D.today === n.d ? D.todos : null;
  o.push('오늘 남은 일정 ' + left + (td ? ' · 할 일 끝 ' + td.done + '/' + td.total : ''));
  while (o.length < 8) o.push('');
  o.push(nx ? '탭: 그다음 · 두 번 탭: 닫기' : '탭: 처음으로 · 두 번 탭: 닫기');
  return o.slice(0, 9);
}
function lensText() {
  if (!CODE) return rule('G2 오늘') + '\n폰 화면에서 초대 코드를 넣어 주세요';
  return (view === 'morning' ? morningLines() : nextLines()).join('\n');
}
function render(force) {
  if (!view) view = cnNow().hm < '09:30' ? 'morning' : 'next';
  var txt = lensText();
  $('lens').textContent = txt;
  $('mode').textContent = view === 'morning' ? '아침 화면' : '다음 일정';
  $('vMorning').className = 'bb' + (view === 'morning' ? ' y' : '');
  $('vNext').className = 'bb' + (view === 'next' ? ' y' : '');
  if (bridge && pageReady && (force || txt !== sent)) {
    sent = txt;
    try { var p = bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: 1, containerName: 'main', content: txt })); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
}
function note(s) { $('st').textContent = s || ''; }

// ---------- 서버 ----------
function load(why) {
  if (!CODE || loading) return;
  loading = true; note('받는 중…');
  var ac = new AbortController(), to = setTimeout(function () { ac.abort(); }, 20000);
  fetch(API + '/g2/day/data', { method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ code: CODE }), signal: ac.signal })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j && j.error === 'not_allowed') { badCode(); throw new Error('초대 코드가 맞지 않아요'); }
      if (j && j.error) throw new Error(j.detail || j.error);
      D = j; lastOk = Date.now(); err = '';
      try { localStorage.setItem('g2day-cache', JSON.stringify({ t: lastOk, data: j })); } catch (e) {}
      note('받음 ' + hmOf(lastOk) + (why ? ' · ' + why : ''));
    })
    .catch(function (e) { err = e && e.name === 'AbortError' ? '서버 응답 없음' : String((e && e.message) || e).slice(0, 60); note('오류: ' + err + (lastOk ? ' — ' + hmOf(lastOk) + ' 받은 것으로 보여 줍니다' : '')); })
    .then(function () { clearTimeout(to); loading = false; render(); });
}
function maybeLoad(why) { if (Date.now() - lastOk > 5 * 60e3) load(why); else render(); }

// ---------- 안경 이벤트 ----------
function onKey(type) {
  var now = Date.now();
  if (type === 3) { try { bridge.shutDownPageContainer(1); } catch (e) {} return; }
  if (type === 4) { maybeLoad('돌아옴'); return; }
  if (type === 5 || type === 6 || type === 7 || type === 8 || type === 9 || type === 10) return;
  var n = upcoming().length;
  if (type === 1 || type === 2) {
    if (now - scrollLock < 350) return;
    scrollLock = now; chosen = true;
    if (type === 1) { if (view === 'next' && idx > 0) idx--; else { view = 'morning'; idx = 0; } }
    else { if (view === 'morning') { view = 'next'; idx = 0; } else if (idx < n - 1) idx++; }
    render(); return;
  }
  // 탭(0 또는 없음)
  chosen = true;
  if (view === 'morning') { view = 'next'; idx = 0; }
  else idx = idx < n - 1 ? idx + 1 : 0;
  render();
}

function initGlasses() {
  var done = false;
  waitForEvenAppBridge().then(function (b) {
    bridge = b;
    $('conn').textContent = '안경 연결됨';
    var pre = CODE ? Promise.resolve(CODE) : Promise.resolve(b.getLocalStorage('pb-code')).catch(function () { return ''; });
    return pre.then(function (c) {
      if (!CODE && c) { CODE = String(c).trim(); try { localStorage.setItem('pb-code', CODE); } catch (e) {} showApp(); load('시작'); }
      if (!view) view = cnNow().hm < '09:30' ? 'morning' : 'next';
      sent = lensText();
      return b.createStartUpPageContainer(new CreateStartUpPageContainer({
        containerTotalNum: 1,
        textObject: [new TextContainerProperty({ xPosition: 0, yPosition: 0, width: 576, height: 288, borderWidth: 0, borderColor: 5, paddingLength: 4,
          containerID: 1, containerName: 'main', content: sent, isEventCapture: 1, textColor: 4 })]
      }));
    });
  }).then(function (res) {
    if (done) return; done = true;
    pageReady = (res === 0 || res === 'APP_REQUEST_CREATE_PAGE_SUCCESS' || res === true);
    $('conn').textContent = pageReady ? '안경 준비됨' : '안경 화면 생성 실패';
    bridge.onEvenHubEvent(function (ev) {
      if (!ev || ev.audioEvent) return;
      var et = ev.sysEvent ? ev.sysEvent.eventType : (ev.textEvent ? ev.textEvent.eventType : undefined);
      onKey(et == null ? 0 : et);
    });
    render(true);
  }).catch(function () { if (done) return; done = true; $('conn').textContent = '폰 미리보기'; render(); });
  setTimeout(function () { if (!done) { $('conn').textContent = '웹 미리보기 (안경 없음)'; } }, 4000);
}

function showApp() { $('gate').className = 'bc hide'; $('app').className = ''; render(); }
function gate(msg) { $('gmsg').textContent = msg || '박비서 초대 코드를 넣어 주세요'; $('ci').value = ''; $('gate').className = 'bc'; $('app').className = 'hide'; }
// 서버가 코드를 거절하면 저장된 코드를 지우고 다시 넣는 칸을 보여 줌
function badCode() {
  CODE = '';
  try { localStorage.removeItem('pb-code'); } catch (e) {}
  try { if (bridge) bridge.setLocalStorage('pb-code', ''); } catch (e) {}
  gate('초대 코드가 맞지 않아요. 다시 넣어 주세요');
}
$('cs').onclick = function () {
  var v = $('ci').value.trim(); if (!v) return;
  CODE = v;
  try { localStorage.setItem('pb-code', CODE); } catch (e) {}
  try { if (bridge) bridge.setLocalStorage('pb-code', CODE); } catch (e) {}
  showApp(); load('처음');
};
$('ci').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('cs').click(); });
$('vMorning').onclick = function () { chosen = true; view = 'morning'; idx = 0; render(); };
$('vNext').onclick = function () { chosen = true; view = 'next'; idx = 0; render(); };
$('rf').onclick = function () { load('직접'); };
$('cc').onclick = function () { gate('새 초대 코드를 넣어 주세요'); };
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') maybeLoad('돌아옴'); });
setInterval(function () { load('15분'); }, REFRESH);
// 1분마다 화면만 다시 계산(지난 일정 넘기기·'약 n분 뒤') — 글이 바뀔 때만 안경에 보냄
setInterval(function () {
  var n = cnNow();
  if (!chosen && view === 'morning' && n.hm >= '09:30') view = 'next';
  render();
}, 60e3);

if (CODE) { showApp(); load('시작'); } else gate();
render();
initGlasses();
</script>
</body></html>`;
