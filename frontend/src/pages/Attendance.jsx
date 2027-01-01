import AttendanceDonut from '../components/AttendanceDonut.jsx';
import { attendanceHours, attendanceDuration, attendanceOvertimeMinutes } from '../../../shared/modules.js';
import OfficeLocationSettings from '../components/OfficeLocationSettings.jsx';
import { DeleteAttendance } from '../components/DeletionDialogs.jsx';
import ManualAttendance from '../components/ManualAttendance.jsx';
import Camera from '../components/AttendanceCamera.jsx';
import { useEffect, useState } from 'react';
import { api, privateUrl, download, day, time, today } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Badge, Modal, Stat, Loading, ErrorBox, Empty, Confirm } from '../components/UI.jsx';
export default function Attendance() {
  const {
      monitor,
      admin,
      hr,
      user,
      notify,
      setUser
    } = useApp(),
    [rows, setRows] = useState(null),
    [leaves, setLeaves] = useState([]),
    [pendingLeaveCount, setPendingLeaveCount] = useState(0),
    [current, setCurrent] = useState(null),
    [error, setError] = useState(null),
    [month, setMonth] = useState(today().slice(0, 7)),
    [date, setDate] = useState(today()),
    [tab, setTab] = useState('attendance'),
    [camera, setCamera] = useState(null),
    [leave, setLeave] = useState(false),
    [review, setReview] = useState(null),
    [deletingLeave, setDeletingLeave] = useState(null),
    [manual, setManual] = useState(false),
    [deleting, setDeleting] = useState(null),
    [selfieRecord, setSelfieRecord] = useState(null),
    [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  async function load() {
    setError(null);
    try {
      const [a, l, c] = await Promise.all([api('/attendance?' + (tab === 'summary' ? 'month=' + month : 'date=' + date)), api('/attendance/leaves?includePendingCount=1'), api('/attendance/today')]);
      setRows(a);
      setLeaves(l.leaves);
      setPendingLeaveCount(l.pendingCount);
      setCurrent(c?.checkIn ? c : null);
    } catch (e) {
      setError(e);
    }
  }
  useEffect(() => {
    if (!monitor) load();
  }, [month, date, tab]);
  if (monitor) return <Empty title="Work monitoring only" text="Your Administration role can view tasks, projects and work reports." />;
  const finish = () => {
    load();
    api('/auth/me').then(setUser).catch(setError);
  };
  async function exp(format) {
    try {
      const period = tab === 'summary' ? month : date;
      const query = tab === 'summary' ? `month=${month}&summary=1` : `date=${date}`;
      await download(`/attendance/report/${format}?${query}`, `attendance-${tab === 'summary' ? 'summary-' : ''}${period}.${format === 'pdf' ? 'pdf' : 'xlsx'}`);
    } catch (e) {
      setError(e);
    }
  }
  return <><PageHead eyebrow="PEOPLE OPERATIONS" title="Attendance & Leave Management" description="Attendance, time and time off — all in one place.">{hr && <button className="btn btn-white" onClick={() => setManual(true)}><Icon name="user-pen" /> Manual entry</button>}<button className="btn btn-white" onClick={() => setLeave(true)}><Icon name="calendar-plus" /> Request leave</button><button className="btn btn-primary" disabled={!!current?.checkOut || !rows} onClick={() => setCamera(current ? 'check-out' : 'check-in')}><Icon name="camera" /> {current?.checkOut ? 'Day completed' : current ? 'Check out' : 'Check in'}</button></PageHead><div className="stats-grid"><Stat title="Today’s check-in" value={time(current?.checkIn)} icon="right-to-bracket" detail="India Standard Time" /><Stat title="Today’s check-out" value={time(current?.checkOut)} icon="right-from-bracket" detail={current?.checkIn ? attendanceDuration(attendanceHours(current, clock) * 60) + ' worked' : 'Take a moment to check your day'} tone="blue" /><Stat title="Annual leave" value={`${user.leaveBalance?.annual ?? 0} days`} icon="umbrella-beach" detail="Available annual leave" tone="amber" /><Stat title="Sick / casual leave" value={`${user.leaveBalance?.sick ?? 0} / ${user.leaveBalance?.casual ?? 0}`} icon="heart" detail="Remaining days" tone="purple" /></div><section className="panel"><div className="list-toolbar"><div className="tabs"><button className={tab === 'attendance' ? 'active' : ''} onClick={() => setTab('attendance')}>Attendance</button><button className={tab === 'summary' ? 'active' : ''} onClick={() => setTab('summary')}>Monthly summary</button><button className={tab === 'leave' ? 'active' : ''} onClick={() => setTab('leave')}>Leave Requests{pendingLeaveCount > 0 && <span className="alert-count" aria-label={pendingLeaveCount + ' pending leave requests'}>{pendingLeaveCount}</span>}</button></div><div className="d-flex gap-2">{tab === 'summary' ? <input type="month" className="form-control filter-select" aria-label="Summary month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} /> : <input type="date" className="form-control filter-select" aria-label="Attendance date" value={date} onChange={e => e.target.value && setDate(e.target.value)} />}<button className="btn btn-white btn-sm" onClick={() => exp('pdf')}>PDF</button><button className="btn btn-white btn-sm" onClick={() => exp('excel')}>Excel</button></div></div>{error && <ErrorBox error={error} retry={load} />} {!rows && !error ? <Loading /> : tab === 'summary' ? <MonthlyAttendanceSummary rows={rows || []} clock={clock} /> : tab === 'attendance' ? rows?.length ? <div className="table-responsive"><table className="table align-middle"><thead><tr><th>EMPLOYEE</th><th>CHECK IN</th><th>CHECK OUT</th><th>HOURS</th><th>STATUS</th><th>VERIFICATION</th>{admin && <th>ACTIONS</th>}</tr></thead><tbody>{rows.map(r => <tr key={r._id}><td><strong>{r.employee?.name}</strong><small className="d-block text-muted">{r.employee?.employeeCode}</small></td><td>{time(r.checkIn)}</td><td>{time(r.checkOut)}</td><td>{attendanceDuration(attendanceHours(r, clock) * 60)}{r.checkIn && !r.checkOut && !r.manual && <small className="d-block text-muted">In progress</small>}</td><td><Badge value={r.status} />{attendanceOvertimeMinutes(r, clock) > 0 && <><Badge value="Overtime" /><small className="d-block text-muted">{attendanceDuration(attendanceOvertimeMinutes(r, clock))} overtime</small></>}{r.manual && <small className="d-block text-muted" title={r.notes}>Manual by {r.recordedByName || r.correctedBy?.name || 'Administrator'}{(r.recordedByRole || r.correctedBy?.role) && ' (' + (r.recordedByRole || r.correctedBy?.role) + ')'}</small>}{r.lateMinutes > 0 && <small className="d-block text-muted">{attendanceDuration(r.lateMinutes)} late</small>}</td><td>{r.gpsCheckIn ? <><Badge value="GPS verified" /><small className="d-block text-muted">{r.gpsCheckIn.mode === 'anywhere' ? 'Anywhere' : r.gpsCheckIn.distance + ' m from office'} <AttendanceLocationLink location={r.gpsCheckIn} employee={r.employee?.name} />{admin && (r.selfies?.['check-in'] || r.selfies?.['check-out']) && <button type="button" className="attendance-selfie-link" title="View attendance selfies" aria-label={'View attendance selfies for ' + r.employee?.name} onClick={() => setSelfieRecord(r)}><Icon name="image-portrait" /></button>} | Accuracy {Math.round(r.gpsCheckIn.accuracy)} m</small></> : <span className="text-muted">{r.manual ? 'Manual entry' : 'Legacy record'}</span>}</td>{admin && <td><button className="icon-btn attendance-delete-icon" title="Delete attendance" aria-label={'Delete attendance for ' + r.employee?.name + ' on ' + r.date} onClick={() => setDeleting(r)}><Icon name="trash" /></button></td>}</tr>)}</tbody></table></div> : <Empty title="No attendance for this date" text="Choose another date or check in to record attendance." /> : leaves.length ? <div className="table-responsive"><table className="table align-middle"><thead><tr><th>EMPLOYEE</th><th>TYPE</th><th>DATES</th><th>DAYS</th><th>REASON</th><th>STATUS</th>{hr && <th>ACTIONS</th>}</tr></thead><tbody>{leaves.map(l => <tr key={l._id}><td>{l.employee?.name}<small className="d-block text-muted">{l.employee?.employeeCode}</small></td><td className="text-capitalize">{l.type}</td><td>{day(l.startDate)}<small className="d-block text-muted">to {day(l.endDate)}</small></td><td>{l.days}</td><td className="reason-cell">{l.reason}{l.reviewNotes && <small className="d-block text-muted">Review: {l.reviewNotes}</small>}</td><td><Badge value={l.status} /></td>{hr && <td><div className="row-actions align-items-center">
      {l.status === 'pending' && String(l.employee?._id) !== user._id && <button type="button" className="btn btn-white btn-sm" onClick={() => setReview(l)}>Review</button>}
      <button type="button" className="icon-btn attendance-delete-icon" title="Delete leave request"
        aria-label={'Delete leave request for ' + (l.employee?.name || 'employee') + ' on ' + day(l.startDate)}
        onClick={() => setDeletingLeave(l)}><Icon name="trash" /></button>
    </div></td>}</tr>)}</tbody></table></div> : <Empty title="No leave requests yet" text="A little time off begins with a leave request." />}</section><AttendanceDonut refresh={rows} selectedDate={date} onDateChange={setDate} />{admin && <OfficeLocationSettings />}{selfieRecord && <AttendanceSelfies record={selfieRecord} onClose={() => setSelfieRecord(null)} onDeleted={kind => {
      setRows(previous => previous?.map(row => row._id === selfieRecord._id ? {...row, selfies: {...row.selfies, [kind]: false}} : row));
      notify('Attendance selfie deleted.');
    }} />}{deleting && <DeleteAttendance record={deleting} onClose={() => setDeleting(null)} onDeleted={() => {
      finish();
      notify('Attendance deleted.');
    }} />}{manual && <ManualAttendance onClose={() => setManual(false)} onSaved={() => {
      finish();
      notify('Attendance correction saved.');
    }} />}{camera && <Camera kind={camera} onClose={() => setCamera(null)} onSaved={() => {
      finish();
      notify(camera === 'check-in' ? 'Checked in. Have a productive day!' : 'Checked out. See you tomorrow!');
    }} />}{leave && <LeaveForm onClose={() => setLeave(false)} onSaved={() => {
      finish();
      notify('Leave request submitted.');
    }} />}{deletingLeave && <Confirm title="Delete leave request?" confirmLabel="Delete request"
      text={<>Delete the request for <strong>{deletingLeave.employee?.name || 'this employee'}</strong> from {day(deletingLeave.startDate)} to {day(deletingLeave.endDate)}?
        {deletingLeave.status === 'approved' && deletingLeave.type !== 'unpaid' && ' The deducted days will be returned to their leave balance.'}</>}
      onClose={() => setDeletingLeave(null)} onConfirm={async () => {
        await api('/attendance/leaves/' + deletingLeave._id, {method: 'DELETE'});
        finish();
        notify('Leave request deleted.');
      }} />}{review && <Review request={review} onClose={() => setReview(null)} onSaved={() => {
      finish();
      notify('Leave request reviewed.');
    }} />}</>;
}
function LeaveForm({
  onClose,
  onSaved
}) {
  const [form, setForm] = useState({
      type: 'annual',
      startDate: today(),
      endDate: today(),
      reason: ''
    }),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  return <Modal title="Request time off" onClose={onClose}>{error && <ErrorBox error={error} />}<form onSubmit={async e => {
      e.preventDefault();
      setBusy(true);
      try {
        await api('/attendance/leaves', {
          method: 'POST',
          body: form
        });
        onSaved();
        onClose();
      } catch (err) {
        setError(err);
        setBusy(false);
      }
    }}><label htmlFor="leave-type" className="form-label">Leave type</label><select id="leave-type" className="form-select" value={form.type} onChange={e => setForm({
        ...form,
        type: e.target.value
      })}>{['annual', 'sick', 'casual', 'unpaid'].map(t => <option key={t} value={t}>{t}</option>)}</select><div className="row g-3 mt-1">{['startDate', 'endDate'].map((k, i) => <div className="col-6" key={k}><label htmlFor={k} className="form-label">{i ? 'To' : 'From'}<span className="required" aria-hidden="true"> *</span></label><input id={k} type="date" className="form-control" value={form[k]} min={i ? form.startDate : today()} onChange={e => setForm({
            ...form,
            [k]: e.target.value
          })} required /></div>)}</div><label htmlFor="leave-reason" className="form-label mt-3">Reason<span className="required" aria-hidden="true"> *</span></label><textarea id="leave-reason" className="form-control" rows={3} minLength={3} maxLength={2000} value={form.reason} required onChange={e => setForm({
        ...form,
        reason: e.target.value
      })} /><small className="text-muted">Leave is counted in calendar days. HR reviews your request.</small><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit request'}</button></div></form></Modal>;
}
function Review({
  request,
  onClose,
  onSaved
}) {
  const [notes, setNotes] = useState(''),
    [decision, setDecision] = useState('approved'),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false);
  return <Modal title={`Review leave · ${request.employee?.name}`} onClose={onClose}><p>{request.days} days · {day(request.startDate)} to {day(request.endDate)}</p><p>{request.reason}</p>{error && <ErrorBox error={error} />}<form onSubmit={async e => {
      e.preventDefault();
      setBusy(true);
      try {
        await api(`/attendance/leaves/${request._id}/review`, {
          method: 'POST',
          body: {
            decision,
            notes
          }
        });
        onSaved();
        onClose();
      } catch (err) {
        setError(err);
        setBusy(false);
      }
    }}><label className="form-label" htmlFor="review-decision">Decision</label><select className="form-select" id="review-decision" value={decision} onChange={e => setDecision(e.target.value)}><option value="approved">Approve</option><option value="rejected">Reject</option></select><label className="form-label mt-3" htmlFor="review-notes">Review notes</label><textarea className="form-control" id="review-notes" value={notes} onChange={e => setNotes(e.target.value)} maxLength={2000} /><div className="dialog-actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save decision'}</button></div></form></Modal>;
}
function MonthlyAttendanceSummary({
  rows,
  clock
}) {
  const summary = Object.values(rows.reduce((employees, row) => {
    const id = row.employee?._id;
    if (!id) return employees;
    const item = employees[id] ||= {
      name: row.employee.name,
      code: row.employee.employeeCode,
      present: 0,
      late: 0,
      absent: 0,
      on_leave: 0,
      half_day: 0,
      hours: 0,
      overtime: 0
    };
    if (row.status in item) item[row.status] += 1;
    item.hours += attendanceHours(row, clock);
    item.overtime += attendanceOvertimeMinutes(row, clock);
    return employees;
  }, {}));
  return <div className="table-responsive"><table className="table"><thead><tr><th>Employee</th><th>Present</th><th>Late</th><th>Half day</th><th>Recorded absent</th><th>On leave</th><th>Total hours</th><th>Overtime</th></tr></thead><tbody>{summary.map(row => <tr key={row.code}><td>{row.name}<small className="d-block">{row.code}</small></td><td>{row.present}</td><td>{row.late}</td><td>{row.half_day}</td><td>{row.absent}</td><td>{row.on_leave}</td><td>{row.hours.toFixed(2)}</td><td>{attendanceDuration(row.overtime)}</td></tr>)}</tbody></table><p className="text-muted px-3">Summary includes recorded attendance only. Unmarked days are not automatically counted as absent.</p></div>;
}

