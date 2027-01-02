import { socialMetricFields, socialFieldsForPlatform, socialMetricStep, socialCommentLinkFields, socialCommentLinkGroups, shortNoteLimit } from '../../../shared/modules.js';
export { socialMetricFields, socialFieldsForPlatform } from '../../../shared/modules.js';
import { useEffect, useRef, useState } from 'react';
import { api, today } from '../api.js';
import { Modal, Icon, ErrorBox, Loading } from './UI.jsx';
import { AccountDropdown, PlatformDropdown, SocialPlatformIcon, accountKey, formatSocialHandle } from './SocialProfiles.jsx';
const hiddenYouTubeEntryFields = new Set(['watchTimeHours', 'averageViewDurationSeconds', 'uniqueViewers', 'subscribersLost']);
export function socialEntryFields(platform) {
  return socialFieldsForPlatform(platform).filter(([field]) => !hiddenYouTubeEntryFields.has(field));
}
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
    [platform, setPlatform] = useState(record?.data.platform || platformPreset),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [pendingUpdate, setPendingUpdate] = useState(null);
  const [form, setForm] = useState({
    entryDate: record?.data.entryDate || today(),
    description: record?.data.description || '',
    postLinks: record?.data.postLinks?.length ? record.data.postLinks : [''],
    ...Object.fromEntries(socialCommentLinkFields.map(([field]) => [field, record?.data[field]?.length ? record.data[field] : ['']])),
    ...Object.fromEntries(socialMetricFields.map(([field]) => [field, record?.data[field] ?? (record?.data.comments && ['positiveComments','negativeComments'].includes(field) ? '' : 0)]))
  });
  useEffect(() => {
    let active = true;
    api('/records/social-metrics/accounts').then(accounts => {
      if (active) {
        setAccounts(accounts);
        const preset = accounts.find(item => accountKey(item) === sourcePreset);
        if (preset && !record) {
          setPlatform(preset.platform);
          setForm(previous => ({...previous, followers: preset.followers || 0}));
        }
      }
    }).catch(error => active && setError(error)).finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);
  const existingCommentGroups = record ? socialCommentLinkGroups(record.data) : [];
  const legacyCommentLinks = existingCommentGroups.at(-1)?.links || [];
  const requireCommentLink = !record || (!legacyCommentLinks.length && existingCommentGroups.some(group => group.links.length));
  const choices = accounts.filter(item => !platform || item.platform === platform);
  const selected = choices.find(item => accountKey(item) === account);
  const historic = Boolean(record && account === initial && !selected);
  const historicalAccount = historic ? {value: initial, platform: record.data.platform, name: record.title} : null;
  const entryPlatform = selected?.platform || (historic ? record.data.platform : platform);
  function selectPlatform(value) {
    if (value && value !== entryPlatform) setAccount('');
    setPlatform(value);
  }
  function select(value) {
    setAccount(value);
    const saved = accounts.find(item => accountKey(item) === value);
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
    setError(null);
    const body = {
      entryDate: form.entryDate,
      ...commentLinkValues(form),
      ...Object.fromEntries(socialEntryFields(entryPlatform).map(([field]) => [field, Number(form[field] || 0)]))
    };
    if (requireCommentLink && !socialCommentLinkFields.some(([field]) => body[field].length)) {
      setError(new Error('Add at least one positive or negative comment link.'));
      return;
    }
    const postLinks = form.postLinks.map(link => link.trim()).filter(Boolean);
    if (!record || postLinks.length) body.postLinks = postLinks;
    if (!record || form.description !== (record.data.description || '')) body.description = form.description;
    if (form.positiveComments === '' && form.negativeComments === '') {delete body.positiveComments; delete body.negativeComments;}
    // Unchanged historical records preserve their snapshot even if an account is later archived.
    if (selected && (!record || account !== initial)) body[selected.kind] = selected._id;
    if (record) {
      setPendingUpdate(body);
      return;
    }
    await save(body);
  }
  async function save(body) {
    if (busy) return;
    setBusy(true);
    setError(null);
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
  if (pendingUpdate) {
    function back() {
      if (busy) return;
      setError(null);
      setPendingUpdate(null);
    }
    return <Modal key="confirm-update" title="Confirm daily social data update" onClose={back}>
      <p>Save changes for <strong>{selected?.title || record.title}</strong>?</p>
      {error && <ErrorBox error={error} />}
      <div className="dialog-actions">
        <button type="button" className="btn btn-light" disabled={busy} onClick={back}>Back to edit</button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => save(pendingUpdate)}>
          {busy ? 'Saving...' : 'Confirm'}
        </button>
      </div>
    </Modal>;
  }
  return <Modal key="data-form" title={record ? 'Edit Daily Social Data' : 'Add Daily Social Data'} wide onClose={onClose}><p className="text-muted">Select an assigned account and enter its daily results. Profile details are filled from the saved account.</p>{error && <ErrorBox error={error} />} {loading ? <Loading /> : <form onSubmit={submit}><div className="row g-3"><div className="col-5 col-md-3"><span className="form-label d-block">Platform</span>
    <PlatformDropdown value={platform} onChange={selectPlatform} />
  </div><div className="col-7 col-md-5"><span className="form-label d-block">Account <span className="required" aria-hidden="true">*</span></span>
    <AccountDropdown accounts={choices} value={account} onChange={select} placeholder="Select Account" historicalAccount={historicalAccount} />
    {!choices.length && !historic && <small className="d-block text-muted mt-2">No {platform || 'social'} accounts available.</small>}
  </div><div className="col-md-4"><label className="form-label" htmlFor="metric-date">Entry date <span className="required">*</span></label><input id="metric-date" type="date" className="form-control" value={form.entryDate} required onChange={event => setForm({
            ...form,
            entryDate: event.target.value
          })} /></div>{(selected || historic) && <div className="col-12"><div className="metric-account-preview"><span className={'platform-badge platform-' + (selected?.platform || record.data.platform).toLowerCase()}><SocialPlatformIcon platform={selected?.platform || record.data.platform} /></span><div><strong>{selected?.title || record.title}</strong><small>{selected?.platform || record.data.platform}{selected?.assignedTo ? ' - ' + selected.assignedTo.employeeCode + ' - ' + selected.assignedTo.name : ''}</small>{(selected?.url || record?.data.url) && <a href={selected?.url || record.data.url} target="_blank" rel="noopener noreferrer">{formatSocialHandle(selected?.username || record?.data.username) || 'Open profile'} <Icon name="arrow-up-right-from-square" /></a>}</div></div></div>}{socialEntryFields(entryPlatform).map(([field, title]) => <div className="col-md-6" key={field}><label className="form-label" htmlFor={'metric-' + field}>{title} <span className="required" aria-hidden="true">*</span></label><input id={'metric-' + field} className="form-control" type="number" min="0" max="1000000000000" step={socialMetricStep(field)} value={form[field]} required onChange={event => setForm({
            ...form,
            [field]: event.target.value
          })} /></div>)}<SocialLinkFields prefix="metric" kind="Post" links={form.postLinks}
    required={!record || Boolean(record.data.postLinks?.length)}
    onChange={changeLinks => setForm(previous => ({...previous, postLinks: changeLinks(previous.postLinks)}))} />
    <CommentLinkFields prefix="metric" values={form} required={requireCommentLink} legacyCount={legacyCommentLinks.length}
      onChange={(field, changeLinks) => setForm(previous => ({...previous, [field]: changeLinks(previous[field])}))} /><div className="col-12">{record?.data.comments > 0 && record.data.positiveComments === undefined && record.data.negativeComments === undefined && <p className="text-muted">Existing comments: {record.data.comments} (not classified)</p>}<label className="form-label" htmlFor="metric-notes">Daily work notes</label><textarea id="metric-notes" className="form-control short-note-field" rows={3} value={form.description} maxLength={shortNoteLimit} onChange={event => setForm({
            ...form,
            description: event.target.value
          })} /></div></div><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !selected && !historic}>{busy ? 'Saving...' : 'Save daily data'}</button></div></form>}</Modal>;
}

