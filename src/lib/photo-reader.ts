// Lê a foto da caixa do remédio no próprio celular (OCR em português, tesseract.js, grátis).
// A foto não é enviada nem guardada: some da memória quando a leitura termina.
import { findDose, parseBox, type BoxInfo, type BoxLine } from "@/lib/med-box";

/**
 * Diminui a foto, gira se preciso e deixa a letra escura no fundo claro. Usa a cor mais fraca de
 * cada ponto: letra amarela, vermelha ou azul fica escura. `invert`: letra branca em faixa colorida.
 */
type Tone = "fraca" | "cinza" | "inversa";
async function prepare(file: Blob, turn: number, tone: Tone): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, 1800 / Math.max(img.width, img.height));
  const w = Math.round(img.width * k);
  const h = Math.round(img.height * k);
  const c = document.createElement("canvas");
  const side = turn % 180 !== 0;
  c.width = side ? h : w;
  c.height = side ? w : h;
  const x = c.getContext("2d");
  if (!x) throw new Error("canvas");
  if (tone === "cinza") x.filter = "grayscale(1) contrast(1.3)";
  x.translate(c.width / 2, c.height / 2);
  x.rotate((turn * Math.PI) / 180);
  x.drawImage(img, -w / 2, -h / 2, w, h);
  img.close();
  if (tone === "cinza") return c;
  const px = x.getImageData(0, 0, c.width, c.height);
  const d = px.data;
  for (let i = 0; i < d.length; i += 4) {
    const m = Math.min(d[i] ?? 0, d[i + 1] ?? 0, d[i + 2] ?? 0);
    d[i] = d[i + 1] = d[i + 2] = tone === "inversa" ? 255 - m : m;
  }
  x.putImageData(px, 0, 0);
  return c;
}

const score = (i: BoxInfo) =>
  (i.ingredient ? 3 : 0) + (i.dosage ? 2 : 0) + (i.name ? 1 : 0) + (i.stock ? 1 : 0);

export async function readMedBox(
  file: Blob,
  onProgress: (msg: string, pct?: number) => void,
): Promise<BoxInfo> {
  const { createWorker, PSM } = await import("tesseract.js");
  onProgress("Preparando a leitura…", 5);
  let base = 10;
  const worker = await createWorker("por", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text")
        onProgress("Lendo a caixa…", Math.round(base + m.progress * 25));
    },
  });
  try {
    let best: BoxInfo = {};
    let upright = false;
    const weak: string[] = []; // doses lidas sem nitidez, uma por leitura
    // Letra escura, depois letra branca em faixa colorida; por fim, a caixa deitada.
    const tries = [
      [PSM.SPARSE_TEXT, 0, "fraca"],
      [PSM.SPARSE_TEXT, 0, "cinza"],
      [PSM.SPARSE_TEXT, 0, "inversa"],
      [PSM.SPARSE_TEXT, 90, "fraca"],
      [PSM.SPARSE_TEXT, 270, "fraca"],
      [PSM.SPARSE_TEXT, 90, "cinza"],
      [PSM.SPARSE_TEXT, 270, "cinza"],
    ] as const;
    for (const [psm, turn, tone] of tries) {
      // Já leu com a caixa em pé: não precisa girar.
      if (turn && upright && score(best) >= 3) break;
      await worker.setParameters({ tessedit_pageseg_mode: psm });
      const { data } = await worker.recognize(
        await prepare(file, turn, tone),
        {},
        { blocks: true },
      );
      const w = findDose(data.text);
      if (w) weak.push(w);
      const lines: BoxLine[] = (data.blocks ?? [])
        .flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
        .flatMap((l) => {
          // Descarta rabiscos: só palavras lidas com confiança razoável.
          // Unidade colada no número ("mg") pode vir com confiança baixa: vale mesmo assim.
          const words = l.words.filter(
            (w) => w.confidence >= 45 || /^(mg|mcg|ml|ma|mo|mq|m9|rng)$/i.test(w.text),
          );
          return words.length
            ? [
                {
                  text: words.map((w) => w.text).join(" "),
                  height: Math.max(...words.map((w) => w.bbox.y1 - w.bbox.y0)),
                },
              ]
            : [];
        });
      const got = parseBox(lines);
      // O que a primeira leitura não viu, a segunda completa.
      if (!turn && score(got) >= 3) upright = true;
      best = score(got) > score(best) ? { ...best, ...got } : { ...got, ...best };
      if (best.ingredient && best.dosage) break;
      base = Math.min(70, base + 10);
    }
    // Letra pouco nítida: só vale se duas leituras diferentes deram a mesma dose.
    const twice = weak.find((x, i) => weak.indexOf(x) !== i);
    if (!best.dosage && twice && new Set(weak).size === 1)
      best = { ...best, dosage: twice, unsure: true };
    // Só o nome solto, sem princípio ativo nem dose, costuma ser leitura errada.
    return best.ingredient || best.dosage ? best : {};
  } finally {
    await worker.terminate();
  }
}
