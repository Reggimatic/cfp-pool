import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { poolLine, coveredBy, lockTime, resolve, standings } from "../site/pool.js";
import { apply, nextLock } from "../scripts/update.mjs";

const fresh = () => {
  const d = JSON.parse(readFileSync(new URL("../site/data.json", import.meta.url)));
  d.lines = {}; d.finals = {}; return d;
};
const play = (d, id, fav, pts, score) => { d.lines[id] = { fav, pts, locked: true }; d.finals[id] = score; };

test("half-point and pick'em rules", () => {
  assert.deepEqual(poolLine({ fav: "ND", pts: 7 }, "ND"), { fav: "ND", pts: 6.5 });
  assert.deepEqual(poolLine({ fav: "ND", pts: 6.5 }, "IU"), { fav: "ND", pts: 6.5 });
  assert.deepEqual(poolLine({ fav: "ND", pts: 1 }, "IU"), { fav: "ND", pts: 0.5 });
  assert.deepEqual(poolLine({ fav: "ND", pts: 0 }, "IU"), { fav: "IU", pts: 0.5 });
});
test("rules example: IU +6.5 loses by 3 and covers", () => {
  const l = { fav: "ND", pts: 6.5 };
  assert.equal(coveredBy(l, ["ND", "IU"], { ND: 20, IU: 17 }), "IU");
  assert.equal(coveredBy(l, ["ND", "IU"], { ND: 24, IU: 17 }), "ND");
  assert.equal(coveredBy(l, ["ND", "IU"], { ND: 10, IU: 17 }), "IU");
});
test("lock is 11:30 ET on the ET game day", () => {
  assert.equal(lockTime("2026-12-19T01:00Z").toISOString(), "2026-12-18T16:30:00.000Z");
  assert.equal(lockTime("2026-12-19T17:00Z").toISOString(), "2026-12-19T16:30:00.000Z");
  assert.equal(lockTime("2027-01-02T01:00Z").toISOString(), "2027-01-01T16:30:00.000Z");
});
test("takeover moves the winning team to the covering owner", () => {
  const d = fresh(); play(d, "r1d", "TENN", 4.5, { TENN: 24, IOWA: 21 });
  const g = resolve(d);
  assert.equal(g.r1d.winner, "TENN"); assert.equal(g.r1d.takeover, true);
  assert.deepEqual(g.qfd.slots[1], { team: "TENN", owner: "Rob", takeover: true });
});
test("same owner both sides keeps the winner, and is known before kickoff", () => {
  const d = fresh();
  assert.equal(resolve(d).qfa.slots[1].owner, "Craig");
  play(d, "r1a", "IU", 1.5, { IU: 20, BYU: 19 });
  const s = resolve(d).qfa.slots[1];
  assert.equal(s.team, "IU"); assert.equal(s.owner, "Craig"); assert.equal(s.takeover, false);
});
test("a final with no locked line does not settle", () => {
  const d = fresh(); d.finals.r1b = { TEX: 40, BOIS: 3 };
  assert.equal(resolve(d).r1b.winner, null);
});
test("title goes to the owner who covers, even if that team loses", () => {
  const d = fresh();
  play(d, "r1a", "IU", 1.5, { IU: 30, BYU: 10 }); play(d, "r1b", "TEX", 18.5, { TEX: 40, BOIS: 3 });
  play(d, "r1c", "MIA", 7.5, { MIA: 30, TTU: 10 }); play(d, "r1d", "TENN", 4.5, { TENN: 30, IOWA: 10 });
  play(d, "qfa", "UGA", 3.5, { UGA: 30, IU: 10 }); play(d, "qfb", "TEX", 3.5, { WAKE: 3, TEX: 20 });
  play(d, "qfc", "UTAH", 3.5, { UTAH: 30, MIA: 10 }); play(d, "qfd", "ND", 3.5, { ND: 30, TENN: 10 });
  play(d, "sfa", "UGA", 3.5, { UGA: 30, TEX: 10 }); play(d, "sfb", "ND", 3.5, { UTAH: 3, ND: 20 });
  play(d, "ncg", "UGA", 6.5, { UGA: 23, ND: 20 });
  const s = standings(d, resolve(d));
  assert.equal(s[0].owner, "Rob"); assert.equal(s[0].champ, true);
  assert.equal(s.filter((r) => r.champ).length, 1);
});

const ev = (o = {}) => ({ start: "2026-12-19T17:00Z", state: "pre", completed: false, home: "TENN",
  teams: ["TENN", "IOWA"], score: null, odds: { fav: "TENN", pts: 4, source: "DraftKings" }, ...o });
const at = (hm) => new Date(`2026-12-19T${hm}:00Z`);
test("locks only between 11:30 and kickoff, once", () => {
  const d = fresh(), E = { "401874296": ev() };
  assert.equal(apply(d, E, at("16:29")).length, 0);
  assert.equal(nextLock(d, E, at("16:00")).toISOString(), "2026-12-19T16:30:00.000Z");
  assert.equal(apply(d, E, at("16:30")).length, 1);
  assert.equal(d.lines.r1d.pts, 3.5); assert.equal(d.lines.r1d.raw.pts, 4);
  E["401874296"].odds.pts = 9;
  apply(d, E, at("16:45")); assert.equal(d.lines.r1d.pts, 3.5);
  assert.equal(apply(fresh(), { "401874296": ev() }, at("17:00")).length, 0);
  assert.equal(apply(fresh(), { "401874296": ev({ state: "in" }) }, at("16:59")).length, 0);
});
test("semifinal finds its bowl from the teams", () => {
  const d = fresh();
  play(d, "r1a", "IU", 1.5, { IU: 30, BYU: 10 }); play(d, "qfa", "UGA", 3.5, { UGA: 30, IU: 10 });
  const E = { "401874301": ev({ teams: ["UGA"], start: "2027-01-16T00:30Z" }), "401874300": ev({ teams: [] }) };
  const g = resolve(d, E);
  assert.equal(g.sfa.espnId, "401874301"); assert.equal(g.sfb.espnId, undefined);
});
