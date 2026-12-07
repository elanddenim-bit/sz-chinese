# DESIGN.md — 박비서 브루탈 (Park Brutal)

> 개인·공개 도구(voice.zhnote.net)의 디자인 규칙. AI가 새 화면을 만들 때 이 파일 하나만 읽으면 같은 톤이 나오게 쓴다.
> 형식: awesome-design-md(Stitch DESIGN.md) 9섹션. 코드 원본은 `voice/brutal.js` `BRUTAL_CSS` — 값이 다르면 brutal.js 가 맞다.
> 눈으로 보기: https://voice.zhnote.net/design (색·글꼴·버튼·카드·입력칸 카탈로그, `voice/design.js`)
> **E·LAND 회사 도구(출장자 지원·견적·1on1·업체카드 등)에는 쓰지 않는다** → E·LAND CI(네이비 #1A2A4A·레드 #D51030).

---

## 1. Visual Theme & Atmosphere

- 네오 브루탈리즘. 기준 시안 = 택시 앱(2026-10-30), 첫 적용 = 도구함 `/hub`.
- 인쇄물·스티커 느낌. 크림 종이 위에 검정 펜 테두리, 그림자는 흐림 없이 오른쪽 아래로 딱 떨어진다.
- 정보 밀도는 중간. 카드 하나 = 행동 하나. 꾸밈은 노랑 띠·체커 띠·화살표·기울인 꼬리표 정도만.
- 말투: 영문 대문자 헤드라인 + 한글 부제. 예) `TOOLBOX` / `박비서 도구함`.
- 피할 것: 매끈한 SaaS 느낌(그라데이션·블러·유리·둥근 그림자), 이모지 남발, 파스텔.

## 2. Color Palette & Roles

| 토큰 | 라이트 | 다크 | 역할 |
|---|---|---|---|
| `--bg` | `#EFE8DE` Sandy Linen | `#17150F` | 페이지 바탕(크림) |
| `--bg2` | `#E6DCCB` | `#1F1C14` | 바탕 구분 면 |
| `--card` | `#F7F2EA` | `#241F16` | 카드·버튼 기본 면 |
| `--k` | `#111111` | `#F2EADC` | 테두리·글자(잉크) |
| `--k2` | `#4A4A4A` | `#C9C0B0` | 보조 글자 |
| `--k3` | `#8A857C` | `#8A8275` | 캡션·라벨 |
| `--y` | `#FFC61A` | 같음 | **강조·표시** (섹션 번호, 주목 카드, 체커 띠 바탕) |
| `--y2` | `#FFE066` | `#4A3B08` | 연한 강조 면 |
| `--o` | `#FF7A1A` | `#FF8A33` | **누르는 것** (주 행동 버튼, 꼬리표) |
| `--r` | `#D21624` Scarlet Bikini | 같음 | 위험·삭제·녹화 등 센 행동 |
| `--b` | `#1664B0` Aegean Sky | 같음 | 링크·정보(드물게) |
| `--g` | `#1E9E5A` | 같음 | 성공·완료 |
| `--sh-c` | `--k` | `#000` | 그림자 색(다크에서도 검정) |

규칙
- 노랑 = 보는 것, 주황/스칼렛 = 누르는 것. 섞지 않는다.
- 한 화면에 주황 버튼은 1개(주 행동)만. 나머지는 `.bb` 기본(카드색).
- 노랑·주황 면 위 글자는 항상 `#111`(다크모드에서도).
- 큰 면을 노랑·주황으로 채우는 건 히어로 1곳까지.

## 3. Typography Rules

글꼴은 같은 도메인 `/fonts/*` 만 (CDN 금지 — 중국 본토에서 VPN 없이 열려야 함).

