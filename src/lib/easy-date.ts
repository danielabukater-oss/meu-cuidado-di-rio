// Data escrita com o teclado de números. Funções puras (src/test/easy-date.test.ts).
// Fora daqui a data é sempre "AAAA-MM-DD"; na tela, "DD/MM/AAAA".

/** Para que lado a data costuma ser: ajuda a completar o ano. */
export type DateSide = "past" | "future" | "any";

const p2 = (n: number) => String(n).padStart(2, "0");
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const toBr = (iso: string) => (ISO.test(iso) ? iso.split("-").reverse().join("/") : "");

function make(d: number, m: number, y: number): string | null {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  if (d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  return `${y}-${p2(m)}-${p2(d)}`;
}

/** Põe as barras sozinho: "05032024" → "05/03/2024"; "5/3" → "05/03". */
export function maskDate(text: string): string {
  if (ISO.test(text.trim())) return toBr(text.trim());
  const parts = text.split(/[/.\- ]+/);
  const digits = parts
    .map((x, i) => {
      const n = x.replace(/\D/g, "");
      return i < 2 && i < parts.length - 1 && n.length === 1 ? `0${n}` : n;
    })
    .join("")
    .slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join("/");
}

/** Data inteira, com o ano de 4 números. */
export function fullDate(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  return m ? make(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/** Ao sair do campo: aceita só dia e mês ("05/03") ou ano curto ("05/03/24"). */
export function finishDate(text: string, side: DateSide, today: string): string | null {
  const full = fullDate(text);
  if (full) return full;
  const m = /^(\d{2})\/(\d{1,2})(?:\/(\d{2}))?$/.exec(text);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(today.slice(0, 4));
  if (m[3]) {
    const yy = 2000 + Number(m[3]);
    const iso = make(d, mo, yy);
    // "85" é 1985: ano curto nunca fica muito à frente.
    return side === "past" ? (iso && iso <= today ? iso : make(d, mo, yy - 100)) : iso;
  }
  const opts = [y - 1, y, y + 1].map((k) => make(d, mo, k)).filter((x): x is string => !!x);
  if (side === "past") return opts.filter((x) => x <= today).pop() ?? null;
  if (side === "future") return opts.find((x) => x >= today) ?? null;
  const far = (x: string) => Math.abs(Date.parse(x) - Date.parse(today));
  return opts.sort((a, b) => far(a) - far(b))[0] ?? null;
}

export function plusDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type Quick = { label: string; day: string };
/** Atalhos de um toque. */
export const quickPast = (today: string): Quick[] => [
  { label: "Hoje", day: today },
  { label: "Ontem", day: plusDays(today, -1) },
];
export const quickFuture = (today: string): Quick[] => [
  { label: "Hoje", day: today },
  { label: "Amanhã", day: plusDays(today, 1) },
  { label: "Em 7 dias", day: plusDays(today, 7) },
];

/** Idade em palavras: "9 meses", "3 anos". Vazio se for antes do nascimento. */
export function ageText(birth: string, day: string): string {
  if (day < birth) return "";
  const [y1, m1, d1] = birth.split("-").map(Number) as [number, number, number];
  const [y2, m2, d2] = day.split("-").map(Number) as [number, number, number];
  const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  if (months < 1) {
    const n = Math.round((Date.parse(day) - Date.parse(birth)) / 86400000);
    return n === 0 ? "ao nascer" : n === 1 ? "1 dia" : `${n} dias`;
  }
  if (months < 24) return months === 1 ? "1 mês" : `${months} meses`;
  return `${Math.floor(months / 12)} anos`;
}
