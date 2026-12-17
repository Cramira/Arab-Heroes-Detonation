// Tournament engine — pure functions shared by the server (source of truth)
// and the browser (format builder previews, labels).
//
// A stage is a plain JSON object:
// {
//   id, idx, name, type: 'single_elim' | 'double_elim' | 'round_robin' | 'swiss',
//   config: {...}, size: N, status: 'setup' | 'live',
//   seeding: [teamId|null]  (index = seed - 1),
//   seedLabels: [string|null] (e.g. "A1" when seeded from a group stage),
//   groups: [{ name, seeds: [seed numbers] }]        (round robin only)
//   rankOverride: { [groupIndex]: [teamIds] }        (manual tiebreak order)
//   matches: [match]
// }
// A match:
// { id, bracket: 'W'|'L'|'GF'|'3P'|'G'|'S', round, pos, group?,
//   slots: [{ src, team, override? }, { ... }],
//   result: null | { score:[a,b], games:[{map, r:[a,b], atk:0|1|null}], winner:0|1, forfeit:null|0|1 },
//   live, scheduledAt, stream, bestOf (override), veto: [], conditional? }
// Slot sources: {t:'seed',s} {t:'bye'} {t:'win',m} {t:'lose',m} {t:'slot',m,i}

export const BYE = 'BYE';
export const STAGE_TYPES = ['round_robin', 'swiss', 'double_elim', 'single_elim'];

export const DEFAULT_CONFIG = {
  single_elim: { bestOf: 3, finalBestOf: 3, thirdPlace: false, advance: 1 },
  double_elim: { bestOf: 3, finalBestOf: 3, grandFinalReset: true, advance: 1 },
  round_robin: { groups: 4, advance: 2, bestOf: 1, double: false },
  swiss: { rounds: 5, advance: 8, bestOf: 1 },
};

export function defaultConfig(type) {
  return { ...DEFAULT_CONFIG[type], roundBestOf: {}, roundNames: {} };
}

