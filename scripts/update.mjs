// Locks pool lines at 11:30 AM ET on game day and records final scores in site/data.json.
//   node scripts/update.mjs          one pass
//   node scripts/update.mjs --wait   if a lock is coming within 90 minutes, wait for it
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { ESPN_URL, parseEspn, resolve, poolLine, lockTime } from "../site/pool.js";

const FILE = new URL("../site/data.json", import.meta.url);

/** Mutates data; returns a list of what changed. `now` is injectable for tests. */
export function apply(data, espn, now) {
  const log = [];
  for (const g of Object.values(resolve(data, espn))) {
    const ev = espn[g.espnId];
    if (!g.ready || !ev || !g.slots.every((s) => ev.teams.includes(s.team))) continue;
    if (!data.lines[g.id]?.locked && ev.state === "pre" &&
        now >= lockTime(ev.start) && now < new Date(ev.start)) {
      if (!ev.odds) { log.push(`WARNING ${g.id}: no line on ESPN`); continue; }
      const { source, ...raw } = ev.odds;
      data.lines[g.id] = { ...poolLine(raw, ev.home), raw, source, lockedAt: now.toISOString(), locked: true };
      log.push(`${g.id}: locked ${data.lines[g.id].fav} -${data.lines[g.id].pts} (${source})`);
    }
    if (!data.finals[g.id] && ev.completed && ev.score) {
      data.finals[g.id] = ev.score;
      log.push(`${g.id}: final ${JSON.stringify(ev.score)}`);
    }
  }
  return log;
}

export function nextLock(data, espn, now) {
  const times = Object.values(resolve(data, espn))
    .filter((g) => g.ready && g.start && !data.lines[g.id]?.locked)
    .map((g) => lockTime(g.start)).filter((t) => t > now);
  return times.length ? new Date(Math.min(...times)) : null;
}

async function pull(teams) {
  const r = await fetch(ESPN_URL);
  if (!r.ok) throw new Error(`ESPN returned ${r.status}`);
  return parseEspn(await r.json(), teams);
}

async function main() {
  const data = JSON.parse(await readFile(FILE, "utf8"));
  const log = [];
  let espn = await pull(data.teams);
  log.push(...apply(data, espn, new Date()));
  if (process.argv.includes("--wait")) {
    const t = nextLock(data, espn, new Date());
    const ms = t ? t - Date.now() : Infinity;
    if (ms < 90 * 60e3) {
      console.log(`waiting for ${t.toISOString()}`);
      await new Promise((ok) => setTimeout(ok, ms + 1000));
      for (let i = 0; i < 10; i++) {
        try {
          espn = await pull(data.teams);
          const l = apply(data, espn, new Date());
          log.push(...l);
          if (!l.some((x) => x.startsWith("WARNING"))) break;
        } catch (e) { console.log(String(e)); }
        await new Promise((ok) => setTimeout(ok, 60e3));
      }
    }
  }
  if (log.some((l) => !l.startsWith("WARNING"))) await writeFile(FILE, JSON.stringify(data, null, 2) + "\n");
  console.log(log.join("\n") || "nothing to do");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
