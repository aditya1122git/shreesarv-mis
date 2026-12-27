import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, download } from '../api.js';
import { socialProfileUrl, socialPlatforms } from '../../../shared/modules.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Badge, Confirm, Loading, ErrorBox, Empty } from '../components/UI.jsx';
import { SocialPlatformIcon } from '../components/SocialProfiles.jsx';
import RecordForm from '../components/RecordForm.jsx';
import RecordDetail from '../components/RecordDetail.jsx';
import ModuleInsights from '../components/ModuleInsights.jsx';
export default function SocialAccounts() {
  const module = 'social-accounts',
    {
      canRead,
      canWrite,
      canManage,
      notify
    } = useApp();
  const [params] = useSearchParams();
  const [data, setData] = useState(null),
    [error, setError] = useState(null),
    [search, setSearch] = useState(''),
    [platform, setPlatform] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0),
    [form, setForm] = useState(null),
    [detail, setDetail] = useState(null),
    [archive, setArchive] = useState(null);
  const allowed = canRead(module),
    write = canWrite(module),
    manager = canManage(module);
  const query = new URLSearchParams({
    search,
    platform,
    status,
    page: String(page)
  }).toString();
  const reload = () => setRefresh(value => value + 1);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    const timer = setTimeout(() => api('/records/social-accounts?' + query).then(data => {
      if (active) {
        setData(data);
        setError(null);
      }
    }).catch(error => active && setError(error)), 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, refresh, allowed]);
  async function open(record) {
    try {
      setDetail(await api('/records/social-accounts/' + record._id));
    } catch (error) {
      setError(error);
    }
  }
  useEffect(() => {
    if (allowed && params.get('record')) open({
      _id: params.get('record')
    });
  }, [params, allowed]);
  const saved = () => {
    reload();
    notify('Social account saved.');
  };
  async function exportData(format) {
    try {
      await download('/records/social-accounts/export/' + format + '?' + query, 'social-accounts.' + (format === 'pdf' ? 'pdf' : 'xlsx'));
    } catch (error) {
      setError(error);
    }
  }
  if (!allowed) return <Empty title="Access restricted" text="Your role does not have social account access." />;
  return <><PageHead eyebrow="MEDIA STUDIO" title="Social Accounts" description="Manage Facebook, Instagram, X and YouTube profiles. Add your profiles, or let Super Admin add accounts for employees."><button className="btn btn-white" onClick={() => exportData('pdf')}>PDF</button><button className="btn btn-white" onClick={() => exportData('excel')}>Excel</button>{write && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" /> Add account</button>}</PageHead><p className="workspace-note">Media Persons and Social Media Handlers can add any number of their own accounts. Super Admin can add accounts for either role.</p><ModuleInsights module={module} query={query} refresh={refresh} /><section className="panel"><div className="panel-head"><div><h2>Managed accounts</h2><p>Facebook, Instagram, X and YouTube</p></div><button className="icon-btn" aria-label="Refresh accounts" onClick={reload}><Icon name="arrows-rotate" /></button></div><div className="list-toolbar"><div className="list-search"><Icon name="magnifying-glass" /><input placeholder="Search account name or handle..." aria-label="Search accounts" value={search} onChange={event => {
            setSearch(event.target.value);
            setPage(1);
          }} /></div><div className="d-flex flex-wrap gap-2"><select className="form-select filter-select" aria-label="Filter platform" value={platform} onChange={event => {
            setPlatform(event.target.value);
            setPage(1);
          }}><option value="">All platforms</option>{socialPlatforms.map(platform => <option key={platform}>{platform}</option>)}</select><select className="form-select filter-select" aria-label="Filter account status" value={status} onChange={event => {
            setStatus(event.target.value);
            setPage(1);
          }}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div></div>{error && <ErrorBox error={error} retry={reload} />} {!data && !error ? <Loading /> : data?.rows.length ? <><div className="table-responsive"><table className="table align-middle social-accounts-table"><thead><tr><th>PLATFORM</th><th>ACCOUNT NAME</th><th>HANDLE & PROFILE LINK</th><th>ASSIGNED TO</th><th>FOLLOWERS / SUBSCRIBERS</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{data.rows.map(record => {
                const url = socialProfileUrl(record.data.platform, record.data.username, record.data.url);
                return <tr key={record._id}><td><div className="platform-cell"><span className={'platform-badge platform-' + record.data.platform?.toLowerCase()}><SocialPlatformIcon platform={record.data.platform} /></span><strong>{record.data.platform}</strong></div></td><td><button className="record-title" onClick={() => open(record)}>{record.title}</button><small className="d-block text-muted">{record.code}</small></td><td>{url ? <a className="account-profile-link" href={url} target="_blank" rel="noopener noreferrer"><strong>{record.data.username ? '@' + record.data.username.replace(/^@+/, '') : 'Open profile'} <Icon name="arrow-up-right-from-square" /></strong><small>{url}</small></a> : <span className="text-muted">Profile link not saved</span>}</td><td>{record.assignedTo ? <><strong>{record.assignedTo.employeeCode} - {record.assignedTo.name}</strong><small className="d-block text-muted">{record.assignedTo.role}</small></> : <span className="text-muted">Unassigned</span>}</td><td>{Number(record.data.followers || 0).toLocaleString('en-IN')}</td><td><Badge value={record.data.status || 'active'} /></td><td><div className="row-actions"><button className="icon-btn" aria-label={'View ' + record.title} onClick={() => open(record)}><Icon name="eye" /></button>{write && <button className="icon-btn" aria-label={'Edit ' + record.title} onClick={() => setForm(record)}><Icon name="pen" /></button>}{write && <button className="icon-btn" aria-label={'Toggle ' + record.title + ' status'} onClick={async () => {
                        try {
                          await api('/records/social-accounts/' + record._id, {
                            method: 'PATCH',
                            body: {
                              status: record.data.status === 'inactive' ? 'active' : 'inactive'
                            }
                          });
                          saved();
                        } catch (error) {
                          setError(error);
                        }
                      }}><Icon name="power-off" /></button>}{manager && <button className="icon-btn danger-hover" aria-label={'Archive ' + record.title} onClick={() => setArchive(record)}><Icon name="box-archive" /></button>}</div></td></tr>;
              })}</tbody></table></div><div className="pagination-row"><span>{data.total} accounts</span><div><button className="btn btn-white btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>{page} / {data.pages || 1}</span><button className="btn btn-white btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button></div></div></> : !error && <Empty title="No matching accounts" text="Add profiles here or link them while creating a Media Person or Social Media Handler employee account." />}</section>{form && <RecordForm key={form._id || 'new'} module={module} record={form._id ? form : null} onClose={() => setForm(null)} onSaved={saved} />} {detail && <RecordDetail record={detail} module={module} onClose={() => setDetail(null)} onChanged={() => {
      reload();
      open(detail);
    }} />}{archive && <Confirm title="Archive social account?" text={archive.title + ' will leave the active account list. Existing daily records will be retained.'} onClose={() => setArchive(null)} onConfirm={async () => {
      await api('/records/social-accounts/' + archive._id, {
        method: 'DELETE'
      });
      saved();
    }} />}</>;
}
