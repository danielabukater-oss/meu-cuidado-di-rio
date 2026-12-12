/**
 * Celular vindo da agenda do celular → só números com DDD (10 ou 11 dígitos).
 * Tira +55, zeros e símbolos: "+55 (15) 99876-5432" → "15998765432".
 * Número sem DDD (só 8 ou 9 dígitos) → null (a pessoa confere).
 */
export function phoneFromContact(raw: string): string | null {
  let d = raw.replace(/\D/g, "").replace(/^0+/, "");
  if (d.startsWith("55") && d.length >= 12) d = d.slice(2);
  if (d.length > 11) d = d.slice(-11);
  return d.length === 10 || d.length === 11 ? d : null;
}
