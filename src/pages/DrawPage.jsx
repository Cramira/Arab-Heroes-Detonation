// Live team draw. Moderators press "Draw next team" in Staff → Draw; the server picks a
// random team; every open copy of this page (including the OBS browser source) plays the
// shuffle → reveal → fly-into-slot animation for it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLang } from '../lib/i18n.jsx';
import { useData } from '../lib/data.jsx';
import { Link } from '../lib/router.jsx';
import { TeamLogo, Mark, Ticker, logoOf } from '../components/brand.jsx';
import { SNAPSHOT } from '../lib/env.js';
import { seedPlace, drawOrder } from '../../shared/engine.js';
import { Dices, Trophy, Network, RotateCcw, SkipForward } from '../icons.js';

const W = 1600;
const H = 900;
const SPIN_MS = 2600;
const REVEAL_MS = 1900;
const FLY_MS = 900;
const STEP_MS = SPIN_MS + REVEAL_MS + FLY_MS + 900;

/** View-only snapshot: plays the first stage's draw back, one team at a time, from its final seeding. */
function useDrawReplay(stages) {
  const base = SNAPSHOT && !stages.some((s) => s.draw) ? stages.find((s) => s.seeding?.some((x) => x != null)) || null : null;
  const order = useMemo(() => (base ? drawOrder(base.type, base.config, base.size) : []), [base]);
  const [run, setRun] = useState({ id: 1, n: 0 });
  const done = run.n >= order.length;
  useEffect(() => {
    if (!base || done) return undefined;
    const timer = setTimeout(() => setRun((r) => ({ ...r, n: r.n + 1 })), run.n === 0 ? 1500 : STEP_MS);
    return () => clearTimeout(timer);
  }, [base, run, done]);
  const replayed = useMemo(() => {
    if (!base) return stages;
    const picks = order.slice(0, run.n).map((seed) => ({ team: base.seeding[seed - 1], seed })).filter((p) => p.team != null);
    const drawn = new Set(picks.map((p) => p.team));
    const pool = base.seeding.filter((id) => id != null && !drawn.has(id));
    const draw = { status: done ? 'done' : 'running', order, pool, picks, startedAt: `replay-${run.id}` };
    return stages.map((s) => (s === base ? { ...s, draw } : s));
  }, [stages, base, order, run, done]);
  const controls = base ? {
    restart: () => setRun((r) => ({ id: r.id + 1, n: 0 })),
    finish: () => setRun((r) => ({ id: r.id + 1, n: order.length })),
    done,
  } : null;
  return [replayed, controls];
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function useScale(broadcast) {
  const ref = useRef(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const calc = () => {
      if (broadcast) setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
      else if (ref.current) setScale(ref.current.clientWidth / W);
    };
    calc();
    const ro = new ResizeObserver(calc);
    if (ref.current) ro.observe(ref.current);
    window.addEventListener('resize', calc);
    return () => { ro.disconnect(); window.removeEventListener('resize', calc); };
  }, [broadcast]);
  return [ref, scale];
}

function placeLabel(st, seed, t) {
  const p = seedPlace(st, seed);
  if (!p) return '';
  if (p.kind === 'group') return t('Group {g} · Slot {n}', { g: p.group, n: p.index + 1 });
  return t('Match {n}', { n: p.pos + 1 });
}

