import { useEffect, useMemo, useState } from 'react';
import { useLang } from '../lib/i18n.jsx';
import { useData, roundName } from '../lib/data.jsx';
import { api } from '../lib/api.js';
import {
  defaultConfig, previewStage, resolveStage, estimateStage, advanceCount, minSize, roundKeys, snakeGroups, groupCount, STAGE_TYPES,
} from '../../shared/engine.js';
import { Field, Seg, Stepper, Switch, useAsync, useConfirm } from '../components/ui.jsx';
import { Bracket } from '../components/stage.jsx';
import { TYPE_LABEL } from './Stages.jsx';
import {
  LayoutGrid, Columns3, Layers, Network, Plus, Trash, ArrowUp, ArrowDown, ChevronDown, Save, Clock, Swords, Lock, Alert, Star, RotateCcw,
} from '../icons.js';

const TYPE_ICON = { round_robin: LayoutGrid, swiss: Columns3, double_elim: Layers, single_elim: Network };
const TYPE_DESC = {
  round_robin: 'Everyone in a group plays each other. Fair, many matches.',
  swiss: 'Teams with the same record meet. Few rounds, fair ranking.',
  double_elim: 'Teams are out after two losses. The esports favourite.',
  single_elim: 'Lose once and you are out. Short and dramatic.',
};
const BO = [1, 3, 5, 7].map((n) => ({ value: n, label: `Bo${n}` }));
let keySeq = 1;
const withKey = (s) => ({ ...s, _k: keySeq++ });

function stageOf(type, name, cfg = {}) {
  return withKey({ name, type, config: { ...defaultConfig(type), ...cfg } });
}
const PRESETS = [
  {
    id: 'groups-de', rec: true, title: 'Groups → Double elimination',
    desc: '4 groups (Bo1). Top 2 of each group go to an 8-team double elimination playoff (Bo3).',
    make: () => [stageOf('round_robin', 'Group Stage', { groups: 4, advance: 2, bestOf: 1 }), stageOf('double_elim', 'Playoffs', { bestOf: 3, finalBestOf: 3, grandFinalReset: true })],
  },
  {
    id: 'groups-se', title: 'Groups → Single elimination',
    desc: '4 groups (Bo1). Top 2 go to an 8-team knockout (Bo3, final Bo5) with a 3rd-place match.',
    make: () => [stageOf('round_robin', 'Group Stage', { groups: 4, advance: 2, bestOf: 1 }), stageOf('single_elim', 'Playoffs', { bestOf: 3, finalBestOf: 5, thirdPlace: true })],
  },
  {
    id: 'swiss-se', title: 'Swiss → Playoffs',
    desc: '5 Swiss rounds (Bo1) for everyone. The top 8 play a knockout (Bo3, final Bo5).',
    make: () => [stageOf('swiss', 'Swiss Stage', { rounds: 5, advance: 8, bestOf: 1 }), stageOf('single_elim', 'Playoffs', { bestOf: 3, finalBestOf: 5 })],
  },
  {
    id: 'de', title: 'Double elimination only',
    desc: 'One big bracket. Every team gets a second chance. Bo1, final Bo3.',
    make: () => [stageOf('double_elim', 'Main Bracket', { bestOf: 1, finalBestOf: 3, grandFinalReset: true })],
  },
  {
    id: 'se', title: 'Single elimination only',
    desc: 'The fastest format. Bo1, final Bo3.',
    make: () => [stageOf('single_elim', 'Main Bracket', { bestOf: 1, finalBestOf: 3 })],
  },
];

/** Labels a later stage shows for its seeds before the earlier stage is played ("A1", "#3"). */
function projectedLabels(prev, size) {
  if (!prev) return [];
  if (prev.type === 'round_robin') {
    const groups = snakeGroups(prev.size, groupCount(prev.config, prev.size));
    const out = [];
    for (let r = 0; r < (prev.config.advance | 0); r++) for (const g of groups) if (g.seeds.length > r) out.push(`${g.name}${r + 1}`);
    return out.slice(0, size);
  }
  return Array.from({ length: size }, (_, i) => `#${i + 1}`);
}

function makePreview(s, size, labels) {
  const p = previewStage(s.type, s.config, size);
  p.seeding = Array(size).fill(null);
  p.seedLabels = labels;
  p.status = 'setup';
  p.name = s.name;
  return resolveStage(p);
}

