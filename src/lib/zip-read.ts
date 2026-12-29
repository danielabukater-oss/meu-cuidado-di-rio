// Lê só os arquivos que interessam de dentro de um .zip, no próprio celular. A cópia do Samsung
// Health tem milhares de arquivos: olha a lista do fim do .zip e abre apenas os escolhidos.

export class ZipError extends Error {}
export type ZipFile = { name: string; text: () => Promise<string> };

const MAX_ONE = 80 * 1024 * 1024;

export async function readZip(file: Blob, want: (baseName: string) => boolean): Promise<ZipFile[]> {
  const view = async (a: number, b: number) =>
    new DataView(await file.slice(Math.max(0, a), b).arrayBuffer());
  // O fim da lista fica nos últimos 64 KB.
  const from = Math.max(0, file.size - 65557);
  const tail = await view(from, file.size);
  let end = -1;
  for (let i = tail.byteLength - 22; i >= 0 && end < 0; i--)
    if (tail.getUint32(i, true) === 0x06054b50) end = i;
  if (end < 0) throw new ZipError("não é zip");
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  if (start === 0xffffffff || start + size > file.size) throw new ZipError("zip grande demais");
  const dir = await view(start, start + size);
  const out: ZipFile[] = [];
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50;) {
    const flags = dir.getUint16(p + 8, true);
    const method = dir.getUint16(p + 10, true);
    const packed = dir.getUint32(p + 20, true);
    const full = dir.getUint32(p + 24, true);
    const nameLen = dir.getUint16(p + 28, true);
    const skip = dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    const at = dir.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLen));
    p += 46 + nameLen + skip;
    const base = name.split("/").pop() ?? "";
    if (!want(base)) continue;
    if (flags & 1) throw new ZipError("senha");
    if (full > MAX_ONE) throw new ZipError("zip grande demais");
    out.push({
      name: base,
      text: async () => {
        const head = await view(at, at + 30);
        const data = at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        const raw = file.slice(data, data + packed);
        if (method === 0) return raw.text();
        if (method !== 8) throw new ZipError("formato do zip");
        const open = raw.stream().pipeThrough(new DecompressionStream("deflate-raw"));
        return new Response(open).text();
      },
    });
  }
  return out;
}
