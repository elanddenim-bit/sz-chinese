// =========================================================
// 🎨 디자인 미리보기 (GET /design) — voice/DESIGN.md 를 눈으로 확인하는 카탈로그(awesome-design-md preview.html 처럼)
//   2026-12-08. 공개(초대 코드 없음, 데이터 없음). 값은 brutal.js 에서 그대로 — 여기서 색을 따로 정하지 않음.
// =========================================================
import { BRUTAL_CSS } from "./brutal.js";

const SW = [
  ["--bg", "Bg · 바탕"], ["--bg2", "Bg2 · 구분 면"], ["--card", "Card · 카드"], ["--k", "Ink · 선·글자"],
  ["--k2", "Ink2 · 보조"], ["--k3", "Ink3 · 캡션"], ["--y", "Yellow · 표시"], ["--y2", "Yellow2 · 연한 면"],
  ["--o", "Orange · 누르기"], ["--r", "Scarlet · 위험"], ["--b", "Blue · 링크"], ["--g", "Green · 완료"],
];
const sw = SW.map(([v, n]) => `<div class="sw"><i style="background:var(${v})"></i><b>${n}</b><code data-v="${v}">${v}</code></div>`).join("");

export const DESIGN_HTML = String.raw`<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#EFE8DE">
<title>디자인 · Park Brutal</title>
<style>${BRUTAL_CSS}
main{max-width:640px;margin:0 auto;padding:6px 16px 56px}
.sws{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;padding-right:4px}
.sw{border:var(--bw) solid var(--k);border-radius:var(--rad);background:var(--card);box-shadow:var(--sh) var(--sh) 0 var(--sh-c);overflow:hidden}
.sw i{display:block;height:54px;border-bottom:var(--bw) solid var(--k)}
.sw b{display:block;font:700 12px/1.3 var(--body);padding:6px 8px 0}
.sw code{display:block;font:11px/1.3 ui-monospace,Menlo,monospace;color:var(--k2);padding:2px 8px 8px}
.ty>div{display:flex;align-items:baseline;gap:12px;border-bottom:var(--bw) solid var(--k);padding:10px 0}
.ty small{flex:0 0 92px;font:700 10.5px/1.2 var(--body);letter-spacing:1.5px;text-transform:uppercase;color:var(--k3)}
.row{display:flex;flex-wrap:wrap;gap:12px;padding-right:4px}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:14px 12px;padding-right:4px}
.g2 .bc i{font-style:normal;font-size:26px;line-height:1;display:block}
.g2 .bc b{display:block;font:400 17px/1.15 var(--head);margin-top:8px}
.g2 .bc small{display:block;color:var(--k2);font-size:12px;margin-top:4px}
.g2 .bc .ar{position:absolute;right:10px;top:10px}
.hero{padding:14px 16px;background:var(--k);color:var(--bg);border:var(--bw) solid var(--k);border-radius:var(--rad);box-shadow:var(--sh) var(--sh) 0 var(--y);display:flex;justify-content:space-between;align-items:flex-end}
.hero .t{font:400 30px/1 var(--disp);text-transform:uppercase}
.hero .num{color:var(--y)}
.sh{display:flex;gap:18px;align-items:center;padding-right:4px}
.sh div{width:72px;height:56px;border:var(--bw) solid var(--k);border-radius:var(--rad);background:var(--card);display:grid;place-items:center;font:700 11px var(--body)}
.do{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding-right:4px}
.do .bc{font-size:13px;line-height:1.55}.do b{font:400 16px var(--disp);text-transform:uppercase;display:block;margin-bottom:6px}
.do ul{margin:0;padding-left:18px}
footer{margin-top:28px;font:700 10.5px/1.4 var(--body);letter-spacing:2px;text-transform:uppercase;color:var(--k3);text-align:center}
@media (max-width:380px){.sws{grid-template-columns:1fr 1fr}.do,.g2{grid-template-columns:1fr}}
</style></head><body>
<header class="bh"><a class="bq" href="/hub" aria-label="도구함">←</a><div><h1 class="ttl">Design</h1><div class="sub">Park Brutal · voice/DESIGN.md</div></div></header>
<div class="bz"></div>
<main>

<div class="bl"><b>01</b>Color<small>색 · 노랑=보는 것 / 주황=누르는 것</small></div>
<div class="sws">${sw}</div>

<div class="bl"><b>02</b>Type<small>글꼴 단계</small></div>
<div class="ty">
<div><small>Num 44</small><span class="num">¥128</span></div>
<div><small>Hero 34 disp</small><span style="font:400 34px/1 var(--disp);text-transform:uppercase">Toolbox</span></div>
<div><small>H1 30 disp</small><span style="font:400 30px/1 var(--disp);text-transform:uppercase">Weekend Quest</span></div>
<div><small>H1 ko 26 head</small><span style="font:400 26px/1 var(--head)">주말 탐험</span></div>
<div><small>Card 17 head</small><span style="font:400 17px/1.15 var(--head)">오늘의 중국 인터넷</span></div>
<div><small>Body 15</small><span>광저우 물가를 원화로 바로 보여 줘요. 中文 PingFang 그대로.</span></div>
<div><small>Eyebrow 11</small><span style="font:700 11px/1 var(--body);letter-spacing:2px;text-transform:uppercase;color:var(--k2)">박비서 도구함 · voice</span></div>
</div>

<div class="bl"><b>03</b>Buttons<small>버튼 · 주황은 화면에 하나</small></div>
<div class="row">
<button class="bb o">시작하기 →</button><button class="bb">기본</button><button class="bb y">표시</button><button class="bb k">반전</button><button class="bb r">삭제</button><button class="bb" disabled>비활성</button>
</div>
<div class="row" style="margin-top:14px"><a class="bq" href="#">←</a><a class="bq" href="#">≡</a></div>

<div class="bl"><b>04</b>Chips<small>칩</small></div>
<div class="row"><span class="bp on">전체</span><span class="bp">음식</span><span class="bp">카페</span><span class="bp y">★ 4+</span></div>

<div class="bl"><b>05</b>Cards<small>카드 · 기본 / 노랑 / 검정</small></div>
<div class="g2">
<a class="bc" href="#"><i>🧭</i><b>주말 탐험</b><small>오늘 갈 곳 3곳 미션</small><span class="ar">→</span></a>
<a class="bc y" href="#"><i>🪞</i><b>나 살피기</b><small>이번 주 수면·작업 시각</small><span class="ar">→</span><span class="tag">New</span></a>
<a class="bc k" href="#"><i>🎬</i><b>숏츠 공방</b><small>찍고 · 편집 · 올리기</small><span class="ar">→</span></a>
<div class="bc"><div class="num">37</div><small style="color:var(--k2)">협력공장</small></div>
</div>
<div style="margin-top:16px" class="hero"><div><div class="t">All tools</div><div style="font:700 11px var(--body);letter-spacing:2px;color:var(--k3);margin-top:6px">HERO · 노랑 그림자</div></div><div class="num">24</div></div>

<div class="bl"><b>06</b>Inputs<small>입력칸 · 포커스는 노란 그림자</small></div>
<label class="bf"><span>주제</span><input class="bi" placeholder="예) 화창베이 100위안으로 살 수 있는 것"></label>
<label class="bf"><span>길이</span><select class="bi"><option>30초</option><option>45초</option></select></label>
<label class="bf"><span>메모</span><textarea class="bi" placeholder="현장에서 채울 가격"></textarea></label>

<div class="bl"><b>07</b>Depth<small>그림자 한 종류 · 흐림 0</small></div>
<div class="sh"><div style="box-shadow:none">0</div><div style="box-shadow:3px 3px 0 var(--sh-c)">3px</div><div style="box-shadow:4px 4px 0 var(--sh-c)">4px</div><div style="box-shadow:4px 4px 0 var(--y);background:var(--k);color:var(--bg)">반전</div></div>

<div class="bl"><b>08</b>Do / Don't<small>지킬 것</small></div>
<div class="do">
<div class="bc"><b>Do</b><ul><li>brutal.js 를 style 맨 앞에</li><li>헤더 → 체커 띠 → 본문</li><li>터치 44px 이상</li><li>숫자는 크게</li></ul></div>
<div class="bc"><b>Don't</b><ul><li>그라데이션·블러·유리</li><li>1px 회색 선</li><li>외부 CDN·폰트</li><li>회사 도구에 적용</li></ul></div>
</div>

<div class="bz" style="margin-top:28px"></div>
<footer>다크모드는 기기 설정을 따라감 · 색 값은 brutal.js 에서 읽음</footer>
</main>
<script>
const cs=getComputedStyle(document.documentElement);
document.querySelectorAll('code[data-v]').forEach(c=>{c.textContent=cs.getPropertyValue(c.dataset.v).trim().toUpperCase()});
</script>
</body></html>`;
