import { ESPN_URL, parseEspn, resolve, standings, poolLine, lockTime } from "./pool.js";

const $ = (s) => document.querySelector(s);
const ROUNDS = ["", "First round", "Quarterfinals", "Semifinals", "Championship"];
const SHORT = ["", "Round 1", "Quarters", "Semis", "Final"];
const demo = new URLSearchParams(location.search).has("demo");
let data, espn = {}, round = null, espnDown = false;

const logo = (t) => `https://a.espncdn.com/i/teamlogos/ncaa/500-dark/${data.teams[t].espn}.png`;
const when = (d, o) => new Date(d).toLocaleString("en-US", { timeZone: "America/New_York", ...o });
const day = (d) => when(d, { weekday: "short", month: "short", day: "numeric" });
const time = (d) => when(d, { hour: "numeric", minute: "2-digit" }) + " ET";

function bar(slot, g, games) {
  if (!slot.team) {
    const f = games[slot.from];
    const names = f.slots.map((s) => s.team);
    const text = names.every(Boolean) ? `${names.join(" / ")} winner` : `${f.round === 3 ? "Semifinal" : f.label} winner`;
    return `<div class="bar tbd">${slot.owner ? `<span class="owner">${slot.owner}</span>` : ""}<span class="abbr">${text}</span></div>`;
  }
  const t = data.teams[slot.team], cls = ["bar"];
  if (g?.covered && !g.sameOwner) cls.push(g.covered === slot.team ? "covered" : "missed");
  if (g?.winner && g.winner !== slot.team) cls.push("out");
  return `<div class="${cls.join(" ")}" style="--team:${t.color}">
    <img class="mark" src="${logo(slot.team)}" alt=""><img class="logo" src="${logo(slot.team)}" alt="">
    <span class="owner">${slot.owner}</span><span class="abbr">${t.name}</span>
    ${slot.takeover ? `<span class="take" role="img" aria-label="Taken over" title="${slot.owner} took over ${t.name}">⇄</span>` : ""}
    ${g?.score ? `<span class="score">${g.score[slot.team]}</span>` : ""}<span class="seed">${t.seed}</span></div>`;
}

function lineRow(g) {
  let left = "";
  if (g.line) left = `<b>${g.line.fav} -${g.line.pts}</b>`;
  else if (g.ready && g.state !== "pre") left = "No line set";
  else if (g.liveOdds) {
    const home = espn[g.espnId].home, l = poolLine(g.liveOdds, home);
    left = `${l.fav} -${l.pts} <span title="Locks 11:30 AM ET on game day">(not locked)</span>`;
  }
  let right = "";
  if (g.state === "post") right = "Final";
  else if (g.state === "in") right = `<span class="live">${g.detail}</span>`;
  else if (g.start) right = `${day(g.start)}, ${time(g.start)}`;
  return `<div class="line"><span>${left}</span><span>${right}</span></div>`;
}

function bracket(games) {
  const all = Object.values(games);
  round ??= all.find((g) => !g.winner)?.round ?? 4;
  const col = (r) => `<section class="round ${r === round ? "show" : ""}"><h2>${ROUNDS[r]}</h2><div class="games">
    ${all.filter((g) => g.round === r).map((g) => {
      const label = [g.round === 3 && g.espnId ? (g.espnId === "401874300" ? "Orange Bowl" : "Sugar Bowl") : g.label, g.state === "pre" && g.tv].filter(Boolean).join(" · ");
      return `<div class="cell r${r}">${label ? `<div class="label">${label}</div>` : ""}${bar(g.slots[0], g, games)}${lineRow(g)}${bar(g.slots[1], g, games)}</div>`;
    }).join("")}</div></section>`;
  return `<p class="note">Lines are DraftKings, via ESPN. They lock at 11:30 AM ET on game day. ⇄ means the team was taken over.</p>
    <div class="pills">${[1, 2, 3, 4].map((r) => `<button data-r="${r}" class="${r === round ? "on" : ""}">${SHORT[r]}</button>`).join("")}</div>
    <div class="bracket">${[1, 2, 3, 4].map(col).join("")}</div>`;
}

