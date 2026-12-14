import { Link } from 'react-router-dom';
import { Avatar, Icon } from './UI.jsx';
export default function PortalHero({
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
