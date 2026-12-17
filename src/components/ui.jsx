import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, CircleCheck, Alert, Info, ImagePlus } from '../icons.js';
import { useT } from '../lib/i18n.jsx';
import { uploadImage } from '../lib/api.js';

// ---------------------------------------------------------------- toasts
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((msg, kind = 'ok') => {
    const id = Math.random();
    setItems((a) => [...a, { id, msg, kind }]);
    setTimeout(() => setItems((a) => a.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((x) => (
          <div key={x.id} className={`toast toast-${x.kind}`}>
            {x.kind === 'error' ? <Alert color="var(--red-hi)" /> : x.kind === 'ok' ? <CircleCheck color="var(--ok)" /> : <Info color="var(--gold)" />}
            <span>{x.msg}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------------------------------------------------------------- modal / drawer
function useEsc(onClose) {
  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', h);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [onClose]);
}

export function Modal({ title, onClose, children, footer, size, drawer }) {
  const t = useT();
  useEsc(onClose);
  return createPortal(
    <div className={`overlay ${drawer ? 'drawer-overlay' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={drawer ? 'drawer' : `modal ${size === 'lg' ? 'modal-lg' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn btn-quiet btn-icon btn-sm" onClick={onClose} aria-label={t('Close')}><X /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Promise-based confirm dialog: const ok = await confirm({...}) */
const ConfirmCtx = createContext(null);
export function ConfirmProvider({ children }) {
  const [req, setReq] = useState(null);
  const [typed, setTyped] = useState('');
  const t = useT();
  const confirm = useCallback((opts) => new Promise((resolve) => { setTyped(''); setReq({ ...opts, resolve }); }), []);
  const close = (v) => { req?.resolve(v); setReq(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {req && (
        <Modal
          title={req.title}
          onClose={() => close(false)}
          footer={(
            <>
              <button className="btn btn-ghost" onClick={() => close(false)}>{t('Cancel')}</button>
              <button
                className={`btn ${req.danger ? 'btn-red' : 'btn-gold'}`}
                disabled={req.typeToConfirm && typed !== req.typeToConfirm}
                onClick={() => close(true)}
                autoFocus
              >
                {req.confirmLabel || t('Confirm')}
              </button>
            </>
          )}
        >
          <div className="stack" style={{ '--gap': '14px' }}>
            {req.body && <div className="dim">{req.body}</div>}
            {req.typeToConfirm && (
              <label className="field">
                <span>{t('Type {w} to confirm', { w: req.typeToConfirm })}</span>
                <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
              </label>
            )}
          </div>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmCtx);

// ---------------------------------------------------------------- inputs
export function Field({ label, hint, error, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      {label && <span>{label}</span>}
      {children}
      {error ? <em className="field-error">{error}</em> : hint ? <small>{hint}</small> : null}
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <label className="switch" style={disabled ? { opacity: 0.5, pointerEvents: 'none' } : undefined}>
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
      <span className="track" />
      {label && <span>{label}</span>}
    </label>
  );
}

export function Seg({ value, onChange, options, small }) {
  return (
    <div className={`seg ${small ? 'seg-sm' : ''}`} role="group">
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} title={o.title}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99 }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="−">−</button>
      <output>{value}</output>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="+">+</button>
    </div>
  );
}

export function Empty({ icon, title, children }) {
  return (
    <div className="empty">
      {icon}
      {title && <h3>{title}</h3>}
      {children && <div>{children}</div>}
    </div>
  );
}

/** Square image picker: click or drop a file, it is resized and uploaded. */
export function ImageInput({ value, onChange, size = 72, fit = 'contain', px = 512, label, round }) {
  const t = useT();
  const toast = useToast();
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const take = async (file) => {
    if (!file) return;
    setBusy(true);
    try { onChange(await uploadImage(file, { size: px, fit })); }
    catch (e) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };
  return (
    <div
      className={`img-drop ${fit === 'cover' ? 'cover' : ''} ${over ? 'over' : ''}`}
      style={{ width: size, height: size, borderRadius: round ? '50%' : 2 }}
      onClick={() => ref.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}
      role="button"
      tabIndex={0}
      aria-label={label || t('Upload image')}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ref.current?.click(); } }}
      title={label || t('Upload image')}
    >
      {value ? <img src={value} alt="" /> : <ImagePlus />}
      {busy && <div className="busy"><div className="spinner" /></div>}
      {value && !busy && (
        <button type="button" className="clear" aria-label={t('Remove image')} onClick={(e) => { e.stopPropagation(); onChange(null); }}><X /></button>
      )}
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

export function useAsync() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn, okMsg) => {
    setBusy(true);
    try {
      const r = await fn();
      if (okMsg) toast(okMsg, 'ok');
      return r;
    } catch (e) {
      toast(e.message || 'Error', 'error');
      throw e;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return [busy, run];
}
