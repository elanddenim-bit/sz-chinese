// =========================================================
// 🕶 G2 — Even Realities G2 안경 한 앱: '오늘'(아침 화면·다음 일정) + '통역'(상대 말 번역·대답 2개)  GET /g2
//  2026-12-11 소유자 '응 합치자': 예전 /g2(통역, g2.js)와 /g2/day(오늘, g2day.js)를 한 주소·한 QR 로. /g2/day 는 /g2 로 넘김.
//  안경 기본 화면 = 오늘(마이크 꺼짐). 두 번 탭 = 오늘 ↔ 통역. 통역으로 넘어가면 바로 듣기 시작, 오늘로 돌아오면 마이크 끔.
//    오늘: 탭 = 아침 화면→다음 일정→그다음 · 위로 스와이프 = 앞으로(맨 앞이면 아침) · 아래로 = 그다음
//    통역: 탭 = 듣기 멈춤/다시 시작(멈출 때 남은 말 보냄) · 위/아래 스와이프 = 지난 대화
//  안경 화면 닫기는 폰 화면 버튼(두 번 탭이 전환으로 바뀌어서). 실제 안경에서 길게 누르기가 오면 그걸로 옮길 수 있음.
//  폰 화면: 위 탭 [오늘][통역] — 안경 모드와 같이 움직임. 서버는 그대로: POST /g2/day/data(g2day.js) · POST /g2/turn(g2.js, 千问).
//  초대 코드 pb-code 하나(박비서와 같은 저장소), 서버가 거절하면 지우고 다시 넣는 칸.
//  안경 글: 9줄까지(시뮬레이터 10줄째 잘림), 가로줄(─) 안 씀. [필수] Anthropic 호출 없음, 외부 CDN 없음(SDK 는 /g2-sdk.js).
//  비공개 빌드(voice/g2pack/build.mjs)도 이 화면을 씀 — 서버 호출(/g2/day/data · /g2/turn)은 text/plain + CORS * 라 어느 출처에서도 됨.
// =========================================================
import { BRUTAL_CSS } from "./brutal.js";

