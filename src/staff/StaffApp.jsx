import { useEffect, useState, useCallback } from 'react';
import { useAuth, useData } from '../lib/data.jsx';
import { useLang } from '../lib/i18n.jsx';
import { useRouter, Link, match } from '../lib/router.jsx';
import { api } from '../lib/api.js';
import { Mark } from '../components/brand.jsx';
import { Field, useToast } from '../components/ui.jsx';
import {
  LayoutDashboard, ClipboardList, Network, Workflow, Users, ScrollText, ShieldCheck, Settings, Logs, Download, LogOut,
  Eye, Menu, Dices, KeyRound,
} from '../icons.js';
import Overview from './Overview.jsx';
import MatchDesk from './MatchDesk.jsx';
import StagesPage from './Stages.jsx';
import FormatBuilder from './Format.jsx';
import TeamsAdmin from './TeamsAdmin.jsx';
import DrawControl from './DrawControl.jsx';
import ContentPage from './Content.jsx';
import { UsersPage, SettingsPage, AuditPage, DataPage } from './Admin.jsx';

// ---------------------------------------------------------------- staff-only team data
export function useStaffTeams(enabled = true) {
  const { state } = useData();
  const [teams, setTeams] = useState(null);
  const load = useCallback(() => api('/staff/teams').then((r) => setTeams(r.teams)).catch(() => {}), []);
  useEffect(() => { if (enabled) load(); }, [load, enabled, state?.version]);
  return [teams, load];
}

// ---------------------------------------------------------------- sign in / setup
function Login() {
  const { t } = useLang();
  const { refresh, setupRequired } = useAuth();
  const { settings } = useData();
  const [f, setF] = useState({ username: '', password: '', code: '', displayName: '' });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      if (setupRequired) await api('/auth/setup', { method: 'POST', body: f });
      else await api('/auth/login', { method: 'POST', body: { username: f.username, password: f.password } });
      await refresh();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <div className="login">
      <form className="panel login-card topline stack" style={{ '--gap': '18px' }} onSubmit={submit}>
        <div className="row"><Mark settings={settings} size={44} /><div><div className="eyebrow">{t('Staff area')}</div><h1 style={{ marginTop: 4 }}>{setupRequired ? t('Create the admin account') : t('Sign in')}</h1></div></div>
        {setupRequired && <p className="hint">{t('This is the first start. Enter the setup code shown in the server window (terminal) to create the first admin. Admins can add moderators afterwards.')}</p>}
        {setupRequired && <Field label={t('Setup code')}><input className="input" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} autoComplete="off" dir="ltr" /></Field>}
        <Field label={t('Username')}><input className="input" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoComplete="username" dir="ltr" autoFocus /></Field>
        {setupRequired && <Field label={t('Display name')}><input className="input" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>}
        <Field label={t('Password')} hint={setupRequired ? t('At least 8 characters') : null}><input className="input" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={setupRequired ? 'new-password' : 'current-password'} dir="ltr" /></Field>
        {err && <div className="errbox">{err}</div>}
        <button className="btn btn-gold btn-block" disabled={busy}>{setupRequired ? t('Create admin & sign in') : t('Sign in')}</button>
        <Link to="/" className="btn btn-quiet btn-sm">{t('Back to the site')}</Link>
      </form>
    </div>
  );
}

export function ChangePassword({ forced }) {
  const { t } = useLang();
  const { refresh } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [err, setErr] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setErr(null);
    if (f.next !== f.again) { setErr(t('The new passwords don’t match')); return; }
    try {
      await api('/auth/password', { method: 'POST', body: { current: f.current, next: f.next } });
      toast(t('Password changed'));
      setF({ current: '', next: '', again: '' });
      refresh();
    } catch (e2) { setErr(e2.message); }
  };
  const form = (
    <form className="panel panel-pad stack" style={{ '--gap': '16px', maxWidth: 440 }} onSubmit={submit}>
      {forced && <p className="hint">{t('You signed in with a temporary password. Choose your own to continue.')}</p>}
      <Field label={forced ? t('Temporary password') : t('Current password')}><input className="input" type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" dir="ltr" /></Field>
      <Field label={t('New password')} hint={t('At least 8 characters')}><input className="input" type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" dir="ltr" /></Field>
      <Field label={t('Repeat new password')}><input className="input" type="password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} autoComplete="new-password" dir="ltr" /></Field>
      {err && <div className="errbox">{err}</div>}
      <button className="btn btn-gold">{t('Save password')}</button>
    </form>
  );
  if (!forced) return form;
  return <div className="login"><div className="stack" style={{ '--gap': '16px', width: 'min(440px, 100%)' }}><h1 className="page-title" style={{ fontSize: 26 }}>{t('Choose a password')}</h1>{form}</div></div>;
}

// ---------------------------------------------------------------- shell
const PAGES = [
  ['/staff', Overview, 'Overview'],
  ['/staff/matches', MatchDesk, 'Match desk'],
  ['/staff/stages', StagesPage, 'Brackets'],
  ['/staff/stages/:id', StagesPage, 'Brackets'],
  ['/staff/draw', DrawControl, 'Team draw'],
  ['/staff/format', FormatBuilder, 'Format'],
  ['/staff/teams', TeamsAdmin, 'Teams'],
  ['/staff/content', ContentPage, 'Rules & news'],
  ['/staff/account', () => <ChangePassword />, 'My account'],
  ['/staff/users', UsersPage, 'Staff accounts', true],
  ['/staff/settings', SettingsPage, 'Site settings', true],
  ['/staff/audit', AuditPage, 'Audit log', true],
  ['/staff/data', DataPage, 'Backup & reset', true],
];

