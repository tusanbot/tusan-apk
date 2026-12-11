import { cp, mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const androidRoot = path.join(root, "android");
const sourceRoot = path.join(root, "native/android/app/src/main/java/ir/tusancn/tools/background");
const targetRoot = path.join(androidRoot, "app/src/main/java/ir/tusancn/tools/background");
const billingSourceRoot = path.join(root, "native/android/app/src/main/java/ir/tusancn/tools/billing");
const billingTargetRoot = path.join(androidRoot, "app/src/main/java/ir/tusancn/tools/billing");

await mkdir(targetRoot, { recursive: true });
await cp(sourceRoot, targetRoot, { recursive: true });
await mkdir(billingTargetRoot, { recursive: true });
await cp(billingSourceRoot, billingTargetRoot, { recursive: true });

const gradlePath = path.join(androidRoot, "app/build.gradle");
let gradle = await readFile(gradlePath, "utf8");
const dependencies = [
  ['com.github.cafebazaar.Poolakey:poolakey', '    implementation "com.github.cafebazaar.Poolakey:poolakey:2.3.0"'],
  ['androidx.work:work-runtime', '    implementation "androidx.work:work-runtime:2.10.1"'],
  ['com.tom-roush:pdfbox-android', '    implementation "com.tom-roush:pdfbox-android:2.0.27.0"'],
  ['cz.adaptech.tesseract4android:tesseract4android', '    implementation "cz.adaptech.tesseract4android:tesseract4android:4.9.0"'],
  ['androidx.media3:media3-transformer', '    implementation "androidx.media3:media3-transformer:1.8.1"'],
  ['androidx.media3:media3-effect', '    implementation "androidx.media3:media3-effect:1.8.1"'],
  ['androidx.media3:media3-common', '    implementation "androidx.media3:media3-common:1.8.1"']
];
const bazaarPublicKey = (process.env.BAZAAR_RSA_PUBLIC_KEY || "")
  .replace(/\\/g, "\\\\")
  .replace(/"/g, '\\"')
  .replace(/\r?\n/g, "\\n");
if (!gradle.includes('buildConfigField "String", "BAZAAR_RSA_PUBLIC_KEY"')) {
  if (!gradle.includes("buildFeatures")) {
    gradle = gradle.replace(/android\s*\{/, match => match + '\n    buildFeatures { buildConfig true }');
  }
  const bazaarBuildConfigValue = JSON.stringify(bazaarPublicKey).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  gradle = gradle.replace(/defaultConfig\s*\{/, match =>
    match + '\n        buildConfigField "String", "BAZAAR_RSA_PUBLIC_KEY", "' + bazaarBuildConfigValue + '"');
  await writeFile(gradlePath, gradle);
}

for (const [coordinate, declaration] of dependencies) {
  if (gradle.includes(coordinate)) continue;
  const marker = /dependencies\s*\{/;
  if (marker.test(gradle)) {
    gradle = gradle.replace(marker, (match) => match + "\n" + declaration);
  } else {
    gradle += "\n\ndependencies {\n" + declaration + "\n}\n";
  }
}
await writeFile(gradlePath, gradle);

// Ship Android phone ABIs only. Tesseract and media processing currently pull
// native binaries for x86/x86_64 as well, which are not needed in phone APKs.
if (!/abiFilters\s+["']arm64-v8a["']/.test(gradle)) {
  const defaultConfig = /defaultConfig\s*\{/;
  if (!defaultConfig.test(gradle)) throw new Error("Android defaultConfig block was not found");
  gradle = gradle.replace(defaultConfig, match =>
    match + '\n        ndk { abiFilters "arm64-v8a", "armeabi-v7a" }');
  await writeFile(gradlePath, gradle);
}

const settingsPath = path.join(androidRoot, "settings.gradle");
let settings = await readFile(settingsPath, "utf8");
if (!settings.includes("https://jitpack.io")) {
  const settingsRepositories = /(dependencyResolutionManagement\s*\{[\s\S]*?repositories\s*\{)/;
  if (settingsRepositories.test(settings)) {
    settings = settings.replace(settingsRepositories, '$1\n        maven { url "https://jitpack.io" }');
    await writeFile(settingsPath, settings);
  } else {
    const rootGradlePath = path.join(androidRoot, "build.gradle");
    let rootGradle = await readFile(rootGradlePath, "utf8");
    const allProjectsRepositories = /(allprojects\s*\{\s*repositories\s*\{)/;
    if (allProjectsRepositories.test(rootGradle)) {
      rootGradle = rootGradle.replace(allProjectsRepositories, '$1\n        maven { url "https://jitpack.io" }');
      await writeFile(rootGradlePath, rootGradle);
    } else {
      throw new Error("Could not locate Android dependency repositories for JitPack");
    }
  }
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
}
if (!source.includes("TosanBazaarBillingPlugin")) {
  if (main.endsWith(".java")) {
    source = source.replace(/(package [^;]+;)/, '$1\nimport ir.tusancn.tools.billing.TosanBazaarBillingPlugin;');
    if (source.includes("registerPlugin(TosanBackgroundPlugin.class);")) {
      source = source.replace("registerPlugin(TosanBackgroundPlugin.class);",
        "registerPlugin(TosanBackgroundPlugin.class);\n        registerPlugin(TosanBazaarBillingPlugin.class);");
    } else {
      source = source.replace(/(class MainActivity extends BridgeActivity\s*\{)/,
        '$1\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(TosanBazaarBillingPlugin.class);\n        super.onCreate(savedInstanceState);\n    }');
    }
  } else {
    source = source.replace(/(package [^\n]+)/, '$1\nimport ir.tusancn.tools.billing.TosanBazaarBillingPlugin');
    if (source.includes("registerPlugin(TosanBackgroundPlugin::class.java)")) {
      source = source.replace("registerPlugin(TosanBackgroundPlugin::class.java)",
        "registerPlugin(TosanBackgroundPlugin::class.java)\n        registerPlugin(TosanBazaarBillingPlugin::class.java)");
    } else {
      source = source.replace(/(class MainActivity : BridgeActivity\(\)\s*\{)/,
        '$1\n    override fun onCreate(savedInstanceState: android.os.Bundle?) {\n        registerPlugin(TosanBazaarBillingPlugin::class.java)\n        super.onCreate(savedInstanceState)\n    }');
    }
  }
  await writeFile(main, source);
}
const manifestPath = path.join(androidRoot, "app/src/main/AndroidManifest.xml");
let manifest = await readFile(manifestPath, "utf8");
if (!manifest.includes('android:name="com.farsitel.bazaar"')) {
  if (manifest.includes("<queries>")) {
    manifest = manifest.replace("</queries>", '        <package android:name="com.farsitel.bazaar" />\n    </queries>');
  } else {
    manifest = manifest.replace(/(<manifest\b[^>]*>)/, '$1\n    <queries>\n        <package android:name="com.farsitel.bazaar" />\n    </queries>');
  }
  await writeFile(manifestPath, manifest);
}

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

if (!manifest.includes('xmlns:tools="http://schemas.android.com/tools"')) {
  manifest = manifest.replace("<manifest", '<manifest xmlns:tools="http://schemas.android.com/tools"');
}
const foregroundPermissions = [
  '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
  '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />',
  '    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROCESSING" />'
];
for (const permission of foregroundPermissions) {
  if (!manifest.includes(permission)) {
    manifest = manifest.replace("    <application", permission + "\n    <application", 1);
  }
}
const foregroundService = `        <service
            android:name="androidx.work.impl.foreground.SystemForegroundService"
            android:foregroundServiceType="dataSync|mediaProcessing"
            tools:node="merge" />`;
if (!manifest.includes("androidx.work.impl.foreground.SystemForegroundService")) {
  manifest = manifest.replace("    </application>", foregroundService + "\n    </application>");
}

// Secure-storage data is encrypted with an Android Keystore key. The key is
// device-bound and is not backed up, so exclude only the plugin's cap_sec.xml
// preferences file while preserving backup/restore for the rest of the app.
const resourcesXml = path.join(androidRoot, "app/src/main/res/xml");
await mkdir(resourcesXml, { recursive: true });
await writeFile(path.join(resourcesXml, "backup_rules.xml"), `<?xml version="1.0" encoding="utf-8"?>
<full-backup-content>
    <exclude domain="sharedpref" path="cap_sec.xml" />
</full-backup-content>
`);
await writeFile(path.join(resourcesXml, "data_extraction_rules.xml"), `<?xml version="1.0" encoding="utf-8"?>
<data-extraction-rules>
    <cloud-backup>
        <exclude domain="sharedpref" path="cap_sec.xml" />
    </cloud-backup>
    <device-transfer>
        <exclude domain="sharedpref" path="cap_sec.xml" />
    </device-transfer>
</data-extraction-rules>
`);
const applicationTag = /<application\b([^>]*)>/;
const applicationMatch = manifest.match(applicationTag);
if (!applicationMatch) throw new Error("Android application manifest entry was not found");
const setApplicationAttribute = (name, value) => {
  const pattern = new RegExp(name + '="[^"]*"');
  if (pattern.test(manifest)) {
    manifest = manifest.replace(applicationTag, (tag) =>
      tag.replace(pattern, name + '="' + value + '"'));
  } else {
    manifest = manifest.replace(applicationTag, (tag) =>
      tag.replace(/>$/, ' ' + name + '="' + value + '">'));
  }
};
setApplicationAttribute("android:allowBackup", "true");
setApplicationAttribute("android:fullBackupContent", "@xml/backup_rules");
setApplicationAttribute("android:dataExtractionRules", "@xml/data_extraction_rules");
await writeFile(manifestPath, manifest);

console.log("Installed Tosan WorkManager and Cafe Bazaar billing bridges, registered native plugins, configured auth callbacks, and excluded only Keystore-bound secure storage from backups.");
