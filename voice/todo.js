// 📅 데일리 업무 체크(To-Do-List 저장소) ↔ 캘린더 (2026-10-19)
//  ① GET /todo/ics?k=<공간 코드> → live ICS(아이폰 구독용)
//  ② POST /todo/sync {k} / POST /todo/status {k} / 크론 todoCron — 네이버 캘린더에 CalDAV 로 직접 추가·수정·삭제(네이버 위젯용, 소유자 선택 B)
//     시크릿 NAVER_ID·NAVER_PW(2단계 인증 켜면 앱 비밀번호), 선택 NAVER_CAL(캘린더 이름, 기본 '업무 일정', 띄어쓰기 무시 — 네이버 웹에서 먼저 만들어 둠. Workers fetch 는 MKCALENDAR 불가).
//     네이버 '해외 로그인 차단'은 꺼져 있어야 함(Cloudflare 는 해외). 공간 코드는 KV todo:ws 에(크론이 쓰려고), 진행 상태 KV todo:sync {map{uid:해시}, cal, at, ok, err}.
//     서버 → 네이버 한 방향. 관리 대상 UID 는 *@eland-dailywork 뿐이라 다른 일정은 건드리지 않음. 한 번에 최대 40건(무료 플랜 서브리퀘스트 50), 남으면 다음 호출·크론.
const SUPA_URL = "https://emoblnrvyqezitvymwbr.supabase.co";
const SUPA_KEY = "sb_publishable_vA-lhwZUr9FS-2YGrQHNFA_I1ixtCmk";
const CALDAV = "https://caldav.calendar.naver.com";
const PRI = { high: "🔴 ", mid: "🟡 ", low: "" };
const MAX_OPS = 40;

function esc(t) { return String(t || "").replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
function fold(line) { // RFC5545 75옥텟 접기
  const out = []; let cur = "";
  for (const ch of line) { if (new TextEncoder().encode(cur + ch).length > 72) { out.push(cur); cur = " " + ch; } else cur += ch; }
  out.push(cur); return out.join("\r\n");
}
function nextDay(d) { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); }
function fnv(s) { let h = 0x811c9dc5; for (const c of new TextEncoder().encode(s)) { h ^= c; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); }
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const okKey = (k) => k.length >= 10 && k.length <= 80 && /^[\w-]+$/.test(k);

export async function loadDb(k) {
  const r = await fetch(SUPA_URL + "/rest/v1/workdata?id=eq." + encodeURIComponent(k) + "&select=data", {
    headers: { apikey: SUPA_KEY, authorization: "Bearer " + SUPA_KEY, "x-ws": k }, cf: { cacheTtl: 0 } });
  if (!r.ok) throw new Error("supabase " + r.status);
  const rows = await r.json().catch(() => []);
  return (rows[0] && rows[0].data) || null;
}

// DB → 이벤트 목록 [{uid, lines[]}] (일정 종일·기간 + 시각 있는 TO-DO 30분 블록, ±60일)
function buildEvents(db) {
  const ev = [];
  for (const s of db.sched || []) {
    if (!s || !DATE_RE.test(s.start || "") || !DATE_RE.test(s.end || "")) continue;
    ev.push({ uid: s.id + "@eland-dailywork", lines: ["DTSTART;VALUE=DATE:" + s.start.replace(/-/g, ""), "DTEND;VALUE=DATE:" + nextDay(s.end).replace(/-/g, ""), "SUMMARY:" + esc(s.title)] });
  }
  const now = Date.now(), lo = new Date(now - 60 * 86400e3).toISOString().slice(0, 10), hi = new Date(now + 60 * 86400e3).toISOString().slice(0, 10);
  for (const [d, day] of Object.entries(db.days || {})) {
    if (!DATE_RE.test(d) || d < lo || d > hi) continue;
    for (const t of (day && day.todos) || []) {
      if (!t || !/^\d{1,2}:\d{2}$/.test(t.time || "")) continue;
      const [h, m] = t.time.split(":").map(Number); if (h > 23 || m > 59) continue;
      const st = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8), h - 8, m)); // 중국 시각 → UTC
      const z = (x) => x.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
      const lines = ["DTSTART:" + z(st), "DTEND:" + z(new Date(st.getTime() + 30 * 60e3)), "SUMMARY:" + esc((t.done ? "✓ " : (PRI[t.priority] || "")) + t.text)];
      if (t.doneNote) lines.push("DESCRIPTION:" + esc(t.doneNote));
      ev.push({ uid: "todo-" + t.id + "@eland-dailywork", lines });
    }
  }
  return ev;
}
function vevent(e, stamp) { return ["BEGIN:VEVENT", "UID:" + e.uid, "DTSTAMP:" + stamp].concat(e.lines.map(fold)).concat(["END:VEVENT"]); }
const STAMP = () => new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";

