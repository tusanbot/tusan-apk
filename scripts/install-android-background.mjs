import { cp, mkdir, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const nativeRoot = path.join(root, "native/android");
const androidRoot = path.join(root, "android");
const sourceRoot = path.join(nativeRoot, "app/src/main/java/ir/tusancn/tools/background");
const targetRoot = path.join(androidRoot, "app/src/main/java/ir/tusancn/tools/background");

await mkdir(targetRoot, { recursive: true });
await cp(sourceRoot, targetRoot, { recursive: true });

const gradlePath = path.join(androidRoot, "app/build.gradle");
let gradle = await readFile(gradlePath, "utf8");
const dependency = '    implementation "androidx.work:work-runtime:2.10.1"';
if (!gradle.includes("androidx.work:work-runtime")) {
  const marker = /dependencies\\s*\\{/;
  if (!marker.test(gradle)) throw new Error("Could not locate app Gradle dependencies block");
  gradle = gradle.replace(marker, (match) => match + "\\n" + dependency);
  await writeFile(gradlePath, gradle);
}

const javaRoot = path.join(androidRoot, "app/src/main/java");
async function findMainActivity(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { const found = await findMainActivity(full); if (found) return found; }
    else if (/^MainActivity\\.(java|kt)$/.test(entry.name)) return full;
  }
  return null;
}
const main = await findMainActivity(javaRoot);
if (!main) throw new Error("Capacitor MainActivity source was not found");
let source = await readFile(main, "utf8");
if (main.endsWith(".java")) {
  if (!source.includes("TosanBackgroundPlugin")) {
    source = source.replace(/(package [^;]+;)/, '$1\\n\\nimport ir.tusancn.tools.background.TosanBackgroundPlugin;');
    source = source.replace(/(class MainActivity extends BridgeActivity\\s*\\{)/, '$1\\n    @Override\\n    public void onCreate(android.os.Bundle savedInstanceState) {\\n        registerPlugin(TosanBackgroundPlugin.class);\\n        super.onCreate(savedInstanceState);\\n    }');
    await writeFile(main, source);
  }
} else {
  if (!source.includes("TosanBackgroundPlugin")) {
    source = source.replace(/(package [^\\n]+)/, '$1\\n\\nimport ir.tusancn.tools.background.TosanBackgroundPlugin');
    source = source.replace(/(class MainActivity : BridgeActivity\\(\\) \\{)/, '$1\\n    override fun onCreate(savedInstanceState: android.os.Bundle?) {\\n        registerPlugin(TosanBackgroundPlugin::class.java)\\n        super.onCreate(savedInstanceState)\\n    }');
    await writeFile(main, source);
  }
}
console.log("Installed Tosan WorkManager plugin sources and registered the Capacitor bridge.");
