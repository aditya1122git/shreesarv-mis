import { useEffect, useState } from 'react';
import { api, label } from '../api.js';
import { modules } from '../../../shared/modules.js';
import { useApp } from '../context.jsx';
import { Modal, ErrorBox } from './UI.jsx';
export default function RecordForm({
  module,
  record,
  onClose,
  onSaved
}) {
  const m = modules[module],
    {
      canManage,
      canRead
    } = useApp(),
    manager = canManage(module);
  const fields = record && !manager ? m.fields.filter(f => (['tasks', 'video-projects'].includes(module) ? ['status', 'progress', 'deliveryUrl'] : m.fields.map(x => x.key).filter(k => !['assignedTo', 'client', 'project', 'account', 'page'].includes(k))).includes(f.key)) : m.fields.filter(f => manager || f.key !== 'assignedTo');
  const [form, setForm] = useState(() => Object.fromEntries(fields.map(f => [f.key, record?.data?.[f.key] ?? (f.type === 'select' ? f.options[0] : f.type === 'number' ? 0 : '')]))),
    [options, setOptions] = useState({}),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      const entries = await Promise.all(fields.filter(f => f.type === 'relation').map(async f => {
        if (f.relation !== 'employees' && !canRead(f.relation)) return [f.key, []];
        const data = await api(f.relation === 'employees' ? '/employees/options' : `/records/${f.relation}?limit=100`);
        return [f.key, Array.isArray(data) ? data : data.rows];
      }));
      if (active) setOptions(Object.fromEntries(entries));
    }
    load().catch(e => active && setError(e));
    return () => {
      active = false;
    };
  }, []);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = Object.fromEntries(fields.map(f => [f.key, f.type === 'number' ? Number(form[f.key] || 0) : form[f.key]]).filter(([, v]) => v !== ''));
    try {
      await api(`/records/${module}${record ? '/' + record._id : ''}`, {
        method: record ? 'PATCH' : 'POST',
        body
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }
  return <Modal title={`${record ? 'Edit' : 'New'} ${m.singular.toLowerCase()}`} onClose={onClose} wide><form onSubmit={submit}>{error && <ErrorBox error={error} />}<div className="row g-3">{fields.map(f => <div className={f.type === 'textarea' ? 'col-12' : 'col-md-6'} key={f.key}><label htmlFor={'field-' + f.key} className="form-label">{f.label}{f.required && <span className="required"> *</span>}</label>{f.type === 'textarea' ? <textarea id={'field-' + f.key} className="form-control" rows={3} value={form[f.key]} onChange={e => setForm({
            ...form,
            [f.key]: e.target.value
          })} /> : ['select', 'relation'].includes(f.type) ? <select id={'field-' + f.key} className="form-select" value={form[f.key]} required={f.required} onChange={e => setForm({
            ...form,
            [f.key]: e.target.value
          })}>{!f.required && <option value="">Select {f.label.toLowerCase()}</option>}{f.type === 'select' ? f.options.map(v => <option key={v} value={v} disabled={!manager && ['approved', 'published'].includes(v)}>{label(v)}</option>) : (options[f.key] || []).map(o => <option key={o._id} value={o._id}>{o.name ? `${o.employeeCode} · ${o.name}` : o.title}</option>)}</select> : <input id={'field-' + f.key} className="form-control" type={f.type} value={form[f.key]} required={f.required} min={f.min} max={f.max} step={f.type === 'number' ? 'any' : undefined} maxLength={f.type === 'number' ? undefined : 300} onChange={e => setForm({
            ...form,
            [f.key]: e.target.value
          })} />}</div>)}</div><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save ' + m.singular.toLowerCase()}</button></div></form></Modal>;
}
