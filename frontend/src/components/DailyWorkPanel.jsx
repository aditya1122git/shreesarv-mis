import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, day } from '../api.js';
import { useApp } from '../context.jsx';
import { dailyReportCounters, reportKind } from '../../../shared/workflows.js';
import { Icon, ErrorBox, Loading, Empty } from './UI.jsx';
import WorkReportForm from './WorkReportForm.jsx';
export default function DailyWorkPanel() {
  const {
      user,
      canRead,
      canWrite,
      notify
    } = useApp(),
    [rows, setRows] = useState(null),
    [error, setError] = useState(null),
    [form, setForm] = useState(null),
    [refresh, setRefresh] = useState(0);
  const allowed = canRead('work-reports');
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api('/records/work-reports?limit=5&employee=' + user._id).then(data => active && setRows(data.rows)).catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [allowed, refresh, user._id]);
  if (!allowed) return null;
  const fields = dailyReportCounters[reportKind(user.role)];
  return <section className="panel mt-4"><div className="panel-head"><div><h2>My daily work updates</h2><p>{user.role === 'Video Editor' ? 'Record videos received, edited and delivered each day.' : user.role === 'Social Media Handler' ? 'Record content created and published; update account metrics separately.' : 'Summarize completed work, issues and your next plan.'}</p></div>{canWrite('work-reports') && <button className="btn btn-primary btn-sm" onClick={() => setForm({})}><Icon name="plus" /> Daily update</button>}</div>{error && <ErrorBox error={error} />} {!rows && !error ? <Loading /> : rows?.length ? <div className="table-responsive"><table className="table align-middle"><thead><tr><th>Date</th><th>Work summary</th>{fields.map(([key, title]) => <th key={key}>{title}</th>)}<th>Action</th></tr></thead><tbody>{rows.map(row => <tr key={row._id}><td>{day(row.data.reportDate)}</td><td>{row.title}</td>{fields.map(([key]) => <td key={key}>{row.data[key] ?? (key === 'videosEdited' ? row.data.videosCompleted : 0) ?? 0}</td>)}<td><button className="btn btn-white btn-sm" disabled={!canWrite('work-reports')} onClick={() => setForm(row)}>Edit update</button></td></tr>)}</tbody></table></div> : <Empty title="No daily updates yet" text="Submit your first daily work report." />}<div className="p-3"><Link className="text-link" to="/modules/work-reports">View work history</Link></div>{form && <WorkReportForm record={form._id ? form : null} onClose={() => setForm(null)} onSaved={() => {
      setRefresh(value => value + 1);
      notify('Daily work report saved.');
    }} />}</section>;
}
