import { useEffect, useState } from 'react';
import { download } from '../api.js';
import { Modal, Loading, Icon, ErrorBox } from './UI.jsx';
export default function AttendancePhoto({
  record,
  kind,
  onClose
}) {
  const [url, setUrl] = useState(''),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),[extension,setExtension]=useState('jpg');
  const endpoint = '/attendance/' + record._id + '/photo/' + kind;
  useEffect(() => {
    const controller = new AbortController();
    let active = true,
      objectUrl;
    async function load() {
      try {
        const response = await fetch('/api' + endpoint, {
          credentials: 'same-origin',
          cache: 'no-store',
          signal: controller.signal
        });
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.message || 'Unable to view this selfie.');
        }
        if (!response.headers.get('content-type')?.startsWith('image/')) throw new Error('Invalid selfie response.');
        const blob = await response.blob();
        if (!active) return;
        setExtension(blob.type==='image/png'?'png':'jpg');
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      } catch (error) {
        if (active && error.name !== 'AbortError') setError(error);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [endpoint]);
  return <Modal title={(kind === 'in' ? 'Check-in' : 'Check-out') + ' selfie - ' + (record.employee?.name || 'Employee')} onClose={onClose}>{error && <ErrorBox error={error} />}<div className="selfie-viewer">{loading ? <Loading /> : url ? <img src={url} alt={(kind === 'in' ? 'Check-in' : 'Check-out') + ' attendance selfie'} /> : <p className="text-white">Selfie unavailable.</p>}</div><p className="text-muted mt-3">{record.employee?.employeeCode} - {record.date}. Private attendance photo.</p><div className="dialog-actions"><button type="button" className="btn btn-light" onClick={onClose}>Close</button><button className="btn btn-primary" disabled={busy || !url} onClick={async () => {
        setBusy(true);
        try {
          await download(endpoint + '?download=1', (record.employee?.employeeCode || 'employee') + '-' + record.date + '-' + kind + '.' + extension);
        } catch (error) {
          setError(error);
        } finally {
          setBusy(false);
        }
      }}><Icon name="download" /> {busy ? 'Downloading...' : 'Download selfie'}</button></div></Modal>;
}
