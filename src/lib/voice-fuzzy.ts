// Aproxima palavra falada errado ou ouvida errado ("remedo", "consuta", "cabessa") da palavra certa.
// Só som parecido e começo igual; palavra curta não muda. Funções puras.

/** Como a palavra soa em português (recebe texto já sem acento). */
export function sound(w: string): string {
  return w
    .replace(/ph/g, "f")
    .replace(/ch/g, "x")
    .replace(/lh/g, "li")
    .replace(/nh/g, "ni")
    .replace(/sc(?=[ei])/g, "s")
    .replace(/ss/g, "s")
    .replace(/qu(?=[ei])|q/g, "k")
    .replace(/c(?=[ei])/g, "s")
    .replace(/c/g, "k")
    .replace(/z/g, "s")
    .replace(/g(?=[ei])/g, "j")
    .replace(/w/g, "v")
    .replace(/y/g, "i")
    .replace(/h/g, "")
    .replace(/ou/g, "o")
    .replace(/(.)\1+/g, "$1")
    .replace(/l$/, "u")
    .replace(/m$/, "n")
    .replace(/s$/, "");
}

export function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (cur[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** Palavra do vocabulário que soa quase igual, ou undefined. */
export function closest(word: string, vocab: readonly string[]): string | undefined {
  if (word.length < 5 || vocab.includes(word)) return undefined;
  const s = sound(word);
  let best: string | undefined;
  let bestD = 99;
  for (const v of vocab) {
    if (v.length < 5) continue;
    const sv = sound(v);
    if (sv[0] !== s[0]) continue;
    const d = distance(s, sv);
    const max = Math.min(s.length, sv.length) >= 9 ? 2 : 1;
    if (d <= max && d < bestD) {
      best = v;
      bestD = d;
    }
  }
  return best;
}

/** Troca só as palavras que não estão no vocabulário por uma parecida dele. */
export function correctWords(text: string, vocab: readonly string[]): string {
  return text
    .split(" ")
    .map((w) => closest(w, vocab) ?? w)
    .join(" ");
}
