import { useEffect, useRef, useState } from 'react';
import { useLang } from '../lib/i18n.jsx';
import { useData } from '../lib/data.jsx';
import { Link } from '../lib/router.jsx';
import { api } from '../lib/api.js';
import { seedPlace, minSize } from '../../shared/engine.js';
import { TeamLogo } from '../components/brand.jsx';
import { Empty, useAsync, useConfirm, useToast } from '../components/ui.jsx';
import { TYPE_LABEL } from './Stages.jsx';
import { Dices, Undo2, RotateCcw, Play, Copy, ExternalLink, Tv, Alert, CircleCheck, Layers, Users } from '../icons.js';

const COOLDOWN = 5600; // matches the shuffle → reveal → fly animation on the draw page

function placeLabel(st, seed, t) {
  const p = seedPlace(st, seed);
  if (!p) return '';
  if (p.kind === 'group') return t('Group {g} · Slot {n}', { g: p.group, n: p.index + 1 });
  return t('Match {n}', { n: p.pos + 1 });
}

function Broadcast() {
  const { t } = useLang();
  const toast = useToast();
  const url = `${window.location.origin}/draw?broadcast=1`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast(t('Link copied')); } catch { toast(url, 'info'); }
  };
  return (
    <div className="panel">
      <div className="panel-head"><div className="panel-title row" style={{ '--gap': '8px' }}><Tv size={15} />{t('Stream output')}</div></div>
      <div className="stack" style={{ '--gap': '12px', padding: 16 }}>
        <div style={{ position: 'relative', aspectRatio: '16 / 9', background: '#000', border: '1px solid var(--line-2)', overflow: 'hidden' }}>
          <iframe src="/draw?broadcast=1" title={t('Draw preview')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />
        </div>
        <div className="row" style={{ '--gap': '6px' }}>
          <input className="input input-sm grow" value={url} readOnly dir="ltr" onFocus={(e) => e.target.select()} aria-label={t('Broadcast link')} />
          <button className="btn btn-ghost btn-sm btn-icon" onClick={copy} title={t('Copy link')} aria-label={t('Copy link')}><Copy /></button>
          <a className="btn btn-ghost btn-sm btn-icon" href="/draw?broadcast=1" target="_blank" rel="noreferrer" title={t('Open in a new tab')} aria-label={t('Open in a new tab')}><ExternalLink /></a>
        </div>
        <ol className="hint" style={{ paddingInlineStart: 18, display: 'grid', gap: 4 }}>
          <li>{t('In OBS, add a Browser source with this link.')}</li>
          <li>{t('Set the size to 1920 × 1080.')}</li>
          <li>{t('Keep this page open and press “Draw next team”. The stream shows each pick with an animation.')}</li>
        </ol>
        <p className="hint">{t('Viewers can also watch on the site’s Draw page.')}</p>
      </div>
    </div>
  );
}

