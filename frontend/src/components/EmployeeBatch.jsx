import { useEffect, useState } from 'react';
import { api, today } from '../api.js';
import { useApp } from '../context.jsx';
import { Modal, PhoneInput, Icon, ErrorBox, PasswordInput } from './UI.jsx';
function password() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#';
  return 'Aa1!' + Array.from(crypto.getRandomValues(new Uint8Array(16)), value => chars[value % chars.length]).join('');
}
function blank() {
  return {
    name: '',
    email: '',
    phone: '',
    address: '',
    salary: '',
    password: password()
  };
}
export default function EmployeeBatch({
  onClose,
  onSaved
}) {
  const {
      admin
    } = useApp(),
    [rows, setRows] = useState([blank()]),
    [roles, setRoles] = useState([]),
    [role, setRole] = useState('Employee'),
    [department, setDepartment] = useState(''),
    [departments, setDepartments] = useState([]),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState(null);
  useEffect(() => {
    Promise.all([api('/roles'), api('/employees/departments')]).then(([roles, departments]) => {
      setRoles(roles);
      setDepartments(departments);
    }).catch(setError);
  }, []);
  function update(index, key, value) {
    setRows(rows.map((row, i) => i === index ? {
      ...row,
      [key]: value
    } : row));
  }
  return <Modal title="Generate employee IDs in a batch" wide onClose={onClose}>{error && <ErrorBox error={error} />}<p className="text-muted">Create up to 50 employees together. IDs are sequential and never reused. The entire batch is validated before it is saved.</p>{result ? <><div className="alert alert-success">{result.length} accounts created. Save their initial credentials before closing.</div><div className="table-responsive"><table className="table"><thead><tr><th>Employee ID</th><th>Name / email</th><th>Initial password</th></tr></thead><tbody>{result.map((employee, index) => <tr key={employee._id}><td>{employee.employeeCode}</td><td>{employee.name}<small className="d-block">{employee.email}</small></td><td><PasswordInput readOnly aria-label={'Initial password for ' + employee.employeeCode} value={rows[index].password} /></td></tr>)}</tbody></table></div><button className="btn btn-primary" onClick={onClose}>Done</button></> : <form onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      setError(null);
      try {
        const result = await api('/employees/bulk', {
          method: 'POST',
          body: {
            employees: rows.map(row => ({
              ...row,
              role,
              designation: role,
              department,
              salary: Number(row.salary),
              joiningDate: today()
            }))
          }
        });
        setResult(result);
        onSaved();
      } catch (error) {
        setError(error);
      } finally {
        setBusy(false);
      }
    }}><div className="row g-3 mb-3"><div className="col-md-6"><label className="form-label" htmlFor="batch-role">Designation for this batch<span className="required" aria-hidden="true"> *</span></label><select id="batch-role" className="form-select" required value={role} disabled={!admin} onChange={event => setRole(event.target.value)}>{roles.filter(item => admin || item.name === 'Employee').map(item => <option key={item._id}>{item.name}</option>)}</select></div><div className="col-md-6"><label className="form-label" htmlFor="batch-department">Department<span className="required" aria-hidden="true"> *</span></label><select id="batch-department" className="form-select" required value={department} onChange={event => setDepartment(event.target.value)}><option value="">Select department</option>{departments.map(value => <option key={value}>{value}</option>)}</select></div></div>{rows.map((row, index) => <div className="social-account-row" key={index}><div className="d-flex justify-content-between mb-2"><strong>Employee {index + 1}</strong><button type="button" className="icon-btn" disabled={rows.length === 1} aria-label={'Remove employee ' + (index + 1)} onClick={() => setRows(rows.filter((_, i) => i !== index))}><Icon name="trash" /></button></div><div className="row g-2">{[['name', 'Full name', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['address', 'Address', 'text'], ['salary', 'Monthly salary (INR)', 'number'], ['password', 'Initial password', 'password']].map(([key, title, type]) => <div className="col-md-6" key={key}><label className="form-label" htmlFor={'batch-' + index + '-' + key}>{title}{['name', 'email', 'phone', 'address', 'salary', 'password'].includes(key) && <span className="required" aria-hidden="true"> *</span>}</label>{key === "phone" ? <PhoneInput id={'batch-' + index + '-' + key} className="form-control" value={row.phone} required autoComplete="tel-national" onChange={value => update(index, 'phone', value)} /> : <BatchInput className="form-control" id={'batch-' + index + '-' + key} type={type} value={row[key]} required={['name', 'email', 'phone', 'address', 'salary', 'password'].includes(key)} minLength={key === 'password' ? 8 : undefined} maxLength={key === 'password' ? 128 : key === 'email' ? 254 : 120} min={key === 'salary' ? 0 : undefined} autoComplete={key === 'password' ? 'new-password' : 'off'} onChange={event => update(index, key, event.target.value)} />}</div>)}</div></div>)}<div className="dialog-actions"><button type="button" className="btn btn-white" disabled={rows.length >= 50 || busy} onClick={() => setRows([...rows, blank()])}><Icon name="plus" /> Add row</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Creating...' : 'Create ' + rows.length + ' employee account(s)'}</button></div></form>}</Modal>;
}
function BatchInput(props) {
  return props.type === 'password' ? <PasswordInput {...props} newPassword /> : <input {...props} />;
}
