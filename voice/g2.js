// =========================================================
// 🕶 G2 실시간 통역·추천 답변 — Even Realities G2 안경 (GET /g2 · GET /g2-sdk.js · POST /g2/turn)
//  GET  /g2              Even Hub 미니앱 화면 — 초대 코드 1회 입력(localStorage pb-code, 박비서와 같은 코드)
//                        안경 576×288 에 '상대 말 한국어 번역' + '바로 쓸 대답 2개', 폰 화면에 전체 기록·직접 입력
//  GET  /g2-sdk.js       @evenrealities/even_hub_sdk 0.0.16 번들(g2sdk.js) — 같은 도메인에서 서빙(외부 CDN 없음)
//  POST /g2/turn         {code, lang:zh|es, wav(base64 16kHz 모노 PCM16 WAV) | text, hist[{src,ko}]}
//                        → {original, lang, ko, tip, replies:[{text,pron,ko}], ms:{asr,llm}}
//  음성: 안경 4mic → 16kHz PCM16 Uint8Array 를 앱에서 VAD(무음 0.9초·최대 8초)로 끊어 보냄. 폰 마이크도 같은 경로.
//  안경 조작: 한 번 탭 = 듣기 멈춤(지금까지 한 말 보냄) / 다시 시작, 두 번 탭 = 종료, 위/아래 스와이프 = 지난 대화
//  AI: 千问 ASR(qwen3-asr-flash, 中文·Español) → 千问 chat(qwen3.8-flash, JSON) 번역 + 대답 2개. 하루 G2_DAY_MAX(기본 400)번
//  [필수] Anthropic 호출 없음 — 百炼(알리바바)만. 키는 기존 시크릿 DASHSCOPE_API_KEY·DASHSCOPE_WS_HOST 그대로.
// =========================================================

const g2Day = (t = Date.now()) => new Date(t + 8 * 3600e3).toISOString().slice(0, 10);
const g2Host = (env) => (env.DASHSCOPE_WS_HOST || "dashscope.aliyuncs.com").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
const gerr = (code, message, status = 400) => Object.assign(new Error(message), { code, status });

