import { socialPlatforms, socialMetricFields, socialFieldsForPlatform, socialMetricStep } from '../../../shared/modules.js';
export { socialMetricFields, socialFieldsForPlatform } from '../../../shared/modules.js';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, today } from '../api.js';
import { Modal, Icon, ErrorBox, Loading } from './UI.jsx';
import { SocialPlatformIcon, formatSocialHandle, formatSocialAccountName } from './SocialProfiles.jsx';
const hiddenYouTubeEntryFields = new Set(['watchTimeHours', 'averageViewDurationSeconds', 'uniqueViewers', 'subscribersLost']);
export function socialEntryFields(platform) {
  return socialFieldsForPlatform(platform).filter(([field]) => !hiddenYouTubeEntryFields.has(field));
}
const key = account => account.kind + ':' + account._id;
export default function SocialMetricForm({
  record,
  onClose,
  onSaved,
  platformPreset = '',
  sourcePreset = ''
}) {
  const initial = record?.data.account ? 'account:' + record.data.account : record?.data.page ? 'page:' + record.data.page : record ? 'legacy' : sourcePreset;
  const [accounts, setAccounts] = useState([]),
    [account, setAccount] = useState(initial),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    entryDate: record?.data.entryDate || today(),
    description: record?.data.description || '',
    commentLinks: record?.data.commentLinks?.length ? record.data.commentLinks : [record?.data.commentUrl || ''],
    ...Object.fromEntries(socialMetricFields.map(([field]) => [field, record?.data[field] ?? (record?.data.comments && ['positiveComments','negativeComments'].includes(field) ? '' : 0)]))
  });
  useEffect(() => {
    let active = true;
    api('/records/social-metrics/accounts').then(accounts => {
      if (active) {
        setAccounts(accounts);
        const preset = accounts.find(item => item.kind + ':' + item._id === sourcePreset);
        if (preset && !record) setForm(previous => ({
          ...previous,
          followers: preset.followers || 0
        }));
      }
    }).catch(error => active && setError(error)).finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);
  const choices = accounts.filter(account => !platformPreset || record || account.platform === platformPreset);
  const selected = choices.find(item => key(item) === account);
  const historic = Boolean(record && account === initial && !selected);
  function select(value) {
    setAccount(value);
    const saved = accounts.find(item => key(item) === value);
    if (saved) setForm(previous => ({
      ...previous,
      followers: saved.followers || 0
    }));
  }
  async function submit(event) {
    event.preventDefault();
    if (busy || loading) return;
    if (!selected && !historic) {
      setError(new Error('Choose an assigned account.'));
      return;
    }
    setBusy(true);
    setError(null);
    const body = {
      entryDate: form.entryDate,
      description: form.description,
      commentLinks: form.commentLinks.map(link => link.trim()).filter(Boolean),
      ...Object.fromEntries(socialEntryFields(selected?.platform || record?.data.platform || platformPreset).map(([field]) => [field, Number(form[field] || 0)]))
    };
    if (form.positiveComments === '' && form.negativeComments === '') {delete body.positiveComments; delete body.negativeComments;}
    // Unchanged historical records preserve their snapshot even if an account is later archived.
    if (selected && (!record || account !== initial)) body[selected.kind] = selected._id;
    try {
      const saved = await api('/records/social-metrics' + (record ? '/' + record._id : ''), {
        method: record ? 'PATCH' : 'POST',
        body
      });
      onSaved(saved);
      onClose();
    } catch (error) {
      setError(error);
      setBusy(false);
    }
  }
  return <Modal title={record ? 'Edit Daily Social Data' : 'Add Daily Social Data'} wide onClose={onClose}><p className="text-muted">Select an assigned account and enter its daily results. Profile details are filled from the saved account.</p>{error && <ErrorBox error={error} />} {loading ? <Loading /> : <form onSubmit={submit}><div className="row g-3"><div className="col-md-8"><label className="form-label" htmlFor="metric-account">Account <span className="required">*</span></label><select id="metric-account" className="form-select" value={account} onChange={event => select(event.target.value)} required><option value="">Select Account</option>{historic && <option value={initial}>{formatSocialAccountName(record.title)} - historical account</option>}{socialPlatforms.map(platform => <optgroup key={platform} label={platform}>{choices.filter(account => account.platform === platform).map(account => <option key={key(account)} value={key(account)}>{formatSocialAccountName(account.title)}{formatSocialHandle(account.username) ? ' (' + formatSocialHandle(account.username) + ')' : ''}{account.assignedTo ? ' - ' + account.assignedTo.employeeCode : ''}</option>)}</optgroup>)}</select>{!choices.length && !historic && <div className="alert alert-info mt-3">No {platformPreset || ''} accounts are assigned. Ask your administrator to add the social account to your employee profile.</div>}</div><div className="col-md-4"><label className="form-label" htmlFor="metric-date">Entry date <span className="required">*</span></label><input id="metric-date" type="date" className="form-control" value={form.entryDate} required onChange={event => setForm({
            ...form,
            entryDate: event.target.value
          })} /></div>{(selected || historic) && <div className="col-12"><div className="metric-account-preview"><span className={'platform-badge platform-' + (selected?.platform || record.data.platform).toLowerCase()}><SocialPlatformIcon platform={selected?.platform || record.data.platform} /></span><div><strong>{selected?.title || record.title}</strong><small>{selected?.platform || record.data.platform}{selected?.assignedTo ? ' - ' + selected.assignedTo.employeeCode + ' - ' + selected.assignedTo.name : ''}</small>{(selected?.url || record?.data.url) && <a href={selected?.url || record.data.url} target="_blank" rel="noopener noreferrer">{formatSocialHandle(selected?.username || record?.data.username) || 'Open profile'} <Icon name="arrow-up-right-from-square" /></a>}</div></div></div>}{socialEntryFields(selected?.platform || record?.data.platform || platformPreset).map(([field, title]) => <div className="col-md-6" key={field}><label className="form-label" htmlFor={'metric-' + field}>{title} <span className="required" aria-hidden="true">*</span></label><input id={'metric-' + field} className="form-control" type="number" min="0" max="1000000000000" step={socialMetricStep(field)} value={form[field]} required onChange={event => setForm({
            ...form,
            [field]: event.target.value
          })} /></div>)}<CommentLinkFields prefix="metric" links={form.commentLinks} onChange={changeLinks => setForm(previous => ({...previous, commentLinks: changeLinks(previous.commentLinks)}))} /><div className="col-12">{record?.data.comments > 0 && record.data.positiveComments === undefined && record.data.negativeComments === undefined && <p className="text-muted">Existing comments: {record.data.comments} (not classified)</p>}<label className="form-label" htmlFor="metric-notes">Daily work notes</label><textarea id="metric-notes" className="form-control" rows={3} value={form.description} maxLength={10000} onChange={event => setForm({
            ...form,
            description: event.target.value
          })} /></div></div><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !selected && !historic}>{busy ? 'Saving...' : 'Save daily data'}</button></div></form>}</Modal>;
}

