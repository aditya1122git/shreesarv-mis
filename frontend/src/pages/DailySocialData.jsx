import { socialPlatforms, socialMetricFields, socialCommentLinkGroups, socialHttpLinks } from '../../../shared/modules.js';
import BulkDailyForm from '../components/BulkDailyForm.jsx';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BarChart, Bar, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { api, download, day, today } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Icon, Confirm, Loading, ErrorBox, Empty, Modal } from '../components/UI.jsx';
import { AccountDropdown, FilterPopover, PlatformDropdown, SocialPlatformIcon, formatSocialAccountName, formatSocialHandle, accountKey } from '../components/SocialProfiles.jsx';
import SocialMetricForm, { socialEntryFields } from '../components/SocialMetricForm.jsx';
import RecordDetail from '../components/RecordDetail.jsx';
const platforms = socialPlatforms;
const metrics = [['posts','Posts'],['followers','Followers'],['likes','Likes'],['positiveComments','+ve Comments'],['negativeComments','-ve Comments'],['reach','Reach']];
const recordColumns = [
  ['posts', 'Posts'],
  ['postLinks', 'Post Links'],
  ['positiveComments', '+ve Comments'],
  ['negativeComments', '-ve Comments'],
  ['commentLinks', 'Comment Links']
];
const recordColumnKeys = new Set(recordColumns.map(([key]) => key));
const chartSeries = [
  {key: 'Facebook', platform: 'Facebook', label: 'Facebook reach', color: '#1877f2'},
  {key: 'Instagram', platform: 'Instagram', label: 'Instagram reach', color: '#d7378c'},
  {key: 'X', platform: 'X', label: 'X reach', color: '#173355'},
  {key: 'XViews', platform: 'X', label: 'X views', color: '#a85700'},
  {key: 'YouTube', platform: 'YouTube', label: 'YouTube views', color: '#ed3030'}
];
const number = value => Number(value || 0).toLocaleString('en-IN');
const formatDate = date => date.split('-').reverse().join('-');

function socialQuery({platform, source, period: {from, to}}) {
  const [kind, id] = source.split(':');
  return new URLSearchParams({platform, from, to, ...(id && {[kind === 'page' ? 'pageId' : 'account']: id})}).toString();
}

