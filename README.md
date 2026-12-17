# Arab Heroes · Detonation (أبطال العرب · التفجير)

Tournament website for the Delta Force **Detonation 5v5** community tournament, in Arabic and English.

- **Public site:** home, brackets, schedule, teams with stats, players, match pages, rules, team registration, and the live team draw.
- **Moderators:** set up the tournament format, run the live draw, seed and edit brackets, run matches and report scores, and manage teams and logos (including bulk logo import).
- **Admins:** everything moderators can do, plus staff accounts, site settings and branding, the activity log, and backups.

Everything updates live: when staff report a score, every open page refreshes on its own.

---

## 1. Run it on your computer

You need **Node.js 22.13 or newer** (<https://nodejs.org>, pick the LTS version).

Open a terminal in this folder, then:

```powershell
npm install
```

```powershell
npm run build
```

```powershell
npm start
```

Open <http://localhost:3000>.

While you change the code, use `npm run dev` instead of `npm run build` and `npm start`. It reloads the page as you edit.

### Create the first admin

The first time the server starts, the terminal prints a box with a **setup code**. Go to <http://localhost:3000/staff>, enter that code, and choose your username and password. That account is the first admin. The setup screen disappears once an account exists.

Then add your moderators in **Staff → Staff accounts**. Each one gets a temporary password, shown once, and chooses their own password at first sign-in.

### Try it with demo data (optional)

```powershell
npm run demo
```

This adds 22 sample teams, a format, and a group stage with some results. Run it **before** adding real teams. To replace existing teams and brackets (staff accounts are kept):

```powershell
npm run demo -- --force
```

To get 22 teams and a format ready for a practice live draw:

```powershell
npm run demo -- --force --draw
```

Before the real event, delete the demo teams in **Staff → Teams**, or start with an empty `data` folder.

---

## 2. Running the tournament, step by step

1. **Site settings** (admin): tournament name, dates, prize, maps, Discord and stream links. The Arab Heroes logo is built in; upload a logo only if you want to replace it.
2. **Format:** pick a preset (Groups → Double elimination is recommended for 22 teams) or build your own stages. The preview on the right shows the bracket and how long it will take.
3. **Teams:** approve registrations or add teams yourself. Use **Import logos** to drop in all 22 logos at once; each file name becomes the team name (for example `Desert Wolves.png`).
4. **Team draw:** see section 3.
5. **Brackets:** check the seeding, then press **Start stage**. Matches are created right away.
6. **Match desk:** go live with a match, then report the score map by map. Winners move forward automatically.
7. When the group stage ends, open the next stage, press **Pull qualified teams**, and start it.

Mistakes are fixable. **Edit match** changes any result, and the bracket after it is recalculated.

---

## 3. Live team draw on stream

The draw places one team at a time, picked at random by the server, into the first stage's groups or bracket.

1. In **Staff → Team draw**, copy the **broadcast link**. It looks like `https://your-site/draw?broadcast=1`.
2. In OBS, add a **Browser** source with that link and set the size to **1920 × 1080**.
3. Press **Start the draw**, then **Draw next team** (or the Space key) for each team. Each pick plays a short animation, about 5 seconds, before the next one is allowed.
4. **Undo last pick** takes back the last pick. **Reset draw** starts over.
5. When all teams are drawn, press **Start stage**.

Viewers can also watch at `/draw` on the website.

---

## 4. Put it online

Any host that runs Node.js works: a VPS, [Railway](https://railway.app) or [Render](https://render.com), for example.

- **Build command:** `npm install && npm run build`
- **Start command:** `npm start`

All data lives in one folder: the database plus uploaded images. **It must be on persistent storage** (a "volume" or "disk" on Railway/Render), or everything is lost when the server restarts.

| Setting | What it does |
| --- | --- |
| `DATA_DIR` | Folder for the database and uploads. Point it at your persistent volume, for example `/data`. Default: `./data`. |
| `PORT` | Port to listen on. Most hosts set this for you. Default: `3000`. |
| `TRUST_PROXY` | Set to `1` when the site sits behind a proxy or load balancer (Railway, Render, Nginx, Cloudflare). It keeps rate limits and secure cookies working. |
| `SETUP_CODE` | Optional. Fixes the first-admin setup code instead of reading it from the logs. Remove it after you create the admin. |

Use HTTPS in production. Railway and Render provide it automatically.

### View-only copy on GitHub Pages

GitHub Pages can host the view-only version: brackets, schedule, teams, rules and the draw page, with no staff sign-in, live updates or registration.

1. Push this project to a public GitHub repository, with `main` as the branch.
2. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Each push to `main` rebuilds the site and publishes it (see `.github/workflows/pages.yml`). It appears at `https://<user>.github.io/<repo>/`.

The data it shows is `static-site/state.json`. To change teams, results or text, edit that file and push. See `static-site/README.md`.
To let a friend push changes, add them in **Settings → Collaborators**.

### Backups

- **Staff → Backup & reset → Download backup** saves settings, rules, teams and brackets as one file. Restore it from the same page.
- That file does **not** include images (logos, player photos) or staff accounts. To keep everything, also copy the whole `DATA_DIR` folder, especially `uploads`.

---

## 5. Project layout

| Path | What's inside |
| --- | --- |
| `server/` | Express server: API, sign-in, live updates, draw, demo data |
| `shared/engine.js` | Bracket engine: single and double elimination, groups, Swiss, standings, tiebreakers. Tests: `npm run test:engine` |
| `src/pages/` | Public pages |
| `src/staff/` | Staff area (moderators and admins) |
| `src/lib/ar.js` | Arabic translations. English text is the key. |
| `public/brand/` | Built-in tournament logo, key art and Delta ticket art |
| `static-site/` | Data and draw page for the view-only copy (GitHub Pages) |

---

## Credits

- Arabic headline font: **MT Nitro Display** by MTTypeFoundry (<https://t.me/MTtypefoundry>), free for personal and commercial use, via [arfonts.net](https://www.arfonts.net/mt-nitro-font).
- Latin font: **Chakra Petch** by Cadson Demak. Arabic body font: **Changa** by Eduardo Tunni. Both are under the SIL Open Font License.
- Delta Force is a trademark of its owners. This is a community tournament site and is not affiliated with them.
