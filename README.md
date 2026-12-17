# CFP Pool

Static page for the six-person College Football Playoff pool. No database, no keys.

- `site/data.json`: owners, bracket, locked lines, final scores. Edit this to fix anything by hand.
- `site/pool.js`: the pool rules (half-points, covers, takeovers).
- `scripts/update.mjs`: locks lines at 11:30 AM ET on game day and records finals.
- `.github/workflows/update.yml`: runs the script on game days and publishes the page.

Run locally: `npm run dev`, then http://localhost:4173. Add `?demo` for sample results.
Tests: `npm test`.

**Set a line by hand:** add it under `lines` in `data.json`, keyed by the game's `id`. Include the hook.

    "r1a": { "fav": "IU", "pts": 1.5, "locked": true }
