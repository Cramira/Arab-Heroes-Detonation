import { useMemo, useState } from 'react';
import { useLang } from '../lib/i18n.jsx';
import { useData, slotInfo, roundName, matchContext, mapName } from '../lib/data.jsx';
import { api } from '../lib/api.js';
import { Modal, Field, Seg, useToast, useConfirm } from '../components/ui.jsx';
import { TeamLogo } from '../components/brand.jsx';
import { matchHref } from '../components/matches.jsx';
import { Link } from '../lib/router.jsx';
import { bestOfFor, BYE } from '../../shared/engine.js';
import { toLocalInput, fromLocalInput } from '../lib/time.js';
import { Alert, Radio, RotateCcw, Save, ExternalLink, Plus, Trash, Swords, ClipboardList } from '../icons.js';

const stagePath = (st, m) => `/stages/${st.id}/matches/${encodeURIComponent(m.id)}`;

/** Where the winner / loser of a match go next (for the "what happens" box). */
function consequences(st, m, t) {
  const next = st.matches.find((x) => x.slots.some((s) => s.src.t === 'win' && s.src.m === m.id));
  const drop = st.matches.find((x) => x.slots.some((s) => s.src.t === 'lose' && s.src.m === m.id));
  if (st.type === 'round_robin' || st.type === 'swiss') return { win: t('Standings update right away'), lose: null };
  if (m.id === 'GF1' && st.matches.some((x) => x.id === 'GF2')) {
    return { win: t('If the upper-bracket team wins, they are champions. If the lower-bracket team wins, a reset final is played.'), lose: null };
  }
  return {
    win: next ? t('advances to {r}', { r: roundName(st, next.bracket, next.round, t) }) : t('wins the stage'),
    lose: drop ? t('drops to {r}', { r: roundName(st, drop.bracket, drop.round, t) }) : t('is eliminated'),
  };
}

export async function sendWithCascade(confirm, t, fn) {
  try {
    return await fn(false);
  } catch (e) {
    if (e.status === 409 && e.data?.needsCascade) {
      const ok = await confirm({
        title: t('Later results will be cleared'),
        body: t('Matches {list} were played using this result. They will be reset and must be reported again.', { list: e.data.affected.map((n) => `M${n}`).join(', ') }),
        confirmLabel: t('Reset them and continue'),
        danger: true,
      });
      if (!ok) return null;
      return fn(true);
    }
    throw e;
  }
}

