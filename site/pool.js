// Pool rules. Pure functions, shared by the page and the line-locking script.

export const ESPN_URL =
  "https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?seasontype=3&week=1&dates=2026&limit=200";

/** No hook -> shave a half point. Pick'em -> home team becomes a 0.5 favorite. */
export function poolLine({ fav, pts }, homeTeam) {
  if (pts === 0) return { fav: homeTeam, pts: 0.5 };
  return { fav, pts: Number.isInteger(pts) ? pts - 0.5 : pts };
}

/** Team that covered. `line.pts` always has a hook, so there are no pushes. */
export function coveredBy(line, [a, b], score) {
  const dog = line.fav === a ? b : a;
  return score[line.fav] - score[dog] > line.pts ? line.fav : dog;
}

/** 11:30 AM Eastern on the day of the game. Every playoff date is in standard time (UTC-5). */
export function lockTime(start) {
  const et = new Date(new Date(start).getTime() - 5 * 3600e3);
  return new Date(Date.UTC(et.getUTCFullYear(), et.getUTCMonth(), et.getUTCDate(), 16, 30));
}

/** ESPN scoreboard JSON -> { eventId: { start, state, detail, home, teams, score, odds } } */
export function parseEspn(json, teams) {
  const byEspn = Object.fromEntries(Object.entries(teams).map(([k, t]) => [t.espn, k]));
  const out = {};
  for (const e of json.events ?? []) {
    const c = e.competitions[0];
    const side = (w) => c.competitors.find((x) => x.homeAway === w);
    const home = byEspn[side("home")?.team.id] ?? null;
    const away = byEspn[side("away")?.team.id] ?? null;
    const type = (c.status ?? e.status).type;
    const ev = {
      start: e.date, state: type.state, completed: !!type.completed, detail: type.shortDetail,
      home, teams: [home, away].filter(Boolean), score: null, odds: null,
      tv: (c.broadcasts ?? []).flatMap((b) => b.names).join("/"),
    };
    if (home && away && type.state !== "pre")
      ev.score = { [home]: Number(side("home").score), [away]: Number(side("away").score) };
    const o = c.odds?.[0];
    // ESPN's `spread` is from the home team's side: negative = home favored.
    if (home && away && o && typeof o.spread === "number")
      ev.odds = {
        fav: o.spread > 0 ? away : home, pts: Math.abs(o.spread),
        source: o.provider?.name ?? "unknown",
      };
    out[e.id] = ev;
  }
  return out;
}

/** Walk the bracket in order, settling every finished game. */
export function resolve(data, espn = {}) {
  const firstOwner = {};
  for (const [o, ts] of Object.entries(data.owners)) for (const t of ts) firstOwner[t] = o;
  const games = {};
  for (const g of data.games) {
    const slots = g.slots.map((s) => {
      if (!s.startsWith("@")) return { team: s, owner: firstOwner[s], takeover: false };
      const f = games[s.slice(1)];
      if (f.winner) return { team: f.winner, owner: f.nextOwner, takeover: f.takeover };
      // Same person on both sides: we already know who moves on, just not with which team.
      return { team: null, owner: f.sameOwner ? f.slots[0].owner : null, takeover: false, from: f.id };
    });
    const pair = slots.map((s) => s.team);
    const known = pair.filter(Boolean);
    const ids = [g.espn].flat();
    // A semifinal's bowl isn't known up front: match it by the teams ESPN puts in it.
    const espnId = ids.length === 1 ? ids[0]
      : ids.find((id) => known.some((t) => espn[id]?.teams.includes(t)));
    const ev = espn[espnId];
    const ready = known.length === 2;
    const out = {
      ...g, espnId, slots, ready, start: ev?.start ?? g.start, tv: ev?.tv ?? "",
      detail: ev?.detail ?? "", state: "pre", score: null, winner: null, covered: null,
      nextOwner: null, takeover: false,
      sameOwner: !!slots[0].owner && slots[0].owner === slots[1].owner,
      line: data.lines[g.id]?.locked ? data.lines[g.id] : null,
      liveOdds: ev?.odds ?? null,
    };
    if (ready) {
      const saved = data.finals[g.id];
      const match = ev && pair.every((t) => ev.teams.includes(t));
      if (saved) { out.state = "post"; out.score = saved; }
      else if (match && ev.score) {
        out.state = ev.completed ? "post" : ev.state === "post" ? "in" : ev.state;
        out.score = ev.score;
      }
      if (out.score && out.line) out.covered = coveredBy(out.line, pair, out.score);
      if (out.state === "post" && (out.covered || out.sameOwner)) {
        const [a, b] = pair;
        out.winner = out.score[a] > out.score[b] ? a : b;
        const own = (t) => slots.find((s) => s.team === t).owner;
        out.nextOwner = out.sameOwner ? slots[0].owner : own(out.covered);
        out.takeover = out.nextOwner !== own(out.winner);
      }
    }
    games[g.id] = out;
  }
  return games;
}

/** Who is still alive, and with what. */
export function standings(data, games) {
  const rows = Object.fromEntries(
    Object.keys(data.owners).map((o) => [o, { owner: o, teams: [], covers: 0, takeovers: 0, champ: false }]));
  for (const g of Object.values(games)) {
    if (g.winner) {
      const r = rows[g.nextOwner];
      if (!g.sameOwner) r.covers++;
      if (g.takeover) r.takeovers++;
      if (g.round === 4) r.champ = true;
    } else {
      for (const s of g.slots)
        if (s.team) rows[s.owner].teams.push({ team: s.team, game: g.id, takeover: s.takeover });
    }
  }
  return Object.values(rows).sort((a, b) =>
    b.champ - a.champ || b.teams.length - a.teams.length || b.covers - a.covers);
}
