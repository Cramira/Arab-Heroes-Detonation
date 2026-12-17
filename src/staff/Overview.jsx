import { useLang } from '../lib/i18n.jsx';
import { useData, useAuth } from '../lib/data.jsx';
import { Link } from '../lib/router.jsx';
import { useStaffTeams } from './StaffApp.jsx';
import { DeskRow, useMatchPanels } from './MatchDesk.jsx';
import { Workflow, Users, Network, Dices, ClipboardList, Trophy, ArrowRight, CircleCheck } from '../icons.js';

function Todo({ icon: I, title, sub, to, cta, urgent }) {
  const { lang } = useLang();
  return (
    <div className={`todo ${urgent ? 'urgent' : ''}`}>
      <span className="ic"><I /></span>
      <div className="grow"><b>{title}</b>{sub && <small>{sub}</small>}</div>
      {to && <Link to={to} className="btn btn-ghost btn-sm">{cta}<ArrowRight style={{ transform: lang === 'ar' ? 'scaleX(-1)' : undefined }} /></Link>}
    </div>
  );
}

export default function Overview() {
  const { t } = useLang();
  const { state, stages, matches, settings } = useData();
  const { user } = useAuth();
  const [teams] = useStaffTeams();
  const { panels, onReport, onEdit } = useMatchPanels();
  const pending = teams?.filter((x) => x.status === 'pending') || [];
  const live = matches.filter((x) => x.m.status === 'live');
  const ready = matches.filter((x) => x.m.status === 'ready');
  const done = matches.filter((x) => x.m.status === 'done').length;

  const todos = [];
  if (!state.setupDone || !stages.length) todos.push({ icon: Workflow, title: t('Choose the tournament format'), sub: t('Pick a preset (for example groups then playoffs) or build your own.'), to: '/staff/format', cta: t('Format') });
  if (state.counts.approved < settings.maxTeams) todos.push({ icon: Users, title: t('{n} of {max} teams approved', { n: state.counts.approved, max: settings.maxTeams }), sub: t('Add teams and logos, or approve registrations.'), to: '/staff/teams', cta: t('Teams') });
  if (pending.length) todos.push({ icon: Users, urgent: true, title: t('{n} registrations waiting for review', { n: pending.length }), to: '/staff/teams', cta: t('Review') });
  stages.forEach((st, i) => {
    if (st.status !== 'setup') {
      if (st.complete && stages[i + 1]?.status === 'setup') todos.push({ icon: Trophy, urgent: true, title: t('{s} is finished', { s: st.name }), sub: t('Move the qualified teams into {n} and start it.', { n: stages[i + 1].name }), to: `/staff/stages/${stages[i + 1].id}`, cta: t('Seed next stage') });
      if (st.type === 'swiss' && !st.complete && st.matches.every((m) => ['done', 'bye'].includes(m.status))) todos.push({ icon: Network, urgent: true, title: t('Pair the next Swiss round'), to: `/staff/stages/${st.id}`, cta: t('Go to stage') });
      return;
    }
    const prevDone = i === 0 || stages[i - 1].complete;
    if (!prevDone) return;
    if (i === 0 && st.draw?.status === 'running') todos.push({ icon: Dices, urgent: true, title: t('The team draw is in progress'), to: '/staff/draw', cta: t('Open draw') });
    else todos.push({ icon: Network, title: t('Seed and start “{s}”', { s: st.name }), sub: i === 0 ? t('Run the live draw, or set the seeding by hand, then start the stage.') : t('Pull the qualified teams, check the order, then start.'), to: i === 0 ? '/staff/draw' : `/staff/stages/${st.id}`, cta: i === 0 ? t('Team draw') : t('Go to stage') });
  });

  return (
    <div className="stack" style={{ '--gap': '24px' }}>
      <div>
        <h2 style={{ fontSize: 24 }}>{t('Welcome back, {name}', { name: user.displayName })}</h2>
        <p className="dim" style={{ marginTop: 4 }}>{t('Here is what needs attention.')}</p>
      </div>
      <div className="kpis">
        <div className="kpi"><span className="k">{t('Live now')}</span><Link to="/staff/matches" className="v num" style={{ color: live.length ? 'var(--red-hi)' : undefined }}>{live.length}</Link></div>
        <div className="kpi"><span className="k">{t('Ready to play')}</span><Link to="/staff/matches" className="v num">{ready.length}</Link></div>
        <div className="kpi"><span className="k">{t('Matches played')}</span><span className="v num">{done}/{matches.length}</span></div>
        <div className="kpi"><span className="k">{t('Teams')}</span><Link to="/staff/teams" className="v num">{state.counts.approved}/{settings.maxTeams}</Link></div>
      </div>
      <section className="stack" style={{ '--gap': '8px' }}>
        <div className="panel-title">{t('To do')}</div>
        {todos.length ? todos.map((x, i) => <Todo key={i} {...x} />) : <Todo icon={CircleCheck} title={t('All caught up')} sub={t('Nothing needs your attention right now.')} />}
      </section>
      {(live.length > 0 || ready.length > 0) && (
        <section className="stack" style={{ '--gap': '8px' }}>
          <div className="spread"><div className="panel-title">{t('Matches to run')}</div><Link to="/staff/matches" className="btn btn-quiet btn-sm"><ClipboardList />{t('Match desk')}</Link></div>
          <div>{[...live, ...ready].slice(0, 8).map((x) => <DeskRow key={x.key} st={x.st} m={x.m} onReport={onReport} onEdit={onEdit} />)}</div>
        </section>
      )}
      {stages.length > 0 && (
        <section className="stack" style={{ '--gap': '8px' }}>
          <div className="panel-title">{t('Stages')}</div>
          {stages.map((st) => {
            const pct = st.progress.total ? Math.round((st.progress.done / st.progress.total) * 100) : 0;
            return (
              <Link key={st.id} to={`/staff/stages/${st.id}`} className="todo">
                <span className="ic"><Network /></span>
                <div className="grow">
                  <b>{st.name}</b>
                  <div className="row" style={{ marginTop: 6 }}><div className="progress grow" style={{ maxWidth: 320 }}><i style={{ width: `${pct}%` }} /></div><small className="num">{st.progress.done}/{st.progress.total}</small></div>
                </div>
                <span className={`chip ${st.complete ? 'chip-ok' : st.status === 'live' ? 'chip-live' : ''}`}>{st.complete ? t('Complete') : st.status === 'live' ? t('Live') : t('Setup')}</span>
              </Link>
            );
          })}
        </section>
      )}
      {panels}
    </div>
  );
}