function downloadSocialReport(format, query) {
  return download('/records/social-metrics/export/' + format + '?' + query,
    'daily-social-data.' + (format === 'pdf' ? 'pdf' : 'xlsx'));
}
export default function DailySocialData() {
  const {
      canRead,
      canWrite,
      canManage,
      notify
    } = useApp(),
    module = 'social-metrics';
  const allowed = canRead(module),
    write = canWrite(module),
    manager = canManage(module);
  const [params] = useSearchParams();
  const [data, setData] = useState(null),
    [cards, setCards] = useState(null),
    [error, setError] = useState(null),
    [busy, setBusy] = useState(false),
    [accounts, setAccounts] = useState(null),
    [accountError, setAccountError] = useState(null),
    [filters, setFilters] = useState(() => {
      const date = today();
      return {platform: '', source: '', period: {from: date, to: date}};
    }),
    [reportOpen, setReportOpen] = useState(false),
    [page, setPage] = useState(1),
    [refresh, setRefresh] = useState(0),
    [form, setForm] = useState(null),
    [detail, setDetail] = useState(null),
    [linkSelection, setLinkSelection] = useState(null),
    [archive, setArchive] = useState(null),[bulk,setBulk]=useState(false);
  const query = socialQuery(filters);
  const recordsQuery = query + '&page=' + page;
  const reload = () => setRefresh(value => value + 1);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setData(null);
    setError(null);
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const data = await api('/records/social-metrics?' + recordsQuery);
        if (active) {
          setData(data);
          setError(null);
        }
      } catch (error) {
        if (active) setError(error);
      } finally {
        if (active) setBusy(false);
      }
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [recordsQuery, refresh, allowed]);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api('/records/social-metrics/summary').then(result => {if (active) setCards(result);}).catch(error => {if (active) setError(error);});
    return () => {active = false;};
  }, [refresh, allowed]);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api('/records/social-metrics/accounts').then(options => {
      if (!active) return;
      setAccounts(options);
      setAccountError(null);
      setFilters(current => current.source && !options.some(item => current.source === accountKey(item))
        ? {...current, source: ''} : current);
    }).catch(error => {if (active) setAccountError(error);});
    return () => {active = false;};
  }, [refresh, allowed]);
  async function open(record) {
    try {
      setDetail(await api('/records/social-metrics/' + record._id));
    } catch (error) {
      setError(error);
    }
  }
  useEffect(() => {
    if(allowed && write && params.get('source')) setForm({record:null,platform:'',source:params.get('source')});
    if (allowed && params.get('record')) open({
      _id: params.get('record')
    });
  }, [params, allowed]);
  const saved = () => {
    setPage(1);
    reload();
    notify('Daily social data saved.');
  };
  async function exportData(format) {
    try {
      await downloadSocialReport(format, query);
    } catch (error) {
      setError(error);
    }
  }
  const {platform} = filters;
  const metricsByPlatform = platform ? socialEntryFields(platform) : socialMetricFields.filter(([key]) =>
    platforms.some(name => socialEntryFields(name).some(([field]) => field === key)));
  const columns = [...recordColumns, ...metricsByPlatform.filter(([key]) => !recordColumnKeys.has(key))];
  if (!allowed) return <Empty title="Access restricted" text="Daily social data is outside your role permissions." />;
  return <><PageHead eyebrow="MEDIA STUDIO" title="Daily Social Data" description="Track Facebook, Instagram, X and YouTube performance using your assigned accounts.">
    <div className="social-page-actions">
      <div className="social-primary-actions">
        {write && <button type="button" className="btn btn-primary" onClick={() => setForm({record: null, platform: ''})}>
          <Icon name="plus" /> Add Daily Data
        </button>}
        <button type="button" className="btn btn-primary" onClick={() => setReportOpen(true)}>
          <Icon name="download" /> Download Report
        </button>
      </div>
      <div className="social-secondary-actions">
        <button type="button" className="btn btn-primary social-icon-action" disabled={busy} onClick={reload}
          title="Refresh" aria-label="Refresh"><Icon name="arrows-rotate" /></button>
        {write && <button type="button" className="btn btn-primary social-icon-action" onClick={() => setBulk(true)}
          title="Add multiple accounts / Pages" aria-label="Add multiple accounts / Pages"><Icon name="layer-group" /></button>}
      </div>
    </div>
  </PageHead>
  {error && <ErrorBox error={error} retry={reload} />}
  {bulk && <BulkDailyForm module="social-metrics" onClose={() => setBulk(false)} onSaved={saved} />}
  {reportOpen && <DownloadReport initialFilters={filters} accounts={accounts} accountError={accountError}
    onClose={() => setReportOpen(false)} />}
  <div className="social-platform-grid">{platforms.map(name => {
        const row = cards?.platforms?.find(row => row._id === name);
        return <section className={'panel social-platform-card platform-card-' + name.toLowerCase()} key={name}><header><div className="platform-cell"><span className={'platform-badge platform-' + name.toLowerCase()}><SocialPlatformIcon platform={name} /></span><div><h2>{name === 'X' ? 'X (Twitter)' : name}</h2><small>{number(row?.count)} daily records</small></div></div>{write && <button className="btn btn-primary btn-sm" onClick={() => setForm({
              record: null,
              platform: name
            })}><Icon name="plus" /> Add {name}</button>}</header><div className="platform-metric-grid">{(name === 'YouTube' ? [['posts','Videos'],['followers','Subscribers'],['views','Views'],['likes','Likes'],['positiveComments','+ve Comments'],['negativeComments','-ve Comments']] : metrics).map(([key, label]) => <div key={key}><span>{label}</span><strong>{number(row?.[key])}</strong></div>)}</div><div className="platform-secondary">{(name==='YouTube'?[['comments','Total comments'],['shares','Shares'],['followersGained','Subscribers gained']]:name==='X'?[['views','Views'],['quotes','Quotes'],['reposts','Reposts']]:[['shares','Shares'],['engagements','Engagements'],['followersGained','Followers gained']]).map(([key,title])=><span key={key}>{title}<strong>{number(row?.[key])}</strong></span>)}</div></section>;
      })}</div><section className="panel social-data-filters">
  {accountError && <ErrorBox error={accountError} retry={reload} />}
  <SocialFilters accounts={accounts} error={accountError} value={filters} onChange={value => {
    setFilters(value);
    setPage(1);
  }}>
    <ExportActions onDownload={exportData} />
  </SocialFilters>
