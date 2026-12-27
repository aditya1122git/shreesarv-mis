import { socialPlatforms } from '../../../shared/modules.js';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Icon, ErrorBox } from './UI.jsx';
const platforms = socialPlatforms;
const icon = {
  Facebook: 'facebook',
  Instagram: 'instagram',
  X: 'x-twitter',
  YouTube: 'youtube'
};
export function SocialPlatformIcon({
  platform
}) {
  return <i className={'fa-brands fa-' + icon[platform]} aria-hidden="true" />;
}
export const emptySocialAccounts = () => platforms.map(platform => ({
  platform,
  title: '',
  username: '',
  url: '',
  followers: 0,
  status: 'active'
}));
export function SocialAccountLinks({
  accounts = []
}) {
  return <div className="social-profile-links">{accounts.filter(account => account.url).map(account => <a key={account._id || account.platform + account.username} href={account.url} target="_blank" rel="noopener noreferrer" title={account.platform + ' profile'}><SocialPlatformIcon platform={account.platform} /><span>{account.platform}<strong>@{account.username}</strong></span><Icon name="arrow-up-right-from-square" /></a>)}</div>;
}
export function EmployeeSocialFields({
  accounts,
  onChange
}) {
  function update(index, key, value) {
    onChange(accounts.map((account, i) => i === index ? {
      ...account,
      [key]: value
    } : account));
  }
  return <section className="detail-section employee-social-fields"><div className="d-flex justify-content-between align-items-center gap-2"><div><h3>Social accounts & profile links</h3><p className="text-muted">Add the employee's Facebook, Instagram and X handles. Leave unused rows blank.</p></div><button type="button" className="btn btn-white btn-sm" onClick={() => onChange([...accounts, {
        platform: 'Facebook',
        title: '',
        username: '',
        url: '',
        followers: 0,
        status: 'active'
      }])}><Icon name="plus" /> Add account</button></div>{accounts.map((account, index) => <div className="social-account-row" key={account._id || index}><div className="social-account-heading"><SocialPlatformIcon platform={account.platform} /><strong>{account.platform} account</strong></div><div className="row g-2"><div className="col-md-3"><label className="form-label" htmlFor={'social-platform-' + index}>Platform</label><select id={'social-platform-' + index} className="form-select" value={account.platform} onChange={event => update(index, 'platform', event.target.value)}>{platforms.map(platform => <option key={platform}>{platform}</option>)}</select></div><div className="col-md-4"><label className="form-label" htmlFor={'social-name-' + index}>Account / Page name</label><input id={'social-name-' + index} className="form-control" maxLength={200} value={account.title} onChange={event => update(index, 'title', event.target.value)} /></div><div className="col-md-4"><label className="form-label" htmlFor={'social-username-' + index}>Username / handle</label><input id={'social-username-' + index} className="form-control" autoCapitalize="none" maxLength={100} placeholder="@username" value={account.username} onChange={event => update(index, 'username', event.target.value)} /></div><div className="col-md-1 d-flex align-items-end"><button type="button" className="icon-btn danger-hover" aria-label={'Remove ' + account.platform + ' account ' + (index + 1)} onClick={() => onChange(accounts.filter((_, i) => i !== index))}><Icon name="trash" /></button></div><div className="col-md-7"><label className="form-label" htmlFor={'social-url-' + index}>Profile link</label><input id={'social-url-' + index} className="form-control" type="url" placeholder="https://..." maxLength={2048} value={account.url} onChange={event => update(index, 'url', event.target.value)} /></div><div className="col-md-3"><label className="form-label" htmlFor={'social-followers-' + index}>{account.platform === 'YouTube' ? 'Subscribers' : 'Followers'}</label><input id={'social-followers-' + index} className="form-control" type="number" min="0" step="1" value={account.followers} onChange={event => update(index, 'followers', event.target.value)} /></div><div className="col-md-2"><label className="form-label" htmlFor={'social-status-' + index}>Status</label><select id={'social-status-' + index} className="form-select" value={account.status} onChange={event => update(index, 'status', event.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></select></div></div></div>)}</section>;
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
