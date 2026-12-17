// Simulates whole tournaments with random results to check the engine.
// Run: npm run test:engine
import assert from 'node:assert/strict';
import {
  rebuildStage, resolveStage, normaliseResult, bestOfFor, swissNextRound, qualifiers,
  stageWinner, estimateStage, clearResult, downstream, placements, BYE,
} from './engine.js';

let rng = 7;
const rand = () => ((rng = (rng * 1103515245 + 12345) % 2147483648) / 2147483648);

function makeStage(type, config, n) {
  const stage = { id: 1, type, config, size: n, status: 'live', seeding: Array.from({ length: n }, (_, i) => `T${i + 1}`), matches: [] };
  return rebuildStage(stage);
}

function playAll(stage) {
  let guard = 0;
  for (;;) {
    const ready = stage.matches.filter((m) => m.status === 'ready');
    if (!ready.length) {
      if (stage.type === 'swiss') {
        const next = swissNextRound(stage);
        if (next.error) break;
        stage.matches.push(...next.matches);
        resolveStage(stage);
        continue;
      }
      break;
    }
    for (const m of ready) {
      const bo = bestOfFor(stage, m);
      const win = rand() < 0.5 ? 0 : 1;
      const need = Math.ceil(bo / 2);
      const games = [];
      const sc = [0, 0];
      while (sc[0] < need && sc[1] < need) {
        const gw = sc[win] < need && rand() < 0.7 ? win : 1 - win;
        if (sc[gw] === need) continue;
        const r = gw === 0 ? [10, Math.floor(rand() * 9)] : [Math.floor(rand() * 9), 10];
        games.push({ map: 'Transit', r, atk: 0 });
        sc[gw]++;
      }
      const { result, error } = normaliseResult({ games }, bo);
      assert.ok(!error, error);
      m.result = result;
    }
    resolveStage(stage);
    if (++guard > 500) throw new Error('loop');
  }
  return stage;
}

function lossesByTeam(stage) {
  const l = new Map();
  for (const m of stage.matches) {
    if (m.status !== 'done') continue;
    const loser = m.slots[1 - m.winner].team;
    l.set(loser, (l.get(loser) || 0) + 1);
  }
  return l;
}

for (const n of [2, 3, 5, 8, 13, 16, 21]) {
  const se = playAll(makeStage('single_elim', { bestOf: 1, finalBestOf: 3, thirdPlace: n >= 4 }, n));
  assert.ok(se.complete, `SE ${n} should complete`);
  assert.ok(stageWinner(se), `SE ${n} winner`);
  const real = se.matches.filter((m) => m.status === 'done' && m.bracket === 'W').length;
  assert.equal(real, n - 1, `SE ${n} plays n-1 matches`);
  assert.equal(placements(se).length, n, `SE ${n} placements`);
}

for (const n of [3, 4, 5, 6, 8, 11, 16, 21]) {
  for (const reset of [true, false]) {
    const de = playAll(makeStage('double_elim', { bestOf: 1, grandFinalReset: reset }, n));
    assert.ok(de.complete, `DE ${n} should complete`);
    const champ = stageWinner(de);
    assert.ok(champ, `DE ${n} champion`);
    const losses = lossesByTeam(de);
    for (const [t, c] of losses) assert.ok(c <= 2, `DE ${n}: ${t} lost ${c} times`);
    for (let i = 1; i <= n; i++) if (`T${i}` !== champ) assert.ok(losses.get(`T${i}`) >= 1, `DE ${n}: T${i} never lost`);
    assert.ok((losses.get(champ) || 0) <= 1, 'champion lost at most once');
    const eliminated = [...losses.entries()].filter(([t, c]) => c === 2 || (t !== champ && c >= 1));
    assert.equal(placements(de).length, n, `DE ${n} placements`);
    for (const m of de.matches) for (const s of m.slots) if (m.status === 'done') assert.notEqual(s.team, BYE);
    void eliminated;
  }
}

{
  const rr = playAll(makeStage('round_robin', { groups: 4, advance: 2, bestOf: 1 }, 21));
  assert.ok(rr.complete);
  assert.equal(rr.groups.map((g) => g.seeds.length).join(','), '5,5,5,6');
  assert.equal(rr.matches.length, 15 + 10 + 10 + 10);
  const q = qualifiers(rr);
  assert.equal(q.length, 8);
  assert.equal(q[0].label, 'A1');
  // every team plays everyone in its group once
  for (const g of rr.standings) for (const r of g.rows) assert.equal(r.p, g.rows.length - 1);
}

{
  const sw = playAll(makeStage('swiss', { rounds: 5, advance: 8, bestOf: 1 }, 21));
  assert.ok(sw.complete, 'swiss complete');
  const rows = sw.standings[0].rows;
  for (const r of rows) assert.equal(r.w + r.l, 5, 'each team has 5 results (byes count as wins)');
  assert.ok(rows.every((r) => r.byes <= 1), 'no team gets two byes');
  assert.equal(qualifiers(sw).length, 8);
}

{
  // Reset cascade
  const de = playAll(makeStage('double_elim', { bestOf: 1, grandFinalReset: true }, 8));
  const first = de.matches.find((m) => m.id === 'W1-1');
  const affected = downstream(de, 'W1-1').filter((m) => m.result);
  assert.ok(affected.length > 0);
  clearResult(de, 'W1-1', true);
  assert.equal(first.status, 'ready');
  assert.ok(!de.complete);
  playAll(de);
  assert.ok(de.complete);
}

{
  const est = estimateStage('round_robin', { groups: 4, advance: 2, bestOf: 1 }, 21);
  assert.equal(est.matches, 45);
  const se = estimateStage('single_elim', { bestOf: 3, finalBestOf: 3 }, 21);
  assert.equal(se.matches, 20);
  const de = estimateStage('double_elim', { bestOf: 3, grandFinalReset: true }, 8);
  assert.equal(de.matches, 14);
  assert.equal(de.extra, 1);
}

assert.ok(normaliseResult({ games: [{ r: [10, 10] }] }, 1).error, 'draw rejected');
assert.ok(normaliseResult({ score: [3, 0] }, 3).error, 'too many maps rejected');
assert.deepEqual(normaliseResult({ forfeit: 1 }, 3).result.score, [2, 0]);

console.log('engine: all tests passed');
