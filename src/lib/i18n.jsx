// English strings are the keys; AR holds the Arabic translations.
// Missing Arabic entries fall back to English, so nothing ever shows a raw key.
import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { arText } from './ar.js';
import { SNAPSHOT } from './env.js';

const LangCtx = createContext(null);

function initialLang() {
  let saved = null;
  try { saved = localStorage.getItem('lang'); } catch { /* storage blocked */ }
  if (saved === 'ar' || saved === 'en') return saved;
  if (SNAPSHOT) return 'ar';
  return (navigator.language || '').toLowerCase().startsWith('ar') ? 'ar' : 'en';
}

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(initialLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  const setLang = useCallback((l) => { try { localStorage.setItem('lang', l); } catch { /* storage blocked */ } setLangState(l); }, []);
  const t = useCallback((key, vars) => {
    let s = (lang === 'ar' && arText(key, vars)) || key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v);
    return s;
  }, [lang]);
  /** Pick the right language field from settings, e.g. L(settings, 'name') → name_ar / name_en */
  const L = useCallback((obj, base) => (obj ? (lang === 'ar' ? obj[`${base}_ar`] || obj[`${base}_en`] : obj[`${base}_en`] || obj[`${base}_ar`]) || '' : ''), [lang]);
  const value = useMemo(() => ({ lang, setLang, t, L, rtl: lang === 'ar' }), [lang, setLang, t, L]);
  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export const useLang = () => useContext(LangCtx);
export const useT = () => useContext(LangCtx).t;
