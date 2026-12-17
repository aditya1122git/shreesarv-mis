import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../context.jsx';
import { ErrorBox, Icon, Loading } from './UI.jsx';
import LocationMap from './LocationMap.jsx';
import { currentGps } from '../utils/camera.js';
export default function OfficeLocationSettings() {
  const {
    notify
  } = useApp();
  const [policy, setPolicy] = useState(null),
    [office, setOffice] = useState({
      name: 'Shreesarv office',
      latitude: '',
      longitude: ''
    }),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(''),
    [editing, setEditing] = useState(false);
  useEffect(() => {
    api('/attendance/location-policy').then(data => {
      setPolicy(data);
      if (data.office) setOffice(data.office);
    }).catch(setError);
  }, []);
  async function locate() {
    setBusy('gps');
    setError(null);
    try {
      const gps = await currentGps();
      setOffice(previous => ({
        ...previous,
        latitude: gps.latitude,
        longitude: gps.longitude
      }));
    } catch (e) {
      setError(e);
    } finally {
      setBusy('');
    }
  }
  const selected = office.latitude !== '' && office.longitude !== '' ? {
    latitude: Number(office.latitude),
    longitude: Number(office.longitude)
  } : null;
  return <section className="panel form-panel office-location-settings mt-4"><h2>Office location & attendance access</h2><p className="text-muted">Choose the office on the map or enter coordinates. Set each employee's allowed radius in metres, or allow attendance from Anywhere.</p>{error && <ErrorBox error={error} />}<form onSubmit={async event => {
      event.preventDefault();
      if (!editing) return;
      setBusy('office');
      setError(null);
      try {
        const saved = await api('/attendance/office-location', {
          method: 'PUT',
          body: {
            name: office.name,
            latitude: Number(office.latitude),
            longitude: Number(office.longitude)
          }
        });
        setPolicy(previous => ({
          ...previous,
          office: saved
        }));
        setEditing(false);
        notify('Office location saved.');
      } catch (e) {
        setError(e);
      } finally {
        setBusy('');
      }
    }}><div className="row g-3">{[['name', 'Office name'], ['latitude', 'Latitude'], ['longitude', 'Longitude']].map(([key, title]) => <div className="col-md-4" key={key}><label htmlFor={'office-' + key} className="form-label">{title}<span className="required" aria-hidden="true"> *</span></label><input id={'office-' + key} type={key === 'name' ? 'text' : 'number'} className="form-control" readOnly={!editing || !!busy} required step="any" min={key === 'latitude' ? -90 : key === 'longitude' ? -180 : undefined} max={key === 'latitude' ? 90 : key === 'longitude' ? 180 : undefined} value={office[key]} onChange={event => setOffice({
            ...office,
            [key]: event.target.value
          })} /></div>)}</div><div className="my-3"><LocationMap office={selected} onPick={editing ? point => setOffice(previous => ({
          ...previous,
          ...point
        })) : undefined} /></div><div className="d-flex gap-2 flex-wrap">{editing && <button type="button" className="btn btn-white" disabled={!!busy} onClick={locate}><Icon name="location-crosshairs" /> Use my current location</button>}{editing ? <><button type="button" className="btn btn-light" disabled={!!busy} onClick={() => {
            setOffice(policy?.office || {
              name: 'Shreesarv office',
              latitude: '',
              longitude: ''
            });
            setEditing(false);
            setError(null);
          }}>Cancel</button><button className="btn btn-primary" disabled={!!busy}>Save</button></> : <button type="button" className="btn btn-primary" disabled={!policy || !!busy} onClick={() => setEditing(true)}>Update</button>}</div></form><h3 className="mt-4">Employee location permissions</h3>{!policy ? <Loading /> : <div className="table-responsive attendance-permissions"><table className="table align-middle"><thead><tr><th>Employee</th><th>Access</th><th>Radius (m)</th><th>Shift start (IST) *</th><th>Shift end (IST) *</th><th>Action</th></tr></thead><tbody>{policy.users?.map(person => <RadiusRow key={person._id} person={person} notify={notify} />)}</tbody></table></div>}</section>;
}
function RadiusRow({
  person,
  notify
}) {
  const initial = {
    mode: person.attendanceMode || 'office',
    radius: person.attendanceRadius ?? 20,
    shiftStart: person.shiftStart || '10:00',
    shiftEnd: person.shiftEnd || '18:00'
  };
  const [saved, setSaved] = useState(initial),
    [draft, setDraft] = useState(initial),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  const locked = !editing || busy;
  const invalid = !draft.shiftStart || !draft.shiftEnd || draft.mode === 'office' && (!Number(draft.radius) || Number(draft.radius) < .01 || Number(draft.radius) > 100000);
  const change = (key, value) => {
    if (!locked) setDraft(previous => ({
      ...previous,
      [key]: value
    }));
  };
  async function save() {
    if (!editing || busy || invalid) return;
    setBusy(true);
    setError(null);
    const body = {
      ...draft,
      radius: draft.mode === 'anywhere' ? Number(draft.radius) || 20 : Number(draft.radius)
    };
    try {
      await api('/attendance/location-policy/' + person._id, {
        method: 'PUT',
        body
      });
      setSaved(body);
      setDraft(body);
      setEditing(false);
      notify('Attendance access saved for ' + person.name);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }
  return <tr><td><strong>{person.name}</strong><small className="d-block text-muted">{person.employeeCode} - {person.role}</small>{error && <span role="alert" className="text-danger">{error.message}</span>}</td>
 <td><select className="form-select" aria-label={'Attendance access for ' + person.name} disabled={locked} value={draft.mode} onChange={event => change('mode', event.target.value)}><option value="office">Office radius</option><option value="anywhere">Anywhere</option></select></td>
 <td><input className="form-control" aria-label={'Radius in metres for ' + person.name} type="number" min="0.01" max="100000" step="any" disabled={locked || draft.mode === 'anywhere'} value={draft.radius} onChange={event => change('radius', event.target.value)} /></td>
 <td><input type="time" className="form-control" aria-label={'Shift start for ' + person.name} value={draft.shiftStart} disabled={locked} required onChange={event => change('shiftStart', event.target.value)} /></td>
 <td><input type="time" className="form-control" aria-label={'Shift end for ' + person.name} value={draft.shiftEnd} disabled={locked} required onChange={event => change('shiftEnd', event.target.value)} /></td>
 <td><div className="d-flex gap-2">{editing ? <><button type="button" className="btn btn-light btn-sm" disabled={busy} onClick={() => {
            setDraft({
              ...saved
            });
            setEditing(false);
            setError(null);
          }}>Cancel</button><button type="button" className="btn btn-primary btn-sm" disabled={busy || invalid} onClick={save}>{busy ? 'Saving...' : 'Save'}</button></> : <button type="button" className="btn btn-primary btn-sm" aria-label={'Update attendance access for ' + person.name} onClick={() => {
          setDraft({
            ...saved
          });
          setEditing(true);
          setError(null);
        }}>Update</button>}</div></td></tr>;
}
