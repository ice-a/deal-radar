import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import tailwind from "bun-plugin-tailwind";

const root = resolve(import.meta.dir, "..");
const output = resolve(root, "site");
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

const result = await Bun.build({
  entrypoints: [resolve(import.meta.dir, "static/index.html")],
  root: resolve(import.meta.dir, "static"),
  outdir: output,
  minify: true,
  sourcemap: "none",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [tailwind],
});

if (!result.success) {
  console.error(result.logs);
  process.exit(1);
}

console.log(`Pages 前端已构建到 ${output}`);
