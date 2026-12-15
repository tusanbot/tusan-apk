import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const androidRoot = path.join(root, "android");
const source = path.join(root, "assets/brand");
const res = path.join(androidRoot, "app/src/main/res");

async function copyAsset(from, to) {
  await mkdir(path.dirname(to), { recursive: true });
  await cp(path.join(source, from), to);
}

await copyAsset("tosan-logo.webp", path.join(res, "drawable-nodpi/tosan_logo.webp"));
await copyAsset("tosan-splash.webp", path.join(res, "drawable/splash.webp"));

// Capacitor generates PNG launcher/splash resources when the Android platform is
// added. Android treats PNG and WebP files with the same resource basename as
// duplicate resources, so remove only those generated counterparts before
// installing the approved WebP assets. This is safe to repeat on every CI build.
for (const density of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
  const dir = path.join(res, `mipmap-${density}`);
  await mkdir(dir, { recursive: true });
  for (const name of ["ic_launcher.png", "ic_launcher_round.png"]) {
    await rm(path.join(dir, name), { force: true });
  }
  await cp(path.join(source, "tosan-logo.webp"), path.join(dir, "ic_launcher.webp"));
  await cp(path.join(source, "tosan-logo.webp"), path.join(dir, "ic_launcher_round.webp"));
}
await rm(path.join(res, "drawable/splash.png"), { force: true });

const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/tosan_icon_background" />
    <foreground android:drawable="@drawable/tosan_logo" />
</adaptive-icon>
`;
const adaptiveDir = path.join(res, "mipmap-anydpi-v26");
await mkdir(adaptiveDir, { recursive: true });
await writeFile(path.join(adaptiveDir, "ic_launcher.xml"), adaptive);
await writeFile(path.join(adaptiveDir, "ic_launcher_round.xml"), adaptive);

const valuesDir = path.join(res, "values");
await mkdir(valuesDir, { recursive: true });
const colorsPath = path.join(valuesDir, "colors.xml");
let colors = "";
try { colors = await readFile(colorsPath, "utf8"); } catch {}
const color = '<color name="tosan_icon_background">#117C76</color>';
if (!colors.includes('name="tosan_icon_background"')) {
  if (colors.includes("</resources>")) colors = colors.replace("</resources>", `    ${color}\\n</resources>`);
  else colors = `<?xml version="1.0" encoding="utf-8"?>\\n<resources>\\n    ${color}\\n</resources>\\n`;
  await writeFile(colorsPath, colors);
}

const manifestPath = path.join(androidRoot, "app/src/main/AndroidManifest.xml");
let manifest = await readFile(manifestPath, "utf8");
const appTag = /<application\\b[^>]*>/;
if (!appTag.test(manifest)) throw new Error("Android application element was not found");
manifest = manifest.replace(appTag, tag => {
  let next = tag;
  for (const [name, value] of [["android:icon", "@mipmap/ic_launcher"], ["android:roundIcon", "@mipmap/ic_launcher_round"]]) {
    const attr = new RegExp(name + '="[^"]*"');
    next = attr.test(next) ? next.replace(attr, name + '="' + value + '"') : next.replace(/>$/, ` ${name}="${value}">`);
  }
  return next;
});
await writeFile(manifestPath, manifest);

console.log("Installed Tosan launcher/adaptive icons and the approved splash image without duplicate Android resources.");
