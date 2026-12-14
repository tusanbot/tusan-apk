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
    } else if (/^MainActivity\.(java|kt)$/.test(entry.name)) {
      return full;
    }
  }
  return null;
}

function addImport(source, language) {
  const importLine = language === "java"
    ? "import ir.tusancn.tools.device.TosanDeviceIdentityPlugin;"
    : "import ir.tusancn.tools.device.TosanDeviceIdentityPlugin";
  if (source.split(/\r?\n/).some(line => line.trim() === importLine)) return source;

  const packagePattern = language === "java" ? /(package\s+[^;]+;)/ : /(package\s+[^\n]+)/;
  if (!packagePattern.test(source)) {
    throw new Error("Could not safely locate the MainActivity package declaration");
  }
  return source.replace(packagePattern, `$1\n${importLine}`);
}

function registerPluginInMainActivity(source, language) {
  const statement = language === "java"
    ? "registerPlugin(TosanDeviceIdentityPlugin.class);"
    : "registerPlugin(TosanDeviceIdentityPlugin::class.java)";
  if (source.includes(statement)) return source;

  const onCreatePattern = /\bonCreate\s*\([^)]*\)\s*\{/;
  const onCreate = onCreatePattern.exec(source);
  if (onCreate) {
    const openingBrace = source.indexOf("{", onCreate.index);
    return source.slice(0, openingBrace + 1) + `\n        ${statement}` + source.slice(openingBrace + 1);
  }

  const classPattern = language === "java"
    ? /(class\s+MainActivity\s+extends\s+BridgeActivity\s*\{)/
    : /(class\s+MainActivity\s*:\s*BridgeActivity\(\)\s*\{)/;
  if (!classPattern.test(source)) {
    throw new Error("Could not safely locate the Capacitor MainActivity class");
  }

  const method = language === "java"
    ? `\n    @Override\n    public void onCreate(android.os.Bundle savedInstanceState) {\n        ${statement}\n        super.onCreate(savedInstanceState);\n    }\n`
    : `\n    override fun onCreate(savedInstanceState: android.os.Bundle?) {\n        ${statement}\n        super.onCreate(savedInstanceState)\n    }\n`;
  return source.replace(classPattern, `$1${method}`);
}

const main = await findMainActivity(path.join(androidRoot, "app/src/main/java"));
if (!main) throw new Error("Capacitor MainActivity source was not found");

const language = main.endsWith(".java") ? "java" : "kotlin";
let source = await readFile(main, "utf8");
source = addImport(source, language);
source = registerPluginInMainActivity(source, language);

const registration = language === "java"
  ? "registerPlugin(TosanDeviceIdentityPlugin.class);"
  : "registerPlugin(TosanDeviceIdentityPlugin::class.java)";
if (!source.includes(registration)) {
  throw new Error("Device identity plugin registration could not be verified");
}

await writeFile(main, source);
console.log("Installed and verified the native Tosan device identity bridge.");
