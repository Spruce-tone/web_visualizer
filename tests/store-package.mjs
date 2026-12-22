// 스토어 패키지에 원격 코드 주소가 없는지 검사한다 (Blue Argon 재발 방지, scripts/lib/package-check.mjs)
//   node tests/store-package.mjs                → 검사 규칙 시험 + 지금 폴더의 파일
//   node tests/store-package.mjs <zip> [<zip>…] → zip 내용 검사. 하나라도 걸리면 종료 코드 1
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkFiles, readTree, readZip } from "../scripts/lib/package-check.mjs";
import { PATCHES, patchVendorFile } from "../scripts/vendor-patch.mjs";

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

// 원본 해시 고정: 목록의 다섯 파일 모두 내용이 다르면 멈추고, 모르는 파일도 멈춘다
assert.equal(Object.keys(PATCHES).length, 5);
for (const name of Object.keys(PATCHES)) {
  assert.match(PATCHES[name].sha256, /^[0-9a-f]{64}$/);
  assert.throws(() => patchVendorFile(name, Buffer.from("새 판")), /원본이 바뀌었어요/, name);
}
assert.throws(() => patchVendorFile("ort-wasm-new.wasm", Buffer.from("x")), /모르는 파일/);

// vendor 단계 전체: 가짜 node_modules에서 돌리면 종료 코드 1로 멈추고 vendor/를 만들지 않는다. dist/는 커밋하지 않는 폴더
{
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  fs.mkdirSync(dist, { recursive: true });
  const cwd = fs.mkdtempSync(path.join(dist, "vendor-test-"));
  try {
    const put = (rel, text) => { const p = path.join(cwd, "node_modules", rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); };
    const run = () => spawnSync(process.execPath, [fileURLToPath(new URL("../scripts/vendor.mjs", import.meta.url))], { cwd, encoding: "utf8" });
    const stops = (re) => {
      const r = run();
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, re);
      assert.ok(!fs.existsSync(path.join(cwd, "vendor")), "멈출 때는 vendor/를 만들지 않는다");
    };
    put("@huggingface/transformers/dist/transformers.min.js", "x");
    const ort = Object.keys(PATCHES).filter((n) => n.startsWith("ort-"));
    for (const n of ort.slice(1)) put(`onnxruntime-web/dist/${n}`, "다른 내용");
    stops(/vendor 중단: ort-wasm-simd-threaded\.jsep\.mjs: 설치된 패키지에 없어요/);
    put(`onnxruntime-web/dist/${ort[0]}`, "다른 내용");
    stops(/vendor 중단: ort-wasm[\w.-]+: 원본이 바뀌었어요/);
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

// 지금 폴더 (CI는 vendor/ 를 만들기 전에도 시험을 돌린다 → 그때는 우리 코드만, vendor는 zip 검사에서 본다)
const root = fileURLToPath(new URL("..", import.meta.url));
const tree = readTree(root);
const complete = fs.existsSync(new URL("../vendor/transformers", import.meta.url));
assert.deepEqual(checkFiles(tree, { complete }), []);
console.log(`store package check passed (파일 ${tree.size}개${complete ? "" : ", vendor 없음"})`);
