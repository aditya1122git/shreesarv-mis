import { useState, useEffect } from 'react';
import { api, today } from '../api.js';
import { Icon, ErrorBox } from './UI.jsx';
export default function ContentCalendar({
  onSelect,
  refresh
}) {
  const [month, setMonth] = useState(today().slice(0, 7)),
    [rows, setRows] = useState([]),
    [error, setError] = useState(null),
    [total, setTotal] = useState(0);
  useEffect(() => {
    let active = true;
    api('/records/social-posts?' + new URLSearchParams({
      from: month + '-01',
      to: month + '-' + new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate(),
      limit: '100'
    })).then(r => {
      if (active) {
        setRows(r.rows);
        setTotal(r.total);
        setError(null);
      }
    }).catch(e => active && setError(e));
    return () => {
      active = false;
    };
  }, [month, refresh]);
  const [year, mon] = month.split('-').map(Number),
    start = (new Date(year, mon - 1, 1).getDay() + 6) % 7,
    days = new Date(year, mon, 0).getDate();
  function move(by) {
    const d = new Date(Date.UTC(year, mon - 1 + by, 1));
    setMonth(d.toISOString().slice(0, 7));
  }
  return <section className="panel content-calendar"><div className="panel-head"><div><h2>Content calendar</h2><p>Your publishing plan, one day at a time.</p></div><div className="calendar-controls"><button className="icon-btn" aria-label="Previous month" onClick={() => move(-1)}><Icon name="chevron-left" /></button><input type="month" className="form-control filter-select" aria-label="Calendar month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} /><button className="icon-btn" aria-label="Next month" onClick={() => move(1)}><Icon name="chevron-right" /></button></div></div>{error && <ErrorBox error={error} />}<div className="calendar-grid">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="calendar-weekday">{d}</div>)}{Array.from({
        length: start
      }, (_, i) => <div className="calendar-day blank" key={'blank-' + i} />)}{Array.from({
        length: days
      }, (_, i) => {
        const date = month + '-' + String(i + 1).padStart(2, '0');
        return <div className={`calendar-day ${date === today() ? 'is-today' : ''}`} key={date}><span>{i + 1}</span>{rows.filter(r => r.data.scheduledDate === date).map(r => <button key={r._id} title={r.title} onClick={() => onSelect(r)}><b>{r.data.platform}</b>{r.title}</button>)}</div>;
      })}</div>{total > 100 && <p className="permission-note">Showing the latest 100 entries. Use the searchable list below to find additional content.</p>}</section>;
}
