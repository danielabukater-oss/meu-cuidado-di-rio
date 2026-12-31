// Aviso cifrado para o celular (Web Push: RFC 8291, 8188 e 8292), só com o WebCrypto.
// Usado pela função "avisos" do Supabase. O serviço do Google ou da Apple entrega sem conseguir ler.
type Bytes = Uint8Array<ArrayBuffer>;
const enc = (s: string): Bytes => new TextEncoder().encode(s) as Bytes;

export function b64uDecode(s: string): Bytes {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0)) as Bytes;
}
export function b64u(b: Uint8Array | ArrayBuffer): string {
  let s = "";
  for (const x of b instanceof Uint8Array ? b : new Uint8Array(b)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function join(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out as Bytes;
}
async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, len: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, len * 8),
  ) as Bytes;
}

export type PushTarget = { endpoint: string; p256dh: string; auth: string };
const EC = { name: "ECDH", namedCurve: "P-256" } as const;

/** `fixed` só existe para o teste com o exemplo oficial da norma. */
export async function encryptPush(
  text: string,
  to: Pick<PushTarget, "p256dh" | "auth">,
  fixed?: { salt: Bytes; keys: CryptoKeyPair },
): Promise<Bytes> {
  const theirs = b64uDecode(to.p256dh);
  const pub = await crypto.subtle.importKey("raw", theirs, EC, false, []);
  const keys =
    fixed?.keys ?? ((await crypto.subtle.generateKey(EC, true, ["deriveBits"])) as CryptoKeyPair);
  const ours = new Uint8Array(await crypto.subtle.exportKey("raw", keys.publicKey)) as Bytes;
  const salt = fixed?.salt ?? (crypto.getRandomValues(new Uint8Array(16)) as Bytes);
  const secret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: "ECDH", public: pub }, keys.privateKey, 256),
  ) as Bytes;
  const ikm = await hkdf(
    b64uDecode(to.auth),
    secret,
    join(enc("WebPush: info\0"), theirs, ours),
    32,
  );
  const cek = await hkdf(salt, ikm, enc("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc("Content-Encoding: nonce\0"), 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const body = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce },
    aes,
    join(enc(text), new Uint8Array([2])),
  );
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(body));
}

export type Vapid = { publicKey: string; privateJwk: JsonWebKey };
export async function newVapid(): Promise<Vapid> {
  const k = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  return {
    publicKey: b64u(await crypto.subtle.exportKey("raw", k.publicKey)),
    privateJwk: await crypto.subtle.exportKey("jwk", k.privateKey),
  };
}
/** Assinatura que prova ao Google e à Apple que o aviso é do Cuidar+. */
export async function vapidHeader(endpoint: string, v: Vapid, sub: string, nowMs = Date.now()) {
  const part = (o: unknown) => b64u(enc(JSON.stringify(o)));
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin,
    exp: Math.floor(nowMs / 1000) + 12 * 3600,
    sub,
  })}`;
  const key = await crypto.subtle.importKey(
    "jwk",
    v.privateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc(head));
  return `vapid t=${head}.${b64u(sig)}, k=${v.publicKey}`;
}

/** Só os serviços de aviso dos navegadores: o servidor não abre outro endereço. */
export function pushHostOk(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return (
      u.protocol === "https:" &&
      !u.port &&
      !u.username &&
      (u.hostname === "fcm.googleapis.com" ||
        /\.(push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname))
    );
  } catch {
    return false;
  }
}
export function targetOk(t: PushTarget): boolean {
  try {
    return (
      t.endpoint.length < 2000 &&
      pushHostOk(t.endpoint) &&
      b64uDecode(t.p256dh).length === 65 &&
      b64uDecode(t.auth).length === 16
    );
  } catch {
    return false;
  }
}
