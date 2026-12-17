import { useState } from 'react';
import { useLang } from '../lib/i18n.jsx';
import { useData, slotInfo, matchContext } from '../lib/data.jsx';
import { api } from '../lib/api.js';
import { TeamLogo } from '../components/brand.jsx';
import { Seg, Empty, useToast } from '../components/ui.jsx';
import { TeamFinder } from '../components/stage.jsx';
import { scoreText } from '../components/matches.jsx';
import { bestOfFor } from '../../shared/engine.js';
import { fmtTime, fmtDay } from '../lib/time.js';
import { ReportModal, MatchEditor } from './MatchTools.jsx';
import { Radio, ClipboardList, Pencil, CircleCheck } from '../icons.js';

export function DeskRow({ st, m, onReport, onEdit }) {
  const { t, lang } = useLang();
  const { teamById } = useData();
  const toast = useToast();
  const a = slotInfo(st, m, 0, teamById, t);
  const b = slotInfo(st, m, 1, teamById, t);
  const canPlay = st.status === 'live' && ['ready', 'live', 'done'].includes(m.status);
  const toggleLive = async () => {
    try { await api(`/stages/${st.id}/matches/${encodeURIComponent(m.id)}`, { method: 'PATCH', body: { live: !m.live } }); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div className={`desk-row ${m.status === 'live' ? 'is-live' : ''}`}>
      <div className="ctx">
        <b>M{m.num} · {matchContext(st, m, t)}</b>
        <span className="ellipsis" style={{ display: 'block' }}>{st.name}</span>
        <div>{m.status === 'live' ? <span className="chip chip-live" style={{ height: 18 }}>{t('LIVE')}</span> : m.scheduledAt ? `${fmtDay(m.scheduledAt, lang)} ${fmtTime(m.scheduledAt, lang)}` : t('No time set')}</div>
      </div>
      <div className="t"><TeamLogo team={a.team} size={28} /><span className={`ellipsis ${a.team ? '' : 'muted'}`}>{a.team?.name || a.label}</span></div>
      <div className="sc num" dir="ltr">{m.status === 'done' ? `${scoreText(m, 0)} : ${scoreText(m, 1)}` : <span className="muted" style={{ fontSize: 13 }}>Bo{bestOfFor(st, m)}</span>}</div>
      <div className="t r"><TeamLogo team={b.team} size={28} /><span className={`ellipsis ${b.team ? '' : 'muted'}`}>{b.team?.name || b.label}</span></div>
      <div className="acts">
        {m.status !== 'done' && (
          <button className={`btn btn-xs ${m.live ? 'btn-red' : 'btn-ghost'}`} disabled={!canPlay} onClick={toggleLive} title={m.live ? t('Stop live') : t('Go live')}><Radio />{m.live ? t('Live') : t('Go live')}</button>
        )}
        <button className="btn btn-gold btn-xs" disabled={!canPlay} onClick={() => onReport(st, m)}><ClipboardList />{m.status === 'done' ? t('Edit') : t('Report')}</button>
        <button className="btn btn-ghost btn-xs btn-icon" onClick={() => onEdit(st, m)} title={t('Edit match')} aria-label={t('Edit match')}><Pencil /></button>
      </div>
    </div>
  );
}

export function useMatchPanels() {
  const { stages } = useData();
  const [rep, setRep] = useState(null);
  const [edit, setEdit] = useState(null);
  const find = (sel) => {
    if (!sel) return null;
    const st = stages.find((s) => s.id === sel.st);
    const m = st?.matches.find((x) => x.id === sel.m);
    return st && m ? { st, m } : null;
  };
  const r = find(rep), e = find(edit);
  const panels = (
    <>
      {r && <ReportModal st={r.st} m={r.m} onClose={() => setRep(null)} />}
      {e && <MatchEditor key={`${e.st.id}${e.m.id}`} st={e.st} m={e.m} onClose={() => setEdit(null)} />}
    </>
  );
  return {
    panels,
    onReport: (st, m) => setRep({ st: st.id, m: m.id }),
    onEdit: (st, m) => setEdit({ st: st.id, m: m.id }),
  };
}

export default function MatchDesk() {
  const { t } = useLang();
  const { matches } = useData();
  const live = matches.filter((x) => x.m.status === 'live');
  const ready = matches.filter((x) => x.m.status === 'ready');
  const [tab, setTab] = useState(live.length ? 'live' : 'ready');
  const [team, setTeam] = useState(null);
  const { panels, onReport, onEdit } = useMatchPanels();
  const byTime = (a, b) => (Date.parse(a.m.scheduledAt || '9999-01-01') - Date.parse(b.m.scheduledAt || '9999-01-01')) || a.st.idx - b.st.idx || (a.m.num || 0) - (b.m.num || 0);
  const lists = {
    live,
    ready: ready.sort(byTime),
    upcoming: matches.filter((x) => x.m.status === 'pending').sort(byTime),
    done: matches.filter((x) => x.m.status === 'done').sort((a, b) => byTime(b, a)),
  };
  const list = lists[tab].filter((x) => team == null || x.m.slots.some((s) => s.team === team));
  return (
    <div className="stack" style={{ '--gap': '16px' }}>
      <div className="row-wrap">
        <Seg value={tab} onChange={setTab} options={[
          { value: 'live', label: `${t('Live')} · ${lists.live.length}` },
          { value: 'ready', label: `${t('Ready to play')} · ${lists.ready.length}` },
          { value: 'upcoming', label: `${t('Waiting for teams')} · ${lists.upcoming.length}` },
          { value: 'done', label: `${t('Finished')} · ${lists.done.length}` },
        ]} />
        <TeamFinder value={team} onChange={setTeam} />
      </div>
      <p className="hint">{t('Workflow: set a match live when it starts, then report the score when it ends. Winners move on in the bracket automatically.')}</p>
      {list.length ? <div>{list.map((x) => <DeskRow key={x.key} st={x.st} m={x.m} onReport={onReport} onEdit={onEdit} />)}</div>
        : <div className="panel"><Empty icon={<CircleCheck />} title={t('Nothing here')}>{tab === 'live' ? t('No match is live. Open “Ready to play” to start one.') : t('No matches in this list.')}</Empty></div>}
      {panels}
    </div>
  );
}