export function CommentLinkFields({ prefix, links, onChange }) {
  const [locked, setLocked] = useState([]);
  const inputs = useRef([]);
  const focusIndex = useRef(null);

  useEffect(() => {
    if (focusIndex.current === null) return;
    inputs.current[focusIndex.current]?.focus();
    focusIndex.current = null;
  }, [links.length, locked]);

  function addLink() {
    const last = links.length - 1;
    if (!links[last].trim()) {
      inputs.current[last]?.focus();
      return;
    }
    for (let index = 0; index < links.length; index++) {
      if (!inputs.current[index]?.reportValidity()) return;
    }
    setLocked(links.map(link => Boolean(link.trim())));
    focusIndex.current = links.length;
    onChange(previous => [...previous, '']);
  }

  function editLink(index) {
    focusIndex.current = index;
    setLocked(previous => previous.map((value, i) => i === index ? false : value));
  }

  function removeLink(index) {
    setLocked(previous => previous.filter((_, i) => i !== index));
    onChange(previous => previous.filter((_, i) => i !== index));
  }

  return <fieldset className="col-12">
    <legend className="form-label fs-6">Comment Link <span className="required" aria-hidden="true">*</span></legend>
    {links.map((link, index) => <div className="input-group mb-2" key={index}>
      <input ref={element => { inputs.current[index] = element; }}
        id={prefix + '-comment-link-' + index} aria-label={'Comment link ' + (index + 1)}
        type="url" className="form-control" required={index === 0} readOnly={Boolean(locked[index])}
        maxLength={2048} pattern="[Hh][Tt][Tt][Pp][Ss]?://.+" placeholder="https://..." value={link}
        onChange={event => {
          const value = event.target.value;
          onChange(previous => previous.map((url, i) => i === index ? value : url));
        }} />
      {locked[index] ? <button type="button" className="btn btn-white" title="Edit link"
        aria-label={'Edit comment link ' + (index + 1)} onClick={() => editLink(index)}><Icon name="xmark" /></button>
        : links.length > 1 && <button type="button" className="btn btn-white"
          aria-label={'Remove comment link ' + (index + 1)} onClick={() => removeLink(index)}><Icon name="trash" /></button>}
    </div>)}
    <button type="button" className="btn btn-white btn-sm" onClick={addLink}>
      <Icon name="plus" /> Add link
    </button>
  </fieldset>;
}