export async function todoIcs(url) {
  const k = String(url.searchParams.get("k") || "").trim();
  if (!okKey(k)) return new Response("bad key", { status: 400 });
  let db; try { db = await loadDb(k); } catch (e) { return new Response(e.message, { status: 502 }); }
  if (!db) return new Response("not found", { status: 404 });
  const stamp = STAMP();
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ELAND GZ//DailyWorkCheck Live//KO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:업무 일정", "X-WR-TIMEZONE:Asia/Shanghai", "REFRESH-INTERVAL;VALUE=DURATION:PT15M", "X-PUBLISHED-TTL:PT15M"];
  for (const e of buildEvents(db)) L.push(...vevent(e, stamp));
  L.push("END:VCALENDAR");
  return new Response(L.join("\r\n") + "\r\n", { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store", "content-disposition": "inline; filename=\"work.ics\"" } });
}

/* ---------- CalDAV(네이버) ---------- */
function auth(env) { return "Basic " + btoa(env.NAVER_ID + ":" + env.NAVER_PW); }
async function dav(env, method, url, headers, body) {
  const r = await fetch(url, { method, headers: Object.assign({ authorization: auth(env), "user-agent": "sz-voice-todo/1.0" }, headers || {}), body });
  const text = await r.text().catch(() => "");
  return { status: r.status, text, etag: r.headers.get("etag") };
}
const abs = (href) => (href.startsWith("http") ? href : CALDAV + href);
function pick(xml, tag) { const m = xml.match(new RegExp("<(?:[\\w-]+:)?" + tag + "[^>]*>\\s*<(?:[\\w-]+:)?href[^>]*>([^<]+)<", "i")); return m ? m[1].trim() : ""; }
function responses(xml) { return xml.split(/<(?:[\w-]+:)?response[\s>]/i).slice(1); }

