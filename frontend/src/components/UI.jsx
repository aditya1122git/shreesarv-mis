import { privateUrl } from '../api.js';
import { PASSWORD_MIN_LENGTH, PASSWORD_PATTERN, PASSWORD_HELP } from '../../../shared/password.js';
import { useEffect, useRef, useState } from 'react';
export const Icon = ({
  name,
  ...props
}) => <i aria-hidden="true" className={`fa-solid fa-${name}`} {...props} />;
export const Badge = ({
  value
}) => <span className={`status status-${String(value).replaceAll(' ', '_')}`}>{String(value || '—').replaceAll('_', ' ')}</span>;
export function Avatar({
  name = '',
  small = false,
  employee
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [employee?._id, employee?.photo]);
  return <span className={'avatar ' + (small ? 'avatar-sm' : '')}>{employee?.photo && !failed ? <img src={privateUrl('/employees/' + employee._id + '/photo?v=' + encodeURIComponent(employee.photo))} alt={name} onError={() => setFailed(true)} /> : name.split(' ').slice(0, 2).map(s => s[0]).join('') || 'SS'}</span>;
}
export function Loading() {
  return <div className="loading"><span className="spinner-border spinner-border-sm" /> Loading your workspace…</div>;
}
export function ErrorBox({
  error,
  retry
}) {
  return <div className="alert alert-danger d-flex align-items-center justify-content-between" role="alert"><span><Icon name="circle-exclamation" /> {error.message || error}</span>{retry && <button className="btn btn-sm btn-outline-danger" onClick={retry}>Retry</button>}</div>;
}
export function Empty({
  title = 'Nothing here yet',
  text = 'Your records will appear here.',
  action
}) {
  return <div className="empty"><span className="empty-icon"><Icon name="layer-group" /></span><h3>{title}</h3><p>{text}</p>{action}</div>;
}
export function Modal({
  title,
  children,
  onClose,
  wide = false,
  className = ''
}) {
  const ref = useRef(null),
    closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement,
      overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const container = ref.current;
    container?.focus();
    function key(e) {
      if (e.key === 'Escape') closeRef.current();
      if (e.key === 'Tab') {
        const elements = container.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea, select, a[href]');
        const first = elements[0],
          last = elements[elements.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === container)) {
          last?.focus();
          e.preventDefault();
        } else if (!e.shiftKey && document.activeElement === last) {
          first?.focus();
          e.preventDefault();
        }
      }
    }
    document.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', key);
      previous?.focus();
    };
  }, []);
  return <div className="modal-shade" onMouseDown={e => {
    if (e.target === e.currentTarget) onClose();
  }}><section className={`dialog ${wide ? 'dialog-wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}><div className="dialog-head"><h2>{title}</h2><button className="icon-btn" aria-label="Close dialog" onClick={onClose}><Icon name="xmark" /></button></div><div className="dialog-body">{children}</div></section></div>;
}
export function PageHead({
  eyebrow,
  title,
  description,
  children
}) {
  return <div className="page-head"><div><div className="eyebrow">{eyebrow || 'SHREESARV OFFICE MIS'}</div><h1>{title}</h1>{description && <p>{description}</p>}</div><div className="head-actions">{children}</div></div>;
}
export function Stat({
  title,
  value,
  icon,
  detail,
  tone = 'blue'
}) {
  return <article className="stat-card"><div className={'stat-icon ' + tone}><Icon name={icon} /></div><span className="stat-label">{title}</span><strong className={String(value).includes('\u20b9') ? 'stat-currency' : ''}>{value ?? '\u2014'}</strong><small>{detail}</small></article>;
}
export function Confirm({
  title,
  text,
  onConfirm,
  onClose,
  tone = 'danger',
  cancelLabel = 'Cancel',
  confirmLabel = 'Confirm'
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const close = () => {if (!busy) onClose();};
  return <Modal title={title} onClose={close}><p>{text}</p>{error && <ErrorBox error={error} />}<div className="dialog-actions"><button className="btn btn-light" disabled={busy} onClick={close}>{cancelLabel}</button><button className={'btn btn-' + tone} disabled={busy} onClick={async () => {
        setBusy(true);
        try {
          await onConfirm();
          onClose();
        } catch (e) {
          setError(e);
          setBusy(false);
        }
      }}>{busy ? 'Working…' : confirmLabel}</button></div></Modal>;
}
export function UsernameInput({ value = '', onChange, ...props }) {
  return <div className="input-group social-username"><span className="input-group-text" aria-hidden="true">@</span><input {...props} type="text" className="form-control" value={String(value || '').replace(/^@+/, '')} maxLength={100} pattern="[^@\s]+" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="username" onChange={event => onChange(event.target.value.replace(/@/g, ''))} /></div>;
}

export function PhoneInput({
  value = '',
  onChange,
  ...props
}) {
  const digits = String(value).replace(/^\+91/, '').replace(/\D/g, '').slice(0, 10);
  return <div className="phone-number-field"><span aria-hidden="true" className="phone-country-prefix">+91</span><input {...props} type="tel" inputMode="numeric" pattern="[0-9]{10}" minLength={10} maxLength={10} value={digits} onChange={event => onChange(event.target.value.replace(/\D/g, '').slice(0, 10))} /></div>;
}

export function PasswordInput({
  newPassword = false,
  className = 'form-control',
  minLength,
  type: unusedType,
  ...props
}) {
  const [visible, setVisible] = useState(false);
  return <div className="password-field"><input {...props} className={className} type={visible ? 'text' : 'password'} minLength={newPassword ? PASSWORD_MIN_LENGTH : minLength} maxLength={props.maxLength ?? 128} pattern={newPassword ? PASSWORD_PATTERN : props.pattern} title={newPassword ? PASSWORD_HELP : props.title} /><button type="button" className="password-visibility" disabled={props.disabled} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} aria-controls={props.id} onClick={() => setVisible(value => !value)}><i className={'fa-solid fa-' + (visible ? 'eye-slash' : 'eye')} aria-hidden="true" /></button></div>;
}

export function PasswordConfirmation({ title, children, onConfirm, onClose, confirmLabel = 'Confirm and save' }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const close = () => {if (!busy) onClose();};
  return <Modal title={title} onClose={close} className="password-confirmation-dialog">
    <div className="password-confirmation-summary">
      <span className="password-confirmation-symbol"><Icon name="shield-halved" /></span>
      {children}
    </div>
    {error && <ErrorBox error={error} />}
    <form onSubmit={async event => {
      event.preventDefault();
      if (busy || !password) return;
      setBusy(true); setError(null);
      try { await onConfirm(password); }
      catch (error) {setError(error); setPassword(''); setBusy(false);}
    }}>
      <label className="form-label" htmlFor="employee-confirm-password">Your login password<span className="required" aria-hidden="true"> *</span></label>
      <PasswordInput id="employee-confirm-password" autoComplete="current-password" value={password} required disabled={busy} autoFocus onChange={event => setPassword(event.target.value)} />
      <div className="dialog-actions"><button type="button" className="btn btn-light" disabled={busy} onClick={close}>Back to edit</button><button type="submit" className="btn btn-primary" disabled={busy || !password}>{busy ? 'Saving...' : confirmLabel}</button></div>
    </form>
  </Modal>;
}
