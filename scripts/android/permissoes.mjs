// Deixa no app Android só as permissões que o Cuidar+ usa. O componente de saúde pede muitas outras.
import fs from "node:fs";

const READ =
  "BLOOD_PRESSURE BLOOD_GLUCOSE HEART_RATE OXYGEN_SATURATION BODY_TEMPERATURE WEIGHT STEPS SLEEP".split(
    " ",
  );
const WRITE =
  "BLOOD_PRESSURE BLOOD_GLUCOSE HEART_RATE OXYGEN_SATURATION BODY_TEMPERATURE WEIGHT".split(" ");
const keep = new Set([...READ.map((x) => `READ_${x}`), ...WRITE.map((x) => `WRITE_${x}`)]);
const P = "android.permission.";

const plugin = fs.readFileSync(
  "node_modules/@capgo/capacitor-health/android/src/main/AndroidManifest.xml",
  "utf8",
);
const all = [...plugin.matchAll(/android\.permission\.health\.(\w+)/g)].map((m) => m[1]);
const missing = [...keep].filter((x) => !all.includes(x));
if (missing.length) throw new Error(`O componente não tem mais: ${missing.join(", ")}`);

const lines = [
  ...all
    .filter((x) => !keep.has(x))
    .map((x) => `    <uses-permission android:name="${P}health.${x}" tools:node="remove" />`),
  // Já usadas pelo site: local (SOS e "onde estou"). O microfone vem do componente de voz.
  `    <uses-permission android:name="${P}ACCESS_COARSE_LOCATION" />`,
  `    <uses-permission android:name="${P}ACCESS_FINE_LOCATION" />`,
];
const file = "android/app/src/main/AndroidManifest.xml";
const xml = fs
  .readFileSync(file, "utf8")
  .replace("<manifest ", '<manifest xmlns:tools="http://schemas.android.com/tools" ')
  .replace("</manifest>", `${lines.join("\n")}\n</manifest>`);
fs.writeFileSync(file, xml);
console.log(`Permissões de saúde: ${keep.size} mantidas, ${all.length - keep.size} retiradas.`);
