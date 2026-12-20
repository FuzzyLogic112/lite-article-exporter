import fs from "node:fs";
import path from "node:path";
const files = new Set(),
  entries = [];
function visit(base, name) {
  let dir = base;
  while (!fs.existsSync(path.join(dir, "node_modules", name, "package.json"))) {
    if (dir === path.dirname(dir)) return;
    dir = path.dirname(dir);
  }
  dir = path.join(dir, "node_modules", name);
  if (files.has(dir)) return;
  files.add(dir);
  const pkg = JSON.parse(
    fs.readFileSync(path.join(dir, "package.json"), "utf8"),
  );
  const names = fs
    .readdirSync(dir)
    .filter((f) => /^(licen[sc]e|copying|notice)(\..*)?$/i.test(f));
  entries.push(
    [
      name + " " + pkg.version + " " + pkg.license,
      ...names.map((f) => fs.readFileSync(path.join(dir, f), "utf8")),
    ].join("\n"),
  );
  for (const dep of Object.keys(pkg.dependencies || {})) visit(dir, dep);
}
for (const name of [
  "@mozilla/readability",
  "docx",
  "pdf-lib",
  "@pdf-lib/fontkit",
  "turndown",
  "turndown-plugin-gfm",
  "jszip",
  "dompurify",
  "buffer",
  "util",
  "process",
])
  visit(process.cwd(), name);
fs.writeFileSync("dist/THIRD_PARTY.txt", entries.join("\n\n-------\n\n"));
