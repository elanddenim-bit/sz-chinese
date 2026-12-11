// =========================================================
// sz-voice — 실전 중국어 음성 서버 (Cloudflare Worker)
//  GET  /rt?code=…            WebSocket 중계 → 百炼 Qwen-Omni 실시간(음성↔음성). 브라우저는 키 헤더를 못 붙이므로 여기서 붙인다.
//                              메시지는 해석하지 않고 그대로 넘긴다(CPU 최소). 코드당 하루 RT_DAY_MIN 분, 한 통화 최대 10분.
//  POST /voice/enroll         {code, audio(base64), mime} → 내 목소리 등록(CosyVoice 음성 복제). 녹음은 百炼 임시 저장소(oss://)로 올려 넘김
//  POST /voice/status         {code} → {voice, status}
//  POST /voice/tts            {code, text} → audio/mpeg (내 목소리로 읽기, R2 캐시)
//  GET  /ping                 상태 확인
//  POST /u · GET /usage · POST /usage/data   앱 사용량 기록·사용량판(주인 전용) (usage.js)
//  GET /quest · POST /quest/state|new|check|honor · GET /quest/img|map|photo   🧭 주말 탐험 퀘스트 (quest.js)
//  GET /mystery · POST /mystery/state|new|check|skip|hint|accuse · GET /mystery/img   🕵️ 광저우 미스터리 (mystery.js)
//  GET /timecam · POST /timecam/list|make|poll · GET /timecam/img   🕰 타임머신 카메라 (timecam.js)
//  GET /shorts · POST /shorts/* · GET /shorts/file · GET /shorts/yt/cb   🎬 숏츠 공방 (shorts.js, 주인 전용)
//  GET /cine   🎞 사진 → 시네마틱 영상 (cine.js, POST /shorts/cine/*)
//  GET /toon   🎨 공감툰 — 그림+자막+효과음 (toon.js, AI 제안은 POST /shorts/toon/idea)
//  GET /shoot  📋 촬영 모드 — 컷 리스트 보며 체크·빈칸 채우기 (shoot.js, POST /shorts/shoot/*)
//  GET /edit   🎥 편집실 — 내가 찍은 클립으로 숏츠 (edit.js, 계획은 POST /shorts/plan)
//  GET  /  ·  GET /agent      박비서(음성 비서) 화면 · 그 WebSocket — 서버가 도구 호출을 실행 (agent.js)
//  GET  /g2 (g2app.js) · GET /g2/app (설치형 껍데기가 받는 화면 JSON) · GET /g2-sdk.js · POST /g2/turn (g2.js) · POST /g2/day/data (g2day.js)   🕶 안경(Even G2) 한 앱: 오늘(아침·다음 일정) + 통역(번역·대답 2개), /g2/day → /g2
// 시크릿: DASHSCOPE_API_KEY, DASHSCOPE_WS_HOST, ALLOWED_CODES
// [필수] Anthropic 호출 없음 — 百炼(알리바바)만 사용
// =========================================================

import { AGENT_TOOLS, AGENT_PROMPT, AGENT_HTML, runTool, agentAsk } from "./agent.js";
import { beacon, logUse, usageData, USAGE_HTML } from "./usage.js";
import { questApi, questGet, QUEST_HTML } from "./quest.js";
import { mysteryApi, mysteryGet, MYSTERY_HTML } from "./mystery.js";
import { timecamApi, timecamGet, TIMECAM_HTML } from "./timecam.js";
import { HUB_HTML } from "./hub.js";
import { DESIGN_HTML } from "./design.js";
import { TV_HTML, tvGet, tvApi, tvCron } from "./tv.js";
import { todoIcs, todoApi, todoCron } from "./todo.js";
import { XIANGQI_HTML } from "./xiangqi.js";
import { SPECIAL_HTML } from "./special.js";
import { signsApi, signsGet, SIGNS_HTML } from "./signs.js";
import { novelApi, novelGet, NOVEL_HTML } from "./novel.js";
import { trendApi, trendGet, TREND_HTML } from "./trend.js";
import { dailyGet, dailyCron } from "./daily.js";
import { artGet, artSay, artCron } from "./art.js";
import { shortsApi, shortsSave, shortsFile, ytCallback, legalPage, SHORTS_HTML, shortsCron, weekCron, timingCron } from "./shorts.js";
import { EDIT_HTML } from "./edit.js";
import { TOON_HTML } from "./toon.js";
import { CINE_HTML } from "./cine.js";
import { SHOOT_HTML } from "./shoot.js";
import { W3_HTML } from "./wan3.js";
import { autoApi, autoCron, AUTO_HTML } from "./auto.js";
import { briefApi, briefCron, briefMorning, briefGet, studyCron, BRIEF_HTML } from "./brief.js";
import { magApi, magCron, magGet } from "./mag.js";
import { airApi, airGet, } from "./air.js";
import { liveRelay, LIVE_HTML } from "./live.js";
import { g2TurnRoute } from "./g2.js";
import { G2_APP_HTML, G2_APP_VER } from "./g2app.js";
import { G2_SDK_JS } from "./g2sdk.js";
import { g2DayRoute } from "./g2day.js";
import { memoirApi, memoirGet, memoirPrompt, memoirCron, MEMOIR_HTML } from "./memoir.js";
import { guestApi, GUEST_HTML } from "./guest.js";
import { vpnApi, vpnCron, VPN_HTML } from "./vpn.js";
import { meApi, meCron, ME_HTML, WIDGET_JS } from "./me.js";
import ICON180 from "./icon-180.png";
import ICON192 from "./icon-192.png";
import ICON512 from "./icon-512.png";
import SH180 from "./shorts-180.png";
import SH192 from "./shorts-192.png";
import SH512 from "./shorts-512.png";
import PRE400 from "./fonts/pretendard-400.woff2";
import PRE700 from "./fonts/pretendard-700.woff2";
import BLACKHAN from "./fonts/blackhan.woff";
import LILITA from "./fonts/lilita.woff";
import { wallApi, wallGet } from "./wall.js";
import { rehearseApi } from "./rehearse.js";
const FONTS = { "/fonts/pretendard-400.woff2": PRE400, "/fonts/pretendard-700.woff2": PRE700, "/fonts/blackhan.woff": BLACKHAN, "/fonts/lilita.woff": LILITA }; // 같은 도메인에서 받음 — 중국에서 외부 글꼴 CDN 막힘 대비. blackhan·lilita = 숏츠 자막 '게임 글꼴'(Black Han Sans·Lilita One, OFL)

