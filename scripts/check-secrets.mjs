import { execSync } from "node:child_process";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

let failed = false;

const gitignore = readFileSync(".gitignore", "utf8");
if (!/^\.env\*/m.test(gitignore)) {
  console.error(".gitignore must ignore .env*");
  failed = true;
}
if (!/^!\.env\.example/m.test(gitignore)) {
  console.error(".gitignore must un-ignore .env.example");
  failed = true;
}

const example = readFileSync(".env.example", "utf8");
for (const line of example.split(/\r?\n/)) {
  const match = line.match(/^(COINGECKO_API_KEY|JUPITER_API_KEY)=(.*)$/);
  if (match && match[2].trim() !== "") {
    console.error(`${match[1]} in .env.example must be empty`);
    failed = true;
  }
}

try {
  const tracked = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter(Boolean);
  for (const file of tracked) {
    if (/(^|\/)\.env(\.|$)/.test(file) && !file.endsWith(".env.example")) {
      console.error(`Tracked env file: ${file}`);
      failed = true;
    }
  }
} catch {
  /* not a git repo yet */
}

const skip = new Set(["node_modules", ".next", ".git", "coverage"]);
const patterns = [
  { name: "CoinGecko key", re: /CG-[A-Za-z0-9]{16,}/ },
  { name: "hardcoded API assignment", re: /(COINGECKO_API_KEY|JUPITER_API_KEY)\s*=\s*["'][^"']{8,}["']/ },
  { name: "private key block", re: /BEGIN (?:RSA |EC )?PRIVATE KEY/ },
];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      walk(path);
      continue;
    }
    if (!/\.(ts|tsx|js|mjs|md|example)$/.test(name) && name !== ".env.example") continue;
    const text = readFileSync(path, "utf8");
    for (const pattern of patterns) {
      if (pattern.re.test(text)) {
        console.error(`${pattern.name} in ${path}`);
        failed = true;
      }
    }
  }
}

walk(process.cwd());
if (failed) process.exit(1);
console.log("check-secrets ok");