function AttendanceLocationLink({ location, employee }) {
  const { latitude, longitude } = location || {};
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return <a className="d-inline-flex align-items-center justify-content-center ms-1 p-1" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(latitude + ',' + longitude)} target="_blank" rel="noopener noreferrer" title="View check-in location on Google Maps" aria-label={'View ' + (employee || 'employee') + ' check-in location on Google Maps'}><Icon name="arrow-up-right-from-square" /></a>;
}

function AttendanceSelfies({record, onClose, onDeleted}) {
  const [saved, setSaved] = useState(record.selfies), [busy,setBusy] = useState(''), [error,setError] = useState(null);
  async function remove(kind) {
    if (busy) return;
    setBusy(kind); setError(null);
    try {
      await api('/attendance/' + record._id + '/selfie/' + kind, {method:'DELETE'});
      const next = {...saved, [kind]: false};
      setSaved(next); onDeleted(kind);
      if (!next['check-in'] && !next['check-out']) onClose();
    } catch(error) {setError(error);} finally {setBusy('');}
  }
  return <Modal title="Attendance selfies" onClose={() => {if (!busy) onClose();}} className="attendance-selfie-viewer"><p><strong>{record.employee?.name}</strong> - {record.employee?.employeeCode} - {day(record.date)}</p>{error && <ErrorBox error={error} />}{['check-in','check-out'].filter(kind => saved?.[kind]).map(kind => <article className="attendance-selfie-card" key={kind}><div className="d-flex justify-content-between align-items-center gap-2"><h3>{kind === 'check-in' ? 'Check-in selfie' : 'Check-out selfie'}</h3><button type="button" className="btn btn-white btn-sm text-danger" disabled={!!busy} onClick={() => remove(kind)}><Icon name="trash" /> {busy === kind ? 'Deleting...' : 'Delete selfie'}</button></div><img src={privateUrl('/attendance/' + record._id + '/selfie/' + kind)} alt={kind + ' attendance selfie of ' + record.employee?.name} onError={() => setError(Error('Selfie is unavailable. Refresh attendance and try again.'))} /></article>)}</Modal>;
}
