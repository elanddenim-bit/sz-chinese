// 🕶 G2(오늘 + 통역) — 비공개 빌드(.ehpk)용 dist/ 만들기. 의존성 없음(node 만).
//  node voice/g2pack/build.mjs  →  voice/g2pack/dist/{index.html, g2-sdk.js, icon.png}
//  그다음(저장소 밖에 전역 설치한 CLI): evenhub pack voice/g2pack/app.json voice/g2pack/dist -o g2.ehpk --sdk-ver 0.0.16
//  화면 원본은 voice/g2app.js 의 G2_APP_HTML 하나 — 서버(/g2)와 빌드가 같은 화면을 씀. 화면을 고치면 app.json version 올려 다시 pack·업로드(데이터·AI 는 서버라 바로 반영). dist/ 는 커밋하지 않음(.gitignore).
//  서버 주소는 화면 안에서 https://voice.zhnote.net 절대 주소, app.json network whitelist 와 같아야 함.
import fs from "fs";
import { fileURLToPath } from "url";
import { G2_APP_HTML } from "../g2app.js";
import { G2_SDK_JS } from "../g2sdk.js";
const here = fileURLToPath(new URL(".", import.meta.url));
const dist = here + "dist/";
fs.mkdirSync(dist, { recursive: true });
let html = G2_APP_HTML.replace("from '/g2-sdk.js'", "from './g2-sdk.js'").replace(/url\(\/fonts\//g, "url(https://voice.zhnote.net/fonts/").replace('href="/icon-180.png"', 'href="icon.png"');
if (html.includes("'/g2-sdk.js'")) throw new Error("SDK import 경로 교체 실패");
fs.writeFileSync(dist + "index.html", html);
fs.writeFileSync(dist + "g2-sdk.js", G2_SDK_JS);
fs.copyFileSync(here + "icon.png", dist + "icon.png");
console.log("dist OK", Object.fromEntries(fs.readdirSync(dist).map((f) => [f, fs.statSync(dist + f).size])));
