import Finance from './pages/Finance.jsx';
import { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { modules } from '../../shared/modules.js';
import { api, day } from './api.js';
import { AppProvider, useApp } from './context.jsx';
import { Icon, Avatar, Loading, ErrorBox, Empty, PageHead } from './components/UI.jsx';
import Login from './pages/Login.jsx';
import OfficeAssistant from './components/OfficeAssistant.jsx';
import { WorkMonitoring } from './components/WorkMonitoring.jsx';
import Dashboard from './pages/Dashboard.jsx';
import ModulePage from './pages/ModulePage.jsx';
import Employees, { EmployeeProfile } from './pages/Employees.jsx';
import Attendance from './pages/Attendance.jsx';
import { Roles, Profile, Notifications, AuditPage } from './pages/Settings.jsx';
function Shell() {
  const {
      user,
      setUser,
      admin,
      hr,
      monitor,
      canRead,
      canManage
    } = useApp(),
    [open, setOpen] = useState(false),
    [search, setSearch] = useState(''),
    [results, setResults] = useState(null),
    [logoutError, setLogoutError] = useState(null),
    [unreadCount, setUnreadCount] = useState(0);
  const location = useLocation(),
    navigate = useNavigate();
  useEffect(() => {
    setOpen(false);
    setSearch('');
    setResults(null);
  }, [location.pathname]);
  useEffect(() => {
    let request = 0;
    const load = () => {
      const currentRequest = ++request;
      api('/notifications/unread-count').then(({count}) => {
        if (currentRequest === request) setUnreadCount(count);
      }).catch(() => {});
    };
    load();
    window.addEventListener('mis-notifications-changed', load);
    window.addEventListener('focus', load);
    return () => {
      request++;
      window.removeEventListener('mis-notifications-changed', load);
      window.removeEventListener('focus', load);
    };
  }, [location.pathname, user._id]);
  const groups = ['Workspace', 'People', 'Business', 'Media studio', 'Finance'];
  const links = Object.entries(modules).filter(([key, m]) => !m.internal && canRead(key));
  const current = links.find(([key]) => location.pathname === `/modules/${key}`)?.[1]?.label || {
    '/': 'Overview',
    '/employees': 'Employees',
    '/attendance': 'Attendance & leave',
    '/roles': 'Roles & access',
    '/notifications': 'Notifications',
    '/profile': 'My profile',
    '/audit': 'System activity'
  }[location.pathname] || (location.pathname.startsWith('/employees/') ? 'Employee profile' : 'Workspace');
  async function logout() {
    try {
      await api('/auth/logout', {
        method: 'POST'
      });
      setUser(null);
    } catch (e) {
      setLogoutError(e);
    }
  }
  return <div className="app-shell">{open && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setOpen(false)} />}<aside className={`sidebar ${open ? 'is-open' : ''}`}><NavLink className="brand" to="/"><img src="/assets/shree-logo.png" alt="Shreesarv logo" /><span className="brand-product">OFFICE<strong>MIS</strong></span></NavLink><div className="workspace-switch"><span className="workspace-monogram">S</span><div>Shreesarv Office MIS<small>Company management system</small></div></div><nav aria-label="Main navigation"><div className="nav-caption">WORKSPACE</div><NavLink to="/" end><Icon name="table-cells-large" />Overview<span className="nav-new">LIVE</span></NavLink>{groups.map(group => {
          const items = links.filter(([, m]) => m.group === group);
          return <div key={group}>{group !== 'Workspace' && (items.length > 0 || group === 'People' && (hr || monitor)) && <div className="nav-caption">{group.toUpperCase()}</div>}{group === 'Finance' && canManage('invoices') && <NavLink to="/finance"><Icon name="chart-pie" />Finance overview</NavLink>}{group === 'People' && (hr || monitor || user.role === 'Senior Manager') && <NavLink to="/employees"><Icon name="users" />Employees</NavLink>}{group === 'Workspace' && !monitor && <NavLink to="/attendance"><Icon name="user-clock" />Attendance & leave</NavLink>}{items.map(([key, m]) => <NavLink key={key} to={'/modules/' + key}><Icon name={m.icon} />{m.label}</NavLink>)}</div>;
        })}<div className="nav-caption">WORKSPACE SETTINGS</div>{admin && <><NavLink to="/roles"><Icon name="shield-halved" />Roles & access</NavLink><NavLink to="/audit"><Icon name="clock-rotate-left" />System activity</NavLink></>}<NavLink to="/notifications"><Icon name="bell" />Notifications</NavLink><NavLink to="/work-monitoring"><Icon name="chart-simple" />{monitor ? 'Work monitoring' : 'Work summary'}</NavLink><NavLink to="/profile"><Icon name="user-gear" />My profile</NavLink></nav></aside><div className="main-shell"><header className="topbar"><div className="d-flex align-items-center gap-3"><button className="icon-btn mobile-toggle" aria-label="Open navigation" onClick={() => setOpen(true)}><Icon name="bars" /></button><div className="breadcrumb-line">Workspace <Icon name="chevron-right" /> <strong>{current}</strong></div></div><form className="global-search" onSubmit={e => {
          e.preventDefault();
          setResults(links.filter(([key, m]) => m.label.toLowerCase().includes(search.toLowerCase())));
        }}><Icon name="magnifying-glass" /><input aria-label="Find a module" placeholder="Find in your workspace…" value={search} onChange={e => {
            setSearch(e.target.value);
            setResults(e.target.value ? links.filter(([, m]) => m.label.toLowerCase().includes(e.target.value.toLowerCase())) : null);
          }} />{results && <div className="search-results">{results.length ? results.map(([key, m]) => <button type="button" key={key} onClick={() => navigate('/modules/' + key)}><Icon name={m.icon} /> {m.label}</button>) : <span>No matching modules.</span>}</div>}</form><div className="top-actions"><span className="date-pill"><Icon name="calendar" />{day(new Date())}</span><NavLink to="/notifications" className="icon-btn position-relative" aria-label={unreadCount ? "Notifications, " + unreadCount + " unread" : "Notifications"}><Icon name="bell" />{unreadCount > 0 && <span aria-hidden="true" className="alert-count">{unreadCount}</span>}</NavLink><button className="top-avatar" aria-label="Open profile" onClick={() => navigate('/profile')}><Avatar name={user.name} employee={user} small /></button><button className="icon-btn" aria-label="Sign out" onClick={logout}><Icon name="arrow-right-from-bracket" /></button></div></header><main className="page-content">{logoutError && <ErrorBox error={logoutError} />}<Outlet /></main><footer className="app-footer"><span>© {new Date().getFullYear()} Shreesarv Intelligence Tech Pvt. Ltd. All Rights Reserved.</span><span><span className="live-dot" /> Shreesarv Office MIS</span></footer><OfficeAssistant /></div></div>;
}
function NotFound() {
  return <><PageHead title="Page not found" /><Empty title="This page has moved" text="Use the navigation to return to your workspace." action={<NavLink className="btn btn-primary" to="/">Back to overview</NavLink>} /></>;
}
export default function App() {
  const [user, setUser] = useState(null),
    [loading, setLoading] = useState(true);
  useEffect(() => {
    api('/auth/me').then(setUser).catch(() => {}).finally(() => setLoading(false));
    const expired = () => setUser(null);
    window.addEventListener('mis-session-expired', expired);
    return () => window.removeEventListener('mis-session-expired', expired);
  }, []);
  if (loading) return <Loading />;
  if (!user) return <Login onLogin={setUser} />;
  return <AppProvider user={user} setUser={setUser}><BrowserRouter><Routes><Route element={<Shell />}><Route index element={<Dashboard />} /><Route path="modules/:module" element={<ModulePage />} /><Route path="employees" element={<Employees />} /><Route path="employees/:id" element={<EmployeeProfile />} /><Route path="work-monitoring" element={<WorkMonitoring />} /><Route path="attendance" element={<Attendance />} /><Route path="roles" element={<Roles />} /><Route path="profile" element={<Profile />} /><Route path="notifications" element={<Notifications />} /><Route path="finance" element={<Finance />} /><Route path="audit" element={<AuditPage />} /><Route path="login" element={<Navigate to="/" replace />} /><Route path="*" element={<NotFound />} /></Route></Routes></BrowserRouter></AppProvider>;
}
