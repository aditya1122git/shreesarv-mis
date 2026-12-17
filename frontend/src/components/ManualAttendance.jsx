import { useEffect, useState } from 'react';
import { api, today, label } from '../api.js';
import { Modal, ErrorBox } from './UI.jsx';
export default function ManualAttendance({
  onClose,
  onSaved
}) {
  const [employees, setEmployees] = useState([]),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    employee: '',
    date: today(),
    status: 'present',
    hours: 8,
    lateMinutes: 0,
    notes: ''
  });
  useEffect(() => {
    api('/employees/options').then(setEmployees).catch(setError);
  }, []);
  const change = (key, value) => setForm(previous => ({
    ...previous,
    [key]: value,
    ...(key === 'status' && ['absent', 'on_leave'].includes(value) ? {
      hours: 0,
      lateMinutes: 0
    } : {})
  }));
  return <Modal title="Manual attendance entry / correction" onClose={onClose}>{error && <ErrorBox error={error} />}<p className="text-muted">HR corrections retain existing GPS records and timestamps. A reason is recorded in the audit log.</p><form onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      setError(null);
      try {
        await api('/attendance/manual', {
          method: 'POST',
          body: {
            ...form,
            hours: Number(form.hours),
            lateMinutes: Number(form.lateMinutes)
          }
        });
        onSaved();
        onClose();
      } catch (error) {
        setError(error);
      } finally {
        setBusy(false);
      }
    }}><label className="form-label" htmlFor="manual-employee">Employee<span className="required" aria-hidden="true"> *</span></label><select id="manual-employee" className="form-select mb-3" value={form.employee} onChange={event => change('employee', event.target.value)} required><option value="">Select employee</option>{employees.map(employee => <option key={employee._id} value={employee._id}>{employee.employeeCode} - {employee.name}</option>)}</select><div className="row g-3">{[['date', 'Date', 'date'], ['hours', 'Work hours', 'number'], ['lateMinutes', 'Late minutes', 'number']].map(([key, title, type]) => <div key={key} className="col-md-4"><label className="form-label" htmlFor={'manual-' + key}>{title}<span className="required" aria-hidden="true"> *</span></label><input id={'manual-' + key} className="form-control" type={type} value={form[key]} max={key === 'date' ? today() : key === 'hours' ? 24 : 1440} min={type === 'number' ? 0 : undefined} step={key === 'hours' ? '0.01' : undefined} onChange={event => change(key, event.target.value)} required /></div>)}</div><label className="form-label mt-3" htmlFor="manual-status">Status</label><select id="manual-status" className="form-select" value={form.status} onChange={event => change('status', event.target.value)}>{['present', 'late', 'half_day', 'absent', 'on_leave'].map(status => <option key={status} value={status}>{label(status)}</option>)}</select><label className="form-label mt-3" htmlFor="manual-notes">Reason / correction notes<span className="required" aria-hidden="true"> *</span></label><textarea id="manual-notes" className="form-control" minLength={3} maxLength={2000} value={form.notes} onChange={event => change('notes', event.target.value)} required /><div className="dialog-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Save attendance'}</button></div></form></Modal>;
}