export default function DrawPage({ broadcast }) {
  const { t, L, lang } = useLang();
  const { stages: dataStages, teamById, settings } = useData();
  const [stages, replay] = useDrawReplay(dataStages);
  const st = stages.find((s) => s.draw?.status === 'running') || stages.find((s) => s.draw && s.status === 'setup') || stages.find((s) => s.draw) || null;
  const draw = st?.draw;
  const picks = draw?.picks || [];
  const drawKey = draw ? `${st.id}:${draw.startedAt}` : 'none';

  const [shown, setShown] = useState(picks.length);
  const [phase, setPhase] = useState('idle');
  const [anim, setAnim] = useState(null); // { index, team, seed }
  const [spinTeam, setSpinTeam] = useState(null);
  const [landed, setLanded] = useState(null);
  const [flyer, setFlyer] = useState(null);
  const timers = useRef([]);
  const revealRef = useRef(null);
  const [frameRef, scale] = useScale(broadcast);

  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const later = (fn, ms) => timers.current.push(setTimeout(fn, ms));

  // New draw (or reset): show the current state without replaying history.
  useEffect(() => {
    clearTimers();
    setShown(picks.length);
    setPhase('idle');
    setAnim(null);
    setFlyer(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawKey]);

  // Undo: jump back.
  useEffect(() => {
    if (picks.length < shown) {
      clearTimers();
      setShown(picks.length);
      setPhase('idle');
      setAnim(null);
      setFlyer(null);
    }
  }, [picks.length, shown]);

  // Play the next queued pick.
  useEffect(() => {
    if (phase !== 'idle' || shown >= picks.length) return;
    const pick = picks[shown];
    const index = shown;
    setAnim({ index, team: pick.team, seed: pick.seed });
    const fast = reduced();
    const candidates = [...(draw.pool || []), ...picks.slice(index).map((p) => p.team)];
    if (!fast) {
      setPhase('spin');
      const t0 = performance.now();
      const tick = () => {
        const e = (performance.now() - t0) / SPIN_MS;
        if (e >= 1) return;
        setSpinTeam(candidates[Math.floor(Math.random() * candidates.length)]);
        later(tick, 55 + e * e * 300);
      };
      tick();
    }
    later(() => setPhase('reveal'), fast ? 0 : SPIN_MS);
    later(() => {
      const from = revealRef.current?.getBoundingClientRect();
      const to = document.querySelector(`[data-seed-logo="${pick.seed}"]`)?.getBoundingClientRect();
      if (!fast && from && to && from.width) { setFlyer({ team: pick.team, from, to }); setPhase('fly'); }
    }, (fast ? 1200 : SPIN_MS + REVEAL_MS));
    later(() => {
      setFlyer(null);
      setLanded(pick.seed);
      setShown(index + 1);
      setPhase('idle');
    }, fast ? 1300 : SPIN_MS + REVEAL_MS + FLY_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, shown, picks.length]);

  useEffect(() => clearTimers, []);

  const seedTeam = useMemo(() => {
    const m = new Map();
    picks.slice(0, shown).forEach((p) => m.set(p.seed, p.team));
    return m;
  }, [picks, shown]);
  const nextSeed = draw?.order?.[shown];
  const allTeams = useMemo(() => {
    if (!draw) return [];
    const ids = [...draw.pool, ...picks.map((p) => p.team)];
    return ids.map((id) => teamById.get(id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  }, [draw, picks, teamById]);
  const drawnSet = new Set(picks.slice(0, shown).map((p) => p.team));
  if (anim && phase !== 'spin') drawnSet.add(anim.team);
  const leftInPot = allTeams.length - drawnSet.size;
  const total = draw?.order?.length || 0;
  const animTeam = anim ? teamById.get(anim.team) : null;
  const showTeam = phase === 'spin' ? teamById.get(spinTeam) : phase === 'reveal' || phase === 'fly' ? animTeam : null;
  const complete = draw && shown >= total && phase === 'idle';
  const opponent = (() => {
    if (!anim || !st || st.type === 'round_robin') return null;
    const p = seedPlace(st, anim.seed);
    const m = p && st.matches.find((x) => x.id === p.matchId);
    const other = m?.slots[1 - p.slot]?.src?.s;
    const tm = other ? seedTeam.get(other) : null;
    return tm ? teamById.get(tm) : null;
  })();

  const slot = (seed, idx) => {
    if (seed > (st?.size || 0)) return <div key={`b${idx}`} className="dz-slot bye">BYE</div>;
    const tm = teamById.get(seedTeam.get(seed));
    const cls = ['dz-slot', tm && 'filled', landed === seed && tm && 'landed', !tm && seed === nextSeed && !complete && 'next'].filter(Boolean).join(' ');
    return (
      <div key={seed} className={cls}>
        <span data-seed-logo={seed} style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', flex: 'none' }}>{tm && <TeamLogo team={tm} size={34} />}</span>
        <span className="nm">{tm ? tm.name : ''}</span>
      </div>
    );
  };

  let board = null;
  if (st) {
    if (st.type === 'round_robin') {
      const G = st.groups.length;
      const cols = Math.min(4, G);
      board = (
        <div className="dz-groups" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.ceil(G / cols)}, minmax(0, 1fr))` }}>
          {st.groups.map((g) => (
            <div key={g.name} className="dz-group">
              <h3><span className="gl">{g.name}</span>{t('Group {g}', { g: g.name })}</h3>
              <div className="dz-slots">{g.seeds.map((s, i) => slot(s, i + 1))}</div>
            </div>
          ))}
        </div>
      );
    } else {
      const first = st.matches.filter((m) => m.round === 1 && (m.bracket === 'W' || m.bracket === 'S')).sort((a, b) => a.pos - b.pos);
      const cols = first.length > 16 ? 4 : first.length > 6 ? 2 : 1;
      board = (
        <div className="dz-matches" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {first.map((m) => (
            <div key={m.id} className="dz-match">
              <span className="lbl">{t('Match {n}', { n: m.pos + 1 })}</span>
              {m.slots.map((sl, i) => (sl.src.t === 'bye' ? <div key={i} className="dz-slot bye">BYE</div> : slot(sl.src.s, '')))}
            </div>
          ))}
        </div>
      );
    }
  }

  const stage = (
    <div className="draw-stage" style={{ transform: `scale(${scale})` }}>
      <div className="dz-top">
        <div className="dz-brand">
          <Mark settings={settings} size={78} />
          <div><div className="nm metal">{L(settings, 'name')}</div><div className="sb">{L(settings, 'subtitle')}</div></div>
        </div>
        <div className="dz-title">
          <div className="k">{t('Official team draw')}</div>
          <div className="t metal">{st ? st.name : t('The draw')}</div>
        </div>
        <div className="dz-count">
          {draw?.status === 'running' && (replay
            ? <span className="chip" style={{ height: 30, fontSize: 14, padding: '0 14px' }}>{t('Replay')}</span>
            : <span className="chip chip-live" style={{ height: 30, fontSize: 14, padding: '0 14px' }}>{t('LIVE')}</span>)}
          <div className="n num" dir="ltr">{String(Math.min(shown + (phase !== 'idle' ? 1 : 0), total)).padStart(2, '0')}<small> / {String(total).padStart(2, '0')}</small></div>
        </div>
      </div>

      <div className="dz-reveal">
        <div className={`dz-frame ${phase === 'spin' ? 'spinning' : ''} ${phase === 'reveal' || phase === 'fly' ? 'revealed' : ''}`}>
          <span className="corner c1" /><span className="corner c2" /><span className="corner c3" /><span className="corner c4" />
          <div className="slot" ref={revealRef}>
            {phase === 'fly' ? null : showTeam ? <TeamLogo team={showTeam} size={260} />
              : complete ? <Trophy size={150} color="var(--gold)" strokeWidth={1.2} />
                : !draw ? <img src={logoOf(settings)} alt="" className="dz-logo" />
                  : <Dices size={130} color="var(--gold-lo)" strokeWidth={1.1} />}
            {phase === 'reveal' && <span className="dz-burst" key={anim?.index} />}
          </div>
        </div>
        {(phase === 'reveal' || phase === 'fly') && animTeam ? (
          <>
            <div className="dz-name metal in" key={`n${anim.index}`}>{animTeam.name}</div>
            <div className="dz-dest" key={`d${anim.index}`}>
              <span>{placeLabel(st, anim.seed, t)}</span>
              {opponent && <span className="red">{t('vs')} {opponent.name}</span>}
            </div>
          </>
        ) : phase === 'spin' ? (
          <div className="dz-name" style={{ color: 'var(--text-3)' }}>{t('Drawing…')}</div>
        ) : complete ? (
          <>
            <div className="dz-name metal">{t('Draw complete')}</div>
            <div className="dz-wait" style={{ marginTop: 10 }}>{t('Good luck to every team')}</div>
          </>
        ) : (
          <div className="dz-wait" style={{ marginTop: 34 }}>{draw ? t('Next team coming up') : t('The draw will begin shortly')}</div>
        )}
      </div>

      <div className="dz-board">{board}</div>

      <div className="dz-pot">
        <div className="lbl"><b className="num">{leftInPot}</b><span>{t('In the pot')}</span></div>
        <div className="items">
          {allTeams.map((tm) => <div key={tm.id} className={drawnSet.has(tm.id) ? 'out' : ''} title={tm.name}><TeamLogo team={tm} size={34} /></div>)}
        </div>
      </div>
      <div className="dz-ticker"><Ticker settings={settings} /></div>
    </div>
  );

  const flyEl = flyer && createPortal(<Flyer flyer={flyer} team={teamById.get(flyer.team)} />, document.body);

  if (broadcast) {
    return <div className="draw-frame broadcast" ref={frameRef}><div style={{ width: W * scale, height: H * scale, position: 'relative' }}>{stage}</div>{flyEl}</div>;
  }

  return (
    <div className="wrap-wide page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{draw?.status === 'running' && !replay ? <><span className="live-dot" />{t('Live now')}</> : t('Team draw')}</div>
          <h1 className="page-title" style={{ marginTop: 8 }}>{t('The draw')}</h1>
          {replay && <p className="dim" style={{ marginTop: 8, maxWidth: 640 }}>{t('A replay with the sample teams. At the event, staff draw each team live and this screen goes out on the stream.')}</p>}
        </div>
        <div className="row-wrap">
          {replay && <button className="btn btn-ghost btn-sm" onClick={replay.restart}><RotateCcw />{t('Replay the draw')}</button>}
          {replay && !replay.done && <button className="btn btn-ghost btn-sm" onClick={replay.finish}><SkipForward />{t('Show the result')}</button>}
          {st && <Link to={`/bracket/${st.id}`} className="btn btn-ghost btn-sm"><Network />{t('Bracket')}</Link>}
          {!SNAPSHOT && <a href="/draw?broadcast=1" target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm">{t('Full screen')}</a>}
        </div>
      </div>
      <div className="draw-frame" ref={frameRef} style={{ height: H * scale, overflow: 'hidden', border: '1px solid var(--line-2)' }}>{stage}</div>
      {flyEl}
      {picks.length > 0 && (
        <section className="section" style={{ marginTop: 30 }}>
          <div className="section-head"><h2 className="section-title">{t('Draw results')}</h2></div>
          <div className="draw-results">
            {picks.slice(0, shown).map((p, i) => {
              const tm = teamById.get(p.team);
              return (
                <div key={i}>
                  <span className="k num">{i + 1}</span>
                  <TeamLogo team={tm} size={26} />
                  <span className="ellipsis">{tm?.name}</span>
                  <span className="to">{placeLabel(st, p.seed, t)}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {!draw && <p className="dim" style={{ marginTop: 20 }}>{t('When the moderators start the draw, each team appears here one by one, live.')}</p>}
      {lang && null}
    </div>
  );
}

function Flyer({ flyer, team }) {
  const ref = useRef(null);
  const { from, to } = flyer;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const s = to.width / from.width;
    el.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) scale(${(1 + s) / 2})`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 1 },
    ], { duration: FLY_MS, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
  }, [from, to]);
  return (
    <div ref={ref} className="dz-flyer" style={{ left: from.left, top: from.top, width: from.width, height: from.height }}>
      <TeamLogo team={team} size={from.width * 0.93} />
    </div>
  );
}
