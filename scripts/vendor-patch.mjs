// vendor/ 로 복사하는 외부 라이브러리에서 "패키지 밖 코드를 불러올 수 있는 곳"을 지운다.
//
// 왜: 크롬 웹 스토어가 1.0.0에 Blue Argon(MV3 원격 호스팅 코드) 경고를 보냈다. 지적한 곳은 Transformers.js가 WASM 폴더의
//     기본값으로 넣는 cdn.jsdelivr.net 주소다. 확장은 semantic.js에서 값을 덮어써 실제로 쓰지 않았지만, 스토어 기준은
//     쓰지 않는 코드도 지우는 것이다. https://developer.chrome.com/docs/extensions/develop/migrate/remote-hosted-code
// 원본: @huggingface/transformers 3.8.1 (dist/transformers.min.js, onnxruntime-web 1.22.0-dev.20250409-89f8206ba4 포함)
//
// 고치지 않는 ONNX Runtime 파일도 원본 해시를 고정한다. 기준 해시는 package-lock.json의 sha512(integrity)와 같은 npm tgz를
//     풀어 얻었다(2026-12-22). 저장소에는 package-lock.json이 없으므로, 설치된 파일이 그 원본인지 확인하는 곳은 여기뿐이다.
//
// 목록에 없는 파일이거나, 원본 해시가 다르거나, 고칠 자리가 정확히 한 번 나오지 않으면 멈춘다. 라이브러리를 올릴 때는 새 파일을 다시 살펴보고
// 해시와 아래 목록을 함께 고친다. 결과는 tests/store-package.mjs가 다시 검사한다.
import { createHash } from "node:crypto";

const GLOBAL_THIS = {
  why: "문자열을 코드로 바꾸는 Function() 대체 경로. globalThis는 Chrome 116 이상에 항상 있어 쓰이지 않는다",
  find: `"object"==typeof globalThis?globalThis:Function("return this")()`,
  replace: "globalThis",
};

export const PATCHES = {
  "transformers.min.js": {
    sha256: "aa5002b70e789798da263f5f99c62bd3e8fcd0c119258a493c40c180648365fa",
    edits: [
      {
        why: "WASM 폴더의 기본값이 CDN 주소 → 이 파일이 있는 패키지 안 폴더",
        find: "M.wasm.wasmPaths=`https://cdn.jsdelivr.net/npm/@huggingface/transformers@${s.env.version}/dist/`",
        replace: `M.wasm.wasmPaths=new URL("./",import.meta.url).href`,
      },
      {
        why: "다른 출처의 스크립트를 fetch로 받아 blob 주소로 바꾸는 함수를 지우고, WASM을 여는 스크립트는 패키지 안 파일 하나만 import한다",
        find: `$e=async e=>{let t=await(await fetch(e,{credentials:"same-origin"})).blob();return URL.createObjectURL(t)},Se=async e=>(await import(e)).default,`,
        replace: `Se=async()=>(await import("./ort-wasm-simd-threaded.jsep.mjs")).default,`,
      },
      {
        why: "위 함수를 쓰던 곳 1: proxy Worker 스크립트를 다른 출처에서 받는 경로(확장은 proxy를 쓰지 않음)",
        find: `let e=await $e(ve);return[e,Fe(e)]`,
        replace: `throw new Error("The proxy worker script must be part of the package.")`,
      },
      {
        why: "위 함수를 쓰던 곳 2: 설정한 주소의 .mjs를 받아 실행하는 경로",
        find: `{let r="ort-wasm-simd-threaded.jsep.mjs",s=e??Pe(r,t),a=n&&s&&!ke(s,t),o=a?await $e(s):s??Ce(r,t);return[a?o:void 0,await Se(o)]}`,
        replace: `return[void 0,await Se()]`,
      },
      GLOBAL_THIS,
    ],
  },
  "ort-wasm-simd-threaded.jsep.mjs": { sha256: "08fb86ec433c78bfb032c5d84a68b8e8e5a8d81268fa39e24314179a5767a5b9", edits: [GLOBAL_THIS] },
  // 고치지 않고 그대로 넣는 파일
  "ort-wasm-simd-threaded.jsep.wasm": { sha256: "c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39", edits: [] },
  "ort-wasm-simd-threaded.mjs": { sha256: "43c25054b6b9ac000f786c65545ff83a45f871e0e310e8c2f4d48a363bb66db4", edits: [] },
  "ort-wasm-simd-threaded.wasm": { sha256: "f061472c6e77d6d50d079aacdc0ff9b63fee287ddd2cbf46cf62438d3891de2b", edits: [] },
};

/** 원본 내용을 받아 고친 내용을 돌려준다. 목록에 없는 파일은 넣지 않는다. */
export function patchVendorFile(name, buf) {
  const p = PATCHES[name];
  if (!p) throw new Error(`${name}: 모르는 파일이에요. 살펴본 뒤 scripts/vendor-patch.mjs에 원본 해시를 넣으세요.`);
  const got = createHash("sha256").update(buf).digest("hex");
  if (got !== p.sha256) throw new Error(`${name}: 원본이 바뀌었어요 (sha256 ${got}, 기대 ${p.sha256}). 새 판을 살펴보고 scripts/vendor-patch.mjs를 고치세요.`);
  if (!p.edits.length) return buf;
  let s = buf.toString("utf8");
  for (const e of p.edits) {
    const n = s.split(e.find).length - 1;
    if (n !== 1) throw new Error(`${name}: 고칠 자리가 ${n}번 나왔어요 (${e.why})`);
    s = s.replace(e.find, () => e.replace);
  }
  return Buffer.from(s, "utf8");
}
