import { Link } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { socialPlatforms } from '../../../shared/modules.js';
import { Icon, ErrorBox } from './UI.jsx';
const icon = {
  Facebook: 'facebook',
  Instagram: 'instagram',
  X: 'x-twitter',
  YouTube: 'youtube'
};
export function formatSocialHandle(username) {
  const handle = String(username ?? '').trim().replace(/^(?:@\s*)+/, '');
  return handle ? '@' + handle : '';
}

export function formatSocialAccountName(title) {
  return typeof title === 'string' ? title.replace(/^\s*@(?:\s*@)+\s*/, '@') : title;
}

export function SocialPlatformIcon({
  platform
}) {
  return <i className={'fa-brands fa-' + icon[platform]} aria-hidden="true" />;
}
export const accountKey = account => account.kind + ':' + account._id;

export function FilterPopover({className = '', label, display, disabled = false, onOpen, children}) {
  const ref = useRef(null);
  function close(restoreFocus = false) {
    const dropdown = ref.current;
    if (!dropdown?.open) return;
    if (restoreFocus) dropdown.querySelector('summary').focus();
    dropdown.open = false;
  }
  useEffect(() => {
    function outside(event) {
      if (!ref.current?.contains(event.target)) close();
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  return <details ref={ref} className={'social-filter-popover ' + className}
    onToggle={event => {if (event.currentTarget.open) onOpen?.();}}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
    }}
    onKeyDown={event => {
      if (event.key === 'Escape' && event.currentTarget.open) {
        event.stopPropagation();
        close(true);
      }
    }}>
    <summary className="form-select" aria-label={label} aria-disabled={disabled || undefined}
      onClick={event => {if (disabled) event.preventDefault();}}>
      {display}
    </summary>
    {children(close)}
  </details>;
}

function PlatformOption({platform, name, small = false}) {
  return <><span className={'social-platform-option-icon platform-' + (platform.toLowerCase() || 'all') + (small ? ' is-small' : '')}>
    {platform ? <SocialPlatformIcon platform={platform} /> : <Icon name="table-cells-large" />}
  </span><span className="text-truncate">{name}</span></>;
}

function FilterOptions({label, options, value, onChange, small, disabled}) {
  const selected = options.find(option => option.value === value) || options[0];
  const display = <PlatformOption platform={selected.platform} name={selected.name} small={small} />;
  return <FilterPopover label={label + ', ' + selected.name} display={display} disabled={disabled}>
    {close => <div className="social-filter-options">
      {options.map(option => <button key={option.value} type="button" title={option.name}
        aria-pressed={option.value === value} onClick={() => {
          onChange(option.value);
          close(true);
        }}><PlatformOption platform={option.platform} name={option.name} small={small} /></button>)}
    </div>}
  </FilterPopover>;
}

export function PlatformDropdown({value, onChange}) {
  const options = ['', ...socialPlatforms].map(name => ({value: name, platform: name, name: name || 'All platforms'}));
  return <FilterOptions label="Platform" options={options} value={value} onChange={onChange} />;
}

export function AccountDropdown({accounts, error, platform, value, onChange, placeholder = 'All accounts', historicalAccount}) {
  const options = [
    {value: '', platform: '', name: accounts ? placeholder : error ? 'Accounts unavailable' : 'Loading accounts...'},
    ...(historicalAccount ? [historicalAccount] : []),
    ...(accounts || []).filter(item => !platform || item.platform === platform).map(item => ({
      value: accountKey(item),
      platform: item.platform,
      name: formatSocialAccountName(item.title)
    }))
  ];
  return <FilterOptions label="Account" options={options} value={value} onChange={onChange} small disabled={!accounts} />;
}

export async function saveEmployeeSocialAccount(employeeId, account, recordId) {
  const {assignedTo, _id, ...details} = account;
  const saved = await api('/records/social-accounts' + (recordId ? '/' + recordId : ''), {
    method: recordId ? 'PATCH' : 'POST',
    body: {...details, ...(!recordId ? {assignedTo: employeeId} : {})}
  });
  return {_id: saved._id, title: saved.title, platform: saved.data.platform, username: saved.data.username || '', url: saved.data.url || '', followers: saved.data.followers || 0, status: saved.data.status || 'active', ...(saved.data.description !== undefined ? {description: saved.data.description} : {})};
}
export function SocialAccountLinks({
  accounts = []
}) {
  return <div className="social-profile-links">{accounts.filter(account => account.url).map(account => <a key={account._id || account.platform + account.username} href={account.url} target="_blank" rel="noopener noreferrer" title={account.platform + ' profile'}><SocialPlatformIcon platform={account.platform} /><span>{account.platform}<strong>{account.platform === 'Facebook' ? formatSocialAccountName(account.title) || 'Open profile' : formatSocialHandle(account.username) || formatSocialAccountName(account.title) || 'Open profile'}</strong></span><Icon name="arrow-up-right-from-square" /></a>)}</div>;
}
export function EmployeeSocialFields({ accounts, onChange, onAdd, onEdit }) {
  return <section className="detail-section employee-social-fields"><div className="d-flex justify-content-between align-items-center gap-2"><h3>Social accounts & profile links</h3><button type="button" className="btn btn-white btn-sm" onClick={onAdd}><Icon name="plus" /> Add account</button></div>{accounts.map((account, index) => <article className="social-account-row" key={account._id || index}><div className="d-flex align-items-center justify-content-between gap-2"><div className="social-account-heading"><SocialPlatformIcon platform={account.platform} /><strong>{formatSocialAccountName(account.title) || account.platform + ' account'}</strong></div><div className="d-flex gap-2"><button type="button" className="icon-btn" aria-label={'Edit ' + account.title + ' account'} onClick={() => onEdit(index)}><Icon name="pen" /></button><button type="button" className="icon-btn danger-hover" aria-label={'Remove ' + account.title + ' account'} onClick={() => onChange(accounts.filter((_, i) => i !== index))}><Icon name="trash" /></button></div></div><div className="employee-social-summary"><span>{account.platform}{account.platform !== 'Facebook' && formatSocialHandle(account.username) ? ' - ' + formatSocialHandle(account.username) : ''}</span><span>{Number(account.followers || 0).toLocaleString('en-IN')} {account.platform === 'YouTube' ? 'Subscribers' : 'Followers'}</span></div>{account.url && <a className="account-profile-link" href={account.url} target="_blank" rel="noopener noreferrer">{account.platform === 'YouTube' ? 'Channel URL' : 'Profile URL'} <Icon name="arrow-up-right-from-square" /><small>{account.url}</small></a>}{account.description && <p className="text-muted mt-2 mb-0">{account.description}</p>}</article>)}</section>;
}
export function MySocialAccounts({
  employeeId
}) {
  const [accounts, setAccounts] = useState([]),
    [error, setError] = useState(null);
  useEffect(() => {
    let active = true;
    api('/employees/' + employeeId + '/social-accounts').then(data => active && setAccounts(data)).catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [employeeId]);
  return <section className="panel form-panel mt-4"><h2>Your social profiles</h2><Link className="btn btn-white btn-sm" to="/modules/social-accounts">Manage / Add social accounts</Link>{error && <ErrorBox error={error} />}<SocialAccountLinks accounts={accounts} />{!accounts.length && !error && <p className="text-muted">Your administrator can add your Facebook, Instagram, X and YouTube profiles from Employee Management.</p>}</section>;
}
