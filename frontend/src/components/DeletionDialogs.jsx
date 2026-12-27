import { useState } from 'react';
import { api } from '../api.js';
import { Modal, ErrorBox, Icon, PasswordInput } from './UI.jsx';

export function DeleteEmployee({
  employee,
  onClose,
  onDeleted
}) {
  const [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  return <Modal title="Delete Employee Account" onClose={() => {
    if (!busy) onClose();
  }}><p>Permanently Delete {employee.employeeCode} - {employee.name}? Accounts with work, social profiles or attendance history must be archived instead. Deleted IDs cannot be reused.</p>{error && <ErrorBox error={error} />}<form onSubmit={async event => {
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
    }}><label className="form-label" htmlFor="delete-employee-password">Enter Password<span className="required" aria-hidden="true"> *</span></label><PasswordInput id="delete-employee-password" autoComplete="current-password" value={password} required disabled={busy} onChange={event => setPassword(event.target.value)} /><div className="dialog-actions"><button type="button" className="btn btn-light" disabled={busy} onClick={onClose}>Cancel</button><button className="btn btn-danger" disabled={busy}>{busy ? 'Deleting...' : 'Confirm deletion'}</button></div></form></Modal>;
}

export function DeleteAttendance({
  record,
  onClose,
  onDeleted
}) {
  const [password, setPassword] = useState(''),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  return <Modal title="Delete attendance record?" onClose={() => {
    if (!busy) onClose();
  }} className="attendance-delete-dialog"><div className="attendance-delete-symbol"><Icon name="shield-halved" /></div><p><strong>{record.employee?.name}</strong> - {record.employee?.employeeCode} - {record.date}</p><p>This permanently removes this attendance record.</p>{error && <ErrorBox error={error} />}<form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        await api('/attendance/' + record._id, {
          method: 'DELETE',
          body: {
            password
          }
        });
        setPassword('');
        onDeleted();
        onClose();
      } catch (error) {
        setError(error);
        setBusy(false);
      }
    }}><label className="form-label" htmlFor="attendance-delete-password">Enter Password<span className="required" aria-hidden="true"> *</span></label><PasswordInput id="attendance-delete-password" className="form-control" autoComplete="current-password" value={password} maxLength={128} required disabled={busy} onChange={event => setPassword(event.target.value)} /><div className="dialog-actions"><button type="button" className="btn btn-light" disabled={busy} onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !password}><Icon name="trash" /> {busy ? 'Deleting...' : 'Confirm deletion'}</button></div></form></Modal>;
}
