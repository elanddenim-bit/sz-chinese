// 🕶 G2(오늘 + 통역) — 비공개 빌드(.ehpk)용 dist/ 만들기. 의존성 없음(node 만).
//  node voice/g2pack/build.mjs  →  voice/g2pack/dist/{index.html, app-fallback.js, g2-sdk.js, icon.png}
//  그다음(저장소 밖에 전역 설치한 CLI): evenhub pack voice/g2pack/app.json voice/g2pack/dist -o g2.ehpk --sdk-ver 0.0.16
//  1.0.3 부터 index.html 은 껍데기(loader.html): 열 때마다 https://voice.zhnote.net/g2/app 에서 화면(G2_APP_HTML)을 받아 띄움.
//  → 화면·기능을 고치면 푸시만으로 반영(재설치 없음). 다시 pack·업로드는 SDK·권한(app.json)·아이콘·이름·껍데기(loader.html)를 바꿀 때만.
//  app-fallback.js = 빌드 시점 화면 사본(서버도 캐시도 없을 때만 씀). dist/ 는 커밋하지 않음(.gitignore).
import fs from "fs";
import { fileURLToPath } from "url";
import { G2_APP_HTML } from "../g2app.js";
import { G2_SDK_JS } from "../g2sdk.js";
const here = fileURLToPath(new URL(".", import.meta.url));
const dist = here + "dist/";
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
if (!/import\s*\{[^}]*\}\s*from\s*'\/g2-sdk\.js'/.test(G2_APP_HTML)) throw new Error("화면의 SDK import 줄이 껍데기가 기대하는 모양이 아님");
fs.copyFileSync(here + "loader.html", dist + "index.html");
fs.writeFileSync(dist + "app-fallback.js", "export default " + JSON.stringify(G2_APP_HTML) + ";\n");
fs.writeFileSync(dist + "g2-sdk.js", G2_SDK_JS);
fs.copyFileSync(here + "icon.png", dist + "icon.png");
console.log("dist OK", Object.fromEntries(fs.readdirSync(dist).map((f) => [f, fs.statSync(dist + f).size])));
