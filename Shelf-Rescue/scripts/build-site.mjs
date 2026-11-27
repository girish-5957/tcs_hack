// Sites Workers ship as a single module. Embed the static app for the hosted
// build while keeping dist/ independently usable from the offline ZIP.
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
} from "node:fs";
import { extname, relative, resolve } from "node:path";

const output = process.argv[2];
if (!output) throw new Error("Pass an output directory for the Sites Worker.");
const target = resolve(output);
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
};
function collect(directory, assets) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) collect(path, assets);
    else if (entry.isFile()) {
      const type = mimeTypes[extname(path)];
      if (!type) throw new Error("Missing content type for " + path);
      assets["/" + relative("dist", path)] = {
        type,
        bytes: readFileSync(path).toString("base64"),
      };
    }
  }
}
const assets = {};
collect("dist", assets);
mkdirSync(resolve(target, "dist/server"), { recursive: true });
mkdirSync(resolve(target, ".openai"), { recursive: true });
copyFileSync(".openai/hosting.json", resolve(target, ".openai/hosting.json"));
writeFileSync(
  resolve(target, "dist/server/index.js"),
  "const assets = " +
    JSON.stringify(assets) +
    ";\n" +
    readFileSync("worker/index.mjs", "utf8"),
);
