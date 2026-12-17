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
    [busy, setBusy] = useState('');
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
        notify('Office location saved.');
      } catch (e) {
        setError(e);
      } finally {
        setBusy('');
      }
    }}><div className="row g-3">{[['name', 'Office name'], ['latitude', 'Latitude'], ['longitude', 'Longitude']].map(([key, title]) => <div className="col-md-4" key={key}><label htmlFor={'office-' + key} className="form-label">{title}</label><input id={'office-' + key} type={key === 'name' ? 'text' : 'number'} className="form-control" required step="any" min={key === 'latitude' ? -90 : key === 'longitude' ? -180 : undefined} max={key === 'latitude' ? 90 : key === 'longitude' ? 180 : undefined} value={office[key]} onChange={event => setOffice({
            ...office,
            [key]: event.target.value
          })} /></div>)}</div><div className="my-3"><LocationMap office={selected} onPick={point => setOffice(previous => ({
          ...previous,
          ...point
        }))} /></div><div className="d-flex gap-2 flex-wrap"><button type="button" className="btn btn-white" disabled={!!busy} onClick={locate}><Icon name="location-crosshairs" /> Use my current location</button><button className="btn btn-primary" disabled={!!busy}>Save office location</button></div></form><h3 className="mt-4">Employee location permissions</h3><p className="text-muted">Office access defaults to 20 m. Attendance uses the distance from the office; reported GPS accuracy is recorded separately. Anywhere still requires a fresh GPS reading.</p>{!policy ? <Loading /> : <div className="table-responsive attendance-permissions"><table className="table align-middle"><thead><tr><th>Employee</th><th>Access</th><th>Radius (m)</th><th>Action</th></tr></thead><tbody>{policy.users?.map(person => <RadiusRow key={person._id} person={person} notify={notify} />)}</tbody></table></div>}</section>;
}
function RadiusRow({
  person,
  notify
}) {
  const [mode, setMode] = useState(person.attendanceMode || 'office'),
    [radius, setRadius] = useState(person.attendanceRadius ?? 20),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(null);
  return <tr><td><strong>{person.name}</strong><small className="d-block text-muted">{person.employeeCode} - {person.role}</small>{error && <span role="alert" className="text-danger">{error.message}</span>}</td><td><select className="form-select" aria-label={'Attendance access for ' + person.name} value={mode} onChange={event => setMode(event.target.value)}><option value="office">Office radius</option><option value="anywhere">Anywhere</option></select></td><td><input className="form-control" aria-label={'Radius in metres for ' + person.name} type="number" min="0.01" max="100000" step="any" disabled={mode === 'anywhere'} value={radius} onChange={event => setRadius(event.target.value)} /></td><td><button className="btn btn-white btn-sm" disabled={busy || mode === 'office' && (!Number(radius) || Number(radius) < 0.01 || Number(radius) > 100000)} onClick={async () => {
        setBusy(true);
        setError(null);
        try {
          await api('/attendance/location-policy/' + person._id, {
            method: 'PUT',
            body: {
              mode,
              radius: mode === 'anywhere' ? Number(radius) || 20 : Number(radius)
            }
          });
          notify('Attendance access saved for ' + person.name);
        } catch (e) {
          setError(e);
        } finally {
          setBusy(false);
        }
      }}>{busy ? 'Saving...' : 'Save'}</button></td></tr>;
}
