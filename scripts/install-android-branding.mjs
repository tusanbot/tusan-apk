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

// Adaptive icons are masked by Android launchers. Scale the approved foreground
// artwork down inside the safe zone so the mark is not clipped or rendered
// oversized in launcher thumbnails and the Android 12+ launch splash.
const insetForeground = `<?xml version="1.0" encoding="utf-8"?>
<scale xmlns:android="http://schemas.android.com/apk/res/android"
    android:drawable="@drawable/tosan_logo"
    android:level="10000"
    android:scaleGravity="center"
    android:scaleWidth="68%"
    android:scaleHeight="68%" />
`;
await writeFile(path.join(res, "drawable/tosan_logo_inset.xml"), insetForeground);

await rm(path.join(res, "drawable/splash.png"), { force: true });

const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/tosan_icon_background" />
    <foreground android:drawable="@drawable/tosan_logo_inset" />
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
  if (colors.includes("</resources>")) colors = colors.replace("</resources>", `    ${color}\n</resources>`);
  else colors = `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    ${color}\n</resources>\n`;
  await writeFile(colorsPath, colors);
}

// Android 12+ uses the system SplashScreen API, which does not display the
// legacy full-screen @drawable/splash image. Supply its required background
// and a safely inset brand mark explicitly. Older Android versions continue
// to use the approved full-screen splash drawable through the Capacitor plugin.
const stylesPath = path.join(valuesDir, "styles.xml");
let styles = await readFile(stylesPath, "utf8");
const launchStyle = /(<style\b[^>]*name="AppTheme\.NoActionBarLaunch"[^>]*>)([\s\S]*?)(<\/style>)/;
const styleMatch = styles.match(launchStyle);
if (!styleMatch) throw new Error("AppTheme.NoActionBarLaunch style was not found");
let launchItems = styleMatch[2];
const setStyleItem = (name, value) => {
  const item = new RegExp(`<item\\s+name="${name}">[\\s\\S]*?<\\/item>`);
  const replacement = `<item name="${name}">${value}</item>`;
  launchItems = item.test(launchItems)
    ? launchItems.replace(item, replacement)
    : launchItems + `\n        ${replacement}`;
};
setStyleItem("windowSplashScreenBackground", "#F4FAF8");
setStyleItem("windowSplashScreenAnimatedIcon", "@drawable/tosan_logo_inset");
styles = styles.replace(launchStyle, `$1${launchItems}\n    $3`);
await writeFile(stylesPath, styles);

const manifestPath = path.join(androidRoot, "app/src/main/AndroidManifest.xml");
let manifest = await readFile(manifestPath, "utf8");
const appTag = /<application\b[^>]*>/;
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

console.log("Installed inset adaptive icons, Android 12+ splash branding, and the approved legacy splash image.");