export default function DrawControl() {
  const { t } = useLang();
  const { stages, teamById, settings, state } = useData();
  const [busy, run] = useAsync();
  const confirm = useConfirm();
  const st = stages[0];
  const draw = st?.draw;
  const picks = draw?.picks || [];
  const [coolUntil, setCoolUntil] = useState(0);
  const [, force] = useState(0);
  const lastCount = useRef(picks.length);

  // Every new pick (from this device or another moderator) starts a cooldown so the animation can finish.
  useEffect(() => {
    if (picks.length > lastCount.current) setCoolUntil(Date.now() + COOLDOWN);
    lastCount.current = picks.length;
  }, [picks.length]);
  useEffect(() => {
    if (coolUntil <= Date.now()) return;
    const id = setTimeout(() => force((n) => n + 1), coolUntil - Date.now() + 20);
    return () => clearTimeout(id);
  }, [coolUntil]);
  const cooling = coolUntil > Date.now();

  const running = draw?.status === 'running';
  const canDraw = running && !busy && !cooling && draw.pool.length > 0;
  const drawNext = () => {
    if (!canDraw) return;
    setCoolUntil(Date.now() + COOLDOWN);
    run(() => api(`/stages/${st.id}/draw/next`, { method: 'POST' })).catch(() => setCoolUntil(0));
  };
  const drawRef = useRef(drawNext);
  drawRef.current = drawNext;

  useEffect(() => {
    const h = (e) => {
      if (e.code !== 'Space' || e.repeat) return;
      if (e.target.closest?.('input, textarea, select, button, a, [contenteditable="true"], .modal, .drawer')) return;
      e.preventDefault();
      drawRef.current();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  if (!st) {
    return <div className="panel"><Empty icon={<Layers />} title={t('No format yet')}><p>{t('Choose a format first. The draw fills the first stage.')}</p><Link to="/staff/format" className="btn btn-gold btn-sm" style={{ marginTop: 12 }}>{t('Set up the format')}</Link></Empty></div>;
  }

  const start = async () => {
    if (await confirm({ title: t('Start the live draw?'), body: t('The current seeding of “{s}” is cleared. Each press of the button then draws one random team into the next slot. Every pick is saved right away.', { s: st.name }), confirmLabel: t('Start the draw') })) {
      run(() => api(`/stages/${st.id}/draw/start`, { method: 'POST' }), t('Draw started')).catch(() => {});
    }
  };
  const undo = async () => {
    const last = picks[picks.length - 1];
    if (await confirm({ title: t('Undo the last pick?'), body: t('{n} goes back into the pot.', { n: teamById.get(last.team)?.name || '?' }), confirmLabel: t('Undo pick') })) {
      run(() => api(`/stages/${st.id}/draw/undo`, { method: 'POST' }), t('Pick undone')).catch(() => {});
    }
  };
  const reset = async () => {
    if (await confirm({ title: t('Reset the draw?'), body: t('All picks are removed and the seeding goes back to the registration order. Use this only if you want to draw again from the start.'), danger: true, typeToConfirm: 'RESET', confirmLabel: t('Reset draw') })) {
      run(() => api(`/stages/${st.id}/draw/reset`, { method: 'POST' }), t('Draw reset')).catch(() => {});
    }
  };
  const startStage = async () => {
    if (await confirm({ title: t('Start “{s}”?', { s: st.name }), body: t('The seeding locks and matches become playable.'), confirmLabel: t('Start stage') })) {
      run(() => api(`/stages/${st.id}/start`, { method: 'POST' }), t('Stage started')).catch(() => {});
    }
  };

  const nextSeed = running ? draw.order[picks.length] : null;
  const noLogo = state.teams.filter((x) => x.status === 'approved' && !x.logo).length;

  let main;
  if (st.status !== 'setup') {
    main = (
      <div className="panel panel-pad stack">
        <div className="row"><CircleCheck color="var(--ok)" /><b>{t('“{s}” has started. The draw is closed.', { s: st.name })}</b></div>
        <p className="dim">{t('To draw again, move the stage back to setup in Brackets (only possible before any result is reported).')}</p>
      </div>
    );
  } else if (!draw) {
    const enough = st.size >= minSize(st.type);
    main = (
      <div className="panel panel-pad stack" style={{ '--gap': '16px' }}>
        <div>
          <div className="eyebrow">{t('Ready to draw')}</div>
          <h2 style={{ fontSize: 24, marginTop: 6 }}>{st.name}</h2>
          <p className="dim" style={{ marginTop: 4 }}>{t(TYPE_LABEL[st.type])} · {t('{n} teams', { n: st.size })}</p>
        </div>
        <p className="dim">{t('The draw places every approved team into a random slot, one team per press. Open the stream output on the right in OBS before you start.')}</p>
        {st.size < settings.maxTeams && <div className="warnbox"><Users /><span>{t('Only {n} of {max} teams are approved. Teams added after the draw starts are not included.', { n: st.size, max: settings.maxTeams })}</span></div>}
        {noLogo > 0 && <div className="warnbox"><Alert /><span>{t('{n} teams have no logo yet. They will show a generated badge.', { n: noLogo })} <Link to="/staff/teams" className="gold">{t('Add logos')}</Link></span></div>}
        <button className="btn btn-red btn-lg" onClick={start} disabled={busy || !enough}><Dices />{t('Start the draw')}</button>
        {!enough && <p className="hint">{t('Approve at least {n} teams first.', { n: minSize(st.type) })}</p>}
      </div>
    );
  } else {
    main = (
      <div className="panel panel-pad stack" style={{ '--gap': '16px' }}>
        <div className="spread">
          <div>
            <div className="eyebrow">{running ? t('Draw in progress') : t('Draw complete')}</div>
            <h2 style={{ fontSize: 24, marginTop: 6 }} className="num">{t('{n} of {m} drawn', { n: picks.length, m: st.size })}</h2>
          </div>
          {running && <span className="chip chip-live">{t('LIVE')}</span>}
        </div>
        <div className="progress"><i style={{ width: `${(picks.length / Math.max(1, st.size)) * 100}%` }} /></div>
        {running ? (
          <>
            <button className="btn btn-red big-draw" onClick={drawNext} disabled={!canDraw}>
              <Dices />{cooling ? t('Revealing…') : t('Draw next team')}
            </button>
            <div className="cooldown" aria-hidden="true">{cooling && <i key={coolUntil} style={{ animationDuration: `${coolUntil - Date.now()}ms` }} />}</div>
            <div className="spread hint">
              <span>{t('Next slot')}: <b className="gold">{placeLabel(st, nextSeed, t)}</b></span>
              <span>{t('Shortcut')}: <span className="kbd">Space</span></span>
            </div>
          </>
        ) : (
          <div className="stack" style={{ '--gap': '10px' }}>
            <p className="dim">{t('Every team has a slot. Check the result in Brackets, then start the stage when you are ready.')}</p>
            <div className="row-wrap">
              <button className="btn btn-gold" onClick={startStage} disabled={busy}><Play />{t('Start stage')}</button>
              <Link to={`/staff/stages/${st.id}`} className="btn btn-ghost">{t('Open in Brackets')}</Link>
            </div>
          </div>
        )}
        <div className="row-wrap" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
          <button className="btn btn-ghost btn-sm" onClick={undo} disabled={busy || !picks.length || cooling}><Undo2 />{t('Undo last pick')}</button>
          <button className="btn btn-danger btn-sm" onClick={reset} disabled={busy}><RotateCcw />{t('Reset draw')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="draw-ctl">
      <div className="stack" style={{ '--gap': '18px', minWidth: 0 }}>
        {main}
        {draw && (
          <div className="opt-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', alignItems: 'start' }}>
            <section className="panel">
              <div className="panel-head"><div className="panel-title">{t('Picks')}</div><span className="hint num">{picks.length}</span></div>
              <div className="pick-log" style={{ padding: 10 }}>
                {!picks.length && <p className="hint" style={{ padding: 8 }}>{t('No team drawn yet.')}</p>}
                {[...picks].reverse().map((p, k) => {
                  const tm = teamById.get(p.team);
                  return (
                    <div key={p.seed} style={k === 0 && running ? { borderColor: 'var(--gold-lo)' } : undefined}>
                      <span className="muted num">{picks.length - k}</span>
                      <TeamLogo team={tm} size={26} />
                      <b className="ellipsis">{tm?.name || '?'}</b>
                      <span className="hint nowrap">{placeLabel(st, p.seed, t)}</span>
                    </div>
                  );
                })}
              </div>
            </section>
            {running && (
              <section className="panel">
                <div className="panel-head"><div className="panel-title">{t('In the pot')}</div><span className="hint num">{draw.pool.length}</span></div>
                <div className="row-wrap" style={{ padding: 12, '--gap': '8px' }}>
                  {draw.pool.map((id) => <span key={id} title={teamById.get(id)?.name}><TeamLogo team={teamById.get(id)} size={34} /></span>)}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
      <Broadcast />
    </div>
  );
}
