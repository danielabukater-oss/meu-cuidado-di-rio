// A frase dita em "Pedir por voz" segue para o assistente da tela certa, para a pessoa não
// precisar repetir. Vale por poucos segundos e só uma vez. Fica só na memória.
let pending: { text: string; at: number } | null = null;

export function setPendingSpeech(text: string) {
  pending = { text, at: Date.now() };
}
export function takePendingSpeech(): string | null {
  const p = pending;
  pending = null;
  return p && Date.now() - p.at < 15000 ? p.text : null;
}
