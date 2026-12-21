// 스토어 패키지에 원격 코드 주소가 없는지 검사한다 (Blue Argon 재발 방지, scripts/lib/package-check.mjs)
//   node tests/store-package.mjs                → 검사 규칙 시험 + 지금 폴더의 파일
//   node tests/store-package.mjs <zip> [<zip>…] → zip 내용 검사. 하나라도 걸리면 종료 코드 1
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { checkFiles, readTree, readZip } from "../scripts/lib/package-check.mjs";
import { patchVendorFile } from "../scripts/vendor-patch.mjs";

const zips = process.argv.slice(2);
if (zips.length) {
  let failed = false;
  for (const z of zips) {
    // 설치용 zip은 폴더 하나로 감싸여 있다 → 그 폴더를 맨 위로 본다
    const files = new Map([...readZip(z)].map(([k, v]) => [k.replace(/^web-visualizer\//, ""), v]));
    const bad = checkFiles(files);
    console.log(`${bad.length ? "실패" : "통과"}: ${z} (파일 ${files.size}개, 문제 ${bad.length}개)`);
    for (const b of bad) console.log(`  - ${b}`);
    failed ||= bad.length > 0;
  }
  process.exit(failed ? 1 : 0);
}

const check = (file, text) => checkFiles(new Map([[file, Buffer.from(text)]]), { complete: false });
// 걸려야 하는 것
for (const [file, text] of [
  ["vendor/transformers/transformers.min.js", "M.wasm.wasmPaths=`https://cdn.jsdelivr.net/npm/@huggingface/transformers@${v}/dist/`"],
  ["lib/x.js", `const u = "cdn.jsdelivr.net/npm/x"`],
  ["lib/x.js", `import x from "https://example.com/x"`],
  ["lib/x.js", `import x from "//example.com/x"`],
  ["lib/x.js", `await import(url)`],
  ["lib/x.js", "await import(`./${name}.js`)"],
  ["lib/x.js", `new Worker(url)`],
  ["lib/x.js", `new Worker(URL.createObjectURL(b))`],
  ["lib/x.js", `importScripts("a.js")`],
  ["lib/x.js", `eval(s)`],
  ["lib/x.js", `new Function("return 1")`],
  ["lib/x.js", `document.createElement("script")`],
  ["lib/embed/semantic.js", `const LIB_URL = remote; import(LIB_URL)`],
  ["sidepanel/x.html", `<script src="https://example.com/a.js"></script>`],
  ["sidepanel/x.html", `<script>alert(1)</script>`],
  ["vendor/x.wasm", `\0\0https://example.com/a.wasm\0`],
  ["vendor/transformers/transformers.min.js", `$e=async e=>{let t=await(await fetch(e,{credentials:"same-origin"})).blob();return URL.createObjectURL(t)},Se=async e=>(await import(e)).default,`],
  ["manifest.json", `{"content_security_policy":{"extension_pages":"script-src 'self' blob:"}}`],
]) assert.ok(check(file, text).length > 0, `걸려야 하는데 통과: ${file} ${text}`);
// 통과해야 하는 것
for (const [file, text] of [
  ["lib/x.js", `const { a } = await import("./embed/semantic.js"); // 주석`],
  ["lib/x.js", `new Worker(new URL("../lib/analysis-worker.js", import.meta.url), { type: "module" })`],
  ["sidepanel/x.html", `<script type="module" src="sidepanel.js"></script>`],
  ["vendor/THIRD_PARTY.md", "https://github.com/microsoft/onnxruntime"],
]) assert.deepEqual(check(file, text), [], `통과해야 하는데 걸림: ${file}`);
assert.ok(checkFiles(new Map()).length > 0, "빈 패키지는 실패");
assert.throws(() => patchVendorFile("transformers.min.js", Buffer.from("새 판")), /원본이 바뀌었어요/);

// 지금 폴더 (CI는 vendor/ 를 만들기 전에도 시험을 돌린다 → 그때는 우리 코드만, vendor는 zip 검사에서 본다)
const root = fileURLToPath(new URL("..", import.meta.url));
const tree = readTree(root);
const complete = fs.existsSync(new URL("../vendor/transformers", import.meta.url));
assert.deepEqual(checkFiles(tree, { complete }), []);
console.log(`store package check passed (파일 ${tree.size}개${complete ? "" : ", vendor 없음"})`);
