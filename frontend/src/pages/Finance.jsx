import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, money, day, label, today } from '../api.js';
import { useApp } from '../context.jsx';
import { PageHead, Stat, ErrorBox, Loading, Empty } from '../components/UI.jsx';
import RecordForm from '../components/RecordForm.jsx';
export default function Finance() {
  const {
      canRead,
      canManage,
      notify
    } = useApp(),
    [month, setMonth] = useState(today().slice(0, 7)),
    [data, setData] = useState(null),
    [error, setError] = useState(null),
    [form, setForm] = useState(null),
    [refresh, setRefresh] = useState(0);
  const allowed = canManage('invoices');
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    api('/finance-overview?month=' + month).then(data => {
      if (active) {
        setData(data);
        setError(null);
      }
    }).catch(error => active && setError(error));
    return () => {
      active = false;
    };
  }, [month, refresh, allowed]);
  if (!allowed) return <Empty title="Finance access required" />;
  return <><PageHead eyebrow="FINANCE" title="Finance overview" description="Monthly collections, expenses, receivables and the payment ledger."><input type="month" className="form-control filter-select" aria-label="Finance month" value={month} onChange={event => setMonth(event.target.value)} /><button className="btn btn-white" onClick={() => window.print()}>Print</button></PageHead>{error && <ErrorBox error={error} />} {!data && !error ? <Loading /> : data && <><div className="stats-grid">{[['Monthly revenue', data.revenue, 'arrow-trend-up'], ['Monthly expenses', data.expenses, 'wallet'], ['Net profit / loss', data.profit, 'chart-line'], ['Outstanding receivables', data.outstanding, 'file-invoice']].map(([title, value, icon]) => <Stat key={title} title={title} value={money(value)} icon={icon} detail={title === 'Outstanding receivables' ? 'All unpaid invoice balances' : month} />)}</div><section className="panel"><div className="panel-head"><h2>Finance workspaces</h2></div><div className="p-3 d-flex flex-wrap gap-3">{[['invoices', 'Invoices'], ['expenses', 'Expenses'], ['salaries', 'Payroll']].filter(([module]) => canRead(module)).map(([module, title]) => <div key={module} className="finance-shortcut"><Link to={'/modules/' + module}>{title} &amp; exports</Link>{canManage(module) && <button className="btn btn-white btn-sm" onClick={() => setForm(module)}>Add {title.toLowerCase()}</button>}</div>)}</div></section><section className="panel mt-4"><div className="panel-head"><div><h2>Payment ledger</h2><p>{data.ledgerTotal} payments recorded in {month}</p></div></div>{data.ledger.length ? <div className="table-responsive"><table className="table"><thead><tr><th>Date</th><th>Invoice</th><th>Method</th><th>Reference</th><th>Amount</th></tr></thead><tbody>{data.ledger.map((row, index) => <tr key={row.invoiceId + '-' + index}><td>{day(row.date)}</td><td><Link to={'/modules/invoices?record=' + row.invoiceId}>{row.code} - {row.title}</Link></td><td>{label(row.method)}</td><td>{row.reference}</td><td>{money(row.amount)}</td></tr>)}</tbody></table></div> : <Empty title="No payments this month" text="Open an invoice to record its payment." />}</section><section className="panel p-4 mt-4"><h2>Expenses by category</h2>{Object.entries(data.categories).map(([key, value]) => <div className="payment-item" key={key}><span>{label(key)}</span><strong>{money(value)}</strong></div>)}{!Object.keys(data.categories).length && <p className="text-muted">No expenses recorded for this month.</p>}</section></>}{form && <RecordForm module={form} onClose={() => setForm(null)} onSaved={() => {
      setRefresh(value => value + 1);
      notify('Finance record saved.');
    }} />}</>;
}