export function commentLinkValues(values) {
  return Object.fromEntries(socialCommentLinkFields.map(([field]) => [field, values[field].map(link => link.trim()).filter(Boolean)]));
}

export function CommentLinkFields({prefix, values, onChange, required = true, legacyCount = 0}) {
  return <fieldset className="col-12">
    <legend className="form-label fs-6">Comment Links {required && <span className="required" aria-hidden="true">*</span>}</legend>
    {required && <p className="small text-muted mb-2">Add at least one positive or negative comment link.</p>}
    {legacyCount > 0 && <p className="small text-muted mb-2">Unclassified comment links saved: {legacyCount}</p>}
    <div className="row g-3">
      {socialCommentLinkFields.map(([field, kind]) => <div className="col-12" key={field}>
        <SocialLinkFields prefix={prefix} kind={kind} links={values[field]} required={false}
          labelClass={'comment-link-label ' + (field === 'positiveCommentLinks' ? 'comment-link-positive' : 'comment-link-negative')}
          onChange={changeLinks => onChange(field, changeLinks)} />
      </div>)}
    </div>
  </fieldset>;
}

export function SocialLinkFields({ prefix, kind, links, onChange, required = true, labelClass }) {
  const fieldName = kind.toLowerCase() + ' link';
  const fieldId = fieldName.replace('+ve', 'positive').replace('-ve', 'negative').replaceAll(' ', '-');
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
    <legend className="form-label fs-6"><span className={labelClass}>{kind} Link</span> {required && <span className="required" aria-hidden="true">*</span>}</legend>
    {links.map((link, index) => <div className="input-group mb-2" key={index}>
      <input ref={element => { inputs.current[index] = element; }}
        id={prefix + '-' + fieldId + '-' + index} aria-label={kind + ' link ' + (index + 1)}
        type="url" className="form-control" required={required && index === 0} readOnly={Boolean(locked[index])}
        maxLength={2048} pattern="[Hh][Tt][Tt][Pp][Ss]?://.+" placeholder="https://..." value={link}
        onChange={event => {
          const value = event.target.value;
          onChange(previous => previous.map((url, i) => i === index ? value : url));
        }} />
      {locked[index] ? <button type="button" className="btn btn-white" title="Edit link"
        aria-label={'Edit ' + fieldName + ' ' + (index + 1)} onClick={() => editLink(index)}><Icon name="xmark" /></button>
        : links.length > 1 && <button type="button" className="btn btn-white"
          aria-label={'Remove ' + fieldName + ' ' + (index + 1)} onClick={() => removeLink(index)}><Icon name="trash" /></button>}
    </div>)}
    <button type="button" className="btn btn-white btn-sm" aria-label={'Add ' + fieldName} onClick={addLink}>
      <Icon name="plus" /> Add link
    </button>
  </fieldset>;
}
