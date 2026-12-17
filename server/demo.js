// Fills the site with 22 demo teams, a "Groups → Double Elimination" format and some results.
// Usage:  npm run demo                    (only when there are no teams yet)
//         npm run demo -- --force         (wipes teams + stages first)
//         npm run demo -- --force --draw  (teams + format only, ready for a live draw)
import crypto from 'node:crypto';
import { db, getTeams, insertTeam, getStages, saveStage, kvSet, tx } from './db.js';
import { setFormat, syncStages, startStage } from './tournament.js';
import { resolveStage, bestOfFor } from '../shared/engine.js';

const force = process.argv.includes('--force');
if (getTeams().length && !force) {
  console.log('There are already teams. Run "npm run demo -- --force" to replace them with demo data.');
  process.exit(0);
}

const TEAMS = [
  ['Desert Vipers', 'DV', 'SA'], ['Atlas Wolves', 'ATW', 'MA'], ['Nile Hawks', 'NH', 'EG'], ['Gulf Phantoms', 'GP', 'AE'],
  ['Levant Lions', 'LVL', 'JO'], ['Najd Knights', 'NJK', 'SA'], ['Sahara Scorpions', 'SSC', 'DZ'], ['Babylon Raiders', 'BBR', 'IQ'],
  ['Oasis Ghosts', 'OG', 'QA'], ['Carthage Legion', 'CTL', 'TN'], ['Dune Hunters', 'DH', 'KW'], ['صقور الشمال', 'SQR', 'SA'],
  ['Jebel Titans', 'JT', 'OM'], ['Corniche Kings', 'CK', 'LB'], ['Sinai Shadows', 'SNS', 'EG'], ['Ruby Wolves', 'RW', 'BH'],
  ['Petra Guardians', 'PG', 'JO'], ['Medina Strikers', 'MS', 'SA'], ['Red Sand', 'RS', 'LY'], ['نمور الخليج', 'NMR', 'KW'],
  ['Kasbah Crew', 'KBC', 'MA'], ['Hejaz Riders', 'HJR', 'SA'],
];
const NAMES = ['Falcon', 'Rami', 'Zayed', 'Ghost', 'Shadow', 'Najm', 'Viper', 'Saif', 'Omar', 'Tariq', 'Hawk', 'Nox', 'Karim',
  'Blaze', 'Yousef', 'Raad', 'Sniper', 'Faris', 'Badr', 'Layth', 'Storm', 'Hamza', 'Ziad', 'Wolf', 'Adel', 'Majed', 'Reaper', 'Fahad'];
const CLS = ['assault', 'support', 'engineer', 'recon'];

let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (a) => a[Math.floor(rand() * a.length)];

tx(() => {
  if (force) db.exec('DELETE FROM teams; DELETE FROM stages;');
  for (const [name, tag, country] of TEAMS) {
    const n = rand() < 0.4 ? 6 : 5;
    const used = new Set();
    const roster = [];
    for (let i = 0; i < n; i++) {
      let ign;
      do ign = `${pick(NAMES)}${rand() < 0.5 ? Math.floor(rand() * 99) : ''}`; while (used.has(ign));
      used.add(ign);
      roster.push({ id: crypto.randomBytes(5).toString('hex'), ign, uid: String(100000000 + Math.floor(rand() * 899999999)), cls: CLS[i % 4], photo: null, captain: i === 0, sub: i >= 5 });
    }
    insertTeam({ name, tag, country, status: 'approved', roster, contact: { discord: `${tag.toLowerCase()}_captain` } });
  }
});

setFormat([
  { name: 'Group Stage', type: 'round_robin', config: { groups: 4, advance: 2, bestOf: 1 } },
  { name: 'Playoffs', type: 'double_elim', config: { bestOf: 3, finalBestOf: 3, grandFinalReset: true } },
]);
kvSet('formatSet', true);

if (process.argv.includes('--draw')) {
  console.log(`Demo ready: ${TEAMS.length} teams and a format. Open Staff → Draw to run the live draw.`);
  process.exit(0);
}

const [groups] = getStages();
startStage(groups);

// Schedule the group stage over three evenings and play most of it.
const base = new Date();
base.setUTCHours(17, 0, 0, 0);
base.setUTCDate(base.getUTCDate() - 1);
const maps = ['power-station', 'transit', 'shariq-manor'];
groups.matches.forEach((m) => {
  const day = Math.min(2, Math.floor((m.round - 1) / 2));
  const t = new Date(base.getTime() + day * 864e5 + ((m.round - 1) % 2) * 3600e3 + (m.group % 2) * 1800e3);
  m.scheduledAt = t.toISOString();
});
const playable = groups.matches.filter((m) => m.round <= 3);
for (const m of playable) {
  const w = rand() < 0.5 ? 0 : 1;
  const loser = Math.floor(rand() * 9);
  const r = w === 0 ? [10, loser] : [loser, 10];
  m.result = { score: w === 0 ? [1, 0] : [0, 1], games: [{ map: pick(maps), r, atk: rand() < 0.5 ? 0 : 1 }], winner: w, forfeit: null };
  void bestOfFor;
}
resolveStage(groups);
const live = groups.matches.filter((m) => m.status === 'ready').slice(0, 2);
live.forEach((m) => { m.live = true; m.stream = 'https://www.youtube.com/'; });
resolveStage(groups);
saveStage(groups);
syncStages();

console.log(`Demo ready: ${TEAMS.length} teams, group stage started with ${playable.length} results and ${live.length} live matches.`);
