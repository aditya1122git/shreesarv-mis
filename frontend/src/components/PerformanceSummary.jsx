import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { api, today, download } from '../api.js';
import { useApp } from '../context.jsx';
import { Stat, Modal, ErrorBox, Loading } from './UI.jsx';
export default function PerformanceSummary({
  refresh = 0,
  onSaved
}) {
  const {
      canManage,
      notify
    } = useApp(),
    [month, setMonth] = useState(today().slice(0, 7)),
    [data, setData] = useState(null),
    [reviews, setReviews] = useState([]),
    [error, setError] = useState(null),
    [selected, setSelected] = useState(null),
    [rating, setRating] = useState(4),
    [notes, setNotes] = useState(''),
    [busy, setBusy] = useState(false),
    [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      const end = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
      const [work, first] = await Promise.all([api('/work-monitoring?period=monthly&to=' + month + '-' + end), api('/records/performance?month=' + month + '&limit=100')]);
      let rows = first.rows;
      for (let page = 2; page <= first.pages; page++) rows = rows.concat((await api('/records/performance?month=' + month + '&limit=100&page=' + page)).rows);
      if (active) {
        setData(work.rows);
        setReviews(rows);
        setError(null);
      }
    }
    load().catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [month, refresh, version]);
  const rows = (data || []).map(row => ({
      ...row,
      review: reviews.find(review => (review.assignedTo?._id || review.assignedTo) === row._id)
    })),
    evaluated = rows.filter(row => row.review),
    average = evaluated.length ? Math.round(evaluated.reduce((sum, row) => sum + row.review.score, 0) / evaluated.length) : 0,
    top = [...evaluated].sort((a, b) => b.review.score - a.review.score)[0];
  return <section className="mb-4"><div className="panel-head px-0"><div><h2>Monthly performance scorecard</h2><p>Live work totals alongside saved monthly reviews.</p></div><div className="d-flex gap-2 flex-wrap"><input type="month" className="form-control filter-select" aria-label="Performance month" value={month} onChange={event => setMonth(event.target.value)} required /><button className="btn btn-white btn-sm" onClick={async () => {
          try {
            await download('/records/performance/export/pdf?month=' + month, 'performance-' + month + '.pdf');
          } catch (error) {
            setError(error);
          }
        }}>PDF</button><button className="btn btn-white btn-sm" onClick={() => window.print()}>Print</button></div></div>{error && <ErrorBox error={error} />} {!data && !error ? <Loading /> : <><div className="stats-grid"><Stat title="Evaluated employees" value={evaluated.length} icon="users" detail={month} /><Stat title="Average review score" value={average + '%'} icon="award" detail="Average saved monthly scores" /><Stat title="Top performer" value={top?.name || 'Not reviewed'} icon="star" detail={top ? top.review.score + '%' : 'No saved monthly reviews'} /></div>{evaluated.length > 0 && <section className="panel p-4 mt-3"><div className="chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={evaluated.map(row => ({
              name: row.employeeCode,
              score: row.review.score
            }))}><XAxis dataKey="name" /><YAxis domain={[0, 100]} /><Tooltip /><Bar dataKey="score" fill="#086bd9" name="Review score" /></BarChart></ResponsiveContainer></div></section>}<section className="panel mt-3"><div className="table-responsive"><table className="table"><thead><tr><th>Employee</th><th>Tasks done / total</th><th>Attendance</th><th>Projects</th><th>Videos done / total</th><th>Social accounts / posts</th><th>Quality / 5</th><th>Score</th>{canManage('performance') && <th>Review</th>}</tr></thead><tbody>{rows.map(row => <tr key={row._id}><td>{row.name}<small className="d-block text-muted">{row.employeeCode}</small></td><td>{row.completed} / {row.tasks}</td><td>{row.attendanceDays === null ? 'Restricted' : row.attendanceDays + ' days'}</td><td>{row.projects}</td><td>{row.videosCompleted} / {row.videos}</td><td>{row.socialAccounts} / {row.posts}</td><td>{row.review ? row.review.data.qualityRating ?? (row.review.data.quality || 0) / 20 : '-'}</td><td>{row.review ? row.review.score + '%' : 'Not reviewed'}</td>{canManage('performance') && <td><button className="btn btn-white btn-sm" onClick={() => {
                    setSelected(row);
                    setRating(row.review?.data.qualityRating ?? (row.review?.data.quality ?? 80) / 20);
                    setNotes(row.review?.data.description || '');
                  }}>Quality review</button></td>}</tr>)}</tbody></table></div></section></>}{selected && <Modal title={'Quality review - ' + selected.employeeCode} onClose={() => {
      if (!busy) setSelected(null);
    }}><p className="text-muted">The score averages available task, project, video, social completion, recorded attendance and manager quality scores. Existing additional review dimensions are retained.</p><form onSubmit={async event => {
        event.preventDefault();
        setBusy(true);
        try {
          await api('/records/performance' + (selected.review ? '/' + selected.review._id : ''), {
            method: selected.review ? 'PATCH' : 'POST',
            body: {
              title: month + ' review - ' + selected.name,
              assignedTo: selected._id,
              month,
              qualityRating: Number(rating),
              description: notes
            }
          });
          setSelected(null);
          setVersion(value => value + 1);
          notify('Monthly review saved.');
          onSaved?.();
        } catch (error) {
          setError(error);
        } finally {
          setBusy(false);
        }
      }}><label className="form-label" htmlFor="quality-rating">Quality rating (0 to 5)<span className="required" aria-hidden="true"> *</span></label><input id="quality-rating" type="number" min="0" max="5" step="0.1" className="form-control" value={rating} required onChange={event => setRating(event.target.value)} /><label className="form-label mt-3" htmlFor="quality-notes">Manager notes</label><textarea id="quality-notes" className="form-control" rows={3} maxLength={10000} value={notes} onChange={event => setNotes(event.target.value)} /><div className="dialog-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Save review'}</button></div></form></Modal>}</section>;
}
