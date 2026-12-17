import { useEffect, useMemo, useState } from 'react';
import { useLang } from '../lib/i18n.jsx';
import { useData, seedLabelText } from '../lib/data.jsx';
import { useRouter, Link } from '../lib/router.jsx';
import { api } from '../lib/api.js';
import { seedPlace } from '../../shared/engine.js';
import { TeamLogo } from '../components/brand.jsx';
import { Empty, Modal, useAsync, useConfirm } from '../components/ui.jsx';
import { StageView } from '../components/stage.jsx';
import { useStaffTeams } from './StaffApp.jsx';
import { useMatchPanels } from './MatchDesk.jsx';
import {
  Network, Play, RotateCcw, Shuffle, GripVertical, ArrowUp, ArrowDown, Save, Dices, Download, Trash, ListOrdered, Layers,
} from '../icons.js';

export const TYPE_LABEL = { round_robin: 'Groups (round robin)', swiss: 'Swiss', double_elim: 'Double elimination', single_elim: 'Single elimination' };

// ---------------------------------------------------------------- seeding editor
function SeedingEditor({ st, first }) {
  const { t } = useLang();
  const { teamById } = useData();
  const [teams] = useStaffTeams();
  const [busy, run] = useAsync();
  const confirm = useConfirm();
  const [seeds, setSeeds] = useState(st.seeding);
  const [dragI, setDragI] = useState(null);
  const [overI, setOverI] = useState(null);
  const serverKey = JSON.stringify(st.seeding);
  useEffect(() => setSeeds(st.seeding), [serverKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(seeds) !== serverKey;
  const draw = st.draw;

  const pool = (teams || []).filter((x) => (first ? x.status === 'approved' : x.status !== 'rejected'));
  const nameOf = (id) => teamById.get(id)?.name || pool.find((x) => x.id === id)?.name;
  const teamOf = (id) => teamById.get(id) || pool.find((x) => x.id === id);

  const move = (from, to) => {
    if (to < 0 || to >= seeds.length || from === to) return;
    const a = [...seeds];
    const [x] = a.splice(from, 1);
    a.splice(to, 0, x);
    setSeeds(a);
  };
  const setAt = (i, id) => {
    const a = [...seeds];
    const j = a.indexOf(id);
    if (id != null && j > -1) a[j] = a[i]; // swap if the team is already seeded elsewhere
    a[i] = id;
    setSeeds(a);
  };
  const shuffle = () => {
    const a = [...seeds];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    setSeeds(a);
  };
  const save = () => run(() => api(`/stages/${st.id}/seeding`, { method: 'POST', body: { seeding: seeds } }), t('Seeding saved')).catch(() => {});
  const pull = async () => {
    try { await run(() => api(`/stages/${st.id}/pull`, { method: 'POST', body: {} }), t('Qualified teams moved in')); }
    catch (e) {
      if (e.data?.needsForce && await confirm({ title: t('The previous stage is not finished'), body: t('Use the current standings anyway? You can pull again later.'), confirmLabel: t('Use current standings') })) {
        run(() => api(`/stages/${st.id}/pull`, { method: 'POST', body: { force: true } }), t('Qualified teams moved in')).catch(() => {});
      }
    }
  };

  if (first && draw?.status === 'running') {
    return (
      <div className="panel panel-pad stack">
        <div className="row"><Dices color="var(--red-hi)" /><b>{t('The live draw is filling this stage')}</b></div>
        <p className="dim">{t('{n} of {m} teams drawn. Seeding is locked until the draw finishes or is reset.', { n: draw.picks.length, m: st.size })}</p>
        <div><Link to="/staff/draw" className="btn btn-red btn-sm"><Dices />{t('Open draw control')}</Link></div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="panel-title">{t('Seeding')} · {st.size}</div>
        <div className="row-wrap" style={{ '--gap': '6px' }}>
          {first && <Link to="/staff/draw" className="btn btn-ghost btn-xs"><Dices />{t('Live draw')}</Link>}
          {!first && <button className="btn btn-ghost btn-xs" onClick={pull} disabled={busy}><Download />{t('Pull qualified teams')}</button>}
          <button className="btn btn-ghost btn-xs" onClick={shuffle} disabled={busy}><Shuffle />{t('Shuffle')}</button>
        </div>
      </div>
      <div style={{ padding: 12 }}>
        {first && draw?.status === 'done' && <div className="hint" style={{ marginBottom: 10 }}>{t('This order comes from the live draw. Editing it here overrides the draw.')}</div>}
        {!seeds.length ? <Empty icon={<Network />} title={t('No teams yet')}>{first ? t('Approve teams to fill this stage.') : t('Teams arrive when the previous stage finishes.')}</Empty> : (
          <div className="seed-list">
            {seeds.map((id, i) => {
              const place = seedPlace(st, i + 1);
              const where = place?.kind === 'group' ? t('Group {g}', { g: place.group }) : place?.kind === 'match' ? `M${st.matches.find((m) => m.id === place.matchId)?.num ?? '–'}` : '';
              const label = st.seedLabels?.[i];
              return (
                <div
                  key={i}
                  className={`seed-item ${dragI === i ? 'dragging' : ''} ${overI === i && dragI !== i ? 'drag-over' : ''}`}
                  draggable
                  onDragStart={(e) => { setDragI(i); e.dataTransfer.effectAllowed = 'move'; }}
                  onDragOver={(e) => { e.preventDefault(); setOverI(i); }}
                  onDragLeave={() => setOverI(null)}
                  onDrop={(e) => { e.preventDefault(); move(dragI, i); setDragI(null); setOverI(null); }}
                  onDragEnd={() => { setDragI(null); setOverI(null); }}
                >
                  <span className="grip" aria-hidden="true"><GripVertical /></span>
                  <span className="sn num">#{i + 1}</span>
                  <TeamLogo team={teamOf(id)} size={28} />
                  <div style={{ minWidth: 0 }}>
                    <select className="select input-sm" value={id ?? ''} onChange={(e) => setAt(i, e.target.value ? Number(e.target.value) : null)} aria-label={t('Seed {n}', { n: i + 1 })}>
                      <option value="">{t('— empty —')}</option>
                      {pool.map((x) => <option key={x.id} value={x.id}>{x.name}{x.status === 'disqualified' ? ` (${t('disqualified')})` : ''}</option>)}
                      {id != null && !pool.some((x) => x.id === id) && <option value={id}>{nameOf(id) || t('Unknown team')}</option>}
                    </select>
                    {label && <small className="gp">{t('From')}: {seedLabelText(label, t)}</small>}
                  </div>
                  <span className="gp nowrap">{where}</span>
                  <span className="row" style={{ '--gap': '2px' }}>
                    <button className="btn btn-quiet btn-xs btn-icon" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={t('Move up')}><ArrowUp /></button>
                    <button className="btn btn-quiet btn-xs btn-icon" onClick={() => move(i, i + 1)} disabled={i === seeds.length - 1} aria-label={t('Move down')}><ArrowDown /></button>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="modal-foot" style={{ position: 'static' }}>
        {dirty && <span className="hint" style={{ marginInlineEnd: 'auto' }}>{t('Unsaved changes')}</span>}
        <button className="btn btn-ghost btn-sm" onClick={() => setSeeds(st.seeding)} disabled={!dirty || busy}>{t('Undo changes')}</button>
        <button className="btn btn-gold btn-sm" onClick={save} disabled={!dirty || busy}><Save />{t('Save seeding')}</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- manual standings order
function OverrideModal({ st, gi, onClose }) {
  const { t } = useLang();
  const { teamById } = useData();
  const [busy, run] = useAsync();
  const group = st.standings[gi];
  const [order, setOrder] = useState(group.rows.map((r) => r.team));
  const move = (i, d) => { const a = [...order]; [a[i], a[i + d]] = [a[i + d], a[i]]; setOrder(a); };
  const has = !!st.rankOverride?.[gi];
  const save = (clear) => run(() => api(`/stages/${st.id}/rank-override`, { method: 'POST', body: clear ? { group: gi } : { group: gi, order } }), t('Standings updated')).then(onClose).catch(() => {});
  return (
    <Modal
      title={group.name ? t('Group {g} order', { g: group.name }) : t('Standings order')}
      onClose={onClose}
      footer={(
        <>
          {has && <button className="btn btn-quiet" style={{ marginInlineEnd: 'auto' }} onClick={() => save(true)} disabled={busy}><RotateCcw />{t('Back to automatic')}</button>}
          <button className="btn btn-ghost" onClick={onClose}>{t('Cancel')}</button>
          <button className="btn btn-gold" onClick={() => save(false)} disabled={busy}>{t('Save order')}</button>
        </>
      )}
    >
      <div className="stack" style={{ '--gap': '12px' }}>
        <p className="hint">{t('Use this only to settle a tie the automatic tiebreakers can’t (for example after a tiebreaker match or an admin decision). The order you set decides who qualifies.')}</p>
        <div className="seed-list">
          {order.map((id, i) => (
            <div key={id ?? i} className="seed-item" style={{ gridTemplateColumns: '40px 30px minmax(0,1fr) auto' }}>
              <span className="sn num">{i + 1}</span>
              <TeamLogo team={teamById.get(id)} size={26} />
              <b className="ellipsis">{teamById.get(id)?.name || t('TBD')}</b>
              <span className="row" style={{ '--gap': '2px' }}>
                <button className="btn btn-quiet btn-xs btn-icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('Move up')}><ArrowUp /></button>
                <button className="btn btn-quiet btn-xs btn-icon" onClick={() => move(i, 1)} disabled={i === order.length - 1} aria-label={t('Move down')}><ArrowDown /></button>
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- page
export default function StagesPage({ id }) {
  const { t } = useLang();
  const { stages } = useData();
  const { navigate } = useRouter();
  const [busy, run] = useAsync();
  const confirm = useConfirm();
  const [ov, setOv] = useState(null);
  const { panels, onEdit } = useMatchPanels();
  const st = stages.find((s) => String(s.id) === String(id)) || stages.find((s) => s.status === 'live' && !s.complete) || stages[0];
  const i = stages.indexOf(st);
  const prev = stages[i - 1];
  const next = stages[i + 1];

  const ready = useMemo(() => st && st.seeding.length === st.size && st.seeding.every((x) => x != null) && st.size >= 2, [st]);

  if (!stages.length) {
    return <div className="panel"><Empty icon={<Layers />} title={t('No format yet')}><p>{t('Choose a format first. Brackets are created from it.')}</p><Link to="/staff/format" className="btn btn-gold btn-sm" style={{ marginTop: 12 }}>{t('Set up the format')}</Link></Empty></div>;
  }

  const post = (path, msg, body = {}) => run(() => api(`/stages/${st.id}/${path}`, { method: 'POST', body }), msg).catch(() => {});
  const start = async () => {
    if (await confirm({ title: t('Start “{s}”?', { s: st.name }), body: t('The seeding locks and matches become playable. You can move it back to setup as long as no result has been reported.'), confirmLabel: t('Start stage') })) post('start', t('Stage started'));
  };
  const unstart = async () => {
    if (await confirm({ title: t('Move back to setup?'), body: t('Matches are hidden from the match desk again and seeding can be edited.'), confirmLabel: t('Back to setup') })) post('unstart', t('Stage moved back to setup'));
  };
  const clear = async () => {
    if (await confirm({ title: t('Clear every result in “{s}”?', { s: st.name }), body: t('All scores of this stage are deleted. This can’t be undone.'), danger: true, typeToConfirm: 'CLEAR', confirmLabel: t('Clear results') })) post('clear', t('Results cleared'));
  };
  const swissNext = () => post('swiss-next', t('Next round paired'));

  const roundOpen = st.type === 'swiss' && st.status === 'live' && !st.complete && st.matches.every((m) => ['done', 'bye'].includes(m.status));
  const hasResults = st.matches.some((m) => m.result);

  return (
    <div className="stack" style={{ '--gap': '18px' }}>
      <div className="seg" role="tablist" style={{ flexWrap: 'wrap', alignSelf: 'flex-start' }}>
        {stages.map((s, k) => (
          <button key={s.id} type="button" aria-pressed={s.id === st.id} onClick={() => navigate(`/staff/stages/${s.id}`, { replace: true })}>
            {k + 1}. {s.name}
            {s.status === 'live' && !s.complete && <span className="live-dot" style={{ marginInlineStart: 6 }} />}
          </button>
        ))}
      </div>

      <div className="panel panel-pad spread" style={{ flexWrap: 'wrap' }}>
        <div>
          <div className="row" style={{ '--gap': '10px' }}>
            <h2 style={{ fontSize: 22 }}>{st.name}</h2>
            <span className={`chip ${st.complete ? 'chip-ok' : st.status === 'live' ? 'chip-live' : 'chip-outline'}`}>{st.complete ? t('Complete') : st.status === 'live' ? t('Live') : t('Setup')}</span>
          </div>
          <p className="dim" style={{ marginTop: 4 }}>{t(TYPE_LABEL[st.type])} · {t('{n} teams', { n: st.size })} · {t('{d}/{n} matches played', { d: st.progress.done, n: st.progress.total })}</p>
        </div>
        <div className="row-wrap">
          {st.status === 'setup' && <button className="btn btn-gold" onClick={start} disabled={busy || !ready || (prev && !prev.complete && prev.status === 'setup')}><Play />{t('Start stage')}</button>}
          {st.status === 'live' && !hasResults && (!next || next.status === 'setup') && <button className="btn btn-ghost btn-sm" onClick={unstart} disabled={busy}><RotateCcw />{t('Back to setup')}</button>}
          {roundOpen && <button className="btn btn-gold" onClick={swissNext} disabled={busy}><ListOrdered />{t('Pair next round')}</button>}
          {st.status === 'live' && hasResults && <button className="btn btn-danger btn-sm" onClick={clear} disabled={busy || (next && next.status !== 'setup')}><Trash />{t('Clear results')}</button>}
        </div>
      </div>

      {st.status === 'setup' && !ready && st.size >= 2 && (
        <div className="hint">{i === 0 ? t('Every seed needs a team before the stage can start. Run the live draw or fill the seeding below.') : t('Pull the qualified teams from “{s}” when it finishes, then start.', { s: prev?.name })}</div>
      )}
      {st.complete && next?.status === 'setup' && (
        <div className="warnbox"><Network /><div>{t('This stage is finished.')} <Link to={`/staff/stages/${next.id}`} className="gold">{t('Seed “{s}” now →', { s: next.name })}</Link></div></div>
      )}

      {st.status === 'setup' ? (
        <div className="fb" style={{ gridTemplateColumns: 'minmax(0, 440px) minmax(0, 1fr)' }}>
          <SeedingEditor key={st.id} st={st} first={i === 0} />
          <div className="panel" style={{ padding: 12, minWidth: 0 }}>
            <div className="panel-title" style={{ padding: '4px 6px 12px' }}>{t('Preview')}</div>
            <StageView st={st} />
          </div>
        </div>
      ) : (
        <>
          <p className="hint">{t('Click a match to report a score, set a time or stream, or swap a team.')}</p>
          <StageView
            st={st}
            onSelect={(m) => onEdit(st, m)}
            groupAction={(gi) => <button className="btn btn-quiet btn-xs" onClick={() => setOv(gi)}><ListOrdered />{st.rankOverride?.[gi] ? t('Order (manual)') : t('Order')}</button>}
          />
          {st.type === 'swiss' && <div><button className="btn btn-quiet btn-sm" onClick={() => setOv(0)}><ListOrdered />{t('Set standings order by hand')}</button></div>}
        </>
      )}
      {ov != null && <OverrideModal st={st} gi={ov} onClose={() => setOv(null)} />}
      {panels}
    </div>
  );
}
