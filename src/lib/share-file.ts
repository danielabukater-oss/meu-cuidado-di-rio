// Enviar ou baixar um arquivo gerado no celular (PDF ou Excel). Custo zero.
import { hasNative, shareNative } from "@/lib/native-app";
import { whatsappLink } from "@/lib/phone-links";

export const MIME = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

export function downloadBytes(bytes: Uint8Array, name: string, mime: string) {
  if (hasNative("Share")) return void shareNative(bytes, name).catch(() => undefined);
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

type Nav = Navigator & {
  share?: (d: ShareData) => Promise<void>;
  canShare?: (d: ShareData) => boolean;
};

/** PDF pronto esperando um toque (o celular só abre a lista de compartilhar logo após um toque). */
let pending: File | null = null;

async function shareOnlyFile(file: File): Promise<"shared" | "cancelled" | "tap"> {
  try {
    // Só o arquivo, sem texto: com texto junto o WhatsApp manda só a mensagem e larga o PDF.
    await (navigator as Nav).share?.({ files: [file] });
    pending = null;
    return "shared";
  } catch (e) {
    const n = (e as Error)?.name;
    if (n === "AbortError") return "cancelled";
    // Demorou para gerar o arquivo e o celular pediu um novo toque.
    pending = file;
    return "tap";
  }
}

/**
 * Envia pelo WhatsApp: no celular abre a lista de compartilhar já com o PDF anexado
 * (a pessoa escolhe o WhatsApp e a conversa). Onde o celular não deixa mandar arquivo,
 * baixa o PDF e abre o WhatsApp com o resumo em texto para anexar.
 * "tap" = o arquivo está pronto, mas precisa de mais um toque (use sharePending).
 */
export async function shareToWhatsApp(
  bytes: Uint8Array,
  name: string,
  mime: string,
  text: string,
): Promise<"shared" | "cancelled" | "fallback" | "tap"> {
  if (hasNative("Share")) return shareNative(bytes, name);
  let file: File | null = null;
  try {
    file = new File([bytes as BlobPart], name, { type: mime });
  } catch {
    file = null;
  }
  const nav = navigator as Nav;
  if (file && typeof nav.share === "function" && nav.canShare?.({ files: [file] }))
    return shareOnlyFile(file);
  downloadBytes(bytes, name, mime);
  window.open(
    whatsappLink(null, `${text}\n\n(O arquivo ${name} foi baixado no celular: anexe na conversa.)`),
    "_blank",
  );
  return "fallback";
}

/** Segundo toque: envia o PDF que ficou pronto. */
export async function sharePending(): Promise<"shared" | "cancelled" | "tap" | "none"> {
  return pending ? shareOnlyFile(pending) : "none";
}

/**
 * Envia o arquivo pela lista de compartilhar do celular (e-mail, WhatsApp, etc.), para a
 * pessoa escolher para quem mandar (ex.: o médico). Onde não dá, baixa o arquivo e abre o
 * e-mail com o texto pronto.
 */
export async function shareFile(
  bytes: Uint8Array,
  name: string,
  mime: string,
  subject: string,
  text: string,
): Promise<"shared" | "cancelled" | "fallback"> {
  if (hasNative("Share")) return shareNative(bytes, name, subject);
  try {
    const file = new File([bytes as BlobPart], name, { type: mime });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], text, title: subject });
      return "shared";
    }
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return "cancelled";
  }
  downloadBytes(bytes, name, mime);
  window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    `${text}\n\n(O arquivo ${name} foi baixado no celular: anexe no e-mail.)`,
  )}`;
  return "fallback";
}
