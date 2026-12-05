import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorMessage } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { can } from '../../lib/types';
import type { FinanceEntry, FinanceSummary } from '../../lib/types';
import { date, dateTime, humanise, pkr } from '../../lib/format';
import { ErrorPanel, LoadingBlock } from '../../components/ui';
import { Icon } from '../../components/Icons';
import { AdminPage, AdminTable, PanelTitle, StatCard } from './AdminUI';
import { CashFlowChart } from './ExecutiveCharts';

const PURCHASE_CATEGORIES = ['leather', 'hardware', 'lining', 'packaging', 'other'];
const EXPENSE_CATEGORIES = ['rent', 'utilities', 'salaries', 'marketing', 'shipping', 'repairs', 'other'];

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'Cash',
  card: 'Card',
  bank_transfer: 'Bank transfer'
};

type Tab = 'purchases' | 'expenses' | 'sales';

function monthNow(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split('-').map((part) => Number(part));
  const date = new Date(year, mon - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(month: string): string {
  const [year, mon] = month.split('-').map((part) => Number(part));
  return new Date(year, mon - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

function amountFrom(input: string): number {
  return Math.floor(Number(input.replace(/[^\d]/g, '')) || 0);
}

function EntryTable({ rows, kind }: { rows: FinanceEntry[]; kind: 'purchase' | 'expense' }) {
  return (
    <AdminTable
      head={['Paid', 'Description', 'Category', kind === 'purchase' ? 'Supplier' : 'Recorded by', 'Reference', 'Amount']}
      empty={kind === 'purchase' ? 'No stock purchases recorded for this month.' : 'No expenses recorded for this month.'}
    >
      {rows.map((row) => (
        <tr key={row.id}>
          <td className="mono">{date(row.paidAt)}</td>
          <td>
            {row.description}
            {row.note && <span className="admin-table-sub">{row.note}</span>}
          </td>
          <td>{humanise(row.category)}</td>
          <td>{kind === 'purchase' ? row.supplier ?? '—' : row.recordedByEmail ?? '—'}</td>
          <td className="mono">{row.reference ?? '—'}</td>
          <td className="num">{pkr(row.amountPkr)}</td>
        </tr>
      ))}
    </AdminTable>
  );
}

export function AdminFinance() {
  const { user } = useAuth();
  const { notify } = useToast();
  const [searchParams] = useSearchParams();
  const requestedMonth = searchParams.get('month');
  const [month, setMonth] = useState(
    requestedMonth && /^\d{4}-\d{2}$/.test(requestedMonth) ? requestedMonth : monthNow()
  );
  const [tab, setTab] = useState<Tab>('purchases');
  const [busy, setBusy] = useState(false);

  const [supplier, setSupplier] = useState('');
  const [purchaseDescription, setPurchaseDescription] = useState('');
  const [purchaseCategory, setPurchaseCategory] = useState('leather');
  const [purchaseAmount, setPurchaseAmount] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(today());
  const [reference, setReference] = useState('');
  const [purchaseNote, setPurchaseNote] = useState('');

  const [expenseDescription, setExpenseDescription] = useState('');
  const [expenseCategory, setExpenseCategory] = useState('rent');
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(today());
  const [expenseNote, setExpenseNote] = useState('');

  const canWrite = can(user?.role, 'finance:write');
  const { data, loading, error, reload } = useApi<FinanceSummary>(`/api/admin/finance?month=${month}`);

  async function submitPurchase(event: React.FormEvent) {
    event.preventDefault();
    const amount = amountFrom(purchaseAmount);
    if (purchaseDescription.trim().length < 2) {
      notify('Describe what was bought.', 'error');
      return;
    }
    if (amount <= 0) {
      notify('Enter the purchase amount in PKR.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api('/api/admin/purchases', {
        method: 'POST',
        body: {
          supplier: supplier.trim() || undefined,
          description: purchaseDescription.trim(),
          category: purchaseCategory,
          amountPkr: amount,
          paidAt: purchaseDate,
          reference: reference.trim() || undefined,
          note: purchaseNote.trim() || undefined
        }
      });
      notify('Purchase recorded.');
      setSupplier('');
      setPurchaseDescription('');
      setPurchaseAmount('');
      setReference('');
      setPurchaseNote('');
      setMonth(purchaseDate.slice(0, 7));
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitExpense(event: React.FormEvent) {
    event.preventDefault();
    const amount = amountFrom(expenseAmount);
    if (expenseDescription.trim().length < 2) {
      notify('Describe what the money was spent on.', 'error');
      return;
    }
    if (amount <= 0) {
      notify('Enter the expense amount in PKR.', 'error');
      return;
    }
    setBusy(true);
    try {
      await api('/api/admin/expenses', {
        method: 'POST',
        body: {
          description: expenseDescription.trim(),
          category: expenseCategory,
          amountPkr: amount,
          paidAt: expenseDate,
          note: expenseNote.trim() || undefined
        }
      });
      notify('Expense recorded.');
      setExpenseDescription('');
      setExpenseAmount('');
      setExpenseNote('');
      setMonth(expenseDate.slice(0, 7));
      reload();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  const totals = data?.totals;

  return (
    <AdminPage
      eyebrow="Console"
      title="Money in, money out."
      lead="Counter tickets and paid online orders count as sales. Purchases are stock spend and expenses are running costs — together they show the month's net cash, not an accounting profit."
      actions={
        <div className="row">
          <button type="button" className="btn btn--outline btn--sm" onClick={() => setMonth(shiftMonth(month, -1))}>
            ‹
          </button>
          <input
            className="input"
            type="month"
            value={month}
            max={monthNow()}
            onChange={(event) => event.target.value && setMonth(event.target.value)}
            aria-label="Month"
          />
          <button
            type="button"
            className="btn btn--outline btn--sm"
            onClick={() => setMonth(shiftMonth(month, 1))}
            disabled={month >= monthNow()}
          >
            ›
          </button>
          <button type="button" className="btn btn--outline btn--sm" onClick={reload}>
            Refresh
          </button>
        </div>
      }
    >
      {error && <ErrorPanel message={error} onRetry={reload} />}
      {loading && !data && <LoadingBlock label="Adding up the ledger…" />}

      {data && totals && (
        <>
          <div className="stat-grid">
            <StatCard
              label={`Sales · ${monthLabel(data.month)}`}
              value={pkr(totals.salesPkr)}
              note={`${totals.tickets} counter ticket(s) · ${pkr(totals.counterPkr)} · ${totals.paidOrders} paid online · ${pkr(totals.onlinePkr)}`}
              tone={totals.salesPkr > 0 ? 'ok' : 'plain'}
            />
            <StatCard
              label="Stock purchases"
              value={pkr(totals.purchasesPkr)}
              note={`${data.purchases.length} entr${data.purchases.length === 1 ? 'y' : 'ies'} this month`}
              tone={totals.purchasesPkr > 0 ? 'warn' : 'plain'}
            />
            <StatCard
              label="Expenses"
              value={pkr(totals.expensesPkr)}
              note={`${data.expenses.length} entr${data.expenses.length === 1 ? 'y' : 'ies'} this month`}
              tone={totals.expensesPkr > 0 ? 'warn' : 'plain'}
            />
            <StatCard
              label="Net cash"
              value={pkr(totals.netPkr)}
              note="Sales − purchases − expenses"
              tone={totals.netPkr < 0 ? 'danger' : totals.netPkr > 0 ? 'ok' : 'plain'}
            />
          </div>

          <section className="panel panel--pad admin-panel">
            <PanelTitle title="Last six months" side={<span className="tiny">Net cash by month</span>} />
            <CashFlowChart
              series={data.series.map((row) => ({ ...row, onlinePkr: 0, counterPkr: 0 }))}
              showCosts
            />
            <AdminTable head={['Month', 'Sales', 'Purchases', 'Expenses', 'Net cash']}>
              {data.series.map((row) => (
                <tr key={row.month}>
                  <td>{monthLabel(row.month)}</td>
                  <td className="num">{pkr(row.salesPkr)}</td>
                  <td className="num">{pkr(row.purchasesPkr)}</td>
                  <td className="num">{pkr(row.expensesPkr)}</td>
                  <td className="num">
                    <span className={`chip chip--${row.netPkr < 0 ? 'danger' : row.netPkr > 0 ? 'ok' : 'plain'}`}>
                      {pkr(row.netPkr)}
                    </span>
                  </td>
                </tr>
              ))}
            </AdminTable>
          </section>

          <div className="admin-tabs">
            {(
              [
                ['purchases', `Purchases (${data.purchases.length})`],
                ['expenses', `Expenses (${data.expenses.length})`],
                ['sales', `Sales (${data.counterSales.length + data.paidOrders.length})`]
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={tab === value ? 'admin-tab is-on' : 'admin-tab'}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'purchases' && (
            <>
              {canWrite && (
                <form className="panel panel--pad stack" onSubmit={submitPurchase}>
                  <PanelTitle title="Record a stock purchase" side={<span className="tiny">Leather, hardware, lining…</span>} />
                  <div className="form-grid">
                    <label className="field span-2">
                      <span>What was bought</span>
                      <input
                        className="input"
                        maxLength={200}
                        placeholder="Full hides, 4 sq ft navy"
                        value={purchaseDescription}
                        onChange={(event) => setPurchaseDescription(event.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span>Supplier</span>
                      <input
                        className="input"
                        maxLength={120}
                        placeholder="Kasur Leather Co."
                        value={supplier}
                        onChange={(event) => setSupplier(event.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span>Category</span>
                      <select
                        className="select"
                        value={purchaseCategory}
                        onChange={(event) => setPurchaseCategory(event.target.value)}
                      >
                        {PURCHASE_CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {humanise(category)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>Amount (PKR)</span>
                      <input
                        className="input"
                        inputMode="numeric"
                        placeholder="0"
                        value={purchaseAmount}
                        onChange={(event) => setPurchaseAmount(event.target.value.replace(/[^\d]/g, ''))}
                      />
                    </label>
                    <label className="field">
                      <span>Paid on</span>
                      <input
                        className="input"
                        type="date"
                        max={today()}
                        value={purchaseDate}
                        onChange={(event) => setPurchaseDate(event.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span>Reference / invoice</span>
                      <input
                        className="input"
                        maxLength={80}
                        placeholder="INV-1042"
                        value={reference}
                        onChange={(event) => setReference(event.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span>Note (optional)</span>
                      <input
                        className="input"
                        maxLength={500}
                        value={purchaseNote}
                        onChange={(event) => setPurchaseNote(event.target.value)}
                      />
                    </label>
                  </div>
                  <div className="row">
                    <button type="submit" className="btn btn--gold" disabled={busy}>
                      <Icon name="check" size={15} /> {busy ? 'Saving…' : 'Record purchase'}
                    </button>
                  </div>
                </form>
              )}
              <section className="panel panel--pad admin-panel">
                <PanelTitle title={`Purchases · ${monthLabel(data.month)}`} side={<span className="tiny">{pkr(totals.purchasesPkr)}</span>} />
                <EntryTable rows={data.purchases} kind="purchase" />
              </section>
            </>
          )}

          {tab === 'expenses' && (
            <>
              {canWrite && (
                <form className="panel panel--pad stack" onSubmit={submitExpense}>
                  <PanelTitle title="Record an expense" side={<span className="tiny">Rent, salaries, marketing…</span>} />
                  <div className="form-grid">
                    <label className="field span-2">
                      <span>What was paid for</span>
                      <input
                        className="input"
                        maxLength={200}
                        placeholder="Workshop electricity"
                        value={expenseDescription}
                        onChange={(event) => setExpenseDescription(event.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span>Category</span>
                      <select
                        className="select"
                        value={expenseCategory}
                        onChange={(event) => setExpenseCategory(event.target.value)}
                      >
                        {EXPENSE_CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {humanise(category)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>Amount (PKR)</span>
                      <input
                        className="input"
                        inputMode="numeric"
                        placeholder="0"
                        value={expenseAmount}
                        onChange={(event) => setExpenseAmount(event.target.value.replace(/[^\d]/g, ''))}
                      />
                    </label>
                    <label className="field">
                      <span>Paid on</span>
                      <input
                        className="input"
                        type="date"
                        max={today()}
                        value={expenseDate}
                        onChange={(event) => setExpenseDate(event.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span>Note (optional)</span>
                      <input
                        className="input"
                        maxLength={500}
                        value={expenseNote}
                        onChange={(event) => setExpenseNote(event.target.value)}
                      />
                    </label>
                  </div>
                  <div className="row">
                    <button type="submit" className="btn btn--gold" disabled={busy}>
                      <Icon name="check" size={15} /> {busy ? 'Saving…' : 'Record expense'}
                    </button>
                  </div>
                </form>
              )}
              <section className="panel panel--pad admin-panel">
                <PanelTitle title={`Expenses · ${monthLabel(data.month)}`} side={<span className="tiny">{pkr(totals.expensesPkr)}</span>} />
                <EntryTable rows={data.expenses} kind="expense" />
              </section>
            </>
          )}

          {tab === 'sales' && (
            <>
              <section className="panel panel--pad admin-panel">
                <PanelTitle
                  title={`Counter tickets · ${monthLabel(data.month)}`}
                  side={<span className="tiny">{pkr(totals.counterPkr)}</span>}
                />
                <AdminTable
                  head={['Ticket', 'When', 'Cashier', 'Pieces', 'Tender', 'Total']}
                  empty="No counter sales this month."
                >
                  {data.counterSales.map((sale) => (
                    <tr key={sale.id}>
                      <td className="mono">{sale.saleNumber}</td>
                      <td className="muted">{dateTime(sale.createdAt)}</td>
                      <td>{sale.cashierEmail ?? '—'}</td>
                      <td>
                        {sale.items.map((item) => `${item.quantity}× ${item.name}`).join(', ') || '—'}
                      </td>
                      <td>{PAYMENT_LABELS[sale.paymentMethod] ?? humanise(sale.paymentMethod)}</td>
                      <td className="num">{pkr(sale.totalPkr)}</td>
                    </tr>
                  ))}
                </AdminTable>
              </section>

              <section className="panel panel--pad admin-panel">
                <PanelTitle
                  title={`Paid online orders · ${monthLabel(data.month)}`}
                  side={
                    <Link to="/admin/orders" className="link">
                      All orders
                    </Link>
                  }
                />
                <AdminTable head={['Order', 'Customer', 'Placed', 'Total']} empty="No paid online orders this month.">
                  {data.paidOrders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <Link to={`/admin/orders/${order.id}`} className="mono admin-link">
                          {order.orderNumber}
                        </Link>
                      </td>
                      <td>{order.customerName}</td>
                      <td className="muted">{dateTime(order.createdAt)}</td>
                      <td className="num">{pkr(order.totalPkr)}</td>
                    </tr>
                  ))}
                </AdminTable>
              </section>
            </>
          )}

          {!canWrite && (
            <p className="hint">
              Your role can read the ledger but not record movements. Ask the owner or an admin to add
              purchases and expenses.
            </p>
          )}
        </>
      )}
    </AdminPage>
  );
}
