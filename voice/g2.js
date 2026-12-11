// =========================================================
// 🕶 G2 실시간 통역·추천 답변 — 서버 쪽 (POST /g2/turn · GET /g2-sdk.js). 화면은 voice/g2app.js(GET /g2, '오늘'과 한 앱)
//  GET  /g2-sdk.js       @evenrealities/even_hub_sdk 0.0.16 번들(g2sdk.js) — 같은 도메인에서 서빙(외부 CDN 없음)
//  POST /g2/turn         {code, lang:zh|es, wav(base64 16kHz 모노 PCM16 WAV) | text, hist[{src,ko}]}
//                        → {original, lang, ko, tip, replies:[{text,pron,ko}], ms:{asr,llm}}
//  음성: 안경 4mic → 16kHz PCM16 Uint8Array 를 앱에서 VAD(무음 0.9초·최대 8초)로 끊어 보냄. 폰 마이크도 같은 경로.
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

// 음성 인식 — 中文(zh)·스페인어(es)·영어(en). 업무공간 주소가 모델을 모르면 공용 주소로 한 번 더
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
  "대답 규칙: 실제 대화에서 바로 쓰는 한 문장. 중국어는 8~18자, 스페인어·영어는 3~10단어.",
  "두 개는 성격이 달라야 한다(예: ① 확인·동의 ② 되묻기 / ① 정중한 거절 ② 대안 제시 / ① 금액 확인 ② 일정 제안).",
  "숫자·가격·날짜·약속을 단정하지 않는다. 모르면 '확인해 보겠다' 쪽으로 말한다.",
  "인사·감사·사과처럼 대답이 필요 없는 말에도 자연스럽게 받아치는 말을 준다.",
  "병음(zh)은 성조 숫자 없이 띄어 쓴다. 스페인어 발음(pron)은 한국어로 적는다(예: 씽 쿠일리에르 까르따). 영어는 pron 을 빈 문자열로 둔다.",
  'JSON만 출력: {"ko":"번역","tip":"상대가 원하는 것 한 줄(한국어, 15자 이내)","replies":[{"text":"상대 언어","pron":"병음 또는 한국어 발음","ko":"한국어 뜻"},{"text":"","pron":"","ko":""}]}',
].join("\n");

const G2_LANG_KO = { zh: "중국어", es: "스페인어", en: "영어" };

async function g2Reply(env, text, lang, hist) {
  const msgs = [{ role: "system", content: G2_SYS.replace("{LANG}", G2_LANG_KO[lang] + "(" + lang + ")") }];
  const prev = [];
  (Array.isArray(hist) ? hist : []).slice(-3).forEach((h) => {
    const a = String((h && h.src) || "").replace(/\s+/g, " ").trim().slice(0, 100);
    const b = String((h && h.ko) || "").replace(/\s+/g, " ").trim().slice(0, 100);
    if (a) prev.push(h && h.me ? "나(한국어로 말함): " + a + (b ? " → 상대에게 한 말: " + b : "") : "상대: " + a + (b ? " → 나(한국어): " + b : ""));
  });
  let user = "";
  if (prev.length) user += "직전 대화(오래된 것부터):\n" + prev.join("\n") + "\n\n";
  user += "이번 상대 발언(" + G2_LANG_KO[lang] + " 원문):\n" + text;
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
    .map((r) => ({ text: clean(r && r.text, 80), pron: lang === "en" ? "" : clean(r && r.pron, 80), ko: clean(r && r.ko, 120) }))
    .filter((r) => r.text)
    .slice(0, 2);
  return { ko: clean(o.ko, 300), tip: clean(o.tip, 60), replies };
}

// 내 말 모드(2026-12-11 소유자 '1번 먼저 해 줘'): 사용자가 한국어로 한 말 → 상대 언어로 바로 말할 문장 2개
const G2_ME_SYS = [
  "너는 한국인의 통역 도우미다. 사용자가 스마트 안경을 쓰고 상대에게 하고 싶은 말을 한국어로 방금 말했다.",
  "상대 언어: {LANG}. 그 말을 사용자가 그대로 읽어서 말할 수 있는 상대 언어 문장 2개로 바꾼다.",
  "① 뜻을 그대로 살린 자연스러운 문장 ② 같은 뜻을 더 짧고 쉽게(또는 업무 자리에 맞게 더 정중하게).",
  "원문에 없는 숫자·가격·날짜·약속을 더하지 않는다. 음성 인식 결과라 오타·띄어쓰기가 틀릴 수 있으니 뜻을 살려 읽는다.",
  "pron: 중국어는 병음(성조 숫자 없이 띄어 씀), 스페인어는 한국어 발음, 영어는 빈 문자열.",
  "ko: 그 문장을 다시 한국어로 옮긴 뜻(사용자가 맞게 말하는지 확인용, 짧게).",
  'JSON만 출력: {"replies":[{"text":"상대 언어","pron":"","ko":"한국어 뜻"},{"text":"","pron":"","ko":""}]}',
].join("\n");

