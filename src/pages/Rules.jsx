import { useLang } from '../lib/i18n.jsx';
import { useData } from '../lib/data.jsx';
import { stageSummary } from './Home.jsx';
import { MapIcon } from '../icons.js';

function inline(text, key) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <strong key={`${key}-${i}`}>{p.slice(2, -2)}</strong> : p));
}

/** Tiny, safe markdown: "# heading", "- list item", **bold**, paragraphs. */
export function Markdown({ text, vars = {} }) {
  let src = String(text || '');
  for (const [k, v] of Object.entries(vars)) src = src.split(`{${k}}`).join(v);
  const out = [];
  let list = null;
  src.split(/\r?\n/).forEach((line, i) => {
    const l = line.trim();
    if (l.startsWith('- ')) {
      if (!list) { list = []; out.push(<ul key={`u${i}`}>{list}</ul>); }
      list.push(<li key={i}>{inline(l.slice(2), i)}</li>);
      return;
    }
    list = null;
    if (!l) return;
    if (l.startsWith('# ')) out.push(<h2 key={i}>{inline(l.slice(2), i)}</h2>);
    else out.push(<p key={i}>{inline(l, i)}</p>);
  });
  return <div className="prose">{out}</div>;
}

export default function Rules() {
  const { t, L } = useLang();
  const { settings: s, stages } = useData();
  return (
    <div className="wrap page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{L(s, 'name')}</div>
          <h1 className="page-title" style={{ marginTop: 8 }}>{t('Rules')}</h1>
        </div>
      </div>
      <div className="rules-layout">
        <Markdown text={L(s, 'rules')} vars={{ roundsToWin: s.roundsToWin }} />
        <aside className="rules-side">
          <div className="panel panel-pad topline">
            <div className="panel-title" style={{ marginBottom: 14 }}>{t('At a glance')}</div>
            <div className="stack" style={{ '--gap': '10px', fontSize: 14 }}>
              <div className="spread"><span className="muted">{t('Mode')}</span><b>{L(s, 'modeLabel')}</b></div>
              <div className="spread"><span className="muted">{t('To win a map')}</span><b>{t('First to {n} rounds', { n: s.roundsToWin })}</b></div>
              <div className="spread"><span className="muted">{t('Roster')}</span><b>{t('{a}–{b} players', { a: s.minPlayers, b: s.maxPlayers })}</b></div>
              <div className="spread"><span className="muted">{t('Teams')}</span><b>{s.maxTeams}</b></div>
              {s.prizeAmount && <div className="spread"><span className="muted">{t('Prize pool')}</span><b className="gold">{s.prizeAmount} {L(s, 'prizeUnit')}</b></div>}
            </div>
          </div>
          {stages.length > 0 && (
            <div className="panel panel-pad">
              <div className="panel-title" style={{ marginBottom: 14 }}>{t('Format')}</div>
              <ol style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 10, fontSize: 14 }}>
                {stages.map((st) => <li key={st.id}><b>{st.name}</b><div className="muted">{stageSummary(st, t)}</div></li>)}
              </ol>
            </div>
          )}
          {s.maps?.length > 0 && (
            <div className="panel panel-pad">
              <div className="panel-title" style={{ marginBottom: 14 }}>{t('Map pool')}</div>
              <div className="stack" style={{ '--gap': '8px' }}>
                {s.maps.map((mp) => <div key={mp.id} className="row" style={{ '--gap': '10px' }}><MapIcon size={16} color="var(--gold-lo)" />{mp.name}</div>)}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
