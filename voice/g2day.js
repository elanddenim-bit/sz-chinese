// =========================================================
// 🕶 G2 오늘 — Even Realities G2 안경에 '아침 화면'과 '다음 일정' (GET /g2/day · POST /g2/day/data)
//  2026-12-11 소유자: 출근 전(07:00) 아침 화면 + 낮에는 다음 일정만, 탭하면 그다음. 15분마다 새로 받음(안경↔폰 BLE 가 좁아서).
//  GET  /g2/day          → 302 /g2 (화면은 voice/g2app.js, 통역과 한 앱). 데이터는 주인 전용(usage:owner)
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

// 화면은 2026-12-11 통역과 합쳐 voice/g2app.js 의 G2_APP_HTML 로 옮김(GET /g2). GET /g2/day 는 /g2 로 넘김.