| 변수 | 글꼴 순서 | 쓰는 곳 |
|---|---|---|
| `--disp` | BB Lilita → BB BlackHan → 시스템 | 영문 대문자 헤드라인, 큰 숫자, 화살표 |
| `--head` | BB BlackHan → BB Lilita → 시스템 | 한글 제목·카드 이름 |
| `--body` | Pretendard 400/700 → 시스템 → PingFang SC | 본문·버튼·칩 |

| 단계 | 크기/행간 | 글꼴 | 비고 |
|---|---|---|---|
| Hero | 34px/1 | disp | 대문자, letter-spacing .5px |
| Num(큰 숫자) | 44px/1 | disp | letter-spacing -1px |
| H1 `.ttl` | 30px/1 (한글이면 `.ko` 26px) | disp / head | 대문자 |
| Section `.bl` | 18px/1 | disp | 대문자 영문 + 작은 한글 |
| Card title | 17px/1.15 | head | |
| Body | 15px/1.5 | body 400 | |
| Button | 15px/1 | body 700 | |
| Chip | 12.5px/1 | body 700 | |
| Eyebrow `.sub` | 11px/1 | body 700 | 대문자, letter-spacing 2px |

- 중국어는 시스템 PingFang SC 그대로(브루탈 글꼴에 한자 없음).
- 영문 헤드라인은 항상 대문자. 한글 제목은 대문자 개념 없음 → BlackHan으로 무게만.

## 4. Component Stylings

공통: 테두리 `2px solid var(--k)`, 모서리 `6px`, 그림자 `4px 4px 0 var(--sh-c)`.
눌림(:active) = `translate(2px,2px)` + 그림자 `2px 2px 0`. 이 눌림 동작은 모든 누르는 요소에 똑같이.

| 클래스 | 무엇 | 변형 |
|---|---|---|
| `.bh` | 헤더(크림 바탕, 아래 2px 선, safe-area 포함) | 안에 `.bq`(뒤로) + `.ttl` + `.sub` |
| `.bz` | 체커 띠 10px(노랑 바탕 + 검정 체커) | 헤더 바로 아래, 큰 섹션 사이 |
| `.bq` | 40×40 사각 버튼(뒤로·메뉴) | |
| `.bl` | 섹션 라벨: 노란 번호 상자 `<b>01</b>` + 영문 + `<small>` 한글 | |
| `.bc` | 카드 | `.y` 노랑(주목) · `.k` 검정(반전) |
| `.bb` | 버튼, 최소 높이 44px | `.o` 주 행동 · `.r` 위험 · `.y` 표시 · `.k` 반전 · `[disabled]` 45% 그림자 없음 |
| `.bp` | 칩(완전 둥근 모서리 — 유일한 예외) | `.on` 선택(검정) · `.y` |
| `.tag` | 카드 오른쪽 위 꼬리표, 주황, 2° 기울임 | NEW·BETA 등 짧은 대문자 |
| `.ar` | 화살표 `→` (disp 22px) | 카드 오른쪽 위 |
| `.num` | 큰 숫자 | |

카드 기본 구조(도구함 `CARD` 헬퍼):
```html
<a class="bc" href="/x"><i>🧭</i><b>이름</b><small>한 줄 설명</small><span class="ar">→</span></a>
```
섹션(도구함 `SEC` 헬퍼):
```html
<div class="bl"><b>01</b>Work<small>업무</small></div><div class="g">…카드들…</div>
```
히어로(검정 카드 + 노랑 그림자):
```css
.hero{background:var(--k);color:var(--bg);box-shadow:var(--sh) var(--sh) 0 var(--y)}
```

입력칸(`.bi` / 라벨 묶음 `.bf`, 2026-12-08 brutal.js 추가):
```html
<label class="bf"><span>주제</span><input class="bi" placeholder="…"></label>
```
- 높이 44px 이상, 포커스는 노란 그림자 `3px 3px 0 var(--y)`, textarea 기본 88px.

## 5. Layout Principles

