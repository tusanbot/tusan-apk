import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("public/fonts");
const base = "https://cdn.jsdelivr.net/npm/next-persian-fonts@1.5.0";
const assets = [
  ["estedad/Estedad-VF.woff2", "Estedad-VF.woff2"],
  ["sahel/Sahel-VF.woff2", "Sahel-VF.woff2"],
  ["shabnam/Shabnam.woff2", "Shabnam.woff2"],
  ["samim/Samim.woff2", "Samim.woff2"],
  ["parastoo/Parastoo.woff2", "Parastoo.woff2"],
  ["gandom/Gandom.woff2", "Gandom.woff2"],
  ["lalezar/Lalezar-Regular.woff2", "Lalezar-Regular.woff2"],
  ["tanha/Tanha.woff2", "Tanha.woff2"],
];
const licenses = [
  ["estedad/OFL.txt", "LICENSE-Estedad.txt"],
  ["sahel/OFL.txt", "LICENSE-Sahel.txt"],
  ["shabnam/LICENSE.txt", "LICENSE-Shabnam.txt"],
  ["samim/LICENSE.txt", "LICENSE-Samim.txt"],
  ["parastoo/OFL.txt", "LICENSE-Parastoo.txt"],
  ["gandom/LICENSE.txt", "LICENSE-Gandom.txt"],
  ["lalezar/OFL.txt", "LICENSE-Lalezar.txt"],
  ["tanha/LICENSE.txt", "LICENSE-Tanha.txt"],
];
await mkdir(root, { recursive: true });
async function download(source, target) {
  const response = await fetch(`${base}/${source}`);
  if (!response.ok) throw new Error(`Font asset download failed: ${source} (${response.status})`);
  const data = new Uint8Array(await response.arrayBuffer());
  if (!data.length) throw new Error(`Empty font asset: ${source}`);
  await writeFile(path.join(root, target), data);
  console.log(`Downloaded ${target} (${data.length} bytes)`);
}
for (const [source, target] of assets) await download(source, target);
for (const [source, target] of licenses) await download(source, target);