function leaderboard(games) {
  const rows = standings(data, games);
  return `<div class="narrow"><h2>Leaderboard</h2>${rows.map((r) => {
    const dead = !r.teams.length && !r.champ;
    return `<div class="row ${dead ? "dead" : ""} ${r.champ ? "champ" : ""}"><span class="owner">${r.champ ? "🏆 " : ""}${r.owner}</span>
      <div class="bars">${r.champ ? `Wins the $${data.pot} pot` : dead ? "Eliminated" : r.teams.map((t) => bar({ ...t, owner: "" }, null, games)).join("")}</div>
      <span class="stat">${r.covers} ${r.covers === 1 ? "cover" : "covers"}<br>${r.takeovers} ${r.takeovers === 1 ? "takeover" : "takeovers"}</span></div>`;
  }).join("")}</div>`;
}

const draft = () => `<div class="narrow"><h2>Draft</h2><p class="note">The teams everyone started with.</p>
  ${Object.entries(data.owners).map(([o, ts]) => `<div class="row"><span class="owner">${o}</span><div class="bars">${ts.map((t) => bar({ team: t, owner: "" }, null, {})).join("")}</div></div>`).join("")}</div>`;

const rules = () => `<div class="narrow rules"><h2>Rules</h2>
  <h3>Basics</h3><ul><li>Six participants, $25 buy-in, $${data.pot} pot.</li></ul>
  <h3>Draft</h3><ul><li>Draft order is randomly drawn, 1 through 6.</li><li>The first person can pick any team. The order reverses in the second round.</li></ul>
  <h3>Format</h3><ul><li>Every game is judged against the spread.</li>
  <li>If your team loses but covers, you take over the winning team. For example, you have Indiana as a 6.5-point underdog and they lose to Notre Dame by 3. You win the matchup and own Notre Dame in the next round.</li>
  <li>If you own both teams in a game, you keep the winner.</li></ul>
  <h3>Lines</h3><ul><li>Lines are DraftKings, as shown on ESPN, and lock at 11:30 AM ET on the day of the game.</li>
  <li>A line without a hook drops by a half point. A 7-point line becomes -6.5 for the favorite and +6.5 for the underdog.</li>
  <li>In a pick'em, the designated home team becomes a 0.5-point favorite.</li></ul>
  <h3>Payout</h3><ul><li>Whoever owns the team that covers in the national championship wins the entire pot.</li></ul></div>`;

function render() {
  const games = resolve(data, espn);
  const page = location.hash.slice(1) || "bracket";
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("on", a.hash === "#" + page));
  $("#app").innerHTML = (({ bracket, draft, leaderboard, rules })[page] ?? bracket)(games);
  const n = $("#notice");
  n.hidden = !(demo || espnDown);
  n.textContent = demo ? "Sample results, not real scores" : "Live scores aren't loading right now. Retrying.";
  return games;
}

async function refresh() {
  try {
    if (demo) { data = await (await fetch("demo.json")).json(); }
    else {
      const [d, e] = await Promise.allSettled([
        fetch("data.json", { cache: "no-store" }).then((r) => { if (!r.ok) throw r.status; return r.json(); }),
        fetch(ESPN_URL).then((r) => { if (!r.ok) throw r.status; return r.json(); })]);
      if (d.status === "fulfilled") data = d.value;
      espnDown = e.status === "rejected";
      if (!espnDown && data) espn = parseEspn(e.value, data.teams);
    }
    if (!data) throw new Error("no data");
    const games = render();
    const now = Date.now();
    const busy = Object.values(games).some((g) => g.state === "in" ||
      (g.start && !g.winner && now > lockTime(g.start) - 6e5 && now < +new Date(g.start) + 5 * 3600e3));
    if (!demo) setTimeout(refresh, busy ? 30e3 : 300e3);
  } catch (err) {
    console.error(err);
    if (!data) $("#app").innerHTML = `<p class="empty">The bracket didn't load. Refresh to try again.</p>`;
    setTimeout(refresh, 30e3);
  }
}

addEventListener("hashchange", () => data && render());
$("#app").addEventListener("click", (e) => {
  const b = e.target.closest("[data-r]");
  if (b) { round = +b.dataset.r; render(); }
});
refresh();
