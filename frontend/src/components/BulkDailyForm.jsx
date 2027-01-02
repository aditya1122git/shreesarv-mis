import { useEffect, useState } from 'react';
import { api, today } from '../api.js';
import { modules, socialCommentLinkFields, shortNoteLimit } from '../../../shared/modules.js';
import { useApp } from '../context.jsx';
import { Modal, ErrorBox, Loading, Icon } from './UI.jsx';
import { CommentLinkFields, SocialLinkFields, commentLinkValues, socialEntryFields } from './SocialMetricForm.jsx';
import { formatSocialAccountName } from './SocialProfiles.jsx';
import { FieldControl } from './RecordForm.jsx';
import { socialMetricFields, socialMetricStep } from '../../../shared/modules.js';
export default function BulkDailyForm({
  module,
  onClose,
  onSaved,
  pagesOnly = false
}) {
  const {
      user,
      canManage
    } = useApp(),
    manager = canManage(module),
    social = module === 'social-metrics';
  const [date, setDate] = useState(today()),
    [accounts, setAccounts] = useState([]),
    [projects, setProjects] = useState([]),
    [employees, setEmployees] = useState([]),
    [rows, setRows] = useState([]),
    [error, setError] = useState(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const fields = social ? [] : modules['video-logs'].fields.filter(field => field.key !== 'entryDate' && (manager || !['assignedTo', 'qualityRating'].includes(field.key))).map(field => field.key === 'assignedTo' ? {
    ...field,
    required: true
  } : field);
  const blank = () => social ? {
    source: '',
    postLinks: [''],
    ...Object.fromEntries(socialCommentLinkFields.map(([field]) => [field, ['']])),
    description: '',
    ...Object.fromEntries(socialMetricFields.map(([key]) => [key, 0]))
  } : Object.fromEntries(fields.map(field => [field.key, field.type === 'number' ? 0 : field.type === 'select' ? field.options[0] : field.key === 'assignedTo' && !manager ? user._id : '']));
  useEffect(() => {
    let active = true;
    async function load() {
      if (social) {
        const options = await api('/records/social-metrics/accounts');
        if (active) setAccounts(options.filter(row => !pagesOnly || row.kind === 'page'));
      } else {
        const first = await api('/records/video-projects?limit=100');
        let all = first.rows;
        for (let page = 2; page <= first.pages; page++) all = all.concat((await api('/records/video-projects?limit=100&page=' + page)).rows);
        const people = manager ? await api('/employees/options') : [];
        if (active) {
          setProjects(all);
          setEmployees(people.filter(row => row.role === 'Video Editor' || row._id === user._id));
        }
      }
      if (active) setRows([blank()]);
    }
    load().catch(error => active && setError(error)).finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);
  function change(index, key, value) {
    setRows(previous => previous.map((row, i) => {
      if (i !== index) return row;
      const next = {
        ...row,
        [key]: typeof value === 'function' ? value(row[key]) : value
      };
      if (social && key === 'source') {
        const saved = accounts.find(account => account.kind + ':' + account._id === value);
        if (saved) next.followers = saved.followers || 0;
      }
      if (!social && key === 'videoProject' && value) {
        const project = projects.find(item => item._id === value);
        if (project) {
          next.title = project.title;
          for (const field of ['clientName', 'videoType', 'platform', 'duration', 'rawVideoUrl', 'editedVideoUrl']) if (project.data[field]) next[field] = project.data[field];
          if (manager) next.assignedTo = project.assignedTo?._id || project.assignedTo || '';
        }
      }
      return next;
    }));
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const entries = rows.map(row => {
        if (social) {
          const selected = accounts.find(account => account.kind + ':' + account._id === row.source);
          if (!selected) throw Error('Select an assigned account in every row.');
          const links = commentLinkValues(row);
          if (!Object.values(links).some(items => items.length)) throw Error('Add at least one positive or negative comment link in every row.');
          return {
            [selected.kind]: selected._id,
            description: row.description,
            postLinks: row.postLinks.map(link => link.trim()).filter(Boolean),
            ...links,
            ...Object.fromEntries(socialEntryFields(selected.platform).map(([key]) => [key, Number(row[key] || 0)]))
          };
        }
        return Object.fromEntries(fields.map(field => [field.key, field.type === 'number' ? Number(row[field.key] || 0) : row[field.key]]).filter(([, value]) => value !== ''));
      });
      const saved = await api('/records/' + module + '/bulk', {
        method: 'POST',
        body: {
          entryDate: date,
          entries
        }
      });
      onSaved(saved);
      onClose();
    } catch (error) {
      setError(error);
      setBusy(false);
    }
  }
  return <Modal title={social ? 'Add daily data for multiple accounts / Pages' : 'Add multiple daily editor logs'} wide onClose={() => {
    if (!busy) onClose();
  }}>{error && <ErrorBox error={error} />} {loading ? <Loading /> : <form onSubmit={submit}><fieldset disabled={busy}><p className="text-muted">Up to 50 rows per batch. Every row is validated before the batch is saved.</p><div className="row g-3 mb-3"><div className="col-md-6"><label className="form-label" htmlFor="bulk-date">Date for all rows<span className="required" aria-hidden="true"> *</span></label><input id="bulk-date" className="form-control" type="date" value={date} required onChange={event => setDate(event.target.value)} /></div>{social && <div className="col-md-6 d-flex align-items-end"><button type="button" className="btn btn-white" disabled={!accounts.length} onClick={() => setRows(accounts.slice(0, 50).map(account => ({
              ...blank(),
              source: account.kind + ':' + account._id,
              followers: account.followers || 0
            })))}>Fill {Math.min(accounts.length, 50)} assigned accounts / Pages</button></div>}</div>{rows.map((row, index) => {
          const selected = social ? accounts.find(account => account.kind + ':' + account._id === row.source) : null;
          return <section className="bulk-entry-card" key={index}><div className="d-flex justify-content-between align-items-center mb-3"><h3>Entry {index + 1}</h3><button type="button" className="icon-btn" aria-label={'Remove entry ' + (index + 1)} disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, i) => i !== index))}><Icon name="trash" /></button></div><div className="row g-3">{social ? <><div className="col-12"><label className="form-label" htmlFor={'bulk-account-' + index}>Account / Page<span className="required" aria-hidden="true"> *</span></label><select id={'bulk-account-' + index} className="form-select" value={row.source} required onChange={event => change(index, 'source', event.target.value)}><option value="">Select Account</option>{accounts.map(account => <option key={account.kind + account._id} value={account.kind + ':' + account._id}>{account.platform} - {formatSocialAccountName(account.title)} {account.assignedTo?.employeeCode}</option>)}</select></div>{socialEntryFields(selected?.platform).map(([key, title]) => <div className="col-md-4" key={key}><label className="form-label" htmlFor={'bulk-' + index + '-' + key}>{title} <span className="required" aria-hidden="true">*</span></label><input id={'bulk-' + index + '-' + key} className="form-control" type="number" min="0" max="1000000000000" step={socialMetricStep(key)} value={row[key]} required onChange={event => change(index, key, event.target.value)} /></div>)}<SocialLinkFields prefix={'bulk-' + index} kind="Post" links={row.postLinks} onChange={changeLinks => change(index, 'postLinks', changeLinks)} />
    <CommentLinkFields prefix={'bulk-' + index} values={row} onChange={(field, changeLinks) => change(index, field, changeLinks)} /><div className="col-12"><label className="form-label" htmlFor={'bulk-notes-' + index}>Daily notes</label><textarea id={'bulk-notes-' + index} className="form-control short-note-field" rows={3} maxLength={shortNoteLimit} value={row.description} onChange={event => change(index, 'description', event.target.value)} /></div></> : fields.map(field => <div key={field.key} className={field.type === 'textarea' ? 'col-12' : 'col-md-6'}><label className="form-label" htmlFor={'bulk-' + index + '-' + field.key}>{field.label}{field.required ? ' *' : ''}</label><FieldControl field={field} prefix={'bulk-' + index} manager={manager} value={row[field.key]} options={field.key === 'assignedTo' ? employees : field.key === 'videoProject' ? projects : []} onChange={value => change(index, field.key, value)} /></div>)}</div></section>;
        })}<div className="dialog-actions"><button type="button" className="btn btn-white" disabled={rows.length >= 50} onClick={() => setRows([...rows, blank()])}>Add row</button><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Save ' + rows.length + ' entries'}</button></div></fieldset></form>}</Modal>;
}
