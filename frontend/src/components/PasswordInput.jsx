import { useState } from 'react';
import { PASSWORD_MIN_LENGTH, PASSWORD_PATTERN, PASSWORD_HELP } from '../../../shared/password.js';
export default function PasswordInput({
  newPassword = false,
  className = 'form-control',
  minLength,
  type: unusedType,
  ...props
}) {
  const [visible, setVisible] = useState(false);
  return <div className="password-field"><input {...props} className={className} type={visible ? 'text' : 'password'} minLength={newPassword ? PASSWORD_MIN_LENGTH : minLength} maxLength={props.maxLength ?? 128} pattern={newPassword ? PASSWORD_PATTERN : props.pattern} title={newPassword ? PASSWORD_HELP : props.title} /><button type="button" className="password-visibility" disabled={props.disabled} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} aria-controls={props.id} onClick={() => setVisible(value => !value)}><i className={'fa-solid fa-' + (visible ? 'eye-slash' : 'eye')} aria-hidden="true" /></button></div>;
}
