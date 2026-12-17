import { useEffect, useState } from 'react';
import { api, today } from '../api.js';
import { Modal, ErrorBox } from './UI.jsx';
import { useApp } from '../context.jsx';
export default function TaskAssignment({
  employee,
  task,
  onClose,
  onSaved
}) {
  const {
      notify
    } = useApp(),
    [employees, setEmployees] = useState([]),
    [projects, setProjects] = useState([]),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    assignedTo: employee?._id || task?.assignedTo?._id || '',
    title: '',
    description: '',
    priority: 'medium',
    deadline: today(),
    project: ''
  });
  useEffect(() => {
    Promise.all([api('/employees/options'), api('/records/projects?limit=100')]).then(([people, projects]) => {
      setEmployees(people);
      setProjects(projects.rows);
    }).catch(setError);
  }, []);
  const change = (key, value) => setForm(previous => ({
    ...previous,
    [key]: value
  }));
  return <Modal title={task ? 'Reassign task' : 'Assign new task'} wide onClose={onClose}>{error && <ErrorBox error={error} />}<form onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      try {
        await api('/work-monitoring/tasks' + (task ? '/' + task._id + '/assignment' : ''), {
          method: task ? 'PATCH' : 'POST',
          body: task ? {
            assignedTo: form.assignedTo
          } : Object.fromEntries(Object.entries({
            ...form,
            status: 'pending'
          }).filter(([, value]) => value !== ''))
        });
        notify(task ? 'Task reassigned.' : 'Task assigned.');
        onSaved();
        onClose();
      } catch (error) {
        setError(error);
        setBusy(false);
      }
    }}><div className="row g-3"><div className="col-12"><label htmlFor="assignment-employee" className="form-label">Employee<span className="required" aria-hidden="true"> *</span></label><select id="assignment-employee" className="form-select" value={form.assignedTo} required onChange={event => change('assignedTo', event.target.value)}><option value="">Select employee</option>{employees.map(row => <option key={row._id} value={row._id}>{row.employeeCode} - {row.name}</option>)}</select></div>{!task && <><div className="col-12"><label htmlFor="assignment-title" className="form-label">Task title<span className="required" aria-hidden="true"> *</span></label><input id="assignment-title" className="form-control" required maxLength={300} value={form.title} onChange={event => change('title', event.target.value)} /></div><div className="col-12"><label htmlFor="assignment-description" className="form-label">Instructions</label><textarea id="assignment-description" className="form-control" rows={3} maxLength={10000} value={form.description} onChange={event => change('description', event.target.value)} /></div><div className="col-md-6"><label htmlFor="assignment-priority" className="form-label">Priority</label><select id="assignment-priority" className="form-select" value={form.priority} onChange={event => change('priority', event.target.value)}>{['low', 'medium', 'high', 'urgent'].map(value => <option key={value}>{value}</option>)}</select></div><div className="col-md-6"><label htmlFor="assignment-date" className="form-label">Deadline</label><input id="assignment-date" className="form-control" type="date" value={form.deadline} onChange={event => change('deadline', event.target.value)} /></div><div className="col-12"><label htmlFor="assignment-project" className="form-label">Project</label><select id="assignment-project" className="form-select" value={form.project} onChange={event => change('project', event.target.value)}><option value="">Standalone task</option>{projects.map(row => <option key={row._id} value={row._id}>{row.code} - {row.title}</option>)}</select></div></>}</div><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose} disabled={busy}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : task ? 'Save assignment' : 'Create and assign'}</button></div></form></Modal>;
}
