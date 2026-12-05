import { useEffect, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Overview } from '../../lib/types';
import { pkr } from '../../lib/format';

type MonthRow = NonNullable<Overview['series']>[number];
type ChartKey = 'sales' | 'cost' | 'net';

const NARROW_QUERY = '(max-width: 640px)';

function useNarrowChart(): boolean {
  const [narrow, setNarrow] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(NARROW_QUERY).matches
  );
  useEffect(() => {
    const query = window.matchMedia(NARROW_QUERY);
    const onChange = () => setNarrow(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return narrow;
}

function compactPkr(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(Math.round(value));
}

function monthLabel(key: string): string {
  const [year, month] = key.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('en-GB', { month: 'short' });
}

export function CashFlowChart({
  series,
  showCosts,
  onMonth
}: {
  series: MonthRow[];
  showCosts: boolean;
  onMonth?: (month: string) => void;
}) {
  const narrow = useNarrowChart();
  const width = narrow ? 360 : 720;
  const height = narrow ? 240 : 262;
  const padL = narrow ? 42 : 48;
  const padR = 16;
  const padT = 16;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const [hidden, setHidden] = useState<Record<ChartKey, boolean>>({ sales: false, cost: false, net: false });
  const [hover, setHover] = useState<number | null>(null);

  const showSales = !hidden.sales;
  const showCost = showCosts && !hidden.cost;
  const showNet = showCosts && !hidden.net;

  const sales = series.map((row) => row.salesPkr);
  const outflows = series.map((row) => row.purchasesPkr + row.expensesPkr);
  const nets = series.map((row) => row.netPkr);

  const max = Math.max(
    1,
    ...(showSales ? sales : []),
    ...(showCost ? outflows : []),
    ...(showNet ? nets : [])
  );
  const min = showNet ? Math.min(0, ...nets) : 0;
  const span = max - min || 1;
  const y = (value: number) => padT + plotH - ((value - min) / span) * plotH;
  const band = plotW / Math.max(1, series.length);
  const barW = Math.min(30, band * 0.26);
  const barGap = 5;
  const zeroY = y(0);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => min + span * fraction);
  const canToggle = showCosts;

  const toggle = (key: ChartKey) => {
    setHidden((previous) => {
      const next = { ...previous, [key]: !previous[key] };
      const visible = Number(!next.sales) + Number(!next.cost) + Number(!next.net);
      return visible === 0 ? previous : next;
    });
  };

  const netPoints = series
    .map((row, index) => `${padL + band * index + band / 2},${y(row.netPkr)}`)
    .join(' ');
  const aria = series
    .map((row) => `${monthLabel(row.month)}: sales ${pkr(row.salesPkr)}${showCosts ? `, outgoings ${pkr(row.purchasesPkr + row.expensesPkr)}, net ${pkr(row.netPkr)}` : ''}`)
    .join('. ');
  const hovered = hover !== null ? series[hover] : null;

  const legendItem = (key: ChartKey, label: string, dot: string) => {
    const visible = !hidden[key];
    return canToggle ? (
      <button
        key={key}
        type="button"
        className={visible ? 'chart-legend__toggle' : 'chart-legend__toggle is-off'}
        aria-pressed={visible}
        onClick={() => toggle(key)}
      >
        <i className={`chart-dot ${dot}`} /> {label}
      </button>
    ) : (
      <span key={key}>
        <i className={`chart-dot ${dot}`} /> {label}
      </span>
    );
  };

  return (
    <div className="exec-chart">
      <div className="chart-legend" aria-label="Chart series">
        {legendItem('sales', 'Sales', 'chart-dot--sales')}
        {showCosts && legendItem('cost', 'Purchases + expenses', 'chart-dot--cost')}
        {showCosts && legendItem('net', 'Net', 'chart-dot--net')}
      </div>
      <div className="exec-chart__plot">
        {hovered && (
          <div
            className="chart-tip"
            style={{ left: `${((padL + band * hover! + band / 2) / width) * 100}%` }}
            aria-hidden="true"
          >
            <strong>{monthLabel(hovered.month)}</strong>
            {showSales && <span>Sales {pkr(hovered.salesPkr)}</span>}
            {showCost && <span>Outgoings {pkr(hovered.purchasesPkr + hovered.expensesPkr)}</span>}
            {showNet && <span>Net {pkr(hovered.netPkr)}</span>}
          </div>
        )}
        <svg
          className="chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Six month figures. ${aria}`}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={padL}
                x2={width - padR}
                y1={y(tick)}
                y2={y(tick)}
                className="chart-grid"
              />
              <text x={padL - 8} y={y(tick) + 4} textAnchor="end" className="chart-axis">
                {compactPkr(tick)}
              </text>
            </g>
          ))}

          {min < 0 && (
            <line x1={padL} x2={width - padR} y1={zeroY} y2={zeroY} className="chart-zero" />
          )}

          {series.map((row, index) => {
            const center = padL + band * index + band / 2;
            const salesX = showCosts ? center - barW - barGap / 2 : center - barW / 2;
            const salesTop = y(row.salesPkr);
            const cost = row.purchasesPkr + row.expensesPkr;
            return (
              <g
                key={row.month}
                className={onMonth ? 'chart-month chart-month--link' : 'chart-month'}
                onPointerEnter={() => setHover(index)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(index)}
                onBlur={() => setHover(null)}
                onClick={onMonth ? () => onMonth(row.month) : undefined}
                onKeyDown={
                  onMonth
                    ? (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onMonth(row.month);
                        }
                      }
                    : undefined
                }
                tabIndex={onMonth ? 0 : undefined}
                role={onMonth ? 'button' : undefined}
                aria-label={onMonth ? `${monthLabel(row.month)}: open month in finance` : undefined}
              >
                {showSales && (
                  <rect
                    x={salesX}
                    y={salesTop}
                    width={barW}
                    height={Math.max(2, zeroY - salesTop)}
                    className="chart-bar chart-bar--sales"
                  />
                )}
                {showCost && (
                  <rect
                    x={center + barGap / 2}
                    y={y(cost)}
                    width={barW}
                    height={Math.max(2, zeroY - y(cost))}
                    className="chart-bar chart-bar--cost"
                  />
                )}
                <text x={center} y={height - 10} textAnchor="middle" className="chart-axis">
                  {monthLabel(row.month)}
                </text>
              </g>
            );
          })}

          {showNet && (
            <>
              <polyline points={netPoints} className="chart-net" />
              {series.map((row, index) => (
                <circle
                  key={row.month}
                  cx={padL + band * index + band / 2}
                  cy={y(row.netPkr)}
                  r={3.4}
                  className="chart-net-dot"
                />
              ))}
            </>
          )}
        </svg>
      </div>

      <table className="sr-only">
        <caption>Six month figures</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Sales</th>
            {showCosts && <th scope="col">Purchases and expenses</th>}
            {showCosts && <th scope="col">Net</th>}
          </tr>
        </thead>
        <tbody>
          {series.map((row) => (
            <tr key={row.month}>
              <th scope="row">{monthLabel(row.month)}</th>
              <td>{pkr(row.salesPkr)}</td>
              {showCosts && <td>{pkr(row.purchasesPkr + row.expensesPkr)}</td>}
              {showCosts && <td>{pkr(row.netPkr)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RevenueMixDonut({
  onlinePkr,
  counterPkr,
  caption = 'PKR · 30 days',
  onOnline,
  onCounter
}: {
  onlinePkr: number;
  counterPkr: number;
  caption?: string;
  onOnline?: () => void;
  onCounter?: () => void;
}) {
  const total = onlinePkr + counterPkr;
  const size = 190;
  const stroke = 26;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const onlineShare = total > 0 ? onlinePkr / total : 0;
  const onlineLength = onlineShare * circumference;

  const slice = (online: boolean) => {
    const handler = online ? onOnline : onCounter;
    if (!handler) return undefined;
    return {
      className: 'donut__slice donut__slice--link',
      role: 'button' as const,
      tabIndex: 0,
      'aria-label': online ? 'Open online orders' : 'Open finance',
      onClick: handler,
      onKeyDown: (event: ReactKeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handler();
        }
      }
    };
  };

  return (
    <div className="donut">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="donut__svg"
        role="img"
        aria-label={`Thirty day revenue mix: online ${pkr(onlinePkr)}, counter ${pkr(counterPkr)}`}
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className="donut__track"
          strokeWidth={stroke}
          fill="none"
        />
        {total > 0 && (
          <>
            <g {...slice(true)}>
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                className="donut__online"
                strokeWidth={stroke}
                fill="none"
                strokeDasharray={`${onlineLength} ${circumference}`}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              >
                <title>{`Online ${pkr(onlinePkr)}`}</title>
              </circle>
            </g>
            <g {...slice(false)}>
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                className="donut__counter"
                strokeWidth={stroke}
                fill="none"
                strokeDasharray={`${circumference - onlineLength} ${circumference}`}
                strokeDashoffset={-onlineLength}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              >
                <title>{`Counter ${pkr(counterPkr)}`}</title>
              </circle>
            </g>
          </>
        )}
        <text x="50%" y="47%" textAnchor="middle" className="donut__total">
          {compactPkr(total)}
        </text>
        <text x="50%" y="58%" textAnchor="middle" className="donut__caption">
          {caption}
        </text>
      </svg>
      <ul className="donut__legend">
        <li>
          <i className="chart-dot chart-dot--online" />
          <span>Online</span>
          <strong>{pkr(onlinePkr)}</strong>
          <small>{total > 0 ? `${Math.round(onlineShare * 100)}%` : '—'}</small>
        </li>
        <li>
          <i className="chart-dot chart-dot--counter" />
          <span>Counter</span>
          <strong>{pkr(counterPkr)}</strong>
          <small>{total > 0 ? `${Math.round((1 - onlineShare) * 100)}%` : '—'}</small>
        </li>
      </ul>
    </div>
  );
}
