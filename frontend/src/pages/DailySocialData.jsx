import { socialPlatforms, socialMetricFields } from '../../../shared/modules.js';
import BulkDailyForm from '../components/BulkDailyForm.jsx';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { api, download, day, today } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Confirm, Loading, ErrorBox, Empty, Modal } from '../components/UI.jsx';
import { SocialPlatformIcon, formatSocialHandle } from '../components/SocialProfiles.jsx';
import SocialMetricForm, { socialEntryFields } from '../components/SocialMetricForm.jsx';
import RecordDetail from '../components/RecordDetail.jsx';
const platforms = socialPlatforms;
const metrics = [['posts','Posts'],['followers','Followers'],['likes','Likes'],['positiveComments','+ve Comments'],['negativeComments','-ve Comments'],['reach','Reach']];
const chartSeries = [
  {key: 'Facebook', platform: 'Facebook', label: 'Facebook reach', color: '#1877f2'},
  {key: 'Instagram', platform: 'Instagram', label: 'Instagram reach', color: '#d7378c'},
  {key: 'X', platform: 'X', label: 'X reach', color: '#173355'},
  {key: 'XViews', platform: 'X', label: 'X views', color: '#a85700'},
  {key: 'YouTube', platform: 'YouTube', label: 'YouTube views', color: '#ed3030'}
];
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
    [cards, setCards] = useState(null),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [platform, setPlatform] = useState(''),
    [search, setSearch] = useState(''),
    [employee, setEmployee] = useState(''),
    [employees, setEmployees] = useState([]),
    [period, setPeriod] = useState(() => {const date = today(); return {from: date, to: date};}),
    [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0),
    [form, setForm] = useState(null),
    [detail, setDetail] = useState(null),
    [commentRecord, setCommentRecord] = useState(null),
    [archive, setArchive] = useState(null),[bulk,setBulk]=useState(false);
  const query = new URLSearchParams({
    platform,
    search,
    employee,
    ...period
  }).toString();
  const recordsQuery = query + '&page=' + page;
  const reload = () => setRefresh(value => value + 1);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setData(null);
    setError(null);
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const data = await api('/records/social-metrics?' + recordsQuery);
        if (active) {
          setData(data);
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
  }, [recordsQuery, refresh, allowed]);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api('/records/social-metrics/summary').then(result => {if (active) setCards(result);}).catch(error => {if (active) setError(error);});
    return () => {active = false;};
  }, [refresh, allowed]);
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
  const saved = () => {
    setPage(1);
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
  const columns = platform ? socialEntryFields(platform) : socialMetricFields.filter(([key]) =>
    platforms.some(name => socialEntryFields(name).some(([field]) => field === key)));
  if (!allowed) return <Empty title="Access restricted" text="Daily social data is outside your role permissions." />;
  return <><PageHead eyebrow="MEDIA STUDIO" title="Daily Social Data" description="Track Facebook, Instagram, X and YouTube performance using your assigned accounts."><button className="btn btn-primary" disabled={busy} onClick={reload}><Icon name="arrows-rotate" /> Refresh</button>{write && <button className="btn btn-primary" onClick={() => setForm({
        record: null,
        platform: ''
      })}><Icon name="plus" /> Add Daily Data</button>}</PageHead>{error && <ErrorBox error={error} retry={reload} />}{write&&<div className="mb-3"><button className="btn btn-primary" onClick={()=>setBulk(true)}>Add multiple accounts / Pages</button></div>}{bulk&&<BulkDailyForm module="social-metrics" onClose={()=>setBulk(false)} onSaved={saved}/>}<div className="social-platform-grid">{platforms.map(name => {
        const row = cards?.platforms?.find(row => row._id === name);
        return <section className={'panel social-platform-card platform-card-' + name.toLowerCase()} key={name}><header><div className="platform-cell"><span className={'platform-badge platform-' + name.toLowerCase()}><SocialPlatformIcon platform={name} /></span><div><h2>{name === 'X' ? 'X (Twitter)' : name}</h2><small>{number(row?.count)} daily records</small></div></div>{write && <button className="btn btn-primary btn-sm" onClick={() => setForm({
              record: null,
              platform: name
            })}><Icon name="plus" /> Add {name}</button>}</header><div className="platform-metric-grid">{(name === 'YouTube' ? [['posts','Videos'],['followers','Subscribers'],['views','Views'],['likes','Likes'],['positiveComments','+ve Comments'],['negativeComments','-ve Comments']] : metrics).map(([key, label]) => <div key={key}><span>{label}</span><strong>{number(row?.[key])}</strong></div>)}</div><div className="platform-secondary">{(name==='YouTube'?[['comments','Total comments'],['shares','Shares'],['followersGained','Subscribers gained']]:name==='X'?[['views','Views'],['quotes','Quotes'],['reposts','Reposts']]:[['shares','Shares'],['engagements','Engagements'],['followersGained','Followers gained']]).map(([key,title])=><span key={key}>{title}<strong>{number(row?.[key])}</strong></span>)}</div></section>;
      })}</div><section className="panel social-data-filters"><PlatformIconFilter label="Filter records by platform" value={platform} onChange={name => filter(setPlatform, name)} /><div className="row g-3 mt-1"><div className={manager ? "col-lg-6" : "col-lg-8"}><label className="form-label" htmlFor="daily-social-search">Account / handle</label><input id="daily-social-search" className="form-control" placeholder="Search account or handle..." value={search} onChange={event => filter(setSearch, event.target.value)} /></div>{manager && <div className="col-lg-6"><label className="form-label" htmlFor="daily-social-handler">Handler</label><select id="daily-social-handler" className="form-select" value={employee} onChange={event => filter(setEmployee, event.target.value)}><option value="">All employees</option>{employees.map(employee => <option key={employee._id} value={employee._id}>{employee.employeeCode} - {employee.name}</option>)}</select></div>}</div>
<div className="mt-4">
  <div className="social-records-toolbar">
    <div><h2>Daily Platform Records</h2><p className="mb-0 text-muted">{number(data?.total)} entries {busy ? " - refreshing..." : ""}</p></div>
    <SocialPeriodFilter prefix="daily-social" period={period} onChange={value => filter(setPeriod, value)} />
    <div className="d-flex flex-wrap gap-2 social-export-actions">
      <button type="button" className="btn btn-primary" onClick={() => exportData("pdf")}><Icon name="file-pdf" /> PDF</button>
      <button type="button" className="btn btn-primary" onClick={() => exportData("excel")}><Icon name="file-excel" /> Excel</button>
    </div>
  </div>
  {!data && !error ? <Loading /> : data?.rows.length ? <><div className="table-responsive"><table className="table align-middle social-metric-table"><thead><tr><th>DATE</th><th>PLATFORM</th><th>ACCOUNT & PROFILE</th><th>HANDLER</th>{columns.map(([key,label]) => <th key={key}>{label.toUpperCase()}</th>)}<th>COMMENT LINKS</th><th>DAILY WORK NOTES</th><th>ACTIONS</th></tr></thead><tbody>{data.rows.map(record => <tr key={record._id}><td>{day(record.data.entryDate)}</td><td><div className="platform-cell"><span className={'platform-badge platform-' + record.data.platform?.toLowerCase()}><SocialPlatformIcon platform={record.data.platform} /></span>{record.data.platform}</div></td><td><button className="record-title" onClick={() => open(record)}>{record.title}</button>{record.data.url && <a className="account-profile-link" href={record.data.url} target="_blank" rel="noopener noreferrer">{formatSocialHandle(record.data.username) || 'Open profile'} <Icon name="arrow-up-right-from-square" /></a>}</td><td>{record.assignedTo?.name || record.createdBy?.name || 'Unassigned'}<small className="d-block text-muted">{record.assignedTo?.employeeCode}</small></td>{columns.map(([key]) => <td key={key}>{!socialEntryFields(record.data.platform).some(([field]) => field === key) || record.data[key] === undefined ? '-' : number(record.data[key])}</td>)}<td><CommentLinksButton record={record} onOpen={() => setCommentRecord(record)} /></td><td><div className="text-wrap text-break" style={{minWidth: "12rem"}}>{record.data.description || "-"}</div></td><td><div className="row-actions"><button className="icon-btn" aria-label={'View ' + record.title} onClick={() => open(record)}><Icon name="eye" /></button>{write && <button className="icon-btn" aria-label={'Edit ' + record.title} onClick={() => setForm({
                      record,
                      platform: ''
                    })}><Icon name="pen" /></button>}{manager && <button className="icon-btn danger-hover" aria-label={'Archive ' + record.title} onClick={() => setArchive(record)}><Icon name="box-archive" /></button>}</div></td></tr>)}</tbody></table></div><div className="pagination-row"><span>{data.total} daily entries</span><div><button className="btn btn-primary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>{page} / {data.pages || 1}</span><button className="btn btn-primary btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button></div></div></> : !error && <Empty title="No daily records found" text="Adjust the filters or use Add Daily Data to record today's results." />}</div>
</section>
<ReachViewsGraph manager={manager} employees={employees} refresh={refresh} />{form && <SocialMetricForm key={form.record?._id || form.source || 'new-' + form.platform} record={form.record} platformPreset={form.platform} sourcePreset={form.source||''} onClose={() => setForm(null)} onSaved={saved} />} {detail && <RecordDetail record={detail} module={module} onClose={() => setDetail(null)} onChanged={() => {
      reload();
      open(detail);
    }} />}{commentRecord && <CommentLinksModal record={commentRecord} onClose={() => setCommentRecord(null)} />}{archive && <Confirm title="Archive daily entry?" text={archive.title + ' will be removed from the active daily ledger.'} onClose={() => setArchive(null)} onConfirm={async () => {
      await api('/records/social-metrics/' + archive._id, {
        method: 'DELETE'
      });
      saved();
    }} />}</>;
}