<div className="mt-4">
  <div className="social-records-toolbar"><h2>Daily Platform Records</h2>
    <p className="mb-0 text-muted">{number(data?.total)} entries {busy ? " - refreshing..." : ""}</p>
  </div>
  {!data && !error ? <Loading /> : data?.rows.length ? <>
    <div className="table-responsive">
      <table className="table align-middle social-metric-table">
        <thead><tr>
          <th>Date</th><th>Platform</th><th>Account &amp; Profile</th>
          {columns.map(([key, label]) => <th key={key}>{label.toUpperCase()}</th>)}
          <th>Daily Work Notes</th><th>Actions</th>
        </tr></thead>
        <tbody>{data.rows.map(record => {
          const {platform, entryDate, url, username, description} = record.data;
          const allowedMetrics = new Set(socialEntryFields(platform).map(([key]) => key));
          return <tr key={record._id}>
            <td>{day(entryDate)}</td>
            <td>{platform ? <span className={'platform-badge platform-' + platform.toLowerCase()} title={platform}>
              <span className="visually-hidden">{platform}</span><SocialPlatformIcon platform={platform} />
            </span> : '-'}</td>
            <td><button className="record-title" onClick={() => open(record)}>{record.title}</button>
              {url && <a className="account-profile-link" href={url} target="_blank" rel="noopener noreferrer">
                {formatSocialHandle(username) || 'Open profile'} <Icon name="arrow-up-right-from-square" />
              </a>}
            </td>
            {columns.map(([key]) => <td key={key}>
              {key === 'postLinks' || key === 'commentLinks'
                ? <RecordLinksButton record={record} kind={key === 'postLinks' ? 'Post' : 'Comment'} onOpen={setLinkSelection} />
                : allowedMetrics.has(key) && record.data[key] !== undefined ? number(record.data[key]) : '-'}
            </td>)}
            <td><div className="text-wrap text-break" style={{minWidth: "12rem"}}>{description || '-'}</div></td>
            <td><div className="row-actions">
              <button className="icon-btn" aria-label={'View ' + record.title} onClick={() => open(record)}><Icon name="eye" /></button>
              {write && <button className="icon-btn" aria-label={'Edit ' + record.title} onClick={() => setForm({record, platform: ''})}>
                <Icon name="pen" />
              </button>}
              {manager && <button className="icon-btn danger-hover" aria-label={'Archive ' + record.title} onClick={() => setArchive(record)}>
                <Icon name="box-archive" />
              </button>}
            </div></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    <div className="pagination-row"><span>{data.total} daily entries</span><div>
      <button className="btn btn-primary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>{page} / {data.pages || 1}</span>
      <button className="btn btn-primary btn-sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
    </div></div>
  </> : !error && <Empty title="No daily records found" text="Adjust the filters or use Add Daily Data to record today's results." />}</div>

</section>
<SocialGraph accounts={accounts} accountError={accountError} refresh={refresh}
  title="Positive & Negative Comments" label="Positive and negative comments graph" renderChart={renderCommentsChart} />
<SocialGraph accounts={accounts} accountError={accountError} refresh={refresh}
  title="Reach & Views Graph" label="Reach and views graph" renderChart={renderReachViewsChart} rangeOnly />{form && <SocialMetricForm key={form.record?._id || form.source || 'new-' + form.platform} record={form.record} platformPreset={form.platform} sourcePreset={form.source||''} onClose={() => setForm(null)} onSaved={saved} />} {detail && <RecordDetail record={detail} module={module} onClose={() => setDetail(null)} onChanged={() => {
      reload();
      open(detail);
    }} />}{linkSelection && <RecordLinksModal selection={linkSelection} onClose={() => setLinkSelection(null)} />}{archive && <Confirm title="Archive daily entry?" text={archive.title + ' will be removed from the active daily ledger.'} onClose={() => setArchive(null)} onConfirm={async () => {
      await api('/records/social-metrics/' + archive._id, {
        method: 'DELETE'
      });
      saved();
    }} />}</>;
}

function RecordLinksButton({record, kind, onOpen}) {
  const groups = (kind === 'Post' ? [{label: 'Post Links', links: socialHttpLinks(record.data.postLinks)}] :
    socialCommentLinkGroups(record.data)).filter(group => group.links.length);
  const count = groups.reduce((sum, group) => sum + group.links.length, 0);
  if (!count) return '-';
  const label = 'View ' + count + ' ' + kind.toLowerCase() + (count === 1 ? ' link' : ' links');
  return <button type="button" className="btn btn-primary btn-sm"
    onClick={() => onOpen({record, kind, groups})} title={label} aria-label={label + ' for ' + record.title}>
    <Icon name="link" />
  </button>;
}

function RecordLinksModal({selection, onClose}) {
  const {record, kind, groups} = selection;
  return <Modal title={kind + ' Links'} onClose={onClose}>
    <p className="text-muted">{record.title} · {day(record.data.entryDate)}</p>
    {groups.map(({label, links}) => <section className="mb-3" key={label}>
      {kind === 'Comment' && <h3 className="fs-6">{label}</h3>}
      <ol className="list-group list-group-numbered">
        {links.map((url, index) => <li className="list-group-item text-break" key={index}>
          <a className="ms-2" href={url} target="_blank" rel="noopener noreferrer" aria-label={'Open ' + label.toLowerCase().slice(0, -1) + ' ' + (index + 1)}>
            {url} <Icon name="arrow-up-right-from-square" />
          </a>
        </li>)}
      </ol>
    </section>)}
  </Modal>;
}

const monthFormat = new Intl.DateTimeFormat('en-IN', {month: 'long', year: 'numeric', timeZone: 'UTC'});
const shortMonthFormat = new Intl.DateTimeFormat('en-IN', {month: 'short', timeZone: 'UTC'});
const weekdays = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
function SocialPeriodFilter({period, onChange, allowAllDates = false, rangeOnly = false}) {
  const maxDate = today();
  const currentMonth = maxDate.slice(0, 7);
  const [month, setMonth] = useState(() => currentMonth);
  const [start, setStart] = useState('');
  const [monthPicker, setMonthPicker] = useState(false);
  const [year, monthNumber] = month.split('-').map(Number);
  const firstDay = new Date(Date.UTC(year, monthNumber - 1, 1));
  const leading = (firstDay.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const dateLabel = period.month ? monthFormat.format(new Date(period.month + '-01T00:00:00Z')) :
    !period.from ? 'All dates' : period.from === period.to ? formatDate(period.from) :
    formatDate(period.from) + ' - ' + formatDate(period.to);

  function move(offset) {
    setMonth(new Date(Date.UTC(year, monthNumber - 1 + offset, 1)).toISOString().slice(0, 7));
  }
  function pick(date, close) {
    if (!start) {
      setStart(date);
      if (!rangeOnly) onChange({from: date, to: date});
      return;
    }
    onChange({from: start, to: date});
    close(true);
  }
  function pickMonth(date, close) {
    const selectedMonth = date.toISOString().slice(0, 7);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    onChange({from: selectedMonth + '-01', to: last > maxDate ? maxDate : last, month: selectedMonth});
    close(true);
  }
  return <FilterPopover className="social-period-filter" label={'Date, ' + dateLabel}
    display={<><Icon name="calendar-days" /><span className="text-truncate">{dateLabel}</span></>}
    onOpen={() => {
      setStart('');
      setMonthPicker(false);
      setMonth((period.from || maxDate).slice(0, 7));
    }}>
    {close => <div className="social-calendar">
      {monthPicker ? <>
        <div className="social-calendar-header">
          <button type="button" className="icon-btn" aria-label="Previous year" onClick={() => move(-12)}><Icon name="chevron-left" /></button>
          <strong aria-live="polite">{year}</strong>
          <button type="button" className="icon-btn" aria-label="Next year" disabled={year >= Number(maxDate.slice(0, 4))}
            onClick={() => setMonth(year + 1 + '-01')}><Icon name="chevron-right" /></button>
        </div>
        <div className="social-calendar-grid social-month-grid">
          {Array.from({length: 12}, (_, index) => {
            const date = new Date(Date.UTC(year, index, 1));
            const key = date.toISOString().slice(0, 7);
            const disabled = key > currentMonth || (rangeOnly && key + '-01' === maxDate);
            return <button type="button" key={key} disabled={disabled} aria-label={monthFormat.format(date)}
              aria-pressed={period.month === key} className={period.month === key ? 'date-edge' : undefined}
              onClick={() => pickMonth(date, close)}>{shortMonthFormat.format(date)}</button>;
          })}
        </div>
        <div className="social-calendar-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setMonthPicker(false)}>Back to calendar</button>
        </div>
      </> : <>
      <div className="social-calendar-header">
        <button type="button" className="icon-btn" aria-label="Previous month"
          disabled={Boolean(start && month <= start.slice(0, 7))} onClick={() => move(-1)}><Icon name="chevron-left" /></button>
        <button type="button" className="social-calendar-month-button" aria-label="Choose month"
          onClick={() => {setStart(''); setMonthPicker(true);}}>{monthFormat.format(firstDay)} <Icon name="chevron-down" /></button>
        <button type="button" className="icon-btn" aria-label="Next month"
          disabled={month >= maxDate.slice(0, 7)} onClick={() => move(1)}><Icon name="chevron-right" /></button>
      </div>
      <p className="social-calendar-hint" aria-live="polite">{start ? 'Select an end date' : 'Select a start date'}</p>
      <div className="social-calendar-grid">
        {weekdays.map(name => <span key={name} aria-hidden="true">{name}</span>)}
        {Array.from({length: leading}, (_, index) => <span key={'blank-' + index} aria-hidden="true" />)}
        {Array.from({length: days}, (_, index) => {
          const number = index + 1;
          const date = month + '-' + String(number).padStart(2, '0');
          const from = start || period.from;
          const to = start || period.to;
          const edge = date === from || date === to;
          const inRange = date > from && date < to;
          const disabled = date > maxDate || Boolean(start && date < start) ||
            (rangeOnly && (date === start || (!start && date === maxDate)));
          return <button type="button" key={date} disabled={disabled} aria-label={day(date)}
            aria-current={date === maxDate ? 'date' : undefined} aria-pressed={edge || inRange}
            className={edge ? 'date-edge' : inRange ? 'date-in-range' : undefined}
            onClick={() => pick(date, close)}>{number}</button>;
        })}
      </div>
      </>}
      {(start || (allowAllDates && period.from)) && <div className="social-calendar-actions">
        {start && <button type="button" className="btn btn-primary btn-sm" onClick={() => setStart('')}>Start over</button>}
        {allowAllDates && period.from && <button type="button" className="btn btn-primary btn-sm" onClick={() => {
          onChange({from: '', to: ''});
          close(true);
        }}>All dates</button>}
      </div>}
    </div>}
  </FilterPopover>;
}

function SocialFilters({accounts, error, value, onChange, allowAllDates = false, rangeOnly = false, children}) {
  const {platform, source, period} = value;
  function changePlatform(nextPlatform) {
    const selected = accounts?.find(item => accountKey(item) === source);
    const nextSource = nextPlatform && selected?.platform !== nextPlatform ? '' : source;
    onChange({...value, platform: nextPlatform, source: nextSource});
  }
  return <div className="social-record-filters">
    <div><span className="form-label d-block">Platform</span>
      <PlatformDropdown value={platform} onChange={changePlatform} />
    </div>
    <div><span className="form-label d-block">Account</span>
      <AccountDropdown value={source} accounts={accounts} error={error} platform={platform}
        onChange={source => onChange({...value, source})} />
    </div>
    <div className="social-date-tools">
      <div><span className="form-label d-block">Date</span>
        <SocialPeriodFilter period={period} onChange={period => onChange({...value, period})} allowAllDates={allowAllDates} rangeOnly={rangeOnly} />
      </div>
      {children}
    </div>
  </div>;
}

function ExportActions({onDownload, disabled = false, labeled = false}) {
  const buttonClass = 'btn btn-primary ' + (labeled ? 'btn-raised' : 'social-icon-action');
  return <div className="social-export-actions">
    <button type="button" className={buttonClass} title="Download PDF" aria-label="Download PDF"
      disabled={disabled} onClick={() => onDownload('pdf')}><Icon name="file-pdf" />{labeled && ' Pdf'}</button>
    <button type="button" className={buttonClass} title="Download Excel" aria-label="Download Excel"
      disabled={disabled} onClick={() => onDownload('excel')}><Icon name="file-excel" />{labeled && ' Excel'}</button>
  </div>;
}

function DownloadReport({initialFilters, accounts, accountError, onClose}) {
  const [filters, setFilters] = useState(initialFilters);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  async function exportData(format) {
    setLoading(true);
    setError(null);
    try {
      await downloadSocialReport(format, socialQuery(filters));
    } catch (error) {
      setError(error);
    } finally {
      setLoading(false);
    }
  }
  return <Modal title="Download Report" className="social-report-dialog" wide onClose={onClose}>
    {(error || accountError) && <ErrorBox error={error || accountError} />}
    <SocialFilters accounts={accounts} error={accountError} value={filters} onChange={setFilters} />
    <div className="dialog-actions">
      {loading && <span role="status" className="text-muted">Preparing report...</span>}
      <ExportActions onDownload={exportData} disabled={loading} labeled />
    </div>
  </Modal>;
}

function SocialGraph({accounts, accountError, refresh, title, label, renderChart, rangeOnly = false}) {
  const {user, canManage} = useApp();
  const [filters, setFilters] = useState({platform: '', source: '', period: {from: '', to: ''}});
  const [result, setResult] = useState(null);
  const selected = accounts?.find(item => accountKey(item) === filters.source);
  const graphFilters = selected ? filters : {...filters, source: ''};
  const query = socialQuery(graphFilters);
  const summary = result?.query === query ? result.summary : null;
  const error = result?.query === query ? result.error : null;
  useEffect(() => {
    let active = true;
    api('/records/social-metrics/summary?' + query).then(summary => {
      if (active) setResult({query, summary});
    }).catch(error => {if (active) setResult({query, error});});
    return () => {active = false;};
  }, [query, refresh]);
  const subject = selected ? formatSocialAccountName(selected.title) :
    canManage('social-metrics') ? 'All accounts' : user.name;
  const chart = summary && renderChart(summary, graphFilters.platform);
  return <section className="panel social-graph-panel mt-4" aria-label={label}>
    <div className="panel-head"><div><h2>{title}</h2><p>{subject}</p></div></div>
    <div className="social-graph-toolbar">
      <SocialFilters accounts={accounts} error={accountError} value={graphFilters} onChange={setFilters} allowAllDates rangeOnly={rangeOnly} />
    </div>
    <div className="social-reach-chart">
      {error ? <ErrorBox error={error} /> : !summary ? <Loading /> : chart
        ? <ResponsiveContainer width="100%" height="100%">{chart}</ResponsiveContainer>
        : <Empty title="No daily entries in this period" />}
    </div>
  </section>;
}

function renderCommentsChart(summary, platform) {
  if (!summary.platforms?.length) return null;
  const rows = (platform ? [platform] : platforms).map(name => {
    const counts = summary.platforms.find(entry => entry._id === name);
    return {platform: name, positive: counts?.positiveComments || 0, negative: counts?.negativeComments || 0};
  });
  return <BarChart data={rows} margin={{top: 12, right: 12, left: 6}} barGap={5}>
    <CartesianGrid stroke="#dce7f5" strokeDasharray="3 5" vertical={false} />
    <XAxis dataKey="platform" tick={{fontSize: 12, fill: '#365477'}} axisLine={false} tickLine={false} />
    <YAxis allowDecimals={false} tickFormatter={number} tick={{fontSize: 11, fill: '#365477'}} axisLine={false} tickLine={false} />
    <Tooltip formatter={number} cursor={{fill: '#edf4ff'}} contentStyle={{borderRadius: 10, borderColor: '#dce7f5'}} />
    <Legend iconType="circle" />
    <Bar dataKey="positive" name="+ve Comments" fill="#16845e" radius={[6, 6, 0, 0]} maxBarSize={42} />
    <Bar dataKey="negative" name="-ve Comments" fill="#d33d50" radius={[6, 6, 0, 0]} maxBarSize={42} />
  </BarChart>;
}

function renderReachViewsChart(summary, platform) {
  const series = chartSeries.filter(item => !platform || item.platform === platform);
  const daily = Object.values((summary.daily || []).reduce((days, entry) => {
    const date = entry._id.date;
    if (date) {
      days[date] ||= {date};
      days[date][entry._id.platform] = entry._id.platform === 'YouTube' ? entry.views || 0 : entry.reach;
      if (entry._id.platform === 'X') days[date].XViews = entry.views || 0;
    }
    return days;
  }, {})).sort((a, b) => a.date.localeCompare(b.date));
  if (!daily.length) return null;
  return <LineChart data={daily}>
    <CartesianGrid strokeDasharray="3 5" vertical={false} />
    <XAxis dataKey="date" tickFormatter={day} tick={{fontSize: 11}} /><YAxis tick={{fontSize: 12}} />
    <Tooltip labelFormatter={day} /><Legend />
    {series.map(item => <Line key={item.key} type="monotone" dataKey={item.key} name={item.label}
      stroke={item.color} strokeWidth={3} dot={{r: 5}} />)}
  </LineChart>;
}