- 본문 폭 `max-width:640px`, 좌우 여백 16px, 아래 여백 56px.
- 간격 단위 4px: 4 · 8 · 12 · 14 · 16 · 22 · 28.
- 카드 그리드: 2열, 간격 세로 14 · 가로 12, 그리드 오른쪽에 4px 여유(그림자가 잘리지 않게).
- 섹션 라벨 위 22px, 아래 10px.
- 여백은 넉넉하게, 대신 선은 두껍게. 얇은 구분선(1px 회색) 쓰지 않는다 — 구분은 2px 검정 또는 공간으로.

## 6. Depth & Elevation

그림자는 한 종류, 흐림 0.

| 단계 | 값 | 쓰는 곳 |
|---|---|---|
| 0 | 없음 | 비활성, 바탕 |
| 1 | `3px 3px 0` | 섹션 번호 상자 |
| 2 | `4px 4px 0` (`--sh`) | 카드·버튼·사각 버튼 기본 |
| 눌림 | `2px 2px 0` + 2px 이동 | :active |
| 반전 | `4px 4px 0 var(--y)` | 검정 히어로 카드 |

- 겹침(모달·바텀시트)도 같은 그림자. 뒤를 어둡게 하는 딤은 `rgba(17,17,17,.45)`, 블러 금지.

## 7. Do's and Don'ts

Do
- 새 화면은 `import { BRUTAL_CSS } from "./brutal.js"` 를 `<style>` 맨 앞에 넣고, 화면 고유 CSS만 뒤에 쓴다.
- 헤더 → 체커 띠 → 본문 순서.
- 숫자가 주인공이면 `.num`으로 크게.
- 글 많은 화면(기내 잡지·소설)은 헤더·버튼·칩만 브루탈, 본문은 Pretendard 읽기 화면.

Don't
- 그라데이션·블러·유리(글래스모피즘)·부드러운 그림자.
- 1px 회색 테두리, 둥근 모서리 12px 이상(칩 제외).
- 외부 CDN·구글 폰트.
- 노랑 위 흰 글자, 주황 버튼 2개 이상.
- E·LAND CI 레드 `#D51030` 사용(개인 도구는 스칼렛 `#D21624`).
- 회사 도구에 이 스타일 적용.

## 8. Responsive Behavior

- 모바일(아이폰) 우선. 터치 영역 최소 44px.
- `viewport-fit=cover` + 헤더 `padding-top: calc(env(safe-area-inset-top) + 12px)`.
- 360px 이하: 카드 그리드 1열.
- 480px 이하: 헤더 부제·설명 문구는 숨겨도 됨.
- 다크모드: `prefers-color-scheme` 자동(어두운 크림), 그림자는 검정 유지.
- `theme-color` = `#EFE8DE`.

## 9. Agent Prompt Guide

빠른 색
```
바탕 #EFE8DE · 카드 #F7F2EA · 잉크 #111 · 노랑(표시) #FFC61A · 주황(행동) #FF7A1A · 스칼렛(위험) #D21624
테두리 2px #111 · 모서리 6px · 그림자 4px 4px 0 #111 (흐림 없음)
```

바로 쓰는 프롬프트
- "voice/DESIGN.md 규칙으로 `/xxx` 화면을 만들어. brutal.js import, 헤더(.bh)+체커 띠(.bz)+섹션(.bl)+카드(.bc) 구조, 주 행동 버튼 하나만 .bb.o."
- "이 화면을 박비서 브루탈로 바꿔. 기능·데이터 키는 그대로, CSS와 마크업 클래스만."
- "숫자 대시보드: 맨 위 검정 히어로에 핵심 숫자(.num, 노랑), 아래 2열 카드에 보조 숫자."

점검표(만든 뒤)
- [ ] 외부 요청 0개(글꼴 포함)
- [ ] 주황 버튼 1개
- [ ] 모든 누르는 요소에 눌림 동작
- [ ] 다크모드에서 노랑·주황 위 글자가 #111
- [ ] 360px 폭에서 그림자 안 잘림
