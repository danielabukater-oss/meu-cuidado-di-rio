// Põe os widgets no projeto Android gerado pelo Capacitor (a pasta android/ não fica no repositório).
import fs from "node:fs";
import path from "node:path";

const DE = "scripts/android/widgets";
const APP = "android/app/src/main";
const java = path.join(APP, "java/br/com/cuidarmais/app");
if (!fs.existsSync(path.join(java, "MainActivity.java")))
  throw new Error("O Capacitor mudou o lugar do MainActivity");
fs.cpSync(path.join(DE, "java"), java, { recursive: true });
fs.cpSync(path.join(DE, "res"), path.join(APP, "res"), { recursive: true });

// Prévia na lista de widgets: a logo do Cuidar+.
fs.mkdirSync(path.join(APP, "res/drawable-nodpi"), { recursive: true });
fs.copyFileSync("public/icon-192-v2.png", path.join(APP, "res/drawable-nodpi/w_previa.png"));

const NOMES = ["Remedios", "Familia", "Proximas", "Anotar", "Semana"];
const itens = NOMES.map((n) => {
  const k = n.toLowerCase();
  return `        <receiver android:name=".Widgets$${n}" android:exported="false" android:label="@string/w_${k}_nome">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_UPDATE" /></intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/w_${k}" />
        </receiver>`;
}).concat(`        <receiver android:name=".WidgetsPlugin$Colocado" android:exported="false" />
        <service android:name=".Busca" android:exported="false" android:permission="android.permission.BIND_JOB_SERVICE" />
        <activity android:name=".EscolherPessoa" android:exported="true" android:label="Widget do Cuidar+"
            android:excludeFromRecents="true" android:taskAffinity=""
            android:theme="@android:style/Theme.DeviceDefault.Light.NoActionBar">
            <intent-filter><action android:name="android.appwidget.action.APPWIDGET_CONFIGURE" /></intent-filter>
        </activity>`);
const file = path.join(APP, "AndroidManifest.xml");
const xml = fs.readFileSync(file, "utf8");
if (!xml.includes("</application>")) throw new Error("Manifesto sem </application>");
// Sem ela o Android fecha o app ao agendar a conferência que depende de internet.
const REDE = '    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />';
fs.writeFileSync(
  file,
  xml
    .replace("</application>", () => `${itens.join("\n")}\n    </application>`)
    .replace("</manifest>", () => `${REDE}\n</manifest>`),
);
console.log(`Widgets no app: ${NOMES.join(", ")}.`);
