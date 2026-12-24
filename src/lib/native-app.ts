// O que muda dentro do app baixado (Android/iPhone): ali o navegador embutido não tem microfone,
// não lê em voz alta e não baixa arquivos. Aqui o Cuidar+ usa os recursos do próprio celular.
// No site nada disto é carregado.

import { Capacitor } from "@capacitor/core";
import type { Recognition } from "@/lib/speech-session";

export function hasNative(plugin: string): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(plugin);
  } catch {
    return false;
  }
}

/** Abre a lista de enviar do celular (WhatsApp, e-mail, salvar) com o arquivo pronto. */
export async function shareNative(
  data: Uint8Array | string,
  name: string,
  title?: string,
): Promise<"shared" | "cancelled"> {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const { Share } = await import("@capacitor/share");
  const { uri } = await Filesystem.writeFile({
    path: name.replace(/[/\\:*?"<>|]/g, "-"),
    data: btoa(bin),
    directory: Directory.Cache,
  });
  try {
    await Share.share({ files: [uri], ...(title ? { title } : {}) });
    return "shared";
  } catch (e) {
    if (/cancel/i.test(String((e as Error)?.message))) return "cancelled";
    throw e;
  }
}

/** Microfone do celular com o mesmo jeito do microfone do navegador (ver speech-session.ts). */
export class NativeRecognition implements Recognition {
  lang = "pt-BR";
  interimResults = true;
  continuous = false;
  maxAlternatives = 4;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onend: Recognition["onend"] = null;
  onspeechstart: (() => void) | null = null;
  private off: (() => void)[] = [];
  private over = false;

  start() {
    void this.listen().catch((e) => this.end(String((e as Error)?.message ?? e)));
  }
  stop() {
    void import("@capacitor-community/speech-recognition").then(
      (m) => void m.SpeechRecognition.stop().catch(() => undefined),
    );
  }
  abort() {
    if (this.over) return;
    this.over = true;
    this.off.forEach((f) => f());
    this.stop();
  }

  private end(error?: string) {
    if (this.over) return;
    this.over = true;
    this.off.forEach((f) => f());
    if (error)
      this.onerror?.({
        error: /permission/i.test(error)
          ? "not-allowed"
          : /network|server/i.test(error)
            ? "network"
            : "no-speech",
      });
    this.onend?.();
  }

  private async listen() {
    const { SpeechRecognition: S } = await import("@capacitor-community/speech-recognition");
    let p = await S.checkPermissions();
    if (p.speechRecognition !== "granted") p = await S.requestPermissions();
    if (p.speechRecognition !== "granted") throw new Error("Missing permission");
    if (this.over) return;
    const text = await S.addListener("partialResults", ({ matches }) => {
      if (this.over || !matches?.length) return;
      const all = matches.map((transcript) => ({ transcript }));
      this.onresult?.({ results: [Object.assign(all, { isFinal: true })] });
    });
    const state = await S.addListener("listeningState", ({ status }) => {
      if (status === "started") this.onspeechstart?.();
      // O texto final chega logo depois de a pessoa parar.
      else setTimeout(() => this.end(), 700);
    });
    this.off = [() => void text.remove(), () => void state.remove()];
    if (this.over) return this.off.forEach((f) => f());
    await S.start({
      language: this.lang,
      maxResults: this.maxAlternatives,
      partialResults: true,
      popup: false,
    });
  }
}

/** Lê em voz alta com a voz do celular. Termina quando acaba de falar. */
export async function speakNative(text: string) {
  const { TextToSpeech } = await import("@capacitor-community/text-to-speech");
  await TextToSpeech.speak({ text, lang: "pt-BR", rate: 0.9 }).catch(() => undefined);
}
export function stopSpeakNative() {
  void import("@capacitor-community/text-to-speech").then(
    (m) => void m.TextToSpeech.stop().catch(() => undefined),
  );
}
