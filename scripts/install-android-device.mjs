import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const androidRoot = path.join(root, "android");
const sourceRoot = path.join(root, "native/android/app/src/main/java/ir/tusancn/tools/device");
const targetRoot = path.join(androidRoot, "app/src/main/java/ir/tusancn/tools/device");

await mkdir(targetRoot, { recursive: true });
await cp(sourceRoot, targetRoot, { recursive: true });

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
if (!source.includes("TosanDeviceIdentityPlugin")) {
  if (main.endsWith(".java")) {
    source = source.replace(/(package [^;]+;)/, '$1\nimport ir.tusancn.tools.device.TosanDeviceIdentityPlugin;');
    if (source.includes("registerPlugin(TosanBackgroundPlugin.class);")) {
      source = source.replace("registerPlugin(TosanBackgroundPlugin.class);",
        "registerPlugin(TosanBackgroundPlugin.class);\n        registerPlugin(TosanDeviceIdentityPlugin.class);");
    } else {
      source = source.replace(/(class MainActivity extends BridgeActivity\s*\{)/,
        '$1\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        registerPlugin(TosanDeviceIdentityPlugin.class);\n        super.onCreate(savedInstanceState);\n    }');
    }
  } else {
    source = source.replace(/(package [^\n]+)/, '$1\nimport ir.tusancn.tools.device.TosanDeviceIdentityPlugin');
    if (source.includes("registerPlugin(TosanBackgroundPlugin::class.java)")) {
      source = source.replace("registerPlugin(TosanBackgroundPlugin::class.java)",
        "registerPlugin(TosanBackgroundPlugin::class.java)\n        registerPlugin(TosanDeviceIdentityPlugin::class.java)");
    } else {
      source = source.replace(/(class MainActivity : BridgeActivity\(\)\s*\{)/,
        '$1\n    override fun onCreate(savedInstanceState: android.os.Bundle?) {\n        registerPlugin(TosanDeviceIdentityPlugin::class.java)\n        super.onCreate(savedInstanceState)\n    }');
    }
  }
  await writeFile(main, source);
}
console.log("Installed the native Tosan device identity bridge.");
