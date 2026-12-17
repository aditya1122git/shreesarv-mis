import { useEffect, useState } from 'react';
import { api, today } from '../api.js';
import { useApp } from '../context.jsx';
import { dailyReportCounters, reportKind, workCounters } from '../../../shared/modules.js';
import { Modal, ErrorBox } from './UI.jsx';
export default function WorkReportForm({
  record,
  onClose,
  onSaved
}) {
  const {
      user,
      canManage
    } = useApp(),
    manager = canManage('work-reports');
  const [employees, setEmployees] = useState([]),
    [employee, setEmployee] = useState(record?.assignedTo?._id || record?.assignedTo || user._id);
  const [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    reportDate: record?.data.reportDate || today(),
    title: record?.title || '',
    description: record?.data.description || '',
    blockers: record?.data.blockers || '',
    nextPlan: record?.data.nextPlan || '',
    ...Object.fromEntries(workCounters.map(key => [key, record?.data[key] ?? (key === 'videosEdited' ? record?.data.videosCompleted : 0) ?? 0]))
  });
  useEffect(() => {
    if (manager) api('/employees/options').then(setEmployees).catch(setError);
  }, [manager]);
  const role = employees.find(row => row._id === employee)?.role || (employee === user._id ? user.role : record?.assignedTo?.role) || 'Employee';
  const kind = reportKind(role),
    counters = dailyReportCounters[kind];
  const change = (key, value) => setForm(previous => ({
    ...previous,
    [key]: value
  }));
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const numeric = record ? Object.fromEntries(workCounters.filter(key => record.data[key] !== undefined).map(key => [key, record.data[key]])) : {};
      const body = {
        ...numeric,
        title: form.title.trim() || form.description.trim().slice(0, 120),
        reportDate: form.reportDate,
        description: form.description,
        blockers: form.blockers,
        nextPlan: form.nextPlan,
        ...Object.fromEntries(counters.map(([key]) => [key, Number(form[key] || 0)])),
        ...(manager ? {
          assignedTo: employee
        } : {})
      };
      const saved = await api('/records/work-reports' + (record ? '/' + record._id : ''), {
        method: record ? 'PATCH' : 'POST',
        body
      });
      onSaved(saved);
      onClose();
    } catch (error) {
      setError(error);
      setBusy(false);
    }
  }
  return <Modal title={record ? 'Edit daily work report' : 'Submit daily work report'} wide onClose={onClose}>{error && <ErrorBox error={error} />}<form onSubmit={submit}><div className="row g-3">{manager && <div className="col-md-6"><label className="form-label" htmlFor="work-employee">Employee<span className="required" aria-hidden="true"> *</span></label><select id="work-employee" className="form-select" value={employee} required disabled={Boolean(record)} onChange={event => setEmployee(event.target.value)}>{!employees.length && <option value={employee}>{user.name}</option>}{employees.map(row => <option key={row._id} value={row._id}>{row.employeeCode} - {row.name}</option>)}</select></div>}<div className="col-md-6"><label className="form-label" htmlFor="work-date">Report date<span className="required" aria-hidden="true"> *</span></label><input id="work-date" type="date" className="form-control" value={form.reportDate} required onChange={event => change('reportDate', event.target.value)} /></div>{counters.map(([key, title]) => <div className="col-md-4" key={key}><label className="form-label" htmlFor={'work-' + key}>{title}</label><input id={'work-' + key} type="number" min="0" max="1000000" step="1" className="form-control" value={form[key]} required onChange={event => change(key, event.target.value)} /></div>)}<div className="col-12"><label className="form-label" htmlFor="work-summary">Work completed today<span className="required" aria-hidden="true"> *</span></label><textarea id="work-summary" className="form-control" rows={4} maxLength={10000} value={form.description || form.title} required onChange={event => {
            change('description', event.target.value);
            if (record) change('title', event.target.value.slice(0, 120));
          }} /></div>{[['blockers', 'Issues / blockers'], ['nextPlan', "Tomorrow's plan"]].map(([key, title]) => <div className="col-md-6" key={key}><label className="form-label" htmlFor={'work-' + key}>{title}<span className="required" aria-hidden="true"> *</span></label><textarea id={'work-' + key} className="form-control" rows={3} maxLength={10000} value={form[key]} onChange={event => change(key, event.target.value)} /></div>)}</div><div className="dialog-actions"><button type="button" className="btn btn-light" disabled={busy} onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Submit report'}</button></div></form></Modal>;
}