async function discover(env) {
  const name = (env.NAVER_CAL || "업무 일정").trim();
  const P = (url, depth, body) => dav(env, "PROPFIND", url, { depth: String(depth), "content-type": "application/xml; charset=utf-8" }, body);
  let r = await P(CALDAV + "/", 0, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>');
  if (r.status === 401) throw new Error("네이버 로그인 실패(401) — NAVER_ID/NAVER_PW 또는 해외 로그인 차단 확인");
  if (r.status >= 400 && r.status !== 207) throw new Error("CalDAV 루트 " + r.status);
  const principal = pick(r.text, "current-user-principal");
  if (!principal) throw new Error("principal 을 찾지 못함: " + r.text.slice(0, 200));
  r = await P(abs(principal), 0, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>');
  const home = pick(r.text, "calendar-home-set");
  if (!home) throw new Error("calendar-home 을 찾지 못함: " + r.text.slice(0, 200));
  r = await P(abs(home), 1, '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:displayname/><d:resourcetype/><d:current-user-privilege-set/></d:prop></d:propfind>');
  const cals = [], homeAbs = abs(home).replace(/\/?$/, "/");
  for (const x of responses(r.text)) {
    const href = ((x.match(/<(?:[\w-]+:)?href[^>]*>([^<]+)</i) || [])[1] || "").trim();
    if (!href) continue;
    const full = abs(href).replace(/\/?$/, "/");
    if (full === homeAbs) continue;                                   // 홈 자신
    const isCal = /<(?:[\w-]+:)?calendar[\s/>]/i.test(x);             // <C:calendar xmlns:C="…"/> 처럼 속성이 붙어도
    const dn = ((x.match(/<(?:[\w-]+:)?displayname[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?displayname>/i) || [])[1] || "")
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).trim();
    if (!isCal && !dn) continue;
    cals.push({ href: full, name: dn || decodeURIComponent(href.split("/").filter(Boolean).pop() || ""), isCal });
  }
  const norm = (x) => String(x || "").replace(/\s+/g, "").toLowerCase(); // "업무 일정" = "업무일정"
  const hit = cals.find((c) => c.name === name) || cals.find((c) => norm(c.name) === norm(name));
  if (hit) return { href: hit.href, name: hit.name, cals: cals.map((c) => c.name) };
  // Cloudflare fetch 는 MKCALENDAR 를 못 보냄 → 네이버 웹에서 만들어 달라고 안내(찾은 이름을 그대로 보여 줌)
  throw new Error("네이버에서 '" + name + "' 캘린더를 못 찾았어요. 찾은 캘린더: " + (cals.map((c) => c.name).join(", ") || "(없음 · 응답 " + r.status + ")"));
}

const SYNC_KEY = "todo:sync";
async function syncDoc(env) { return (await env.KV.get(SYNC_KEY, "json")) || { map: {}, cal: null }; }

// 한 번 실행: 바뀐 것만 PUT, 없어진 것만 DELETE. 반환 {ok, left, put, del, n, err}
export async function todoSync(env, k, force) {
  if (!env.NAVER_ID || !env.NAVER_PW) return { ok: false, err: "서버에 NAVER_ID·NAVER_PW 시크릿이 없어요", noauth: true };
  const doc = await syncDoc(env);
  const save = async () => { doc.at = Date.now(); await env.KV.put(SYNC_KEY, JSON.stringify(doc)); };
  try {
    const db = await loadDb(k); if (!db) throw new Error("공간 코드에 데이터가 없어요");
    await env.KV.put("todo:ws", k);
    const want = {}; for (const e of buildEvents(db)) want[e.uid] = { e, h: fnv(e.lines.join("\n")) };
    const puts = Object.keys(want).filter((u) => force || doc.map[u] !== want[u].h);
    const dels = Object.keys(doc.map).filter((u) => !want[u]);
    doc.n = Object.keys(want).length;
    if (!puts.length && !dels.length) { doc.ok = true; doc.err = ""; await save(); return { ok: true, left: 0, put: 0, del: 0, n: doc.n, cal: doc.cal && doc.cal.name, at: doc.at }; }
    if (!doc.cal) doc.cal = await discover(env);
    let put = 0, del = 0, ops = 0, lastErr = "";
    const stamp = STAMP();
    for (const u of puts) {
      if (ops >= MAX_OPS) break; ops++;
      const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ELAND GZ//DailyWorkCheck//KO"].concat(vevent(want[u].e, stamp), ["END:VCALENDAR"]).join("\r\n") + "\r\n";
      const r = await dav(env, "PUT", doc.cal.href + encodeURIComponent(u) + ".ics", { "content-type": "text/calendar; charset=utf-8" }, body);
      if (r.status === 404 && !lastErr) { doc.cal = null; lastErr = "캘린더 경로가 바뀜 — 다시 시도"; break; }
      if (r.status >= 200 && r.status < 300) { doc.map[u] = want[u].h; put++; } else lastErr = "PUT " + r.status + " " + r.text.slice(0, 120);
    }
    for (const u of dels) {
      if (ops >= MAX_OPS) break; ops++;
      const r = await dav(env, "DELETE", doc.cal ? doc.cal.href + encodeURIComponent(u) + ".ics" : CALDAV, {});
      if ((r.status >= 200 && r.status < 300) || r.status === 404) { delete doc.map[u]; del++; } else lastErr = "DELETE " + r.status;
    }
    const left = Object.keys(want).filter((u) => doc.map[u] !== want[u].h).length + Object.keys(doc.map).filter((u) => !want[u]).length;
    doc.ok = !lastErr; doc.err = lastErr; doc.left = left; await save();
    return { ok: !lastErr, left, put, del, n: doc.n, cal: doc.cal && doc.cal.name, err: lastErr, at: doc.at };
  } catch (e) {
    doc.ok = false; doc.err = e.message; await save();
    return { ok: false, err: e.message, at: doc.at };
  }
}

export async function todoApi(env, path, b) {
  const k = String((b && b.k) || "").trim();
  if (!okKey(k)) return { error: "bad_key" };
  if (path === "/todo/sync") { await todoAgentRun(env).catch((e) => console.log("todoAgentRun", e && e.message)); return todoSync(env, k, !!b.force); } // 🤖 대기열 먼저 반영
  if (path === "/todo/status") {
    const doc = await syncDoc(env);
    return { ok: !!doc.ok, at: doc.at || 0, n: doc.n || 0, left: doc.left || 0, err: doc.err || "", cal: doc.cal && doc.cal.name, configured: !!(env.NAVER_ID && env.NAVER_PW), bound: (await env.KV.get("todo:ws")) === k };
  }
  if (path === "/todo/reset") { await env.KV.delete(SYNC_KEY); return { ok: true }; } // 캘린더를 바꿨을 때 전부 다시 올리기
  return { error: "not_found" };
}

// 크론(*/15): 앱이 저장 직후 동기화를 못 했을 때(앱 꺼짐·네트워크) 보정. 바뀐 게 없으면 Supabase 1회 읽기로 끝.
export async function todoCron(env) {
  if (!env.NAVER_ID || !env.NAVER_PW) return;
  const k = await env.KV.get("todo:ws"); if (!k) return;
  await todoAgentRun(env).catch((e) => console.log("todoAgentRun", e && e.message)); // 🤖 Claude 대기열 → TO-DO(그다음 네이버)
  await todoSync(env, k, false);
}

// 📱 나 살피기 위젯용: 앞으로의 업무 일정(종일·기간) + 시각 있는 안 끝난 TO-DO, 가까운 순 n개 [{d,t,title,end?}]
export async function todoUpcoming(env, n) {
  const k = await env.KV.get("todo:ws"); if (!k) return [];
  const db = await loadDb(k).catch(() => null); if (!db) return [];
  const now = Date.now(), cn = new Date(now + 8 * 3600e3).toISOString(), today = cn.slice(0, 10), hm = cn.slice(11, 16);
  const out = [];
  for (const s of db.sched || []) {
    if (!s || !DATE_RE.test(s.start || "") || !DATE_RE.test(s.end || "") || s.end < today) continue;
    out.push({ d: s.start < today ? today : s.start, t: "", title: String(s.title || "").slice(0, 60), end: s.end !== s.start ? s.end : "" });
  }
  for (const [d, day] of Object.entries(db.days || {})) {
    if (!DATE_RE.test(d) || d < today) continue;
    for (const t of (day && day.todos) || []) {
      if (!t || t.done || !/^\d{1,2}:\d{2}$/.test(t.time || "")) continue;
      const tt = t.time.padStart(5, "0"); if (d === today && tt < hm) continue;
      out.push({ d, t: tt, title: String(t.text || "").slice(0, 60) });
    }
  }
  return out.sort((a, b) => (a.d + (a.t || "00:00")).localeCompare(b.d + (b.t || "00:00"))).slice(0, n || 4);
}

/* ---------- 🤖 에이전트 대기열(2026-12-11, 소유자 '대화에서 나온 일정을 자동으로 캘린더에') ----------
 * Claude(Duet)가 Cloudflare 커넥터로 D1 `todo-agent`(바인딩 TODO_Q)의 ops 표에 한 줄을 넣으면, 크론(*\/15)·앱 저장 직후 /todo/sync 가
 * 이 대기열을 To-Do-List DB(Supabase workdata, 공간 코드는 KV todo:ws)에 반영 → 같은 흐름에서 네이버 동기화. 토큰·시크릿 없음(쓰기 권한 = Cloudflare 계정).
 *  ops(id, at, op add|update|delete, line(붙여넣기 한 줄 형식), target(항목 id), fields(JSON), src, status new→done|skip|err, result(JSON), done_at)
 *   add    : line = `날짜 [HH:MM[-HH:MM]] 제목 [@장소] [!]` (앱 parseClaudeSched 와 같은 규칙) → result {id, kind, d, time}
 *   update : target + (line = 통째로 바꿀 한 줄) 또는 fields {title, date, time, priority high|mid|low, done, start, end} → result {id, kind, d}
 *   delete : target → result {id, kind}
 *  items  : 현재 일정·TO-DO 스냅샷(오늘-7 ~ +180일, 일정은 끝난 지 30일까지) — id 찾기·결과 확인용. meta: last_run, snap_at, snap_n.
 * 실행마다 DB.agSeq+1, 넣거나 고친 항목에 ag=그 번호(추가는 src:'agent'도), 지운 것은 DB.agDel [{id,v,at}] — 앱 saveAll 이 서버 agSeq 가 자기가 읽은 것보다 크면 그 번호보다 새 것만 합친 뒤 저장(덮어쓰기 방지).
 * 매일(중국 날짜) 첫 쓰기 전에 <공간 코드>-bak-agent 행에 통째 백업. */
const AG_MAX = 30;
const cnToday = (ms) => new Date((ms || Date.now()) + 8 * 3600e3).toISOString().slice(0, 10);
const pad2 = (n) => String(n).padStart(2, "0");
function agUid(now) { return now.toString(36) + Math.random().toString(36).slice(2, 6); }
async function saveDb(k, db, rowId, now) {
  if (!db || typeof db !== "object" || !db.days || typeof db.days !== "object") throw new Error("빈 DB 저장 차단");
  const r = await fetch(SUPA_URL + "/rest/v1/workdata", { method: "POST",
    headers: { apikey: SUPA_KEY, authorization: "Bearer " + SUPA_KEY, "x-ws": k, "content-type": "application/json", prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([{ id: rowId || k, data: db, updated_at: new Date(now || Date.now()).toISOString() }]) });
  if (!r.ok) throw new Error("supabase 저장 " + r.status + " " + (await r.text().catch(() => "")).slice(0, 120));
}
// 앱 parseClaudeSched 와 같은 한 줄 규칙
export function parseLine(raw, cy) {
  const dre = /^(?:(20\d{2})[-.\/])?(\d{1,2})[-.\/](\d{1,2})(?:\s*\([^)]*\))?(?:\s*[~\-–]\s*(?:(?:(20\d{2})[-.\/])?(\d{1,2})[-.\/])?(\d{1,2})(?:\s*\([^)]*\))?)?\s+/;
  const l = String(raw || "").replace(/^[\s\-•·*]+/, "").replace(/\*\*/g, "").trim();
  const m = l.match(dre); if (!m) return null;
  const nd = (y, mo, d) => y + "-" + pad2(+mo) + "-" + pad2(+d);
  const y1 = m[1] || cy, start = nd(y1, m[2], m[3]); let end = start;
  if (m[6]) { const ey = m[4] || y1, em = m[5] || m[2]; end = nd(ey, em, m[6]); if (end < start) end = nd(+ey + 1, em, m[6]); }
  if (!DATE_RE.test(start) || isNaN(Date.parse(start)) || isNaN(Date.parse(end))) return null;
  let rest = l.slice(m[0].length).trim(), pri = "mid";
  if (/\s*!$/.test(rest)) { pri = "high"; rest = rest.replace(/\s*!$/, ""); }
  const tm = rest.match(/^(\d{1,2}):(\d{2})(?:\s*[~\-–]\s*(\d{1,2}):(\d{2}))?\s+/);
  let time = "", endTime = "";
  if (tm) { if (+tm[1] > 23 || +tm[2] > 59) return null; time = pad2(+tm[1]) + ":" + tm[2]; if (tm[3]) endTime = pad2(+tm[3]) + ":" + tm[4]; rest = rest.slice(tm[0].length).trim(); }
  if (!rest) return null;
  if (time && start === end) {
    let txt = rest; if (endTime) txt = txt.replace(/(\s@|$)/, " (~" + endTime + ")$1");
    return { kind: "todo", date: start, time, text: txt, priority: pri };
  }
  return { kind: "sched", start, end, title: (time ? time + " " : "") + rest };
}
const norm40 = (t) => String(t || "").replace(/\s+/g, "").replace(/^\[(메일|위챗)\]/, "").slice(0, 40);
function findItem(db, id) {
  if (!id) return null;
  for (let i = 0; i < (db.sched || []).length; i++) if (db.sched[i] && db.sched[i].id === id) return { kind: "sched", i, s: db.sched[i] };
  for (const [d, day] of Object.entries(db.days || {})) {
    const ts = (day && day.todos) || [];
    for (let i = 0; i < ts.length; i++) if (ts[i] && ts[i].id === id) return { kind: "todo", d, i, t: ts[i] };
  }
  return null;
}
function dayOf(db, d) { if (!db.days[d] || !Array.isArray(db.days[d].todos)) db.days[d] = Object.assign({ note: "" }, db.days[d] || {}, { todos: (db.days[d] && db.days[d].todos) || [] }); return db.days[d]; }
function removeItem(db, f) { if (f.kind === "sched") db.sched.splice(f.i, 1); else db.days[f.d].todos.splice(f.i, 1); }
function putParsed(db, p, id, keep, now, isAdd) {
  if (p.kind === "todo") {
    const t = Object.assign({}, keep && keep.kind === "todo" ? { done: !!keep.t.done, doneNote: keep.t.doneNote } : {}, { id, text: p.text, priority: p.priority, time: p.time, ag: db.agSeq || 0 });
    if (t.done === undefined) t.done = false; if (!t.doneNote) delete t.doneNote;
    if (isAdd) t.src = "agent"; else if (keep && keep.kind === "todo" && keep.t.src) t.src = keep.t.src;
    dayOf(db, p.date).todos.push(t);
    return { id, kind: "todo", d: p.date, time: p.time };
  }
  db.sched.push({ id, title: p.title, start: p.start, end: p.end, ag: db.agSeq || 0, ...(isAdd ? { src: "agent" } : {}) });
  return { id, kind: "sched", d: p.start, end: p.end };
}
// 한 건 적용 → {status, result}
export function applyOp(db, op, now) {
  if (!db.sched) db.sched = []; if (!db.days) db.days = {};
  const cy = cnToday(now).slice(0, 4);
  let fields = {}; try { fields = op.fields ? JSON.parse(op.fields) : {}; } catch { return { status: "err", result: { err: "fields 가 JSON 이 아님" } }; }
  if (op.op === "add") {
    const p = parseLine(op.line, cy); if (!p) return { status: "err", result: { err: "한 줄 형식을 못 읽음" } };
    if (p.kind === "todo") {
      const dup = ((db.days[p.date] && db.days[p.date].todos) || []).find((x) => x && (x.time || "") === p.time && norm40(x.text) === norm40(p.text));
      if (dup) return { status: "skip", result: { dup: true, id: dup.id, kind: "todo", d: p.date, time: p.time } };
    } else {
      const dup = db.sched.find((x) => x && x.title === p.title && x.start === p.start && x.end === p.end);
      if (dup) return { status: "skip", result: { dup: true, id: dup.id, kind: "sched", d: p.start } };
    }
    const r = putParsed(db, p, agUid(now), null, now, true);
    db.sched.sort((a, b) => (a.start < b.start ? -1 : 1));
    return { status: "done", result: r };
  }
  const f = findItem(db, op.target);
  if (!f) return { status: "err", result: { err: "id 를 못 찾음", id: op.target || "" } };
  if (op.op === "delete") {
    removeItem(db, f);
    db.agDel = (db.agDel || []).concat([{ id: op.target, v: db.agSeq || 0, at: now }]).slice(-200);
    return { status: "done", result: { id: op.target, kind: f.kind } };
  }
  if (op.op !== "update") return { status: "err", result: { err: "알 수 없는 op" } };
  if (op.line) {
    const p = parseLine(op.line, cy); if (!p) return { status: "err", result: { err: "한 줄 형식을 못 읽음" } };
    removeItem(db, f);
    const r = putParsed(db, p, f.kind === "todo" ? f.t.id : f.s.id, f, now, false);
    if (p.kind === "sched" && f.kind === "sched" && f.s.src) db.sched[db.sched.length - 1].src = f.s.src;
    db.sched.sort((a, b) => (a.start < b.start ? -1 : 1));
    return { status: "done", result: r };
  }
  if (f.kind === "todo") {
    const t = f.t;
    if (fields.title != null) t.text = String(fields.title).slice(0, 300);
    if (fields.priority && PRI[fields.priority] !== undefined) t.priority = fields.priority;
    if (fields.done != null) t.done = !!fields.done;
    if (fields.time !== undefined) { if (fields.time === "" || fields.time === null) delete t.time; else if (/^\d{1,2}:\d{2}$/.test(fields.time)) t.time = pad2(+fields.time.split(":")[0]) + ":" + fields.time.split(":")[1]; else return { status: "err", result: { err: "time 형식" } }; }
    t.ag = db.agSeq || 0;
    let d = f.d;
    if (fields.date && fields.date !== f.d) { if (!DATE_RE.test(fields.date)) return { status: "err", result: { err: "date 형식" } }; removeItem(db, f); dayOf(db, fields.date).todos.push(t); d = fields.date; }
    return { status: "done", result: { id: t.id, kind: "todo", d, time: t.time || "" } };
  }
  const s = f.s;
  if (fields.title != null) s.title = String(fields.title).slice(0, 300);
  const st = fields.start || fields.date, en = fields.end || (fields.date && !fields.end ? (s.end === s.start ? fields.date : s.end) : null);
  if (st) { if (!DATE_RE.test(st)) return { status: "err", result: { err: "start 형식" } }; s.start = st; }
  if (en) { if (!DATE_RE.test(en)) return { status: "err", result: { err: "end 형식" } }; s.end = en; }
  if (s.end < s.start) s.end = s.start;
  s.ag = db.agSeq || 0;
  db.sched.sort((a, b) => (a.start < b.start ? -1 : 1));
  return { status: "done", result: { id: s.id, kind: "sched", d: s.start, end: s.end } };
}
// 스냅샷 행 [{id,kind,d,end_d,time,title,priority,done,src}]
export function snapRows(db, now) {
  const lo = cnToday(now - 7 * 86400e3), hi = cnToday(now + 180 * 86400e3), old = cnToday(now - 30 * 86400e3), rows = [];
  for (const s of db.sched || []) {
    if (!s || !s.id || !DATE_RE.test(s.start || "") || !DATE_RE.test(s.end || "") || s.end < old) continue;
    rows.push({ id: s.id, kind: "sched", d: s.start, end_d: s.end, time: "", title: String(s.title || ""), priority: "", done: 0, src: s.src || "" });
  }
  for (const [d, day] of Object.entries(db.days || {})) {
    if (!DATE_RE.test(d) || d < lo || d > hi) continue;
    for (const t of (day && day.todos) || []) if (t && t.id) rows.push({ id: t.id, kind: "todo", d, end_d: "", time: t.time || "", title: String(t.text || ""), priority: t.priority || "", done: t.done ? 1 : 0, src: t.src || "" });
  }
  return rows;
}
async function writeSnap(env, db, now, force) {
  const rows = snapRows(db, now), h = fnv(JSON.stringify(rows));
  const meta = (k, v) => env.TODO_Q.prepare("INSERT INTO meta(k,v) VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, v);
  const st = [meta("last_run", new Date(now).toISOString())];
  if (force || (await env.KV.get("todo:snaph")) !== h) {
    st.push(env.TODO_Q.prepare("DELETE FROM items"));
    const ins = env.TODO_Q.prepare("INSERT OR REPLACE INTO items(id,kind,d,end_d,time,title,priority,done,src) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)");
    for (const r of rows) st.push(ins.bind(r.id, r.kind, r.d, r.end_d, r.time, r.title, r.priority, r.done, r.src));
    st.push(meta("snap_at", new Date(now).toISOString()), meta("snap_n", String(rows.length)));
    await env.TODO_Q.batch(st);
    await env.KV.put("todo:snaph", h);
  } else await env.TODO_Q.batch(st);
}
// 대기열 처리 + 스냅샷. 반환 {ok, n, done, skip, err}
export async function todoAgentRun(env) {
  if (!env.TODO_Q) return { ok: false, err: "no_d1" };
  const k = await env.KV.get("todo:ws"); if (!k) return { ok: false, err: "no_ws" };
  const now = Date.now();
  const rows = ((await env.TODO_Q.prepare("SELECT * FROM ops WHERE status='new' ORDER BY id LIMIT ?1").bind(AG_MAX).all()).results) || [];
  const db = await loadDb(k); if (!db) return { ok: false, err: "no_db" };
  const out = { ok: true, n: rows.length, done: 0, skip: 0, err: 0 };
  if (rows.length) {
    const today = cnToday(now);
    if ((await env.KV.get("todo:agbak")) !== today) { await saveDb(k, db, k + "-bak-agent", now); await env.KV.put("todo:agbak", today); }
    db.agSeq = Math.max(db.agSeq || 0, +(await env.KV.get("todo:agseq")) || 0) + 1; // 예전 앱이 덮어써 번호가 사라져도 계속 오르게
    const res = rows.map((r) => { let x; try { x = applyOp(db, r, now); } catch (e) { x = { status: "err", result: { err: String(e && e.message || e).slice(0, 200) } }; } out[x.status === "done" ? "done" : x.status === "skip" ? "skip" : "err"]++; return { r, x }; });
    if (out.done) { db.agAt = now; await saveDb(k, db, k, now); await env.KV.put("todo:agseq", String(db.agSeq)); }
    const up = env.TODO_Q.prepare("UPDATE ops SET status=?1, result=?2, done_at=?3 WHERE id=?4");
    await env.TODO_Q.batch(res.map(({ r, x }) => up.bind(x.status, JSON.stringify(x.result || {}), new Date(now).toISOString(), r.id)));
  }
  await writeSnap(env, db, now, rows.length > 0);
  return out;
}
