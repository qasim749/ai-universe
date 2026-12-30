// Builds the browser-only version into docs/, which GitHub Pages serves. Run: npm run build:pages
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";
import { build, transform } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const out = join(root, "docs");
const js = await build({
  entryPoints: [join(here, "src/main.tsx")], bundle: true, minify: true, write: false, format: "iife", target: "es2022", jsx: "automatic", legalComments: "none",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { "@": join(root, "src"), "next/link": join(here, "src/shims/link.tsx"), "next/navigation": join(here, "src/shims/navigation.ts") },
  logOverride: { "unsupported-jsx-comment": "silent" },
});
const css = await compile(readFileSync(join(here, "app.css"), "utf8"), { base: here, onDependency() {} });
const scanner = new Scanner({ sources: [{ base: join(here, "src"), pattern: "**/*", negated: false }, { base: join(root, "src/components"), pattern: "**/*", negated: false }] });
const style = (await transform(css.build(scanner.scan()), { loader: "css", minify: true })).code;
const app = js.outputFiles[0].text;
const v = createHash("sha256").update(app).update(style).digest("hex").slice(0, 10);

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
cpSync(join(here, "public"), out, { recursive: true });
writeFileSync(join(out, "index.html"), readFileSync(join(here, "public/index.html"), "utf8").replaceAll("__V__", v));
writeFileSync(join(out, "app.js"), app);
writeFileSync(join(out, "app.css"), style);
writeFileSync(join(out, ".nojekyll"), "");
console.log(`docs/ built (${v}): ${Math.round(app.length / 1024)} KB script, ${Math.round(style.length / 1024)} KB styles`);