export const G2_APP_HTML = String.raw`<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#EFE8DE">
<meta name="apple-mobile-web-app-capable" content="yes">
<link rel="apple-touch-icon" href="/icon-180.png">
<title>G2</title>
<style>${BRUTAL_CSS}
main{max-width:640px;margin:0 auto;padding:14px 16px calc(env(safe-area-inset-bottom) + 40px)}
.tabs{display:flex;gap:8px;margin:0 0 4px}
.tabs .bb{flex:1}
pre#lens{background:#061209;border:var(--bw) solid var(--k);box-shadow:var(--sh) var(--sh) 0 var(--sh-c);color:#38ff6e;border-radius:var(--rad);padding:10px 12px;font:12px/1.38 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;min-height:150px;margin:0}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px;align-items:center}
.row .lb{min-width:64px;font:700 12px/1 var(--body);color:var(--k2)}
.st{font:13px/1.5 var(--body);color:var(--k2);margin-top:10px;min-height:20px}
.hint{font:13px/1.7 var(--body);color:var(--k2);margin-top:8px}
.hint b{color:var(--k)}
.hide{display:none}
#gate p{margin:0 0 10px}
.big{width:100%;min-height:56px;font-size:18px}
.lvl{height:8px;border:var(--bw) solid var(--k);border-radius:99px;margin-top:12px;overflow:hidden;background:var(--card)}
.lvl i{display:block;height:100%;width:0;background:var(--y);transition:width .1s}
.card{margin-top:12px;cursor:pointer}
.card .src{font:13px/1.5 var(--body);color:var(--k2)}
.card .ko{font:700 19px/1.4 var(--body);margin-top:2px}
.card .rep{margin-top:8px;border-top:var(--bw) dashed var(--k3);padding-top:8px}
.card .r{padding:5px 0}
.card .r b{font-size:16px;display:block}
.card .r span{font-size:12.5px;color:var(--k2)}
.card .r .m{font-size:13px}
.man{display:flex;gap:8px;margin-top:14px}
.man .bi{flex:1;min-width:0}
</style></head><body>
<header class="bh"><a class="bq" href="https://voice.zhnote.net/hub" aria-label="도구함">‹</a><div style="flex:1"><h1 class="ttl">G2</h1><div class="sub" id="conn">연결 중…</div></div></header>
<div class="bz"></div>
<main>
  <section id="gate" class="bc hide"><p id="gmsg">박비서 초대 코드를 넣어 주세요</p><input class="bi" id="ci" placeholder="초대 코드" autocomplete="off"><div class="row"><button class="bb o" id="cs">열기</button></div></section>
  <section id="app" class="hide">
    <div class="tabs"><button class="bb" id="tbToday">오늘</button><button class="bb" id="tbTalk">통역</button></div>
    <div class="bl"><b>안경 화면</b><small id="mode"></small></div>
    <pre id="lens"></pre>

    <div id="pToday">
      <div class="row">
        <button class="bb" id="vMorning">아침 화면</button>
        <button class="bb" id="vNext">다음 일정</button>
        <button class="bb o" id="rf">지금 새로 받기</button>
      </div>
      <div class="st" id="st"></div>
      <div class="bl"><b>쓰는 법</b></div>
      <div class="hint">
        <b>탭</b> — 아침 화면에서는 다음 일정으로, 다음 일정에서는 그다음 일정으로<br>
        <b>위로 스와이프</b> — 하나 앞으로(맨 앞이면 아침 화면) · <b>아래로</b> — 그다음<br>
        <b>두 번 탭</b> — 통역으로(바로 듣기 시작) · 15분마다, 그리고 앱으로 돌아올 때 새로 받습니다<br>
        9시 반 전에 열면 아침 화면, 그 뒤에는 다음 일정부터 보여 줍니다.
      </div>
    </div>

    <div id="pTalk" class="hide">
      <div class="bc" style="margin-top:14px">
        <button id="go" class="bb r big">듣기 시작</button>
        <button id="meb" class="bb big" style="margin-top:10px">🗣 내 말 (한국어로 말하기)</button>
        <div class="row"><span class="lb">상대 언어</span><span id="langCh"><button class="bp" data-v="zh">🇨🇳 중국어</button> <button class="bp" data-v="es">🇪🇸 스페인어</button> <button class="bp" data-v="en">🇺🇸 영어</button></span></div>
        <div class="row"><span class="lb">마이크</span><span id="micCh"><button class="bp" data-v="glasses">안경</button> <button class="bp" data-v="phone">폰</button></span></div>
        <div class="lvl"><i id="lvl"></i></div>
        <div class="st" id="st2"></div>
      </div>
      <div id="list"></div>
      <div class="man"><input class="bi" id="mi" placeholder="직접 입력 — 한글로 쓰면 내 말로 바꿔 줌" autocomplete="off"><button class="bb o" id="ms">보내기</button></div>
      <div class="bl"><b>쓰는 법</b></div>
      <div class="hint">
        <b>탭</b> — 듣기 멈춤(지금까지 한 말 보냄) / 다시 시작 · <b>위/아래 스와이프</b> — 지난 대화<br>
        <b>두 번 탭</b> — 오늘 화면으로(마이크 끔)<br>
        <b>길게 누르기</b>(또는 위 🗣 내 말 버튼) — 내 말: 하고 싶은 말을 한국어로 하면 상대 언어 문장 2개(병음·뜻)로 바꿔 줍니다. 한 번 말하면 다시 상대 말 듣기로 돌아가요<br>
        상대 말 한국어 번역과 바로 쓸 대답 2개. 카드를 누르면 대답을 복사합니다.
      </div>
    </div>

    <div class="row" style="margin-top:22px">
      <button class="bp" id="cc">코드 바꾸기</button>
      <button class="bp" id="off">안경 화면 닫기</button>
    </div>
  </section>
</main>
<script type="module">
import { waitForEvenAppBridge, TextContainerProperty, CreateStartUpPageContainer, TextContainerUpgrade, AudioInputSource } from '/g2-sdk.js';

var API = 'https://voice.zhnote.net';
if (location.hostname !== 'voice.zhnote.net') { var bk = document.querySelector('a.bq'); if (bk) bk.style.visibility = 'hidden'; }
var REFRESH = 15 * 60e3;
var $ = function (i) { return document.getElementById(i); };
var CODE = '', LANG = 'zh', MIC = 'glasses', MODE = 'today';
try { CODE = localStorage.getItem('pb-code') || ''; } catch (e) {}
try { var q = new URLSearchParams(location.search).get('code'); if (q) { CODE = q.trim(); localStorage.setItem('pb-code', CODE); } } catch (e) {}
try { var l = localStorage.getItem('g2-lang'); if (l === 'es' || l === 'zh' || l === 'en') LANG = l; } catch (e) {}
try { var m = localStorage.getItem('g2-mic'); if (m === 'phone' || m === 'glasses') MIC = m; } catch (e) {}
try { if (new URLSearchParams(location.search).get('mode') === 'talk') MODE = 'talk'; } catch (e) {}

var bridge = null, pageReady = false, bridgeFailed = false, sent = '', scrollLock = 0;
// 오늘
var D = null, lastOk = 0, err = '', loading = false, view = '', idx = 0, chosen = false;
try { var c0 = JSON.parse(localStorage.getItem('g2day-cache') || 'null'); if (c0 && c0.data) { D = c0.data; lastOk = c0.t || 0; } } catch (e) {}
// 통역
var listening = false, busy = false, queue = [], turns = [], viewIdx = -1, lastErr = '';
var meArm = 0; // 내 말 대기(시각) — 다음 한 마디를 한국어로 받아 상대 언어로
var actx = null, node = null, media = null, vad = null;

// ---------- 글자 폭(안경 firmware 글꼴 어림: 좁은 글자 13px, 한글·한자 24px) ----------
var W = 556;
function cw(ch) { var c = ch.charCodeAt(0); if (c === 32) return 7; if (c === 9) return 14; if (c < 0x2E80) return 13; return 24; }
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

// ---------- 안경 글: 오늘 ----------
function morningLines() {
  var n = cnNow(), o = [];
  var head = '아침 · ' + (+n.d.slice(5, 7)) + '/' + (+n.d.slice(8, 10)) + '(' + '일월화수목금토'.charAt(new Date(n.d + 'T00:00:00Z').getUTCDay()) + ')';
  var st = staleTag(); if (st) head += ' ' + st;
  o.push(head);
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
  o.push('탭: 다음 일정 · 두 번 탭: 통역');
  return o.slice(0, 9);
}
function nextLines() {
  var o = [], list = upcoming(), st = staleTag();
  if (!D) { o.push('다음 일정'); o.push(err ? '못 받았어요: ' + fit(err, 400) : '불러오는 중…'); return o; }
  if (!list.length) {
    o.push('다음 일정' + (st ? ' ' + st : ''));
    o.push('7일 안에 시각 정한 일정이 없어요');
    while (o.length < 8) o.push('');
    o.push('두 번 탭: 통역');
    return o;
  }
  if (idx >= list.length) idx = 0;
  var e = list[idx];
  o.push((idx ? '그다음 ' + (idx + 1) + '/' + list.length : '다음 일정') + ' · ' + rel(e) + (st ? ' ' + st : ''));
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
  o.push((nx ? '탭: 그다음' : '탭: 처음으로') + ' · 두 번 탭: 통역');
  return o.slice(0, 9);
}

// ---------- 안경 글: 통역 ----------
function talkLines() {
  var t = null;
  if (viewIdx >= 0 && turns[viewIdx]) t = turns[viewIdx];
  else if (turns.length) t = turns[turns.length - 1];
  var head = lastErr ? '! ' + lastErr : meArm ? '● 내 말 듣는 중' : busy ? '◌ 번역 중' : listening ? '● 듣는 중' : '■ 멈춤';
  var tail = (meArm || (t && t.me)) ? ' KO→' + LANG.toUpperCase() : ' ' + LANG.toUpperCase() + '→KO';
  if (t && t.sec) tail += ' ' + t.sec + 's';
  if (viewIdx >= 0) tail += ' ' + (viewIdx + 1) + '/' + turns.length;
  var out = [fit(head + tail)];
  if (meArm) {
    out.push('하고 싶은 말을 한국어로 하세요');
    out.push(fit('끝나면(0.9초 조용) ' + ({ zh: '중국어', es: '스페인어', en: '영어' })[LANG] + ' 문장 2개로 바꿔 줍니다'));
    return out;
  }
  if (!t) {
    out.push('상대 말을 한국어로, 바로 쓸 대답 2개까지');
    out.push(listening ? '탭: 멈춤 · 두 번 탭: 오늘 화면' : '탭: 듣기 시작 · 두 번 탭: 오늘 화면');
    out.push('길게 누르기: 내 말(한국어 → ' + LANG.toUpperCase() + ')');
    if (bridgeFailed) out.push('안경 없음 · 이 폰 화면으로 쓰세요');
    return out;
  }
  out.push(fit((t.me ? '[나] ' : '[상대] ') + t.src));
  var rs = (t.replies || []).slice(0, 2), rl = [];
  for (var r = 0; r < rs.length; r++) {
    rl.push(fit((r + 1) + ') ' + rs[r].text));
    if (rs[r].pron) rl.push(fit('   ' + rs[r].pron));
    rl.push(fit('   ' + (rs[r].ko || '')));
  }
  if (!rs.length) rl.push(t.me ? '(바꾼 문장 없음)' : '(대답 없음)');
  if (t.me) {
    // 낱말 단위 줄바꿈(한자·한글은 글자 단위), 둘째 줄부터 들여쓰기, 넘치면 …
    var ww = function (first, str, n) {
      var toks = String(str || '').replace(/\s+/g, ' ').trim().match(/[\u2E80-\uFFFF]|[^\s\u2E80-\uFFFF]+|\s/g) || [];
      var ls = [], cur = first, k;
      for (k = 0; k < toks.length; k++) {
        var tk = toks[k];
        if (px(cur + tk) > W && cur.trim()) {
          if (ls.length === n - 1) { ls.push(fit(cur + toks.slice(k).join(''))); return ls; }
          ls.push(cur.replace(/ +$/, '')); cur = '   ';
          if (tk === ' ') continue;
        }
        cur += tk;
      }
      ls.push(fit(cur));
      return ls;
    };
    // 내 말: 1번 문장은 길면 2줄까지(병음도), 2번은 남는 줄에 들어갈 때만
    var ml = [], r0 = rs[0];
    if (r0) {
      ml = ml.concat(ww('1) ', r0.text, 2));
      if (r0.pron) ml = ml.concat(ww('   ', r0.pron, 2));
      if (r0.ko) ml.push(fit('   ' + r0.ko));
      var r1 = rs[1], more = [];
      if (r1) { more.push(fit('2) ' + r1.text)); if (r1.pron) more.push(fit('   ' + r1.pron)); if (r1.ko) more.push(fit('   ' + r1.ko)); }
      if (out.length + ml.length + more.length <= 9) ml = ml.concat(more);
    } else ml.push('(바꾼 문장 없음)');
    return out.concat(ml).slice(0, 9);
  }
  // 안경은 9줄까지(10줄째 잘림) — 대답이 길면 번역을 1줄로
  var ko = wrap(t.ko || '(번역 없음)', Math.max(1, Math.min(2, 9 - 2 - rl.length)));
  for (var k = 0; k < ko.length; k++) out.push(ko[k]);
  return out.concat(rl).slice(0, 9);
}

function lensText() {
  if (!CODE) return 'G2\n폰 화면에서 초대 코드를 넣어 주세요';
  if (MODE === 'talk') return talkLines().join('\n');
  if (!view) view = cnNow().hm < '09:30' ? 'morning' : 'next';
  return (view === 'morning' ? morningLines() : nextLines()).join('\n');
}
function render(force) {
  var txt = lensText();
  $('lens').textContent = txt;
  $('mode').textContent = MODE === 'talk' ? '통역' : (view === 'morning' ? '오늘 · 아침 화면' : '오늘 · 다음 일정');
  $('tbToday').className = 'bb' + (MODE === 'today' ? ' y' : '');
  $('tbTalk').className = 'bb' + (MODE === 'talk' ? ' y' : '');
  $('pToday').className = MODE === 'today' ? '' : 'hide';
  $('pTalk').className = MODE === 'talk' ? '' : 'hide';
  $('vMorning').className = 'bb' + (view === 'morning' ? ' y' : '');
  $('vNext').className = 'bb' + (view === 'next' ? ' y' : '');
  if (bridge && pageReady && (force || txt !== sent)) {
    sent = txt;
    try { var p = bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID: 1, containerName: 'main', content: txt })); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
}
function note(s) { $('st').textContent = s || ''; }
function note2(s) { $('st2').textContent = s || ''; }

// 오늘 ↔ 통역. 통역을 떠나면 마이크를 끈다.
function setMode(md, autoListen) {
  if (md === MODE) { render(); return; }
  if (MODE === 'talk' && listening) stopListen();
  MODE = md;
  if (md === 'today') { if (!chosen) view = cnNow().hm < '09:30' ? 'morning' : 'next'; maybeLoad('돌아옴'); }
  else { viewIdx = -1; lastErr = ''; chipSync(); if (autoListen) startListen(); }
  render();
}

// ---------- 오늘: 서버 ----------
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

// ---------- 통역: 폰 화면 ----------
function level(rms) { var v = Math.max(0, Math.min(1, rms / 4000)); $('lvl').style.width = Math.round(v * 100) + '%'; }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function addCard(t, i) {
  var d = document.createElement('div');
  d.className = 'bc card';
  var h;
  if (t.me) {
    h = '<div class="src">🗣 내 말 · 한국어 → ' + ({ zh: '중국어', es: '스페인어', en: '영어' })[t.lang || LANG] + (t.sec ? ' · ' + t.sec + 's' : '') + '</div>';
    h += '<div class="ko">' + esc(t.src) + '</div>';
  } else {
    h = '<div class="src">' + esc(t.src) + (t.sec ? ' · ' + t.sec + 's' : '') + '</div>';
    h += '<div class="ko">' + esc(t.ko || '(번역 없음)') + '</div>';
  }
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
    if (copy) { try { navigator.clipboard.writeText(copy.trim()); note2('대답을 복사했습니다'); } catch (e) {} }
    viewIdx = i; render();
  };
  $('list').insertBefore(d, $('list').firstChild);
}
function chipSync() {
  var ls = $('langCh').children, ms = $('micCh').children, i;
  for (i = 0; i < ls.length; i++) ls[i].className = 'bp' + (ls[i].getAttribute('data-v') === LANG ? ' on' : '');
  for (i = 0; i < ms.length; i++) ms[i].className = 'bp' + (ms[i].getAttribute('data-v') === MIC ? ' on' : '');
  $('go').textContent = listening ? '■ 멈추기' : '듣기 시작';
  $('go').className = 'bb big ' + (listening ? 'k' : 'r');
  $('meb').textContent = meArm ? '🗣 지금 한국어로 말하세요 (누르면 취소)' : '🗣 내 말 (한국어로 말하기)';
  $('meb').className = 'bb big' + (meArm ? ' y' : '');
}

// ---------- 통역: 오디오 ----------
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
  if (meArm && !vad.inSpeech && Date.now() - meArm > 12000) { meArm = 0; note2('내 말 취소 — 12초 동안 말이 없었어요'); chipSync(); render(); }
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
  var mine = !!meArm;
  if (queue.length >= 2 && !mine) { note2('처리 중 — 방금 말은 건너뜀'); return; }
  meArm = 0; chipSync();
  queue.push({ pcm: all, me: mine });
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
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { note2('이 기기에서 마이크를 쓸 수 없습니다'); stopListen(); return; }
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }).then(function (st) {
    if (!listening) { st.getTracks().forEach(function (t) { t.stop(); }); return; }
    media = st;
    var AC = window.AudioContext || window.webkitAudioContext;
    actx = new AC();
    if (actx.state === 'suspended' && actx.resume) actx.resume();
    var src = actx.createMediaStreamSource(st);
    node = actx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = function (e) { if (listening) pushPcm(to16(e.inputBuffer.getChannelData(0), actx.sampleRate)); };
    src.connect(node);
    node.connect(actx.destination);
    note2('폰 마이크로 듣는 중');
  }).catch(function () { note2('폰 마이크를 열 수 없습니다 (권한을 확인해 주세요)'); stopListen(); });
}
function stopPhoneMic() {
  try { if (node) { node.disconnect(); node.onaudioprocess = null; } } catch (e) {}
  try { if (media) media.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
  try { if (actx) actx.close(); } catch (e) {}
  node = null; media = null; actx = null;
}
function startListen() {
  if (!CODE) { gate(); return; }
  if (listening || MODE !== 'talk') return;
  listening = true; vad = newVad(); lastErr = ''; viewIdx = -1;
  note2(MIC === 'glasses' ? '안경 마이크 여는 중…' : '폰 마이크 여는 중…');
  chipSync(); render();
  if (MIC === 'glasses' && bridge && pageReady) {
    Promise.resolve(bridge.audioControl(true, AudioInputSource.Glasses)).then(function (ok) {
      if (!listening) return;
      if (ok === false) { MIC = 'phone'; savePrefs(); chipSync(); note2('안경 마이크를 못 열어 폰 마이크로 전환'); startPhoneMic(); }
      else note2('안경 마이크로 듣는 중 — 말이 끝나면(0.9초 조용) 자동 전송');
    }).catch(function () { if (!listening) return; MIC = 'phone'; savePrefs(); chipSync(); note2('안경 마이크 오류 — 폰 마이크로 전환'); startPhoneMic(); });
  } else startPhoneMic();
}
function stopListen() {
  if (listening) flushSeg();
  listening = false; vad = null; level(0); meArm = 0;
  try { if (bridge && pageReady) bridge.audioControl(false); } catch (e) {}
  stopPhoneMic();
  note2('멈췄습니다. 탭하거나 듣기 시작을 누르면 다시 듣습니다');
  chipSync(); render();
}

// ---------- 통역: 서버 ----------
function histOf() { return turns.slice(-3).map(function (t) { return t.me ? { src: t.src, ko: (t.replies[0] || {}).text || '', me: true } : { src: t.src, ko: t.ko }; }); }
function ask(body) {
  if (!CODE) { gate(); return Promise.reject(new Error('초대 코드 없음')); }
  var ac = new AbortController(), to = setTimeout(function () { ac.abort(); }, 32000);
  return fetch(API + '/g2/turn', { method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body), signal: ac.signal })
    .then(function (r) { return r.json(); })
    .then(function (j) { clearTimeout(to); return j; })
    .then(function (j) {
      if (j && j.error === 'not_allowed') { if (listening) stopListen(); badCode(); throw new Error('초대 코드가 맞지 않습니다'); }
      if (j && j.error) throw new Error(j.detail || j.error);
      return j;
    })
    .catch(function (e) { clearTimeout(to); throw new Error(e && e.name === 'AbortError' ? '서버 응답 없음(시간 초과)' : String((e && e.message) || e)); });
}
function pump() {
  if (busy || !queue.length) return;
  var it = queue.shift();
  busy = true; note2(it.me ? '내 말 바꾸는 중…' : '번역 중…'); render();
  ask({ code: CODE, lang: LANG, me: it.me, wav: wav64(it.pcm), hist: histOf() }).then(function (j) {
    if (!j.original) note2('못 들었습니다 — 다시 말해 주세요');
    else { addTurn(j); note2(''); }
  }).catch(function (e) { lastErr = String(e.message || e).slice(0, 40); note2('오류: ' + lastErr); })
    .then(function () { busy = false; render(); pump(); });
}
function addTurn(j) {
  var ms = j.ms || {};
  var sec = Math.max(1, Math.round(((ms.asr || 0) + (ms.llm || 0)) / 1000));
  var t = { src: j.original, ko: j.ko, tip: j.tip || '', replies: j.replies || [], sec: sec, at: Date.now(), me: !!j.me, lang: j.lang };
  turns.push(t);
  if (turns.length > 60) turns.shift();
  viewIdx = -1; lastErr = '';
  addCard(t, turns.length - 1);
  render();
}
function sendText() {
  var el = $('mi'), text = el.value.trim();
  if (!text) return;
  var mine = /[\uAC00-\uD7A3]/.test(text); // 한글로 쓰면 내 말
  el.value = ''; busy = true; note2(mine ? '내 말 바꾸는 중…' : '번역 중…'); render();
  ask({ code: CODE, lang: LANG, me: mine, text: text, hist: histOf() }).then(function (j) {
    if (j.original) addTurn(j); note2('');
  }).catch(function (e) { lastErr = String(e.message || e).slice(0, 40); note2('오류: ' + lastErr); })
    .then(function () { busy = false; render(); });
}

// ---------- 안경 이벤트 ----------
// 내 말: 다음 한 마디를 한국어로 받아 상대 언어 문장으로. 듣고 있지 않으면 듣기도 시작.
function armMe() {
  if (!CODE) { gate(); return; }
  if (MODE !== 'talk') setMode('talk', false);
  if (vad && vad.inSpeech) flushSeg(); // 상대가 하던 말은 상대 말로 먼저 보냄
  meArm = Date.now(); viewIdx = -1; lastErr = '';
  if (!listening) startListen();
  note2('🗣 한국어로 말하세요 — 끝나면(0.9초 조용) 상대 언어로 바꿔 줍니다');
  chipSync(); render();
}
// 0 탭 · 1 위로 · 2 아래로 · 3 두 번 탭 · 4 앱으로 돌아옴 · 5 나감 · 9 길게 누름 · 10 길게 누름 뗌 (SDK 0.0.16 OsEventTypeList)
function onKey(type) {
  var now = Date.now();
  if (type === 3) { setMode(MODE === 'talk' ? 'today' : 'talk', true); return; }
  if (type === 9) { armMe(); return; }
  if (type === 10) { if (meArm && vad && vad.inSpeech) flushSeg(); return; }
  if (type === 4) { if (MODE === 'today') maybeLoad('돌아옴'); else render(); return; }
  if (type === 5 || type === 6 || type === 7 || type === 8) return;
  if (MODE === 'talk') {
    if (type === 1 || type === 2) {
      if (now - scrollLock < 400 || !turns.length) return;
      scrollLock = now;
      if (type === 1) viewIdx = viewIdx < 0 ? turns.length - 1 : Math.max(0, viewIdx - 1);
      else viewIdx = viewIdx >= turns.length - 1 ? -1 : viewIdx + 1;
      render(); return;
    }
    if (viewIdx >= 0) { viewIdx = -1; render(); return; }
    if (listening) stopListen(); else startListen();
    return;
  }
  var n = upcoming().length;
  if (type === 1 || type === 2) {
    if (now - scrollLock < 350) return;
    scrollLock = now; chosen = true;
    if (type === 1) { if (view === 'next' && idx > 0) idx--; else { view = 'morning'; idx = 0; } }
    else { if (view === 'morning') { view = 'next'; idx = 0; } else if (idx < n - 1) idx++; }
    render(); return;
  }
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
    if (!pageReady) bridgeFailed = true;
    $('conn').textContent = pageReady ? '안경 준비됨' : '안경 화면 생성 실패';
    bridge.onEvenHubEvent(function (ev) {
      if (!ev) return;
      if (ev.audioEvent) { if (MODE === 'talk' && MIC === 'glasses' && listening) pushPcm(toI16(ev.audioEvent.audioPcm)); return; }
      var et = ev.sysEvent ? ev.sysEvent.eventType : (ev.textEvent ? ev.textEvent.eventType : undefined);
      onKey(et == null ? 0 : et);
    });
    render(true);
  }).catch(function () { if (done) return; done = true; bridgeFailed = true; $('conn').textContent = '폰 미리보기'; render(); });
  setTimeout(function () { if (!done) { bridgeFailed = true; $('conn').textContent = '웹 미리보기 (안경 없음)'; render(); } }, 4000);
}

function savePrefs() { try { localStorage.setItem('g2-lang', LANG); localStorage.setItem('g2-mic', MIC); } catch (e) {} }
function showApp() { $('gate').className = 'bc hide'; $('app').className = ''; chipSync(); render(); }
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
$('tbToday').onclick = function () { setMode('today'); };
$('tbTalk').onclick = function () { setMode('talk'); };
$('vMorning').onclick = function () { chosen = true; view = 'morning'; idx = 0; render(); };
$('vNext').onclick = function () { chosen = true; view = 'next'; idx = 0; render(); };
$('rf').onclick = function () { load('직접'); };
$('cc').onclick = function () { if (listening) stopListen(); gate('새 초대 코드를 넣어 주세요'); };
$('off').onclick = function () {
  if (listening) stopListen();
  if (!bridge || !pageReady) { note('안경이 연결돼 있지 않아요'); note2('안경이 연결돼 있지 않아요'); return; }
  try { bridge.shutDownPageContainer(1); } catch (e) {}
};
$('go').onclick = function () { if (!CODE) { gate(); return; } if (listening) stopListen(); else startListen(); };
$('ms').onclick = sendText;
$('meb').onclick = function () { if (meArm) { meArm = 0; note2('내 말 취소'); chipSync(); render(); return; } armMe(); };
$('mi').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendText(); });
(function chips() {
  var i, ls = $('langCh').children, ms = $('micCh').children;
  for (i = 0; i < ls.length; i++) ls[i].onclick = function () {
    if (listening) return note2('듣기를 멈추고 언어를 바꿔 주세요');
    LANG = this.getAttribute('data-v'); viewIdx = -1; savePrefs(); chipSync(); render();
  };
  for (i = 0; i < ms.length; i++) ms[i].onclick = function () {
    if (listening) return note2('듣기를 멈추고 마이크를 바꿔 주세요');
    MIC = this.getAttribute('data-v'); savePrefs(); chipSync();
  };
})();
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && MODE === 'today') maybeLoad('돌아옴'); });
setInterval(function () { load('15분'); }, REFRESH);
// 1분마다 화면만 다시 계산(지난 일정 넘기기·'약 n분 뒤') — 글이 바뀔 때만 안경에 보냄
setInterval(function () {
  var n = cnNow();
  if (!chosen && view === 'morning' && n.hm >= '09:30') view = 'next';
  if (MODE === 'today') render();
}, 60e3);

if (CODE) { showApp(); load('시작'); } else gate();
note2('듣기 시작을 누르세요');
if (window.__G2FROM === 'cache' || window.__G2FROM === 'bundle') note('서버에 닿지 않아 ' + (window.__G2FROM === 'cache' ? '마지막으로 받은' : '설치 때 넣은') + ' 화면으로 열었어요');
render();
initGlasses();
</script>
</body></html>`;

// 화면 판(설치형 껍데기가 캐시 비교용으로 씀) — 내용 해시
export const G2_APP_VER = (() => { let h = 2166136261; for (let i = 0; i < G2_APP_HTML.length; i++) { h ^= G2_APP_HTML.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); })();
