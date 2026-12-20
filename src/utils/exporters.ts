import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb } from "pdf-lib";
import {
  Document,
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

function wrapTextIntoLines(
  text: string,
  measureWidth: (value: string) => number,
  maxWidth: number,
): string[] {
  const rawLines = text.replace(/\r\n?/g, "\n").split("\n");
  const lines: string[] = [];

  for (const rawLine of rawLines) {
    if (rawLine.length === 0) {
      lines.push("");
      continue;
    }

    const tokens = tokenizeForLineWrap(rawLine, measureWidth, maxWidth);
    let currentLine = "";

    for (const token of tokens) {
      const candidateLine = currentLine ? `${currentLine}${token}` : token;
      if (currentLine && measureWidth(candidateLine) > maxWidth) {
        lines.push(currentLine.replace(/\s+$/u, ""));
        currentLine = /^\s+$/u.test(token) ? "" : token;
        continue;
      }

      if (!currentLine && measureWidth(token) > maxWidth) {
        lines.push(token);
        currentLine = "";
        continue;
      }

      currentLine = candidateLine;
    }

    lines.push(currentLine.replace(/\s+$/u, ""));
  }

  return lines;
}

import JSZip from "jszip";
import Turndown from "turndown";
import { gfm } from "turndown-plugin-gfm";

function blocks(root: HTMLElement) {
  const result: { text: string; level: number; img?: HTMLImageElement }[] = [];
  let line = "",
    level = 0;
  function flush() {
    if (line.trim()) result.push({ text: line.trim(), level });
    line = "";
  }
  function visit(n: Node) {
    if (n.nodeType === 3) {
      line += n.textContent;
      return;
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
      result.push({ text: "", level: 0, img: n });
    } else {
      if (n.tagName === "LI") line += "• ";
      n.childNodes.forEach(visit);
      if (/^(TH|TD)$/.test(n.tagName)) line += "    ";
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
    const children: Paragraph[] = [];
    for (const { text, level, img } of list) {
      if (img) {
        await img.decode();
        const s = Math.min(600 / img.naturalWidth, 850 / img.naturalHeight, 1);
        children.push(
          new Paragraph({
            children: [
              new ImageRun({
                type: "png",
                data: await (await fetch(img.src)).arrayBuffer(),
                transformation: {
                  width: img.naturalWidth * s,
                  height: img.naturalHeight * s,
                },
              }),
            ],
          }),
        );
      } else
        children.push(
          new Paragraph({
            heading: level ? Object.values(HeadingLevel)[level - 1] : undefined,
            spacing: { line: 360, after: 120 },
            children: text
              .split("\n")
              .map(
                (value, i) =>
                  new TextRun({
                    text: value,
                    break: i ? 1 : 0,
                    font: {
                      ascii: "Microsoft YaHei",
                      eastAsia: "微软雅黑",
                      hAnsi: "Microsoft YaHei",
                    },
                    size: size[level] * 2,
                    bold: !!level,
                    color: "172B36",
                  }),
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
  const widths = new Map<string, number>();
  function measure(s: string) {
    let w = 0;
    for (const c of s) {
      if (!widths.has(c)) widths.set(c, font.widthOfTextAtSize(c, 1));
      w += widths.get(c)!;
    }
    return w;
  }
  for (const { text, level, img } of list) {
    if (img) {
      const p = await pdf.embedPng(img.src);
      const s = Math.min(498 / p.width, 724 / p.height, 1);
      room(p.height * s);
      y -= p.height * s;
      page.drawImage(p, { x: 48, y, width: p.width * s, height: p.height * s });
    } else {
      const pt = size[level];
      for (const line of wrapTextIntoLines(
        text.replace(/\t/g, "    "),
        (s) => measure(s) * pt,
        498,
      )) {
        room(pt * 1.5);
        page.drawText(line, {
          x: 48,
          y: y - pt,
          font,
          size: pt,
          color: rgb(0.08, 0.14, 0.18),
        });
        y -= pt * 1.5;
      }
    }
    y -= 8;
  }
  return new Blob([new Uint8Array(await pdf.save())], {
    type: "application/pdf",
  });
}
