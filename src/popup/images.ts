// Run in the source tab's isolated world. Never send page content to a server.
async function load(url: string) {
  const img = new Image();
  img.referrerPolicy = "no-referrer";
  img.src = url;
  const timed = (p: Promise<unknown>) =>
    Promise.race([
      p,
      new Promise((_, reject) =>
        setTimeout(() => reject(Error("timeout")), 7000),
      ),
    ]);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(5500) });
    if (!r.ok) throw Error();
    const bitmap = await createImageBitmap(await r.blob());
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    bitmap.close();
    return { data: canvas.toDataURL() };
  } catch {}
  try {
    await timed(img.decode());
  } catch {
    const original = Array.from(document.images).find(
      (i) => i.currentSrc === url && i.naturalWidth,
    );
    if (!original) return null;
    img.referrerPolicy = original.referrerPolicy;
    img.src = original.currentSrc;
    try {
      await timed(img.decode());
    } catch {
      return null;
    }
  }
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext("2d")!.drawImage(img, 0, 0);
  try {
    return { data: c.toDataURL() };
  } catch {}
  if (document.hidden) return null;
  // A modal isolates a rendered cross-origin image. Check the random frame before cropping.
  const box = document.createElement("dialog");
  const shadow = document.createElement("div");
  const rgb = Array.from(crypto.getRandomValues(new Uint8Array(3)));
  const s = Math.min(
    1,
    (innerWidth - 48) / img.naturalWidth,
    (innerHeight - 48) / img.naturalHeight,
  );
  if (s <= 0) return null;
  const w = Math.floor(img.naturalWidth * s),
    h = Math.floor(img.naturalHeight * s);
  box.style.cssText =
    "all:initial!important;display:block!important;position:fixed!important;inset:0!important;margin:auto!important;width:fit-content!important;height:fit-content!important;padding:12px!important;background:rgb(" +
    rgb.join(",") +
    ")!important";
  img.style.cssText =
    "display:block;background:white;width:" + w + "px;height:" + h + "px";
  shadow.attachShadow({ mode: "closed" }).append(img);
  box.append(shadow);
  document.documentElement.append(box);
  const close = () => box.remove();
  setTimeout(close, 4000);
  (globalThis as any).cleanClose = close;
  box.showModal();
  await new Promise((r) => setTimeout(r, 180));
  const { x, y, width, height } = img.getBoundingClientRect();
  return { x, y, width, height, rgb, vw: innerWidth, vh: innerHeight };
}
export async function picture(
  url: string,
  target: chrome.scripting.InjectionTarget,
) {
  if (!/^(https?:|data:image\/|blob:)/i.test(url)) throw Error();
  const [{ result: r }] = await chrome.scripting.executeScript({
    target,
    func: load,
    args: [url],
  });
  if (!r) throw Error();
  if (r.data) return r.data;
  try {
    const tab = await chrome.tabs.get(target.tabId);
    if (!tab.active || !r.rgb) throw Error();
    const img = new Image();
    img.src = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: "png",
    });
    await img.decode();
    const c = document.createElement("canvas"),
      ctx = c.getContext("2d")!;
    c.width = img.width;
    c.height = img.height;
    ctx.drawImage(img, 0, 0);
    const sx = img.width / r.vw,
      sy = img.height / r.vh;
    for (const x of [r.x - 6, r.x + r.width + 6])
      for (const y of [r.y - 6, r.y + r.height + 6]) {
        const pixel = ctx.getImageData(x * sx, y * sy, 1, 1).data;
        if (r.rgb.some((v, i) => Math.abs(v - pixel[i]) > 3)) throw Error();
      }
    c.width = Math.round(r.width * sx);
    c.height = Math.round(r.height * sy);
    ctx.drawImage(img, -Math.round(r.x * sx), -Math.round(r.y * sy));
    return c.toDataURL();
  } finally {
    await chrome.scripting.executeScript({
      target,
      func: () => {
        (globalThis as any).cleanClose?.();
      },
    });
    await new Promise((r) => setTimeout(r, 520));
  }
}
