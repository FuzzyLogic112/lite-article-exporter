import { chromium } from "playwright";
import { mkdir, copyFile } from "node:fs/promises";
await mkdir("store", { recursive: true });
const b = await chromium.launch({ channel: "chrome" });
const p = await b.newPage();
for (const size of [16, 48, 128]) {
  await p.setViewportSize({ width: size, height: size });
  await p.setContent(
    '<style>body{margin:0}</style><svg viewBox="0 0 128 128"><rect width="128" height="128" rx="30" fill="#096454"/><path fill="#fffcef" d="M30 21h50l19 20v57q0 9-9 9H38q-8 0-8-9Z"/><path fill="#adddba" d="M77 21v23h22"/><path stroke="#096454" stroke-width="7" stroke-linecap="round" d="M46 48h14M46 65h35M46 82h22"/><path fill="#e3fd83" stroke="#096454" stroke-width="4" d="M94 63Q98 86 118 89Q98 94 94 115Q89 94 70 89Q89 85 94 63Z"/></svg>',
  );
  await p.screenshot({
    path: "public/assets/icon-" + size + ".png",
    omitBackground: true,
  });
}
await copyFile("public/assets/icon-128.png", "store/icon-128.png");
await b.close();
