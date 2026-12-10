// Enviar ou baixar um arquivo gerado no celular (PDF ou Excel). Custo zero.
import { whatsappLink } from "@/lib/phone-links";

export const MIME = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

export function downloadBytes(bytes: Uint8Array, name: string, mime: string) {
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

/**
 * Envia pelo WhatsApp: no celular abre a lista de compartilhar já com o arquivo
 * (a pessoa escolhe o WhatsApp). Onde não dá para mandar arquivo, baixa o arquivo
 * e abre o WhatsApp com o resumo em texto. Devolve o que aconteceu.
 */
export async function shareToWhatsApp(
  bytes: Uint8Array,
  name: string,
  mime: string,
  text: string,
): Promise<"shared" | "cancelled" | "fallback"> {
  try {
    const file = new File([bytes as BlobPart], name, { type: mime });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], text, title: name });
      return "shared";
    }
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return "cancelled";
  }
  downloadBytes(bytes, name, mime);
  window.open(
    whatsappLink(null, `${text}\n\n(O arquivo ${name} foi baixado no celular: anexe na conversa.)`),
    "_blank",
  );
  return "fallback";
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
