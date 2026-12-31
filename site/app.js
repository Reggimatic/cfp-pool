import { ESPN_URL, parseEspn, resolve, poolLine, lockTime } from "./pool.js";

const $ = (s) => document.querySelector(s);
const ROUNDS = ["", "First round", "Quarterfinals", "Semifinals", "Championship"];
const SHORT = ["", "Round 1", "Quarters", "Semis", "NCG"];
const demo = new URLSearchParams(location.search).has("demo");
let data, espn = {}, round = null, espnDown = false;

const logo = (t) => `https://a.espncdn.com/i/teamlogos/ncaa/500-dark/${data.teams[t].espn}.png`;
const when = (d, o) => new Date(d).toLocaleString("en-US", { timeZone: "America/New_York", ...o });
const day = (d) => when(d, { weekday: "short", month: "short", day: "numeric" });
const time = (d) => when(d, { hour: "numeric", minute: "2-digit" }) + " ET";

const img = (t, cls) => `<img class="${cls}" src="${logo(t)}" alt="${cls === "mark" ? "" : data.teams[t].name}" title="${data.teams[t].name}">`;

function bar(slot, g, games) {
  if (!slot.team) {
    const f = games[slot.from];
    const teams = f.slots.map((s) => s.team);
    const text = teams.every(Boolean)
      ? `${img(teams[0], "logo")}<span class="abbr">or</span>${img(teams[1], "logo")}`
      : `<span class="abbr">${f.label} winner</span>`;
    return `<div class="bar tbd">${slot.owner ? `<span class="owner">${slot.owner}</span>` : ""}${text}</div>`;
  }
  const t = data.teams[slot.team], cls = ["bar"];
  // Winner/loser styling waits for the final score.
  if (g.state === "post") {
    if (g.covered) cls.push(g.covered === slot.team ? "covered" : "missed");
    if (g.score[slot.team] < Math.max(...Object.values(g.score))) cls.push("lost");
  }
  return `<div class="${cls.join(" ")}" style="--team:${t.color}">
    ${img(slot.team, "mark")}<span class="seed">${t.seed}</span>${img(slot.team, "logo")}
    <span class="owner">${slot.owner}</span>
    ${g.takeover && g.covered === slot.team ? `<span class="take" role="img" aria-label="Stole ${data.teams[g.winner].name}" title="${slot.owner} stole ${data.teams[g.winner].name}">⇄</span>` : ""}
    ${g.score ? `<span class="score">${g.score[slot.team]}</span>` : ""}</div>`;
}

const lockIcon = (locked) => {
  const text = locked ? "Line is locked" : "Not locked yet. Locks at 11:30 AM ET on game day";
  // Unlocked: the arm is swung out to the side of the body.
  return `<svg class="lock ${locked ? "on" : ""}" viewBox="0 0 ${locked ? 12 : 18} 16" role="img" aria-label="${text}"><title>${text}</title>
    <path d="${locked ? "M3 8V5a3 3 0 0 1 6 0V8" : "M9 8V5a3.5 3.5 0 0 1 7 0V7.5"}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
    <rect x="1" y="7.5" width="10" height="7.5" rx="1.5" fill="currentColor"/></svg>`;
};

function lineRow(g) {
  let left = "";
  if (g.line) left = `<b>${g.line.fav} -${g.line.pts}</b>${lockIcon(true)}`;
  else if (g.ready && g.state !== "pre") left = "No line set";
  else if (g.liveOdds) {
    const home = espn[g.espnId].home, l = poolLine(g.liveOdds, home);
    left = `${l.fav} -${l.pts}${lockIcon(false)}`;
  }
  let right = "";
  if (g.state === "post") right = "Final";
  else if (g.state === "in") right = `<span class="live">${g.detail}</span>`;
  else if (g.start) right = `${day(g.start)}, ${time(g.start)}`;
  else if (g.dateText) right = g.dateText;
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
  return `<div class="pills">${[1, 2, 3, 4].map((r) => `<button data-r="${r}" class="${r === round ? "on" : ""}">${SHORT[r]}</button>`).join("")}</div>
    <div class="bracket">${[1, 2, 3, 4].map(col).join("")}</div>
    <p class="note">Lines provided by DraftKings. Lines lock the day of each game at 11:30 AM ET. ⇄ indicates a team stolen by an outright loser covering the spread.</p>`;
}

function draft() {
  const owners = Object.entries(data.owners), n = owners.length;
  const pick = (num, t) => `<span class="pick"><span class="num">${num}.</span>${img(t, "logo")}<span>${data.teams[t].name} (${data.teams[t].seed})</span></span>`;
  return `<div class="narrow"><h2>Draft</h2>${owners.map(([o, [first, second]], i) =>
    `<div class="row"><span class="owner">${o}</span>${pick(i + 1, first)}${pick(2 * n - i, second)}</div>`).join("")}</div>`;
}

const rules = () => `<div class="narrow rules"><h2>Rules</h2>
  <h3>Basics</h3><ul><li>Six participants, $25 buy-in, $${data.pot} pot.</li></ul>
  <h3>Draft</h3><ul><li>Draft order is randomly drawn, 1 through 6.</li><li>The first person can pick any team. The order reverses in the second round.</li></ul>
  <h3>Format</h3><ul><li>Every game is judged against the spread.</li>
  <li>If your team loses but covers, you take over the winning team. For example, you have Indiana as a 6.5-point underdog and they lose to Notre Dame by 3. You win the matchup and own Notre Dame in the next round.</li></ul>
  <h3>Lines</h3><ul><li>Lines are DraftKings, as shown on ESPN, and lock at 11:30 AM ET on the day of the game.</li>
  <li>A line without a hook drops by a half point. A 7-point line becomes -6.5 for the favorite and +6.5 for the underdog.</li>
  <li>In a pick'em, the designated home team becomes a 0.5-point favorite.</li></ul>
  <h3>Payout</h3><ul><li>Whoever owns the team that covers in the national championship wins the entire pot.</li></ul></div>`;

function render() {
  const games = resolve(data, espn);
  const page = location.hash.slice(1) || "bracket";
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("on", a.hash === "#" + page));
  $("#app").innerHTML = (({ bracket, draft, rules })[page] ?? bracket)(games);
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
function showRound(r) {
  if (r < 1 || r > 4 || r === round) return;
  const dir = r > round ? "next" : "prev";
  round = r;
  render();
  $(".bracket").classList.add(dir);
}
$("#app").addEventListener("click", (e) => {
  const b = e.target.closest("[data-r]");
  if (b) showRound(+b.dataset.r);
});

// Swipe between rounds where they show one at a time.
let touch = null;
$("#app").addEventListener("touchstart", (e) => {
  touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
$("#app").addEventListener("touchend", (e) => {
  if (!touch || !$(".bracket") || !matchMedia("(max-width:900px)").matches) return;
  const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y;
  touch = null;
  if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) showRound(round + (dx < 0 ? 1 : -1));
}, { passive: true });
refresh();
