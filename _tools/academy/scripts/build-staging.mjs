// Builds a small single-file bundle for staging uploads through the Cloudflare API:
// assets are left out (served from a pinned commit via ASSET_BASE) and pdf-lib is left out
// (watermarking then fails safe and the PDF is served without the mark; see docs/KNOWN_LIMITATIONS).
import { build } from "esbuild";
import { cpSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = join(root, "dist", "src");
rmSync(join(root, "dist"), { recursive: true, force: true });
cpSync(join(root, "src"), tmp, { recursive: true });
writeFileSync(join(tmp, "assets.generated.js"), "export const ASSETS = {};\n");
await build({ entryPoints: [join(tmp, "index.js")], bundle: true, format: "esm", minify: true, target: "es2022", external: ["pdf-lib", "node:*"], outfile: join(root, "dist", "worker.js") });
console.log("built dist/worker.js");
