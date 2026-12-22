import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mobileDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(mobileDir, "dist");
const workerPublic = path.join(mobileDir, "../worker/public");

rmSync(workerPublic, { recursive: true, force: true });
mkdirSync(workerPublic, { recursive: true });
cpSync(distDir, workerPublic, { recursive: true });
cpSync(path.join(mobileDir, "assets/logo-tecnoquito.png"), path.join(workerPublic, "logo-tecnoquito.png"));
cpSync(path.join(mobileDir, "public/turnstile.html"), path.join(workerPublic, "turnstile.html"));

const swSrc = path.join(mobileDir, "public/sw.js");
let sw = readFileSync(swSrc, "utf8");
const stamp = Date.now().toString(36);
sw = sw.replace(/const CACHE = "tq-shell-v[^"]+"/, `const CACHE = "tq-shell-${stamp}"`);
writeFileSync(path.join(workerPublic, "sw.js"), sw);

console.log("Synced dist →", workerPublic);