export const nextPow2 = (n) => { let p = 1; while (p < n) p *= 2; return p; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Standard bracket order so seed 1 and 2 can only meet in the final. */
export function seedOrder(P) {
  let order = [1];
  while (order.length < P) {
    const n = order.length * 2;
    const next = [];
    for (const s of order) next.push(s, n + 1 - s);
    order = next;
  }
  return order;
}

function mk(id, bracket, round, pos, a, b, extra = {}) {
  return {
    id, bracket, round, pos,
    slots: [{ src: a, team: null }, { src: b, team: null }],
    result: null, live: false, scheduledAt: null, stream: null, bestOf: null, veto: [],
    ...extra,
  };
}

const Wid = (r, p) => `W${r}-${p + 1}`;
const Lid = (r, p) => `L${r}-${p + 1}`;

function buildSE(N, cfg) {
  const P = Math.max(2, nextPow2(N));
  const k = Math.log2(P);
  const order = seedOrder(P);
  const ms = [];
  for (let p = 0; p < P / 2; p++) {
    ms.push(mk(Wid(1, p), 'W', 1, p, { t: 'seed', s: order[2 * p] }, { t: 'seed', s: order[2 * p + 1] }));
  }
  for (let r = 2; r <= k; r++) {
    for (let p = 0; p < P / 2 ** r; p++) {
      ms.push(mk(Wid(r, p), 'W', r, p, { t: 'win', m: Wid(r - 1, 2 * p) }, { t: 'win', m: Wid(r - 1, 2 * p + 1) }));
    }
  }
  if (cfg.thirdPlace && k >= 2) {
    ms.push(mk('3P', '3P', k, 0, { t: 'lose', m: Wid(k - 1, 0) }, { t: 'lose', m: Wid(k - 1, 1) }));
  }
  return ms;
}

function buildDE(N, cfg) {
  const P = Math.max(4, nextPow2(N));
  const k = Math.log2(P);
  const ms = buildSE(P, { thirdPlace: false }); // seeds above N resolve to byes
  for (let p = 0; p < P / 4; p++) {
    ms.push(mk(Lid(1, p), 'L', 1, p, { t: 'lose', m: Wid(1, 2 * p) }, { t: 'lose', m: Wid(1, 2 * p + 1) }));
  }
  for (let j = 1; j <= k - 1; j++) {
    const cnt = P / 2 ** (j + 1);
    const reverse = j % 2 === 1; // reverse drop order to avoid early rematches
    for (let p = 0; p < cnt; p++) {
      const dp = reverse ? cnt - 1 - p : p;
      ms.push(mk(Lid(2 * j, p), 'L', 2 * j, p, { t: 'win', m: Lid(2 * j - 1, p) }, { t: 'lose', m: Wid(j + 1, dp) }));
    }
    if (j <= k - 2) {
      const cnt2 = P / 2 ** (j + 2);
      for (let p = 0; p < cnt2; p++) {
        ms.push(mk(Lid(2 * j + 1, p), 'L', 2 * j + 1, p, { t: 'win', m: Lid(2 * j, 2 * p) }, { t: 'win', m: Lid(2 * j, 2 * p + 1) }));
      }
    }
  }
  ms.push(mk('GF1', 'GF', 1, 0, { t: 'win', m: Wid(k, 0) }, { t: 'win', m: Lid(2 * (k - 1), 0) }));
  if (cfg.grandFinalReset) {
    ms.push(mk('GF2', 'GF', 2, 0, { t: 'slot', m: 'GF1', i: 0 }, { t: 'slot', m: 'GF1', i: 1 }, { conditional: true }));
  }
  return ms;
}

export function groupNames(G) {
  return Array.from({ length: G }, (_, g) => String.fromCharCode(65 + g));
}

/** Snake seeding: 1→A, 2→B, 3→C, 4→D, 5→D, 6→C ... */
export function snakeGroups(N, G) {
  const groups = groupNames(G).map((name) => ({ name, seeds: [] }));
  for (let s = 1; s <= N; s++) {
    const row = Math.floor((s - 1) / G);
    const col = (s - 1) % G;
    groups[row % 2 === 0 ? col : G - 1 - col].seeds.push(s);
  }
  return groups;
}

export function groupCount(cfg, N) {
  return clamp(cfg.groups | 0 || 1, 1, Math.max(1, Math.floor(N / 2)));
}

/**
 * Order in which a live draw fills seeds, so teams land slot by slot on screen:
 * groups → A1, B1, C1, D1, A2 …; brackets → top line to bottom line (byes skipped);
 * swiss → match 1 home, match 1 away, match 2 home …
 */
export function drawOrder(type, config, N) {
  const cfg = { ...DEFAULT_CONFIG[type], ...config };
  if (type === 'round_robin') {
    const groups = snakeGroups(N, groupCount(cfg, N));
    const out = [];
    const longest = Math.max(0, ...groups.map((g) => g.seeds.length));
    for (let i = 0; i < longest; i++) for (const g of groups) if (g.seeds[i]) out.push(g.seeds[i]);
    return out;
  }
  if (type === 'swiss') {
    const half = Math.floor(N / 2);
    const out = [];
    for (let i = 0; i < half; i++) out.push(i + 1, i + 1 + half);
    if (N % 2) out.push(N);
    return out;
  }
  const P = type === 'double_elim' ? Math.max(4, nextPow2(N)) : Math.max(2, nextPow2(N));
  return seedOrder(P).filter((s) => s <= N);
}

/** Where a seed sits on screen: {kind:'group', group, index} or {kind:'match', matchId, num, slot}. */
export function seedPlace(stage, seed) {
  if (stage.type === 'round_robin') {
    for (const [gi, g] of (stage.groups || []).entries()) {
      const i = g.seeds.indexOf(seed);
      if (i > -1) return { kind: 'group', group: g.name, groupIndex: gi, index: i };
    }
    return null;
  }
  const first = stage.matches.filter((m) => (m.round === 1) && (m.bracket === 'W' || m.bracket === 'S'));
  for (const m of first) {
    const i = m.slots.findIndex((s) => s.src.t === 'seed' && s.src.s === seed);
    if (i > -1) return { kind: 'match', matchId: m.id, pos: m.pos, slot: i };
  }
  return null;
}

function buildRR(N, cfg) {
  const G = groupCount(cfg, N);
  const groups = snakeGroups(N, G);
  const ms = [];
  groups.forEach((grp, g) => {
    const list = [...grp.seeds];
    if (list.length % 2) list.push(null);
    const n = list.length;
    const rounds = n - 1;
    const legs = cfg.double ? 2 : 1;
    let arr = [...list];
    const schedule = [];
    for (let r = 0; r < rounds; r++) {
      const pairs = [];
      for (let i = 0; i < n / 2; i++) {
        let a = arr[i], b = arr[n - 1 - i];
        if (r % 2 === 1 && i === 0) [a, b] = [b, a];
        pairs.push([a, b]);
      }
      schedule.push(pairs);
      arr = [arr[0], arr[n - 1], ...arr.slice(1, n - 1)];
    }
    for (let leg = 0; leg < legs; leg++) {
      schedule.forEach((pairs, r) => {
        let pos = 0;
        pairs.forEach(([a, b]) => {
          if (a == null || b == null) return;
          const [x, y] = leg === 1 ? [b, a] : [a, b];
          const round = leg * rounds + r + 1;
          ms.push(mk(`G${g + 1}-${round}-${pos + 1}`, 'G', round, pos, { t: 'seed', s: x }, { t: 'seed', s: y }, { group: g }));
          pos++;
        });
      });
    }
  });
  return { matches: ms, groups };
}

function buildSwissRound1(N) {
  const ms = [];
  const half = Math.floor(N / 2);
  for (let i = 0; i < half; i++) {
    ms.push(mk(`S1-${i + 1}`, 'S', 1, i, { t: 'seed', s: i + 1 }, { t: 'seed', s: i + 1 + half }));
  }
  if (N % 2) ms.push(mk(`S1-${half + 1}`, 'S', 1, half, { t: 'seed', s: N }, { t: 'bye' }));
  return ms;
}

/** Minimum participants per stage type. */
export function minSize(type) {
  return type === 'double_elim' ? 3 : 2;
}

/** Build the structure of a stage for N participants (results empty). */
export function buildStructure(type, config, N) {
  const cfg = { ...DEFAULT_CONFIG[type], ...config };
  if (N < minSize(type)) return { matches: [], groups: [] };
  switch (type) {
    case 'single_elim': return { matches: buildSE(N, cfg), groups: [] };
    case 'double_elim': return { matches: buildDE(N, cfg), groups: [] };
    case 'round_robin': return buildRR(N, cfg);
    case 'swiss': return { matches: buildSwissRound1(N), groups: [] };
    default: throw new Error('Unknown stage type ' + type);
  }
}

/** How many teams leave this stage for the next one. */
export function advanceCount(stage) {
  const { type, config: cfg = {}, size } = stage;
  if (type === 'round_robin') {
    const G = clamp(cfg.groups | 0 || 1, 1, Math.max(1, Math.floor(size / 2)));
    const groups = snakeGroups(size, G);
    return groups.reduce((n, g) => n + Math.min(cfg.advance | 0, g.seeds.length), 0);
  }
  if (type === 'swiss') return clamp(cfg.advance | 0, 1, size);
  return clamp(cfg.advance | 0 || 1, 1, size);
}

export function signature(stage) {
  return JSON.stringify([stage.type, stage.size, stripMeta(stage.config)]);
}
function stripMeta(cfg = {}) {
  // round names / per-round best-of don't change the structure
  const { roundNames, roundBestOf, finalBestOf, bestOf, ...rest } = cfg;
  return rest;
}

/** Create or rebuild a stage structure, keeping schedule/stream info where ids match. */
export function rebuildStage(stage) {
  const old = new Map((stage.matches || []).map((m) => [m.id, m]));
  const { matches, groups } = buildStructure(stage.type, stage.config, stage.size);
  for (const m of matches) {
    const o = old.get(m.id);
    if (o) { m.scheduledAt = o.scheduledAt; m.stream = o.stream; m.bestOf = o.bestOf; }
  }
  stage.matches = matches;
  stage.groups = groups;
  stage.rankOverride = {};
  stage.sig = signature(stage);
  return resolveStage(stage);
}

export function bestOfFor(stage, m) {
  const cfg = stage.config || {};
  if (m.bestOf) return m.bestOf;
  const key = `${m.bracket}${m.round}`;
  if (cfg.roundBestOf && cfg.roundBestOf[key]) return cfg.roundBestOf[key];
  if (m.bracket === 'GF') return cfg.finalBestOf || cfg.bestOf || 1;
  if ((stage.type === 'single_elim') && m.bracket === 'W' && isLastRound(stage, 'W', m.round)) return cfg.finalBestOf || cfg.bestOf || 1;
  return cfg.bestOf || 1;
}

export function maxRound(stage, bracket) {
  let r = 0;
  for (const m of stage.matches) if (m.bracket === bracket && m.round > r) r = m.round;
  return r;
}
const isLastRound = (stage, bracket, round) => round === maxRound(stage, bracket);

/** Derive teams in every slot, match statuses, byes, numbering, standings. Mutates and returns stage. */
export function resolveStage(stage) {
  const byId = new Map(stage.matches.map((m) => [m.id, m]));
  const seedTeam = (s) => (s > stage.size ? BYE : stage.seeding?.[s - 1] ?? null);
  let num = 0;
  for (const m of stage.matches) {
    m.slots.forEach((slot) => {
      const s = slot.src;
      let team = null;
      if (s.t === 'seed') team = seedTeam(s.s);
      else if (s.t === 'bye') team = BYE;
      else if (s.t === 'win' || s.t === 'lose') {
        const f = byId.get(s.m);
        if (f && f.winner != null && (f.status === 'done' || f.status === 'bye')) {
          team = f.slots[s.t === 'win' ? f.winner : 1 - f.winner].team;
        }
      } else if (s.t === 'slot') {
        const f = byId.get(s.m);
        team = f ? f.slots[s.i].team : null;
      }
      if (slot.override != null) team = slot.override;
      slot.team = team;
    });
    const [a, b] = m.slots.map((x) => x.team);
    m.winner = null;
    m.status = 'pending';
    if (m.conditional) {
      const f = byId.get(m.slots[0].src.m);
      if (f && f.status === 'done' && f.winner === 0) { m.status = 'skipped'; m.num = null; continue; }
      if (!f || f.status !== 'done') { m.num = ++num; continue; }
    }
    if (a === BYE || b === BYE) {
      if (a === BYE && b === BYE) { m.status = 'bye'; m.winner = 0; }
      else if (a === BYE && b != null) { m.status = 'bye'; m.winner = 1; }
      else if (b === BYE && a != null) { m.status = 'bye'; m.winner = 0; }
    } else if (a != null && b != null) {
      if (m.result && m.result.winner != null) { m.status = 'done'; m.winner = m.result.winner; }
      else m.status = m.live ? 'live' : 'ready';
    }
    // A bye-vs-TBD slot stays pending but never shows as a real match
    m.ghost = m.status === 'bye' || (m.status === 'pending' && (a === BYE || b === BYE));
    m.num = m.ghost ? null : ++num;
  }
  stage.standings = computeStandings(stage);
  const real = stage.matches.filter((m) => !m.ghost && m.status !== 'skipped');
  stage.progress = { done: real.filter((m) => m.status === 'done').length, total: real.length };
  const swissDone = stage.type !== 'swiss' || currentSwissRound(stage) >= (stage.config?.rounds || 1);
  stage.complete = stage.status === 'live' && real.length > 0 && real.every((m) => m.status === 'done') && swissDone;
  return stage;
}

// ---------- results ----------

/** Validate & normalise a reported result. Returns {result} or {error}. */
export function normaliseResult(input, bestOf) {
  const toWin = Math.ceil(bestOf / 2);
  if (input.forfeit === 0 || input.forfeit === 1) {
    const winner = 1 - input.forfeit;
    const score = [0, 0];
    score[winner] = toWin;
    return { result: { score, games: [], winner, forfeit: input.forfeit } };
  }
  const games = (input.games || [])
    .filter((g) => g && Array.isArray(g.r) && (g.r[0] !== '' && g.r[1] !== ''))
    .map((g) => ({ map: g.map || null, r: [Math.max(0, g.r[0] | 0), Math.max(0, g.r[1] | 0)], atk: g.atk === 0 || g.atk === 1 ? g.atk : null }));
  let score;
  if (games.length) {
    for (const g of games) if (g.r[0] === g.r[1]) return { error: 'A map cannot end in a draw' };
    score = [games.filter((g) => g.r[0] > g.r[1]).length, games.filter((g) => g.r[1] > g.r[0]).length];
  } else {
    score = [Math.max(0, input.score?.[0] | 0), Math.max(0, input.score?.[1] | 0)];
  }
  if (score[0] === score[1]) return { error: 'The series needs a winner' };
  if (Math.max(...score) > toWin) return { error: `Best of ${bestOf} ends when a team wins ${toWin} maps` };
  const winner = score[0] > score[1] ? 0 : 1;
  return { result: { score, games, winner, forfeit: null } };
}

/** Matches whose teams come (directly or indirectly) from this match. */
export function downstream(stage, matchId) {
  const out = [];
  const seen = new Set([matchId]);
  const queue = [matchId];
  while (queue.length) {
    const id = queue.shift();
    for (const m of stage.matches) {
      if (seen.has(m.id)) continue;
      if (m.slots.some((s) => s.src.m === id)) { seen.add(m.id); out.push(m); queue.push(m.id); }
    }
  }
  return out;
}

export function clearResult(stage, matchId, cascade) {
  const m = stage.matches.find((x) => x.id === matchId);
  if (!m) return;
  m.result = null;
  m.live = false;
  if (cascade) for (const d of downstream(stage, matchId)) { d.result = null; d.live = false; }
  resolveStage(stage);
}

// ---------- standings ----------

function emptyRow(seed, team) {
  return { seed, team, p: 0, w: 0, l: 0, mw: 0, ml: 0, rw: 0, rl: 0, byes: 0, form: [], opp: [] };
}

function tally(rows, m) {
  const [A, B] = m.slots.map((s) => s.src.t === 'seed' ? s.src.s : null);
  if (m.status === 'bye') {
    const s = m.winner === 0 ? A : B;
    const r = rows.get(s);
    if (r) { r.w++; r.byes++; r.form.push('B'); }
    return;
  }
  if (m.status !== 'done') return;
  const ra = rows.get(A), rb = rows.get(B);
  if (!ra || !rb) return;
  const res = m.result;
  ra.p++; rb.p++;
  ra.opp.push(B); rb.opp.push(A);
  ra.mw += res.score[0]; ra.ml += res.score[1];
  rb.mw += res.score[1]; rb.ml += res.score[0];
  for (const g of res.games || []) {
    ra.rw += g.r[0]; ra.rl += g.r[1];
    rb.rw += g.r[1]; rb.rl += g.r[0];
  }
  if (res.winner === 0) { ra.w++; rb.l++; ra.form.push('W'); rb.form.push('L'); }
  else { rb.w++; ra.l++; rb.form.push('W'); ra.form.push('L'); }
}

function headToHead(stage, a, b) {
  for (const m of stage.matches) {
    if (m.status !== 'done') continue;
    const s = m.slots.map((x) => x.src.s);
    if (s[0] === a && s[1] === b) return m.winner === 0 ? -1 : 1;
    if (s[0] === b && s[1] === a) return m.winner === 0 ? 1 : -1;
  }
  return 0;
}

function sortRows(stage, rows, withBuchholz) {
  return rows.sort((x, y) =>
    y.w - x.w ||
    (withBuchholz ? y.buchholz - x.buchholz : 0) ||
    (y.mw - y.ml) - (x.mw - x.ml) ||
    (y.rw - y.rl) - (x.rw - x.rl) ||
    headToHead(stage, x.seed, y.seed) ||
    x.seed - y.seed);
}

function applyOverride(stage, gi, rows) {
  const ov = stage.rankOverride?.[gi];
  if (!Array.isArray(ov) || ov.length !== rows.length) return rows;
  const byTeam = new Map(rows.map((r) => [r.team, r]));
  if (!ov.every((t) => byTeam.has(t))) return rows;
  return ov.map((t) => byTeam.get(t));
}

export function computeStandings(stage) {
  const seedTeam = (s) => stage.seeding?.[s - 1] ?? null;
  if (stage.type === 'round_robin') {
    return (stage.groups || []).map((grp, gi) => {
      const rows = new Map(grp.seeds.map((s) => [s, emptyRow(s, seedTeam(s))]));
      for (const m of stage.matches) if (m.group === gi) tally(rows, m);
      const groupMatches = stage.matches.filter((m) => m.group === gi);
      const complete = groupMatches.length > 0 && groupMatches.every((m) => m.status === 'done');
      const sorted = applyOverride(stage, gi, sortRows(stage, [...rows.values()], false));
      sorted.forEach((r, i) => { r.rank = i + 1; r.q = i < (stage.config?.advance | 0); });
      return { name: grp.name, rows: sorted, complete };
    });
  }
  if (stage.type === 'swiss') {
    const rows = new Map();
    for (let s = 1; s <= stage.size; s++) rows.set(s, emptyRow(s, seedTeam(s)));
    for (const m of stage.matches) tally(rows, m);
    for (const r of rows.values()) r.buchholz = r.opp.reduce((n, o) => n + (rows.get(o)?.w || 0), 0);
    const sorted = applyOverride(stage, 0, sortRows(stage, [...rows.values()], true));
    sorted.forEach((r, i) => { r.rank = i + 1; r.q = i < (stage.config?.advance | 0); });
    return [{ name: '', rows: sorted, complete: false }];
  }
  return [];
}

// ---------- swiss ----------

export function currentSwissRound(stage) {
  return stage.matches.reduce((r, m) => Math.max(r, m.round), 0);
}

/** Pair the next swiss round. Returns {error} or {matches}. */
export function swissNextRound(stage) {
  const cur = currentSwissRound(stage);
  if (cur >= (stage.config?.rounds || 1)) return { error: 'All swiss rounds have been played' };
  if (stage.matches.some((m) => m.round === cur && !['done', 'bye'].includes(m.status))) {
    return { error: 'Finish every match of the current round first' };
  }
  const rows = stage.standings[0].rows.map((r) => ({ ...r }));
  const played = new Set();
  for (const m of stage.matches) {
    const [a, b] = m.slots.map((s) => s.src.s);
    if (a && b) { played.add(`${a}-${b}`); played.add(`${b}-${a}`); }
  }
  const order = [...rows];
  let bye = null;
  if (order.length % 2) {
    // lowest ranked team that has not had a bye yet
    for (let i = order.length - 1; i >= 0; i--) if (!order[i].byes) { bye = order.splice(i, 1)[0]; break; }
    if (!bye) bye = order.pop();
  }
  const pairs = pairSwiss(order.map((r) => r.seed), played);
  if (!pairs) return { error: 'Could not find pairings without rematches' };
  const round = cur + 1;
  const ms = pairs.map(([a, b], i) => mk(`S${round}-${i + 1}`, 'S', round, i, { t: 'seed', s: a }, { t: 'seed', s: b }));
  if (bye) ms.push(mk(`S${round}-${ms.length + 1}`, 'S', round, ms.length, { t: 'seed', s: bye.seed }, { t: 'bye' }));
  return { matches: ms };
}

function pairSwiss(seeds, played, strict = true) {
  if (!seeds.length) return [];
  const [a, ...rest] = seeds;
  for (let i = 0; i < rest.length; i++) {
    const b = rest[i];
    if (strict && played.has(`${a}-${b}`)) continue;
    const sub = pairSwiss([...rest.slice(0, i), ...rest.slice(i + 1)], played, strict);
    if (sub) return [[a, b], ...sub];
  }
  return strict ? pairSwiss(seeds, played, false) : null;
}

// ---------- qualification / fates ----------

/** Ordered list of teams that move on from a stage: [{team, label}] */
export function qualifiers(stage) {
  if (stage.type === 'round_robin') {
    const k = stage.config?.advance | 0;
    const out = [];
    for (let rank = 0; rank < k; rank++) {
      for (const g of stage.standings) {
        const r = g.rows[rank];
        if (r) out.push({ team: r.team, label: `${g.name}${rank + 1}` });
      }
    }
    return out;
  }
  if (stage.type === 'swiss') {
    return stage.standings[0].rows.slice(0, stage.config?.advance | 0).map((r) => ({ team: r.team, label: `#${r.rank}` }));
  }
  return placements(stage).slice(0, advanceCount(stage)).map((p, i) => ({ team: p.team, label: `#${i + 1}` }));
}

/** Winner of an elimination stage, if decided. */
export function stageWinner(stage) {
  if (stage.type === 'single_elim') {
    const f = stage.matches.find((m) => m.bracket === 'W' && m.round === maxRound(stage, 'W'));
    return f && f.status === 'done' ? f.slots[f.winner].team : null;
  }
  if (stage.type === 'double_elim') {
    const g2 = stage.matches.find((m) => m.id === 'GF2');
    if (g2 && g2.status === 'done') return g2.slots[g2.winner].team;
    const g1 = stage.matches.find((m) => m.id === 'GF1');
    if (g1 && g1.status === 'done' && (!g2 || g2.status === 'skipped')) return g1.slots[g1.winner].team;
    return null;
  }
  return null;
}

/** Final placements for elimination stages (best first). */
export function placements(stage) {
  const out = [];
  const seen = new Set();
  const push = (t) => { if (t != null && t !== BYE && !seen.has(t)) { seen.add(t); out.push({ team: t }); } };
  push(stageWinner(stage));
  const g2 = stage.matches.find((m) => m.id === 'GF2');
  const final = stage.type === 'double_elim'
    ? (g2 && g2.status === 'done' ? g2 : stage.matches.find((m) => m.id === 'GF1'))
    : stage.matches.find((m) => m.bracket === 'W' && m.round === maxRound(stage, 'W'));
  if (final && final.status === 'done') push(final.slots[1 - final.winner].team);
  const tp = stage.matches.find((m) => m.id === '3P');
  if (tp && tp.status === 'done') { push(tp.slots[tp.winner].team); push(tp.slots[1 - tp.winner].team); }
  const list = [...eliminations(stage).entries()].sort((a, b) => b[1].depth - a[1].depth);
  for (const [team] of list) push(team);
  return out;
}

/** Map teamId -> {matchId, depth} for teams knocked out in an elimination stage. */
export function eliminations(stage) {
  const out = new Map();
  if (!['single_elim', 'double_elim'].includes(stage.type)) return out;
  const used = new Set();
  for (const m of stage.matches) for (const s of m.slots) if (s.src.t === 'lose' || s.src.t === 'slot') used.add(s.src.m);
  stage.matches.forEach((m, idx) => {
    if (m.status !== 'done') return;
    const loser = m.slots[1 - m.winner].team;
    if (loser == null || loser === BYE) return;
    let out_ = !used.has(m.id);
    if (m.id === 'GF1') {
      const g2 = stage.matches.find((x) => x.id === 'GF2');
      out_ = !g2 || g2.status === 'skipped';
    }
    if (out_) out.set(loser, { matchId: m.id, depth: idx });
  });
  return out;
}

// ---------- counting (format builder) ----------

export function previewStage(type, config, size) {
  const stage = { id: 0, type, config: { ...defaultConfig(type), ...config }, size, status: 'live', seeding: Array.from({ length: size }, (_, i) => `seed${i + 1}`), matches: [] };
  rebuildStage(stage);
  return stage;
}

/** {matches, maps} estimates for a stage with N teams. */
export function estimateStage(type, config, N) {
  if (N < minSize(type)) return { matches: 0, maps: 0, extra: 0 };
  if (type === 'swiss') {
    const per = Math.floor(N / 2);
    const rounds = config.rounds || 1;
    const bo = config.bestOf || 1;
    return { matches: per * rounds, maps: per * rounds * avgMaps(bo), extra: 0 };
  }
  const st = previewStage(type, config, N);
  let matches = 0, maps = 0, extra = 0;
  for (const m of st.matches) {
    if (m.ghost) continue;
    const bo = bestOfFor(st, m);
    if (m.conditional) { extra++; continue; }
    matches++;
    maps += avgMaps(bo);
  }
  return { matches, maps, extra };
}

/** Expected number of maps played in a best-of series (rough: Bo3 ≈ 2.5). */
export const avgMaps = (bo) => (bo <= 1 ? 1 : (bo + Math.ceil(bo / 2)) / 2);

/** Rounds (columns) present in each bracket, for best-of editors. */
export function roundKeys(stage) {
  const keys = [];
  const seen = new Set();
  for (const m of stage.matches) {
    if (m.ghost) continue;
    const k = `${m.bracket}${m.round}`;
    if (!seen.has(k)) { seen.add(k); keys.push({ key: k, bracket: m.bracket, round: m.round }); }
  }
  return keys;
}
