// Geradores de arquivo SEM bibliotecas extras (custo zero, funcionam offline):
// - Excel (.xlsx): planilha de verdade (OpenXML dentro de um ZIP sem compressão).
// - PDF: texto, tabelas e gráfico de barras com as fontes padrão do PDF.
// Tudo puro e testável: recebe dados, devolve bytes.

export type Cell = string | number | null | undefined;
export type Sheet = { name: string; rows: Cell[][] };

// ---------- ZIP (método "stored") ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // nomes em UTF-8
    lv.setUint16(8, 0, true); // stored
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x21, true); // 1980-01-01
    lv.setUint32(14, crc, true);
    lv.setUint32(18, f.data.length, true);
    lv.setUint32(22, f.data.length, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);

    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, f.data.length, true);
    cv.setUint32(24, f.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);

    locals.push(local, f.data);
    centrals.push(central);
    offset += local.length + f.data.length;
  }
  const cd = concat(centrals);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cd.length, true);
  ev.setUint32(16, offset, true);
  return concat([...locals, cd, end]);
}

// ---------- Excel (.xlsx) ----------

const xml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // caracteres de controle não são aceitos no XML
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

const colName = (i: number): string => {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

/** Nome de aba aceito pelo Excel: até 31 caracteres, sem : \ / ? * [ ] e sem repetir. */
function sheetNames(sheets: Sheet[]): string[] {
  const used = new Set<string>();
  return sheets.map((s, i) => {
    let base =
      s.name
        .replace(/[:\\/?*[\]]/g, " ")
        .trim()
        .slice(0, 31) || `Aba ${i + 1}`;
    let n = 2;
    while (used.has(base.toLowerCase())) base = `${base.slice(0, 28)} ${n++}`;
    used.add(base.toLowerCase());
    return base;
  });
}

function sheetXml(rows: Cell[][]): string {
  const widths = rows.reduce<number[]>((w, r) => {
    r.forEach((c, i) => {
      const len = c == null ? 0 : String(c).length;
      w[i] = Math.min(60, Math.max(w[i] ?? 8, len + 2));
    });
    return w;
  }, []);
  const cols = widths.length
    ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
    : "";
  const body = rows
    .map((r, ri) => {
      const cells = r
        .map((c, ci) => {
          if (c == null || c === "") return "";
          const ref = `${colName(ci)}${ri + 1}`;
          const style = ri === 0 ? ' s="1"' : "";
          if (typeof c === "number" && Number.isFinite(c))
            return `<c r="${ref}"${style}><v>${c}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(String(c))}</t></is></c>`;
        })
        .join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join("");
  const freeze =
    rows.length > 1
      ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
      : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${freeze}${cols}<sheetData>${body}</sheetData></worksheet>`;
}

/** Planilha .xlsx: a primeira linha de cada aba é o cabeçalho (em negrito, fixa). */
export function buildXlsx(sheets: Sheet[]): Uint8Array {
  const enc = new TextEncoder();
  const names = sheetNames(sheets.length ? sheets : [{ name: "Dados", rows: [] }]);
  const list = sheets.length ? sheets : [{ name: "Dados", rows: [] }];
  const files: { name: string; data: Uint8Array }[] = [
    {
      name: "[Content_Types].xml",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      ),
    },
    {
      name: "xl/workbook.xml",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      ),
    },
    {
      name: "xl/styles.xml",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
      ),
    },
    ...list.map((s, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: enc.encode(sheetXml(s.rows)),
    })),
  ];
  return zipStore(files);
}

// ---------- PDF ----------

/** Quadradinho do calendário. Cor com sinal, para também servir impresso em preto e branco. */
export type GridCell = {
  c: "green" | "yellow" | "red" | "blue" | "gray" | "white" | "open";
  mark?: "check" | "minus" | "x" | "up" | "down";
  text?: string;
};

export type PdfBlock =
  | { kind: "heading"; text: string }
  | { kind: "subheading"; text: string }
  | { kind: "legend"; items: [GridCell, string][] }
  /** Calendário de um mês: uma linha por item, uma coluna por dia (null = fora do período). */
  | {
      kind: "grid";
      days: { n: number; week: string }[];
      /** Título da última coluna. */
      right: string;
      rows: { label: string; right: string; cells: (GridCell | null)[] }[];
    }
  | { kind: "text"; text: string }
  | {
      kind: "table";
      head: string[];
      rows: Cell[][];
      /** Largura relativa de cada coluna (ex.: [2, 3, 1]). Padrão: iguais. */
      widths?: number[];
      /** Linhas a destacar em negrito (índices de `rows`). */
      boldRows?: number[];
    }
  | { kind: "bars"; title: string; items: { label: string; value: number }[]; unit?: string };

export type PdfDoc = { title: string; subtitle?: string; blocks: PdfBlock[] };

// Larguras aproximadas da Helvetica (em milésimos do tamanho da fonte).
const WIDE = /[MWmw@%]/;
const NARROW = /[iljtfI.,:;'|!()[\] ]/;
function textWidth(s: string, size: number): number {
  let w = 0;
  for (const ch of s)
    w += WIDE.test(ch) ? 830 : NARROW.test(ch) ? 300 : /[A-Z]/.test(ch) ? 670 : 556;
  return (w / 1000) * size;
}

function wrap(text: string, size: number, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size) <= max || !line) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

const cut = (s: string, size: number, max: number) => {
  if (textWidth(s, size) <= max) return s;
  let t = s;
  while (t.length > 1 && textWidth(`${t}…`, size) > max) t = t.slice(0, -1);
  return `${t}…`;
};

/** Texto para a fonte padrão do PDF (WinAnsi): mantém acentos do português. */
function pdfString(s: string): string {
  let out = "";
  for (const ch of s) {
    let code = ch.codePointAt(0) ?? 63;
    if (ch === "…") code = 0x85;
    else if (ch === "–" || ch === "—") code = 0x96;
    else if (ch === "“" || ch === "”") code = 0x22;
    else if (ch === "‘" || ch === "’") code = 0x27;
    else if (ch === "•") code = 0x95;
    else if (code > 255) code = 63; // ? para emoji e outros
    if (code === 0x28 || code === 0x29 || code === 0x5c) out += `\\${String.fromCharCode(code)}`;
    else if (code < 32 || code > 126) out += `\\${code.toString(8).padStart(3, "0")}`;
    else out += String.fromCharCode(code);
  }
  return `(${out})`;
}

/** PDF A4 simples, com fonte grande (boa para ler e imprimir). */
export function buildPdf(doc: PdfDoc, now = new Date()): Uint8Array {
  const W = 595;
  const H = 842;
  const M = 48;
  const CW = W - 2 * M;
  const pages: string[][] = [];
  let ops: string[] = [];
  let y = 0;

  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = H - M;
  };
  const ensure = (h: number) => {
    if (y - h < M + 20) newPage();
  };
  const text = (s: string, x: number, size: number, bold = false, gray = false) => {
    ops.push(
      `BT ${gray ? "0.35 g" : "0 g"} /${bold ? "F2" : "F1"} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td ${pdfString(s)} Tj ET`,
    );
  };
  const rect = (x: number, ry: number, w: number, h: number, gray: number) =>
    ops.push(`${gray} g ${x.toFixed(1)} ${ry.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f 0 g`);

  const RGB: Record<GridCell["c"], string> = {
    green: "0.05 0.45 0.31",
    yellow: "0.99 0.83 0.2",
    red: "0.76 0.13 0.13",
    blue: "0.35 0.42 0.53",
    gray: "0.9 0.92 0.94",
    white: "1 1 1",
    open: "1 1 1",
  };
  const cell = (k: GridCell, x: number, ry: number, w: number, h: number) => {
    const n = (v: number) => v.toFixed(1);
    ops.push(`${RGB[k.c]} rg ${n(x)} ${n(ry)} ${n(w)} ${n(h)} re f`);
    if (k.c === "white" || k.c === "open")
      ops.push(
        `q 0.4 G 0.7 w ${k.c === "open" ? "[2 1.5] 0 d " : ""}${n(x + 0.4)} ${n(ry + 0.4)} ${n(w - 0.8)} ${n(h - 0.8)} re S Q`,
      );
    const dark = k.c === "yellow" || k.c === "white";
    const cx = x + w / 2;
    const cy = ry + h / 2;
    const r = Math.min(w, h) * 0.28;
    const line = (pts: [number, number][]) =>
      ops.push(
        `q ${dark ? "0 G" : "1 G"} 1.4 w 1 J 1 j ${pts.map(([a, b], i) => `${n(cx + a * r)} ${n(cy + b * r)} ${i ? "l" : "m"}`).join(" ")} S Q`,
      );
    if (k.mark === "check")
      line([
        [-1, 0],
        [-0.3, -0.8],
        [1, 0.9],
      ]);
    if (k.mark === "minus")
      line([
        [-1, 0],
        [1, 0],
      ]);
    if (k.mark === "x") {
      line([
        [-0.8, -0.8],
        [0.8, 0.8],
      ]);
      line([
        [-0.8, 0.8],
        [0.8, -0.8],
      ]);
    }
    if (k.mark === "up" || k.mark === "down") {
      const s = k.mark === "up" ? 1 : -1;
      line([
        [0, -s],
        [0, s],
      ]);
      line([
        [-0.8, 0.2 * s],
        [0, s],
        [0.8, 0.2 * s],
      ]);
    }
    if (k.text) {
      const size = Math.min(8.5, h * 0.7);
      ops.push(
        `BT ${dark ? "0 g" : "1 g"} /F2 ${size.toFixed(1)} Tf ${n(cx - textWidth(k.text, size) / 2)} ${n(cy - size * 0.35)} Td ${pdfString(k.text)} Tj ET`,
      );
    }
    ops.push("0 g");
  };

  newPage();
  for (const l of wrap(doc.title, 20, CW)) {
    y -= 22;
    text(l, M, 20, true);
  }
  if (doc.subtitle) {
    for (const l of wrap(doc.subtitle, 12, CW)) {
      y -= 16;
      text(l, M, 12, false, true);
    }
  }
  y -= 10;
  rect(M, y, CW, 1.2, 0.6);
  y -= 8;

  /** Espaço que o começo do bloco precisa: o título nunca fica sozinho no fim da página. */
  const need = (i: number): number => {
    const b = doc.blocks[i];
    if (!b) return 0;
    if (b.kind === "heading") return 28 + need(i + 1);
    if (b.kind === "subheading") return 22 + need(i + 1);
    if (b.kind === "table")
      return 24 + Math.max(2, b.rows.length <= 12 ? b.rows.length : 3) * 16 + 8;
    if (b.kind === "grid") return 24 + Math.max(1, Math.min(b.rows.length, 6)) * 16;
    if (b.kind === "bars") return 30 + Math.min(b.items.length, 10) * 18;
    return 18;
  };
  for (const [bi, b] of doc.blocks.entries()) {
    if (b.kind === "heading") {
      ensure(need(bi));
      y -= 24;
      text(b.text, M, 15, true);
      y -= 4;
    } else if (b.kind === "text") {
      for (const l of wrap(b.text, 12, CW)) {
        ensure(16);
        y -= 16;
        text(l, M, 12);
      }
    } else if (b.kind === "subheading") {
      ensure(need(bi));
      y -= 20;
      text(b.text, M, 12.5, true);
      y -= 2;
    } else if (b.kind === "legend") {
      let x = M;
      ensure(20);
      y -= 18;
      for (const [k, t] of b.items) {
        const w = 18 + textWidth(t, 10) + 12;
        if (x > M && x + w > M + CW) {
          x = M;
          ensure(18);
          y -= 16;
        }
        cell(k, x, y - 2.5, 12, 12);
        text(t, x + 16, 10);
        x += w;
      }
      y -= 4;
    } else if (b.kind === "grid") {
      const labelW = 112;
      const rightW = 46;
      const dw = (CW - labelW - rightW) / 31;
      const rowH = 16;
      const head = () => {
        y -= 11;
        b.days.forEach((d, i) => {
          const x = M + labelW + i * dw;
          text(d.week, x + (dw - textWidth(d.week, 7)) / 2, 7, false, true);
        });
        y -= 9;
        b.days.forEach((d, i) => {
          const s = String(d.n);
          text(s, M + labelW + i * dw + (dw - textWidth(s, 7.5)) / 2, 7.5, true);
        });
        text(b.right, M + labelW + 31 * dw + 4, 8.5, true);
        y -= 3;
      };
      ensure(need(bi));
      head();
      if (!b.rows.length) {
        y -= 14;
        text("Nenhum registro neste mês.", M, 10.5, false, true);
      }
      for (const r of b.rows) {
        if (y - rowH < M + 20) {
          newPage();
          head();
        }
        y -= rowH;
        text(cut(r.label, 9.5, labelW - 6), M, 9.5, true);
        r.cells.forEach((k, i) => {
          if (k) cell(k, M + labelW + i * dw + 0.5, y - 3.5, dw - 1, rowH - 3);
        });
        text(cut(r.right, 9, rightW - 2), M + labelW + 31 * dw + 4, 9);
      }
      y -= 8;
    } else if (b.kind === "table") {
      const n = Math.max(1, b.head.length);
      const ws = b.widths?.length === n ? b.widths : Array.from({ length: n }, () => 1);
      const total = ws.reduce((a, x) => a + x, 0) || 1;
      const colW = ws.map((w) => (w / total) * CW);
      const colX = colW.map((_, i) => M + colW.slice(0, i).reduce((a, x) => a + x, 0));
      const size = n > 5 ? 9 : 10.5;
      const row = (cells: Cell[], bold: boolean, shade: boolean) => {
        ensure(18);
        y -= 16;
        if (shade) rect(M, y - 4, CW, 16, 0.92);
        cells.forEach((c, i) =>
          text(
            cut(c == null ? "" : String(c), size, (colW[i] ?? CW) - 6),
            (colX[i] ?? M) + 3,
            size,
            bold,
          ),
        );
      };
      // Tabela pequena não quebra no meio da página.
      ensure(need(bi));
      y -= 4;
      row(b.head, true, true);
      if (!b.rows.length) row(["Nenhum registro no período."], false, false);
      b.rows.forEach((r, i) => {
        if (y - 18 < M + 20) {
          newPage();
          row(b.head, true, true);
        }
        row(r, b.boldRows?.includes(i) ?? false, i % 2 === 1);
      });
      y -= 6;
    } else if (b.kind === "bars") {
      const items = b.items.slice(0, 31);
      const barH = items.length > 14 ? 9 : 13;
      ensure(30 + Math.min(items.length, 10) * (barH + 5));
      y -= 18;
      text(b.title, M, 12, true);
      y -= 6;
      const max = Math.max(1, ...items.map((i) => i.value));
      const labelW = 120;
      const barMax = CW - labelW - 60;
      if (!items.length) {
        y -= 16;
        text("Sem dados para o gráfico.", M, 11, false, true);
      }
      for (const it of items) {
        ensure(barH + 6);
        y -= barH + 5;
        text(cut(it.label, 10, labelW - 6), M, 10);
        const w = (it.value / max) * barMax;
        rect(M + labelW, y - 2, Math.max(w, it.value > 0 ? 2 : 0), barH, 0.35);
        const v = Number.isInteger(it.value)
          ? String(it.value)
          : it.value.toFixed(1).replace(".", ",");
        text(`${v}${b.unit ?? ""}`, M + labelW + w + 6, 10);
      }
      y -= 8;
    }
  }

  const stamp = `Cuidar+ · gerado em ${now.toLocaleDateString("pt-BR")} às ${now
    .toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    .replace(":", "h")}`;
  pages.forEach((p, i) => {
    p.push(
      `BT 0.4 g /F1 9 Tf ${M} 24 Td ${pdfString(`${stamp} · página ${i + 1} de ${pages.length}`)} Tj ET`,
    );
  });

  // Montagem dos objetos do PDF.
  const objs: string[] = [];
  const add = (s: string) => {
    objs.push(s);
    return objs.length;
  };
  const catalog = add("");
  const pagesObj = add("");
  const f1 = add(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  );
  const f2 = add(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  );
  const kids: number[] = [];
  for (const p of pages) {
    const content = p.join("\n");
    const c = add(`<< /Length ${latin1Length(content)} >>\nstream\n${content}\nendstream`);
    kids.push(
      add(
        `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`,
      ),
    );
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] =
    `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  const info = add(`<< /Title ${pdfString(doc.title)} /Producer (Cuidar+) >>`);

  let out = "%PDF-1.4\n%âãÏÓ\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(latin1Length(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = latin1Length(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}

// Todo o conteúdo do PDF é montado só com caracteres de 1 byte (os acentos vão como \ooo).
const latin1Length = (s: string) => s.length;
