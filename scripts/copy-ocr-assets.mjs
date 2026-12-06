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

const coreFiles = (await readdir(coreRoot, { withFileTypes: true }))
  .filter((entry) => entry.isFile() && /^tesseract-core.*\\.(?:js|wasm)$/.test(entry.name));

if (!coreFiles.some((entry) => entry.name.endsWith(".wasm.js"))) {
  throw new Error("Tesseract.js-core runtime files were not found; OCR assets cannot be bundled.");
}

for (const entry of coreFiles) {
  await cp(path.join(coreRoot, entry.name), path.join(output, entry.name));
}

console.log(`Prepared OCR worker and ${coreFiles.length} core assets in public/ocr`);
