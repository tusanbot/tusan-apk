import { cp, mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const androidRoot = path.join(root, "android");
const sourceRoot = path.join(root, "native/android/app/src/main/java/ir/tusancn/tools/background");
const targetRoot = path.join(androidRoot, "app/src/main/java/ir/tusancn/tools/background");
const billingSourceRoot = path.join(root, "native/android/app/src/main/java/ir/tusancn/tools/billing");
const authSourceRoot = path.join(root, "native/android/app/src/main/java/ir/tusancn/tools/auth");
const updaterSourceRoot = path.join(root, "native/android/app/src/main/java/ir/tusancn/tools/updater");
const updaterTargetRoot = path.join(androidRoot, "app/src/main/java/ir/tusancn/tools/updater");
const billingTargetRoot = path.join(androidRoot, "app/src/main/java/ir/tusancn/tools/billing");
const authTargetRoot = path.join(androidRoot, "app/src/main/java/ir/tusancn/tools/auth");

await mkdir(targetRoot, { recursive: true });
await cp(sourceRoot, targetRoot, { recursive: true });
await mkdir(billingTargetRoot, { recursive: true });
await cp(billingSourceRoot, billingTargetRoot, { recursive: true });
await mkdir(authTargetRoot, { recursive: true });
await cp(authSourceRoot, authTargetRoot, { recursive: true });
await mkdir(updaterTargetRoot, { recursive: true });
await cp(updaterSourceRoot, updaterTargetRoot, { recursive: true });

// Bundle a licensed Persian/Arabic font for native Word-to-PDF rendering.
const fontTarget = path.join(androidRoot, "app/src/main/assets/fonts");
await mkdir(fontTarget, { recursive: true });
await cp(path.join(root, "public/fonts/NotoSansArabic.ttf"), path.join(fontTarget, "NotoSansArabic.ttf"));

const gradlePath = path.join(androidRoot, "app/build.gradle");
let gradle = await readFile(gradlePath, "utf8");
const versionCodeMatch = gradle.match(/versionCode\s+(\d+)/);
if (!versionCodeMatch) throw new Error("Android versionCode was not found in generated Gradle configuration");
if (Number(versionCodeMatch[1]) < 2) {
  gradle = gradle.replace(/versionCode\s+\d+/, "versionCode 2");
  await writeFile(gradlePath, gradle);
}
const dependencies = [
  ['com.github.cafebazaar.Poolakey:poolakey', '    implementation "com.github.cafebazaar.Poolakey:poolakey:2.3.0"'],
  ['com.github.cafebazaar:bazaarUpdater', '    implementation "com.github.cafebazaar:bazaarUpdater:1.2.1"'],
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
const language = main.endsWith(".java") ? "java" : "kotlin";

function ensurePluginImport(source, className, packageName) {
  const importLine = language === "java"
    ? `import ${packageName}.${className};`
    : `import ${packageName}.${className}`;
  if (source.split(/\r?\n/).some(line => line.trim() === importLine)) return source;
  const packagePattern = language === "java" ? /(package\s+[^;]+;)/ : /(package\s+[^\n]+)/;
  if (!packagePattern.test(source)) throw new Error("Could not safely locate the MainActivity package declaration");
  return source.replace(packagePattern, `$1\n${importLine}`);
}

function ensurePluginRegistration(source, className) {
  const statement = language === "java"
    ? "registerPlugin(" + className + ".class);"
    : "registerPlugin(" + className + "::class.java)";
  if (source.includes(statement)) return source;

  const onCreatePattern = /\bonCreate\s*\([^)]*\)\s*\{/;
  const onCreate = onCreatePattern.exec(source);
  if (onCreate) {
    const openingBrace = source.indexOf("{", onCreate.index);
    const superCallPattern = /\bsuper\.onCreate\s*\([^)]*\)\s*;?/g;
    superCallPattern.lastIndex = openingBrace + 1;
    const superCall = superCallPattern.exec(source);
    if (!superCall) throw new Error("Could not safely locate super.onCreate in MainActivity");
    return source.slice(0, superCall.index) + "        " + statement + "\n        " + source.slice(superCall.index);
  }

  const classPattern = language === "java"
    ? /(class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)/
    : /(class\s+MainActivity\s*:\s*BridgeActivity\(\)\s*\{)/;
  if (!classPattern.test(source)) throw new Error("Could not safely locate the Capacitor MainActivity class");
  const method = language === "java"
    ? "\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        " + statement + "\n        super.onCreate(savedInstanceState);\n    }\n"
    : "\n    override fun onCreate(savedInstanceState: android.os.Bundle?) {\n        " + statement + "\n        super.onCreate(savedInstanceState)\n    }\n";
  return source.replace(classPattern, "$1" + method);
}

const plugins = [
  { className: "TosanBackgroundPlugin", packageName: "ir.tusancn.tools.background" },
  { className: "TosanBazaarBillingPlugin", packageName: "ir.tusancn.tools.billing" },
  { className: "TosanAuthBrowserPlugin", packageName: "ir.tusancn.tools.auth" },
  { className: "TosanBazaarUpdaterPlugin", packageName: "ir.tusancn.tools.updater" },
];
for (const plugin of plugins) {
  // Ensure custom Capacitor plugins are imported and registered before verifying.
  // The generated MainActivity starts without these project-specific registrations.
  source = ensurePluginImport(source, plugin.className, plugin.packageName);
  source = ensurePluginRegistration(source, plugin.className);
}

for (const plugin of plugins) {
  const registration = language === "java"
    ? `registerPlugin(${plugin.className}.class);`
    : `registerPlugin(${plugin.className}::class.java)`;
  if (!source.includes(registration)) throw new Error(`Registration verification failed for ${plugin.className}`);
}

// Android does not replace Activity.getIntent() automatically for an existing singleTask Activity.
// Keep the newest OAuth deep link available to Capacitor App.getLaunchUrl() after onNewIntent.
if (!/\bonNewIntent\s*\(/.test(source)) {
  const method = language === "java"
    ? "\n    @Override\n    public void onNewIntent(android.content.Intent intent) {\n        super.onNewIntent(intent);\n        setIntent(intent);\n    }\n"
    : "\n    override fun onNewIntent(intent: android.content.Intent) {\n        super.onNewIntent(intent)\n        setIntent(intent)\n    }\n";
  const classEnd = source.lastIndexOf("}");
  if (classEnd < 0) throw new Error("Could not locate the end of MainActivity for OAuth intent handling");
  source = source.slice(0, classEnd) + method + source.slice(classEnd);
}
await writeFile(main, source);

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

// Reuse the current WebView Activity for OAuth callbacks and route the URI through onNewIntent().
const mainActivityTag = /<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>/;
const mainActivityMatch = manifest.match(mainActivityTag);
if (!mainActivityMatch) throw new Error("Capacitor MainActivity manifest entry was not found");
let mainActivityOpeningTag = mainActivityMatch[0];
for (const [attribute, value] of [["android:launchMode", "singleTask"], ["android:exported", "true"]]) {
  const attributePattern = new RegExp(attribute + '="[^"]*"');
  if (attributePattern.test(mainActivityOpeningTag)) {
    mainActivityOpeningTag = mainActivityOpeningTag.replace(attributePattern, attribute + '="' + value + '"');
  } else {
    mainActivityOpeningTag = mainActivityOpeningTag.replace(/>$/, ' ' + attribute + '="' + value + '">');
  }
}
manifest = manifest.replace(mainActivityTag, mainActivityOpeningTag);
await writeFile(manifestPath, manifest);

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

console.log("Installed Tosan WorkManager, Cafe Bazaar billing/updater and external OAuth browser bridges, registered native plugins, configured auth callbacks, and excluded only Keystore-bound secure storage from backups.");
