import VideoLogs from '../components/VideoLogs.jsx';
import BulkDailyForm from '../components/BulkDailyForm.jsx';
import PerformanceSummary from '../components/PerformanceSummary.jsx';
import { StudioRoster } from '../components/WorkMonitoring.jsx';
import { useEffect, useState } from 'react';
import ModuleInsights from '../components/ModuleInsights.jsx';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { modules } from '../../../shared/modules.js';
import { api, download, money, label, day, today } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Badge, Avatar, Modal, Confirm, Loading, ErrorBox, Empty } from '../components/UI.jsx';
import RecordForm from '../components/RecordForm.jsx';
import Detail from '../components/RecordDetail.jsx';
import DailySocialData from './DailySocialData.jsx';
import SocialAccounts from './SocialAccounts.jsx';
import ContentCalendar from '../components/ContentCalendar.jsx';
export default function ModulePage() {
  const {
    module
  } = useParams();
  if (module === 'social-metrics') return <DailySocialData />;
  if (module === 'social-accounts') return <SocialAccounts />;
  return <ModuleContent key={module} module={module} />;
}
function ModuleContent({
  module
}) {
  const m = Object.hasOwn(modules, module) ? modules[module] : null,
    {
      canRead,
      canWrite,
      canManage,user,
      notify
    } = useApp(),
    [data, setData] = useState(null),
    [error, setError] = useState(null),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(1),
    [form, setForm] = useState(null),
    [selected, setSelected] = useState(null),
    [archive, setArchive] = useState(null),
    [exporting, setExporting] = useState(false),[pageBulk,setPageBulk]=useState(false),
    [refresh, setRefresh] = useState(0),
    [period, setPeriod] = useState('all'),
    [platform, setPlatform] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [priority, setPriority] = useState(''),
    [facets, setFacets] = useState({}),
    [employees, setEmployees] = useState([]);
  const [urlParams] = useSearchParams();
  const allowed = m && canRead(module),
    manager = canManage(module),
    write = canWrite(module),
    create = write && (!['tasks', 'projects', 'video-projects', 'performance'].includes(module) || manager || module === 'video-projects' && user.role === 'Video Editor');
  const range = {};
  if (period !== 'all') {
    range.to = today();
    const start = new Date(today() + 'T00:00:00Z');
    if (period === 'weekly') start.setUTCDate(start.getUTCDate() - 6);
    if (period === 'monthly') start.setUTCDate(1);
    range.from = start.toISOString().slice(0, 10);
  }
  const query = new URLSearchParams({
    page: String(page),
    search,
    status,
    platform,
    priority,
    ...facets,
    ...range,
    ...(from ? {
      from
    } : {}),
    ...(to ? {
      to
    } : {})
  }).toString();
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    const timer = setTimeout(() => {
      api(`/records/${module}?${query}`).then(r => {
        if (active) {
          setData(r);
          setError(null);
        }
      }).catch(e => active && setError(e));
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [module, query, refresh, allowed]);
  useEffect(() => {
    if (allowed && manager && m.fields.some(field => field.key === 'assignedTo')) api('/employees/options').then(setEmployees).catch(setError);
    else setEmployees([]);
  }, [module, allowed, manager]);
  const reload = () => setRefresh(r => r + 1);
  const open = async row => {
    try {
      setSelected(await api(`/records/${module}/${row._id}`));
    } catch (e) {
      setError(e);
    }
  };
  useEffect(() => {
    const id = urlParams.get('record');
    if (allowed && id) open({
      _id: id
    });
  }, [urlParams, allowed]);
  const saved = () => {
    reload();
    notify('Record saved successfully.');
  };
  async function exp(format) {
    setExporting(true);
    try {
      await download(`/records/${module}/export/${format}?${new URLSearchParams({
        search,
        status,
        platform,
        priority,
        ...facets,
        ...range,
        ...(from ? {
          from
        } : {}),
        ...(to ? {
          to
        } : {})
      })}`, `${module}.${format === 'pdf' ? 'pdf' : 'xlsx'}`);
    } catch (e) {
      setError(e);
    } finally {
      setExporting(false);
    }
  }
  if (!allowed) return <Empty title="Access restricted" text="This module is outside your role’s permissions." />;
  const statusField = m.fields.find(f => f.key === 'status'),
    columns = module === 'media-reports' ? m.fields.filter(field=>['category','location','reportDate','videosDelivered','status'].includes(field.key)) : module === 'work-reports' ? m.fields.filter(field => ['reportDate','tasksCompleted','postsCreated','postsPublished','videosReceived','videosEdited','videosDelivered'].includes(field.key)) : m.fields.filter(f => !['title', 'description', 'assignedTo', 'content', 'blockers', 'nextPlan', 'resolution'].includes(f.key) && !['textarea', 'url', 'relation'].includes(f.type)).slice(0, 4);
  return <><PageHead eyebrow={m.group.toUpperCase()} title={m.label} description={`A shared place for your ${m.label.toLowerCase()}, with every detail in view.`}><button className="btn btn-white" disabled={exporting} onClick={() => exp('pdf')}><Icon name="file-pdf" /> PDF</button><button className="btn btn-white" disabled={exporting} onClick={() => exp('excel')}><Icon name="download" /> Excel</button>{create && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" /> New {m.singular.toLowerCase()}</button>}</PageHead>{module === 'performance' && <PerformanceSummary refresh={refresh} onSaved={reload}/>}{module === 'video-projects' && <VideoLogs/>}{module==='facebook-pages' && canWrite('social-metrics') && <div className="mb-3"><button className="btn btn-white" onClick={()=>setPageBulk(true)}>Add daily Page data (single / multiple)</button></div>}{pageBulk&&<BulkDailyForm module="social-metrics" pagesOnly onClose={()=>setPageBulk(false)} onSaved={saved}/>}<div className="module-summary"><div><span className="summary-icon"><Icon name={m.icon} /></span><div><strong>{data?.total ?? '—'}</strong><span>{search || status ? 'Matching records' : 'Total records'}</span></div></div><div><Icon name={manager ? 'shield-halved' : write ? 'pen-to-square' : 'eye'} /><span>{manager ? 'Manage this workspace' : write ? 'Your assigned workspace' : 'Read-only workspace'}</span></div></div>{['social-accounts', 'social-metrics', 'social-posts', 'facebook-pages', 'video-projects', 'media-reports'].includes(module) && <ModuleInsights module={module} query={query} refresh={refresh} />} {['video-projects','media-reports'].includes(module) && <StudioRoster module={module} refresh={refresh}/>} {module === 'social-posts' && <ContentCalendar onSelect={open} refresh={refresh} />}<section className="panel"><div className="list-toolbar records-toolbar"><div className="list-search"><Icon name="magnifying-glass" /><input aria-label={`Search ${m.label}`} value={search} placeholder={`Search ${m.label.toLowerCase()}…`} onChange={e => {
            setSearch(e.target.value);
            setPage(1);
          }} /></div><div className="d-flex flex-wrap gap-2 records-filters">{module==='media-reports'&&<select className="form-select filter-select" aria-label="Filter social coverage" value={facets.coveragePlatform||''} onChange={event=>{setFacets({...facets,coveragePlatform:event.target.value});setPage(1)}}><option value="">All social coverage</option>{['Facebook','Instagram','X'].map(value=><option key={value}>{value}</option>)}</select>}{employees.length > 0 && <select className="form-select filter-select" aria-label="Filter employee / handler" value={facets.employee || ''} onChange={event => {
            setFacets({
              ...facets,
              employee: event.target.value
            });
            setPage(1);
          }}><option value="">All employees</option>{employees.map(employee => <option key={employee._id} value={employee._id}>{employee.employeeCode} - {employee.name}</option>)}</select>}{m.fields.filter(field => ['category', 'mediaType'].includes(field.key) && field.type === 'select').map(field => <select className="form-select filter-select" key={field.key} aria-label={'Filter ' + field.label} value={facets[field.key] || ''} onChange={event => {
            setFacets({
              ...facets,
              [field.key]: event.target.value
            });
            setPage(1);
          }}><option value="">All {field.label.toLowerCase()}</option>{field.options.map(value => <option key={value} value={value}>{label(value)}</option>)}</select>)}{m.fields.some(field => field.key === 'platform') && <select className="form-select filter-select" aria-label="Filter platform" value={platform} onChange={event => {
            setPlatform(event.target.value);
            setPage(1);
          }}><option value="">All platforms</option>{(m.fields.find(field=>field.key==='platform')?.options||[]).map(value => <option key={value}>{value}</option>)}</select>}{m.fields.some(field => field.key === 'priority') && <select className="form-select filter-select" aria-label="Filter priority" value={priority} onChange={event => {
            setPriority(event.target.value);
            setPage(1);
          }}><option value="">All priorities</option>{(module === 'tickets' ? ['low', 'medium', 'high', 'urgent', 'critical'] : ['low', 'medium', 'high', 'urgent']).map(value => <option key={value}>{value}</option>)}</select>}{['work-reports', 'social-metrics', 'social-posts', 'media-reports', 'video-logs'].includes(module) && <><input className="form-control filter-select" type="date" aria-label="From date" value={from} onChange={event => {
              setFrom(event.target.value);
              setPage(1);
            }} /><input className="form-control filter-select" type="date" aria-label="To date" min={from || undefined} value={to} onChange={event => {
              setTo(event.target.value);
              setPage(1);
            }} /></>}{['work-reports', 'social-metrics'].includes(module) && <select className="form-select filter-select" aria-label="Report period" value={period} onChange={e => {
            setPeriod(e.target.value);
            setPage(1);
          }}><option value="all">All reports</option><option value="daily">Today</option><option value="weekly">This week (7 days)</option><option value="monthly">This month</option></select>}{statusField && <select className="form-select filter-select" aria-label="Filter by status" value={status} onChange={e => {
            setStatus(e.target.value);
            setPage(1);
          }}><option value="">All statuses</option>{statusField.options.map(s => <option key={s} value={s}>{label(s)}</option>)}</select>}<button className="icon-btn" onClick={reload} aria-label="Refresh records"><Icon name="arrows-rotate" /></button></div></div>{error && <ErrorBox error={error} retry={reload} />} {!data && !error ? <Loading /> : data?.rows.length ? <><div className="table-responsive"><table className="table align-middle records-table"><thead><tr><th>{m.singular.toUpperCase()}</th>{m.fields.some(f => f.key === 'assignedTo') && <th>ASSIGNED TO</th>}{columns.map(f => <th key={f.key}>{f.label.toUpperCase()}</th>)}{module === 'invoices' && <th>PAYMENT</th>}{module === 'salaries' && <th>NET / PAYMENT</th>}<th><span className="visually-hidden">Actions</span></th></tr></thead><tbody>{data.rows.map(r => <tr key={r._id}><td><button className="record-title" onClick={() => open(r)}>{r.title}</button><small className="d-block text-muted">{r.code}</small></td>{m.fields.some(f => f.key === 'assignedTo') && <td><div className="d-flex gap-2 align-items-center"><Avatar name={r.assignedTo?.name} small /><span>{r.assignedTo?.name || 'Unassigned'}</span></div></td>}{columns.map(f => <td key={f.key}>{f.key === 'status' || f.key === 'priority' ? <Badge value={r.data[f.key]} /> : f.key === 'progress' ? <div className="progress-cell"><span>{r.data.progress || 0}%</span><div className="progress"><div className="progress-bar" style={{
                        width: `${r.data.progress || 0}%`
                      }} /></div></div> : f.type === 'date' ? day(r.data[f.key]) : ['amount', 'budget', 'basic'].includes(f.key) ? money(r.data[f.key]) : String(r.data[f.key] ?? '—')}</td>)}{module === 'invoices' && <td><Badge value={r.paymentStatus} /><small className="d-block text-muted">{money(r.balance)} due</small></td>}{module === 'salaries' && <td>{money(r.net)}<br /><Badge value={r.paidAt ? 'paid' : 'pending'} /></td>}<td><div className="row-actions"><button className="icon-btn" aria-label={`View ${r.title}`} onClick={() => open(r)}><Icon name="arrow-up-right-from-square" /></button>{write && <button className="icon-btn" aria-label={`Edit ${r.title}`} onClick={() => setForm(r)}><Icon name="pen" /></button>}{manager && <button className="icon-btn danger-hover" aria-label={`Archive ${r.title}`} onClick={() => setArchive(r)}><Icon name="box-archive" /></button>}</div></td></tr>)}</tbody></table></div><div className="pagination-row"><span>Showing {(page - 1) * 25 + 1}–{Math.min(page * 25, data.total)} of {data.total}</span><div><button className="btn btn-white btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chevron-left" /> Previous</button><span>{page} / {data.pages || 1}</span><button className="btn btn-white btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next <Icon name="chevron-right" /></button></div></div></> : !error && <Empty title={search || status ? 'No matching records' : `Your ${m.label.toLowerCase()} start here`} text={search || status ? 'Try a different search or status.' : `Keep your ${m.label.toLowerCase()} organized and your team in the loop.`} action={create && <button className="btn btn-primary" onClick={() => setForm({})}><Icon name="plus" /> Create your first record</button>} />}</section>{form && <RecordForm key={form._id || 'new'} module={module} record={form._id ? form : null} onClose={() => setForm(null)} onSaved={saved} />} {archive && <Confirm title="Archive this record?" text={`“${archive.title}” will be removed from active records. Its history will be retained.`} onClose={() => setArchive(null)} onConfirm={async () => {
      await api(`/records/${module}/${archive._id}`, {
        method: 'DELETE'
      });
      reload();
      notify('Record archived.');
    }} />}{selected && <Detail key={selected._id} record={selected} module={module} onClose={() => setSelected(null)} onChanged={() => {
      reload();
      open(selected);
    }} />}</>;
}
