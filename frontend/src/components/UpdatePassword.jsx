import { useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../context.jsx';
import { PASSWORD_HELP } from '../../../shared/password.js';
import { Modal, ErrorBox } from './UI.jsx';
import PasswordInput from './PasswordInput.jsx';
export default function UpdatePassword({
  onClose
}) {
  const {
      notify
    } = useApp(),
    [currentPassword, setCurrentPassword] = useState(''),
    [newPassword, setNewPassword] = useState(''),
    [confirmPassword, setConfirmPassword] = useState(''),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  return <Modal title="Password & security" onClose={() => {
    if (!busy) onClose();
  }}><p className="text-muted">{PASSWORD_HELP}</p>{error && <ErrorBox error={error} />}<form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      if (newPassword !== confirmPassword) {
        setError(new Error('New password and confirmation do not match.'));
        return;
      }
      setBusy(true);
      setError(null);
      try {
        await api('/auth/password', {
          method: 'POST',
          body: {
            currentPassword,
            newPassword
          }
        });
        setCurrentPassword('');
        setNewPassword('');
        notify('Password updated. Other sessions have been revoked.');
        onClose();
      } catch (error) {
        setError(error);
        setBusy(false);
      }
    }}><label className="form-label" htmlFor="current-password">Current password<span className="required" aria-hidden="true"> *</span></label><PasswordInput id="current-password" autoComplete="current-password" value={currentPassword} required disabled={busy} onChange={event => setCurrentPassword(event.target.value)} /><label className="form-label mt-3" htmlFor="new-password">New password<span className="required" aria-hidden="true"> *</span></label><PasswordInput id="new-password" newPassword autoComplete="new-password" value={newPassword} required disabled={busy} onChange={event => setNewPassword(event.target.value)} /><label className="form-label mt-3" htmlFor="confirm-password">Confirm new password<span className="required" aria-hidden="true"> *</span></label><PasswordInput id="confirm-password" newPassword autoComplete="new-password" value={confirmPassword} required disabled={busy} onChange={event => setConfirmPassword(event.target.value)} /><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose} disabled={busy}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Updating...' : 'Update password'}</button></div></form></Modal>;
}
