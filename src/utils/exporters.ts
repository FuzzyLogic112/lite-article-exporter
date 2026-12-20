import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFString, rgb } from "pdf-lib";
import {
  Document,
  ExternalHyperlink,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  ImageRun,
} from "docx";
const PDF_UNICODE_FONT_PATH = "assets/fonts/Han.ttf";

let pdfUnicodeFontBytesPromise: Promise<Uint8Array> | null = null;

async function loadPdfUnicodeFontBytes(): Promise<Uint8Array> {
  if (!pdfUnicodeFontBytesPromise) {
    pdfUnicodeFontBytesPromise = (async () => {
      const fontUrl = chrome.runtime.getURL(PDF_UNICODE_FONT_PATH);
      const response = await fetch(fontUrl);
      if (!response.ok) {
        throw new Error(`Failed to load bundled PDF font: ${response.status}`);
      }
      return new Uint8Array(await response.arrayBuffer());
    })().catch((error) => {
      pdfUnicodeFontBytesPromise = null;
      throw error;
    });
  }

  return pdfUnicodeFontBytesPromise;
}

function tokenizeForLineWrap(
  text: string,
  measureWidth: (value: string) => number,
  maxWidth: number,
): string[] {
  const chunks = text.split(/(\s+)/).filter(Boolean);
  const tokens: string[] = [];

  for (const chunk of chunks) {
    if (/^\s+$/.test(chunk)) {
      tokens.push(chunk);
      continue;
    }

    if (measureWidth(chunk) <= maxWidth) {
      tokens.push(chunk);
      continue;
    }

    tokens.push(...Array.from(chunk));
  }

  return tokens;
}

type Run = { text: string; href?: string };

function wrapRuns(runs: Run[], measure: (s: string) => number, max: number) {
  const lines: Run[][] = [[]];
  let width = 0;
  for (const { text, href } of runs) {
    for (const token of tokenizeForLineWrap(text, measure, max)) {
      for (const part of token.split(/(\n)/)) {
        if (!part) continue;
        const w = measure(part);
        if (part === "\n" || (width && width + w > max)) {
          lines.push([]);
          width = 0;
          if (!part.trim()) continue;
        }
        const row = lines[lines.length - 1];
        const last = row[row.length - 1];
        if (last && last.href === href) last.text += part;
        else row.push({ text: part, href });
        width += w;
      }
    }
  }
  return lines;
}

import JSZip from "jszip";
import Turndown from "turndown";
import { gfm } from "turndown-plugin-gfm";

