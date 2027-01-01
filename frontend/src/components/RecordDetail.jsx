import { SocialChannelFields } from './RecordForm.jsx';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { modules, socialFieldsForPlatform } from '../../../shared/modules.js';
import { api, download, money, label, day, today } from '../api.js';
import { useApp } from '../context.jsx';
import { Modal, Icon, Badge, Avatar, ErrorBox } from './UI.jsx';
import ModuleInsights from './ModuleInsights.jsx';
export default function RecordDetail({
  record,
  module,
  onClose,
  onChanged
}) {
  const m = modules[module],
    {
      canRead,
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
    [payDate, setPayDate] = useState(today()),
    [fileCategory, setFileCategory] = useState('attachment'),
    [revisionStatus, setRevisionStatus] = useState('submitted'),
    [revisionNotes, setRevisionNotes] = useState(''),
    [paymentMethod, setPaymentMethod] = useState('bank_transfer');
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
  return <Modal title={record.title} onClose={onClose} wide><div className="d-flex gap-2 mb-3"><button className="btn btn-white btn-sm" disabled={busy} onClick={() => action(() => download(`/records/${module}/export/pdf?recordId=${record._id}`, record.code + '.pdf'), 'PDF ready.')}><Icon name="file-pdf" /> {module === 'salaries' ? 'Salary slip PDF' : 'Record PDF'}</button><button className="btn btn-white btn-sm" disabled={busy} onClick={() => action(() => download(`/records/${module}/export/excel?recordId=${record._id}`, record.code + '.xlsx'), 'Excel ready.')}>Excel</button></div>{module === 'facebook-pages' && canWrite('social-metrics') && <Link className="btn btn-primary btn-sm mb-3" to={'/modules/social-metrics?source=page:' + record._id} onClick={onClose}>Add daily Page data</Link>}<div className="detail-meta"><span>{record.code}</span><span>Created {day(record.createdAt)}</span>{record.data.status && <Badge value={record.data.status} />}</div>{error && <ErrorBox error={error} />}<div className="detail-grid">{m.fields.filter(f => !(module === 'social-metrics' && f.type === 'number' && f.key !== 'comments' && !socialFieldsForPlatform(record.data.platform).some(([key]) => key === f.key)) && record.data[f.key] !== undefined && record.data[f.key] !== '').map(f => <div className={['textarea', 'socialchannels'].includes(f.type) ? 'detail-full' : ''} key={f.key}><small>{module === 'social-metrics' ? socialFieldsForPlatform(record.data.platform).find(([key]) => key === f.key)?.[1] || (f.key === 'comments' ? 'Total comments' : f.label) : f.label}</small><div>{f.type === 'socialchannels' ? <SocialChannelFields value={record.data[f.key]} readOnly /> : f.key === 'assignedTo' ? record.assignedTo?.name || 'Unassigned' : f.type === 'date' ? day(record.data[f.key]) : f.type === 'url-list' ? <ul className="mb-0">{record.data[f.key].map((url, index) => <li key={index}><a href={url} target="_blank" rel="noopener noreferrer">{f.label.replace(/s$/, '')} {index + 1} <Icon name="arrow-up-right-from-square" /></a></li>)}</ul> : f.type === 'url' ? <a href={record.data[f.key]} target="_blank" rel="noreferrer">Open link <Icon name="arrow-up-right-from-square" /></a> : ['relation', 'multirelation'].includes(f.type) && record.links?.[f.key]?.length ? record.links[f.key].map(link => link.name || link.title).join(', ') : ['relation', 'multirelation'].includes(f.type) ? <span className="text-muted">Linked record · {String(record.data[f.key]).slice(-8)}</span> : String(record.data[f.key])}</div></div>)}</div>{module === 'facebook-pages' && canRead('social-metrics') && <ModuleInsights module="social-metrics" query={'pageId=' + record._id} refresh={record.updatedAt} />} {record.related?.map(group => <section className="detail-section" key={group.module}><h3>{modules[group.module].label}</h3><div className="linked-records">{group.rows.map(row => <Link key={row._id} to={'/modules/' + group.module + '?record=' + row._id} onClick={onClose}><span>{row.title}</span><small>{row.code}</small></Link>)}{!group.rows.length && <p className="text-muted">No linked records yet.</p>}</div></section>)}{module === 'projects' && <Milestones record={record} manager={manager} onChanged={onChanged} />} {module === 'invoices' && <section className="detail-section"><h3>Payments</h3><div className="finance-breakdown"><span>Total <strong>{money(record.data.amount)}</strong></span><span>Collected <strong>{money(record.paid)}</strong></span><span>Outstanding <strong>{money(record.balance)}</strong></span></div>{record.payments.map(p => <div className="payment-item" key={p._id}><span>{day(p.date)}{p.method ? ' - ' + label(p.method) : ''} · {p.reference}</span><strong>{money(p.amount)}</strong></div>)}{manager && record.balance > 0 && record.data.status !== 'cancelled' && <button className="btn btn-white mt-3" onClick={() => setPay(!pay)}><Icon name="plus" /> Record a payment</button>}{pay && <form className="row g-2 mt-2" onSubmit={e => {
        e.preventDefault();
        action(() => api(`/records/invoices/${record._id}/payments`, {
          method: 'POST',
          body: {
            amount: Number(amount),
            reference,
            method: paymentMethod,
            date: payDate
          }
        }), 'Payment recorded.');
      }}><div className="col-md-4"><label className="form-label" htmlFor="payment-amount">Amount (INR)<span className="required" aria-hidden="true"> *</span></label><input id="payment-amount" type="number" min="0.01" max={record.balance} step="0.01" className="form-control" value={amount} onChange={e => setAmount(e.target.value)} required /></div><div className="col-md-4"><label className="form-label" htmlFor="payment-ref">Reference<span className="required" aria-hidden="true"> *</span></label><input id="payment-ref" className="form-control" value={reference} onChange={e => setReference(e.target.value)} required /></div><div className="col-md-4"><label className="form-label" htmlFor="payment-date">Date<span className="required" aria-hidden="true"> *</span></label><input id="payment-date" type="date" className="form-control" value={payDate} onChange={e => setPayDate(e.target.value)} required /></div><div className="col-md-6"><label className="form-label" htmlFor="payment-method">Payment method</label><select id="payment-method" className="form-select" value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}>{['bank_transfer', 'cash', 'upi', 'card', 'cheque', 'other'].map(method => <option value={method} key={method}>{label(method)}</option>)}</select></div><div className="col-12"><button className="btn btn-primary" disabled={busy}>Save payment</button></div></form>}</section>}{module === 'salaries' && <section className="detail-section"><h3>Net salary: {money(record.net)}</h3>{record.paidAt ? <p><Badge value="paid" /> Disbursed on {day(record.paidAt)}</p> : manager && <button className="btn btn-primary" disabled={busy} onClick={() => action(() => api(`/records/salaries/${record._id}/disburse`, {
        method: 'POST'
      }), 'Salary marked as disbursed.')}>Mark as disbursed</button>}</section>}{module === 'performance' && <p className="performance-score">Overall score <strong>{record.score}/100</strong></p>}<section className="detail-section"><div className="d-flex justify-content-between align-items-center"><h3>{module === 'video-projects' ? 'Files & revision versions' : 'Attachments'}</h3>{write && <label className="btn btn-white btn-sm"><Icon name="paperclip" /> {busy ? 'Uploading…' : 'Upload file'}<input type="file" className="visually-hidden" accept="image/jpeg,image/png,application/pdf,video/mp4,video/webm" disabled={busy} onChange={e => {
            const file = e.target.files[0];
            if (!file) return;
            const body = new FormData();
            body.append('file', file);
            body.append('category', fileCategory);
            action(() => api(`/records/${module}/${record._id}/attachments`, {
              method: 'POST',
              body
            }), 'File uploaded.');
            e.target.value = '';
          }} /></label>}</div>{module === 'video-projects' && <select className="form-select mb-3" aria-label="Upload video file category" value={fileCategory} onChange={event => setFileCategory(event.target.value)}>{['attachment', 'raw', 'edited', 'final'].map(category => <option key={category} value={category}>{label(category)} file</option>)}</select>}<small className="text-muted">JPEG, PNG, PDF, MP4 or WebM · up to 50 MB</small><div className="attachments">{record.attachments.length ? record.attachments.map(f => <button key={f._id} className="attachment" onClick={() => action(() => download(`/records/${module}/${record._id}/attachments/${f._id}`, f.name), 'Download ready.')}><Icon name={f.mime.startsWith('video') ? 'file-video' : 'file'} /><span>{f.name}<small>{f.category && f.category !== 'attachment' ? label(f.category) + ' - ' : ''}v{f.version} · {(f.size / 1024 / 1024).toFixed(2)} MB · {day(f.at)}</small></span><Icon name="download" /></button>) : <p className="text-muted mt-3">No attachments yet.</p>}</div></section><section className="detail-section">{module === 'video-projects' && <><h3>Revision & delivery decisions</h3>{record.revisions?.map(revision => <div className="payment-item" key={revision._id}><div><strong>{revision.name}</strong><p>{revision.notes}</p><small>{day(revision.at)}</small></div><Badge value={revision.status} /></div>)}{write && <form onSubmit={event => {
          event.preventDefault();
          action(async () => {
            await api('/records/video-projects/' + record._id + '/revisions', {
              method: 'POST',
              body: {
                notes: revisionNotes,
                status: revisionStatus
              }
            });
            setRevisionNotes('');
          }, 'Revision recorded.');
        }}><label className="form-label" htmlFor="revision-notes">Revision / delivery notes<span className="required" aria-hidden="true"> *</span></label><textarea id="revision-notes" className="form-control" value={revisionNotes} onChange={event => setRevisionNotes(event.target.value)} minLength={3} maxLength={5000} required /><select className="form-select mt-2" aria-label="Revision decision" value={revisionStatus} onChange={event => setRevisionStatus(event.target.value)}>{(manager ? ['submitted', 'revision_required', 'approved', 'delivered'] : ['submitted']).map(status => <option key={status}>{status}</option>)}</select><button className="btn btn-primary mt-2" disabled={busy}>Save revision</button></form>}</>}<h3>{module === 'video-projects' ? 'Revision notes & discussion' : 'Discussion & updates'}</h3>{record.comments.map(c => <div className="comment" key={c._id}><Avatar name={c.name} small /><div><strong>{c.name}</strong><small>{day(c.at)}</small><p>{c.text}</p></div></div>)}{write && <form className="comment-form" onSubmit={e => {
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
      }}><label className="visually-hidden" htmlFor="comment-text">Add an update<span className="required" aria-hidden="true"> *</span></label><textarea id="comment-text" className="form-control" placeholder="Add a note or update for your team…" value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={5000} required /><button className="btn btn-primary mt-2" disabled={busy || !text.trim()}>Post update <Icon name="arrow-right" /></button></form>}<h3 className="mt-4">Record activity history</h3>{record.history?.map(event => <div className="payment-item" key={event._id}><span><strong>{event.name}</strong> {event.action}</span><small>{day(event.createdAt)}</small></div>)}</section></Modal>;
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