async function g2Mine(env, text, lang, hist) {
  const msgs = [{ role: "system", content: G2_ME_SYS.replace("{LANG}", G2_LANG_KO[lang] + "(" + lang + ")") }];
  const prev = [];
  (Array.isArray(hist) ? hist : []).slice(-3).forEach((h) => {
    const a = String((h && h.src) || "").replace(/\s+/g, " ").trim().slice(0, 100);
    if (a) prev.push((h && h.me ? "나: " : "상대: ") + a);
  });
  let user = "";
  if (prev.length) user += "직전 대화(오래된 것부터, 말투·맥락 참고용):\n" + prev.join("\n") + "\n\n";
  user += "내가 하고 싶은 말(한국어):\n" + text;
  msgs.push({ role: "user", content: user });
  const body = { model: env.G2_MODEL || "qwen3.8-flash", messages: msgs, temperature: 0.2, response_format: { type: "json_object" }, enable_thinking: false };
  let j;
  try { j = await g2Post(env, body); }
  catch (e) {
    if (!/response_format|json/i.test(String((e && e.message) || ""))) throw e;
    delete body.response_format;
    j = await g2Post(env, body);
  }
  const raw = g2Say(j);
  const a = raw.indexOf("{"), z = raw.lastIndexOf("}");
  let o = {};
  if (a >= 0 && z > a) { try { o = JSON.parse(raw.slice(a, z + 1)); } catch {} }
  const clean = (v, n) => String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, n);
  const replies = (Array.isArray(o.replies) ? o.replies : [])
    .map((r) => ({ text: clean(r && r.text, 120), pron: lang === "en" ? "" : clean(r && r.pron, 120), ko: clean(r && r.ko, 120) }))
    .filter((r) => r.text)
    .slice(0, 2);
  return { ko: "", tip: "", replies };
}

export async function g2Turn(env, b, h) {
  const lang = b.lang === "es" || b.lang === "en" ? b.lang : "zh";
  const me = b.me === true;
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
    text = await g2Asr(env, wav, me ? "ko" : lang);
    asrMs = Date.now() - t0;
    if (!text) return { original: "", lang, me, ko: "", replies: [], note: "no_speech", ms: { asr: asrMs, llm: 0 } };
  }
  const t1 = Date.now();
  const out = me ? await g2Mine(env, text, lang, b.hist) : await g2Reply(env, text, lang, b.hist);
  const llmMs = Date.now() - t1;
  await env.KV.put(key, String(used + 1), { expirationTtl: 2 * 86400 }).catch(() => {});
  return { original: text, lang, me, ko: out.ko, tip: out.tip, replies: out.replies, ms: { asr: asrMs, llm: llmMs } };
}

// 화면은 2026-12-11 '오늘'과 합쳐 voice/g2app.js 의 G2_APP_HTML 로 옮김(GET /g2).

// POST /g2/turn — 비공개 빌드(.ehpk)는 출처(origin)를 미리 알 수 없어 CORS * 로 자기 응답. 인증은 본문의 초대 코드.
const T_HDR = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type", "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const tOut = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: T_HDR });
export async function g2TurnRoute(req, env, allowed, hash) {
  if (req.method === "OPTIONS") return new Response(null, { headers: T_HDR });
  if (req.method !== "POST") return tOut({ error: "not_found" }, 404);
  let b = {};
  try { b = JSON.parse(await req.text()); } catch { return tOut({ error: "bad_json" }, 400); }
  if (!allowed(env, b.code)) return tOut({ error: "not_allowed" }, 403);
  if (!env.DASHSCOPE_API_KEY) return tOut({ error: "config", detail: "DASHSCOPE_API_KEY 시크릿 없음" }, 500);
  try { return tOut(await g2Turn(env, b, await hash(String(b.code).trim()))); }
  catch (e) { return tOut({ error: e.code || "server", detail: String((e && e.message) || e).slice(0, 300) }, e.status || 500); }
}
