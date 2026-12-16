import TaskAssignment from './TaskAssignment.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, download, today } from '../api.js';
import { modules } from '../../../shared/modules.js';
import { useApp } from '../context.jsx';
import { PageHead, Modal, ErrorBox, Loading, Badge, Icon } from './UI.jsx';
export function EmployeeWorkHistory({
  employeeId, allowAssign = false
}) {
  const [groups, setGroups] = useState(null), [task,setTask] = useState(null), [refresh,setRefresh]=useState(0),
    [error, setError] = useState(null);
  useEffect(() => {
    let active = true;
    api('/work-monitoring/employees/' + employeeId).then(data => active && setGroups(data)).catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [employeeId,refresh]);
  return <section className="detail-section"><h3>Employee work history</h3>{error && <ErrorBox error={error} />} {!groups && !error && <Loading />}{groups?.map(group => <div className="mt-3" key={group.module}><h4>{modules[group.module].label}</h4><div className="linked-records">{group.rows.map(row => <div key={row._id} className="linked-work-row"><Link to={'/modules/' + group.module + '?record=' + row._id}><span>{row.title}<small className="d-block">{row.code}</small></span><Badge value={row.data.status || row.data.reportDate || 'submitted'} /></Link>{allowAssign && group.module === 'tasks' && <button className="btn btn-white btn-sm" onClick={()=>setTask(row)}>Reassign</button>}</div>)}{!group.rows.length && <small className="text-muted">No records.</small>}</div></div>)}{task&&<TaskAssignment task={task} onClose={()=>setTask(null)} onSaved={()=>setRefresh(value=>value+1)}/>}</section>;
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
