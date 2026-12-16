import RecordDetail from './RecordDetail.jsx';
import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { api, day, download } from '../api.js';
import { useApp } from '../context.jsx';
import { Icon, ErrorBox, Loading, Empty, Confirm } from './UI.jsx';
import RecordForm from './RecordForm.jsx';
import BulkDailyForm from './BulkDailyForm.jsx';
export default function VideoLogs() {
  const {
      canRead,
      canWrite,
      notify
    } = useApp(),
    [data, setData] = useState(null),
    [error, setError] = useState(null),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [page, setPage] = useState(1),
    [version, setVersion] = useState(0),
    [edit, setEdit] = useState(null),
    [bulk, setBulk] = useState(false),
    [archive, setArchive] = useState(null);
  const allowed = canRead('video-projects'),
    write = canWrite('video-projects');
  const query = new URLSearchParams({
    from,
    to,
    page: String(page)
  }).toString();
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api('/records/video-logs?' + query).then(data => {
      if (active) {
        setData(data);
        setError(null);
      }
    }).catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [allowed, query, version]);
  if (!allowed) return null;
  const saved = () => {
    setVersion(value => value + 1);
    notify('Editor log saved.');
  };
  return <section className="panel mt-4 mb-4"><div className="panel-head flex-wrap gap-3"><div><h2>Daily editor work logs</h2><p>Project-wise assigned, edited, delivered, revisions and hours. Separate from the daily work summary.</p></div>{write && <button className="btn btn-primary btn-sm" onClick={() => setBulk(true)}><Icon name="plus" /> Add daily editor data</button>}</div><div className="list-toolbar"><input type="date" className="form-control filter-select" aria-label="Editor logs from date" value={from} onChange={event => {
        setFrom(event.target.value);
        setPage(1);
      }} /><input type="date" className="form-control filter-select" aria-label="Editor logs to date" value={to} onChange={event => {
        setTo(event.target.value);
        setPage(1);
      }} />{['pdf', 'excel'].map(format => <button key={format} className="btn btn-white btn-sm" onClick={async () => {
        try {
          await download('/records/video-logs/export/' + format + '?' + query, 'editor-logs.' + (format === 'pdf' ? 'pdf' : 'xlsx'));
        } catch (error) {
          setError(error);
        }
      }}>{format.toUpperCase()}</button>)}</div>{error && <ErrorBox error={error} />} {!data && !error ? <Loading /> : data?.rows.length ? <><div className="table-responsive"><table className="table align-middle"><thead><tr><th>Date</th><th>Project / client</th><th>Editor</th><th>Assigned / edited / delivered</th><th>Hours / revisions</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.rows.map(row => <tr key={row._id}><td>{day(row.data.entryDate)}</td><td><strong>{row.title}</strong><small className="d-block text-muted">{row.data.clientName || 'Internal'} - {row.data.videoType} {row.data.duration}</small></td><td>{row.assignedTo?.name || row.createdBy?.name}</td><td>{row.data.videosReceived || 0} / {row.data.videosEdited || 0} / {row.data.videosDelivered || 0}</td><td>{row.data.editingHours || 0}h / {row.data.revisionsDone || 0}</td><td>{row.data.status?.replaceAll('_', ' ')}</td><td><div className="d-flex gap-2">{row.data.editedVideoUrl && <a className="btn btn-white btn-sm" href={row.data.editedVideoUrl} target="_blank" rel="noopener noreferrer">Output</a>}{write && <><button className="btn btn-white btn-sm" onClick={() => setEdit(row)}>Edit</button><button className="icon-btn" aria-label={'Archive log ' + row.title} onClick={() => setArchive(row)}><Icon name="trash" /></button></>}</div></td></tr>)}</tbody></table></div><div className="pagination-row"><span>{data.total} editor logs</span><div><button className="btn btn-white btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>{page} / {data.pages || 1}</span><button className="btn btn-white btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button></div></div></> : <Empty title="No daily editor logs yet" text="Add project-wise entries for your editing work." />}{bulk && <BulkDailyForm module="video-logs" onClose={() => setBulk(false)} onSaved={saved} />} {edit && <RecordForm module="video-logs" record={edit} onClose={() => setEdit(null)} onSaved={saved} />} {archive && <Confirm title="Archive editor log?" text={archive.title + ' will be removed from the active ledger. Project files and daily summaries will be retained.'} onClose={() => setArchive(null)} onConfirm={async () => {
      await api('/records/video-logs/' + archive._id, {
        method: 'DELETE'
      });
      saved();
    }} />}</section>;
}
export function VideoAssignments() {
  const {
      canWrite,
      notify
    } = useApp(),
    [data, setData] = useState(null),
    [error, setError] = useState(null),
    [edit, setEdit] = useState(null),
    [detail, setDetail] = useState(null),
    [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    api('/records/video-projects?limit=25').then(data => active && setData(data)).catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [version]);
  async function open(row) {
    try {
      setDetail(await api('/records/video-projects/' + row._id));
    } catch (error) {
      setError(error);
    }
  }
  return <section className="panel mt-4"><div className="panel-head"><div><h2>My video production queue</h2><p>Manage projects, footage, edited versions and revision notes.</p></div>{canWrite('video-projects') && <button className="btn btn-primary btn-sm" onClick={() => setEdit({})}>Add manual project</button>}</div>{error && <ErrorBox error={error} />} {!data && !error ? <Loading /> : data?.rows.length ? <div className="table-responsive"><table className="table align-middle"><thead><tr><th>Project / client</th><th>Type / platform</th><th>Status</th><th>Deadline</th><th>Actions</th></tr></thead><tbody>{data.rows.map(row => <tr key={row._id}><td><strong>{row.title}</strong><small className="d-block text-muted">{row.data.clientName || 'Internal'} {row.data.duration}</small></td><td>{row.data.videoType || '-'}<small className="d-block text-muted">{row.data.platform}</small></td><td>{row.data.status?.replaceAll('_', ' ')}</td><td>{day(row.data.deadline)}</td><td><div className="d-flex gap-2"><button className="btn btn-white btn-sm" onClick={() => open(row)}>Files / revisions</button>{canWrite('video-projects') && <button className="btn btn-white btn-sm" onClick={() => setEdit(row)}>Update</button>}</div></td></tr>)}</tbody></table></div> : <Empty title="No assigned video projects" text="Your projects and manual video work will appear here." />}<div className="p-3"><Link className="text-link" to="/modules/video-projects">View all {data?.total || 0} projects</Link></div>{edit && <RecordForm module="video-projects" record={edit._id ? edit : null} onClose={() => setEdit(null)} onSaved={() => {
      setVersion(value => value + 1);
      notify('Video project saved.');
    }} />} {detail && <RecordDetail module="video-projects" record={detail} onClose={() => setDetail(null)} onChanged={() => {
      open(detail);
      setVersion(value => value + 1);
    }} />}</section>;
}
