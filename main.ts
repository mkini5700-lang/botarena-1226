// BotArena build script.
//
//   node main.ts [outputDir]
//
// Copies game/ and screenshots/ next to this file into the output directory
// (default /output, override with argv[2] or OUTPUT_DIR), verifies the
// payload before writing anything, runs a determinism self-check against
// the shipped engine, and generates dossier.json with real values (bot
// roster, example duel hash, leaderboard snapshot, file manifest hashes).
//
// Node 22+ runs this directly via type-stripping; only erasable type
// syntax is used. Paths resolve from this file's location, so the caller's
// working directory does not matter.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

interface BotVersion { note: string }
interface Bot { id: string; name: string; tagline: string; versions: Record<string, BotVersion> }
interface DuelLog { seed: string; hash: string; totals: number[]; result: string }
interface Engine {
  BOTS: Bot[];
  fighter(botId: string, version?: string): unknown;
  runDuel(a: unknown, b: unknown, seed: string): DuelLog;
  roundRobin(baseSeed: string, seedsPerPair: number): {
    rows: Array<{ name: string; played: number; won: number; drawn: number; lost: number; points: number; avgScore: number }>;
    duels: unknown[];
  };
  ORDERS_PER_DUEL: number;
  START_CAPACITY: number;
  COST_PER_UNIT: number;
}

const here: string = dirname(fileURLToPath(import.meta.url));
const out: string = process.argv[2] ?? process.env.OUTPUT_DIR ?? "/output";

function fail(message: string): never {
  console.error(`main.ts: error: ${message}`);
  process.exit(1);
}

function listFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...listFiles(full));
    else if (entry.isFile()) found.push(full);
  }
  return found.sort();
}

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

// ---- 1. validate the payload before touching the output directory ----
const required: string[] = [
  "game/index.html", "game/engine.js", "game/app.js", "game/style.css",
  "screenshots/1-live-duel.png", "screenshots/2-replay.png",
  "screenshots/3-leaderboard.png", "screenshots/4-version-compare.png",
];
for (const rel of required) {
  if (!existsSync(join(here, rel))) fail(`missing required file: ${rel}`);
}
for (const file of listFiles(join(here, "game"))) {
  const text = readFileSync(file, "utf8");
  if (/https?:\/\//.test(text)) {
    fail(`${relative(here, file)} contains a network URL; the app must run offline from file://`);
  }
}
for (const rel of required.filter((r) => r.endsWith(".png"))) {
  const magic = readFileSync(join(here, rel)).subarray(0, 8);
  if (magic.toString("hex") !== "89504e470d0a1a0a") fail(`${rel} is not a PNG`);
  if (statSync(join(here, rel)).size < 10_000) fail(`${rel} looks truncated (<10 KB)`);
}

// ---- 2. determinism self-check against the shipped engine ----
const require = createRequire(import.meta.url);
const engine = require(join(here, "game", "engine.js")) as Engine;
const demo1 = engine.runDuel(engine.fighter("taktik"), engine.fighter("marge"), "demo-42");
const demo2 = engine.runDuel(engine.fighter("taktik"), engine.fighter("marge"), "demo-42");
if (JSON.stringify(demo1) !== JSON.stringify(demo2) || demo1.hash !== demo2.hash) {
  fail("determinism self-check failed: same seed produced different duel logs");
}
const league = engine.roundRobin("arena-1", 5);

// ---- 3. copy payload ----
try {
  mkdirSync(out, { recursive: true });
  cpSync(join(here, "game"), join(out, "game"), { recursive: true });
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
} catch (err) {
  fail(`could not write to ${out}: ${err instanceof Error ? err.message : String(err)}`);
}

// ---- 4. dossier with real, generated values + manifest hashes ----
const manifest: Record<string, { bytes: number; sha256: string }> = {};
for (const sub of ["game", "screenshots"]) {
  for (const file of listFiles(join(out, sub))) {
    manifest[relative(out, file)] = { bytes: statSync(file).size, sha256: sha256(file) };
  }
}
const dossier = {
  name: "BotArena",
  title: "Build BotArena: a replayable duel arena for autonomous bots",
  summary:
    "Sealed-bid delivery-order duels between autonomous bots. 30 orders are played twice " +
    "with seats swapped; lowest valid bid wins, equal bids go to seat 0. Every duel is " +
    "fully replayable from its seed and carries a verifiable hash.",
  rules: {
    ordersPerDuel: engine.ORDERS_PER_DUEL,
    legs: "same 30 orders twice, seats swapped",
    startCapacity: engine.START_CAPACITY,
    costPerUnit: engine.COST_PER_UNIT,
    orderSizeRange: [1, 5],
    ceilingRange: [8, 28],
    validBid: "integer, above cost, not above ceiling, enough capacity; null = pass",
  },
  screens: [
    "Arena — live duel, play/pause/step/back, bid reveal, capacity bars, duel log",
    "Replay — reopen any duel from its seed, step order by order with explanations",
    "Leaderboard — round-robin, every pair in both seat assignments, 3/1 league points",
    "Version compare — bot vX vs vY vs the same 3 opponents on the same seeds, changed orders listed",
    "Developer — bot interface, how to add a bot, JSON export/import with validation",
  ],
  bots: engine.BOTS.map((b) => ({
    id: b.id, name: b.name, tagline: b.tagline,
    versions: Object.fromEntries(Object.entries(b.versions).map(([v, def]) => [v, def.note])),
  })),
  determinismExample: {
    bots: ["taktik v1", "marge v1"], seed: demo1.seed,
    totals: demo1.totals, result: demo1.result, hash: demo1.hash,
    note: "Re-running this seed in the app reproduces this exact hash.",
  },
  leaderboardSnapshot: {
    baseSeed: "arena-1", seedsPerPair: 5, duels: league.duels.length,
    rows: league.rows.map((r) => ({
      bot: r.name, played: r.played, won: r.won, drawn: r.drawn, lost: r.lost,
      points: r.points, avgScore: r.avgScore,
    })),
  },
  howToRun: "Open game/index.html in desktop Chrome (file:// works, no network, no build step).",
  deepLinkExample: "game/index.html?screen=replay&seed=demo-42&a=taktik&b=marge&step=42",
  tests: "node tests/engine.test.js",
  manifest,
};
writeFileSync(join(out, "dossier.json"), JSON.stringify(dossier, null, 2) + "\n");

console.log(`BotArena: game/, screenshots/ and dossier.json written to ${out}`);
console.log(`determinism self-check ok (demo-42 hash ${demo1.hash}, totals ${demo1.totals.join(":")})`);
