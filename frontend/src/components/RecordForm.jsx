import WorkReportForm from './WorkReportForm.jsx';
import SocialMetricForm from './SocialMetricForm.jsx';
import { SocialPlatformIcon, formatSocialAccountName } from './SocialProfiles.jsx';
import { useEffect, useState } from 'react';
import { api, label } from '../api.js';
import { modules, videoEditorFields } from '../../../shared/modules.js';
import { useApp } from '../context.jsx';
import { Confirm, Modal, ErrorBox, UsernameInput } from './UI.jsx';
export default function RecordForm(props) {
  if (props.module === 'work-reports') return <WorkReportForm {...props} />;
  if (props.module === 'social-metrics') return <SocialMetricForm {...props} />;
  return <GenericRecordForm {...props} />;
}
function GenericRecordForm({
  module,
  record,
  onClose,
  onSaved,
  initialValues = {},
  selectedEmployee,
  onSubmitData,
  dialogTitle,
  confirmUpdate = Boolean(record)
}) {
  const m = modules[module],
    {
      canManage,
      canRead,
      user
    } = useApp(),
    manager = canManage(module);
  const candidateFields = record && !manager ? m.fields.filter(f => (['tasks', 'video-projects'].includes(module) ? module === 'video-projects' ? [...videoEditorFields, ...((record?.createdBy?._id || record?.createdBy) === user._id ? ['title', 'description', 'clientName', 'assignedDate'] : [])] : ['status', 'progress'] : m.fields.map(x => x.key).filter(k => !['assignedTo', 'client', 'project', 'account', 'page', 'team', 'escalatedTo', 'editorialNotes'].includes(k))).includes(f.key)) : m.fields.filter(f => manager || !['assignedTo', 'team', 'escalatedTo', 'editorialNotes'].includes(f.key));
  const baseFields = module === 'video-projects' && !manager ? candidateFields.filter(field => !['qualityRating', 'reviewComments'].includes(field.key)) : module === 'social-accounts' ? candidateFields.filter(field => field.key !== 'client' && (user.role === 'Super Admin' && !record || field.key !== 'assignedTo')) : module === 'video-logs' && !manager ? candidateFields.filter(field => field.key !== 'qualityRating') : candidateFields;
  const [form, setForm] = useState(() => Object.fromEntries(baseFields.map(f => [f.key, initialValues[f.key] ?? record?.data?.[f.key] ?? (f.key === 'assignedTo' && selectedEmployee ? selectedEmployee._id : f.type === 'socialchannels' ? {} : f.type === 'checkbox' ? false : f.type === 'multirelation' ? [] : f.type === 'select' ? f.options[0] : f.type === 'number' ? 0 : '')]))),
    [options, setOptions] = useState(selectedEmployee ? {assignedTo: [selectedEmployee]} : {}),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [pending, setPending] = useState(null);
  const fields = module === 'social-accounts' ? baseFields
    .filter(field => form.platform !== 'Facebook' || field.key !== 'username')
    .map(field => ({
      ...field,
      required: field.key !== 'description',
      ...(field.key === 'platform' ? {type: 'platform-picker'} : {}),
      ...(field.key === 'username' ? {type: 'handle'} : {}),
      ...(field.key === 'url' && form.platform === 'YouTube' ? {label: 'Channel URL'} : {}),
      ...(field.key === 'followers' ? {label: form.platform === 'YouTube' ? 'Subscribers' : 'Followers', step: 1} : {}),
      ...(field.key === 'assignedTo' ? {label: 'Select Employee', placeholder: 'Select employee', disabled: Boolean(selectedEmployee)} : {})
    })) : baseFields;
  useEffect(() => {
    let active = true;
    async function load() {
      const entries = await Promise.all(fields.filter(f => ['relation', 'multirelation'].includes(f.type)).map(async f => {
        if (f.key === 'assignedTo' && selectedEmployee) return [f.key, [selectedEmployee]];
        if (f.relation !== 'employees' && !canRead(f.relation)) return [f.key, []];
        const data = await api(f.relation === 'employees' ? '/employees/options' : `/records/${f.relation}?limit=100`);
        return [f.key, module === 'social-accounts' && f.key === 'assignedTo' ? data.filter(person => ['Media Person', 'Social Media Handler'].includes(person.role)) : Array.isArray(data) ? data : data.rows];
      }));
      if (active) setOptions(Object.fromEntries(entries));
    }
    load().catch(e => active && setError(e));
    return () => {
      active = false;
    };
  }, []);
  function changeField(field, value) {
    setForm(previous => {
      const next = {
        ...previous,
        [field.key]: value
      };
      if (module === 'video-logs' && field.key === 'videoProject' && value) {
        const project = (options.videoProject || []).find(row => row._id === value);
        if (project) {
          next.title = project.title;
          for (const key of ['clientName', 'videoType', 'platform', 'duration', 'rawVideoUrl', 'editedVideoUrl']) if (project.data[key]) next[key] = project.data[key];
          if (manager) next.assignedTo = project.assignedTo?._id || project.assignedTo || '';
        }
      }
      if (module === 'invoices' && ['subtotal', 'tax'].includes(field.key) && (Number(next.subtotal) || Number(next.tax))) next.amount = Number(next.subtotal || 0) + Number(next.tax || 0);
      if (module === 'tickets' && field.key === 'escalatedTo' && value) next.status = 'escalated';
      if (['account', 'page'].includes(field.key) && value && ['social-metrics', 'social-posts'].includes(module)) {
        const saved = (options[field.key] || []).find(option => option._id === value);
        if (saved) {
          next.platform = field.key === 'page' ? 'Facebook' : saved.data.platform;
          if (module === 'social-metrics') {
            next.title = saved.title;
            next.username = saved.data.username || '';
            next.url = saved.data.url || '';
            next.followers = saved.data.followers || 0;
          }
          if (manager && fields.some(field => field.key === 'assignedTo')) next.assignedTo = saved.assignedTo?._id || saved.data.assignedTo || '';
        }
      }
      return next;
    });
  }
  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const body = Object.fromEntries(fields.map(f => [f.key, f.type === 'number' ? Number(form[f.key] || 0) : f.type === 'handle' ? String(form[f.key] || '').replace(/^@+/, '') : form[f.key]]).filter(([key, v]) => v !== '' || (onSubmitData || module === 'social-accounts' && record) && key === 'description'));
    if (module === 'social-accounts' && confirmUpdate) {
      setPending(body);
      return;
    }
    setBusy(true);
    try {
      await save(body);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }
  async function save(body) {
    if (onSubmitData) await onSubmitData(body);
    else await api(`/records/${module}${record ? '/' + record._id : ''}`, {
      method: record ? 'PATCH' : 'POST',
      body
    });
    onSaved();
    onClose();
  }
  if (pending) return <Confirm title="Confirm social account updates"
    text={<>Save changes for <strong>{pending.title}</strong>?</>}
    tone="primary" cancelLabel="Back to edit" confirmLabel="Confirm and save"
    onClose={() => setPending(null)} onConfirm={() => save(pending)} />;
  return <Modal title={dialogTitle || `${record ? 'Edit' : 'New'} ${m.singular.toLowerCase()}`} onClose={onClose} wide><form onSubmit={submit}>{error && <ErrorBox error={error} />}<div className="row g-3">{fields.map(f => <div className={['textarea', 'socialchannels'].includes(f.type) ? 'col-12' : 'col-md-6'} key={f.key}><label htmlFor={'field-' + f.key} className="form-label">{f.label}{f.required && <span className="required"> *</span>}</label>{<FieldControl field={f} value={form[f.key]} options={options[f.key] || []} manager={manager} onChange={value => changeField(f, value)} />}</div>)}</div><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save ' + m.singular.toLowerCase()}</button></div></form></Modal>;
}
export function FieldControl({
  field: f,
  value,
  onChange,
  options = [],
  manager = false,
  prefix = 'field'
}) {
  const id = prefix + '-' + f.key;
  if (f.type === 'platform-picker') return <div className="social-platform-picker" role="radiogroup" aria-label={f.label}>{f.options.map(platform => <label className="social-platform-option" key={platform}><input className="visually-hidden" type="radio" name={id} value={platform} checked={value === platform} required={f.required} onChange={() => onChange(platform)} /><span className="social-platform-choice"><span className={'platform-badge platform-' + platform.toLowerCase()}><SocialPlatformIcon platform={platform} /></span><small>{platform}</small></span></label>)}</div>;
  if (f.type === 'handle') return <UsernameInput id={id} value={value} required={f.required} onChange={onChange} />;
  if (f.type === 'socialchannels') return <SocialChannelFields value={value || {}} onChange={onChange} prefix={id} />;
  if (f.type === 'checkbox') return <input id={id} type="checkbox" className="form-check-input" checked={Boolean(value)} onChange={event => onChange(event.target.checked)} />;
  if (f.type === 'textarea') return <textarea id={id} className="form-control" rows={3} value={value || ''} required={f.required} maxLength={10000} onChange={event => onChange(event.target.value)} />;
  if (['select', 'relation', 'multirelation'].includes(f.type)) return <select id={id} className="form-select" value={value ?? ''} disabled={f.disabled} multiple={f.type === 'multirelation'} required={f.required} onChange={event => onChange(f.type === 'multirelation' ? Array.from(event.target.selectedOptions, option => option.value) : event.target.value)}>{f.type !== 'multirelation' && <option value="">{f.placeholder || 'Select ' + f.label.toLowerCase()}</option>}{f.type === 'select' ? f.options.map(option => <option key={option} value={option} disabled={!manager && ['approved', 'published', 'delivered'].includes(option) && !f.allowSelfReported}>{label(option)}</option>) : options.map(row => <option key={row._id} value={row._id}>{row.name ? row.employeeCode + ' - ' + row.name : ['social-accounts', 'facebook-pages'].includes(f.relation) ? formatSocialAccountName(row.title) : row.title}</option>)}</select>;
  return <input id={id} className="form-control" type={f.type} value={value ?? ''} required={f.required} min={f.min} max={f.max} step={f.type === 'number' ? f.step ?? 'any' : undefined} maxLength={f.type === 'number' ? undefined : 300} onChange={event => onChange(event.target.value)} />;
}
export function SocialChannelFields({
  value = {},
  onChange,
  prefix = 'coverage',
  readOnly = false
}) {
  const brand = {
    Facebook: 'facebook',
    Instagram: 'instagram',
    X: 'x-twitter'
  };
  return <div className="coverage-grid">{['Facebook', 'Instagram', 'X'].map(platform => {
      const channel = value[platform],
        enabled = Boolean(channel);
      const update = (key, next) => onChange({
        ...value,
        [platform]: {
          ...channel,
          [key]: next
        }
      });
      return <section className="coverage-card" key={platform}><div className="d-flex gap-2 align-items-center mb-3"><i className={'fa-brands fa-' + brand[platform]} /><strong>{platform}</strong>{!readOnly && <input className="form-check-input ms-auto" type="checkbox" aria-label={'Include ' + platform + ' coverage'} checked={enabled} onChange={event => {
            const next = {
              ...value
            };
            if (event.target.checked) next[platform] = {
              username: '',
              likes: 0,
              comments: 0,
              shares: 0,
              reach: 0,
              ...(platform === 'X' ? {
                quotes: 0
              } : {})
            };else delete next[platform];
            onChange(next);
          }} />}</div>{enabled ? readOnly ? <><strong>{channel.username || 'Profile not recorded'}</strong>{channel.postUrl && <a className="d-block" href={channel.postUrl} target="_blank" rel="noopener noreferrer">Open post</a>}<div className="coverage-counts">{['likes', 'comments', 'shares', 'reach', ...(platform === 'X' ? ['quotes'] : [])].map(key => <span key={key}>{platform === 'X' && key === 'shares' ? 'Reposts' : platform === 'X' && key === 'reach' ? 'Views' : label(key)}<strong>{channel[key] || 0}</strong></span>)}</div>{channel.notes && <p>{channel.notes}</p>}</> : <div className="row g-2">{[['username', 'Account / @handle', 'text'], ['postUrl', 'Post / reel URL', 'url'], ['likes', 'Likes', 'number'], ['comments', 'Comments', 'number'], ['shares', platform === 'X' ? 'Reposts' : 'Shares', 'number'], ['reach', platform === 'X' ? 'Views' : 'Reach', 'number'], ...(platform === 'X' ? [['quotes', 'Quotes', 'number']] : []), ['notes', 'Notes', 'text']].map(([key, title, type]) => <div className={type === 'number' ? 'col-6' : 'col-12'} key={key}><label className="form-label" htmlFor={prefix + '-' + platform + '-' + key}>{title}</label><input id={prefix + '-' + platform + '-' + key} className="form-control" type={type} min={type === 'number' ? 0 : undefined} max={type === 'number' ? 1e12 : undefined} step={type === 'number' ? 1 : undefined} maxLength={type === 'number' ? undefined : key === 'notes' ? 1000 : 300} value={channel[key] ?? ''} onChange={event => {
              const val = type === 'number' ? Number(event.target.value) : event.target.value;
              const next = {
                ...channel,
                [key]: val
              };
              if (key === 'postUrl' && !val) delete next.postUrl;
              onChange({
                ...value,
                [platform]: next
              });
            }} /></div>)}</div> : <small className="text-muted">{readOnly ? 'No coverage recorded' : 'Enable to add coverage'}</small>}</section>;
    })}</div>;
}
