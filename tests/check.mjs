import { shot } from "./store.mjs";
import { chromium } from "playwright";
import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { PDFDocument, PDFName } from "pdf-lib";
import JSZip from "jszip";
import assert from "node:assert/strict";
const channel = process.argv[2] || "chrome";
const dir = path.resolve("dist");
const dest = path.resolve("packages", channel);
await mkdir(dest, { recursive: true });
const c = await chromium.launchPersistentContext("", {
  channel,
  headless: true,
  downloadsPath: dest,
  args: ["--enable-unsafe-extension-debugging", "--enable-extensions"],
  ignoreDefaultArgs: ["--disable-extensions"],
  timeout: 12000,
});
c.setDefaultTimeout(8000);
c.on("page", (p) => {
  p.on("pageerror", (e) => console.log("error", e));
  p.on("dialog", async (d) => {
    console.log(d.message());
    await d.accept();
  });
});
try {
  const s = await c.browser().newBrowserCDPSession();
  const { id } = await s.send("Extensions.loadUnpacked", { path: dir });
  console.log(channel, c.browser().version(), id);
  const p = c.pages()[0];
  const url = process.argv[3];
  if (!url) {
    await c.route("http://localhost:7788/**", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta charset=utf-8><title>森林与河流</title><article><h1>森林与河流</h1><p><a href="https://example.org/a(b)?a=1&amp;x=2"><b>作品集</b></a>及<a href="/signup">报名入口</a>和<a href="javascript:alert(1)">非法</a>。清晨的河谷里，雾气沿着树梢缓缓升起。沿溪向上走，能看见流水在岩石之间留下的痕迹。</p><h2>沿着林间小径</h2><p>雨水穿过枝叶，汇聚在林下的苔藓与落叶之间。这些细小的水流顺着坡地流向溪谷，最终汇入河流。</p><p>相关阅读 · 更多徒步路线</p><p><a href="https://example.org/photo"><img data-src="http://127.0.0.1:7789/image.png"></a></p><pre><code>const river = 123;</code></pre><table><tr><th>Site</th><th>Flow</th></tr><tr><td>West</td><td>12</td></tr></table></article>',
      }),
    );
    await c.route("http://127.0.0.1:7789/**", (r) =>
      r.fulfill({
        path: "public/assets/icon-128.png",
        contentType: "image/png",
      }),
    );
  }
  await p.goto(url || "http://localhost:7788/", {
    waitUntil: "domcontentloaded",
    timeout: 20000,
  });
  if (url) await p.waitForTimeout(3000);
  console.log(
    await p.title(),
    (await p.locator("body").innerText()).slice(0, 50),
  );
  const { targetInfos } = await s.send("Target.getTargets", {
    filter: [{ type: "tab" }],
  });
  const targetInfo =
    targetInfos.find((t) => t.url === p.url()) || targetInfos[0];
  await p.waitForTimeout(1200);
  console.log(c.serviceWorkers().map((w) => w.url()));
  const next = c.waitForEvent("page").catch(() => null);
  await s.send("Extensions.triggerAction", {
    id,
    targetId: targetInfo.targetId,
  });
  const q = await next;
  if (!q)
    console.log(
      (await s.send("Target.getTargets")).targetInfos.map((t) => t.url),
    );
  await q.waitForTimeout(1000);
  console.log(q.url(), (await q.locator("body").innerText()).slice(0, 130));
  await q.setViewportSize({ width: 1280, height: 800 });
  if (!url)
    await q
      .locator("p")
      .filter({ hasText: "相关阅读" })
      .last()
      .locator("button")
      .click();
  async function save(ext, name = ext) {
    await q.locator("select").selectOption(ext);
    await q.locator("#go").click();
    await q.waitForFunction(
      () => !document.querySelector("#go").disabled,
      null,
      { timeout: 60000 },
    );
    console.log(await q.locator("footer p").innerText());
    const d = await q.evaluate(async () => {
      for (let i = 0; i < 50; i++) {
        const [d] = await chrome.downloads.search({
          limit: 1,
          orderBy: ["-startTime"],
        });
        if (d?.state === "complete") return d.filename;
        await new Promise((r) => setTimeout(r, 100));
      }
    });
    console.log(d);
    assert(d);
    const b = await readFile(d);
    await writeFile(path.join(dest, "sample." + name), b);
    return b;
  }
  if (url) {
    console.log(
      "counts",
      await p.locator("table").count(),
      await p.locator("pre").count(),
      await q.locator("table").count(),
      await q.locator("pre").count(),
      "images",
      await q.locator("article img").count(),
    );
    await save(process.argv[4] || "md", "live." + (process.argv[4] || "md"));
  } else {
    if (process.env.SHOTS) await shot(q, 1);
    const doc = await JSZip.loadAsync(await save("docx"));
    console.log(
      Object.keys(doc.files).filter((f) => f.startsWith("word/media")),
    );
    const rels = await doc.file("word/_rels/document.xml.rels").async("string");
    const xml = await doc.file("word/document.xml").async("string");
    const expected = ["https://example.org/a(b)?a=1&x=2", "http://localhost:7788/signup","https://example.org/photo"];
    assert.equal(xml.match(/<w:hyperlink /g)?.length, 3);
    for (const link of expected) assert(rels.includes(link.replace("&","&amp;")),link);
    const pdf = await PDFDocument.load(await save("pdf"));
    const targets = pdf.getPages().flatMap(page =>
      (page.node.Annots()?.asArray() ?? []).map(ref =>
        pdf.context.lookup(ref).lookup(PDFName.of("A")).lookup(PDFName.of("URI")).decodeText()));
    assert.deepEqual(targets,expected);
    console.log("Hyperlinks OK", targets);
    const md = String(await save("md"));
    console.log(md.slice(-115));
    assert(
      md.includes("data:image/png") && md.includes("```") && md.includes("|"),
    );
    const z = await JSZip.loadAsync(await save("zip"));
    assert(z.file("images/1.png"));
    if (process.env.SHOTS) await shot(q, 2);
    await c.setOffline(true);
    const plain = String(await save("txt"));
    assert(!plain.includes("相关阅读"));
    assert.equal(plain.split("森林与河流").length, 2);
    await p.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.querySelector("h2"));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
    });
    await q.goto(q.url().replace("mode=article", "mode=selection"));
    await q.waitForSelector("#go:enabled");
    assert.equal(String(await save("txt", "selected.txt")), "沿着林间小径");
    if (process.env.SHOTS) await shot(q, 3);
    const downloadCount = () =>
      q.evaluate(async () => (await chrome.downloads.search({})).length);
    const beforeTrim = await downloadCount();
    await q.locator("article button").click();
    await q.locator("#go").click();
    await q.waitForSelector("#go:enabled");
    assert.equal(await downloadCount(), beforeTrim, "empty preview must not download");
    await q.locator("#undo").click();
    assert((await q.locator("article").innerText()).includes("沿着林间小径"));
    const quick = await c.newPage()
    await quick.goto(q.url().replace("mode=selection", "mode=quick"))
    const last=await quick.evaluate(async()=>{
      for(let i=0;i<60;i++){
        const downloads=await chrome.downloads.search({state:"complete"})
        if(downloads.length===7)return downloads.sort((a,b)=>b.id-a.id)[0].filename
        await new Promise(r=>setTimeout(r,25))
      }
    })
    assert(last)
    assert(String(await readFile(last)).includes("森林与河流"));
    await p.evaluate(() => {
      const range = document.createRange();
      const label = document.querySelector("a b").firstChild;
      range.setStart(label, 0);
      range.setEnd(label, 2);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await q.evaluate(() => chrome.storage.local.set({ format: "obsolete" }));
    await q.reload();
    await q.waitForSelector("#go:enabled");
    assert.equal(await q.locator("select").inputValue(), "docx");
    assert.equal(await q.locator("article a").getAttribute("href"),expected[0]);
    const selectedDoc = await JSZip.loadAsync(await save("docx","selected.docx"));
    assert((await selectedDoc.file("word/_rels/document.xml.rels").async("string")).includes("example.org/a(b)"));
    await q.evaluate(() => chrome.runtime.openOptionsPage());
    await q.waitForTimeout(600);
    const settings = c.pages().find((page) => page.url().includes("?settings"));
    assert(settings);
    await settings.locator("#lang").click();
    await settings.getByText("Save settings").click();
    assert.equal(await settings.locator("footer p").innerText(), "Saved");
    console.log("PASS");
  }
} finally {
  await c.close();
}

