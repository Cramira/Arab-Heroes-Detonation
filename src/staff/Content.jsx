import { useEffect, useState } from 'react';
import { useLang } from '../lib/i18n.jsx';
import { useData } from '../lib/data.jsx';
import { api } from '../lib/api.js';
import { Field, Seg, useAsync } from '../components/ui.jsx';
import { Markdown } from '../pages/Rules.jsx';
import { Megaphone, ScrollText, Save, Eye } from '../icons.js';

export default function ContentPage() {
  const { t } = useLang();
  const { settings } = useData();
  const [busy, run] = useAsync();
  const init = () => ({
    rules_en: settings.rules_en || '',
    rules_ar: settings.rules_ar || '',
    announcement: { text_en: '', text_ar: '', link: '', ...(settings.announcement || {}) },
  });
  const [f, setF] = useState(init);
  const [lang, setLang] = useState('ar');
  const serverKey = JSON.stringify([settings.rules_en, settings.rules_ar, settings.announcement]);
  const dirty = JSON.stringify(f) !== JSON.stringify(init());
  useEffect(() => setF(init()), [serverKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const a = f.announcement;
  const setA = (patch) => setF((x) => ({ ...x, announcement: { ...x.announcement, ...patch } }));
  const save = () => run(() => api('/content', { method: 'PUT', body: f }), t('Saved')).catch(() => {});
  const key = lang === 'ar' ? 'rules_ar' : 'rules_en';
  const vars = { roundsToWin: settings.roundsToWin, maxPlayers: settings.maxPlayers, minPlayers: settings.minPlayers };

  return (
    <div className="stack" style={{ '--gap': '22px' }}>
      <section className="panel">
        <div className="panel-head"><div className="panel-title row" style={{ '--gap': '8px' }}><Megaphone size={15} />{t('Announcement bar')}</div></div>
        <div className="stack" style={{ '--gap': '14px', padding: 18 }}>
          <p className="hint">{t('A short message shown at the top of every page, for example a delay or a stream link. Leave both texts empty to hide it.')}</p>
          <div className="opt-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            <Field label={t('Text (Arabic)')}><input className="input" dir="rtl" value={a.text_ar} maxLength={200} onChange={(e) => setA({ text_ar: e.target.value })} /></Field>
            <Field label={t('Text (English)')}><input className="input" dir="ltr" value={a.text_en} maxLength={200} onChange={(e) => setA({ text_en: e.target.value })} /></Field>
            <Field label={t('Link (optional)')}><input className="input" dir="ltr" placeholder="https://" value={a.link} onChange={(e) => setA({ link: e.target.value })} /></Field>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div className="panel-title row" style={{ '--gap': '8px' }}><ScrollText size={15} />{t('Rules')}</div>
          <Seg small value={lang} onChange={setLang} options={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />
        </div>
        <div className="stack" style={{ '--gap': '12px', padding: 18 }}>
          <p className="hint">{t('Formatting: start a line with # for a heading and - for a list item. Wrap words in **double stars** for bold. {roundsToWin} is replaced with the rounds needed to win a map.')}</p>
          <div className="md-split">
            <textarea className="textarea code-area" dir={lang === 'ar' ? 'rtl' : 'ltr'} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} aria-label={t('Rules')} maxLength={20000} />
            <div className="md-preview" dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
              <div className="hint row" style={{ '--gap': '6px', marginBottom: 10 }}><Eye size={14} />{t('Preview')}</div>
              <Markdown text={f[key]} vars={vars} />
            </div>
          </div>
        </div>
      </section>

      <div className="row" style={{ position: 'sticky', bottom: 16, justifyContent: 'flex-end' }}>
        {dirty && <span className="chip chip-warn">{t('Unsaved changes')}</span>}
        <button className="btn btn-ghost" onClick={() => setF(init())} disabled={!dirty || busy}>{t('Discard')}</button>
        <button className="btn btn-gold" onClick={save} disabled={!dirty || busy}><Save />{t('Save')}</button>
      </div>
    </div>
  );
}
