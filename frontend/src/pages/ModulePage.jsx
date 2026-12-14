import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { modules } from '../../../shared/modules.js';
import { api, download, money, label, day, today } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Badge, Avatar, Modal, Confirm, Loading, ErrorBox, Empty } from '../components/UI.jsx';
import RecordForm from '../components/RecordForm.jsx';
import ContentCalendar from '../components/ContentCalendar.jsx';
export default function ModulePage() {
  const {
    module
  } = useParams();
  return <ModuleContent key={module} module={module} />;
}
function ModuleContent({
  module
}) {
  const m = Object.hasOwn(modules, module) ? modules[module] : null,
    {
      canRead,
      canWrite,
      canManage,
      notify
    } = useApp(),
    [data, setData] = useState(null),
    [error, setError] = useState(null),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [form, setForm] = useState(null),
    [selected, setSelected] = useState(null),
    [archive, setArchive] = useState(null),
    [exporting, setExporting] = useState(false),
    [refresh, setRefresh] = useState(0),
    [period, setPeriod] = useState('all');
  const allowed = m && canRead(module),
    manager = canManage(module),
    write = canWrite(module),
    create = write && (!['tasks', 'projects', 'video-projects', 'performance'].includes(module) || manager);
  const range = {};
  if (period !== 'all') {
    range.to = today();
    const start = new Date(today() + 'T00:00:00Z');
    if (period === 'weekly') start.setUTCDate(start.getUTCDate() - 6);
    if (period === 'monthly') start.setUTCDate(1);
    range.from = start.toISOString().slice(0, 10);
  }
  const query = new URLSearchParams({
    page: String(page),
    search,
    status,
    ...range
  }).toString();
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    const timer = setTimeout(() => {
      api(`/records/${module}?${query}`).then(r => {
        if (active) {
          setData(r);
          setError(null);
        }
      }).catch(e => active && setError(e));
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [module, query, refresh, allowed]);
  const reload = () => setRefresh(r => r + 1);
  const open = async row => {
    try {
      setSelected(await api(`/records/${module}/${row._id}`));
    } catch (e) {
      setError(e);
    }
  };
  const saved = () => {
    reload();
    notify('Record saved successfully.');
  };
  async function exp(format) {
    setExporting(true);
    try {
      await download(`/records/${module}/export/${format}?${new URLSearchParams({
        search,
        status,
        ...range
      })}`, `${module}.${format === 'pdf' ? 'pdf' : 'xlsx'}`);
    } catch (e) {
      setError(e);
    } finally {
      setExporting(false);
    }
  }
  if (!allowed) return <Empty title="Access restricted" text="This module is outside your role’s permissions." />;
  const statusField = m.fields.find(f => f.key === 'status'),
    columns = m.fields.filter(f => !['title', 'description', 'assignedTo', 'content', 'blockers', 'nextPlan', 'resolution'].includes(f.key) && !['textarea', 'url', 'relation'].includes(f.type)).slice(0, 4);
  return <><PageHead eyebrow={m.group.toUpperCase()} title={m.label} description={`A shared place for your ${m.label.toLowerCase()}, with every detail in view.`}><button className="btn btn-white" disabled={exporting} onClick={() => exp('pdf')}><Icon name="file-pdf" /> PDF</button><button className="btn btn-white" disabled={exporting} onClick={() => exp('excel')}><Icon name="download" /> Excel</button>{create && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" /> New {m.singular.toLowerCase()}</button>}</PageHead><div className="module-summary"><div><span className="summary-icon"><Icon name={m.icon} /></span><div><strong>{data?.total ?? '—'}</strong><span>{search || status ? 'Matching records' : 'Total records'}</span></div></div><div><Icon name={manager ? 'shield-halved' : write ? 'pen-to-square' : 'eye'} /><span>{manager ? 'Manage this workspace' : write ? 'Your assigned workspace' : 'Read-only workspace'}</span></div></div>{module === 'social-posts' && <ContentCalendar onSelect={open} refresh={refresh} />}<section className="panel"><div className="list-toolbar"><div className="list-search"><Icon name="magnifying-glass" /><input aria-label={`Search ${m.label}`} value={search} placeholder={`Search ${m.label.toLowerCase()}…`} onChange={e => {
            setSearch(e.target.value);
            setPage(1);
          }} /></div><div className="d-flex gap-2">{['work-reports', 'social-metrics'].includes(module) && <select className="form-select filter-select" aria-label="Report period" value={period} onChange={e => {
            setPeriod(e.target.value);
            setPage(1);
          }}><option value="all">All reports</option><option value="daily">Today</option><option value="weekly">This week (7 days)</option><option value="monthly">This month</option></select>}{statusField && <select className="form-select filter-select" aria-label="Filter by status" value={status} onChange={e => {
            setStatus(e.target.value);
            setPage(1);
          }}><option value="">All statuses</option>{statusField.options.map(s => <option key={s} value={s}>{label(s)}</option>)}</select>}<button className="icon-btn" onClick={reload} aria-label="Refresh records"><Icon name="arrows-rotate" /></button></div></div>{error && <ErrorBox error={error} retry={reload} />} {!data && !error ? <Loading /> : data?.rows.length ? <><div className="table-responsive"><table className="table align-middle records-table"><thead><tr><th>{m.singular.toUpperCase()}</th>{m.fields.some(f => f.key === 'assignedTo') && <th>ASSIGNED TO</th>}{columns.map(f => <th key={f.key}>{f.label.toUpperCase()}</th>)}{module === 'invoices' && <th>PAYMENT</th>}{module === 'salaries' && <th>NET / PAYMENT</th>}<th><span className="visually-hidden">Actions</span></th></tr></thead><tbody>{data.rows.map(r => <tr key={r._id}><td><button className="record-title" onClick={() => open(r)}>{r.title}</button><small className="d-block text-muted">{r.code}</small></td>{m.fields.some(f => f.key === 'assignedTo') && <td><div className="d-flex gap-2 align-items-center"><Avatar name={r.assignedTo?.name} small /><span>{r.assignedTo?.name || 'Unassigned'}</span></div></td>}{columns.map(f => <td key={f.key}>{f.key === 'status' || f.key === 'priority' ? <Badge value={r.data[f.key]} /> : f.key === 'progress' ? <div className="progress-cell"><span>{r.data.progress || 0}%</span><div className="progress"><div className="progress-bar" style={{
                        width: `${r.data.progress || 0}%`
                      }} /></div></div> : f.type === 'date' ? day(r.data[f.key]) : ['amount', 'budget', 'basic'].includes(f.key) ? money(r.data[f.key]) : String(r.data[f.key] ?? '—')}</td>)}{module === 'invoices' && <td><Badge value={r.paymentStatus} /><small className="d-block text-muted">{money(r.balance)} due</small></td>}{module === 'salaries' && <td>{money(r.net)}<br /><Badge value={r.paidAt ? 'paid' : 'pending'} /></td>}<td><div className="row-actions"><button className="icon-btn" aria-label={`View ${r.title}`} onClick={() => open(r)}><Icon name="arrow-up-right-from-square" /></button>{write && <button className="icon-btn" aria-label={`Edit ${r.title}`} onClick={() => setForm(r)}><Icon name="pen" /></button>}{manager && <button className="icon-btn danger-hover" aria-label={`Archive ${r.title}`} onClick={() => setArchive(r)}><Icon name="box-archive" /></button>}</div></td></tr>)}</tbody></table></div><div className="pagination-row"><span>Showing {(page - 1) * 25 + 1}–{Math.min(page * 25, data.total)} of {data.total}</span><div><button className="btn btn-white btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chevron-left" /> Previous</button><span>{page} / {data.pages || 1}</span><button className="btn btn-white btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next <Icon name="chevron-right" /></button></div></div></> : !error && <Empty title={search || status ? 'No matching records' : `Your ${m.label.toLowerCase()} start here`} text={search || status ? 'Try a different search or status.' : `Keep your ${m.label.toLowerCase()} organized and your team in the loop.`} action={create && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" /> Create your first record</button>} />}</section>{form && <RecordForm key={form._id || 'new'} module={module} record={form._id ? form : null} onClose={() => setForm(null)} onSaved={saved} />} {archive && <Confirm title="Archive this record?" text={`“${archive.title}” will be removed from active records. Its history will be retained.`} onClose={() => setArchive(null)} onConfirm={async () => {
      await api(`/records/${module}/${archive._id}`, {
        method: 'DELETE'
      });
      reload();
      notify('Record archived.');
    }} />}{selected && <Detail key={selected._id} record={selected} module={module} onClose={() => setSelected(null)} onChanged={() => {
      reload();
      open(selected);
    }} />}</>;
}
function Detail({
  record,
  module,
  onClose,
  onChanged
}) {
  const m = modules[module],
    {
      canWrite,
      canManage,
      notify
    } = useApp(),
    [text, setText] = useState(''),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [pay, setPay] = useState(false),
    [amount, setAmount] = useState(''),
    [reference, setReference] = useState(''),
    [payDate, setPayDate] = useState(today());
  const write = canWrite(module),
    manager = canManage(module);
  async function action(fn, message) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      notify(message);
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return <Modal title={record.title} onClose={onClose} wide><div className="detail-meta"><span>{record.code}</span><span>Created {day(record.createdAt)}</span>{record.data.status && <Badge value={record.data.status} />}</div>{error && <ErrorBox error={error} />}<div className="detail-grid">{m.fields.filter(f => record.data[f.key] !== undefined && record.data[f.key] !== '').map(f => <div className={f.type === 'textarea' ? 'detail-full' : ''} key={f.key}><small>{f.label}</small><div>{f.key === 'assignedTo' ? record.assignedTo?.name || 'Unassigned' : f.type === 'date' ? day(record.data[f.key]) : f.type === 'url' ? <a href={record.data[f.key]} target="_blank" rel="noreferrer">Open link <Icon name="arrow-up-right-from-square" /></a> : f.type === 'relation' ? <span className="text-muted">Linked record · {String(record.data[f.key]).slice(-8)}</span> : String(record.data[f.key])}</div></div>)}</div>{module === 'projects' && <Milestones record={record} manager={manager} onChanged={onChanged} />} {module === 'invoices' && <section className="detail-section"><h3>Payments</h3><div className="finance-breakdown"><span>Total <strong>{money(record.data.amount)}</strong></span><span>Collected <strong>{money(record.paid)}</strong></span><span>Outstanding <strong>{money(record.balance)}</strong></span></div>{record.payments.map(p => <div className="payment-item" key={p._id}><span>{day(p.date)} · {p.reference}</span><strong>{money(p.amount)}</strong></div>)}{manager && record.balance > 0 && record.data.status !== 'cancelled' && <button className="btn btn-white mt-3" onClick={() => setPay(!pay)}><Icon name="plus" /> Record a payment</button>}{pay && <form className="row g-2 mt-2" onSubmit={e => {
        e.preventDefault();
        action(() => api(`/records/invoices/${record._id}/payments`, {
          method: 'POST',
          body: {
            amount: Number(amount),
            reference,
            date: payDate
          }
        }), 'Payment recorded.');
      }}><div className="col-md-4"><label className="form-label" htmlFor="payment-amount">Amount (INR)</label><input id="payment-amount" type="number" min="0.01" max={record.balance} step="0.01" className="form-control" value={amount} onChange={e => setAmount(e.target.value)} required /></div><div className="col-md-4"><label className="form-label" htmlFor="payment-ref">Reference</label><input id="payment-ref" className="form-control" value={reference} onChange={e => setReference(e.target.value)} required /></div><div className="col-md-4"><label className="form-label" htmlFor="payment-date">Date</label><input id="payment-date" type="date" className="form-control" value={payDate} onChange={e => setPayDate(e.target.value)} required /></div><div className="col-12"><button className="btn btn-primary" disabled={busy}>Save payment</button></div></form>}</section>}{module === 'salaries' && <section className="detail-section"><h3>Net salary: {money(record.net)}</h3>{record.paidAt ? <p><Badge value="paid" /> Disbursed on {day(record.paidAt)}</p> : manager && <button className="btn btn-primary" disabled={busy} onClick={() => action(() => api(`/records/salaries/${record._id}/disburse`, {
        method: 'POST'
      }), 'Salary marked as disbursed.')}>Mark as disbursed</button>}</section>}{module === 'performance' && <p className="performance-score">Overall score <strong>{record.score}/100</strong></p>}<section className="detail-section"><div className="d-flex justify-content-between align-items-center"><h3>{module === 'video-projects' ? 'Files & revision versions' : 'Attachments'}</h3>{write && <label className="btn btn-white btn-sm"><Icon name="paperclip" /> {busy ? 'Uploading…' : 'Upload file'}<input type="file" className="visually-hidden" accept="image/jpeg,image/png,application/pdf,video/mp4,video/webm" disabled={busy} onChange={e => {
            const file = e.target.files[0];
            if (!file) return;
            const body = new FormData();
            body.append('file', file);
            action(() => api(`/records/${module}/${record._id}/attachments`, {
              method: 'POST',
              body
            }), 'File uploaded.');
            e.target.value = '';
          }} /></label>}</div><small className="text-muted">JPEG, PNG, PDF, MP4 or WebM · up to 50 MB</small><div className="attachments">{record.attachments.length ? record.attachments.map(f => <button key={f._id} className="attachment" onClick={() => action(() => download(`/records/${module}/${record._id}/attachments/${f._id}`, f.name), 'Download ready.')}><Icon name={f.mime.startsWith('video') ? 'file-video' : 'file'} /><span>{f.name}<small>v{f.version} · {(f.size / 1024 / 1024).toFixed(2)} MB · {day(f.at)}</small></span><Icon name="download" /></button>) : <p className="text-muted mt-3">No attachments yet.</p>}</div></section><section className="detail-section"><h3>{module === 'video-projects' ? 'Revision notes & discussion' : 'Discussion & updates'}</h3>{record.comments.map(c => <div className="comment" key={c._id}><Avatar name={c.name} small /><div><strong>{c.name}</strong><small>{day(c.at)}</small><p>{c.text}</p></div></div>)}{write && <form className="comment-form" onSubmit={e => {
        e.preventDefault();
        action(async () => {
          await api(`/records/${module}/${record._id}/comments`, {
            method: 'POST',
            body: {
              text
            }
          });
          setText('');
        }, 'Update added.');
      }}><label className="visually-hidden" htmlFor="comment-text">Add an update</label><textarea id="comment-text" className="form-control" placeholder="Add a note or update for your team…" value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={5000} required /><button className="btn btn-primary mt-2" disabled={busy || !text.trim()}>Post update <Icon name="arrow-right" /></button></form>}</section></Modal>;
}
function Milestones({
  record,
  manager,
  onChanged
}) {
  const [title, setTitle] = useState(''),
    [deadline, setDeadline] = useState(''),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  async function run(fn) {
    setBusy(true);
    try {
      await fn();
      setTitle('');
      setDeadline('');
      onChanged();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return <section className="detail-section"><h3>Project milestones</h3>{error && <ErrorBox error={error} />}<div className="milestone-list">{(record.milestones || []).map(m => <label key={m._id}><input type="checkbox" className="form-check-input" checked={m.completed} disabled={!manager || busy} onChange={e => run(() => api('/records/projects/' + record._id + '/milestones/' + m._id, {
          method: 'PATCH',
          body: {
            completed: e.target.checked
          }
        }))} /><span style={{
          textDecoration: m.completed ? 'line-through' : 'none'
        }}>{m.title}</span><small>{day(m.deadline)}</small></label>)}{!record.milestones?.length && <p className="text-muted">No milestones yet.</p>}</div>{manager && <form className="row g-2 mt-2" onSubmit={e => {
      e.preventDefault();
      run(() => api('/records/projects/' + record._id + '/milestones', {
        method: 'POST',
        body: {
          title,
          ...(deadline ? {
            deadline
          } : {})
        }
      }));
    }}><div className="col-md-6"><input className="form-control" aria-label="Milestone title" placeholder="New milestone" value={title} maxLength={200} required onChange={e => setTitle(e.target.value)} /></div><div className="col-md-4"><input className="form-control" aria-label="Milestone deadline" type="date" value={deadline} onChange={e => setDeadline(e.target.value)} /></div><div className="col-md-2"><button className="btn btn-white w-100" disabled={busy}>Add</button></div></form>}</section>;
}
