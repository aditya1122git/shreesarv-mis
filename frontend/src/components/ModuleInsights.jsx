import { useEffect, useState } from 'react';
import { BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { api, label } from '../api.js';
import { Stat, ErrorBox } from './UI.jsx';
export default function ModuleInsights({
  module,
  query,
  refresh
}) {
  const [data, setData] = useState(null),
    [error, setError] = useState(null);
  useEffect(() => {
    let active = true;
    api('/records/' + module + '/summary?' + query).then(data => {
      if (active) {
        setData(data);
        setError(null);
      }
    }).catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [module, query, refresh]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;
  const social = ['social-accounts', 'social-metrics', 'social-posts', 'facebook-pages'].includes(module);
  const daily = Object.values((data.daily || []).reduce((rows, entry) => {
    const date = entry._id.date;
    if (!date) return rows;
    rows[date] ||= {
      date
    };
    rows[date][entry._id.platform] = entry.reach;
    return rows;
  }, {})).sort((a, b) => a.date.localeCompare(b.date));
  const metrics = module === 'social-metrics' || module === 'social-posts';
  const stats = social ? [{
    title: 'Accounts / records',
    value: data.total,
    icon: 'share-nodes'
  }, {
    title: metrics ? 'Total reach' : 'Followers',
    value: metrics ? data.totals.reach : data.totals.followers,
    icon: 'chart-line'
  }, {
    title: metrics ? 'Impressions' : 'Active accounts',
    value: metrics ? data.totals.impressions : data.statuses.find(row => row._id === 'active')?.count || 0,
    icon: 'eye'
  }] : module === 'media-reports' ? [{
    title: 'Media stories',
    value: data.total,
    icon: 'newspaper'
  }, {
    title: 'Published / approved',
    value: data.statuses.filter(row => ['published', 'approved'].includes(row._id)).reduce((sum, row) => sum + row.count, 0),
    icon: 'circle-check'
  }, {
    title: 'Recorded views',
    value: data.totals.views,
    icon: 'eye'
  }] : [{
    title: 'Video assignments',
    value: data.total,
    icon: 'film'
  }, {
    title: 'Delivered / completed',
    value: data.statuses.filter(row => ['delivered', 'completed'].includes(row._id)).reduce((sum, row) => sum + row.count, 0),
    icon: 'circle-check'
  }, {
    title: 'Revisions requested',
    value: data.statuses.filter(row => ['revision', 'revision_required'].includes(row._id)).reduce((sum, row) => sum + row.count, 0),
    icon: 'rotate-left'
  }];
  if(module === 'media-reports') stats.push({title:'Videos delivered',value:data.totals.videosDelivered||0,icon:'film'});
  return <section className="legacy-insights"><div className="stats-grid">{stats.map(stat => <Stat key={stat.title} {...stat} detail="Filtered, authorized records" />)}</div>{module === 'media-reports' && data.coverage?.length>0 && <section className="panel p-4 mb-3"><h3>Social media coverage</h3><div className="coverage-grid">{data.coverage.map(row=><article className="coverage-card" key={row._id}><h4>{row._id}</h4><p>{row.likes} likes / {row.comments} comments</p><p>{row.shares} {row._id==='X'?'reposts':'shares'} / {row.reach} {row._id==='X'?'views':'reach'}{row._id==='X'?' / '+row.quotes+' quotes':''}</p></article>)}</div></section>}{module === 'social-metrics' && data.platforms.length > 0 && <div className="panel p-3 mt-3"><h3>Platform reach comparison</h3><p className="text-muted">Facebook, Instagram and X - manually recorded metrics</p><div className="chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={data.platforms.map(row => ({
            ...row,
            name: label(row._id)
          }))}><CartesianGrid strokeDasharray="3 4" vertical={false} /><XAxis dataKey="name" /><YAxis /><Tooltip /><Bar dataKey="reach" fill="#086bd9" name="Reach" /><Bar dataKey="impressions" fill="#ff8a00" name="Impressions" /></BarChart></ResponsiveContainer></div></div>}{module === 'social-metrics' && daily.length > 0 && <div className="panel p-3 mt-3"><h3>Daily platform reach history</h3><div className="chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={daily}><CartesianGrid strokeDasharray="3 4" vertical={false} /><XAxis dataKey="date" tickFormatter={date => date.slice(5)} /><YAxis /><Tooltip />{['Facebook', 'Instagram', 'X'].map((platform, index) => <Bar key={platform} dataKey={platform} fill={['#086bd9', '#ff8a00', '#6185b3'][index]} />)}</BarChart></ResponsiveContainer></div></div>}</section>;
}
