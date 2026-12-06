import { cp, mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();

async function findPackageRoot(packageName, entry) {
  let current = path.dirname(require.resolve(entry));
  while (true) {
    try {
      const metadata = JSON.parse(await readFile(path.join(current, "package.json"), "utf8"));
      if (metadata.name === packageName) return current;
    } catch {}
    const parent = path.dirname(current);
    if (parent === current) throw new Error(`Could not locate installed package: ${packageName}`);
    current = parent;
  }
}

const tesseractRoot = await findPackageRoot("tesseract.js", "tesseract.js");
const coreRoot = await findPackageRoot("tesseract.js-core", "tesseract.js-core");
const workerSource = path.join(tesseractRoot, "dist", "worker.min.js");
const output = path.join(root, "public", "ocr");

await mkdir(output, { recursive: true });
await cp(workerSource, path.join(output, "worker.min.js"));

const coreNames = (await readdir(coreRoot))
  .filter((name) => name.startsWith("tesseract-core") && (name.endsWith(".js") || name.endsWith(".wasm")));

const requiredCore = [
  "tesseract-core.wasm.js",
  "tesseract-core-simd.wasm.js",
  "tesseract-core-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm.js"
];
const missing = requiredCore.filter((name) => !coreNames.includes(name));
if (missing.length) {
  throw new Error(`Missing Tesseract core assets in ${coreRoot}: ${missing.join(", ")}. Found: ${coreNames.join(", ") || "none"}`);
}

for (const name of coreNames) {
  await cp(path.join(coreRoot, name), path.join(output, name));
}

console.log(`Prepared OCR worker and ${coreNames.length} core assets in public/ocr`);
