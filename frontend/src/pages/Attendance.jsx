import { useEffect, useState } from 'react';
import { api, download, day, time, today } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Badge, Modal, Stat, Loading, ErrorBox, Empty } from '../components/UI.jsx';
export default function Attendance() {
  const {
      monitor,
      hr,
      user,
      notify,
      setUser
    } = useApp(),
    [rows, setRows] = useState(null),
    [leaves, setLeaves] = useState([]),
    [current, setCurrent] = useState(null),
    [error, setError] = useState(null),
    [month, setMonth] = useState(today().slice(0, 7)),
    [tab, setTab] = useState('attendance'),
    [camera, setCamera] = useState(null),
    [leave, setLeave] = useState(false),
    [review, setReview] = useState(null);
  async function load() {
    setError(null);
    try {
      const [a, l, c] = await Promise.all([api('/attendance?month=' + month), api('/attendance/leaves'), api('/attendance/today')]);
      setRows(a);
      setLeaves(l);
      setCurrent(c);
    } catch (e) {
      setError(e);
    }
  }
  useEffect(() => {
    if (!monitor) load();
  }, [month]);
  if (monitor) return <Empty title="Work monitoring only" text="Your Administration role can view tasks, projects and work reports." />;
  const finish = () => {
    load();
    api('/auth/me').then(setUser).catch(setError);
  };
  async function exp(format) {
    try {
      await download(`/attendance/report/${format}?month=${month}`, `attendance-${month}.${format === 'pdf' ? 'pdf' : 'xlsx'}`);
    } catch (e) {
      setError(e);
    }
  }
  return <><PageHead eyebrow="PEOPLE OPERATIONS" title="Attendance & Leave Management" description="Attendance, time and time off — all in one place."><button className="btn btn-white" onClick={() => setLeave(true)}><Icon name="calendar-plus" /> Request leave</button><button className="btn btn-primary" disabled={!!current?.checkOut || !rows} onClick={() => setCamera(current ? 'check-out' : 'check-in')}><Icon name="camera" /> {current?.checkOut ? 'Day completed' : current ? 'Check out' : 'Check in'}</button></PageHead><div className="stats-grid"><Stat title="Today’s check-in" value={time(current?.checkIn)} icon="right-to-bracket" detail="India Standard Time" /><Stat title="Today’s check-out" value={time(current?.checkOut)} icon="right-from-bracket" detail={current?.hours ? `${current.hours} hours worked` : 'Take a moment to check your day'} tone="blue" /><Stat title="Annual leave" value={`${user.leaveBalance?.annual ?? 0} days`} icon="umbrella-beach" detail="Available annual leave" tone="amber" /><Stat title="Sick / casual leave" value={`${user.leaveBalance?.sick ?? 0} / ${user.leaveBalance?.casual ?? 0}`} icon="heart" detail="Remaining days" tone="purple" /></div><section className="panel"><div className="list-toolbar"><div className="tabs"><button className={tab === 'attendance' ? 'active' : ''} onClick={() => setTab('attendance')}>Attendance</button><button className={tab === 'leave' ? 'active' : ''} onClick={() => setTab('leave')}>Leave requests <span>{leaves.filter(l => l.status === 'pending').length}</span></button></div><div className="d-flex gap-2"><input type="month" className="form-control filter-select" aria-label="Attendance month" value={month} onChange={e => setMonth(e.target.value)} /><button className="btn btn-white btn-sm" onClick={() => exp('pdf')}>PDF</button><button className="btn btn-white btn-sm" onClick={() => exp('excel')}>Excel</button></div></div>{error && <ErrorBox error={error} retry={load} />} {!rows && !error ? <Loading /> : tab === 'attendance' ? rows?.length ? <div className="table-responsive"><table className="table align-middle"><thead><tr><th>EMPLOYEE</th><th>DATE</th><th>CHECK IN</th><th>CHECK OUT</th><th>HOURS</th><th>STATUS</th><th>VERIFICATION</th></tr></thead><tbody>{rows.map(r => <tr key={r._id}><td><strong>{r.employee?.name}</strong><small className="d-block text-muted">{r.employee?.employeeCode}</small></td><td>{day(r.date)}</td><td>{time(r.checkIn)}</td><td>{time(r.checkOut)}</td><td>{r.hours}h</td><td><Badge value={r.status} />{r.lateMinutes > 0 && <small className="d-block text-muted">{r.lateMinutes} min late</small>}</td><td><div className="d-flex gap-1">{r.inPhoto && <button className="btn btn-white btn-sm" onClick={() => download(`/attendance/${r._id}/photo/in`, 'check-in.jpg').catch(setError)}><Icon name="camera" /> In</button>}{r.outPhoto && <button className="btn btn-white btn-sm" onClick={() => download(`/attendance/${r._id}/photo/out`, 'check-out.jpg').catch(setError)}><Icon name="camera" /> Out</button>}</div></td></tr>)}</tbody></table></div> : <Empty title="A new month of possibilities" text="Attendance records will appear after your first check-in." /> : leaves.length ? <div className="table-responsive"><table className="table align-middle"><thead><tr><th>EMPLOYEE</th><th>TYPE</th><th>DATES</th><th>DAYS</th><th>REASON</th><th>STATUS</th>{hr && <th>REVIEW</th>}</tr></thead><tbody>{leaves.map(l => <tr key={l._id}><td>{l.employee?.name}<small className="d-block text-muted">{l.employee?.employeeCode}</small></td><td className="text-capitalize">{l.type}</td><td>{day(l.startDate)}<small className="d-block text-muted">to {day(l.endDate)}</small></td><td>{l.days}</td><td className="reason-cell">{l.reason}{l.reviewNotes && <small className="d-block text-muted">Review: {l.reviewNotes}</small>}</td><td><Badge value={l.status} /></td>{hr && <td>{l.status === 'pending' && String(l.employee?._id) !== user._id && <button className="btn btn-white btn-sm" onClick={() => setReview(l)}>Review</button>}</td>}</tr>)}</tbody></table></div> : <Empty title="No leave requests yet" text="A little time off begins with a leave request." />}</section>{camera && <Camera kind={camera} onClose={() => setCamera(null)} onSaved={() => {
      finish();
      notify(camera === 'check-in' ? 'Checked in. Have a productive day!' : 'Checked out. See you tomorrow!');
    }} />}{leave && <LeaveForm onClose={() => setLeave(false)} onSaved={() => {
      finish();
      notify('Leave request submitted.');
    }} />}{review && <Review request={review} onClose={() => setReview(null)} onSaved={() => {
      finish();
      notify('Leave request reviewed.');
    }} />}</>;
}
function Camera({
  kind,
  onClose,
  onSaved
}) {
  const [file, setFile] = useState(null),
    [preview, setPreview] = useState(''),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [location, setLocation] = useState(null),
    [locationNote, setLocationNote] = useState('Location is optional.');
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function submit(e) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    const body = new FormData();
    body.append('file', file);
    if (kind === 'check-in') {
      body.append('device', navigator.userAgent.slice(0, 300));
      if (location) for (const k of ['latitude', 'longitude', 'accuracy']) body.append(k, String(location[k]));
    }
    try {
      await api('/attendance/' + kind, {
        method: 'POST',
        body
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }
  return <Modal title={kind === 'check-in' ? 'Start your workday' : 'Wrap up your workday'} onClose={onClose}><p className="text-muted">Take a selfie with your phone camera, or select a JPEG/PNG photo. Your attendance photo is visible to you and HR.</p>{error && <ErrorBox error={error} />}<form onSubmit={submit}><label className="camera-box">{preview ? <img src={preview} alt="Selected attendance selfie" /> : <><Icon name="camera" /><strong>Take or choose a selfie</strong><span>JPEG or PNG · up to 5 MB</span></>}<input type="file" accept="image/jpeg,image/png" capture="user" className="visually-hidden" required={!file} onChange={e => setFile(e.target.files[0] || null)} /></label>{kind === 'check-in' && <div className="location-prompt"><button type="button" className="btn btn-white btn-sm" onClick={() => {
          if (!navigator.geolocation) {
            setLocationNote('Location is not available in this browser.');
            return;
          }
          navigator.geolocation.getCurrentPosition(p => {
            setLocation(p.coords);
            setLocationNote('Location attached.');
          }, () => setLocationNote('Location unavailable. You can still check in.'), {
            enableHighAccuracy: true,
            timeout: 10000
          });
        }}><Icon name="location-dot" /> Attach location</button><small>{locationNote}</small></div>}<div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy || !file}>{busy ? 'Saving…' : kind === 'check-in' ? 'Confirm check-in' : 'Confirm check-out'}</button></div></form></Modal>;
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
      })}>{['annual', 'sick', 'casual', 'unpaid'].map(t => <option key={t} value={t}>{t}</option>)}</select><div className="row g-3 mt-1">{['startDate', 'endDate'].map((k, i) => <div className="col-6" key={k}><label htmlFor={k} className="form-label">{i ? 'To' : 'From'}</label><input id={k} type="date" className="form-control" value={form[k]} min={i ? form.startDate : today()} onChange={e => setForm({
            ...form,
            [k]: e.target.value
          })} required /></div>)}</div><label htmlFor="leave-reason" className="form-label mt-3">Reason</label><textarea id="leave-reason" className="form-control" rows={3} minLength={3} maxLength={2000} value={form.reason} required onChange={e => setForm({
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
