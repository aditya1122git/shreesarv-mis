import UpdatePassword from '../components/UpdatePassword.jsx';
import { MySocialAccounts } from '../components/SocialProfiles.jsx';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { modules } from '../../../shared/modules.js';
import { api, privateUrl, day, label } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Avatar, Badge, Loading, ErrorBox, Empty, Modal } from '../components/UI.jsx';
export function Roles() {
  const {
      admin,
      notify
    } = useApp(),
    [rows, setRows] = useState(null),
    [selected, setSelected] = useState(null),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [editingPermissions, setEditingPermissions] = useState(false);
  useEffect(() => {
    if (admin) api('/roles').then(r => {
      setRows(r);
      setSelected(r[0]);
    }).catch(setError);
  }, []);
  if (!admin) return <Empty title="Administrator access required" text="Your administrator manages role permissions." />;
  const protectedRole = ['Super Admin', 'Administration'].includes(selected?.name);
  function toggle(k, type, checked) {
    if (!editingPermissions || protectedRole || busy) return;
    const next = {
      ...selected,
      read: [...selected.read],
      write: [...selected.write],
      manage: [...selected.manage]
    };
    next[type] = checked ? [...new Set([...next[type], k])] : next[type].filter(x => x !== k);
    if (checked && type === 'manage') {
      next.write = [...new Set([...next.write, k])];
      next.read = [...new Set([...next.read, k])];
    }
    if (checked && type === 'write') next.read = [...new Set([...next.read, k])];
    if (!checked && type === 'read') {
      next.write = next.write.filter(x => x !== k);
      next.manage = next.manage.filter(x => x !== k);
    }
    if (!checked && type === 'write') next.manage = next.manage.filter(x => x !== k);
    setSelected(next);
  }
  async function save() {
    if (!editingPermissions || protectedRole || busy) return;
    setBusy(true);
    try {
      const role = await api('/roles/' + encodeURIComponent(selected.name), {
        method: 'PUT',
        body: {
          read: selected.read,
          write: selected.write,
          manage: selected.manage
        }
      });
      setRows(rows.map(r => r._id === role._id ? role : r));
      setSelected(role);
      setEditingPermissions(false);
      notify('Role permissions updated.');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return <><PageHead eyebrow="ADMINISTRATION" title="Roles & Permissions" description="Control who can view, update and manage each part of your company." />{error && <ErrorBox error={error} />} {!rows ? <Loading /> : <div className="roles-grid"><aside className="panel role-list">{rows.map(r => <button key={r._id} className={r.name === selected?.name ? 'active' : ''} disabled={busy} onClick={() => {
          setSelected(r);
          setEditingPermissions(false);
          setError(null);
        }}><Icon name={r.name === 'Administration' ? 'eye' : 'shield-halved'} /><span>{r.name}<small>{r.read.length} modules</small></span></button>)}</aside><section className="panel"><div className="panel-head"><div><h2>{selected.name}</h2><p>{protectedRole ? 'Protected system role' : "Permission changes apply after saving."}</p></div>{!protectedRole && <div className="d-flex gap-2">{editingPermissions ? <><button type="button" className="btn btn-light" disabled={busy} onClick={() => {
                setSelected(rows.find(role => role._id === selected._id));
                setEditingPermissions(false);
                setError(null);
              }}>Cancel</button><button type="button" className="btn btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save permissions'}</button></> : <button type="button" className="btn btn-primary" onClick={() => {
              setEditingPermissions(true);
              setError(null);
            }}>Update Permission</button>}</div>}</div><div className="table-responsive"><table className="table permission-table"><thead><tr><th>MODULE</th><th>VIEW</th><th>UPDATE</th><th>MANAGE ALL</th></tr></thead><tbody>{Object.entries(modules).filter(([, m]) => !m.internal).map(([k, m]) => <tr key={k}><td><Icon name={m.icon} /> {m.label}</td>{['read', 'write', 'manage'].map(type => <td key={type}><input type="checkbox" className="form-check-input" aria-label={`${m.label}: ${type}`} checked={selected[type].includes(k)} disabled={protectedRole || !editingPermissions || busy} onChange={e => toggle(k, type, e.target.checked)} /></td>)}</tr>)}</tbody></table></div><p className="permission-note">View and update access are limited to assigned or self-created records. Manage access allows all records in a module. Administration has a fixed, read-only monitoring scope.</p></section></div>}</>;
}
export function Profile() {
  const {
    user,
    setUser,
    notify,
    admin
  } = useApp();
  const [form, setForm] = useState({
      name: user.name,
      phone: user.phone || '',
      address: user.address || '',
      ...(admin ? {
        employeeCode: user.employeeCode,
        designation: user.designation || '',
        email: user.email
      } : {})
    }),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [passwordOpen, setPasswordOpen] = useState(false),
    [editingProfile, setEditingProfile] = useState(false);
  return <><PageHead eyebrow="YOUR WORKSPACE" title="My Profile & Security" description="Keep your details up to date and your account secure."><button className="btn btn-primary" onClick={() => setPasswordOpen(true)}><Icon name="lock" /> Update Password</button></PageHead>{error && <ErrorBox error={error} />}<div className="profile-grid"><aside className="panel profile-card"><Avatar name={user.name} employee={user} /><h2>{user.name}</h2><p>{user.designation || user.role}</p><Badge value={user.status} /><div className="profile-identity"><span>Employee ID<strong>{user.employeeCode}</strong></span><span>Department<strong>{user.department || 'Unassigned'}</strong></span><span>Email<strong>{user.email}</strong></span><span>Role<strong>{user.role}</strong></span></div><label className="btn btn-white"><Icon name="camera" /> Update profile photo<input type="file" className="visually-hidden" accept="image/jpeg,image/png" disabled={busy} onChange={async event => {
            const file = event.target.files[0];
            if (!file) return;
            setBusy(true);
            const body = new FormData();
            body.append('file', file);
            try {
              const saved = await api('/employees/' + user._id + '/photo', {
                method: 'POST',
                body
              });
              setUser({
                ...user,
                ...saved,
                access: user.access
              });
              notify('Profile photo updated.');
            } catch (error) {
              setError(error);
            } finally {
              setBusy(false);
            }
          }} /></label>{user.photo && <button className="btn btn-white" disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            const saved = await api('/employees/' + user._id + '/photo', {
              method: 'DELETE'
            });
            setUser({
              ...user,
              ...saved,
              photo: null,
              access: user.access
            });
            notify('Profile photo removed.');
          } catch (error) {
            setError(error);
          } finally {
            setBusy(false);
          }
        }}>Remove photo</button>}{user.photo && <button className="btn btn-link" onClick={() => window.open(privateUrl('/employees/' + user._id + '/photo'), '_blank', 'noopener')}>View your photo</button>}</aside><div><section className="panel form-panel"><h2>Personal details</h2><p className="text-muted">Your everyday details, in one place.</p><form onSubmit={async event => {
            event.preventDefault();
            if (!editingProfile) return;
            setBusy(true);
            setError(null);
            try {
              setUser(await api('/auth/profile', {
                method: 'PATCH',
                body: form
              }));
              setEditingProfile(false);
              notify('Profile updated.');
            } catch (error) {
              setError(error);
            } finally {
              setBusy(false);
            }
          }}>{[['name', 'Full name', 'text'], ...(admin ? [['employeeCode', 'Employee ID', 'text'], ['email', 'Email address', 'email'], ['designation', 'Designation', 'text']] : []), ['phone', 'Phone number', 'tel'], ['address', 'Address', 'text']].map(([key, title, type]) => <div className="mb-3" key={key}><label className="form-label" htmlFor={'profile-' + key}>{title}{['name', 'email', 'employeeCode'].includes(key) && <span className="required" aria-hidden="true"> *</span>}</label>{editingProfile ? <input className="form-control" id={'profile-' + key} type={type} value={form[key]} readOnly={!editingProfile || busy} required={['name', 'email', 'employeeCode'].includes(key)} placeholder={key === 'employeeCode' ? 'SIT001' : undefined} maxLength={key === 'employeeCode' ? 12 : key === 'name' ? 120 : undefined} onChange={event => setForm({
                ...form,
                [key]: key === 'employeeCode' ? event.target.value.toUpperCase() : event.target.value
              })} /> : <div id={'profile-' + key} className="profile-detail-value">{user[key] || '—'}</div>}</div>)}{editingProfile ? <div className="d-flex gap-2"><button type="button" className="btn btn-light" disabled={busy} onClick={() => {
                setForm(Object.fromEntries(Object.keys(form).map(key => [key, user[key] || ''])));
                setEditingProfile(false);
                setError(null);
              }}>Cancel</button><button className="btn btn-primary" disabled={busy}>Save</button></div> : <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setEditingProfile(true)}>Update</button>}</form></section>{['Media Person', 'Social Media Handler'].includes(user.role) && <MySocialAccounts employeeId={user._id} />}</div></div>{passwordOpen && <UpdatePassword onClose={() => setPasswordOpen(false)} />}</>;
}
export function Notifications() {
  const navigate = useNavigate();
  const {
      notify,
      monitor
    } = useApp(),
    [rows, setRows] = useState(null),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [category, setCategory] = useState(''),
    [opening, setOpening] = useState(null),
    [opened, setOpened] = useState(null);
  const load = () => api('/notifications').then(setRows).catch(setError);
  useEffect(() => {
    load();
  }, []);
  const notificationCategory = row => row.link?.startsWith('/modules/') ? row.link.split('/')[2].split('?')[0] : row.link === '/attendance' ? 'attendance' : 'general';
  const filtered = (rows || []).filter(row => !category || notificationCategory(row) === category);

  async function openNotification(event, row) {
    const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (!newTab) event.preventDefault();
    if (opening) return;
    setError(null);
    setOpening(row._id);
    try {
      if (!row.read) {
        await api('/notifications/' + row._id + '/read', {method: 'PATCH'});
        setRows(previous => previous.map(item => item._id === row._id ? {...item, read: true} : item));
        window.dispatchEvent(new Event('mis-notifications-changed'));
      }
      if (newTab) return;
      if (row.link) navigate(row.link);
      else setOpened(row);
    } catch (error) {
      setError(error);
    } finally {
      setOpening(null);
    }
  }

  return <><PageHead eyebrow="STAY IN THE LOOP" title="Notifications" description="Assignments, leave decisions and updates that matter to you.">{!monitor && <button className="btn btn-white" disabled={busy} onClick={async () => {
        setBusy(true);
        try {
          const r = await api('/notifications/deadlines', {
            method: 'POST'
          });
          load();
          window.dispatchEvent(new Event('mis-notifications-changed'));
          notify(r.message);
        } catch (e) {
          setError(e);
        } finally {
          setBusy(false);
        }
      }}><Icon name="calendar-check" /> Check deadlines</button>}<button className="btn btn-white" disabled={busy || !rows?.some(r => !r.read)} onClick={async () => {
        setBusy(true);
        try {
          await api('/notifications/read', {
            method: 'POST'
          });
          load();
          window.dispatchEvent(new Event('mis-notifications-changed'));
          notify('All notifications marked as read.');
        } catch (e) {
          setError(e);
        } finally {
          setBusy(false);
        }
      }}><Icon name="check-double" /> Mark all as read</button></PageHead>{error && <ErrorBox error={error} />}<section className="panel"><div className="list-toolbar"><select className="form-select filter-select" aria-label="Notification category" value={category} onChange={event => setCategory(event.target.value)}><option value="">All categories</option>{[...new Set((rows || []).map(notificationCategory))].map(value => <option key={value} value={value}>{label(value)}</option>)}</select></div>{!rows ? <Loading /> : filtered.length ? <div className="notifications-list">{filtered.map(r => <Link key={r._id} to={r.link || '/notifications'} onClick={event => openNotification(event, r)}
          aria-busy={opening === r._id || undefined} className={`notification-item ${!r.read ? 'unread' : ''}`}><span className="notification-icon"><Icon name="bell" /></span><div><strong>{r.title}</strong><p>{r.message}</p><small>{day(r.createdAt)}</small></div>{!r.read && <span className="live-dot" />}<Icon name="chevron-right" /></Link>)}</div> : <Empty title="You’re all caught up" text="New assignments and updates will appear here." />}</section>
    {opened && <Modal title={opened.title} onClose={() => setOpened(null)}>
      <p>{opened.message}</p><small className="text-muted">{day(opened.createdAt)}</small>
    </Modal>}</>;
}
export function AuditPage() {
  const {
      admin
    } = useApp(),
    [rows, setRows] = useState(null),
    [health, setHealth] = useState(null),
    [error, setError] = useState(null);
  function load() {
    api('/audit').then(setRows).catch(setError);
    fetch('/health').then(r => r.json()).then(setHealth).catch(setError);
  }
  useEffect(() => {
    if (admin) load();
  }, []);
  if (!admin) return <Empty title="Administrator access required" />;
  return <><PageHead eyebrow="SYSTEM & ACCOUNTABILITY" title="System Activity & Audit Logs" description="Review system health and recent employee activity."><button className="btn btn-white" onClick={load}><Icon name="arrows-rotate" /> Refresh</button></PageHead>{error && <ErrorBox error={error} />}<div className="system-status"><span><Icon name="server" /> Express API <Badge value={health?.status || 'checking'} /></span><span><Icon name="database" /> MongoDB <Badge value={health?.database || 'checking'} /></span><span><Icon name="clock" /> Asia/Kolkata · IST</span></div><section className="panel"><div className="panel-head"><div><h2>Activity log</h2><p>The latest 200 recorded actions</p></div></div>{!rows ? <Loading /> : <div className="table-responsive"><table className="table"><thead><tr><th>PERSON</th><th>ACTION</th><th>MODULE</th><th>DATE</th></tr></thead><tbody>{rows.map(r => <tr key={r._id}><td>{r.name}</td><td>{r.action}</td><td>{label(r.module)}</td><td>{new Date(r.createdAt).toLocaleString('en-IN', {
                  timeZone: 'Asia/Kolkata'
                })}</td></tr>)}</tbody></table></div>}</section></>;
}
