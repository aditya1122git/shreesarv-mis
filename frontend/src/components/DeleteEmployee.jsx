import { useState } from 'react';
import { api } from '../api.js';
import { Modal, ErrorBox } from './UI.jsx';
import PasswordInput from './PasswordInput.jsx';
export default function DeleteEmployee({
  employee,
  onClose,
  onDeleted
}) {
  const [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  return <Modal title="Delete unused employee account" onClose={() => {
    if (!busy) onClose();
  }}><p>Permanently delete {employee.employeeCode} - {employee.name}? Accounts with work, social profiles or attendance history must be archived instead. Deleted IDs cannot be reused.</p>{error && <ErrorBox error={error} />}<form onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      try {
        await api('/employees/' + employee._id, {
          method: 'DELETE',
          body: {
            password
          }
        });
        onDeleted();
        onClose();
      } catch (error) {
        setError(error);
        setBusy(false);
      }
    }}><label className="form-label" htmlFor="delete-employee-password">Your login password<span className="required" aria-hidden="true"> *</span></label><PasswordInput id="delete-employee-password" autoComplete="current-password" value={password} required disabled={busy} onChange={event => setPassword(event.target.value)} /><div className="dialog-actions"><button type="button" className="btn btn-light" disabled={busy} onClick={onClose}>Cancel</button><button className="btn btn-danger" disabled={busy}>{busy ? 'Deleting...' : 'Confirm deletion'}</button></div></form></Modal>;
}