export default function StaffApp() {
  const { t, lang, setLang } = useLang();
  const auth = useAuth();
  const data = useData();
  const { path } = useRouter();
  const [open, setOpen] = useState(false);
  const [teams] = useStaffTeams(!!auth.user && !auth.user.mustChange);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => { document.title = `${t('Staff')} · ${data.state?.settings?.name_en || ''}`; }, [t, data.state]);

  if (auth.loading || !data.state) return <div className="login"><div className="spinner" /></div>;
  if (!auth.user) return <Login />;
  if (auth.user.mustChange) return <ChangePassword forced />;
  const isAdmin = auth.user.role === 'admin';

  let Page = null, params = {}, title = '', adminOnly = false;
  for (const [pattern, C, ttl, adm] of PAGES) {
    const p = match(pattern, path);
    if (p) { Page = C; params = p; title = ttl; adminOnly = !!adm; break; }
  }
  const pending = teams?.filter((x) => x.status === 'pending').length || 0;
  const liveOrReady = data.matches.filter((x) => x.m.status === 'live' || x.m.status === 'ready').length;
  const drawing = data.stages.some((s) => s.draw?.status === 'running');

  const NavLink = ({ to, icon: I, label, badge, exact }) => (
    <Link to={to} data-nav="1" data-exact={exact ? '1' : undefined}><I />{label}{badge ? <span className="badge">{badge}</span> : null}</Link>
  );

  return (
    <div className="staff">
      <aside className={`staff-side ${open ? 'open' : ''}`}>
        <div className="side-brand"><Mark settings={data.settings} size={32} /><div><b>{lang === 'ar' ? data.settings.name_ar : data.settings.name_en}</b><small>{t('Staff')}</small></div></div>
        <nav>
          <div className="grp">{t('Run the event')}</div>
          <NavLink to="/staff" icon={LayoutDashboard} label={t('Overview')} exact />
          <NavLink to="/staff/matches" icon={ClipboardList} label={t('Match desk')} badge={liveOrReady} />
          <NavLink to="/staff/stages" icon={Network} label={t('Brackets')} />
          <NavLink to="/staff/draw" icon={Dices} label={t('Team draw')} badge={drawing ? '●' : null} />
          <div className="grp">{t('Set up')}</div>
          <NavLink to="/staff/format" icon={Workflow} label={t('Format')} />
          <NavLink to="/staff/teams" icon={Users} label={t('Teams')} badge={pending} />
          <NavLink to="/staff/content" icon={ScrollText} label={t('Rules & news')} />
          {isAdmin && (
            <>
              <div className="grp">{t('Admin')}</div>
              <NavLink to="/staff/users" icon={ShieldCheck} label={t('Staff accounts')} />
              <NavLink to="/staff/settings" icon={Settings} label={t('Site settings')} />
              <NavLink to="/staff/audit" icon={Logs} label={t('Audit log')} />
              <NavLink to="/staff/data" icon={Download} label={t('Backup & reset')} />
            </>
          )}
        </nav>
        <div className="side-foot">
          <div className="me">
            <span className="ini">{(auth.user.displayName || auth.user.username).slice(0, 1).toUpperCase()}</span>
            <div className="grow" style={{ minWidth: 0 }}>
              <b className="ellipsis">{auth.user.displayName}</b>
              <span className={`chip role-${auth.user.role}`} style={{ height: 18, fontSize: 9.5 }}>{t(auth.user.role === 'admin' ? 'Admin' : 'Moderator')}</span>
            </div>
          </div>
          <div className="row" style={{ '--gap': '6px' }}>
            <Link to="/" className="btn btn-ghost btn-xs grow"><Eye />{t('View site')}</Link>
            <Link to="/staff/account" className="btn btn-ghost btn-xs btn-icon" title={t('My account')}><KeyRound /></Link>
            <button className="btn btn-ghost btn-xs btn-icon" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} title="Language">{lang === 'ar' ? 'EN' : 'ع'}</button>
            <button className="btn btn-ghost btn-xs btn-icon" onClick={auth.logout} title={t('Sign out')}><LogOut /></button>
          </div>
        </div>
      </aside>
      <div className="staff-main">
        <div className="staff-top">
          <button className="btn btn-ghost btn-sm btn-icon staff-menu" onClick={() => setOpen((o) => !o)} aria-label={t('Menu')}><Menu /></button>
          <h1>{t(title || 'Not found')}</h1>
          {!data.online && <span className="chip chip-warn" style={{ marginInlineStart: 'auto' }}>{t('Reconnecting…')}</span>}
        </div>
        <div className="staff-body">
          {!Page ? <p className="dim">{t('This page does not exist.')}</p>
            : adminOnly && !isAdmin ? <div className="errbox">{t('Only admins can open this page.')}</div>
              : <Page {...params} />}
        </div>
      </div>
      {open && <div className="overlay" style={{ zIndex: 55, background: 'rgba(0,0,0,.5)' }} onClick={() => setOpen(false)} />}
    </div>
  );
}
