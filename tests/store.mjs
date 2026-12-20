import { readFile } from "node:fs/promises";
export async function shot(q, num) {
  await q.setViewportSize({ width: 604, height: 690 });
  const img = (await q.screenshot()).toString("base64");
  const logo = (await readFile("store/icon-128.png")).toString("base64");
  const page = await q.context().newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  const [title, body, tag] = [
    [
      "给文章做减法",
      "先预览正文，点 × 删掉多余段落。<br>误删了，点一下就能撤销。",
      "正文预览",
    ],
    [
      "图片随文保存",
      "把 Markdown 和图片打包成 ZIP，<br>或用 Base64 存成一个文件。",
      "离线阅读",
    ],
    [
      "只留选中那段",
      "选中文字，右键导出所选内容。<br>摘录里只保留你选中的部分。",
      "选区导出",
    ],
  ][num - 1];
  await page.setContent(
    `<!doctype html><meta charset=utf-8><style>body{background:#093f39;color:#f6f3e6;font:24px "Microsoft YaHei";margin:0}main{padding:82px 0 0 74px}header{display:flex;align-items:center;gap:18px;font-size:31px;font-weight:bold}header img{width:62px}h1{font-size:66px;margin:22px 0 28px;letter-spacing:-2px}p{line-height:1.9;color:#d7e9df}b{display:inline-block;margin-top:136px;color:#dafa8a;font-size:20px}footer{position:absolute;bottom:78px;letter-spacing:2px;font:19px Arial;color:#b7d6c5}aside{position:absolute;right:62px;top:55px;border-radius:22px;overflow:hidden;box-shadow:0 22px 54px #001e1e55}aside img{display:block}</style><main><header><img src="data:image/png;base64,${logo}">净页</header><b>0${num}　 /　${tag}</b><h1>${title}</h1><p>${body}</p><footer>Word　 PDF　 Markdown　 TXT</footer></main><aside><img src="data:image/png;base64,${img}"></aside>`,
  );
  await page.screenshot({ path: "store/0" + num + ".png" });
  await page.close();
}
