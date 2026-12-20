import { Readability } from "@mozilla/readability";
function read() {
  const state = globalThis as typeof globalThis & { onlySelection?: boolean };
  const selected = state.onlySelection;
  delete state.onlySelection;
  const copy = document.cloneNode(true) as Document;
  const title = document.title;
  if (selected) {
    const s = getSelection();
    const el = document.activeElement;
    copy.body.replaceChildren();
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      copy.body.textContent = el.value.slice(
        el.selectionStart ?? 0,
        el.selectionEnd ?? 0,
      );
    } else if (s?.rangeCount) {
      const range = s.getRangeAt(0);
      const parent = range.commonAncestorContainer;
      const anchor = (
        parent instanceof Element ? parent : parent.parentElement
      )?.closest("a[href]");
      const selection = range.cloneContents();
      // cloneContents drops the ancestor link when both endpoints are inside it.
      if (anchor) {
        const link = anchor.cloneNode(false);
        link.appendChild(selection);
        copy.body.append(link);
      } else copy.body.append(selection);
    }
  }
  for (const a of copy.querySelectorAll("a[href]")) {
    const raw = a.getAttribute("href")!.trim();
    try {
      const url = new URL(raw, document.baseURI);
      if (
        raw &&
        ["http:", "https:", "mailto:", "tel:"].includes(url.protocol)
      ) {
        a.setAttribute("href", url.href);
        continue;
      }
    } catch {
      /* Keep the label of malformed links. */
    }
    a.removeAttribute("href");
  }
  for (const img of copy.images) {
    const src =
      img.dataset.src ||
      img.dataset.original ||
      img.dataset.lazySrc ||
      img.getAttribute("src") ||
      img.srcset.split(" ")[0];
    try {
      if (src) img.src = new URL(src, document.baseURI).href;
    } catch {}
    img.removeAttribute("srcset");
  }
  if (selected) return { title, html: copy.body.innerHTML, selected: true };
  const fallback = copy.querySelector("article,main,[role=main]") || copy.body;
  const clean = fallback.cloneNode(true) as HTMLElement;
  clean
    .querySelectorAll(
      "script,style,nav,aside,footer,form,button,noscript,[hidden],[aria-hidden=true]",
    )
    .forEach((n) => n.remove());
  const examples = clean.querySelectorAll("pre,table");
  let scope = clean;
  if (examples.length > 1) {
    let shared = examples[0].parentElement;
    while (shared && !shared.contains(examples[examples.length - 1]))
      shared = shared.parentElement;
    if (
      shared &&
      (shared.textContent?.length || 0) > (clean.textContent?.length || 0) * 0.8
    )
      scope = shared;
  }
  const html = clean.innerHTML;
  const a = new Readability(copy, { charThreshold: 80 }).parse();
  const parsed = document.createElement("template");
  parsed.innerHTML = a?.content || "";
  // Keep examples and tables removed by Readability's short-block heuristics.
  const missing =
    !!fallback.matches("article,main,[role=main]") &&
    ["pre", "table"].some(
      (tag) =>
        clean.querySelectorAll(tag).length >
        parsed.content.querySelectorAll(tag).length,
    );
  return {
    title: a?.title || title,
    html: missing ? scope.innerHTML : a?.content || html,
    selected: false,
  };
}
(globalThis as any).cleanResult = read();
