import { useEffect, useState } from 'react';
import { api, money, day } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Avatar, Badge, Stat, Modal, Loading, ErrorBox, Empty } from '../components/UI.jsx';
export default function Employees() {
  const {
      hr,
      monitor,
      user,
      notify
    } = useApp(),
    [rows, setRows] = useState(null),
    [error, setError] = useState(null),
    [search, setSearch] = useState(''),
    [department, setDepartment] = useState(''),
    [form, setForm] = useState(null),
    [selected, setSelected] = useState(null),
    [nextCode, setNextCode] = useState('');
  const allowed = hr || monitor || user.role === 'Senior Manager';
  function load() {
    api('/employees').then(setRows).catch(setError);
    if (hr) api('/employees/next-code').then(r => setNextCode(r.code)).catch(setError);
  }
  useEffect(() => {
    if (allowed) load();
  }, []);
  if (!allowed) return <Empty title="Access restricted" text="The staff directory is available to company management." />;
  const departments = [...new Set((rows || []).map(r => r.department).filter(Boolean))];
  const filtered = (rows || []).filter(r => (!department || r.department === department) && `${r.name} ${r.email || ''} ${r.employeeCode} ${r.designation}`.toLowerCase().includes(search.toLowerCase()));
  return <><PageHead eyebrow="PEOPLE & CULTURE" title="Employee Management" description="Manage employee records, departments, roles and employment status.">{hr && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="user-plus" /> Add employee</button>}</PageHead><div className="stats-grid people-stats"><Stat title="Total employees" value={rows?.length} icon="users" detail="Everyone in your workspace" /><Stat title="Active employees" value={rows?.filter(r => r.status === 'active').length} icon="user-check" detail="Ready to make things happen" tone="blue" /><Stat title="Departments" value={departments.length} icon="sitemap" detail="Teams working as one" tone="amber" />{hr && <Stat title="Next employee ID" value={nextCode} icon="id-badge" detail="Generated automatically; never reused" tone="purple" />}</div><section className="panel"><div className="list-toolbar"><div className="list-search"><Icon name="magnifying-glass" /><input placeholder="Search by name, ID or designation…" aria-label="Search employees" value={search} onChange={e => setSearch(e.target.value)} /></div><select className="form-select filter-select" aria-label="Filter department" value={department} onChange={e => setDepartment(e.target.value)}><option value="">All departments</option>{departments.map(d => <option key={d}>{d}</option>)}</select></div>{error && <ErrorBox error={error} retry={load} />} {!rows && !error ? <Loading /> : filtered.length ? <div className="table-responsive"><table className="table align-middle"><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT / DESIGNATION</th><th>ROLE</th><th>JOINED</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{filtered.map(r => <tr key={r._id}><td><div className="d-flex align-items-center gap-3"><Avatar name={r.name} /><div><button className="record-title" onClick={() => setSelected(r)}>{r.name}</button><small className="d-block text-muted">{r.employeeCode}{r.email && ` · ${r.email}`}</small></div></div></td><td>{r.department || '—'}<small className="d-block text-muted">{r.designation}</small></td><td>{r.role}</td><td>{day(r.joiningDate)}</td><td><Badge value={r.status} /></td><td><button className="icon-btn" aria-label={`View ${r.name}`} onClick={() => setSelected(r)}><Icon name="arrow-up-right-from-square" /></button>{hr && <button className="icon-btn" aria-label={`Edit ${r.name}`} onClick={() => setForm(r)}><Icon name="pen" /></button>}</td></tr>)}</tbody></table></div> : rows && <Empty title="No matching employees" text="Try a different name or department." />}<div className="pagination-row"><span>{filtered.length} employees</span><span>Employee records are archived through their status.</span></div></section>{form && <EmployeeForm employee={form._id ? form : null} nextCode={nextCode} onClose={() => setForm(null)} onSaved={() => {
      load();
      notify('Employee saved.');
    }} />}{selected && <Modal title={selected.name} onClose={() => setSelected(null)}><div className="employee-profile"><Avatar name={selected.name} /><h3>{selected.employeeCode}</h3><Badge value={selected.status} /></div><div className="detail-grid">{['role', 'department', 'designation', 'email', 'phone', 'address', 'joiningDate'].filter(k => selected[k]).map(k => <div key={k}><small>{k === 'joiningDate' ? 'Joining date' : k}</small><div>{selected[k]}</div></div>)}{hr && <><div><small>Salary</small><div>{money(selected.salary)}</div></div><div><small>Leave balance</small><div>{Object.entries(selected.leaveBalance || {}).map(([k, v]) => `${k}: ${v}`).join(' · ')}</div></div></>}</div></Modal>}</>;
}
function EmployeeForm({
  employee,
  nextCode,
  onClose,
  onSaved
}) {
  const {
      admin
    } = useApp(),
    [roles, setRoles] = useState([]),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [reset, setReset] = useState('');
  const [form, setForm] = useState({
    name: employee?.name || '',
    email: employee?.email || '',
    phone: employee?.phone || '',
    department: employee?.department || '',
    designation: employee?.designation || '',
    address: employee?.address || '',
    joiningDate: employee?.joiningDate || '',
    salary: employee?.salary || 0,
    role: employee?.role || 'Employee',
    status: employee?.status || 'active',
    password: ''
  });
  useEffect(() => {
    api('/roles').then(setRoles).catch(setError);
  }, []);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      ...form,
      salary: Number(form.salary)
    };
    if (employee) delete body.password;
    if (!body.joiningDate) delete body.joiningDate;
    if (employee && !admin) delete body.role;
    try {
      await api('/employees' + (employee ? '/' + employee._id : ''), {
        method: employee ? 'PATCH' : 'POST',
        body
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }
  return <Modal title={employee ? 'Edit employee' : `Add employee · ${nextCode}`} onClose={onClose} wide>{error && <ErrorBox error={error} />}<form onSubmit={submit}><div className="row g-3">{[['name', 'Full name', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['department', 'Department', 'text'], ['designation', 'Designation', 'text'], ['joiningDate', 'Joining date', 'date'], ['salary', 'Monthly salary (INR)', 'number'], ['address', 'Address', 'text']].map(([key, title, type]) => <div className="col-md-6" key={key}><label className="form-label" htmlFor={'emp-' + key}>{title}{['name', 'email'].includes(key) && ' *'}</label><input id={'emp-' + key} className="form-control" type={type} value={form[key]} min={type === 'number' ? 0 : undefined} required={['name', 'email'].includes(key)} onChange={e => setForm({
            ...form,
            [key]: e.target.value
          })} /></div>)}<div className="col-md-6"><label className="form-label" htmlFor="emp-role">Access role</label><select id="emp-role" className="form-select" disabled={!admin} value={form.role} onChange={e => setForm({
            ...form,
            role: e.target.value
          })}>{roles.map(r => <option key={r._id}>{r.name}</option>)}</select>{!admin && <small className="text-muted">Super Admin assigns privileged roles.</small>}</div><div className="col-md-6"><label className="form-label" htmlFor="emp-status">Employment status</label><select id="emp-status" className="form-select" value={form.status} onChange={e => setForm({
            ...form,
            status: e.target.value
          })}>{['active', 'on_leave', 'probation', 'archived', 'terminated'].map(s => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}</select></div>{!employee && <div className="col-12"><label className="form-label" htmlFor="emp-password">Initial password · minimum 12 characters *</label><input id="emp-password" type="password" className="form-control" minLength={12} maxLength={128} autoComplete="new-password" required value={form.password} onChange={e => setForm({
            ...form,
            password: e.target.value
          })} /></div>}</div><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save employee'}</button></div></form>{employee && admin && <section className="detail-section"><h3>Reset credentials</h3><p className="text-muted">The new password revokes all existing sessions for this employee.</p><form className="d-flex gap-2" onSubmit={async e => {
        e.preventDefault();
        setBusy(true);
        try {
          await api(`/employees/${employee._id}/reset-password`, {
            method: 'POST',
            body: {
              password: reset
            }
          });
          setReset('');
          onSaved();
          onClose();
        } catch (err) {
          setError(err);
        } finally {
          setBusy(false);
        }
      }}><input className="form-control" aria-label="New employee password" type="password" value={reset} minLength={12} maxLength={128} required placeholder="New password (12+ characters)" onChange={e => setReset(e.target.value)} /><button className="btn btn-white text-nowrap" disabled={busy}>Reset password</button></form></section>}</Modal>;
}
