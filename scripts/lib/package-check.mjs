// 스토어 패키지(zip 또는 폴더) 안에 "패키지 밖 코드를 불러오는 곳"이 있는지 본다. 원칙: 모르는 주소·모르는 호출은 모두 실패.
// 새 주소가 필요하면 데이터인지 확인하고 아래 허용 목록에 이유와 함께 넣는다.
// 한계: 글자로 찾는 검사다. 주소를 조각내 이어 붙인 코드는 못 찾으므로 실제 브라우저의 네트워크 기록도 함께 본다.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { PATCHES } from "../vendor-patch.mjs";

const TF = "vendor/transformers/transformers.min.js";
const JSEP = "vendor/transformers/ort-wasm-simd-threaded.jsep.mjs";
const ORT = "vendor/transformers/ort-wasm-simd-threaded.mjs";

/** 파일별로 허용하는 주소. 끝이 *면 앞부분만 비교 */
const URLS = [
  { file: "manifest.json", url: "https://www.youtube.com/*", why: "댓글을 읽는 사이트(호스트 권한)" },
  { file: "sidepanel/sidepanel.js", url: "https://www.youtube.com/watch?v=*", why: "댓글 링크" },
  { file: "icons/icon.svg", url: "http://www.w3.org/2000/svg", why: "SVG 이름공간" },
  { file: "icons/icon-small.svg", url: "http://www.w3.org/2000/svg", why: "SVG 이름공간" },
  { file: TF, url: "https://huggingface.co/", why: "모델 파일(ONNX 가중치·토크나이저 JSON) = 데이터" },
  { file: TF, url: "https://huggingface.co/docs/*", why: "오류 문구 속 문서 링크" },
  { file: TF, url: "https://github.com/huggingface/transformers.js/issues/new/choose", why: "오류 문구 속 문서 링크" },
  { file: TF, url: "https://gist.github.com/hollance/42e32852f24243b748ae6bc1f985b13a", why: "오류 문구 속 문서 링크" },
  { file: TF, url: "https://developer.mozilla.org/en-US/docs/Web/API/Cache", why: "오류 문구 속 문서 링크" },
  { file: TF, url: "https://web.dev/cross-origin-isolation-guide/", why: "오류 문구 속 문서 링크" },
];
/** 문서 파일의 출처 링크는 실행되지 않는다 */
const DOC_FILE = /\.(md|txt)$/;

