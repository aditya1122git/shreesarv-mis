import { Link, useNavigate, useParams } from 'react-router-dom';
import { DeleteEmployee } from '../components/DeletionDialogs.jsx';
import EmployeeBatch from '../components/EmployeeBatch.jsx';
import RecordForm from '../components/RecordForm.jsx';
import { EmployeeWorkHistory } from '../components/WorkMonitoring.jsx';
import { EmployeeSocialFields, SocialAccountLinks, saveEmployeeSocialAccount } from '../components/SocialProfiles.jsx';
import { employeeSocialRoles } from '../../../shared/modules.js';
import { useEffect, useState } from 'react';
import { api, money, day } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, PhoneInput, Icon, Avatar, Badge, Stat, Modal, Loading, ErrorBox, Empty, PasswordInput, PasswordConfirmation } from '../components/UI.jsx';
export default function Employees() {
  const navigate = useNavigate();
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
    [nextCode, setNextCode] = useState(''),
    [batch, setBatch] = useState(false),
    [view, setView] = useState('cards');
  const allowed = hr || monitor || user.role === 'Senior Manager';
  function load() {
    api('/employees').then(rows => {setRows(rows); setError(null);}).catch(setError);
    if (hr) api('/employees/next-code').then(r => setNextCode(r.code)).catch(setError);
  }
  useEffect(() => {
    if (allowed) load();
  }, [allowed, hr]);
  if (!allowed) return <Empty title="Access restricted" text="The staff directory is available to company management." />;
  const departments = [...new Set((rows || []).map(r => r.department).filter(Boolean))];
  const filtered = (rows || []).filter(r => (!department || r.department === department) && (!status || r.status === status) && `${r.name} ${r.email || ''} ${r.employeeCode} ${r.designation}`.toLowerCase().includes(search.toLowerCase()));
  return <><PageHead eyebrow="PEOPLE & CULTURE" title="Employee Management" description="Manage employee records, departments, roles and employment status."><button className="btn btn-white" onClick={() => setView(value => value === 'table' ? 'cards' : 'table')}><Icon name={view === 'table' ? 'address-book' : 'table'} /> {view === 'table' ? 'Directory view' : 'Table view'}</button>{hr && <button className="btn btn-white" onClick={() => setBatch(true)}><Icon name="id-card" /> Bulk employee IDs</button>}{hr && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="user-plus" /> Add employee</button>}</PageHead><div className="stats-grid people-stats"><Stat title="Total employees" value={rows?.length} icon="users" detail="Everyone in your workspace" /><Stat title="Active employees" value={rows?.filter(r => r.status === 'active').length} icon="user-check" detail="Ready to make things happen" tone="blue" /><Stat title="Departments" value={departments.length} icon="sitemap" detail="Teams working as one" tone="amber" />{hr && <Stat title="Next employee ID" value={nextCode} icon="id-badge" detail="Generated automatically; never reused" tone="purple" />}</div><section className="panel"><div className="list-toolbar"><div className="list-search"><Icon name="magnifying-glass" /><input placeholder="Search by name, ID or designation…" aria-label="Search employees" value={search} onChange={e => setSearch(e.target.value)} /></div><select className="form-select filter-select" aria-label="Filter department" value={department} onChange={e => setDepartment(e.target.value)}><option value="">All departments</option>{departments.map(d => <option key={d}>{d}</option>)}</select><select className="form-select filter-select" aria-label="Filter employee status" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{['active', 'on_leave', 'probation', 'archived', 'terminated'].map(value => <option key={value} value={value}>{value.replaceAll('_', ' ')}</option>)}</select></div>{error && <ErrorBox error={error} retry={load} />} {!rows && !error ? <Loading /> : filtered.length ? view === 'cards' ? <div className="staff-directory">{filtered.map(r => <article key={r._id}><Avatar name={r.name} employee={r} /><h3>{r.name}</h3><small>{r.employeeCode} - {r.role}</small><p>{r.department || 'Unassigned'}<br />{r.designation}</p><Badge value={r.status} /><SocialAccountLinks accounts={r.socialAccounts} /><div className="d-flex gap-2 mt-3"><button className="btn btn-white btn-sm" onClick={() => navigate('/employees/' + r._id)}>View profile</button></div></article>)}</div> : <div className="table-responsive"><table className="table align-middle"><thead><tr><th>EMPLOYEE</th><th>DEPARTMENT / DESIGNATION</th><th>ROLE</th><th>JOINED</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{filtered.map(r => <tr key={r._id}><td><div className="d-flex align-items-center gap-3"><Avatar name={r.name} employee={r} /><div><button className="record-title" onClick={() => navigate('/employees/' + r._id)}>{r.name}</button><small className="d-block text-muted">{r.employeeCode}{r.email && ` · ${r.email}`}</small><SocialAccountLinks accounts={r.socialAccounts} /></div></div></td><td>{r.department || '—'}<small className="d-block text-muted">{r.designation}</small></td><td>{r.role}</td><td>{day(r.joiningDate)}</td><td><Badge value={r.status} /></td><td><button className="icon-btn" aria-label={`View ${r.name}`} onClick={() => navigate('/employees/' + r._id)}><Icon name="arrow-up-right-from-square" /></button>{hr && <button className="icon-btn" aria-label={`Edit ${r.name}`} onClick={() => setForm(r)}><Icon name="pen" /></button>}</td></tr>)}</tbody></table></div> : rows && <Empty title="No matching employees" text="Try a different name or department." />}<div className="pagination-row"><span>{filtered.length} employees</span><span>Employee records are archived through their status.</span></div></section>{batch && <EmployeeBatch onClose={() => setBatch(false)} onSaved={() => {
      load();
      notify('Employee batch saved.');
    }} />}{form && <EmployeeForm employee={form._id ? form : null} nextCode={nextCode} onClose={() => setForm(null)} onSaved={() => {
      load();
      notify('Employee saved.');
    }} onSocialSaved={account => setRows(previous => previous?.map(row => row._id === form._id ? withSocialAccount(row, account) : row))} />}</>;
}
function withSocialAccount(employee, account) {
  const accounts = employee.socialAccounts || [];
  return {...employee, socialAccounts: accounts.some(item => item._id === account._id) ? accounts.map(item => item._id === account._id ? account : item) : [...accounts, account]};
}
function EmployeeForm({
  employee,
  nextCode,
  onClose,
  onSaved,
  onSocialSaved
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
    [showReset, setShowReset] = useState(false),
    [pending, setPending] = useState(null),
    [socialAccounts, setSocialAccounts] = useState(employee?.socialAccounts || []),
    [socialEditor, setSocialEditor] = useState(null),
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
  const [originalForm] = useState(form);
  const showSocialAccounts = employeeSocialRoles.includes(form.role);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      ...form,
      salary: Number(form.salary),
      attendanceRadius: form.attendanceMode === 'anywhere' ? Number(form.attendanceRadius) || 20 : Number(form.attendanceRadius),
      socialAccounts: socialAccounts.filter(account => account.username?.trim() || account.url?.trim() || account.title?.trim()).map(account => ({
        ...account,
        followers: Number(account.followers || 0)
      }))
    };
    if (!showSocialAccounts || employee && !socialDirty) delete body.socialAccounts;
    for (const account of body.socialAccounts || []) {
      if (account.platform !== 'Facebook' && !account.username?.trim() || !account.url?.trim()) {
        setError(new Error('Enter a profile link' + (account.platform === 'Facebook' ? '' : ' and username') + ' for ' + account.platform + '.'));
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
    if (!employee && !body.joiningDate) delete body.joiningDate;
    if (employee && !admin) delete body.role;
    if (employee) {
      for (const key of Object.keys(body)) {
        if (key === 'socialAccounts') continue;
        const initial = key === 'salary' || key === 'attendanceRadius' ? Number(originalForm[key]) : originalForm[key];
        if (body[key] === initial) delete body[key];
      }
      if (!Object.keys(body).length && !photo) {setBusy(false); onClose(); return;}
    }
    const personalChanges = Object.keys(body).some(key => key !== 'socialAccounts');
    if (employee && admin && (personalChanges || photo)) {
      setPending({body, photo});
      setBusy(false);
      return;
    }
    try {await saveEmployee(body, photo);} catch (error) {setError(error);}
  }
  async function saveEmployee(body, selectedPhoto, confirmationPassword) {
    setBusy(true);
    try {
      const saved = await api('/employees' + (employee ? '/' + employee._id : ''), {
        method: employee ? 'PATCH' : 'POST',
        body: {...body, ...(confirmationPassword ? {confirmationPassword} : {})}
      });
      if (saved._id === currentUser._id) setUser({
        ...currentUser,
        ...saved,
        access: currentUser.access
      });
      let photoError;
      if (selectedPhoto) {
        const upload = new FormData();
        upload.append('file', selectedPhoto);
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
      setBusy(false);
      throw err;
    }
  }
  if (pending) return <PasswordConfirmation title="Confirm employee updates" onClose={() => setPending(null)} onConfirm={password => saveEmployee(pending.body, pending.photo, password)}><div><strong>{employee.name}</strong><small>{employee.employeeCode}</small></div></PasswordConfirmation>;
  if (socialEditor) return <RecordForm module="social-accounts" confirmUpdate={socialEditor.index !== null} initialValues={socialEditor.index === null ? {} : socialAccounts[socialEditor.index]} selectedEmployee={{_id: employee?._id || 'new-employee', employeeCode: form.employeeCode || nextCode, name: form.name || 'New employee', role: form.role}} dialogTitle={socialEditor.index === null ? 'New social account' : 'Edit social account'} onClose={() => setSocialEditor(null)} onSaved={() => {}} onSubmitData={async data => {
    const {assignedTo, ...account} = data;
    if (employee && admin && employeeSocialRoles.includes(employee.role)) {
      const previous = socialEditor.index === null ? null : socialAccounts[socialEditor.index];
      const saved = await saveEmployeeSocialAccount(employee._id, account, previous?._id);
      setSocialAccounts(current => socialEditor.index === null ? [...current, saved] : current.map((item, index) => index === socialEditor.index ? saved : item));
      onSocialSaved?.(saved);
      notify('Social account saved.');
      return;
    }
    setSocialAccounts(previous => socialEditor.index === null ? [...previous, {username: '', ...account}] : previous.map((saved, index) => index === socialEditor.index ? {...saved, ...account} : saved));
    setSocialDirty(true);
  }} />;
  return <Modal title={employee ? 'Edit employee' : `Add employee · ${nextCode}`} onClose={onClose} wide>{error && <ErrorBox error={error} />}<form onSubmit={submit}>{employee && admin && <div className="mb-3"><label className="form-label" htmlFor="emp-code">Employee ID<span className="required" aria-hidden="true"> *</span></label><input id="emp-code" className="form-control" value={form.employeeCode} placeholder="SIT001" maxLength={12} required onChange={event => setForm({
          ...form,
          employeeCode: event.target.value.toUpperCase()
        })} /></div>}<div className="row g-3">{[['name', 'Full name', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['joiningDate', 'Joining date', 'date'], ['salary', 'Monthly salary (INR)', 'number'], ['address', 'Address', 'text']].map(([key, title, type]) => {
    const required = ['name', 'email', 'phone', 'salary', 'address'].includes(key) && (!employee || originalForm[key] !== '');
    return <div className="col-md-6" key={key}><label className="form-label" htmlFor={'emp-' + key}>{title}{required && <span className="required" aria-hidden="true"> *</span>}</label>{key === "phone" ? <PhoneInput id={'emp-' + key} className="form-control" value={form.phone} required={required} autoComplete="tel-national" onChange={value => setForm({
            ...form,
            phone: value
          })} /> : <input id={'emp-' + key} className="form-control" type={type} readOnly={Boolean(employee && !admin && key === 'email')} value={form[key]} min={type === 'number' ? 0 : undefined} required={required} onChange={e => setForm({
            ...form,
            [key]: e.target.value
          })} />}</div>;
  })}<div className="col-md-6"><label className="form-label" htmlFor="emp-department">Department{(!employee || originalForm.department) && <span className="required" aria-hidden="true"> *</span>}</label><select id="emp-department" className="form-select" required={!employee || Boolean(originalForm.department)} value={form.department} onChange={event => setForm({
            ...form,
            department: event.target.value
          })}><option value="">Select department</option>{[...new Set([...departmentOptions, form.department].filter(Boolean))].map(department => <option key={department} value={department}>{department}</option>)}</select></div><div className="col-md-6"><label className="form-label" htmlFor="emp-role">Designation<span className="required" aria-hidden="true"> *</span></label><select id="emp-role" className="form-select" required disabled={!admin} value={form.role} onChange={e => setForm({
            ...form,
            role: e.target.value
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
          })} newPassword /></div>}</div>{showSocialAccounts && <EmployeeSocialFields accounts={socialAccounts} onAdd={() => setSocialEditor({index: null})} onEdit={index => setSocialEditor({index})} onChange={accounts => {
        setSocialAccounts(accounts);
        setSocialDirty(true);
      }} />}<div className="mt-3"><label className="form-label" htmlFor="emp-photo">Profile photo (JPEG / PNG, up to 5 MB)</label><input id="emp-photo" className="form-control" type="file" accept="image/jpeg,image/png" onChange={event => setPhoto(event.target.files[0] || null)} /></div><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : employee ? 'Save Employee' : 'Create Employee'}</button></div></form>{employee && admin && <div className="mt-3"><button type="button" className="btn btn-primary btn-raised" disabled={busy} aria-expanded={showReset} aria-controls="employee-reset-credentials" onClick={() => {setShowReset(value => !value); setReset('');}}><Icon name="key" /> {showReset ? 'Cancel reset' : 'Reset Password'}</button></div>}{employee && admin && showReset && <section id="employee-reset-credentials" className="detail-section"><h3>Reset credentials</h3><p className="text-muted">The new password revokes all existing sessions for this employee.</p><form className="d-flex gap-2" onSubmit={async e => {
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
      }}><PasswordInput newPassword className="form-control" aria-label="New employee password" value={reset} minLength={8} maxLength={128} required placeholder="New password (8+ characters)" onChange={e => setReset(e.target.value)} /><button className="btn btn-primary text-nowrap" disabled={busy}>Reset password</button></form></section>}</Modal>;
}

export function EmployeeProfile() {
  const { id } = useParams(), navigate = useNavigate();
  const { hr, admin, monitor, user, notify } = useApp();
  const allowed = hr || monitor || user.role === 'Senior Manager';
  const [employee, setEmployee] = useState(null), [error, setError] = useState(null), [editing, setEditing] = useState(false), [deleting, setDeleting] = useState(false);
  useEffect(() => {
    let active = true;
    setEmployee(null); setError(null);
    if (allowed) api('/employees/' + id).then(row => {if (active) {setEmployee(row); setError(null);}}).catch(error => active && setError(error));
    return () => {active = false;};
  }, [id, allowed]);
  if (!allowed) return <Empty title="Access restricted" text="The staff directory is available to company management." />;
  if (error) return <><Link className="btn btn-white mb-3" to="/employees"><Icon name="arrow-left" /> Employee directory</Link><ErrorBox error={error} /></>;
  if (!employee) return <Loading />;
  const fields = [['email','Email','envelope'],['phone','Phone','phone'],['department','Department','building'],['designation','Designation','briefcase'],['joiningDate','Joining date','calendar'],['address','Address','location-dot']];
  return <>
    <PageHead eyebrow="EMPLOYEE PROFILE" title={employee.name} description={employee.employeeCode + ' - ' + employee.role}><Link className="btn btn-white" to="/employees"><Icon name="arrow-left" /> Directory</Link>{hr && <button className="btn btn-primary" onClick={() => setEditing(true)}><Icon name="pen" /> Edit employee</button>}</PageHead>
    <div className="employee-profile-layout"><aside className="panel employee-profile-summary"><Avatar name={employee.name} employee={employee} /><h2>{employee.name}</h2><p>{employee.employeeCode}</p><Badge value={employee.status} /><div className="mt-3"><strong>{employee.role}</strong><p className="text-muted">{employee.department || 'Unassigned department'}</p></div><SocialAccountLinks accounts={employee.socialAccounts} /></aside>
      <section className="panel employee-profile-details"><div className="panel-head"><h2>Employee details</h2></div><div className="employee-detail-fields">{fields.map(([key,label,icon]) => <div key={key}><small><Icon name={icon} /> {label}</small><strong>{key === 'joiningDate' ? day(employee[key]) : employee[key] || (key === 'designation' ? employee.role : '-')}</strong></div>)}{hr && <><div><small>Monthly salary</small><strong>{money(employee.salary)}</strong></div><div><small>Leave balance</small><strong>{Object.entries(employee.leaveBalance || {}).map(([key,value]) => key + ': ' + value).join(' / ') || '-'}</strong></div></>}</div>{admin && employee._id !== user._id && <div className="employee-account-actions"><button className="btn btn-danger" onClick={() => setDeleting(true)}>Delete Account</button></div>}</section>
    </div>
    <EmployeeWorkHistory employeeId={id} />
    {editing && <EmployeeForm employee={employee} onClose={() => setEditing(false)} onSaved={() => {api('/employees/' + id).then(setEmployee).catch(setError); notify('Employee saved.');}} onSocialSaved={account => setEmployee(current => withSocialAccount(current, account))} />}
    {deleting && <DeleteEmployee employee={employee} onClose={() => setDeleting(false)} onDeleted={() => {notify('Unused employee account deleted.'); navigate('/employees');}} />}
  </>;
}
