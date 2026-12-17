import DeleteEmployee from '../components/DeleteEmployee.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import EmployeeBatch from '../components/EmployeeBatch.jsx';
import { EmployeeWorkHistory } from '../components/WorkMonitoring.jsx';
import { EmployeeSocialFields, SocialAccountLinks, emptySocialAccounts } from '../components/SocialProfiles.jsx';
import { employeeSocialRoles } from '../../../shared/modules.js';
import { useEffect, useState } from 'react';
import { api, money, day } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, PhoneInput, Icon, Avatar, Badge, Stat, Modal, Loading, ErrorBox, Empty } from '../components/UI.jsx';
export default function Employees() {
  const {
      hr,
      admin,
      monitor,
      user,
      notify
    } = useApp(),
    [rows, setRows] = useState(null),
    [error, setError] = useState(null),
    [search, setSearch] = useState(''),
    [department, setDepartment] = useState(''),
    [status, setStatus] = useState(''),
    [form, setForm] = useState(null),
    [selected, setSelected] = useState(null),
    [nextCode, setNextCode] = useState(''),
    [batch, setBatch] = useState(false),
    [view, setView] = useState('table'),
    [deleteTarget, setDeleteTarget] = useState(null);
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
  const filtered = (rows || []).filter(r => (!department || r.department === department) && (!status || r.status === status) && `${r.name} ${r.email || ''} ${r.employeeCode} ${r.designation}`.toLowerCase().includes(search.toLowerCase()));
  return <><PageHead eyebrow="PEOPLE & CULTURE" title="Employee Management" description="Manage employee records, departments, roles and employment status."><button className="btn btn-white" onClick={() => setView(value => value === 'table' ? 'cards' : 'table')}><Icon name={view === 'table' ? 'address-book' : 'table'} /> {view === 'table' ? 'Directory view' : 'Table view'}</button>{hr && <button className="btn btn-white" onClick={() => setBatch(true)}><Icon name="id-card" /> Bulk employee IDs</button>}{hr && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="user-plus" /> Add employee</button>}</PageHead><div className="stats-grid people-stats"><Stat title="Total employees" value={rows?.length} icon="users" detail="Everyone in your workspace" /><Stat title="Active employees" value={rows?.filter(r => r.status === 'active').length} icon="user-check" detail="Ready to make things happen" tone="blue" /><Stat title="Departments" value={departments.length} icon="sitemap" detail="Teams working as one" tone="amber" />{hr && <Stat title="Next employee ID" value={nextCode} icon="id-badge" detail="Generated automatically; never reused" tone="purple" />}</div><section className="panel"><div className="list-toolbar"><div className="list-search"><Icon name="magnifying-glass" /><input placeholder="Search by name, ID or designation…" aria-label="Search employees" value={search} onChange={e => setSearch(e.target.value)} /></div><select className="form-select filter-select" aria-label="Filter department" value={department} onChange={e => setDepartment(e.target.value)}><option value="">All departments</option>{departments.map(d => <option key={d}>{d}</option>)}</select><select className="form-select filter-select" aria-label="Filter employee status" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{['active', 'on_leave', 'probation', 'archived', 'terminated'].map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></div>{error && <ErrorBox error={error} retry={load} />} {!rows && !error ? <Loading /> : filtered.length ? view === 'cards' ? <div className="staff-directory">{filtered.map(r => <article key={r._id}><Avatar name={r.name} employee={r} /><h3>{r.name}</h3><small>{r.employeeCode} - {r.role}</small><p>{r.department || 'Unassigned'}<br />{r.designation}</p><Badge value={r.status} /><SocialAccountLinks accounts={r.socialAccounts} /><div className="d-flex gap-2 mt-3"><button className="btn btn-white btn-sm" onClick={() => setSelected(r)}>View profile</button>{hr && <button className="btn btn-primary btn-sm" onClick={() => setForm(r)}>Edit</button>}</div></article>)}</div> : <div className="table-responsive"><table className="table align-middle"><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT / DESIGNATION</th><th>ROLE</th><th>JOINED</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{filtered.map(r => <tr key={r._id}><td><div className="d-flex align-items-center gap-3"><Avatar name={r.name} employee={r} /><div><button className="record-title" onClick={() => setSelected(r)}>{r.name}</button><small className="d-block text-muted">{r.employeeCode}{r.email && ` · ${r.email}`}</small><SocialAccountLinks accounts={r.socialAccounts} /></div></div></td><td>{r.department || '—'}<small className="d-block text-muted">{r.designation}</small></td><td>{r.role}</td><td>{day(r.joiningDate)}</td><td><Badge value={r.status} /></td><td><button className="icon-btn" aria-label={`View ${r.name}`} onClick={() => setSelected(r)}><Icon name="arrow-up-right-from-square" /></button>{hr && <button className="icon-btn" aria-label={`Edit ${r.name}`} onClick={() => setForm(r)}><Icon name="pen" /></button>}</td></tr>)}</tbody></table></div> : rows && <Empty title="No matching employees" text="Try a different name or department." />}<div className="pagination-row"><span>{filtered.length} employees</span><span>Employee records are archived through their status.</span></div></section>{batch && <EmployeeBatch onClose={() => setBatch(false)} onSaved={() => {
      load();
      notify('Employee batch saved.');
    }} />}{form && <EmployeeForm employee={form._id ? form : null} nextCode={nextCode} onClose={() => setForm(null)} onSaved={() => {
      load();
      notify('Employee saved.');
    }} />}{selected && <Modal title={selected.name} onClose={() => setSelected(null)}><div className="employee-profile"><Avatar name={selected.name} employee={selected} /><h3>{selected.employeeCode}</h3><Badge value={selected.status} /></div><SocialAccountLinks accounts={selected.socialAccounts} /><div className="detail-grid">{['role', 'department', 'designation', 'email', 'phone', 'address', 'joiningDate'].filter(k => selected[k]).map(k => <div key={k}><small>{k === 'joiningDate' ? 'Joining date' : k}</small><div>{selected[k]}</div></div>)}{hr && <><div><small>Salary</small><div>{money(selected.salary)}</div></div><div><small>Leave balance</small><div>{Object.entries(selected.leaveBalance || {}).map(([k, v]) => `${k}: ${v}`).join(' · ')}</div></div></>}</div><EmployeeWorkHistory employeeId={selected._id} />{admin && selected._id !== user._id && <button className="btn btn-outline-danger mt-3" onClick={() => {
        setDeleteTarget(selected);
        setSelected(null);
      }}>Delete unused account</button>}</Modal>}{deleteTarget && <DeleteEmployee employee={deleteTarget} onClose={() => setDeleteTarget(null)} onDeleted={() => {
      load();
      notify('Unused employee account deleted.');
    }} />}</>;
}
function EmployeeForm({
  employee,
  nextCode,
  onClose,
  onSaved
}) {
  const {
      admin,
      user: currentUser,
      setUser
    } = useApp(),
    [roles, setRoles] = useState([]),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [reset, setReset] = useState(''),
    [socialAccounts, setSocialAccounts] = useState(employee?.socialAccounts?.length ? employee.socialAccounts : emptySocialAccounts()),
    [photo, setPhoto] = useState(null),
    [socialDirty, setSocialDirty] = useState(false),
    [departmentOptions, setDepartmentOptions] = useState([]);
  const {
    notify
  } = useApp();
  const [form, setForm] = useState({
    employeeCode: employee?.employeeCode || nextCode,
    name: employee?.name || '',
    email: employee?.email || '',
    phone: employee?.phone || '',
    department: employee?.department || '',
    designation: employee?.role || 'Employee',
    address: employee?.address || '',
    joiningDate: employee?.joiningDate || '',
    salary: employee?.salary ?? '',
    role: employee?.role || 'Employee',
    status: employee?.status || 'active',
    attendanceMode: employee?.attendanceMode || 'office',
    attendanceRadius: employee?.attendanceRadius ?? 20,
    password: ''
  });
  useEffect(() => {
    api('/roles').then(setRoles).catch(setError);
    api('/employees/departments').then(setDepartmentOptions).catch(setError);
  }, []);
  const showSocialAccounts = employeeSocialRoles.includes(form.role);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      ...form,
      designation: form.role,
      salary: Number(form.salary),
      attendanceRadius: form.attendanceMode === 'anywhere' ? Number(form.attendanceRadius) || 20 : Number(form.attendanceRadius),
      socialAccounts: socialAccounts.filter(account => account.username.trim() || account.url.trim() || account.title.trim()).map(account => ({
        ...account,
        followers: Number(account.followers || 0)
      }))
    };
    if (!showSocialAccounts || employee && !socialDirty) delete body.socialAccounts;
    for (const account of body.socialAccounts || []) {
      if (!account.username.trim() || !account.url.trim()) {
        setError(new Error('Enter both a username and profile link for ' + account.platform + ', or leave the row blank.'));
        setBusy(false);
        return;
      }
    }
    if (!admin) {
      delete body.attendanceMode;
      delete body.attendanceRadius;
    }
    if (!employee || !admin) delete body.employeeCode;
    if (employee) delete body.password;
    if (!body.joiningDate) delete body.joiningDate;
    if (employee && !admin) delete body.role;
    try {
      const saved = await api('/employees' + (employee ? '/' + employee._id : ''), {
        method: employee ? 'PATCH' : 'POST',
        body
      });
      if (saved._id === currentUser._id) setUser({
        ...currentUser,
        ...saved,
        access: currentUser.access
      });
      let photoError;
      if (photo) {
        const upload = new FormData();
        upload.append('file', photo);
        try {
          await api('/employees/' + saved._id + '/photo', {
            method: 'POST',
            body: upload
          });
        } catch (error) {
          photoError = error.message;
        }
      }
      onSaved();
      onClose();
      if (photoError) notify('Employee saved, but photo upload failed: ' + photoError);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }
  return <Modal title={employee ? 'Edit employee' : `Add employee · ${nextCode}`} onClose={onClose} wide>{error && <ErrorBox error={error} />}<form onSubmit={submit}>{employee && admin && <div className="mb-3"><label className="form-label" htmlFor="emp-code">Employee ID<span className="required" aria-hidden="true"> *</span></label><input id="emp-code" className="form-control" value={form.employeeCode} placeholder="SIT001" maxLength={12} required onChange={event => setForm({
          ...form,
          employeeCode: event.target.value.toUpperCase()
        })} /></div>}<div className="row g-3">{[['name', 'Full name', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['joiningDate', 'Joining date', 'date'], ['salary', 'Monthly salary (INR)', 'number'], ['address', 'Address', 'text']].map(([key, title, type]) => <div className="col-md-6" key={key}><label className="form-label" htmlFor={'emp-' + key}>{title}{['name', 'email', 'phone', 'salary', 'address'].includes(key) && <span className="required" aria-hidden="true"> *</span>}</label>{key === "phone" ? <PhoneInput id={'emp-' + key} className="form-control" value={form.phone} required autoComplete="tel-national" onChange={value => setForm({
            ...form,
            phone: value
          })} /> : <input id={'emp-' + key} className="form-control" type={type} readOnly={Boolean(employee && !admin && key === 'email')} value={form[key]} min={type === 'number' ? 0 : undefined} required={['name', 'email', 'phone', 'salary', 'address'].includes(key)} onChange={e => setForm({
            ...form,
            [key]: e.target.value
          })} />}</div>)}<div className="col-md-6"><label className="form-label" htmlFor="emp-department">Department</label><select id="emp-department" className="form-select" value={form.department} onChange={event => setForm({
            ...form,
            department: event.target.value
          })}><option value="">Select department</option>{[...new Set([...departmentOptions, form.department].filter(Boolean))].map(department => <option key={department} value={department}>{department}</option>)}</select></div><div className="col-md-6"><label className="form-label" htmlFor="emp-role">Designation<span className="required" aria-hidden="true"> *</span></label><select id="emp-role" className="form-select" required disabled={!admin} value={form.role} onChange={e => setForm({
            ...form,
            role: e.target.value,
            designation: e.target.value
          })}>{roles.map(r => <option key={r._id}>{r.name}</option>)}</select>{!admin && <small className="text-muted">Super Admin assigns privileged roles.</small>}</div><div className="col-md-6"><label className="form-label" htmlFor="emp-status">Employment status<span className="required" aria-hidden="true"> *</span></label><select id="emp-status" className="form-select" required value={form.status} onChange={e => setForm({
            ...form,
            status: e.target.value
          })}>{['active', 'on_leave', 'probation', 'archived', 'terminated'].map(s => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}</select></div>{admin && <div className="col-12"><div className="row g-3 attendance-setup-row"><div className="col-6"><label className="form-label" htmlFor="emp-attendance-mode">Attendance location<span className="required" aria-hidden="true"> *</span></label><select id="emp-attendance-mode" className="form-select" required value={form.attendanceMode} onChange={event => setForm({
                ...form,
                attendanceMode: event.target.value
              })}><option value="office">Office radius</option><option value="anywhere">Anywhere</option></select></div><div className="col-6"><label className="form-label" htmlFor="emp-attendance-radius">Allowed radius (metres){form.attendanceMode === 'office' && <span className="required" aria-hidden="true"> *</span>}</label><input id="emp-attendance-radius" type="number" className="form-control" min="0.01" max="100000" step="any" value={form.attendanceRadius} required={form.attendanceMode === 'office'} disabled={form.attendanceMode === 'anywhere'} onChange={event => setForm({
                ...form,
                attendanceRadius: event.target.value
              })} /><small className="text-muted">{form.attendanceMode === 'anywhere' ? 'Attendance allowed from any GPS location.' : 'Distance from the office location. Default: 20 m.'}</small></div></div></div>}{!employee && <div className="col-12"><label className="form-label" htmlFor="emp-password">Initial password · minimum 8 characters<span className="required" aria-hidden="true"> *</span></label><PasswordInput id="emp-password" className="form-control" minLength={8} maxLength={128} autoComplete="new-password" required value={form.password} onChange={e => setForm({
            ...form,
            password: e.target.value
          })} newPassword /></div>}</div>{showSocialAccounts && <EmployeeSocialFields accounts={socialAccounts} onChange={accounts => {
        setSocialAccounts(accounts);
        setSocialDirty(true);
      }} />}<div className="mt-3"><label className="form-label" htmlFor="emp-photo">Profile photo (JPEG / PNG, up to 5 MB)</label><input id="emp-photo" className="form-control" type="file" accept="image/jpeg,image/png" onChange={event => setPhoto(event.target.files[0] || null)} /></div><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : employee ? 'Save Employee' : 'Create Employee'}</button></div></form>{employee && admin && <section className="detail-section"><h3>Reset credentials</h3><p className="text-muted">The new password revokes all existing sessions for this employee.</p><form className="d-flex gap-2" onSubmit={async e => {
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
      }}><PasswordInput newPassword className="form-control" aria-label="New employee password" value={reset} minLength={8} maxLength={128} required placeholder="New password (8+ characters)" onChange={e => setReset(e.target.value)} /><button className="btn btn-white text-nowrap" disabled={busy}>Reset password</button></form></section>}</Modal>;
}
