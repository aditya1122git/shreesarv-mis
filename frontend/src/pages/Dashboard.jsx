import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AreaChart, Area, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { api, money, day, label } from '../api.js';
import { useApp } from '../context.jsx';
import { modules } from '../../../shared/modules.js';
import { Stat, Icon, Badge, Avatar, Loading, ErrorBox, Empty } from '../components/UI.jsx';
import WorkspacePanels from '../components/WorkspacePanels.jsx';
import PortalHero from '../components/PortalHero.jsx';
const colors = ['#0756c8', '#18a8ff', '#ff8a00', '#7399d2', '#a7c3e9'];
export default function Dashboard() {
  const {
      user,
      monitor,
      canRead
    } = useApp(),
    [data, setData] = useState(null),
    [error, setError] = useState(null);
  const load = () => {
    setError(null);
    api('/dashboard').then(setData).catch(setError);
  };
  useEffect(load, []);
  if (error) return <ErrorBox error={error} retry={load} />;
  if (!data) return <Loading />;
  const total = data.taskStatus.reduce((s, r) => s + r.count, 0),
    completed = data.taskStatus.find(r => r._id === 'completed')?.count || 0;
  const stats = [...(data.employees !== null ? [{
    title: 'Active employees',
    value: data.employees,
    icon: 'users',
    detail: data.presentToday !== null ? `${data.presentToday} checked in today` : 'Across your company',
    tone: 'green'
  }] : []), {
    title: 'Active projects',
    value: data.counts.projects ?? '—',
    icon: 'folder-open',
    detail: 'Projects in your workspace',
    tone: 'blue'
  }, {
    title: 'Tasks completed',
    value: `${completed} / ${total}`,
    icon: 'circle-check',
    detail: total ? `${Math.round(completed / total * 100)}% completion rate` : 'Ready for your next assignment',
    tone: 'amber'
  }, ...(data.finance ? [{
    title: 'Revenue collected',
    value: money(data.finance.revenue),
    icon: 'indian-rupee-sign',
    detail: `${money(data.finance.outstanding)} outstanding`,
    tone: 'purple'
  }] : [{
    title: 'Daily work reports',
    value: data.counts['work-reports'] ?? 0,
    icon: 'file-lines',
    detail: 'Your work, documented',
    tone: 'purple'
  }])];
  if (data.presentToday !== null) stats.splice(1, 0, {
    title: "Present today",
    value: data.presentToday,
    icon: "user-clock",
    detail: "Attendance check-ins",
    tone: "blue"
  });
  return <><PortalHero user={user} monitor={monitor} onRefresh={load} showReports={canRead('work-reports')} />{data.demo && <div className="demo-banner"><Icon name="flask" /> Demo workspace · Sample records in a temporary database. Changes disappear when the demo stops.</div>}<div className="stats-grid">{stats.map(s => <Stat key={s.title} {...s} />)}</div><div className="dashboard-grid"><section className="panel chart-panel"><div className="panel-head"><div><h2>{data.finance ? 'Revenue & expenses' : 'Attendance overview'}</h2><p>{data.finance ? 'A six-month view of company cash flow' : 'Daily check-ins this month'}</p></div><span className="subtle-pill">{data.finance ? 'Last 6 months' : 'This month'}</span></div>{data.finance ? <><div className="chart-legend"><span><b style={{
                background: '#0756c8'
              }} /> Revenue</span><span><b style={{
                background: '#ff8a00'
              }} /> Expenses</span><strong>{money(data.finance.profit)}<small>Net cash result · all time</small></strong></div><div className="chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.finance.monthly} margin={{
                top: 15,
                right: 12,
                left: 4,
                bottom: 0
              }}><defs><linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0756c8" stopOpacity={0.18} /><stop offset="100%" stopColor="#0756c8" stopOpacity={0} /></linearGradient></defs><CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#e3ebf6" /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{
                  fontSize: 13,
                  fill: '#60718b'
                }} /><YAxis axisLine={false} tickLine={false} tickFormatter={v => v >= 1000 ? `${v / 1000}k` : v} tick={{
                  fontSize: 13,
                  fill: '#60718b'
                }} /><Tooltip formatter={v => money(v)} /><Area type="monotone" dataKey="revenue" name="Revenue" stroke="#0756c8" strokeWidth={3} fill="url(#revenueFill)" /><Area type="monotone" dataKey="expenses" name="Expenses" stroke="#ff8a00" strokeWidth={2} fill="transparent" /></AreaChart></ResponsiveContainer></div></> : data.attendance.length ? <div className="chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.attendance}><CartesianGrid strokeDasharray="3 5" vertical={false} /><XAxis dataKey="_id" tickFormatter={s => s.slice(-2)} tick={{
                fontSize: 13
              }} /><YAxis allowDecimals={false} /><Tooltip /><Area dataKey="present" name="Check-ins" stroke="#0756c8" fill="#dceaff" /><Area dataKey="late" name="Late" stroke="#d9a648" fill="transparent" /></AreaChart></ResponsiveContainer></div> : <Empty title={monitor ? 'Work monitoring is ready' : 'No attendance recorded yet'} text={monitor ? 'Use projects, tasks and daily reports to follow team progress.' : 'Check in to begin tracking attendance.'} />}</section><section className="panel"><div className="panel-head"><div><h2>Task overview</h2><p>Task completion and current status</p></div><Icon name="chart-pie" /></div>{total ? <><div className="donut"><ResponsiveContainer width="100%" height={180}><PieChart><Pie data={data.taskStatus} dataKey="count" nameKey="_id" innerRadius={62} outerRadius={82} paddingAngle={4} stroke="none">{data.taskStatus.map((r, i) => <Cell key={r._id} fill={colors[i % colors.length]} />)}</Pie><Tooltip formatter={(v, n) => [v, label(n)]} /></PieChart></ResponsiveContainer><div className="donut-label"><strong>{total}</strong><span>Total tasks</span></div></div><div className="task-legend">{data.taskStatus.map((r, i) => <div key={r._id}><span><b style={{
                  background: colors[i % colors.length]
                }} />{label(r._id)}</span><strong>{r.count}</strong></div>)}</div></> : <Empty title="A fresh start" text="Assigned tasks and their progress will appear here." />}</section></div><div className="dashboard-grid lower-grid"><section className="panel"><div className="panel-head"><div><h2>Upcoming Deadlines</h2><p>Upcoming deadlines to keep on your radar</p></div>{canRead('tasks') && <Link className="text-link" to="/modules/tasks">View all <Icon name="arrow-right" /></Link>}</div>{data.upcoming.length ? <div className="table-responsive"><table className="table align-middle"><thead><tr><th>WORK / PROJECT</th><th>ASSIGNED TO</th><th>DEADLINE</th><th>STATUS</th></tr></thead><tbody>{data.upcoming.map(r => <tr key={r._id}><td><Link className="record-title" to={'/modules/' + r.module}>{r.title}</Link><small className="d-block text-muted">{r.code} · {modules[r.module]?.singular}</small></td><td><div className="d-flex align-items-center gap-2"><Avatar name={r.assignedTo?.name} small /><span>{r.assignedTo?.name || 'Unassigned'}</span></div></td><td>{day(r.data.deadline)}</td><td><Badge value={r.data.status} /></td></tr>)}</tbody></table></div> : <Empty title="You’re all caught up" text="Future project and task deadlines will appear here." />}</section><section className="panel"><div className="panel-head"><div><h2>Recent activity</h2><p>The latest around your workspace</p></div><span className="subtle-pill">Latest</span></div><div className="activity-list">{data.activity.length ? data.activity.map((a, i) => <div className="activity-item" key={a._id}><span className={`activity-dot dot-${i % 3}`}><Icon name={a.module === 'auth' ? 'right-to-bracket' : a.action.includes('Created') ? 'plus' : 'check'} /></span><div><p><strong>{a.name}</strong> {a.action.toLowerCase()}</p><small>{label(a.module)} · {day(a.createdAt)}</small></div></div>) : <Empty title="A quiet moment" text="Your workspace activity will show up here." />}</div></section></div><section className="quick-links"><div><span className="eyebrow">QUICK ACCESS</span><h3>Company Modules</h3></div><div>{['tasks', 'projects', 'social-posts', 'work-reports'].filter(canRead).map(k => <Link key={k} to={'/modules/' + k}><Icon name={modules[k].icon} />{modules[k].label}<Icon name="arrow-up-right-from-square" /></Link>)}</div></section><WorkspacePanels /></>;
}
