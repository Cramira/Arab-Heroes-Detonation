import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { SNAPSHOT } from './env.js';

const RouterCtx = createContext(null);

// The snapshot can only use plain #names in its address, so "/match/1/G1-4-1" becomes "#match-1-G1-4-1".
const toHash = (path) => path.split('?')[0].split('/').filter(Boolean).join('-');
function fromHash(hash) {
  const parts = hash.replace(/^#/, '').split('-').filter(Boolean);
  if (!parts.length) return '/';
  if (parts[0] === 'match') return `/match/${parts[1]}/${parts.slice(2).join('-')}`;
  return '/' + parts.join('/');
}
const here = () => (SNAPSHOT
  ? { path: fromHash(window.location.hash), search: '' }
  : { path: window.location.pathname, search: window.location.search });

export function RouterProvider({ children }) {
  const [loc, setLoc] = useState(here);
  useEffect(() => {
    const on = () => setLoc(here());
    const ev = SNAPSHOT ? 'hashchange' : 'popstate';
    window.addEventListener(ev, on);
    return () => window.removeEventListener(ev, on);
  }, []);
  const navigate = useCallback((to, { replace = false, keepScroll = false } = {}) => {
    if (SNAPSHOT) {
      const h = toHash(to);
      if (fromHash(h) === fromHash(window.location.hash)) return;
      if (replace) window.location.replace('#' + h); else window.location.hash = h;
      setLoc({ path: fromHash(h), search: '' });
    } else {
      const u = new URL(to, window.location.origin);
      if (u.pathname + u.search === window.location.pathname + window.location.search) return;
      window.history[replace ? 'replaceState' : 'pushState']({}, '', u.pathname + u.search + u.hash);
      setLoc({ path: u.pathname, search: u.search });
    }
    if (!keepScroll) window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);
  return <RouterCtx.Provider value={{ ...loc, navigate }}>{children}</RouterCtx.Provider>;
}

export const useRouter = () => useContext(RouterCtx);
export const useQuery = () => new URLSearchParams(useRouter().search);

export function Link({ to, children, onClick, replace, keepScroll, ...rest }) {
  const { navigate, path } = useRouter();
  const active = rest['data-exact'] ? path === to : (to === '/' ? path === '/' : path === to || path.startsWith(to + '/'));
  return (
    <a
      href={SNAPSHOT ? '#' + toHash(to) : to}
      aria-current={rest['data-nav'] && active ? 'page' : undefined}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || rest.target) return;
        e.preventDefault();
        navigate(to, { replace, keepScroll });
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

/** Match "/teams/:id" against a path. Returns params or null. */
export function match(pattern, path) {
  const p = pattern.split('/').filter(Boolean);
  const s = path.split('/').filter(Boolean);
  if (p.length !== s.length) return null;
  const params = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(s[i]);
    else if (p[i] !== s[i]) return null;
  }
  return params;
}
