import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const androidRoot = path.join(root, "android");
const source = path.join(root, "assets/brand");
const res = path.join(androidRoot, "app/src/main/res");
const logo = path.join(source, "tosan-logo.jpg");
const splashSource = path.join(source, "tosan-splash.webp");
const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };

for (const file of [logo, splashSource]) {
  try {
    await readFile(file);
  } catch {
    throw new Error(`Required brand asset is missing: ${file}`);
  }
}

let imageCommand = "magick";
try {
  execFileSync(imageCommand, ["-version"], { stdio: "ignore" });
} catch {
  imageCommand = "convert";
  execFileSync(imageCommand, ["-version"], { stdio: "ignore" });
}

const runImage = (args) => execFileSync(imageCommand, args, { stdio: "inherit" });

await mkdir(path.join(res, "drawable-nodpi"), { recursive: true });
await mkdir(path.join(res, "drawable"), { recursive: true });
await cp(splashSource, path.join(res, "drawable/splash.webp"));

// Keep the supplied logo canvas and its built-in edge padding. Do not add a
// second inset: Android applies its own adaptive-icon mask to this artwork.
runImage([logo, "-auto-orient", "-resize", "432x432", "-gravity", "center", "-background", "#FFFFFF", "-extent", "432x432", path.join(res, "drawable-nodpi/tosan_logo_foreground.png")]);

for (const [density, size] of Object.entries(sizes)) {
  const dir = path.join(res, `mipmap-${density}`);
  await mkdir(dir, { recursive: true });
  for (const name of ["ic_launcher.png", "ic_launcher_round.png", "ic_launcher.webp", "ic_launcher_round.webp"]) {
    await rm(path.join(dir, name), { force: true });
  }
  for (const name of ["ic_launcher.png", "ic_launcher_round.png"]) {
    runImage([logo, "-auto-orient", "-resize", `${size}x${size}`, "-gravity", "center", "-background", "#FFFFFF", "-extent", `${size}x${size}`, path.join(dir, name)]);
  }
}

const insetXml = `<?xml version="1.0" encoding="utf-8"?>
<scale xmlns:android="http://schemas.android.com/apk/res/android"
    android:drawable="@drawable/tosan_logo_foreground"
    android:level="10000"
    android:scaleGravity="center"
    android:scaleWidth="72%"
    android:scaleHeight="72%" />
`;
await writeFile(path.join(res, "drawable/tosan_logo_inset.xml"), insetXml);

const splashIconXml = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="oval">
            <solid android:color="@color/tosan_icon_background" />
        </shape>
    </item>
    <item android:drawable="@drawable/tosan_logo_inset" />
</layer-list>
`;
await writeFile(path.join(res, "drawable/tosan_splash_icon.xml"), splashIconXml);
await rm(path.join(res, "drawable/splash.png"), { force: true });

const adaptiveIconXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/tosan_icon_background" />
    <foreground android:drawable="@drawable/tosan_logo_foreground" />
</adaptive-icon>
`;
const adaptiveDir = path.join(res, "mipmap-anydpi-v26");
await mkdir(adaptiveDir, { recursive: true });
await writeFile(path.join(adaptiveDir, "ic_launcher.xml"), adaptiveIconXml);
await writeFile(path.join(adaptiveDir, "ic_launcher_round.xml"), adaptiveIconXml);

const valuesDir = path.join(res, "values");
await mkdir(valuesDir, { recursive: true });
const colorsPath = path.join(valuesDir, "colors.xml");
let colors = "";
try {
  colors = await readFile(colorsPath, "utf8");
} catch {}
if (!colors.includes('name="tosan_icon_background"')) {
  const color = '<color name="tosan_icon_background">#FFFFFF</color>';
  colors = colors.includes("</resources>")
    ? colors.replace("</resources>", `  ${color}\n</resources>`)
    : `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  ${color}\n</resources>\n`;
  await writeFile(colorsPath, colors);
}

const nightDir = path.join(res, "values-night");
await mkdir(nightDir, { recursive: true });
await writeFile(path.join(nightDir, "colors.xml"), `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="tosan_icon_background">#FFFFFF</color>
</resources>
`);

const stylesPath = path.join(valuesDir, "styles.xml");
let styles = await readFile(stylesPath, "utf8");
const styleRegex = /(<style\b[^>]*name="AppTheme\.NoActionBarLaunch"[^>]*>)([\s\S]*?)(<\/style>)/;
const styleMatch = styles.match(styleRegex);
if (!styleMatch) throw new Error("Launch style AppTheme.NoActionBarLaunch is missing.");
let styleItems = styleMatch[2];
for (const [name, value] of [
  ["windowSplashScreenBackground", "@color/tosan_icon_background"],
  ["windowSplashScreenAnimatedIcon", "@drawable/tosan_splash_icon"],
  ["android:windowBackground", "@color/tosan_icon_background"],
]) {
  const itemRegex = new RegExp(`<item\\s+name="${name}">[\\s\\S]*?<\\/item>`);
  const replacement = `<item name="${name}">${value}</item>`;
  styleItems = itemRegex.test(styleItems)
    ? styleItems.replace(itemRegex, replacement)
    : `${styleItems}\n        ${replacement}`;
}
styles = styles.replace(styleRegex, `$1${styleItems}\n    $3`);
await writeFile(stylesPath, styles);

const manifestPath = path.join(androidRoot, "app/src/main/AndroidManifest.xml");
let manifest = await readFile(manifestPath, "utf8");
const applicationTag = /<application\b[^>]*>/;
if (!applicationTag.test(manifest)) throw new Error("Android manifest application tag is missing.");
manifest = manifest.replace(applicationTag, (tag) => {
  let next = tag;
  for (const [name, value] of [
    ["android:icon", "@mipmap/ic_launcher"],
    ["android:roundIcon", "@mipmap/ic_launcher_round"],
  ]) {
    const attr = new RegExp(`${name}="[^"]*"`);
    next = attr.test(next)
      ? next.replace(attr, `${name}="${value}"`)
      : next.replace(/>$/, ` ${name}="${value}">`);
  }
  return next;
});
await writeFile(manifestPath, manifest);

console.log("Installed Tosan launcher and splash assets; supplied logo padding is preserved without double-insetting the adaptive icon.");