// 박비서 홈 화면 아이콘(소유자 지정 일러스트) · PWA manifest
const ICONS = { "/icon-180.png": ICON180, "/apple-touch-icon.png": ICON180, "/icon-192.png": ICON192, "/icon-512.png": ICON512, "/shorts-180.png": SH180, "/shorts-192.png": SH192, "/shorts-512.png": SH512 };
const MANIFEST = JSON.stringify({
  name: "박비서", short_name: "박비서", start_url: "/", scope: "/", display: "standalone",
  background_color: "#EFE8DE", theme_color: "#1664B0",
  icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }],
});

const ORIGINS = ["https://elanddenim-bit.github.io"];
const RT_MAX_SEC = 600;

const cors = (req) => {
  const o = req.headers.get("origin") || "";
  return {
    "access-control-allow-origin": ORIGINS.includes(o) || /^http:\/\/localhost(:\d+)?$/.test(o) ? o : ORIGINS[0],
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    vary: "origin",
  };
};
// 오래 걸리는 생성(미스터리 기내편 등)은 스트리밍으로 몇 초마다 공백을 흘려 보내 폰(iOS 60초 무응답 끊김)·중간 프록시가 연결을 끊지 않게 하고 마지막에 JSON
const jsonStream = (req, work) => {
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter(), enc = new TextEncoder();
  const tick = setInterval(() => { w.write(enc.encode(" ")).catch(() => {}); }, 4000);
  (async () => {
    let out;
    try { out = await work(); } catch (e) { out = { error: e.code || "server", detail: String(e.message || e).slice(0, 300) }; }
    clearInterval(tick);
    try { await w.write(enc.encode(JSON.stringify(out))); await w.close(); } catch {}
  })();
  return new Response(readable, { headers: { ...cors(req), "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
};
const json = (req, o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors(req), "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const host = (env) => (env.DASHSCOPE_WS_HOST || "dashscope.aliyuncs.com").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
const allowed = (env, code) => {
  const c = String(code || "").trim();
  return !!c && String(env.ALLOWED_CODES || "").split(",").map((s) => s.trim()).filter(Boolean).includes(c);
};
async function hash(s) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 6).map((x) => x.toString(16).padStart(2, "0")).join("");
}
const cnDay = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

export default {
  // 📅 숏츠 예약 발행: 중국 18~21시 매시(wrangler.toml crons) 대기열에서 하루 1개 업로드
  // 🗓 토요일 아침 8시(UTC 토 0시) 이번 주 숏츠 기획
  async scheduled(ev, env, ctx) {
    if (ev.cron === "0 0 * * 6") ctx.waitUntil(weekCron(env).catch((e) => console.log("weekCron", e && e.message)));
    else {
      // 15분마다 하나의 크론(무료 플랜 크론 개수 절약): 정각 UTC 10~13시 = 중국 18~21시에만 숏츠 예약·전날 브리핑
      const t = new Date(ev.scheduledTime || Date.now()), uh = t.getUTCHours(), um = t.getUTCMinutes();
      if (um < 15 && uh >= 10 && uh <= 13) {
        ctx.waitUntil(shortsCron(env).catch((e) => console.log("shortsCron", e && e.message)));
        ctx.waitUntil(briefCron(env).catch((e) => console.log("briefCron", e && e.message))); // 🧳 출장 전날 브리핑(정한 시각에만 보냄)
      }
      if (um < 15 && (uh === 1 || uh === 5 || uh === 11)) ctx.waitUntil(timingCron(env, uh).catch((e) => console.log("timingCron", e && e.message))); // ⏰ 숏츠 타이밍(중국 9·13·19시)
      if (uh >= 19 || uh <= 14) ctx.waitUntil(briefMorning(env).catch((e) => console.log("briefMorning", e && e.message))); // 중국 3~22시 '지금 출발'(새벽 6시대 고속철이면 알림이 5시 전)
      if (uh >= 21 || uh <= 14) ctx.waitUntil(magCron(env).catch((e) => console.log("magCron", e && e.message))); // 📰 출발 2시간 전 기내 잡지
      ctx.waitUntil(autoCron(env, uh, synth).catch((e) => console.log("autoCron", e && e.message))); // 🤖 자동 채널(아침 시작·렌더링 폴링)
      if (um < 15) ctx.waitUntil(memoirCron(env, uh).catch((e) => console.log("memoirCron", e && e.message)));
      ctx.waitUntil(studyCron(env, uh, um).catch((e) => console.log("studyCron", e && e.message))); // 📚 중국어 학습 알람(중국 21시)
      ctx.waitUntil(tvCron(env, uh, um).catch((e) => console.log("tvCron", e && e.message)));
      ctx.waitUntil(dailyCron(env, ctx, uh, um).catch((e) => console.log("dailyCron", e && e.message))); // 🌏 오늘의 중국 — 중국 06시 판 만들기
      ctx.waitUntil(artCron(env, ctx, uh, um).catch((e) => console.log("artCron", e && e.message))); // 🖼 오늘의 그림 — 중국 06시
      ctx.waitUntil(meCron(env, uh, um).catch((e) => console.log("meCron", e && e.message))); // 🪞 나 살피기 주간 알림 · ⚽ 내 팀 경기
      ctx.waitUntil(vpnCron(env, uh, um).catch((e) => console.log("vpnCron", e && e.message))); // 📶 VPN 용량 알림(정한 시각)
      ctx.waitUntil(todoCron(env).catch((e) => console.log("todoCron", e && e.message))); // 📅 업무 일정 → 네이버 캘린더 보정 동기화 // 📺 박비서 TV 채널 목록(중국 새벽 4시) // 🎙 구술 자서전 밤 질문(정한 시각 정각 틱)
    }
  },
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/g2/day/data") return await g2DayRoute(req, env, allowed, hash); // 🕶 G2 오늘 — 비공개 빌드 출처를 몰라 CORS * (자기 응답)
    if (url.pathname === "/g2/turn") return await g2TurnRoute(req, env, allowed, hash); // 🕶 G2 통역 — 같은 이유로 CORS *
    if (req.method === "OPTIONS") return new Response(null, { headers: cors(req) });
    if (req.method === "GET" && /^\/[A-Za-z]+\/?$/.test(url.pathname) && /[A-Z]/.test(url.pathname)) return Response.redirect(url.origin + url.pathname.toLowerCase() + url.search, 301); // /GUEST 처럼 대문자로 쳐도 열리게
    try {
      if (url.pathname === "/ping") return json(req, { ok: true, host: host(env).replace(/^ws-[a-z0-9]{4}/, "ws-…"), key: !!env.DASHSCOPE_API_KEY });
      if (url.pathname === "/rt") return await realtime(req, env, ctx, url, false);
      if (url.pathname === "/agent") return await realtime(req, env, ctx, url, true);
      if (url.pathname === "/live/ws") return await liveRelay(req, env, ctx, url, allowed, hash);
      if (url.pathname === "/live" && req.method === "GET") return new Response(LIVE_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/g2-sdk.js") return new Response(G2_SDK_JS, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=86400" } });
      if (url.pathname === "/g2/day" && req.method === "GET") return Response.redirect(url.origin + "/g2" + url.search, 302); // 2026-12-11 통역과 한 앱으로
      if (url.pathname === "/g2" && req.method === "GET") return new Response(G2_APP_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      // 설치형(1.0.3~)은 껍데기 — 열 때마다 이 화면 HTML 을 받아 띄움(출처를 몰라 CORS *). 화면만 고치면 재설치 없이 반영
      if (url.pathname === "/g2/app" && req.method === "GET") return new Response(JSON.stringify({ v: G2_APP_VER, html: G2_APP_HTML }), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-cache", "access-control-allow-origin": "*" } });
      if (url.pathname === "/memoir/ws") {
        const code = url.searchParams.get("code") || "";
        const custom = allowed(env, code) ? { app: "memoir", instructions: await memoirPrompt(env, await hash(code), url.searchParams.get("q") || ""), tools: [], silence: 900 } : true;
        return await realtime(req, env, ctx, url, custom);
      }
      if (FONTS[url.pathname]) return new Response(FONTS[url.pathname], { headers: { "content-type": url.pathname.endsWith(".woff2") ? "font/woff2" : "font/woff", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*" } });
      if (ICONS[url.pathname]) return new Response(ICONS[url.pathname], { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
      if (url.pathname === "/manifest.webmanifest") return new Response(MANIFEST, { headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600" } });
      if (url.pathname === "/u" && req.method === "POST") return await beacon(req, env, ctx);
      if (req.method === "GET" && (url.pathname === "/about" || url.pathname === "/privacy" || url.pathname === "/terms")) return legalPage(url.pathname);
      if (url.pathname === "/edit" && req.method === "GET") return new Response(EDIT_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/toon" && req.method === "GET") return new Response(TOON_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/auto" && req.method === "GET") return new Response(AUTO_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/story" && req.method === "GET") return new Response(W3_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/shoot" && req.method === "GET") return new Response(SHOOT_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/cine" && req.method === "GET") return new Response(CINE_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/shorts" && req.method === "GET") return new Response(SHORTS_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/shorts/file" && (req.method === "GET" || req.method === "HEAD")) return await shortsFile(req, env, url);
      if (url.pathname === "/shorts/yt/cb" && req.method === "GET") return await ytCallback(env, url);
      if (url.pathname === "/shorts/save" && req.method === "POST") { const r = await shortsSave(req, env, url, hash, allowed); return json(req, r, r.status || 200); }
      if (url.pathname === "/quest" && req.method === "GET") return new Response(QUEST_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname.startsWith("/quest/") && req.method === "GET") return await questGet(req, env, url, synth);
      if (url.pathname === "/mystery" && req.method === "GET") return new Response(MYSTERY_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname.startsWith("/mystery/") && req.method === "GET") return await mysteryGet(req, env, url);
      if (url.pathname === "/signs" && req.method === "GET") return new Response(SIGNS_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname.startsWith("/signs/") && req.method === "GET") return await signsGet(req, env, url);
      if (url.pathname === "/novel" && req.method === "GET") return new Response(NOVEL_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname.startsWith("/novel/") && req.method === "GET") return await novelGet(req, env, url);
      if ((url.pathname === "/art" || url.pathname.startsWith("/art/")) && req.method === "GET") return await artGet(req, env, ctx, url); // 🖼 명화 한 점(공개)
      if ((url.pathname === "/daily" || url.pathname.startsWith("/daily/")) && req.method === "GET") return await dailyGet(req, env, ctx, url); // 🌏 오늘의 중국(공개)
      if (url.pathname === "/trend" && req.method === "GET") return new Response(TREND_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname.startsWith("/trend/") && req.method === "GET") return await trendGet(req, env, url, synth);
      if (url.pathname === "/brief" && req.method === "GET") return new Response(BRIEF_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname.startsWith("/brief/") && req.method === "GET") return await briefGet(req, env, url);
      if ((url.pathname === "/air" || url.pathname.startsWith("/air/")) && req.method === "GET") return await airGet(req, env, url, synth);
      if ((url.pathname === "/mag" || url.pathname.startsWith("/mag/")) && req.method === "GET") return await magGet(req, env, url, synth);
      if ((url.pathname === "/memoir" || url.pathname.startsWith("/memoir/")) && req.method === "GET") return await memoirGet(req, env, url);
      if (url.pathname.startsWith("/tv/") && req.method === "GET") return await tvGet(req, env, url);
      if (url.pathname === "/todo/ics" && req.method === "GET") return todoIcs(url);
      if (url.pathname === "/tv" && req.method === "GET") return new Response(TV_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/guest" && req.method === "GET") return new Response(GUEST_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } }); // 🤝 출장자 지원(지사원 팀 코드)
      if (url.pathname === "/me/widget.js" && req.method === "GET") return new Response(WIDGET_JS, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache" } }); // 📱 Scriptable 위젯 스크립트(코드 없음)
      if (url.pathname === "/me" && req.method === "GET") return new Response(ME_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } }); // 🪞 나 살피기
      if (url.pathname === "/vpn" && req.method === "GET") return new Response(VPN_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } }); // 📶 VPN 용량
      if (url.pathname === "/design" && req.method === "GET") return new Response(DESIGN_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/hub" && req.method === "GET") return new Response(HUB_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/special" && req.method === "GET") return new Response(SPECIAL_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/xiangqi" && req.method === "GET") return new Response(XIANGQI_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/timecam" && req.method === "GET") return new Response(TIMECAM_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname.startsWith("/timecam/") && req.method === "GET") return await timecamGet(req, env, url);
      if (url.pathname === "/wall/img" && req.method === "GET") return await wallGet(env, url); // 📱 잠금화면 그림(단축어가 받음)
      if (url.pathname === "/usage" && req.method === "GET") return new Response(USAGE_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (url.pathname === "/" && req.method === "GET") return new Response(AGENT_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
      if (req.method !== "POST") return json(req, { error: "not_found" }, 404);
      let b;
      try { b = await req.json(); } catch { return json(req, { error: "bad_json" }, 400); }
      if (url.pathname.startsWith("/todo/")) return json(req, await todoApi(env, url.pathname, b)); // 📅 업무 일정 → 네이버 캘린더(초대 코드 대신 공간 코드)
      if (url.pathname.startsWith("/guest/")) return json(req, await guestApi(req, env, url.pathname, b, allowed, hash)); // 🤝 출장자 지원 — 초대 코드(주인) 또는 팀 코드
      if (!allowed(env, b.code)) return json(req, { error: "not_allowed" }, 403);
      if (url.pathname === "/usage/data") return json(req, await usageData(env, b));
      if (!env.DASHSCOPE_API_KEY) return json(req, { error: "config", detail: "DASHSCOPE_API_KEY 시크릿 없음" }, 500);
      const h = await hash(String(b.code).trim());
      if (url.pathname === "/agent/ask") { const out = await agentAsk(env, b, h); ctx.waitUntil(logUse(env, "pb", { ask: 1, ...Object.fromEntries(Object.entries(out.tools || {})) }, 0, h).catch(() => {})); return json(req, out); }
      if (url.pathname.startsWith("/wall/")) return json(req, await wallApi(env, url.pathname, b, h, url.origin));
      if (url.pathname.startsWith("/rehearse/")) return json(req, await rehearseApi(env, url.pathname, b, h)); // 📞 내 상황 리허설
      if (url.pathname.startsWith("/quest/")) return json(req, await questApi(env, ctx, url.pathname, b, h));
      if (url.pathname.startsWith("/mystery/")) return json(req, await mysteryApi(env, ctx, url.pathname, b, h));
      if (url.pathname.startsWith("/timecam/")) return json(req, await timecamApi(env, ctx, url.pathname, b, h));
      if (url.pathname.startsWith("/signs/")) return json(req, await signsApi(env, ctx, url.pathname, b, h));
      if (url.pathname.startsWith("/tv/")) return json(req, await tvApi(env, ctx, url.pathname, b, h));
      if (url.pathname.startsWith("/novel/")) return json(req, await novelApi(env, ctx, url.pathname, b, h));
      if (url.pathname.startsWith("/vpn/")) return json(req, await vpnApi(env, url.pathname, b, h));
      if (url.pathname.startsWith("/me/")) return json(req, await meApi(env, url.pathname, b, h));
      if (url.pathname.startsWith("/brief/")) return json(req, await briefApi(env, ctx, url.pathname, b, h));
      if (url.pathname === "/mag/today" || url.pathname === "/mag/radio/make") return jsonStream(req, () => magApi(env, ctx, url.pathname, b, h, synth));
      if (url.pathname.startsWith("/mag/")) return json(req, await magApi(env, ctx, url.pathname, b, h, synth));
      if (url.pathname === "/air/new" || url.pathname === "/air/fill") return jsonStream(req, () => airApi(env, ctx, url.pathname, b, h));
      if (url.pathname.startsWith("/air/")) return json(req, await airApi(env, ctx, url.pathname, b, h));
      if (url.pathname === "/memoir/save" || url.pathname === "/memoir/say" || url.pathname === "/memoir/state" || url.pathname === "/memoir/next") return jsonStream(req, () => memoirApi(env, ctx, url.pathname, b, h, synth));
      if (url.pathname.startsWith("/memoir/")) return json(req, await memoirApi(env, ctx, url.pathname, b, h, synth));
      if (url.pathname === "/art/say") { try { return json(req, await artSay(env, b, h, synth)); } catch (e) { return json(req, { error: "say", detail: String(e.message || e) }, 400); } } // 🖼 명화 해설 내 목소리
      if (url.pathname.startsWith("/trend/")) return json(req, await trendApi(env, ctx, url.pathname, b, h));
      if (url.pathname === "/auto/run" || url.pathname === "/auto/retry") return jsonStream(req, () => autoApi(env, ctx, url.pathname, b, h, synth));
      if (url.pathname.startsWith("/auto/")) return json(req, await autoApi(env, ctx, url.pathname, b, h, synth));
      if (url.pathname.startsWith("/shorts/")) {
        const out = await shortsApi(env, ctx, url.pathname, b, h, synth);
        const ev = { "/shorts/script": "script", "/shorts/yt/upload": "upload", "/shorts/ideas": "ideas", "/shorts/plan": "plan", "/shorts/assemble": "assemble", "/shorts/asr": "asr", "/shorts/cine/make": "cine", "/shorts/w3/make": "w3" }[url.pathname];
        if (ev) ctx.waitUntil(logUse(env, "shorts", { [ev]: 1 }, 0, h).catch(() => {}));
        return json(req, out);
      }
      if (url.pathname === "/voice/enroll") { b._colo = req.cf && req.cf.colo; return json(req, await enroll(env, h, b)); }
      if (url.pathname === "/voice/status") return json(req, await vstatus(env, h));
      if (url.pathname === "/voice/tts") return await tts(req, env, h, b);
      return json(req, { error: "not_found" }, 404);
    } catch (e) {
      return json(req, { error: e.code || "server", detail: String(e.message || e).slice(0, 300) }, e.status || 500);
    }
  },
};
const err = (code, message, status = 502) => Object.assign(new Error(message), { code, status });

// ---------------- 실시간 통화 중계 ----------------
async function realtime(req, env, ctx, url, agent) {
  const custom = agent && typeof agent === "object" ? agent : null; // 지시문만 다른 세션(구술 자서전 등): 서버가 session.update, 도구 없음
  const appName = custom ? custom.app : agent ? "pb" : "rt";
  if (req.headers.get("upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
  const pair = new WebSocketPair();
  const client = pair[0], server = pair[1];
  server.accept();
  const fail = (code, message) => {
    try { server.send(JSON.stringify({ type: "error", error: { code, message } })); } catch {}
    try { server.close(1008, code); } catch {}
    return new Response(null, { status: 101, webSocket: client });
  };
  const code = url.searchParams.get("code") || "";
  if (!allowed(env, code)) return fail("not_allowed", "이 초대 코드는 실시간 통화를 쓸 수 없습니다.");
  if (!env.DASHSCOPE_API_KEY) return fail("config", "서버에 DASHSCOPE_API_KEY 가 없습니다.");
  const who = await hash(code);
  const dayKey = "rt:" + cnDay() + ":" + who;
  const used = Number(await env.KV.get(dayKey)) || 0;
  const cap = (Number(env.RT_DAY_MIN) || 30) * 60;
  if (used >= cap) return fail("daily_cap", "오늘 실시간 통화 한도(" + Math.round(cap / 60) + "분)를 다 썼습니다.");

  const model = env.RT_MODEL || "qwen3.8-omni-flash-realtime";
  let up;
  try {
    up = await fetch("https://" + host(env) + "/api-ws/v1/realtime?model=" + encodeURIComponent(model), {
      headers: { Upgrade: "websocket", Authorization: "Bearer " + env.DASHSCOPE_API_KEY },
    });
  } catch (e) { return fail("upstream", "百炼 연결 실패: " + String(e.message || e).slice(0, 120)); }
  const ws = up.webSocket;
  if (!ws) return fail("upstream", "百炼 연결 거부 " + up.status + ": " + (await up.text().catch(() => "")).slice(0, 160));
  ws.accept();

  const t0 = Date.now();
  let closed = false, done;
  const finished = new Promise((r) => (done = r));
  const limit = Math.min(RT_MAX_SEC, cap - used);
  const end = (why) => {
    if (closed) return;
    closed = true;
    try { server.send(JSON.stringify({ type: "relay.closed", reason: why })); } catch {}
    try { ws.close(1000, "end"); } catch {}
    try { server.close(1000, "end"); } catch {}
    const sec = Math.ceil((Date.now() - t0) / 1000);
    done(Promise.all([
      env.KV.put(dayKey, String(used + sec), { expirationTtl: 3 * 86400 }).catch(() => {}),
      logUse(env, appName, { session: 1, ...(sess.tools || {}) }, sec, who).catch(() => {}),
    ]));
  };
  const timer = setTimeout(() => end("time_limit"), limit * 1000);
  const sess = { h: who };
  const toUp = (o) => { try { ws.send(JSON.stringify(o)); } catch { end("upstream_send"); } };
  const toDown = (o) => { try { server.send(JSON.stringify(o)); } catch {} };
  server.addEventListener("message", (e) => {
    // 박비서: 앱이 보내는 agent.* 는 여기서 처리(위치), 세션 설정은 서버만 보낸다
    if (agent && typeof e.data === "string" && e.data.startsWith('{"type":"agent.')) {
      try { const m = JSON.parse(e.data); if (m.type === "agent.gps" && /^-?\d+\.\d+,-?\d+\.\d+$/.test(m.loc || "")) sess.gps = m.loc; } catch {}
      return;
    }
    if (agent && typeof e.data === "string" && e.data.includes('"session.update"')) return;
    try { ws.send(e.data); } catch { end("upstream_send"); }
  });
  ws.addEventListener("message", (e) => {
    if (agent && typeof e.data === "string" && !e.data.startsWith('{"type":"response.audio.delta"')) {
      if (e.data.includes('"session.created"')) {
        toUp({ type: "session.update", session: {
          modalities: ["text", "audio"], instructions: custom ? custom.instructions : AGENT_PROMPT, tools: custom ? custom.tools || [] : AGENT_TOOLS,
          input_audio_format: "pcm16", output_audio_format: "pcm24",
          input_audio_transcription: { model: "qwen3-asr-flash-realtime" },
          turn_detection: { type: "server_vad", threshold: 0.5, prefix_padding_ms: 300, silence_duration_ms: custom && custom.silence || 700 },
        } });
      } else if (e.data.includes('"response.function_call_arguments.done"')) {
        let m; try { m = JSON.parse(e.data); } catch {}
        if (m && m.call_id) {
          let args = {}; try { args = JSON.parse(m.arguments || "{}"); } catch {}
          toDown({ type: "agent.tool", name: m.name, label: TOOL_LABEL[m.name] || m.name });
          if (TOOL_LABEL[m.name]) { sess.tools = sess.tools || {}; sess.tools[m.name] = (sess.tools[m.name] || 0) + 1; }
          ctx.waitUntil(runTool(env, sess, m.name, args).then((out) => {
            toUp({ type: "conversation.item.create", item: { type: "function_call_output", call_id: m.call_id, output: String(out).slice(0, 4000) } });
            toUp({ type: "response.create" });
          }));
        }
      }
    }
    try { server.send(e.data); } catch { end("client_send"); }
  });
  server.addEventListener("close", () => { clearTimeout(timer); end("client_close"); });
  ws.addEventListener("close", (e) => { clearTimeout(timer); end("upstream_close " + (e.code || "") + " " + (e.reason || "")); });
  server.addEventListener("error", () => end("client_error"));
  ws.addEventListener("error", () => end("upstream_error"));
  ctx.waitUntil(finished.then((p) => p));
  try { server.send(JSON.stringify({ type: "relay.ready", model, limit_sec: limit })); } catch {}
  return new Response(null, { status: 101, webSocket: client });
}

const TOOL_LABEL = { get_weather: "날씨 조회", convert_currency: "환율 계산", find_place: "주소록 검색", plan_route: "동선 계산(高德)", leave_time: "출발 시각 계산", biz_trips: "출장 일정", trip_info: "스페인 일정", now: "현재 시각" };

// ---------------- 내 목소리 (CosyVoice 음성 복제) ----------------
const ttsModel = (env) => env.TTS_MODEL || "cosyvoice-v3.5-plus";
async function ds(env, path, body, extra = {}, ms = 0) {
  const r = await fetch("https://" + host(env) + "/api/v1" + path, {
    method: body ? "POST" : "GET",
    headers: { authorization: "Bearer " + env.DASHSCOPE_API_KEY, "content-type": "application/json", ...extra },
    body: body ? JSON.stringify(body) : undefined,
    ...(ms ? { signal: AbortSignal.timeout(ms) } : {}),
  });
  const t = await r.text();
  let j = {};
  try { j = JSON.parse(t); } catch {}
  if (!r.ok) throw err("dashscope", "百炼 " + r.status + ": " + (j.message || j.code || t.slice(0, 160)));
  return j;
}
// 百炼 임시 저장소(48시간)에 올리고 oss:// 주소를 받는다 — 베이징 서버가 외부 주소를 못 가져오는 문제를 피함
async function tempUpload(env, model, bytes, name, mime, mark) {
  mark = mark || (async () => {});
  const q = "/uploads?action=getPolicy&model=" + encodeURIComponent(model);
  let p = null;
  // 정책: 업무공간 주소 → 안 되면 공용 주소(같은 키)
  for (const hst of [host(env), "dashscope.aliyuncs.com"]) {
    try {
      const r = await fetch("https://" + hst + "/api/v1" + q, { headers: { authorization: "Bearer " + env.DASHSCOPE_API_KEY }, signal: AbortSignal.timeout(12000) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.data && j.data.upload_host) { p = j.data; await mark("정책(" + (hst === host(env) ? "업무공간" : "공용") + ")"); break; }
      await mark("정책 실패(" + hst.split(".")[0].slice(0, 12) + " " + r.status + ")");
    } catch (e) { await mark("정책 실패(" + hst.split(".")[0].slice(0, 12) + " " + (e.name === "TimeoutError" ? "시간 초과" : String(e.message || e).slice(0, 40)) + ")"); }
  }
  if (!p || !p.upload_dir) throw err("upload", "임시 저장소 정책을 받지 못했습니다.");
  const key = p.upload_dir + "/" + name;
  const f = new FormData();
  f.append("OSSAccessKeyId", p.oss_access_key_id);
  f.append("Signature", p.signature);
  f.append("policy", p.policy);
  f.append("x-oss-object-acl", p.x_oss_object_acl);
  f.append("x-oss-forbid-overwrite", p.x_oss_forbid_overwrite);
  f.append("key", key);
  f.append("success_action_status", "200");
  f.append("file", new Blob([bytes], { type: mime }), name);
  const uh = String(p.upload_host).replace(/^https?:\/\//, "").split(".").slice(0, 2).join(".");
  let r;
  try { r = await fetch(p.upload_host, { method: "POST", body: f, signal: AbortSignal.timeout(40000) }); }
  catch (e) { await mark("저장소 전송 실패(" + uh + " " + (e.name === "TimeoutError" ? "시간 초과" : String(e.message || e).slice(0, 40)) + ")"); throw e; }
  if (!r.ok) throw err("upload", "임시 저장소 업로드 실패 " + r.status + ": " + (await r.text()).slice(0, 160));
  await mark("저장소 전송(" + uh + ", " + Math.round(bytes.length / 1024) + "KB)");
  return "oss://" + key;
}
function b64bytes(b64) {
  const bin = atob(String(b64 || "").replace(/^data:[^,]+,/, ""));
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
async function enroll(env, h, b) {
  // 단계별 시간 기록 — 실패하면 어느 단계에서 멈췄는지 KV voice:last:<해시> 에 남겨 /voice/status 로 보여 줌
  const t0 = Date.now(), trail = [];
  const mark = async (step, extra) => { trail.push(step + " " + ((Date.now() - t0) / 1000).toFixed(1) + "s"); await env.KV.put("voice:last:" + h, JSON.stringify({ at: t0, trail, ...(extra || {}) }), { expirationTtl: 7 * 86400 }).catch(() => {}); };
  await mark("받음(" + (b._colo || "?") + ", " + Math.round(String(b.audio || "").length * 0.75 / 1024) + "KB)");
  try {
    const bytes = b64bytes(b.audio);
    if (bytes.length < 20000) throw err("too_short", "녹음이 너무 짧습니다(10초 이상).", 400);
    if (bytes.length > 9 * 1024 * 1024) throw err("too_big", "녹음 파일이 너무 큽니다.", 400);
    const mime = /mp4|m4a|aac/.test(b.mime || "") ? "audio/mp4" : /wav/.test(b.mime || "") ? "audio/wav" : /mpeg|mp3/.test(b.mime || "") ? "audio/mpeg" : "audio/mp4";
    const ext = mime === "audio/wav" ? "wav" : mime === "audio/mpeg" ? "mp3" : "m4a";
    let ossUrl = "";
    for (let k = 0; ; k++) {
      try { ossUrl = await tempUpload(env, "voice-enrollment", bytes, "myvoice-" + h + "-" + Date.now() + "." + ext, mime, mark); break; }
      catch (e) { await mark("업로드 실패(" + (e.name === "TimeoutError" ? "시간 초과" : String(e.message || e).slice(0, 60)) + ")"); if (k >= 1 || Date.now() - t0 > 60000) throw err("upload", "알리바바 임시 저장소로 녹음을 올리지 못했어요: " + (e.name === "TimeoutError" ? "시간 초과" : e.message)); }
    }
    await mark("업로드");
    // 이전 목소리는 지운다(계정당 개수 제한)
    const old = await env.KV.get("voice:" + h);
    if (old) { try { await ds(env, "/services/audio/tts/customization", { model: "voice-enrollment", input: { action: "delete_voice", voice_id: old } }, {}, 15000); } catch {} await mark("이전 목소리 정리"); }
    const j = await ds(env, "/services/audio/tts/customization",
      { model: "voice-enrollment", input: { action: "create_voice", target_model: ttsModel(env), prefix: "sz" + h.slice(0, 6), url: ossUrl } },
      { "X-DashScope-OssResourceResolve": "enable" }, 45000);
    const voice = j.output && j.output.voice_id;
    if (!voice) throw err("enroll", "목소리 ID를 받지 못했습니다: " + JSON.stringify(j).slice(0, 160));
    await env.KV.put("voice:" + h, voice);
    await mark("등록 완료", { ok: true, voice });
    return { ok: true, voice, model: ttsModel(env) };
  } catch (e) {
    const msg = e.name === "TimeoutError" ? "알리바바 응답 시간 초과" : String(e.message || e);
    await mark("실패", { ok: false, msg: msg.slice(0, 200) });
    throw e.name === "TimeoutError" ? err("timeout", msg + " (" + trail.join(" → ") + ")", 504) : e;
  }
}
async function vstatus(env, h) {
  const voice = await env.KV.get("voice:" + h);
  const last = await env.KV.get("voice:last:" + h, "json");
  if (!voice) return { voice: null, last };
  try {
    const j = await ds(env, "/services/audio/tts/customization", { model: "voice-enrollment", input: { action: "query_voice", voice_id: voice } });
    return { voice, status: (j.output && j.output.status) || "UNKNOWN", last };
  } catch (e) { return { voice, status: "UNKNOWN", detail: String(e.message).slice(0, 120) }; }
}

// CosyVoice 합성 — WebSocket run-task 프로토콜(서버 안에서만 연결, 결과 mp3 를 R2 에 캐시)
function fnv(s) {
  let h = 0x811c9dc5;
  for (const c of new TextEncoder().encode(s)) { h ^= c; h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
async function tts(req, env, h, b) {
  const text = String(b.text || "").trim().slice(0, 200);
  if (!text) return json(req, { error: "no_text" }, 400);
  const voice = await env.KV.get("voice:" + h);
  if (!voice) return json(req, { error: "no_voice", detail: "아직 내 목소리를 등록하지 않았습니다." }, 404);
  const key = "tts/" + voice + "/" + fnv(text) + ".mp3";
  const hit = await env.R2.get(key);
  const head = { ...cors(req), "content-type": "audio/mpeg", "cache-control": "private, max-age=31536000" };
  if (hit) return new Response(hit.body, { headers: head });
  const mp3 = await synth(env, voice, text);
  await env.R2.put(key, mp3, { httpMetadata: { contentType: "audio/mpeg" } });
  return new Response(mp3, { headers: head });
}
async function synth(env, voice, text, model, extra) {
  // 연결이 520 등으로 거부되면 잠깐 쉬고 두 번까지 다시
  let up = null;
  for (let k = 0; k < 3; k++) {
    try { up = await fetch("https://" + host(env) + "/api-ws/v1/inference", { headers: { Upgrade: "websocket", Authorization: "Bearer " + env.DASHSCOPE_API_KEY } }); } catch { up = null; }
    if (up && up.webSocket) break;
    if (k < 2) await new Promise((ok) => setTimeout(ok, 1200 * (k + 1)));
  }
  const ws = up && up.webSocket;
  if (!ws) throw err("tts", "합성 서버 연결 거부 " + (up ? up.status : "연결 실패") + " — 잠시 뒤 다시 눌러 주세요");
  try { ws.binaryType = "arraybuffer"; } catch {}
  ws.accept();
  const task = crypto.randomUUID().replace(/-/g, "");
  const chunks = [];
  const msg = (action, payload) => JSON.stringify({ header: { action, task_id: task, streaming: "duplex" }, payload });
  return await new Promise((res, rej) => {
    const to = setTimeout(() => { try { ws.close(); } catch {} rej(err("tts", "합성 시간 초과")); }, 25000);
    ws.addEventListener("message", (ev) => {
      // compatibility_date 2026 부터 바이너리 메시지가 Blob 으로 올 수 있음 → 그대로 모았다가 끝에 변환
      if (typeof ev.data !== "string") { chunks.push(ev.data); return; }
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      const e = m.header && m.header.event;
      if (e === "task-started") {
        ws.send(msg("continue-task", { input: { text } }));
        ws.send(msg("finish-task", { input: {} }));
      } else if (e === "task-finished") {
        clearTimeout(to); try { ws.close(); } catch {}
        Promise.all(chunks.map(async (c) => new Uint8Array(c instanceof ArrayBuffer ? c : ArrayBuffer.isView(c) ? c.buffer.slice(c.byteOffset, c.byteOffset + c.byteLength) : await c.arrayBuffer()))).then((parts) => {
          const n = parts.reduce((a, c) => a + c.length, 0), out = new Uint8Array(n);
          let o = 0; for (const c of parts) { out.set(c, o); o += c.length; }
          n ? res(out) : rej(err("tts", "합성 결과가 비었습니다(조각 " + chunks.length + "개)"));
        }, (e) => rej(err("tts", "합성 결과 읽기 실패: " + e.message)));
      } else if (e === "task-failed") {
        clearTimeout(to); try { ws.close(); } catch {}
        rej(err("tts", "합성 실패: " + (m.header.error_message || m.header.error_code || "unknown")));
      }
    });
    ws.addEventListener("close", () => { clearTimeout(to); rej(err("tts", "합성 연결이 끊겼습니다")); });
    ws.send(msg("run-task", {
      task_group: "audio", task: "tts", function: "SpeechSynthesizer", model: model || ttsModel(env),
      parameters: { text_type: "PlainText", voice, format: "mp3", sample_rate: 24000, volume: 50, rate: 0.95, pitch: 1, ...(extra || {}) },
      input: {},
    }));
  });
}
