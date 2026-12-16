import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../context.jsx';
import { Avatar, ErrorBox, Modal } from './UI.jsx';
import { EmployeeWorkHistory } from './WorkMonitoring.jsx';
export default function StudioRoster({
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
