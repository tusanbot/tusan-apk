import { cp, mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const androidRoot = path.join(root, "android");
const sourceRoot = path.join(root, "native/android/app/src/main/java/ir/tusancn/tools/background");
const targetRoot = path.join(androidRoot, "app/src/main/java/ir/tusancn/tools/background");

await mkdir(targetRoot, { recursive: true });
await cp(sourceRoot, targetRoot, { recursive: true });

const gradlePath = path.join(androidRoot, "app/build.gradle");
let gradle = await readFile(gradlePath, "utf8");
const dependencies = [
  '    implementation "androidx.work:work-runtime:2.10.1"',
  '    implementation "com.tom-roush:pdfbox-android:2.0.27.0"'
];
if (!gradle.includes("androidx.work:work-runtime")) {
  const marker = /dependencies\s*\{/;
  if (marker.test(gradle)) {
    gradle = gradle.replace(marker, (match) => match + "\n" + dependencies.join("\n"));
  } else {
    // Capacitor templates can omit an app-level dependency block; Gradle accepts one at EOF.
    gradle += "\n\ndependencies {\n" + dependencies.join("\n") + "\n}\n";
  }
  await writeFile(gradlePath, gradle);
}

async function findMainActivity(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = await findMainActivity(full);
      if (found) return found;
    } else if (/^MainActivity\.(java|kt)$/.test(entry.name)) return full;
  }
  return null;
}

const main = await findMainActivity(path.join(androidRoot, "app/src/main/java"));
if (!main) throw new Error("Capacitor MainActivity source was not found");
let source = await readFile(main, "utf8");
if (!source.includes("TosanBackgroundPlugin")) {
  if (main.endsWith(".java")) {
    source = source.replace(/(package [^;]+;)/, '$1\n\nimport ir.tusancn.tools.background.TosanBackgroundPlugin;');
    source = source.replace(/(class MainActivity extends BridgeActivity\s*\{)/,
      '$1\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(TosanBackgroundPlugin.class);\n        super.onCreate(savedInstanceState);\n    }');
  } else {
    source = source.replace(/(package [^\n]+)/, '$1\n\nimport ir.tusancn.tools.background.TosanBackgroundPlugin');
    source = source.replace(/(class MainActivity : BridgeActivity\(\)\s*\{)/,
      '$1\n    override fun onCreate(savedInstanceState: android.os.Bundle?) {\n        registerPlugin(TosanBackgroundPlugin::class.java)\n        super.onCreate(savedInstanceState)\n    }');
  }
  await writeFile(main, source);
}
const manifestPath = path.join(androidRoot, "app/src/main/AndroidManifest.xml");
let manifest = await readFile(manifestPath, "utf8");
const authFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="ir.tusancn.tools" android:host="auth" android:path="/callback" />
            </intent-filter>`;
if (!manifest.includes('android:scheme="ir.tusancn.tools"')) {
  const activityPattern = /(<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>[\s\S]*?)(\s*<\/activity>)/;
  if (!activityPattern.test(manifest)) {
    throw new Error("Capacitor MainActivity manifest entry was not found");
  }
  manifest = manifest.replace(activityPattern, `$1${authFilter}$2`);
  await writeFile(manifestPath, manifest);
}

console.log("Installed Tosan WorkManager plugin, registered its bridge, and configured the Android auth callback.");