function getCommentLinks(record) {
  const {commentLinks, commentUrl} = record.data;
  const urls = Array.isArray(commentLinks) && commentLinks.length ? commentLinks : [commentUrl];
  return urls.filter(url => typeof url === 'string' && /^https?:\/\//i.test(url));
}

function CommentLinksButton({record, onOpen}) {
  const count = getCommentLinks(record).length;
  if (!count) return '-';
  return <button type="button" className="btn btn-primary btn-sm" onClick={onOpen}
    title={'View ' + count + ' comment links'} aria-label={'View ' + count + ' comment links for ' + record.title}>
    <Icon name="link" />
  </button>;
}

function CommentLinksModal({record, onClose}) {
  return <Modal title="Comment Links" onClose={onClose}>
    <p className="text-muted">{record.title} · {day(record.data.entryDate)}</p>
    <ol className="list-group list-group-numbered">
      {getCommentLinks(record).map((url, index) => <li className="list-group-item text-break" key={index}>
        <a className="ms-2" href={url} target="_blank" rel="noopener noreferrer" aria-label={'Open comment link ' + (index + 1)}>
          {url} <Icon name="arrow-up-right-from-square" />
        </a>
      </li>)}
    </ol>
  </Modal>;
}

function PlatformIconFilter({ label, value, onChange }) {
  return <div className="social-platform-tabs" role="group" aria-label={label}>
    {["", ...platforms].map(name => <button type="button" key={name} title={name || "All platforms"}
      aria-label={name || "All platforms"} aria-pressed={value === name}
      className={"social-filter-icon platform-" + (name.toLowerCase() || "all")} onClick={() => onChange(name)}>
      {name ? <SocialPlatformIcon platform={name} /> : <Icon name="table-cells-large" />}
    </button>)}
  </div>;
}

function SocialPeriodFilter({ prefix, period, onChange, rangeOnly = false }) {
  const [draft, setDraft] = useState(null);
  const valid = draft?.from && draft?.to && (rangeOnly ? draft.from < draft.to : draft.from <= draft.to);
  function toggleRange() {
    if (draft) {setDraft(null); return;}
    const end = period.to || today();
    const previousDay = new Date(Date.parse(end + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
    setDraft({from: period.from || (rangeOnly ? previousDay : end), to: end});
  }
  return <div className="social-period-filter">
    <div className="social-period-actions">
      {!rangeOnly && <input type="date" id={prefix + "-day"} className="form-control w-auto" aria-label="Select a day"
        value={period.from === period.to ? period.from : ""} onChange={event => {
          const date = event.target.value;
          if (date) onChange({from: date, to: date});
          setDraft(null);
        }} />}
      <button type="button" className="btn btn-primary text-nowrap" aria-expanded={Boolean(draft)}
        aria-controls={prefix + "-range"} onClick={toggleRange}>
        <Icon name="calendar-days" /> Date Range
      </button>
    </div>
    {period.from && period.to && period.from !== period.to && <small className="d-block text-muted mt-2">{day(period.from)} to {day(period.to)}</small>}
    {draft && <div id={prefix + "-range"} className="social-range-fields mt-2">
      <div><label className="form-label" htmlFor={prefix + "-from"}>From date</label>
        <input type="date" id={prefix + "-from"} className="form-control" value={draft.from}
          onChange={event => setDraft({...draft, from: event.target.value})} /></div>
      <div><label className="form-label" htmlFor={prefix + "-to"}>To date</label>
        <input type="date" id={prefix + "-to"} className="form-control" min={draft.from} value={draft.to}
          onChange={event => setDraft({...draft, to: event.target.value})} /></div>
      <button type="button" className="btn btn-primary" disabled={!valid} onClick={() => {onChange(draft); setDraft(null);}}>Apply</button>
    </div>}
  </div>;
}

function ReachViewsGraph({ manager, employees, refresh }) {
  const {user} = useApp();
  const [platform, setPlatform] = useState('');
  const [employee, setEmployee] = useState('');
  const [period, setPeriod] = useState({from: '', to: ''});
  const [result, setResult] = useState(null);
  const query = new URLSearchParams({platform, employee, ...period}).toString();
  const summary = result?.query === query ? result.summary : null;
  const error = result?.query === query ? result.error : null;
  useEffect(() => {
    let active = true;
    api('/records/social-metrics/summary?' + query).then(summary => {
      if (active) setResult({query, summary});
    }).catch(error => {if (active) setResult({query, error});});
    return () => {active = false;};
  }, [query, refresh]);
  const selectedEmployee = employees.find(person => person._id === employee);
  const subject = manager ? selectedEmployee?.name || (employee ? 'Selected employee' : 'All employees') : user.name;
  const series = chartSeries.filter(item => !platform || item.platform === platform);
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
  return <section className="panel mt-4" aria-label="Reach and views graph">
    <div className="panel-head"><div><h2>Reach &amp; Views Graph</h2><p>{subject}</p></div></div>
    <div className="social-graph-toolbar">
      <div><span className="form-label d-block">Platform</span>
        <PlatformIconFilter label="Filter graph by platform" value={platform} onChange={setPlatform} />
      </div>
      {manager && <div><label className="form-label" htmlFor="graph-handler">Handler</label>
        <select id="graph-handler" className="form-select" value={employee} onChange={event => setEmployee(event.target.value)}>
          <option value="">All employees</option>{employees.map(person => <option key={person._id} value={person._id}>{person.employeeCode} - {person.name}</option>)}
        </select></div>}
      <div><span className="form-label d-block">Period</span><SocialPeriodFilter prefix="graph" period={period} onChange={setPeriod} rangeOnly /></div>
    </div>
    {error ? <ErrorBox error={error} /> : !summary ? <Loading /> : daily.length ?
    <div className="social-reach-chart"><ResponsiveContainer width="100%" height="100%">
      <LineChart data={daily}><CartesianGrid strokeDasharray="3 5" vertical={false} />
        <XAxis dataKey="date" tickFormatter={day} tick={{fontSize: 11}} /><YAxis tick={{fontSize: 12}} />
        <Tooltip labelFormatter={day} /><Legend />
        {series.map(item => <Line key={item.key} type="monotone" dataKey={item.key} name={item.label} stroke={item.color} strokeWidth={3} dot={{r: 5}} />)}
      </LineChart>
    </ResponsiveContainer></div>
    : <Empty title="No daily entries in this period" />}
  </section>;
}
