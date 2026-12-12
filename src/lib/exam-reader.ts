// Lê o texto de um laudo no próprio celular (nada vai para o servidor nem para o banco):
// - PDF com texto: pega o texto direto;
// - PDF escaneado ou foto: "lê" a imagem (OCR em português, tesseract.js).
// As bibliotecas só carregam quando a pessoa usa esta tela.

export type Progress = (msg: string, pct?: number) => void;

async function ocr(images: (Blob | HTMLCanvasElement)[], onProgress: Progress): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  onProgress("Preparando a leitura da imagem…", 5);
  const worker = await createWorker("por", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text")
        onProgress("Lendo o exame…", Math.round(10 + m.progress * 85));
    },
  });
  try {
    let text = "";
    for (const img of images) {
      const { data } = await worker.recognize(img);
      text += `${data.text}\n`;
    }
    return text;
  } finally {
    await worker.terminate();
  }
}

async function pdfText(file: File, onProgress: Progress): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();
  onProgress("Abrindo o PDF…", 5);
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = Math.min(doc.numPages, 8);
  let text = "";
  for (let p = 1; p <= pages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    // Junta os pedaços por linha (mesma altura na página).
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of content.items as { str: string; transform: number[] }[]) {
      const y = Math.round(it.transform[5] ?? 0);
      rows.set(y, [...(rows.get(y) ?? []), { x: it.transform[4] ?? 0, s: it.str }]);
    }
    text += [...rows.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, r]) =>
        r
          .sort((a, b) => a.x - b.x)
          .map((x) => x.s)
          .join(" "),
      )
      .join("\n");
    text += "\n";
  }
  if (text.replace(/\s/g, "").length > 80) return text;
  // PDF escaneado: desenha as páginas e lê como imagem.
  const canvases: HTMLCanvasElement[] = [];
  for (let p = 1; p <= Math.min(doc.numPages, 3); p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 2 });
    const c = document.createElement("canvas");
    c.width = vp.width;
    c.height = vp.height;
    await page.render({ canvas: c, viewport: vp } as never).promise;
    canvases.push(c);
  }
  return ocr(canvases, onProgress);
}

export async function readExamFile(file: File, onProgress: Progress): Promise<string> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name))
    return pdfText(file, onProgress);
  return ocr([file], onProgress);
}
