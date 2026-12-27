// Cuidar junto: quem aceitou um convite usa o cadastro de outra conta com o próprio e-mail.
// Qual cadastro está aberto fica guardado neste celular; quem libera o acesso é o banco
// (care_links + can_access). Sem nada guardado, a pessoa está no cadastro dela.

const KEY = "cuidar-conta";
const INVITE = "cuidar-convite";

export type SharedAccount = {
  /** Conta logada que escolheu (outra pessoa que entre neste celular não herda). */
  me: string;
  /** Conta dona do cadastro aberto. */
  owner: string;
  name: string;
};

const ls = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function sharedAccount(): SharedAccount | null {
  try {
    const v = JSON.parse(ls()?.getItem(KEY) ?? "null") as Partial<SharedAccount> | null;
    return v?.me && v.owner && v.me !== v.owner
      ? { me: v.me, owner: v.owner, name: v.name || "sua família" }
      : null;
  } catch {
    return null;
  }
}
export function setSharedAccount(v: SharedAccount | null) {
  if (v) ls()?.setItem(KEY, JSON.stringify(v));
  else ls()?.removeItem(KEY);
}

/** Estas são sempre de quem está com o celular na mão (o SOS chama os contatos dela). */
const OWN_TABLES = new Set(["emergency_contacts"]);

/** De qual conta ler e gravar. `me` = conta logada. */
export function ownerFor(table: string, me: string): string {
  const s = sharedAccount();
  return s && s.me === me && !OWN_TABLES.has(table) ? s.owner : me;
}

/** Código como a pessoa digita ou cola (com espaço, traço, minúscula ou o link inteiro). */
export function cleanCode(v: string): string {
  const link = /[?&]convite=([^&#\s]+)/i.exec(v);
  const c = (link?.[1] ?? v).toUpperCase().replace(/[^0-9A-Z]/g, "");
  return /^[0-9A-F]{10}$/.test(c) ? c : "";
}

/** Abriu pelo link do convite: guarda o código até entrar na conta e limpa o endereço. */
export function captureInvite(loc: Pick<Location, "href"> | undefined = globalThis.location) {
  if (!loc?.href?.includes("convite=")) return;
  const code = cleanCode(loc.href);
  if (code) ls()?.setItem(INVITE, code);
  const u = new URL(loc.href);
  u.searchParams.delete("convite");
  globalThis.history?.replaceState?.(null, "", u.pathname + u.search + u.hash);
}
export const pendingInvite = () => ls()?.getItem(INVITE) || null;
export const clearInvite = () => ls()?.removeItem(INVITE);