// 百炼 OpenAI 호환 호출 (5xx·429·연결 끊김은 한 번 더)
async function g2Post(env, body, hst, ms = 30000) {
  const h = hst || g2Host(env);
  let r = null;
  for (let k = 0; ; k++) {
    try {
      r = await fetch("https://" + h + "/compatible-mode/v1/chat/completions", {
        method: "POST",
        headers: { authorization: "Bearer " + env.DASHSCOPE_API_KEY, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(ms),
      });
    } catch (e) {
      if (k >= 1) throw gerr("dashscope", "千问 연결 실패: " + String((e && e.message) || e).slice(0, 120), 502);
      r = null;
    }
    if (r && (r.ok || (r.status < 500 && r.status !== 429) || k >= 1)) break;
    await new Promise((ok) => setTimeout(ok, 700 * (k + 1)));
  }
  const t = await r.text();
  let j = {};
  try { j = JSON.parse(t); } catch {}
  if (!r.ok) {
    const msg = (j.error && (j.error.message || j.error.code)) || j.message || j.code || t.slice(0, 160);
    throw gerr("dashscope", "百炼 " + r.status + ": " + String(msg).slice(0, 200), 502);
  }
  return j;
}

const g2Say = (j) => String((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || "").trim();

// 음성 인식 — 中文(zh)·스페인어(es). 업무공간 주소가 모델을 모르면 공용 주소로 한 번 더
async function g2Asr(env, wav, lang) {
  const body = {
    model: env.G2_ASR_MODEL || "qwen3-asr-flash",
    messages: [{ role: "user", content: [{ type: "input_audio", input_audio: { data: "data:audio/wav;base64," + wav } }] }],
    asr_options: { language: lang, enable_itn: lang === "zh" },
  };
  const hosts = [g2Host(env)];
  if (hosts[0] !== "dashscope.aliyuncs.com") hosts.push("dashscope.aliyuncs.com");
  let last = null;
  for (const h of hosts) {
    try { return g2Say(await g2Post(env, body, h, 25000)).replace(/\s+/g, " ").slice(0, 400); }
    catch (e) { last = e; }
  }
  throw last || gerr("asr", "음성 인식 실패", 502);
}

// 번역 + 바로 쓸 대답 2개 (한 호출, JSON)
const G2_SYS = [
  "너는 한국인의 통역 도우미다. 사용자는 지금 스마트 안경으로 상대의 말을 실시간으로 듣고 있다.",
  "상대 언어: {LANG}. 사용자는 그 말을 한국어로 이해하고, 바로 입 밖에 낼 대답을 안경으로 본다.",
  "할 일 두 가지.",
  "1) 상대가 한 말을 자연스러운 한국어로 번역한다. 존댓말, 뜻 위주로 짧게, 원문에 없는 내용은 넣지 않는다.",
  "2) 사용자가 바로 말할 수 있는 대답 2개를 상대 언어로 만든다.",
  "대답 규칙: 실제 대화에서 바로 쓰는 한 문장. 중국어는 8~18자, 스페인어는 3~10단어.",
  "두 개는 성격이 달라야 한다(예: ① 확인·동의 ② 되묻기 / ① 정중한 거절 ② 대안 제시 / ① 금액 확인 ② 일정 제안).",
  "숫자·가격·날짜·약속을 단정하지 않는다. 모르면 '확인해 보겠다' 쪽으로 말한다.",
  "인사·감사·사과처럼 대답이 필요 없는 말에도 자연스럽게 받아치는 말을 준다.",
  "병음(zh)은 성조 숫자 없이 띄어 쓴다. 스페인어 발음(pron)은 한국어로 적는다(예: 씽 쿠일리에르 까르따).",
  'JSON만 출력: {"ko":"번역","tip":"상대가 원하는 것 한 줄(한국어, 15자 이내)","replies":[{"text":"상대 언어","pron":"병음 또는 한국어 발음","ko":"한국어 뜻"},{"text":"","pron":"","ko":""}]}',
].join("\n");

async function g2Reply(env, text, lang, hist) {
  const msgs = [{ role: "system", content: G2_SYS.replace("{LANG}", lang === "es" ? "스페인어(es)" : "중국어(zh)") }];
  const prev = [];
  (Array.isArray(hist) ? hist : []).slice(-3).forEach((h) => {
    const a = String((h && h.src) || "").replace(/\s+/g, " ").trim().slice(0, 100);
    const b = String((h && h.ko) || "").replace(/\s+/g, " ").trim().slice(0, 100);
    if (a) prev.push("상대: " + a + (b ? " → 나(한국어): " + b : ""));
  });
  let user = "";
  if (prev.length) user += "직전 대화(오래된 것부터):\n" + prev.join("\n") + "\n\n";
  user += "이번 상대 발언(" + (lang === "es" ? "스페인어" : "중국어") + " 원문):\n" + text;
  msgs.push({ role: "user", content: user });
  const body = { model: env.G2_MODEL || "qwen3.8-flash", messages: msgs, temperature: 0.3, response_format: { type: "json_object" }, enable_thinking: false };
  let j;
  try { j = await g2Post(env, body); }
  catch (e) {
    if (!/response_format|json/i.test(String((e && e.message) || ""))) throw e;
    delete body.response_format;
    j = await g2Post(env, body);
  }
  const raw = g2Say(j);
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  let o = {};
  if (a >= 0 && b > a) { try { o = JSON.parse(raw.slice(a, b + 1)); } catch {} }
  const clean = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const replies = (Array.isArray(o.replies) ? o.replies : [])
    .map((r) => ({ text: clean(r && r.text, 80), pron: clean(r && r.pron, 80), ko: clean(r && r.ko, 120) }))
    .filter((r) => r.text)
    .slice(0, 2);
  return { ko: clean(o.ko, 300), tip: clean(o.tip, 60), replies };
}

export async function g2Turn(env, b, h) {
  const lang = b.lang === "es" ? "es" : "zh";
  const cap = Number(env.G2_DAY_MAX) || 400;
  const key = "g2:" + g2Day() + ":" + h;
  const used = Number(await env.KV.get(key)) || 0;
  if (used >= cap) throw gerr("daily_cap", "오늘 G2 통역 한도(" + cap + "번)를 다 썼습니다.", 429);

  const t0 = Date.now();
  let text = String(b.text || "").replace(/\s+/g, " ").trim().slice(0, 400);
  let asrMs = 0;
  if (!text) {
    const wav = String(b.wav || "").replace(/^data:[^,]+,/, "");
    if (wav.length < 1600) throw gerr("no_audio", "오디오가 비었습니다.", 400);
    if (wav.length > 12e6) throw gerr("too_big", "오디오가 너무 깁니다.", 400);
    text = await g2Asr(env, wav, lang);
    asrMs = Date.now() - t0;
    if (!text) return { original: "", lang, ko: "", replies: [], note: "no_speech", ms: { asr: asrMs, llm: 0 } };
  }
  const t1 = Date.now();
  const out = await g2Reply(env, text, lang, b.hist);
  const llmMs = Date.now() - t1;
  await env.KV.put(key, String(used + 1), { expirationTtl: 2 * 86400 }).catch(() => {});
  return { original: text, lang, ko: out.ko, tip: out.tip, replies: out.replies, ms: { asr: asrMs, llm: llmMs } };
}

export const G2_HTML = String.raw`<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#1664B0">
<meta name="apple-mobile-web-app-capable" content="yes">
<link rel="apple-touch-icon" href="/icon-180.png">
<title>G2 통역 · 대답</title>
<style>
:root{--sky:#1664B0;--bg:#EFE8DE;--card:#F7F2EA;--ink:#1A2330;--ink2:#5E6672;--line:#D9CEBD;--red:#D21624;--g:#38ff6e;--g2bg:#061209;--g2bd:#174724}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 -apple-system,"Apple SD Gothic Neo","PingFang SC",system-ui,sans-serif}
body{display:flex;flex-direction:column;min-height:100vh}
header{background:var(--sky);color:#fff;padding:calc(env(safe-area-inset-top) + 10px) 14px 10px;border-bottom:3px solid var(--red);display:flex;align-items:center;gap:10px}
header h1{margin:0;font-size:17px;flex:1}
a.bk{color:#fff;text-decoration:none;font-size:22px;line-height:1;padding:0 2px}
.pill{font-size:11px;background:rgba(255,255,255,.18);padding:4px 9px;border-radius:999px;white-space:nowrap}
main{flex:1;width:100%;max-width:680px;margin:0 auto;padding:12px 14px calc(env(safe-area-inset-bottom) + 40px)}
.ctl{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:12px}
button.big{width:100%;padding:16px;border:0;border-radius:14px;background:var(--red);color:#fff;font-size:18px;font-weight:800;letter-spacing:.3px}
button.big.on{background:var(--ink)}
.row{display:flex;align-items:center;gap:8px;margin-top:10px;font-size:12.5px;color:var(--ink2)}
.row .lb{min-width:56px;font-weight:700;color:var(--ink)}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{padding:7px 11px;border-radius:999px;border:1px solid var(--line);background:#fff;font-size:13px;font-weight:700;cursor:pointer}
.chip.on{background:var(--sky);color:#fff;border-color:var(--sky)}
.lvl{height:6px;background:#E4DACA;border-radius:99px;margin-top:12px;overflow:hidden}
.lvl i{display:block;height:100%;width:0;background:var(--sky);transition:width .1s}
.st{font-size:12.5px;color:var(--ink2);margin-top:8px;min-height:18px}
.prev{margin-top:12px}
.ph{font-size:11px;letter-spacing:1.2px;color:var(--ink2);text-transform:uppercase}
pre#lens{background:var(--g2bg);border:1px solid var(--g2bd);color:var(--g);border-radius:12px;padding:10px 12px;font:12px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;min-height:110px;margin:6px 0 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:11px 13px;margin-top:10px;cursor:pointer}
.card .src{font-size:13px;color:var(--ink2)}
.card .ko{font-size:19px;font-weight:800;line-height:1.4;margin-top:2px}
.card .rep{margin-top:8px;border-top:1px dashed var(--line);padding-top:8px}
.card .r{padding:5px 0}
.card .r b{font-size:16px;display:block;font-weight:800}
.card .r span{font-size:12.5px;color:var(--ink2)}
.card .r .m{font-size:13px;color:var(--ink)}
.man{display:flex;gap:8px;margin-top:14px}
.man input{flex:1;min-width:0;padding:11px;border:1px solid var(--line);border-radius:10px;font-size:15px;background:#fff}
.man button{border:0;background:var(--sky);color:#fff;border-radius:10px;padding:0 16px;font-weight:800}
.gate{margin-top:26px;text-align:center}
.gate p{margin:0 0 10px;color:var(--ink2);font-size:14px}
.gate input{padding:11px;border:1px solid var(--line);border-radius:10px;font-size:16px;width:62%}
.gate button{margin-left:6px;padding:11px 16px;border:0;border-radius:10px;background:var(--sky);color:#fff;font-weight:800}
.hide{display:none}
.hint{font-size:12.5px;color:var(--ink2);line-height:1.6;margin-top:16px}
.hint b{color:var(--ink)}
</style></head><body>
<header><a class="bk" href="/hub" aria-label="도구함">‹</a><h1>🕶 G2 통역 · 대답</h1><span class="pill" id="conn">연결 중…</span></header>
<main>
  <div id="gate" class="gate hide"><p>박비서 초대 코드를 넣어 주세요</p><input id="ci" placeholder="초대 코드" autocomplete="off"><button id="cs">열기</button></div>
  <section id="app" class="hide">
    <div class="ctl">
      <button id="go" class="big">듣기 시작</button>
      <div class="row"><span class="lb">상대 언어</span><div class="chips" id="langCh"><div class="chip" data-v="zh">🇨🇳 중국어</div><div class="chip" data-v="es">🇪🇸 스페인어</div></div></div>
      <div class="row"><span class="lb">마이크</span><div class="chips" id="micCh"><div class="chip" data-v="glasses">안경</div><div class="chip" data-v="phone">폰</div></div></div>
      <div class="lvl"><i id="lvl"></i></div>
      <div class="st" id="st"></div>
    </div>
    <div class="prev"><div class="ph">안경 화면</div><pre id="lens"></pre></div>
    <div id="list"></div>
    <div class="man"><input id="mi" placeholder="직접 입력해 번역·대답 받기" autocomplete="off"><button id="ms">보내기</button></div>
    <div class="hint">
      <b>안경</b> — 한 번 탭: 듣기 멈춤(지금까지 한 말 보냄) / 다시 시작 · 두 번 탭: 종료 · 위/아래 스와이프: 지난 대화<br>
      <b>이 화면</b> — 상대 말 한국어 번역, 바로 쓸 대답 2개. 카드를 누르면 대답을 복사합니다.<br>
      <b>처음</b> — Even Hub 개발자 허브에서 이 주소를 열고, 안경 마이크 권한을 허용해 주세요.
    </div>
  </section>
</main>
<script type="module">
import { waitForEvenAppBridge, TextContainerProperty, CreateStartUpPageContainer, TextContainerUpgrade, AudioInputSource } from '/g2-sdk.js';

var $ = function (i) { return document.getElementById(i); };
var CODE = '', LANG = 'zh', MIC = 'glasses';
try { CODE = localStorage.getItem('pb-code') || ''; } catch (e) {}
try { var q = new URLSearchParams(location.search).get('code'); if (q) CODE = q.trim(); } catch (e) {}
try { var l = localStorage.getItem('g2-lang'); if (l === 'es' || l === 'zh') LANG = l; } catch (e) {}
try { var m = localStorage.getItem('g2-mic'); if (m === 'phone' || m === 'glasses') MIC = m; } catch (e) {}

var bridge = null, pageReady = false, glasses = false;
var listening = false, busy = false, queue = [], turns = [], viewIdx = -1, lastErr = '', viewNote = '';
var actx = null, node = null, media = null, vad = null, scrollLock = 0, bridgeFailed = false;

// ---------- 안경 화면 글자 수 계산 ----------
// firmware 글꼴: 한 줄 높이 27px, 576x288 안쪽 폭 ~568px. 좁은 글자 13px, 넓은 글자(한글·한자) 24px 로 어림한다.
function cw(ch) {
  var c = ch.charCodeAt(0);
  if (c === 32) return 7;
  if (c === 9) return 14;
  if (c < 0x2E80) return 13;
  return 24;
}
function px(s) { var w = 0; for (var i = 0; i < s.length; i++) w += cw(s.charAt(i)); return w; }
function fit(s, maxPx) {
  s = String(s == null ? '' : s).replace(/[\n\r\t]+/g, ' ');
  if (!s.replace(/ /g, '')) return '';
  if (px(s) <= maxPx) return s.replace(/ +$/, '');
  var out = '', w = 0, lim = maxPx - 13;
  for (var i = 0; i < s.length; i++) {
    var c = cw(s.charAt(i));
    if (w + c > lim) break;
    out += s.charAt(i); w += c;
  }
  return out.replace(/ +$/, '') + '…';
}
function wrap(s, maxPx, maxLines) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  var lines = [], cur = '', w = 0;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i), c = cw(ch);
    if (ch === ' ' && !cur) continue;
    if (w + c > maxPx - 13) { lines.push(cur.replace(/\s+$/, '')); cur = ''; w = 0; if (ch === ' ') continue; }
    cur += ch; w += c;
    if (lines.length >= maxLines) break;
  }
  if (cur && lines.length < maxLines + 1) lines.push(cur);
  if (lines.length > maxLines) lines = lines.slice(0, maxLines);
  if (px(s) > maxPx * maxLines) {
    var last = lines[maxLines - 1] || '';
    lines[maxLines - 1] = fit(last + '…', maxPx).replace(/…+$/, '…');
  }
  return lines;
}

// ---------- 상태 → 안경 글 ----------
function lensLines() {
  var W = 556;
  var t = null;
  if (viewIdx >= 0 && turns[viewIdx]) t = turns[viewIdx];
  else if (turns.length) t = turns[turns.length - 1];
  var head = lastErr ? '! ' + lastErr : busy ? '◌ 번역 중' : listening ? '● 듣는 중' : '■ 멈춤';
  var tag = LANG === 'es' ? 'ES→KO' : 'ZH→KO';
  var tail = '';
  if (t && t.sec) tail = ' ' + t.sec + 's';
  if (viewIdx >= 0) tail += ' ' + (viewIdx + 1) + '/' + turns.length;
  var l1 = head + ' ' + tag + tail;
  var rule = '';
  var room = W - px(l1) - 16;
  if (room >= 26) { var n = Math.min(26, Math.floor(room / 13)); for (var i = 0; i < n; i++) rule += '─'; }
  var out = [l1 + (rule ? ' ' + rule : '')];
  if (!t) {
    out.push('상대 말을 한국어로, 바로 쓸 대답 2개까지');
    out.push('탭: 듣기 시작 / 두 번 탭: 종료');
    if (!CODE) out.push('폰 화면에서 초대 코드를 넣어 주세요');
    else if (bridgeFailed) out.push('안경 없음 · 이 폰 화면으로 쓰세요');
    else out.push('안경 연결 중…');
    return out;
  }
  out.push(fit('[상대] ' + t.src, W));
  var ko = wrap(t.ko || '(번역 없음)', W, 2);
  for (var k = 0; k < ko.length; k++) out.push(ko[k]);
  var rs = (t.replies || []).slice(0, 2);
  for (var r = 0; r < rs.length; r++) {
    out.push(fit((r + 1) + ') ' + rs[r].text, W));
    if (rs[r].pron) out.push(fit('   ' + rs[r].pron, W));
    out.push(fit('   ' + (rs[r].ko || ''), W));
  }
  if (!rs.length) out.push('(대답 없음)');
  if (out.length > 10) out = out.slice(0, 10);
  return out;
}
function lensText() { return lensLines().join('\n'); }

function render() {
  var txt = lensText();
  $('lens').textContent = txt;
  if (bridge && pageReady) {
    try {
      var p = bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: 1, containerName: 'main', content: txt }));
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }
}

// ---------- 폰 화면 ----------
function note(s) { viewNote = s || ''; $('st').textContent = s || ''; }
function conn(s) { $('conn').textContent = s; }
function level(rms) {
  var v = Math.max(0, Math.min(1, rms / 4000));
  $('lvl').style.width = Math.round(v * 100) + '%';
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function addCard(t, i) {
  var d = document.createElement('div');
  d.className = 'card';
  var h = '<div class="src">' + esc(t.src) + (t.sec ? ' · ' + t.sec + 's' : '') + '</div>';
  h += '<div class="ko">' + esc(t.ko || '(번역 없음)') + '</div>';
  if (t.replies && t.replies.length) {
    h += '<div class="rep">';
    for (var k = 0; k < t.replies.length; k++) {
      var r = t.replies[k];
      h += '<div class="r"><b>' + (k + 1) + ') ' + esc(r.text) + '</b>';
      if (r.pron) h += '<span>' + esc(r.pron) + '</span>';
      if (r.ko) h += '<div class="m">' + esc(r.ko) + '</div>';
      h += '</div>';
    }
    h += '</div>';
  }
  if (t.tip) h += '<div class="src" style="margin-top:6px">💡 ' + esc(t.tip) + '</div>';
  d.innerHTML = h;
  d.onclick = function () {
    var copy = '';
    (t.replies || []).forEach(function (r, k) { copy += (k + 1) + ') ' + r.text + '\n'; });
    if (copy) {
      try { navigator.clipboard.writeText(copy.trim()); note('대답을 복사했습니다'); } catch (e) {}
    }
    viewIdx = i; render();
  };
  $('list').insertBefore(d, $('list').firstChild);
}
function chipSync() {
  var ls = $('langCh').children, ms = $('micCh').children, i;
  for (i = 0; i < ls.length; i++) ls[i].className = 'chip' + (ls[i].getAttribute('data-v') === LANG ? ' on' : '');
  for (i = 0; i < ms.length; i++) ms[i].className = 'chip' + (ms[i].getAttribute('data-v') === MIC ? ' on' : '');
  $('go').textContent = listening ? '■ 멈추기' : '듣기 시작';
  $('go').className = 'big' + (listening ? ' on' : '');
}

// ---------- 오디오 ----------
function newVad() { return { frames: [], pre: [], inSpeech: false, sil: 0, speech: 0, noise: 130 }; }
function toI16(pcm) {
  var u = pcm;
  if (typeof u === 'string') {
    var bin = atob(u), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    u = a;
  } else if (Array.isArray(u)) u = new Uint8Array(u);
  else if (u instanceof ArrayBuffer) u = new Uint8Array(u);
  else if (u && u.buffer instanceof ArrayBuffer) u = new Uint8Array(u.buffer, u.byteOffset || 0, u.byteLength || u.buffer.byteLength);
  if (!u || !u.length) return null;
  var n = u.length >> 1, out = new Int16Array(n);
  for (var k = 0; k < n; k++) { var v = u[2 * k] | (u[2 * k + 1] << 8); out[k] = v >= 0x8000 ? v - 0x10000 : v; }
  return out;
}
function pushPcm(i16) {
  if (!i16 || !i16.length || !vad) return;
  var n = i16.length, ms = n / 16, sum = 0, i, v;
  for (i = 0; i < n; i++) { v = i16[i]; sum += v * v; }
  var rms = Math.sqrt(sum / n);
  level(rms);
  var thr = Math.max(340, vad.noise * 3);
  if (rms > thr) {
    if (!vad.inSpeech) { vad.inSpeech = true; vad.speech = 0; vad.sil = 0; vad.frames = vad.pre.slice(); vad.pre = []; }
    vad.sil = 0;
  } else {
    if (!vad.inSpeech) {
      vad.noise = vad.noise * 0.94 + rms * 0.06;
      vad.pre.push(i16);
      if (vad.pre.length > 6) vad.pre.shift();
      return;
    }
    vad.sil += ms;
  }
  vad.frames.push(i16);
  vad.speech += ms;
  if (vad.sil >= 900 || vad.speech >= 8000) flushSeg();
}
function flushSeg() {
  if (!vad || !vad.inSpeech) return;
  var frames = vad.frames, ms = vad.speech, noise = vad.noise;
  vad = newVad(); vad.noise = noise;
  if (ms < 420) return;
  var n = 0, i;
  for (i = 0; i < frames.length; i++) n += frames[i].length;
  if (!n) return;
  var all = new Int16Array(n), o = 0;
  for (i = 0; i < frames.length; i++) { all.set(frames[i], o); o += frames[i].length; }
  if (queue.length >= 2) { note('처리 중 — 방금 말은 건너뜀'); return; }
  queue.push(all);
  pump();
}
function b64(u) {
  var s = '', i;
  for (i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function wav64(i16) {
  var n = i16.length * 2, ab = new ArrayBuffer(44 + n), v = new DataView(ab);
  var s = function (o, t) { for (var i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  s(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(ab).set(new Uint8Array(i16.buffer, i16.byteOffset, n), 44);
  return b64(new Uint8Array(ab));
}
function to16(f, sr) {
  var i, j, out;
  if (sr === 16000) {
    out = new Int16Array(f.length);
    for (i = 0; i < f.length; i++) { var x = Math.max(-1, Math.min(1, f[i])); out[i] = x < 0 ? x * 0x8000 : x * 0x7fff; }
    return out;
  }
  var ratio = sr / 16000, n = Math.floor(f.length / ratio);
  out = new Int16Array(n);
  for (i = 0; i < n; i++) {
    var a = Math.floor(i * ratio), b = Math.min(f.length, Math.floor((i + 1) * ratio)), sum = 0, c = 0;
    for (j = a; j < b; j++) { sum += f[j]; c++; }
    var y = c ? sum / c : 0;
    y = Math.max(-1, Math.min(1, y));
    out[i] = y < 0 ? y * 0x8000 : y * 0x7fff;
  }
  return out;
}

function startPhoneMic() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { note('이 기기에서 마이크를 쓸 수 없습니다'); stopListen(); return; }
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }).then(function (st) {
    media = st;
    var AC = window.AudioContext || window.webkitAudioContext;
    actx = new AC();
    if (actx.state === 'suspended' && actx.resume) actx.resume();
    var src = actx.createMediaStreamSource(st);
    node = actx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = function (e) { if (listening) pushPcm(to16(e.inputBuffer.getChannelData(0), actx.sampleRate)); };
    src.connect(node);
    node.connect(actx.destination);
    note('폰 마이크로 듣는 중');
  }).catch(function () { note('폰 마이크를 열 수 없습니다 (권한을 확인해 주세요)'); stopListen(); });
}
function stopPhoneMic() {
  try { if (node) { node.disconnect(); node.onaudioprocess = null; } } catch (e) {}
  try { if (media) media.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
  try { if (actx) actx.close(); } catch (e) {}
  node = null; media = null; actx = null;
}

function startListen() {
  if (!CODE) { gate(); return; }
  if (listening) return;
  listening = true; vad = newVad(); lastErr = ''; viewIdx = -1;
  note(MIC === 'glasses' ? '안경 마이크 여는 중…' : '폰 마이크 여는 중…');
  chipSync(); render();
  if (MIC === 'glasses' && bridge && pageReady) {
    Promise.resolve(bridge.audioControl(true, AudioInputSource.Glasses)).then(function (ok) {
      if (ok === false) { MIC = 'phone'; savePrefs(); chipSync(); note('안경 마이크를 못 열어 폰 마이크로 전환'); startPhoneMic(); }
      else note('안경 마이크로 듣는 중 — 말이 끝나면(0.9초 조용) 자동 전송');
    }).catch(function () { MIC = 'phone'; savePrefs(); chipSync(); note('안경 마이크 오류 — 폰 마이크로 전환'); startPhoneMic(); });
  } else startPhoneMic();
}
function stopListen() {
  if (listening) flushSeg();
  listening = false; vad = null;
  try { if (bridge && pageReady && MIC === 'glasses') bridge.audioControl(false); } catch (e) {}
  stopPhoneMic();
  note('멈췄습니다. 탭하거나 듣기 시작을 누르면 다시 듣습니다');
  chipSync(); render();
}

// ---------- 서버 ----------
function histOf() { return turns.slice(-3).map(function (t) { return { src: t.src, ko: t.ko }; }); }
function ask(body) {
  if (!CODE) { gate(); return Promise.reject(new Error('no code')); }
  var ac = new AbortController(), to = setTimeout(function () { ac.abort(); }, 32000);
  return fetch('/g2/turn', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal })
    .then(function (r) { return r.json(); })
    .then(function (j) { clearTimeout(to); return j; })
    .then(function (j) { if (j && j.error) throw new Error(j.error === 'not_allowed' ? '초대 코드가 맞지 않습니다' : (j.detail || j.error)); return j; })
    .catch(function (e) { clearTimeout(to); throw new Error(e && e.name === 'AbortError' ? '서버 응답 없음(시간 초과)' : String((e && e.message) || e)); });
}
function pump() {
  if (busy || !queue.length) return;
  var pcm = queue.shift();
  busy = true; note('번역 중…'); render();
  ask({ code: CODE, lang: LANG, wav: wav64(pcm), hist: histOf() }).then(function (j) {
    if (!j.original) note('못 들었습니다 — 다시 말해 주세요');
    else { addTurn(j); note(''); }
  }).catch(function (e) { lastErr = String(e.message || e).slice(0, 40); note('오류: ' + lastErr); })
    .then(function () { busy = false; render(); pump(); });
}
function addTurn(j) {
  var ms = j.ms || {};
  var sec = Math.max(1, Math.round(((ms.asr || 0) + (ms.llm || 0)) / 1000));
  var t = { src: j.original, ko: j.ko, tip: j.tip || '', replies: j.replies || [], sec: sec, at: Date.now() };
  turns.push(t);
  if (turns.length > 60) turns.shift();
  viewIdx = -1;
  addCard(t, turns.length - 1);
  render();
}
function sendText() {
  var el = $('mi'), text = el.value.trim();
  if (!text) return;
  el.value = ''; busy = true; note('번역 중…'); render();
  ask({ code: CODE, lang: LANG, text: text, hist: histOf() }).then(function (j) {
    if (j.original) addTurn(j); note('');
  }).catch(function (e) { lastErr = String(e.message || e).slice(0, 40); note('오류: ' + lastErr); })
    .then(function () { busy = false; render(); });
}

// ---------- 안경 이벤트 ----------
function onKey(type) {
  var now = Date.now();
  if (type === 3) { try { bridge.shutDownPageContainer(1); } catch (e) {} return; }
  if (type === 1 || type === 2) {
    if (now - scrollLock < 400 || !turns.length) return;
    scrollLock = now;
    if (type === 1) viewIdx = viewIdx < 0 ? turns.length - 1 : Math.max(0, viewIdx - 1);
    else viewIdx = viewIdx >= turns.length - 1 ? -1 : viewIdx + 1;
    render();
    return;
  }
  if (type === 4 || type === 5) { if (type === 4) render(); return; }
  // CLICK (0 또는 없음)
  if (viewIdx >= 0) { viewIdx = -1; render(); return; }
  if (listening) stopListen(); else startListen();
}

// ---------- 초기화 ----------
function savePrefs() {
  try { localStorage.setItem('pb-code', CODE); localStorage.setItem('g2-lang', LANG); localStorage.setItem('g2-mic', MIC); } catch (e) {}
}
function gate() { $('gate').className = 'gate'; $('app').className = 'hide'; }
function showApp() { $('gate').className = 'gate hide'; $('app').className = ''; chipSync(); render(); }

function initGlasses() {
  var done = false;
  waitForEvenAppBridge().then(function (b) {
    bridge = b; glasses = true;
    conn('안경 연결됨');
    return bridge.createStartUpPageContainer(new CreateStartUpPageContainer({
      containerTotalNum: 1,
      textObject: [new TextContainerProperty({
        xPosition: 0, yPosition: 0, width: 576, height: 288, borderWidth: 0, borderColor: 5, paddingLength: 4,
        containerID: 1, containerName: 'main', content: lensText(), isEventCapture: 1, textColor: 4
      })]
    }));
  }).then(function (res) {
    if (done) return;
    done = true;
    pageReady = (res === 0 || res === 'APP_REQUEST_CREATE_PAGE_SUCCESS' || res === true);
    if (!pageReady) { bridgeFailed = true; conn('화면 생성 실패'); note('안경 화면을 만들지 못했습니다 — 이 폰 화면으로 쓰세요'); }
    else conn('안경 준비됨');
    render();
    bridge.onEvenHubEvent(function (ev) {
      if (!ev) return;
      if (ev.audioEvent) { if (MIC === 'glasses' && listening) pushPcm(toI16(ev.audioEvent.audioPcm)); return; }
      var et = ev.sysEvent ? ev.sysEvent.eventType : (ev.textEvent ? ev.textEvent.eventType : undefined);
      onKey(et);
    });
  }).catch(function () {
    if (done) return;
    done = true;
    glasses = false; pageReady = false; bridgeFailed = true;
    conn('폰 모드');
    note('안경이 연결되지 않았습니다 — 폰 마이크와 이 화면으로 쓸 수 있습니다');
    render();
  });
  setTimeout(function () { if (!done) { conn('웹 미리보기'); bridgeFailed = true; note('Even Hub 밖에서 열었습니다 — 폰 마이크로 시험할 수 있습니다'); render(); } }, 4000);
}

$('go').onclick = function () { if (!CODE) { gate(); return; } if (listening) stopListen(); else startListen(); };
$('ms').onclick = sendText;
$('mi').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendText(); });
$('ci').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('cs').click(); });
$('cs').onclick = function () {
  var v = $('ci').value.trim();
  if (!v) return;
  CODE = v; savePrefs(); showApp(); note('준비됐습니다 — 듣기 시작을 누르세요');
};
(function chips() {
  var i, ls = $('langCh').children, ms = $('micCh').children;
  for (i = 0; i < ls.length; i++) ls[i].onclick = function () {
    if (listening) return note('듣기를 멈추고 언어를 바꿔 주세요');
    LANG = this.getAttribute('data-v'); viewIdx = -1; savePrefs(); chipSync(); render();
  };
  for (i = 0; i < ms.length; i++) ms[i].onclick = function () {
    if (listening) return note('듣기를 멈추고 마이크를 바꿔 주세요');
    MIC = this.getAttribute('data-v'); savePrefs(); chipSync();
  };
})();

if (CODE) { showApp(); note('듣기 시작을 누르세요'); } else gate();
initGlasses();
</script>
</body></html>`;
