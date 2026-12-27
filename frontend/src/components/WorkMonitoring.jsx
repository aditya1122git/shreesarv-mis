import TaskAssignment from './TaskAssignment.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, download, today, day } from '../api.js';
import { modules } from '../../../shared/modules.js';
import { useApp } from '../context.jsx';
import { PageHead, Modal, ErrorBox, Loading, Badge, Icon, Avatar, Empty } from './UI.jsx';
export function EmployeeWorkHistory({employeeId, allowAssign = false}) {
  const [groups, setGroups] = useState(null), [task,setTask] = useState(null), [refresh,setRefresh] = useState(0), [error,setError] = useState(null), [active,setActive] = useState('');
  useEffect(() => {
    let mounted = true;
    setGroups(null); setError(null);
    api('/work-monitoring/employees/' + employeeId).then(data => mounted && setGroups(data)).catch(error => mounted && setError(error));
    return () => {mounted = false;};
  }, [employeeId,refresh]);
  const selected = groups?.find(group => group.module === active) || groups?.find(group => group.rows.length) || groups?.[0];
  const rows = groups?.flatMap(group => group.rows) || [];
  const complete = rows.filter(row => ['completed','delivered','published','approved'].includes(row.data.status)).length;
  return <section className="panel employee-work-history mt-4"><div className="panel-head"><div><span className="attendance-insights-eyebrow">WORK & DELIVERY</span><h2>Employee work history</h2><p>Assignments, reports and delivered work</p></div><button type="button" className="icon-btn" aria-label="Refresh employee work history" onClick={() => setRefresh(value => value + 1)}><Icon name="arrows-rotate" /></button></div>
    {error && <div className="p-3"><ErrorBox error={error} /></div>}
    {!groups && !error ? <Loading /> : groups && <><div className="work-history-stats"><div><small>Work records</small><strong>{rows.length}</strong></div><div><small>Completed / approved</small><strong>{complete}</strong></div><div><small>Active workspaces</small><strong>{groups.filter(group => group.rows.length).length}</strong></div></div>
      <div className="work-history-tabs" role="group" aria-label="Filter employee work history">{groups.map(group => <button type="button" key={group.module} className={selected?.module === group.module ? 'active' : ''} aria-pressed={selected?.module === group.module} onClick={() => setActive(group.module)}><Icon name={modules[group.module]?.icon || 'folder'} /> {modules[group.module]?.label}<span>{group.rows.length}</span></button>)}</div>
      <div className="work-history-records">{selected?.rows.length ? selected.rows.map(row => <article key={row._id} className="work-history-record"><span className="work-history-icon"><Icon name={modules[selected.module]?.icon || 'file-lines'} /></span><div className="work-history-record-main"><small>{row.code} - {day(row.data.reportDate || row.data.entryDate || row.updatedAt || row.createdAt)}</small><Link to={'/modules/' + selected.module + '?record=' + row._id}>{row.title}</Link>{row.data.description && <p>{row.data.description}</p>}<div className="work-history-metrics">{[['tasksCompleted','Tasks'],['postsPublished','Posts published'],['videosReceived','Videos received'],['videosEdited','Videos edited'],['videosDelivered','Videos delivered'],['posts','Posts / Videos'],['views','Views'],['watchTimeHours','Watch hours']].filter(([key]) => row.data[key] !== undefined).map(([key,label]) => <span key={key}>{label}: <strong>{row.data[key]}</strong></span>)}</div>{typeof row.data.progress === 'number' && <div className="work-history-progress"><div className="progress"><div className="progress-bar" style={{width: Math.max(0,Math.min(100,row.data.progress)) + '%'}} /></div><small>{row.data.progress}%</small></div>}</div><div className="work-history-record-actions"><Badge value={row.data.status || 'recorded'} />{allowAssign && selected.module === 'tasks' && <button className="btn btn-white btn-sm" onClick={() => setTask(row)}>Reassign</button>}</div></article>) : <Empty title="No work records yet" text={selected ? 'No ' + modules[selected.module]?.label.toLowerCase() + ' recorded for this employee.' : 'Work records will appear here.'} />}</div></>}
    {task && <TaskAssignment task={task} onClose={() => setTask(null)} onSaved={() => setRefresh(value => value + 1)} />}
  </section>;
}
export function WorkMonitoring({
  compact = false
}) {
  const {
      user,
      hr,
      monitor,canManage
    } = useApp(),
    [period, setPeriod] = useState('monthly'),
    [date, setDate] = useState(today()),
    [data, setData] = useState(null),
    [error, setError] = useState(null),
    [search, setSearch] = useState(''),
    [role, setRole] = useState(''),
    [selected, setSelected] = useState(null),[assignment,setAssignment]=useState(null),[refresh,setRefresh]=useState(0);
  const query = new URLSearchParams({
    period,
    to: date
  }).toString();
  useEffect(() => {
    let active = true;
    api('/work-monitoring?' + query).then(data => {
      if (active) {
        setData(data);
        setError(null);
      }
    }).catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [query,refresh]);
  const rows = data?.rows.filter(row => (!role || role === row.role) && (row.name + ' ' + row.employeeCode + ' ' + row.designation).toLowerCase().includes(search.toLowerCase())) || [];
  const roles = [...new Set(data?.rows.map(row => row.role) || [])];
  const exportReport = async format => {
    try {
      await download('/work-monitoring/export/' + format + '?' + query, 'work-monitoring.' + (format === 'pdf' ? 'pdf' : 'xlsx'));
    } catch (error) {
      setError(error);
    }
  };
  return <>{!compact && <PageHead eyebrow="WORK MONITORING" title={hr || monitor || user.role === 'Senior Manager' ? 'Employee Work & Performance' : 'My Work Summary'} description="Task progress and daily, weekly or monthly work reports." />}<section className="panel mt-4"><div className="panel-head flex-wrap gap-3"><div><h2>Employee work summary</h2><p>{data ? data.from + ' to ' + data.to : 'Loading reporting period...'}</p></div><div className="d-flex flex-wrap gap-2">{(monitor||canManage('tasks'))&&<button className="btn btn-primary btn-sm" onClick={()=>setAssignment({})}>Assign task</button>}<select className="form-select filter-select" aria-label="Work reporting period" value={period} onChange={event => setPeriod(event.target.value)}>{['daily', 'weekly', 'monthly'].map(value => <option key={value} value={value}>{value}</option>)}</select><input type="date" className="form-control filter-select" aria-label="Report end date" value={date} onChange={event => setDate(event.target.value)} /><button className="btn btn-white btn-sm" onClick={() => exportReport('pdf')}>PDF</button><button className="btn btn-white btn-sm" onClick={() => exportReport('excel')}>Excel</button></div></div>{error && <ErrorBox error={error} />}<div className="list-toolbar"><input className="form-control" aria-label="Search employee work" placeholder="Search name or employee ID" value={search} onChange={event => setSearch(event.target.value)} /><select className="form-select filter-select" aria-label="Filter work by role" value={role} onChange={event => setRole(event.target.value)}><option value="">All roles</option>{roles.map(value => <option key={value}>{value}</option>)}</select></div>{!data && !error ? <Loading /> : <div className="table-responsive"><table className="table align-middle"><thead><tr><th>Employee</th><th>Tasks done / total</th><th>Pending</th><th>Projects</th><th>Daily reports</th><th>Videos done / total</th><th>Posts created / published</th><th>Videos received / edited / delivered</th><th>Editor logs / hours</th>{!monitor && <th>Attendance / hours</th>}<th>Quality review</th></tr></thead><tbody>{rows.map(row => <tr key={row._id}><td><button className="record-title" onClick={() => setSelected(row)}>{row.name}</button><small className="d-block text-muted">{row.employeeCode} - {row.role}</small></td><td>{row.completed} / {row.tasks}</td><td>{row.pending}</td><td>{row.projects}</td><td>{row.reports}{period==='daily'&&<small className="d-block text-muted">{row.submitted?'Submitted':'Pending submission'}</small>}</td><td>{row.videosCompleted} / {row.videos}</td><td>{row.postsCreated} / {row.postsPublished}</td><td>{row.videosReceived} / {row.videosEdited} / {row.videosDelivered}</td><td>{row.editorLogs||0} / {row.editingHours||0}h<small className="d-block text-muted">{row.loggedVideosEdited||0} edited / {row.loggedVideosDelivered||0} delivered</small></td>{!monitor && <td>{row.attendanceDays} days / {row.hours}h</td>}<td>{row.quality === null ? 'Not reviewed' : row.quality + '/100'}</td></tr>)}</tbody></table></div>}</section>{selected && <Modal title={selected.employeeCode + ' - ' + selected.name} wide onClose={() => setSelected(null)}><EmployeeWorkHistory employeeId={selected._id} allowAssign={monitor||canManage('tasks')} /></Modal>}{assignment&&<TaskAssignment employee={assignment._id?assignment:null} onClose={()=>setAssignment(null)} onSaved={()=>setRefresh(value=>value+1)}/>}</>;
}

export function StudioRoster({
  module,
  refresh
}) {
  const {
      canManage
    } = useApp(),
    [rows, setRows] = useState([]),
    [error, setError] = useState(null),
    [selected, setSelected] = useState(null),
    allowed = canManage(module);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api('/studio-roster/' + module).then(rows => active && setRows(rows)).catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [module, refresh, allowed]);
  if (!allowed) return null;
  return <section className="panel mt-4 mb-4"><div className="panel-head"><div><h2>{module === 'video-projects' ? 'Video editor profiles' : module === 'media-reports' ? 'Reporter profiles' : 'Social media team'}</h2><p>Assignments and completed work by employee</p></div></div>{error && <ErrorBox error={error} />}<div className="studio-roster">{rows.map(row => <article key={row._id}><Avatar name={row.name} employee={row} /><div><strong>{row.name}</strong><small>{row.employeeCode} - {row.designation || row.role}</small><span>{row.complete} complete / {row.total} assigned</span><button className="btn btn-white btn-sm" onClick={() => setSelected(row)}>View work</button></div></article>)}{!rows.length && <p className="text-muted">No active employees in this team.</p>}</div>{selected && <Modal title={selected.employeeCode + ' - ' + selected.name} wide onClose={() => setSelected(null)}><EmployeeWorkHistory employeeId={selected._id} /></Modal>}</section>;
}
