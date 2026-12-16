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