// ---------------------------------------------------------------- report score
export function ReportModal({ st, m, onClose }) {
  const { t } = useLang();
  const { teamById, settings } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const bo = bestOfFor(st, m);
  const toWin = Math.ceil(bo / 2);
  const a = slotInfo(st, m, 0, teamById, t);
  const b = slotInfo(st, m, 1, teamById, t);
  const names = [a.team?.name || a.label, b.team?.name || b.label];
  const prev = m.result;
  const [mode, setMode] = useState(prev?.forfeit != null ? 'forfeit' : prev && !prev.games?.length ? 'series' : 'maps');
  const [games, setGames] = useState(() => Array.from({ length: bo }, (_, i) => {
    const g = prev?.games?.[i];
    return { map: g?.map || '', a: g ? String(g.r[0]) : '', b: g ? String(g.r[1]) : '', atk: g?.atk ?? null };
  }));
  const [series, setSeries] = useState(prev && !prev.games?.length ? [...prev.score] : [0, 0]);
  const [ff, setFf] = useState(prev?.forfeit ?? 1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  // live series score from maps
  const calc = useMemo(() => {
    const sc = [0, 0];
    let decidedAt = -1;
    const rows = games.map((g, i) => {
      const x = g.a === '' ? null : Number(g.a), y = g.b === '' ? null : Number(g.b);
      const off = decidedAt > -1 && i > decidedAt;
      let w = null;
      if (!off && x != null && y != null && x !== y) {
        w = x > y ? 0 : 1;
        sc[w]++;
        if (sc[w] === toWin && decidedAt === -1) decidedAt = i;
      }
      const odd = w != null && Math.max(x, y) < settings.roundsToWin;
      return { x, y, w, off, odd, tie: x != null && y != null && x === y };
    });
    return { rows, sc, done: decidedAt > -1 };
  }, [games, toWin, settings.roundsToWin]);

  const score = mode === 'maps' ? calc.sc : mode === 'series' ? series : (ff === 0 ? [0, toWin] : [toWin, 0]);
  const winner = mode === 'forfeit' ? 1 - ff : score[0] > score[1] ? 0 : score[1] > score[0] ? 1 : null;
  const valid = mode === 'forfeit' || (winner != null && Math.max(...score) === toWin && (mode !== 'maps' || calc.done));
  const cons = consequences(st, m, t);

  const setG = (i, patch) => setGames(games.map((g, k) => (k === i ? { ...g, ...patch } : g)));

  const submit = async () => {
    setErr(null);
    setBusy(true);
    const body = mode === 'forfeit' ? { forfeit: ff }
      : mode === 'series' ? { score: series }
        : { games: games.filter((_, i) => !calc.rows[i].off).filter((g) => g.a !== '' && g.b !== '').map((g) => ({ map: g.map || null, r: [Number(g.a), Number(g.b)], atk: g.atk })) };
    try {
      const r = await sendWithCascade(confirm, t, (cascade) => api(`${stagePath(st, m)}/report`, { method: 'POST', body: { ...body, cascade } }));
      if (r) { toast(t('Result saved')); onClose(); }
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal
      title={t('Report result')}
      size="lg"
      onClose={onClose}
      footer={(
        <>
          <span className="hint" style={{ marginInlineEnd: 'auto' }}>{st.name} · {matchContext(st, m, t)} · M{m.num} · Bo{bo}</span>
          <button className="btn btn-ghost" onClick={onClose}>{t('Cancel')}</button>
          <button className="btn btn-gold" disabled={!valid || busy} onClick={submit}><Save />{prev ? t('Update result') : t('Confirm result')}</button>
        </>
      )}
    >
      <div className="stack" style={{ '--gap': '18px' }}>
        <div className="rep-teams">
          <div className="rep-team"><TeamLogo team={a.team} size={56} /><span>{names[0]}</span></div>
          <div className="rep-series num" dir="ltr">
            <span className={winner === 0 ? 'w' : ''}>{mode === 'forfeit' ? (ff === 0 ? 'FF' : 'W') : score[0]}</span>
            <span className="muted" style={{ fontSize: 26 }}>:</span>
            <span className={winner === 1 ? 'w' : ''}>{mode === 'forfeit' ? (ff === 1 ? 'FF' : 'W') : score[1]}</span>
          </div>
          <div className="rep-team"><TeamLogo team={b.team} size={56} /><span>{names[1]}</span></div>
        </div>

        <Seg value={mode} onChange={setMode} options={[
          { value: 'maps', label: t('Map by map') },
          { value: 'series', label: t('Series score only') },
          { value: 'forfeit', label: t('Forfeit') },
        ]} />

        {mode === 'maps' && (
          <div>
            {games.map((g, i) => {
              const r = calc.rows[i];
              return (
                <div key={i} className={`rep-game ${r.off ? 'off' : ''}`}>
                  <span className="n">{t('Map {n}', { n: i + 1 })}</span>
                  <select className="select input-sm" value={g.map} onChange={(e) => setG(i, { map: e.target.value })} disabled={r.off} aria-label={t('Map')}>
                    <option value="">{t('Choose map')}</option>
                    {settings.maps.map((mp) => <option key={mp.id} value={mp.id}>{mp.name}</option>)}
                  </select>
                  <select className="select input-sm" style={{ width: 170 }} value={g.atk ?? ''} onChange={(e) => setG(i, { atk: e.target.value === '' ? null : Number(e.target.value) })} disabled={r.off} aria-label={t('Started on attack')}>
                    <option value="">{t('Started on attack: ?')}</option>
                    <option value="0">{t('{team} attacked first', { team: names[0] })}</option>
                    <option value="1">{t('{team} attacked first', { team: names[1] })}</option>
                  </select>
                  <div className="rep-rounds" dir="ltr">
                    <input className={`input ${r.w === 0 ? 'win' : ''}`} inputMode="numeric" value={g.a} onChange={(e) => setG(i, { a: e.target.value.replace(/\D/g, '').slice(0, 2) })} disabled={r.off} aria-label={t('Rounds {team}', { team: names[0] })} placeholder="0" />
                    <span className="muted">:</span>
                    <input className={`input ${r.w === 1 ? 'win' : ''}`} inputMode="numeric" value={g.b} onChange={(e) => setG(i, { b: e.target.value.replace(/\D/g, '').slice(0, 2) })} disabled={r.off} aria-label={t('Rounds {team}', { team: names[1] })} placeholder="0" />
                  </div>
                  <span style={{ width: 90, fontSize: 12 }} className={r.tie ? 'neg' : r.odd ? 'gold' : 'muted'}>
                    {r.off ? t('Not needed') : r.tie ? t('No draws') : r.odd ? t('Below {n}?', { n: settings.roundsToWin }) : r.w != null ? t('{team} win', { team: names[r.w] }).slice(0, 26) : ''}
                  </span>
                </div>
              );
            })}
            <p className="hint" style={{ marginTop: 10 }}>{t('Enter rounds won on each map (first to {n}). The series score and the winner update automatically.', { n: settings.roundsToWin })}</p>
          </div>
        )}

        {mode === 'series' && (
          <div className="row" style={{ justifyContent: 'center', '--gap': '20px' }}>
            {[0, 1].map((i) => (
              <Field key={i} label={names[i]}>
                <select className="select" value={series[i]} onChange={(e) => setSeries(series.map((v, k) => (k === i ? Number(e.target.value) : v)))}>
                  {Array.from({ length: toWin + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </Field>
            ))}
          </div>
        )}

        {mode === 'forfeit' && (
          <Field label={t('Which team forfeits?')}>
            <Seg value={ff} onChange={setFf} options={[{ value: 0, label: names[0] }, { value: 1, label: names[1] }]} />
          </Field>
        )}

        {winner != null && valid && (
          <div className="consequence">
            <span><b>{names[winner]}</b> {cons.win}</span>
            {cons.lose && <span><b>{names[1 - winner]}</b> {cons.lose}</span>}
          </div>
        )}
        {prev && <div className="warnbox"><Alert />{t('This match already has a result. Saving replaces it.')}</div>}
        {err && <div className="errbox">{err}</div>}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- edit match (drawer)
function vetoTemplate(bo, pool) {
  const n = pool.length;
  if (n <= 1) return [{ team: null, action: 'decider', map: pool[0]?.id || null }];
  const steps = [];
  const picks = bo > 1 ? Math.min(bo - 1, n - 1) : 0;
  const bans = Math.max(0, n - 1 - picks);
  const preBans = Math.ceil(bans / 2) > 0 && picks > 0 ? Math.min(2, bans) : bans;
  let team = 0;
  for (let i = 0; i < preBans; i++) { steps.push({ team, action: 'ban', map: null }); team = 1 - team; }
  for (let i = 0; i < picks; i++) { steps.push({ team, action: 'pick', map: null }); team = 1 - team; }
  for (let i = preBans; i < bans; i++) { steps.push({ team, action: 'ban', map: null }); team = 1 - team; }
  steps.push({ team: null, action: 'decider', map: null });
  return steps;
}

export function MatchEditor({ st, m, onClose }) {
  const { t } = useLang();
  const { teamById, settings, state } = useData();
  const toast = useToast();
  const confirm = useConfirm();
  const [report, setReport] = useState(false);
  const [when, setWhen] = useState(toLocalInput(m.scheduledAt));
  const [stream, setStream] = useState(m.stream || '');
  const [veto, setVeto] = useState(m.veto || []);
  const [ov, setOv] = useState([m.slots[0].override ?? '', m.slots[1].override ?? '']);
  const a = slotInfo(st, m, 0, teamById, t);
  const b = slotInfo(st, m, 1, teamById, t);
  const names = [a.team?.name || a.label, b.team?.name || b.label];
  const elim = st.type === 'single_elim' || st.type === 'double_elim';
  const canPlay = st.status === 'live' && ['ready', 'live', 'done'].includes(m.status);

  const patch = async (body, msg) => {
    try { await api(stagePath(st, m), { method: 'PATCH', body }); toast(msg || t('Saved')); }
    catch (e) { toast(e.message, 'error'); }
  };
  const reset = async () => {
    const ok = await confirm({ title: t('Reset this result?'), body: t('The score is removed and the teams go back to “ready”.'), confirmLabel: t('Reset result'), danger: true });
    if (!ok) return;
    try {
      const r = await sendWithCascade(confirm, t, (cascade) => api(`${stagePath(st, m)}/reset`, { method: 'POST', body: { cascade } }));
      if (r) toast(t('Result reset'));
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <>
      <Modal drawer title={`M${m.num ?? ''} · ${roundName(st, m.bracket, m.round, t)}`} onClose={onClose}>
        <div className="stack" style={{ '--gap': '22px' }}>
          <div className="rep-teams" style={{ padding: 14 }}>
            <div className="rep-team" style={{ fontSize: 14 }}><TeamLogo team={a.team} size={40} /><span>{names[0]}</span></div>
            <div className="rep-series num" style={{ fontSize: 30 }} dir="ltr">{m.result ? `${m.result.score[0]} : ${m.result.score[1]}` : 'vs'}</div>
            <div className="rep-team" style={{ fontSize: 14 }}><TeamLogo team={b.team} size={40} /><span>{names[1]}</span></div>
          </div>

          <div className="row-wrap">
            <button className="btn btn-gold btn-sm" disabled={!canPlay} onClick={() => setReport(true)}><ClipboardList />{m.result ? t('Edit result') : t('Report result')}</button>
            {m.status !== 'done' && (
              <button className={`btn btn-sm ${m.live ? 'btn-red' : 'btn-ghost'}`} disabled={!canPlay} onClick={() => patch({ live: !m.live }, m.live ? t('Match is no longer live') : t('Match is live'))}>
                <Radio />{m.live ? t('Stop live') : t('Go live')}
              </button>
            )}
            {m.result && <button className="btn btn-danger btn-sm" onClick={reset}><RotateCcw />{t('Reset result')}</button>}
            <Link to={matchHref(st, m)} target="_blank" className="btn btn-quiet btn-sm"><ExternalLink />{t('Public page')}</Link>
          </div>
          {!canPlay && <p className="hint">{st.status !== 'live' ? t('Start this stage to report results.') : t('Waiting for both teams.')}</p>}

          <div className="divider" />
          <div className="stack" style={{ '--gap': '14px' }}>
            <div className="panel-title">{t('Schedule & stream')}</div>
            <Field label={t('Start time (your time zone)')}>
              <div className="row" style={{ '--gap': '8px' }}>
                <input type="datetime-local" className="input grow" value={when} onChange={(e) => setWhen(e.target.value)} />
                <button className="btn btn-ghost btn-sm" onClick={() => patch({ scheduledAt: fromLocalInput(when) })}>{t('Save')}</button>
              </div>
            </Field>
            <Field label={t('Stream link')} hint={t('YouTube, Twitch, Kick or TikTok link shown on the match page')}>
              <div className="row" style={{ '--gap': '8px' }}>
                <input className="input grow" value={stream} onChange={(e) => setStream(e.target.value)} placeholder="https://" dir="ltr" />
                <button className="btn btn-ghost btn-sm" onClick={() => patch({ stream: stream.trim() || null })}>{t('Save')}</button>
              </div>
            </Field>
            <Field label={t('Best of')}>
              <Seg small value={m.bestOf || 0} onChange={(v) => patch({ bestOf: v || null })} options={[
                { value: 0, label: t('Round default (Bo{n})', { n: bestOfFor(st, { ...m, bestOf: null }) }) },
                { value: 1, label: 'Bo1' }, { value: 3, label: 'Bo3' }, { value: 5, label: 'Bo5' },
              ]} />
            </Field>
          </div>

          {elim && !m.result && (
            <>
              <div className="divider" />
              <div className="stack" style={{ '--gap': '12px' }}>
                <div className="panel-title">{t('Teams in this match')}</div>
                <p className="hint">{t('Normally teams arrive automatically from earlier results. Override only to fix a mistake or handle a disqualification.')}</p>
                {[0, 1].map((i) => (
                  <Field key={i} label={t('Slot {n}', { n: i + 1 })}>
                    <select className="select" value={ov[i]} onChange={(e) => setOv(ov.map((v, k) => (k === i ? (e.target.value === '' ? '' : e.target.value === BYE ? BYE : Number(e.target.value)) : v)))}>
                      <option value="">{t('Automatic')}</option>
                      <option value={BYE}>{t('Bye')}</option>
                      {state.teams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
                    </select>
                  </Field>
                ))}
                <div className="row">
                  <button className="btn btn-ghost btn-sm" onClick={() => setOv([ov[1], ov[0]])}><Swords />{t('Swap')}</button>
                  <button className="btn btn-gold btn-sm" onClick={() => patch({ slots: ov.map((v) => (v === '' ? null : v)) }, t('Teams updated'))}>{t('Apply')}</button>
                </div>
              </div>
            </>
          )}

          <div className="divider" />
          <div className="stack" style={{ '--gap': '10px' }}>
            <div className="spread">
              <div className="panel-title">{t('Map veto')}</div>
              <button className="btn btn-quiet btn-xs" onClick={() => setVeto(vetoTemplate(bestOfFor(st, m), settings.maps))}>{t('Fill template')}</button>
            </div>
            {veto.map((v, i) => (
              <div key={i} className="row" style={{ '--gap': '6px' }}>
                <span className="muted num" style={{ width: 18 }}>{i + 1}</span>
                <select className="select input-sm" style={{ width: 120 }} value={v.action} onChange={(e) => setVeto(veto.map((x, k) => (k === i ? { ...x, action: e.target.value, team: e.target.value === 'decider' ? null : x.team ?? 0 } : x)))}>
                  <option value="ban">{t('Ban')}</option><option value="pick">{t('Pick')}</option><option value="decider">{t('Decider')}</option>
                </select>
                {v.action !== 'decider' && (
                  <select className="select input-sm grow" value={v.team ?? ''} onChange={(e) => setVeto(veto.map((x, k) => (k === i ? { ...x, team: e.target.value === '' ? null : Number(e.target.value) } : x)))}>
                    <option value="0">{names[0]}</option><option value="1">{names[1]}</option>
                  </select>
                )}
                <select className="select input-sm grow" value={v.map ?? ''} onChange={(e) => setVeto(veto.map((x, k) => (k === i ? { ...x, map: e.target.value || null } : x)))}>
                  <option value="">{t('Map')}</option>
                  {settings.maps.map((mp) => <option key={mp.id} value={mp.id}>{mp.name}</option>)}
                </select>
                <button className="btn btn-quiet btn-xs btn-icon" onClick={() => setVeto(veto.filter((_, k) => k !== i))} aria-label={t('Remove')}><Trash /></button>
              </div>
            ))}
            <div className="row">
              <button className="btn btn-ghost btn-xs" onClick={() => setVeto([...veto, { team: 0, action: 'ban', map: null }])}><Plus />{t('Add step')}</button>
              <button className="btn btn-gold btn-xs" onClick={() => patch({ veto }, t('Veto saved'))}>{t('Save veto')}</button>
            </div>
            {m.veto?.length > 0 && <p className="hint">{m.veto.map((v) => mapName(settings, v.map)).filter(Boolean).join(' · ')}</p>}
          </div>
        </div>
      </Modal>
      {report && <ReportModal st={st} m={m} onClose={() => setReport(false)} />}
    </>
  );
}