/** 허용하는 동적 import·Worker. arg로 시작해야 하고, must가 있으면 그 글이 파일에 있어야 한다(변수가 패키지 안 주소인지) */
const CALLS = [
  { file: "lib/embed/semantic.js", kind: "import", arg: "LIB_URL)", must: `const LIB_URL = new URL("../../vendor/transformers/transformers.min.js", import.meta.url).href;` },
  { file: TF, kind: "worker", arg: "e??ve,{", must: "return import.meta.url},ve=xe()" }, // onnxruntime proxy(끔). ve = 이 파일 자신
  { file: TF, kind: "worker", arg: "(()=>{let e=URL;return import.meta.url>" }, // 스레드. 이 파일 자신
  ...["module", "worker_threads"].flatMap((m) => [JSEP, ORT].map((file) => ({ file, kind: "import", arg: `"${m}")` }))), // Node에서만
  ...[JSEP, ORT].map((file) => ({ file, kind: "worker", arg: "new URL(import.meta.url)," })), // 스레드. 이 파일 자신
];
const LOCAL_IMPORT = /^(["'])\.{1,2}\/[^"'`$]*\1\s*\)/;
const LOCAL_WORKER = /^new URL\((["'])\.{1,2}\/[^"'`$]*\1, import\.meta\.url\)/;

const CDN = /jsdelivr|unpkg|cdnjs|esm\.sh|esm\.run|skypack|jspm|ajax\.googleapis|gstatic|rawgit|raw\.githubusercontent/i;
const CODE_URL = /(?:https?:)?\/\/[\w.-]+\.[a-z]{2,}\/[^\s"'`<>()]*\.(?:m?js|wasm)(?![\w/])/i; // 뒤에 /가 오면 폴더 이름(huggingface/transformers.js/…)
const STRING_CODE = [
  [/(?<![\w$.])eval\s*\(/g, "eval("],
  [/(?<![\w$.])Function\s*\(/g, "Function("],
  [/\bconstructor\s*\(\s*["'`]return\b/g, "constructor(\"return…\")"],
  [/(?<![\w$])importScripts\s*\(/g, "importScripts("],
  [/createElement\s*\(\s*["'`]script/gi, "createElement(\"script\")"],
];
const CSP = "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'";
const REQUIRED = ["manifest.json", TF, JSEP, JSEP.replace(".mjs", ".wasm")];

/** @param {Map<string, Buffer>} files 경로(/ 구분) → 내용 @returns {string[]} 문제 목록(비어 있으면 통과) */
export function checkFiles(files, { complete = true } = {}) {
  const bad = [];
  if (complete) for (const f of REQUIRED) if (!files.has(f)) bad.push(`${f}: 꼭 있어야 하는 파일이 없음`);
  for (const [file, buf] of files) {
    if (/\.(png|woff2)$/.test(file)) continue;
    const s = buf.toString("latin1"); // 찾는 글자는 모두 ASCII라 이진 파일도 같은 방식으로 본다
    const say = (what, i) => bad.push(`${file}: ${what} | ${s.slice(Math.max(0, i - 30), i + 110).replace(/[^ -~]+/g, " ")}`);
    const cdn = CDN.exec(s);
    if (cdn && !DOC_FILE.test(file)) say("CDN 주소", cdn.index);
    const code = CODE_URL.exec(s);
    if (code && !DOC_FILE.test(file)) say("외부 JS·WASM 주소", code.index);
    if (file.endsWith(".wasm") || DOC_FILE.test(file)) continue;

    for (const m of s.matchAll(/\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\\]*/g)) {
      const ok = URLS.some((u) => u.file === file && (u.url.endsWith("*") ? m[0].startsWith(u.url.slice(0, -1)) : m[0] === u.url || m[0] === u.url + "."));
      if (!ok) say("허용 목록에 없는 주소", m.index);
    }
    for (const m of s.matchAll(/["'`(=]\/\/[\w-]+(?:\.[\w-]+)+/g)) say("//로 시작하는 외부 주소", m.index);
    for (const [re, what] of STRING_CODE) for (const m of s.matchAll(re)) say(what, m.index);
    const allowed = (kind, arg) => CALLS.some((c) => c.file === file && c.kind === kind && arg.startsWith(c.arg) && (!c.must || s.includes(c.must)));
    const after = (m) => s.slice(m.index + m[0].length, m.index + m[0].length + 200).replaceAll("'", '"');
    for (const m of s.matchAll(/(?<![\w$.])import\s*\(\s*/g)) { const a = after(m); if (!LOCAL_IMPORT.test(a) && !allowed("import", a)) say("패키지 안 파일인지 알 수 없는 import()", m.index); }
    for (const m of s.matchAll(/new\s+(?:Shared)?Worker\s*\(\s*/g)) { const a = after(m); if (!LOCAL_WORKER.test(a) && !allowed("worker", a)) say("패키지 안 파일인지 알 수 없는 Worker", m.index); }
    for (const m of s.matchAll(/<script\b([^>]*)>/gi)) if (!/\ssrc="(?!\/\/)[\w./-]+"/.test(m[1])) say("패키지 안 파일이 아닌 <script>", m.index);
    // 라이브러리를 고치지 않은 채 넣은 경우
    for (const e of PATCHES[path.posix.basename(file)]?.edits || []) { const i = s.indexOf(e.find); if (i >= 0) say(`고치지 않은 라이브러리(${e.why})`, i); }
  }
  if (files.has("manifest.json")) {
    const csp = JSON.parse(files.get("manifest.json").toString("utf8")).content_security_policy?.extension_pages;
    if (csp !== CSP) bad.push(`manifest.json: CSP가 다름 | ${csp}`);
  }
  return bad;
}

/** zip을 풀지 않고 읽는다 (저장·deflate만, zip64·암호 없음) */
export function readZip(file) {
  const b = fs.readFileSync(file);
  let e = b.length - 22;
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error(`${file}: zip이 아니에요`);
  const out = new Map();
  let p = b.readUInt32LE(e + 16);
  for (let k = b.readUInt16LE(e + 10); k > 0; k--) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error(`${file}: zip 목록이 깨졌어요`);
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nameLen = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42);
    const name = b.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    if (name.endsWith("/")) continue;
    if (method !== 0 && method !== 8) throw new Error(`${name}: 모르는 압축 방식 ${method}`);
    const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28);
    const raw = b.subarray(start, start + size);
    out.set(name, method ? zlib.inflateRawSync(raw) : raw);
  }
  return out;
}

/** 패키지에 들어가는 항목 (release.yml의 Package 단계와 같음) */
export const PACKAGE_ITEMS = ["manifest.json", "background.js", "content", "icons", "lib", "offscreen", "sidepanel", "vendor"];

export function readTree(root, items = PACKAGE_ITEMS) {
  const out = new Map();
  const add = (rel) => {
    const p = path.join(root, rel);
    if (!fs.existsSync(p)) return;
    if (fs.statSync(p).isDirectory()) for (const n of fs.readdirSync(p)) add(`${rel}/${n}`);
    else out.set(rel, fs.readFileSync(p));
  };
  items.forEach(add);
  return out;
}
