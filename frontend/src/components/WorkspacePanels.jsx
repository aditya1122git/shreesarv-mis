import { Avatar, Icon } from './UI.jsx';
import VideoLogs,{VideoAssignments} from './VideoLogs.jsx';
import DailyWorkPanel from './DailyWorkPanel.jsx';
import { Link } from 'react-router-dom';
import { useApp } from '../context.jsx';
import { MySocialAccounts } from './SocialProfiles.jsx';
import { WorkMonitoring } from './WorkMonitoring.jsx';
import ModuleInsights from './ModuleInsights.jsx';
export default function WorkspacePanels({
  refresh = 0
}) {
  const {
    user,
    hr,
    monitor,
    canRead
  } = useApp();
  const roleModules = user.role === 'Social Media Handler' || user.role === 'Social Media Manager' ? ['social-metrics'] : user.role === 'Video Editor' ? ['video-projects'] : user.role === 'Media Person' ? ['media-reports', 'social-metrics'] : hr ? ['social-metrics', 'video-projects'] : [];
  return <>{user.role === 'Video Editor' && <><VideoAssignments/><VideoLogs/></>}<DailyWorkPanel /><MySocialAccounts employeeId={user._id} />{roleModules.filter(canRead).map(module => <section key={module} className="mt-4"><Link className="text-link" to={'/modules/' + module}>Open {module.replaceAll('-', ' ')} workspace</Link><ModuleInsights module={module} query="" refresh={refresh} /></section>)}{(hr || monitor || user.role === 'Senior Manager') && <WorkMonitoring compact />}</>;
}

export function PortalHero({
  user,
  monitor,
  onRefresh,
  showReports
}) {
  return <section className="portal-hero">
      <div className="hero-kicker">{monitor ? 'ADMINISTRATION' : user.role.toUpperCase()} <span>/</span> OFFICE MIS</div>
      <h1>Welcome, <span>{user.name.split(' ')[0]}.</span></h1>
      <p>Your people. Your projects. <strong>One connected workspace.</strong></p>
      <div className="hero-person">
        <Avatar name={user.name} />
        <div><strong>{user.name}</strong><span>{user.email}</span></div>
        <span className="hero-role"><Icon name={monitor ? 'eye' : 'shield-halved'} />{monitor ? 'Read only' : user.role}</span>
      </div>
      <div className="hero-actions">
        {showReports && <Link to="/modules/work-reports" className="btn btn-primary"><Icon name="file-lines" /> Work reports <Icon name="arrow-up-right-from-square" /></Link>}
        <button className="btn btn-hero" onClick={onRefresh}><Icon name="arrows-rotate" /> Refresh overview</button>
      </div>
    </section>;
}