const plain = (draft) => draft.map(({ _k, ...s }) => s);
const fromServer = (stages) => stages.map((s) => withKey({ id: s.id, name: s.name, type: s.type, config: s.config, locked: s.status !== 'setup' }));
const formatKey = (stages) => JSON.stringify(stages.map((s) => [s.id, s.name, s.type, s.config, s.status]));

// ---------------------------------------------------------------- one stage
function StageCard({ s, i, count, size, nextSize, last, onChange, onRemove, onMove, preview }) {
  const { t } = useLang();
  const [adv, setAdv] = useState(false);
  const c = s.config;
  const set = (patch) => onChange({ ...s, config: { ...c, ...patch } });
  const setType = (type) => onChange({ ...s, type, config: { ...defaultConfig(type), bestOf: c.bestOf ?? defaultConfig(type).bestOf } });
  const locked = !!s.locked;
  const maxGroups = Math.max(1, Math.floor(size / 2));
  const G = s.type === 'round_robin' ? groupCount(c, size) : 0;
  const keys = preview ? roundKeys(preview) : [];

  return (
    <section className="stage-edit">
      <div className="stage-edit-head">
        <span className="ix">{i + 1}</span>
        <input className="input input-sm grow" value={s.name} maxLength={40} onChange={(e) => onChange({ ...s, name: e.target.value })} aria-label={t('Stage name')} style={{ fontWeight: 700 }} />
        {locked ? <span className="chip chip-warn"><Lock />{t('Started')}</span> : (
          <span className="row" style={{ '--gap': '2px' }}>
            <button className="btn btn-quiet btn-xs btn-icon" onClick={() => onMove(-1)} disabled={i === 0} aria-label={t('Move up')}><ArrowUp /></button>
            <button className="btn btn-quiet btn-xs btn-icon" onClick={() => onMove(1)} disabled={i === count - 1} aria-label={t('Move down')}><ArrowDown /></button>
            <button className="btn btn-quiet btn-xs btn-icon" onClick={onRemove} disabled={count === 1} aria-label={t('Remove stage')} title={t('Remove stage')}><Trash /></button>
          </span>
        )}
      </div>
      <div className="stage-edit-body">
        {locked && <p className="hint">{t('This stage has started, so only its name, best-of and round names can change.')}</p>}
        <div className="type-pick" role="group" aria-label={t('Stage type')}>
          {STAGE_TYPES.map((ty) => {
            const I = TYPE_ICON[ty];
            return (
              <button key={ty} type="button" aria-pressed={s.type === ty} onClick={() => !locked && s.type !== ty && setType(ty)} disabled={locked && s.type !== ty}>
                <I />{t(TYPE_LABEL[ty])}<small>{t(TYPE_DESC[ty])}</small>
              </button>
            );
          })}
        </div>

        <div className="opt-grid">
          {s.type === 'round_robin' && (
            <>
              <Field label={t('Groups')} hint={t('{n} teams per group', { n: G ? `${Math.floor(size / G)}${size % G ? `–${Math.ceil(size / G)}` : ''}` : '–' })}>
                <Stepper value={Math.min(c.groups, maxGroups)} onChange={(v) => !locked && set({ groups: v })} min={1} max={Math.min(16, maxGroups)} />
              </Field>
              <Field label={t('Advance per group')} hint={last ? t('Marked as qualified') : t('{n} teams go to the next stage', { n: nextSize })}>
                <Stepper value={c.advance} onChange={(v) => !locked && set({ advance: v })} min={last ? 0 : 1} max={Math.max(1, Math.ceil(size / Math.max(1, G)))} />
              </Field>
              <Field label={t('Play each other')}>
                <Seg small value={!!c.double} onChange={(v) => !locked && set({ double: v })} options={[{ value: false, label: t('Once') }, { value: true, label: t('Twice') }]} />
              </Field>
            </>
          )}
          {s.type === 'swiss' && (
            <>
              <Field label={t('Swiss rounds')} hint={t('Usually log₂ of the team count, rounded up')}>
                <Stepper value={c.rounds} onChange={(v) => !locked && set({ rounds: v })} min={1} max={Math.min(12, Math.max(1, size - 1))} />
              </Field>
              <Field label={last ? t('Top teams marked') : t('Teams that advance')}>
                <Stepper value={c.advance} onChange={(v) => !locked && set({ advance: v })} min={1} max={Math.max(1, size)} />
              </Field>
            </>
          )}
          {(s.type === 'single_elim' || s.type === 'double_elim') && !last && (
            <Field label={t('Teams that advance')} hint={t('Best placed teams go to the next stage')}>
              <Stepper value={c.advance} onChange={(v) => !locked && set({ advance: v })} min={1} max={Math.max(1, size)} />
            </Field>
          )}
          <Field label={t('Matches are')}>
            <Seg small value={c.bestOf} onChange={(v) => set({ bestOf: v })} options={BO} />
          </Field>
          {(s.type === 'single_elim' || s.type === 'double_elim') && (
            <Field label={s.type === 'double_elim' ? t('Grand final') : t('Final')}>
              <Seg small value={c.finalBestOf} onChange={(v) => set({ finalBestOf: v })} options={BO} />
            </Field>
          )}
        </div>

        {s.type === 'single_elim' && <Switch checked={c.thirdPlace} onChange={(v) => !locked && set({ thirdPlace: v })} disabled={locked} label={t('Play a match for 3rd place')} />}
        {s.type === 'double_elim' && <Switch checked={c.grandFinalReset} onChange={(v) => !locked && set({ grandFinalReset: v })} disabled={locked} label={t('Bracket reset: if the lower-bracket team wins the grand final, a second final is played')} />}

        {keys.length > 0 && (
          <div>
            <button type="button" className="btn btn-quiet btn-xs" onClick={() => setAdv((v) => !v)} aria-expanded={adv}>
              <ChevronDown style={{ transform: adv ? 'rotate(180deg)' : undefined }} />{t('Round names & best-of per round')}
            </button>
            {adv && (
              <div style={{ marginTop: 8 }}>
                {keys.map(({ key, bracket, round }) => {
                  const def = roundName({ ...preview, config: { ...preview.config, roundNames: {} } }, bracket, round, t);
                  const bo = c.roundBestOf?.[key] || 0;
                  return (
                    <div key={key} className="bo-row">
                      <input
                        className="input input-sm grow"
                        value={c.roundNames?.[key] || ''}
                        placeholder={def}
                        maxLength={40}
                        onChange={(e) => set({ roundNames: { ...c.roundNames, [key]: e.target.value } })}
                        aria-label={def}
                      />
                      <select className="select input-sm" style={{ width: 120 }} value={bo} onChange={(e) => set({ roundBestOf: { ...c.roundBestOf, [key]: Number(e.target.value) || undefined } })} aria-label={t('Best-of for {r}', { r: def })}>
                        <option value={0}>{t('Default')}</option>
                        {[1, 3, 5, 7].map((n) => <option key={n} value={n}>Bo{n}</option>)}
                      </select>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- preview
function PreviewPane({ s, preview, size }) {
  const { t } = useLang();
  if (!preview || size < minSize(s.type)) return <p className="hint" style={{ padding: 16 }}>{t('Not enough teams to draw this stage yet.')}</p>;
  if (s.type === 'round_robin') {
    return (
      <div className="opt-grid" style={{ padding: 14 }}>
        {preview.groups.map((g) => (
          <div key={g.name} className="panel" style={{ padding: 10 }}>
            <div className="panel-title" style={{ marginBottom: 8 }}>{t('Group {g}', { g: g.name })}</div>
            {g.seeds.map((sd) => <div key={sd} className="dim" style={{ fontSize: 13, padding: '2px 0' }}>{preview.seedLabels?.[sd - 1] || t('Seed {n}', { n: sd })}</div>)}
          </div>
        ))}
      </div>
    );
  }
  if (s.type === 'swiss') {
    return (
      <div style={{ padding: 14 }} className="stack">
        <div className="panel-title">{roundName(preview, 'S', 1, t)}</div>
        <div className="opt-grid" style={{ gap: 6 }}>
          {preview.matches.map((m) => (
            <div key={m.id} className="mini-match" style={{ fontSize: 13 }}>
              <span className="a">{t('Seed {n}', { n: m.slots[0].src.s })}</span><span className="s">vs</span>
              <span className="b">{m.slots[1].src.t === 'bye' ? t('Bye') : t('Seed {n}', { n: m.slots[1].src.s })}</span>
            </div>
          ))}
        </div>
        <p className="hint">{t('Later rounds are paired from the results.')}</p>
      </div>
    );
  }
  return <Bracket st={preview} onSelect={() => {}} />;
}

// ---------------------------------------------------------------- page
export default function FormatBuilder() {
  const { t } = useLang();
  const { stages, state, settings } = useData();
  const [busy, run] = useAsync();
  const confirm = useConfirm();
  const baseKey = formatKey(stages);
  const [draft, setDraft] = useState(() => fromServer(stages));
  const [base, setBase] = useState(baseKey);
  useEffect(() => { setDraft(fromServer(stages)); setBase(baseKey); }, [baseKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const approved = state.counts.approved;
  const [planN, setPlanN] = useState(approved >= 2 ? approved : settings.maxTeams);
  useEffect(() => { if (approved >= 2) setPlanN(approved); }, [approved]);
  const [sel, setSel] = useState(0);

  const anyLocked = draft.some((s) => s.locked);
  const dirty = JSON.stringify(plain(draft)) !== JSON.stringify(plain(fromServer(stages))) || base !== baseKey;

  // sizes, previews and estimates for the draft
  const calc = useMemo(() => {
    const out = [];
    let size = planN;
    let prev = null;
    draft.forEach((s, i) => {
      const preview = size >= minSize(s.type) ? makePreview(s, size, projectedLabels(prev, size)) : null;
      const est = estimateStage(s.type, s.config, size);
      const sizedStage = { ...s, size };
      const next = advanceCount(sizedStage);
      out.push({ size, preview, est, next });
      prev = sizedStage;
      size = i < draft.length - 1 ? next : size;
    });
    return out;
  }, [draft, planN]);

  const totals = calc.reduce((a, c) => ({ matches: a.matches + c.est.matches, maps: a.maps + c.est.maps, extra: a.extra + c.est.extra }), { matches: 0, maps: 0, extra: 0 });
  const hours = (totals.maps * (settings.minutesPerMap || 35)) / Math.max(1, settings.parallelMatches || 1) / 60;
  const problems = [];
  draft.forEach((s, i) => {
    const c = calc[i];
    if (c.size < minSize(s.type)) problems.push(i === 0 ? t('“{s}” needs at least {n} teams.', { s: s.name, n: minSize(s.type) }) : t('“{s}” only receives {m} teams but needs at least {n}. Let more teams advance from the stage before it.', { s: s.name, m: c.size, n: minSize(s.type) }));
    if (!s.name.trim()) problems.push(t('Stage {n} needs a name.', { n: i + 1 }));
  });

  const update = (i, s) => setDraft((d) => d.map((x, k) => (k === i ? s : x)));
  const move = (i, dir) => setDraft((d) => {
    const j = i + dir;
    if (j < 0 || j >= d.length || d[j].locked) return d;
    const a = [...d];
    [a[i], a[j]] = [a[j], a[i]];
    return a;
  });
  const remove = (i) => { setDraft((d) => d.filter((_, k) => k !== i)); setSel(0); };
  const add = () => { setDraft((d) => [...d, stageOf('single_elim', t('Playoffs'), { bestOf: 3, finalBestOf: 5 })]); setSel(draft.length); };
  const applyPreset = async (p) => {
    if (draft.length && !(await confirm({ title: t('Replace the current format?'), body: t('The stages below are replaced by “{p}”. Nothing is saved until you press Save.', { p: t(p.title) }), confirmLabel: t('Use this format') }))) return;
    setDraft(p.make().map((s) => ({ ...s, name: t(s.name) })));
    setSel(0);
  };
  const save = () => run(() => api('/format', { method: 'PUT', body: { stages: plain(draft).map(({ locked, ...s }) => s) } }), t('Format saved')).catch(() => {});

  const selI = Math.min(sel, draft.length - 1);

  return (
    <div className="fb">
      <div className="stack" style={{ '--gap': '18px', minWidth: 0 }}>
        {!anyLocked && (
          <section className="stack" style={{ '--gap': '10px' }}>
            <div className="spread">
              <div className="panel-title">{t('Start from a preset')}</div>
              <span className="hint">{t('Recommended for {n} teams', { n: planN })}</span>
            </div>
            <div className="presets">
              {PRESETS.map((p) => (
                <button key={p.id} type="button" className="preset" onClick={() => applyPreset(p)}>
                  {p.rec && <span className="chip chip-gold rec"><Star />{t('Recommended')}</span>}
                  <b>{t(p.title)}</b>
                  <small>{t(p.desc)}</small>
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="panel-title">{t('Stages')}</div>
        {!draft.length && <p className="hint">{t('Pick a preset above or add a stage.')}</p>}
        {draft.map((s, i) => (
          <div key={s._k} onFocusCapture={() => setSel(i)} onClickCapture={() => setSel(i)}>
            <StageCard
              s={s} i={i} count={draft.length} size={calc[i].size} nextSize={calc[i].next} last={i === draft.length - 1}
              preview={calc[i].preview}
              onChange={(ns) => update(i, ns)} onRemove={() => remove(i)} onMove={(d) => move(i, d)}
            />
            {i < draft.length - 1 && (
              <div className="flow-arrow"><ArrowDown />{t('{n} teams continue to “{s}”', { n: calc[i].next, s: draft[i + 1].name })}</div>
            )}
          </div>
        ))}
        {draft.length < 6 && <div><button className="btn btn-ghost btn-sm" onClick={add}><Plus />{t('Add a stage')}</button></div>}

        {draft[selI] && (
          <section className="panel">
            <div className="panel-head">
              <div className="panel-title">{t('Preview')}: {draft[selI].name}</div>
              <span className="hint">{t('{n} teams', { n: calc[selI].size })}</span>
            </div>
            <div className="preview-box"><PreviewPane s={draft[selI]} preview={calc[selI].preview} size={calc[selI].size} /></div>
          </section>
        )}
      </div>

      <aside className="fb-side">
        <div className="panel panel-pad stack" style={{ '--gap': '14px' }}>
          <div className="panel-title">{t('Summary')}</div>
          <Field label={t('Plan for this many teams')} hint={approved >= 2 ? t('{n} teams are approved right now', { n: approved }) : t('No teams yet, using the team limit')}>
            <Stepper value={planN} onChange={setPlanN} min={2} max={128} />
          </Field>
          <div className="stack" style={{ '--gap': '6px' }}>
            {draft.map((s, i) => (
              <div key={s._k} className="spread" style={{ fontSize: 13.5 }}>
                <span className="ellipsis"><b>{i + 1}.</b> {s.name}</span>
                <span className="muted num nowrap">{t('{n} teams', { n: calc[i].size })} · {t('{n} matches', { n: calc[i].est.matches })}</span>
              </div>
            ))}
          </div>
          <hr className="divider" />
          <div className="row"><Swords color="var(--gold)" /><span>{t('{n} matches in total', { n: totals.matches })}{totals.extra ? ` (+${totals.extra} ${t('if needed')})` : ''}</span></div>
          <div className="row"><Clock color="var(--gold)" /><span>{t('About {h} hours of play', { h: hours < 10 ? hours.toFixed(1) : Math.round(hours) })}</span></div>
          <p className="hint">{t('Based on {m} minutes per map and {p} matches at the same time. Change these in Site settings.', { m: settings.minutesPerMap, p: settings.parallelMatches })}</p>
          {problems.length > 0 && <div className="errbox stack" style={{ '--gap': '4px' }}>{problems.map((p, k) => <div key={k} className="row" style={{ alignItems: 'flex-start' }}><Alert style={{ flex: 'none', width: 16 }} />{p}</div>)}</div>}
          {stages.some((s) => s.draw) && <div className="warnbox"><Alert /><span>{t('Changing the first stage’s shape cancels the live draw.')}</span></div>}
          <button className="btn btn-gold btn-block" onClick={save} disabled={busy || !dirty || problems.length > 0 || !draft.length}><Save />{t('Save format')}</button>
          {dirty && <button className="btn btn-quiet btn-sm" onClick={() => setDraft(fromServer(stages))}><RotateCcw />{t('Discard changes')}</button>}
        </div>
      </aside>
    </div>
  );
}
