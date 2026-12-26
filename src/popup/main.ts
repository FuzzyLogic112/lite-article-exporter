import DOMPurify from "dompurify";
import { convert } from "../utils/exporters";
import { picture } from "./images";

const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
const article = $("article"),
  status = $("footer p"),
  go = $("#go") as HTMLButtonElement;
const format = document.querySelector("select")!,
  undo = $("#undo") as HTMLButtonElement;
const query = new URLSearchParams(location.search);
const settings = query.has("settings"),
  mode = query.get("mode");
const target = {
  tabId: Number(query.get("tab")),
  frameIds: [Number(query.get("frame"))],
};
let en = false,
  title = "",
  ready = false;
const t = (zh: string, english: string) => (en ? english : zh);
const history: HTMLElement[] = [];
function labels() {
  document.documentElement.lang = t("zh-CN", "en");
  $("strong").textContent = t("净页", "Clean Page");
  $("#lang").textContent = t("English", "中文");
  $("#prefs").textContent = t("设置", "Settings");
  $("#label").textContent = settings
    ? t("默认导出格式", "Default format")
    : mode === "selection"
      ? t("选区预览", "Selection")
      : t("正文预览", "Preview");
  undo.textContent = t("撤销删除", "Undo");
  undo.hidden = settings;
  go.textContent = settings
    ? t("保存设置", "Save settings")
    : t("导出文档", "Export");
  status.textContent = settings
    ? t(
        "快捷键 Alt + Shift + D 使用上次导出的格式。",
        "Alt + Shift + D uses the last format.",
      )
    : t(
        "点 × 删除段落。图片导出期间请保持原标签页可见。",
        "Use × to trim paragraphs. Keep the source tab visible for images.",
      );
  for (const b of article.querySelectorAll("button"))
    b.title = t("删除", "Delete");
}
$("#prefs").onclick = () => chrome.runtime.openOptionsPage();
$("#lang").onclick = () => {
  en = !en;
  labels();
  void chrome.storage.local.set({ en });
};
undo.onclick = () => {
  history.pop()!.hidden = false;
  undo.disabled = !history.length;
};
function trim() {
  for (const n of article.querySelectorAll<HTMLElement>(
    "p,h1,h2,h3,h4,h5,h6,li,pre,table,figure,div,section,blockquote,figcaption",
  )) {
    if (
      n.querySelector(
        "p,h1,h2,h3,h4,h5,h6,li,pre,table,figure,div,section,blockquote,figcaption",
      )
    )
      continue;
    const b = document.createElement("button");
    b.textContent = "×";
    b.title = t("删除", "Delete");
    b.onclick = () => {
      history.push(n);
      n.hidden = true;
      undo.disabled = false;
    };
    n.dataset.row = "";
    n.append(b);
  }
}
async function init() {
  const pref = await chrome.storage.local.get(["en", "format"]);
  en = !!pref.en;
  format.value = pref.format;
  if (!format.value) format.value = "docx";
  labels();
  if (settings) {
    document.body.className = "settings";
    go.disabled = false;
    return;
  }
  try {
    await chrome.scripting.executeScript({
      target,
      func: (v: boolean) => {
        (globalThis as any).onlySelection = v;
      },
      args: [mode === "selection"],
    });
    await chrome.scripting.executeScript({ target, files: ["read.js"] });
    const [{ result: a }] = await chrome.scripting.executeScript({
      target,
      func: () => {
        const a = (globalThis as any).cleanResult;
        delete (globalThis as any).cleanResult;
        return a;
      },
    });
    title = a.title || t("网页", "Page");
    article.innerHTML = DOMPurify.sanitize(a.html, {
      ALLOWED_TAGS:
        "a p div section h1 h2 h3 h4 h5 h6 pre code br hr em i b strong s del blockquote ul ol li figure figcaption img table thead tbody tr td th span sub sup".split(
          " ",
        ),
      ALLOWED_ATTR: ["href", "alt", "src", "colspan", "rowspan"],
      ALLOW_DATA_ATTR: false,
    });
    if (!article.textContent?.trim() && !article.querySelector("img"))
      throw Error();
    const first = article.querySelector("h1,h2,h3,p");
    if (
      !a.selected &&
      first?.textContent?.trim() === title &&
      first.tagName !== "H1"
    ) {
      const h = document.createElement("h1");
      h.append(...first.childNodes);
      first.replaceWith(h);
    }
    if (
      !a.selected &&
      article.querySelector("h1")?.textContent?.trim() !== title
    ) {
      const h = document.createElement("h1");
      h.textContent = title;
      article.prepend(h);
    }
    for (const image of article.querySelectorAll("img")) {
      if (!image.closest("p,li,td,th,pre,figure")) {
        const holder = document.createElement("p");
        image.replaceWith(holder);
        holder.append(image);
      }
    }
    for (const n of [...article.childNodes])
      if (
        (n.nodeType === 3 && n.textContent?.trim()) ||
        n instanceof HTMLImageElement
      ) {
        const p = document.createElement("p");
        n.replaceWith(p);
        p.append(n);
      }
    article.onclick = (e) => {
      if ((e.target as Element).closest("a")) e.preventDefault();
    };
    trim();
    ready = true;
    go.disabled = false;
    if (mode === "quick") go.click();
  } catch {
    status.textContent = t(
      "无法读取，请在普通网页上重新点击扩展或重新选择文字。",
      "Open a regular page and invoke the extension again.",
    );
  }
}
go.onclick = async () => {
  const ext = format.value;
  if (settings) {
    await chrome.storage.local.set({ format: ext });
    status.textContent = t("设置已保存", "Saved");
    return;
  }
  if (!ready) return;
  go.disabled = true;
  try {
    const root = article.cloneNode(true) as HTMLElement;
    root.querySelectorAll("[hidden],button").forEach((n) => n.remove());
    const images = root.querySelectorAll("img");
    if (!root.textContent?.trim() && (ext === "txt" || !images.length)) {
      status.textContent = images.length
        ? t("图片无法导出为纯文本，请更换格式。", "Choose another format to export images.")
        : t("没有可导出的内容，请撤销删除。", "Nothing to export. Undo a deletion.");
      return;
    }
    let failed = 0,
      i = 0;
    if (ext !== "txt")
      for (const img of images) {
        status.textContent =
          t("正在嵌入图片 ", "Embedding images ") + ++i + " / " + images.length;
        try {
          img.src = await picture(img.src, target);
        } catch {
          failed++;
          img.replaceWith(
            document.createTextNode(
              t("【图片未获取】", "[Missing image]") + img.alt,
            ),
          );
        }
      }
    if (
      failed &&
      !confirm(
        t(
          "未能嵌入 " + failed + " 张图片。继续导出并标记缺图？",
          failed + " images unavailable. Export with placeholders?",
        ),
      )
    ) {
      status.textContent = t("已取消", "Cancelled");
      return;
    }
    const base =
      (Array.from(title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "").trim())
        .slice(0, 80)
        .join("") || "Page") +
      "_" +
      new Date().toLocaleDateString("sv-SE");
    status.textContent = t("正在生成文档…", "Preparing…");
    const url = URL.createObjectURL(await convert(root, ext, base));
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    await chrome.downloads.download({ url, filename: base + "." + ext });
    await chrome.storage.local.set({ format: ext });
    status.textContent =
      t("已开始下载 · ", "Downloading · ") + base + "." + ext;
    if (mode === "quick") setTimeout(() => window.close(), 1800);
  } catch (e) {
    status.textContent =
      t("导出失败，请重试。", "Export failed. Please retry. ") + String(e);
  } finally {
    go.disabled = false;
  }
};
void init();
