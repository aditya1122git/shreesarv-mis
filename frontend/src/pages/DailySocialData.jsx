import { socialPlatforms, socialMetricFields, socialFieldsForPlatform } from '../../../shared/modules.js';
import BulkDailyForm from '../components/BulkDailyForm.jsx';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { api, download, day } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Confirm, Loading, ErrorBox, Empty } from '../components/UI.jsx';
import { SocialPlatformIcon } from '../components/SocialProfiles.jsx';
import SocialMetricForm from '../components/SocialMetricForm.jsx';
import RecordDetail from '../components/RecordDetail.jsx';
const platforms = socialPlatforms;
const metrics = [['posts','Posts'],['followers','Followers'],['likes','Likes'],['positiveComments','+ve Comments'],['negativeComments','-ve Comments'],['reach','Reach']];
const number = value => Number(value || 0).toLocaleString('en-IN');
export default function DailySocialData() {
  const {
      canRead,
      canWrite,
      canManage,
      notify
    } = useApp(),
    module = 'social-metrics';
  const allowed = canRead(module),
    write = canWrite(module),
    manager = canManage(module);
  const [params] = useSearchParams();
  const [data, setData] = useState(null),
    [summary, setSummary] = useState(null),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [platform, setPlatform] = useState(''),
    [search, setSearch] = useState(''),
    [employee, setEmployee] = useState(''),
    [employees, setEmployees] = useState([]),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0),
    [form, setForm] = useState(null),
    [detail, setDetail] = useState(null),
    [archive, setArchive] = useState(null),[bulk,setBulk]=useState(false);
  const query = new URLSearchParams({
    platform,
    search,
    employee,
    from,
    to,
    page: String(page)
  }).toString();
  const reload = () => setRefresh(value => value + 1);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const [data, summary] = await Promise.all([api('/records/social-metrics?' + query), api('/records/social-metrics/summary?' + query)]);
        if (active) {
          setData(data);
          setSummary(summary);
          setError(null);
        }
      } catch (error) {
        if (active) setError(error);
      } finally {
        if (active) setBusy(false);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, refresh, allowed]);
  useEffect(() => {
    if (manager && allowed) api('/employees/options').then(setEmployees).catch(setError);
  }, [manager, allowed]);
  async function open(record) {
    try {
      setDetail(await api('/records/social-metrics/' + record._id));
    } catch (error) {
      setError(error);
    }
  }
  useEffect(() => {
    if(allowed && write && params.get('source')) setForm({record:null,platform:'',source:params.get('source')});
    if (allowed && params.get('record')) open({
      _id: params.get('record')
    });
  }, [params, allowed]);
  const saved = record => {
    setPage(1);
    if (platform && record?.data.platform && platform !== record.data.platform) setPlatform(record.data.platform);
    reload();
    notify('Daily social data saved.');
  };
  function filter(setter, value) {
    setter(value);
    setPage(1);
  }
  async function exportData(format) {
    try {
      await download('/records/social-metrics/export/' + format + '?' + query, 'daily-social-data.' + (format === 'pdf' ? 'pdf' : 'xlsx'));
    } catch (error) {
      setError(error);
    }
  }
  const columns = platform ? socialFieldsForPlatform(platform) : socialMetricFields;
  const daily = Object.values((summary?.daily || []).reduce((days, entry) => {
    const date = entry._id.date;
    if (date) {
      days[date] ||= {
        date
      };
      days[date][entry._id.platform] = entry._id.platform === 'YouTube' ? entry.views || 0 : entry.reach;
      if(entry._id.platform==='X') days[date].XViews=entry.views||0;
    }
    return days;
  }, {})).sort((a, b) => a.date.localeCompare(b.date));
  if (!allowed) return <Empty title="Access restricted" text="Daily social data is outside your role permissions." />;
  return <><PageHead eyebrow="MEDIA STUDIO" title="Daily Social Data" description="Track Facebook, Instagram, X and YouTube performance using your assigned accounts."><button className="btn btn-white" disabled={busy} onClick={reload}><Icon name="arrows-rotate" /> Refresh</button>{write && <button className="btn btn-primary" onClick={() => setForm({
        record: null,
        platform: ''
      })}><Icon name="plus" /> Add Daily Data</button>}</PageHead>{error && <ErrorBox error={error} retry={reload} />}{write&&<div className="mb-3"><button className="btn btn-white" onClick={()=>setBulk(true)}>Add multiple accounts / Pages</button></div>}{bulk&&<BulkDailyForm module="social-metrics" onClose={()=>setBulk(false)} onSaved={saved}/>}<div className="social-platform-grid">{platforms.map(name => {
        const row = summary?.platforms.find(row => row._id === name);
        return <section className={'panel social-platform-card platform-card-' + name.toLowerCase()} key={name}><header><div className="platform-cell"><span className={'platform-badge platform-' + name.toLowerCase()}><SocialPlatformIcon platform={name} /></span><div><h2>{name === 'X' ? 'X (Twitter)' : name}</h2><small>{number(row?.count)} daily records</small></div></div>{write && <button className="btn btn-white btn-sm" onClick={() => setForm({
              record: null,
              platform: name
            })}><Icon name="plus" /> Add {name}</button>}</header><div className="platform-metric-grid">{(name === 'YouTube' ? [['posts','Videos'],['followers','Subscribers'],['views','Views'],['likes','Likes'],['positiveComments','+ve Comments'],['negativeComments','-ve Comments']] : metrics).map(([key, label]) => <div key={key}><span>{label}</span><strong>{number(row?.[key])}</strong></div>)}</div><div className="platform-secondary">{(name==='YouTube'?[['watchTimeHours','Watch hours'],['shares','Shares'],['followersGained','Subscribers gained']]:name==='X'?[['views','Views'],['quotes','Quotes'],['reposts','Reposts']]:[['shares','Shares'],['engagements','Engagements'],['followersGained','Followers gained']]).map(([key,title])=><span key={key}>{title}<strong>{number(row?.[key])}</strong></span>)}</div></section>;
      })}</div><section className="panel social-data-filters"><div className="social-platform-tabs" role="group" aria-label="Filter daily social platform">{['', ...platforms].map(name => <button key={name} className={'btn ' + (platform === name ? 'btn-primary' : 'btn-white')} onClick={() => filter(setPlatform, name)}>{name || 'All platforms'}</button>)}</div><div className="row g-3 mt-1"><div className={manager ? 'col-lg-4' : 'col-lg-6'}><label className="form-label" htmlFor="daily-social-search">Account / handle</label><input id="daily-social-search" className="form-control" placeholder="Search account or handle..." value={search} onChange={event => filter(setSearch, event.target.value)} /></div>{manager && <div className="col-lg-4"><label className="form-label" htmlFor="daily-social-handler">Handler</label><select id="daily-social-handler" className="form-select" value={employee} onChange={event => filter(setEmployee, event.target.value)}><option value="">All employees</option>{employees.map(employee => <option key={employee._id} value={employee._id}>{employee.employeeCode} - {employee.name}</option>)}</select></div>}<div className={manager ? 'col-lg-2' : 'col-lg-3'}><label className="form-label" htmlFor="daily-social-from">From date</label><input id="daily-social-from" type="date" className="form-control" value={from} max={to || undefined} onChange={event => filter(setFrom, event.target.value)} /></div><div className={manager ? 'col-lg-2' : 'col-lg-3'}><label className="form-label" htmlFor="daily-social-to">To date</label><input id="daily-social-to" type="date" className="form-control" value={to} min={from || undefined} onChange={event => filter(setTo, event.target.value)} /></div></div></section><section className="panel mt-4"><div className="panel-head"><div><h2>Daily Platform Reach & Views Comparison</h2><p>Facebook, Instagram and X reach; YouTube views for the selected period</p></div></div>{daily.length ? <div className="social-reach-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={daily}><CartesianGrid strokeDasharray="3 5" vertical={false} /><XAxis dataKey="date" tickFormatter={value => day(value)} tick={{
              fontSize: 11
            }} /><YAxis tick={{
              fontSize: 12
            }} /><Tooltip labelFormatter={value => day(value)} /><Legend />{platforms.map((name, index) => <Line key={name} type="monotone" dataKey={name} name={name === 'YouTube' ? 'YouTube Views' : name + ' Reach'} stroke={['#1877f2', '#d7378c', '#173355', '#ed3030'][index]} strokeWidth={3} connectNulls={false} dot={{
              r: 3
            }} />)}<Line type="monotone" dataKey="XViews" name="X Views" stroke="#ff8a00" strokeWidth={2}/></LineChart></ResponsiveContainer></div> : <Empty title="No daily entries in this period" text="Select an assigned account to add daily Facebook, Instagram, X or YouTube data." />}</section><section className="panel mt-4"><div className="panel-head"><div><h2>Daily Platform Records</h2><p>{number(data?.total)} entries {busy ? ' - refreshing...' : ''}</p></div><div className="d-flex gap-2"><button className="btn btn-white btn-sm" onClick={() => exportData('pdf')}>PDF</button><button className="btn btn-white btn-sm" onClick={() => exportData('excel')}>Excel</button></div></div>{!data && !error ? <Loading /> : data?.rows.length ? <><div className="table-responsive"><table className="table align-middle social-metric-table"><thead><tr><th>DATE</th><th>PLATFORM</th><th>ACCOUNT & PROFILE</th><th>HANDLER</th>{columns.map(([key,label]) => <th key={key}>{label.toUpperCase()}</th>)}<th>ACTIONS</th></tr></thead><tbody>{data.rows.map(record => <tr key={record._id}><td>{day(record.data.entryDate)}</td><td><div className="platform-cell"><span className={'platform-badge platform-' + record.data.platform?.toLowerCase()}><SocialPlatformIcon platform={record.data.platform} /></span>{record.data.platform}</div></td><td><button className="record-title" onClick={() => open(record)}>{record.title}</button>{record.data.url && <a className="account-profile-link" href={record.data.url} target="_blank" rel="noopener noreferrer">{record.data.username ? '@' + record.data.username : 'Open profile'} <Icon name="arrow-up-right-from-square" /></a>}</td><td>{record.assignedTo?.name || record.createdBy?.name || 'Unassigned'}<small className="d-block text-muted">{record.assignedTo?.employeeCode}</small></td>{columns.map(([key]) => <td key={key}>{!socialFieldsForPlatform(record.data.platform).some(([field]) => field === key) || record.data[key] === undefined ? '-' : number(record.data[key])}</td>)}<td><div className="row-actions"><button className="icon-btn" aria-label={'View ' + record.title} onClick={() => open(record)}><Icon name="eye" /></button>{write && <button className="icon-btn" aria-label={'Edit ' + record.title} onClick={() => setForm({
                      record,
                      platform: ''
                    })}><Icon name="pen" /></button>}{manager && <button className="icon-btn danger-hover" aria-label={'Archive ' + record.title} onClick={() => setArchive(record)}><Icon name="box-archive" /></button>}</div></td></tr>)}</tbody></table></div><div className="pagination-row"><span>{data.total} daily entries</span><div><button className="btn btn-white btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>{page} / {data.pages || 1}</span><button className="btn btn-white btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button></div></div></> : !error && <Empty title="No daily records found" text="Adjust the filters or use Add Daily Data to record today's results." />}</section>{form && <SocialMetricForm key={form.record?._id || form.source || 'new-' + form.platform} record={form.record} platformPreset={form.platform} sourcePreset={form.source||''} onClose={() => setForm(null)} onSaved={saved} />} {detail && <RecordDetail record={detail} module={module} onClose={() => setDetail(null)} onChanged={() => {
      reload();
      open(detail);
    }} />}{archive && <Confirm title="Archive daily entry?" text={archive.title + ' will be removed from the active daily ledger.'} onClose={() => setArchive(null)} onConfirm={async () => {
      await api('/records/social-metrics/' + archive._id, {
        method: 'DELETE'
      });
      saved();
    }} />}</>;
}
