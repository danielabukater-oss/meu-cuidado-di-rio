// Ícone e tela de abertura do app Android com a logo do Cuidar+ (o Capacitor põe os dele).
import fs from "node:fs";
import path from "node:path";

const RES = "android/app/src/main/res";
for (const d of fs.readdirSync(RES))
  for (const f of fs.readdirSync(path.join(RES, d)))
    if (/^(ic_launcher(_round|_foreground|_background)?|splash)\.(png|xml)$/.test(f))
      fs.rmSync(path.join(RES, d, f));
const grava = (f, texto) => {
  fs.mkdirSync(path.dirname(path.join(RES, f)), { recursive: true });
  fs.writeFileSync(path.join(RES, f), `<?xml version="1.0" encoding="utf-8"?>\n${texto}\n`);
};
const NS = 'xmlns:android="http://schemas.android.com/apk/res/android"';
fs.mkdirSync(path.join(RES, "drawable-nodpi"), { recursive: true });
fs.copyFileSync("public/icon-512-v2.png", path.join(RES, "drawable-nodpi/logo_cuidar.png"));
grava("values/icone_cor.xml", '<resources><color name="icone_fundo">#1B62D6</color></resources>');
// O Android corta as bordas do ícone: a logo ocupa só a parte sempre visível.
grava(
  "drawable/icone_frente.xml",
  `<inset ${NS} android:drawable="@drawable/logo_cuidar" android:inset="16.7%" />`,
);
for (const n of ["ic_launcher", "ic_launcher_round"])
  grava(
    `mipmap-anydpi-v26/${n}.xml`,
    `<adaptive-icon ${NS}>
    <background android:drawable="@color/icone_fundo" />
    <foreground android:drawable="@drawable/icone_frente" />
</adaptive-icon>`,
  );
grava(
  "drawable/splash.xml",
  `<layer-list ${NS}>
    <item android:drawable="@android:color/white" />
    <item android:width="120dp" android:height="120dp" android:gravity="center" android:drawable="@drawable/logo_cuidar" />
</layer-list>`,
);
console.log("Ícone e abertura com a logo do Cuidar+.");
