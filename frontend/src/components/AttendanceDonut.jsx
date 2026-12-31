import { useEffect, useRef, useState } from 'react';
import { Chart, DoughnutController, ArcElement, Tooltip } from 'chart.js';
import { api, today } from '../api.js';
import { useApp } from '../context.jsx';
import { ErrorBox, Loading, Icon } from './UI.jsx';
Chart.register(DoughnutController, ArcElement, Tooltip);
const overview = [['present', 'Present', '#0879ed'], ['absent', 'Absent', '#e54d65']];
const breakdown = [['present', 'On Time', '#0879ed'], ['late', 'Late', '#ff9800'], ['half_day', 'Half Day', '#8d63d7']];
export default function AttendanceDonut({ refresh, selectedDate, onDateChange }) {
  const { admin, hr, user } = useApp();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [employee, setEmployee] = useState(hr ? '' : user._id);
  const [data, setData] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [error, setError] = useState(null);
  const [details, setDetails] = useState(false);
  const canvas = useRef(null);
  const daily = admin && !employee;
  const statuses = details ? breakdown : overview;
  const chartCounts = data ? details ? data.counts : {present: data.presentTotal, absent: data.absentTotal} : null;
  const total = data ? details ? data.presentTotal : data.total : 0;
  useEffect(() => {
    let active = true;
    setError(null); setData(null); setDetails(false);
    const load = () => api('/attendance/stats?' + new URLSearchParams({...(daily ? {date: selectedDate} : {month}), ...(employee ? {employee} : {})})).then(result => {
      if (active) {setError(null); setData(result); setEmployees(result.employees);}
    }).catch(error => {if (active) setError(error);});
    load();
    const timer = setInterval(load, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [daily, selectedDate, month, employee, refresh]);
  useEffect(() => {
    if (!data || !canvas.current) return;
    const chart = new Chart(canvas.current, {
      type: 'doughnut',
      data: {labels: statuses.map(([, label]) => label), datasets: [{data: total ? statuses.map(([key]) => chartCounts[key]) : statuses.map((_, i) => i === 0 ? 1 : 0), backgroundColor: total ? statuses.map(([, , color]) => color) : ['#e8eff9'], borderWidth: 5, borderColor: '#ffffff', borderRadius: 8, hoverOffset: total ? 7 : 0}]},
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '77%',
        animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : {duration: 650},
        onClick: (_event, elements) => {if (!details && data.presentTotal > 0 && elements[0]?.index === 0) setDetails(true);},
        onHover: (_event, elements) => {if (canvas.current) canvas.current.style.cursor = !details && data.presentTotal > 0 && elements[0]?.index === 0 ? 'pointer' : 'default';},
        plugins: {tooltip: {enabled: total > 0, backgroundColor: '#041d3b', titleFont: {family: 'Poppins'}, bodyFont: {family: 'Poppins'}, callbacks: {label: context => ' ' + context.raw + ' (' + Math.round(context.raw / total * 100) + '%)'}}}
      }
    });
    return () => chart.destroy();
  }, [data, details]);
  return <section className="panel attendance-insights mt-4" aria-label="Attendance analytics">
    <div className="panel-head flex-wrap gap-3"><div><span className="attendance-insights-eyebrow">ATTENDANCE INSIGHTS</span><h2>{details ? 'Present attendance breakdown' : 'Attendance overview'}</h2><p>{daily ? 'Daily attendance by employee' : 'Monthly attendance by employee'}</p></div>
      <div className="d-flex gap-2 flex-wrap">{daily ? <input className="form-control filter-select" type="date" aria-label="Attendance chart date" value={selectedDate} onChange={event => event.target.value && onDateChange(event.target.value)} /> : <input className="form-control filter-select" type="month" aria-label="Attendance chart month" value={month} onChange={event => event.target.value && setMonth(event.target.value)} />}
        {hr && <select className="form-select filter-select" aria-label="Attendance chart employee" value={employee} onChange={event => {
          if (admin && !employee && event.target.value) setMonth((selectedDate || today()).slice(0, 7));
          setEmployee(event.target.value);
        }}><option value="">All employees</option>{employees.map(person => <option key={person._id} value={person._id}>{person.employeeCode} - {person.name}</option>)}</select>}
      </div>
    </div>
    {error ? <div className="p-4"><ErrorBox error={error} /></div> : !data ? <Loading /> : <div className="attendance-insights-body">
      <div className="attendance-donut-wrap"><canvas ref={canvas} role="img" aria-label={(details ? 'Present breakdown' : 'Attendance distribution') + ' for ' + (daily ? selectedDate : month) + ': ' + statuses.map(([key, label]) => label + ' ' + chartCounts[key]).join(', ')} /><div className="attendance-donut-center"><strong>{total}</strong><span>{details ? 'Present' : daily ? 'Employees' : employee ? 'Days' : 'Employee days'}</span></div></div>
      <div className="attendance-insights-legend">
        {details && <button type="button" className="btn btn-white btn-sm mb-3" onClick={() => setDetails(false)}><Icon name="arrow-left" /> Back to overview</button>}
        {statuses.map(([key, label, color]) => <div className="attendance-insights-row" key={key}><span><i style={{backgroundColor: color}} />{!details && key === 'present' ? <button className="attendance-breakdown-link" type="button" disabled={!data.presentTotal} onClick={() => setDetails(true)}>Present <Icon name="chevron-right" /></button> : label}</span><strong>{chartCounts[key]}</strong><small>{total ? Math.round(chartCounts[key] / total * 100) : 0}%</small></div>)}
        {!details && (admin || data.counts.on_leave > 0) && <div className="attendance-insights-row">
          <span><i style={{backgroundColor: "#8d63d7"}} /><span>On Leave{admin && <small className="d-block text-start">Included in Absent</small>}</span></span>
          <strong>{data.counts.on_leave}</strong>
          <small>{admin && total > 0 ? Math.round(data.counts.on_leave / total * 100) + "%" : ""}</small>
        </div>}
      </div>
    </div>}
  </section>;
}
