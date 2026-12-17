import { useState } from 'react';
import { useLang } from '../lib/i18n.jsx';
import { useData } from '../lib/data.jsx';
import { useRouter } from '../lib/router.jsx';
import { StageView, TeamFinder } from '../components/stage.jsx';
import { Empty } from '../components/ui.jsx';
import { stageSummary } from './Home.jsx';
import { Network } from '../icons.js';

export default function BracketPage({ stageId }) {
  const { t } = useLang();
  const { stages } = useData();
  const { navigate } = useRouter();
  const [find, setFind] = useState(null);
  if (!stages.length) {
    return (
      <div className="wrap page">
        <h1 className="page-title">{t('Bracket')}</h1>
        <div className="panel" style={{ marginTop: 24 }}><Empty icon={<Network />} title={t('The format is not published yet')}>{t('Check back soon. The bracket appears here as soon as the organisers set it up.')}</Empty></div>
      </div>
    );
  }
  const current = stages.find((s) => String(s.id) === String(stageId))
    || stages.find((s) => s.status === 'live' && !s.complete)
    || [...stages].reverse().find((s) => s.status === 'live')
    || stages[0];
  return (
    <div className="wrap-wide page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t('Stage {n}', { n: current.idx + 1 })} · {stageSummary(current, t)}</div>
          <h1 className="page-title" style={{ marginTop: 8 }}>{current.name}</h1>
        </div>
        <TeamFinder value={find} onChange={setFind} />
      </div>
      {stages.length > 1 && (
        <div className="stage-tabs" role="tablist">
          {stages.map((s, i) => (
            <button key={s.id} className="stage-tab" role="tab" aria-selected={s.id === current.id} onClick={() => navigate(`/bracket/${s.id}`, { keepScroll: true })}>
              <span className="n">{t('Stage {n}', { n: i + 1 })} · {s.complete ? t('Complete') : s.status === 'live' ? t('Live') : t('Upcoming')}</span>
              <span className="t">{s.name}</span>
            </button>
          ))}
        </div>
      )}
      {current.status === 'setup' && (
        <div className="warnbox" style={{ marginBottom: 16 }}>
          {current.draw?.status === 'running' ? t('The team draw for this stage is happening now.') : t('This stage hasn’t started yet. Slots fill in as teams qualify.')}
        </div>
      )}
      <StageView st={current} findTeam={find} highlight={find} />
    </div>
  );
}
