// Positions every visible match of an elimination stage on a 2D canvas.
// Leaves are stacked in order; parents sit halfway between their feeders, so
// byes simply leave no card behind (like start.gg / Challonge brackets).
import { stageWinner } from '../../shared/engine.js';

export const CW = 236;      // card width
export const META = 18;     // card meta line
export const BODY = 62;     // two team rows
export const CH = META + BODY;
export const GX = 54;       // gap between columns
export const GY = 16;       // gap between cards
export const HEAD = 44;     // round headers
export const LABEL = 30;    // section label ("Upper bracket")

export function layoutElim(st) {
  const byId = new Map(st.matches.map((m) => [m.id, m]));
  const visible = (m) => m && !m.ghost && m.status !== 'skipped';
  const nodes = [];
  const edges = [];
  const heads = [];
  const sections = [];
  const pos = {};
  let yOff = 0;
  let maxCols = 0;
  let bottom = 0;

  function tree(bracket, label) {
    const ms = st.matches.filter((m) => m.bracket === bracket && visible(m));
    if (!ms.length) return null;
    const rounds = [...new Set(ms.map((m) => m.round))].sort((a, b) => a - b);
    const kids = (m) => m.slots
      .map((s) => (s.src.t === 'win' ? byId.get(s.src.m) : null))
      .filter((f) => visible(f) && f.bracket === bracket);
    const fed = new Set();
    ms.forEach((m) => kids(m).forEach((k) => fed.add(k.id)));
    const roots = ms.filter((m) => !fed.has(m.id)).sort((a, b) => b.round - a.round || a.pos - b.pos);
    let leaf = 0;
    const unit = {};
    const visit = (m) => {
      const k = kids(m);
      if (!k.length) unit[m.id] = leaf++;
      else {
        k.forEach(visit);
        unit[m.id] = k.reduce((a, x) => a + unit[x.id], 0) / k.length;
      }
    };
    roots.forEach(visit);
    if (label) sections.push({ label, y: yOff });
    const top = yOff + (label ? LABEL : 0) + HEAD;
    for (const m of ms) {
      const x = rounds.indexOf(m.round) * (CW + GX);
      const y = top + unit[m.id] * (CH + GY);
      pos[m.id] = { x, y };
      nodes.push({ m, x, y });
      kids(m).forEach((k) => edges.push({ from: k.id, to: m.id, slot: m.slots.findIndex((s) => s.src.m === k.id) }));
    }
    rounds.forEach((r, i) => heads.push({ x: i * (CW + GX), y: top - HEAD + 4, bracket, round: r }));
    maxCols = Math.max(maxCols, rounds.length);
    const h = leaf * (CH + GY) - GY;
    bottom = Math.max(bottom, top + h);
    yOff = top + h + 54;
    return { rounds, root: roots[0] };
  }

  let cols = 0;
  let champion = null;
  const winner = stageWinner(st);

  if (st.type === 'single_elim') {
    const w = tree('W', null);
    cols = maxCols;
    const tp = st.matches.find((m) => m.id === '3P');
    if (w && visible(tp)) {
      const f = pos[w.root.id];
      const y = f.y + CH + 70;
      pos[tp.id] = { x: f.x, y };
      nodes.push({ m: tp, x: f.x, y });
      heads.push({ x: f.x, y: y - HEAD + 4, bracket: '3P', round: tp.round });
      bottom = Math.max(bottom, y + CH);
    }
    if (w && winner) champion = { x: pos[w.root.id].x + CW + GX, y: pos[w.root.id].y + META };
  } else {
    const w = tree('W', 'Upper bracket');
    const l = tree('L', 'Lower bracket');
    cols = maxCols;
    const g1 = st.matches.find((m) => m.id === 'GF1');
    const g2 = st.matches.find((m) => m.id === 'GF2');
    if (w && visible(g1)) {
      const wy = pos[w.root.id].y;
      const ly = l ? pos[l.root.id].y : wy;
      const x = cols * (CW + GX);
      const y = (wy + ly) / 2;
      pos[g1.id] = { x, y };
      nodes.push({ m: g1, x, y });
      heads.push({ x, y: y - HEAD + 4, bracket: 'GF', round: 1 });
      edges.push({ from: w.root.id, to: g1.id, slot: 0 });
      if (l) edges.push({ from: l.root.id, to: g1.id, slot: 1 });
      cols += 1;
      let last = g1;
      if (visible(g2)) {
        const x2 = cols * (CW + GX);
        pos[g2.id] = { x: x2, y };
        nodes.push({ m: g2, x: x2, y });
        heads.push({ x: x2, y: y - HEAD + 4, bracket: 'GF', round: 2 });
        edges.push({ from: g1.id, to: g2.id, slot: 0, straight: true });
        cols += 1;
        last = g2;
      }
      if (winner) champion = { x: pos[last.id].x + CW + GX, y: y + META };
    }
  }
  if (champion) cols += 1;
  const width = Math.max(1, cols) * (CW + GX) - GX + (champion ? 40 : 0);
  const height = bottom + 10;
  return { nodes, edges, heads, sections, pos, width, height, champion, winner };
}

/** y of a team row centre inside a card */
export const rowY = (slot) => META + (slot === 0 ? 15 : 46);