function blocks(root: HTMLElement) {
  const result: {
    text: string;
    runs: Run[];
    level: number;
    img?: HTMLImageElement;
    href?: string;
  }[] = [];
  let runs: Run[] = [],
    level = 0;
  function flush() {
    const text = runs
      .map((r) => r.text)
      .join("")
      .trim();
    if (text) {
      while (!runs[0].text.trim()) runs.shift();
      while (!runs[runs.length - 1].text.trim()) runs.pop();
      runs[0].text = runs[0].text.trimStart();
      runs[runs.length - 1].text = runs[runs.length - 1].text.trimEnd();
      result.push({ text, runs, level });
    }
    runs = [];
  }
  function visit(n: Node, href?: string) {
    if (n.nodeType === 3) {
      runs.push({ text: (n.textContent || "").replace(/\r\n?/g, "\n"), href });
      return;
    }
    if (n instanceof HTMLAnchorElement) {
      const url = n.getAttribute("href");
      href = url && /^(https?:\/\/|mailto:|tel:)/i.test(url) ? url : undefined;
    }
    if (!(n instanceof HTMLElement)) return;
    const block =
      /^(P|DIV|SECTION|ARTICLE|FIGURE|FIGCAPTION|H[1-6]|BR|PRE|TR|LI|BLOCKQUOTE|UL|OL|TABLE)$/.test(
        n.tagName,
      );
    const prev = level;
    if (block) flush();
    if (/^H\d$/.test(n.tagName)) level = Number(n.tagName[1]);
    if (n instanceof HTMLImageElement) {
      flush();
      result.push({ text: "", runs: [], level: 0, img: n, href });
    } else {
      if (n.tagName === "LI") runs.push({ text: "• " });
      n.childNodes.forEach((child) => visit(child, href));
      if (/^(TH|TD)$/.test(n.tagName)) runs.push({ text: "    " });
    }
    if (block) flush();
    level = prev;
  }
  visit(root);
  return result;
}
export async function convert(root: HTMLElement, format: string, base: string) {
  const list = blocks(root);
  if (format === "txt")
    return new Blob(
      [
        list
          .map((x) => x.text)
          .filter(Boolean)
          .join("\n\n"),
      ],
      { type: "text/plain;charset=utf-8" },
    );
  if (format === "md" || format === "zip") {
    const zip = new JSZip();
    let i = 0;
    if (format === "zip")
      for (const img of root.querySelectorAll("img")) {
        const path = "images/" + ++i + ".png";
        zip.file(path, img.src.split(",")[1], { base64: true });
        img.setAttribute("src", path);
      }
    for (const table of root.querySelectorAll("table")) {
      if (!table.rows.length) table.remove();
      else if (!table.rows[0].querySelector("th")) {
        const header = table.createTHead().insertRow();
        for (const _ of table.querySelectorAll("tbody tr:first-child > td"))
          header.append(document.createElement("th"));
      }
    }
    const td = new Turndown({
      headingStyle: "atx",
      codeBlockStyle: "fenced",
    }).use(gfm);
    td.addRule("preformatted", {
      filter: "pre",
      replacement: (_, n) => {
        const body = n.textContent || "";
        const fence = "\x60".repeat(
          Math.max(3, ...(body.match(/\x60+/g) || []).map((x) => x.length + 1)),
        );
        return (
          "\n\n" +
          fence +
          "\n" +
          body.replace(/\n$/, "") +
          "\n" +
          fence +
          "\n\n"
        );
      },
    });
    td.addRule("picture", {
      filter: "img",
      replacement: (_, n) =>
        "![" +
        (n as HTMLImageElement).alt.replace(/[\[\]\n]/g, "") +
        "](" +
        (n as Element).getAttribute("src") +
        ")",
    });
    const md = td.turndown(root);
    if (format === "md") return new Blob([md], { type: "text/markdown" });
    zip.file(base + ".md", md);
    return zip.generateAsync({ type: "blob" });
  }
  const size = [12, 22, 18, 16, 15, 14, 13];
  if (format === "docx") {
    function linked(run: TextRun | ImageRun, link?: string) {
      return link ? new ExternalHyperlink({ link, children: [run] }) : run;
    }
    const children: Paragraph[] = [];
    for (const { runs, level, img, href } of list) {
      if (img) {
        await img.decode();
        const s = Math.min(600 / img.naturalWidth, 850 / img.naturalHeight, 1);
        children.push(
          new Paragraph({
            children: [
              linked(
                new ImageRun({
                  type: "png",
                  data: await (await fetch(img.src)).arrayBuffer(),
                  transformation: {
                    width: img.naturalWidth * s,
                    height: img.naturalHeight * s,
                  },
                }),
                href,
              ),
            ],
          }),
        );
      } else
        children.push(
          new Paragraph({
            heading: level ? Object.values(HeadingLevel)[level - 1] : undefined,
            spacing: { line: 360, after: 120 },
            children: runs.flatMap((run) =>
              run.text.split("\n").map((text, i) =>
                linked(
                  new TextRun({
                    text,
                    break: i ? 1 : 0,
                    font: {
                      ascii: "Microsoft YaHei",
                      eastAsia: "微软雅黑",
                      hAnsi: "Microsoft YaHei",
                    },
                    size: size[level] * 2,
                    bold: !!level,
                    color: run.href ? "155CAD" : "172B36",
                    underline: run.href ? {} : undefined,
                  }),
                  run.href,
                ),
              ),
            ),
          }),
        );
    }
    return Packer.toBlob(new Document({ sections: [{ children }] }));
  }
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(await loadPdfUnicodeFontBytes(), {
    subset: true,
  });
  let page = pdf.addPage(),
    y = 790;
  function room(h: number) {
    if (y - h < 48) {
      page = pdf.addPage();
      y = 790;
    }
  }
  function annotate(
    uri: string,
    x: number,
    bottom: number,
    w: number,
    h: number,
  ) {
    const annotation = pdf.context.obj({
      Type: "Annot",
      Subtype: "Link",
      Rect: [x, bottom, x + w, bottom + h],
      Border: [0, 0, 0],
      A: {
        Type: "Action",
        S: "URI",
        URI: PDFString.of(uri.replace(/[()\\]/g, "\\$&")),
      },
    });
    page.node.addAnnot(pdf.context.register(annotation));
  }
  const widths = new Map<string, number>();
  function measure(s: string) {
    let w = 0;
    for (const c of s) {
      if (!widths.has(c)) widths.set(c, font.widthOfTextAtSize(c, 1));
      w += widths.get(c)!;
    }
    return w;
  }
  for (const { runs, level, img, href } of list) {
    if (img) {
      const p = await pdf.embedPng(img.src);
      const s = Math.min(498 / p.width, 724 / p.height, 1);
      room(p.height * s);
      y -= p.height * s;
      if (href) annotate(href, 48, y, p.width * s, p.height * s);
      page.drawImage(p, { x: 48, y, width: p.width * s, height: p.height * s });
    } else {
      const pt = size[level];
      const segments = runs.map((r) => ({
        ...r,
        text: r.text.replace(/\t/g, "    "),
      }));
      for (const row of wrapRuns(segments, (s) => measure(s) * pt, 498)) {
        room(pt * 1.5);
        let x = 48;
        for (const run of row) {
          const color = run.href
            ? rgb(0.08, 0.36, 0.68)
            : rgb(0.08, 0.14, 0.18);
          page.drawText(run.text, { x, y: y - pt, font, size: pt, color });
          const w = measure(run.text) * pt;
          if (run.href && w) {
            annotate(run.href, x, y - pt * 1.25, w, pt * 1.25);
            page.drawLine({
              start: { x, y: y - pt - 2 },
              end: { x: x + w, y: y - pt - 2 },
              color,
              thickness: 0.6,
            });
          }
          x += w;
        }
        y -= pt * 1.5;
      }
    }
    y -= 8;
  }
  return new Blob([new Uint8Array(await pdf.save())], {
    type: "application/pdf",
  });
}
