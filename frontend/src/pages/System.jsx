import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Stat, ErrorBox, Empty, Loading, Modal, Badge } from '../components/UI.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
export function SystemOverview() {
  const {
      admin
    } = useApp(),
    [data, setData] = useState(null),
    [error, setError] = useState(null),
    [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (admin) api('/system-overview').then(setData).catch(setError);
  }, [admin, refresh]);
  if (!admin) return <Empty title="Administrator access required" />;
  return <><PageHead title="System overview" description="Live MIS service and database status."><button className="btn btn-white" onClick={() => setRefresh(value => value + 1)}>Refresh status</button></PageHead>{error && <ErrorBox error={error} />} {!data && !error ? <Loading /> : data && <><div className="stats-grid"><Stat title="API service" value="Online" icon="server" detail={data.service} /><Stat title="Database" value={data.database} icon="database" detail="MongoDB" /><Stat title="Environment" value={data.environment} icon="sliders" detail={data.node} /><Stat title="Service uptime" value={Math.floor(data.uptime / 60) + ' min'} icon="clock" detail="Since the last backend start" /></div><section className="panel p-4"><h2>Workspace activity</h2><p>{data.employees} employee accounts and {data.modules.length} modules with saved records.</p><p className="text-muted">Checked at {new Date(data.time).toLocaleString()}</p></section></>}</>;
}
export function DesignSystem() {
  const {
      admin
    } = useApp(),
    [open, setOpen] = useState(false);
  if (!admin) return <Empty title="Administrator access required" />;
  return <><PageHead title="Interface guide" description="Shreesarv colours, typography and shared controls." /><section className="panel p-4"><h2>Poppins typography</h2><p>Clear labels, readable forms and consistent cards across the MIS.</p><div className="d-flex gap-3 flex-wrap mb-4">{[['Navy', '#041d3b'], ['Blue', '#086bd9'], ['Orange', '#ff8a00']].map(([name, color]) => <span key={name} style={{
          borderLeft: '24px solid ' + color,
          padding: '8px 16px'
        }}>{name}</span>)}</div><div className="d-flex gap-3 flex-wrap"><button className="btn btn-primary" onClick={() => setOpen(true)}>Open example card</button><button className="btn btn-white" disabled>Disabled action</button>{['active', 'pending', 'completed', 'rejected'].map(value => <Badge key={value} value={value} />)}</div></section>{open && <Modal title="Shared form controls" onClose={() => setOpen(false)}><label className="form-label" htmlFor="guide-name">Name</label><input id="guide-name" className="form-control mb-3" placeholder="Example field" /><label className="form-label" htmlFor="guide-password">Password visibility</label><PasswordInput id="guide-password" /><div className="dialog-actions"><button className="btn btn-primary" onClick={() => setOpen(false)}>Done</button></div></Modal>}</>;
}
