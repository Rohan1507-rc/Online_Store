import React, { useState } from 'react';

function BarSeriesCard({ title, subtitle, data, labelKey, valueKey, secondaryKey, accent = '#0C831F', unitSuffix = 'units' }) {
  const maxVal = Math.max(1, ...data.map((d) => Number(d[valueKey] || 0)));

  return (
    <div className="rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[14px] font-semibold text-neutral-900">{title}</h3>
          {subtitle && <p className="text-[11.5px] text-neutral-500">{subtitle}</p>}
        </div>
        <span className="text-[11px] font-mono text-neutral-500 shrink-0">
          Peak: {maxVal} {unitSuffix}
        </span>
      </div>

      <div className="h-40 flex items-end gap-1.5 pt-3 border-b border-neutral-100">
        {data.map((item, idx) => {
          const val = Number(item[valueKey] || 0);
          const pct = val > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 3;
          const sec = secondaryKey ? Number(item[secondaryKey] || 0) : null;
          return (
            <div
              key={`${item[labelKey]}-${idx}`}
              className="flex-1 min-w-0 flex flex-col items-center justify-end h-full group relative"
              title={`${item[labelKey]}: ${val} ${unitSuffix}${sec !== null ? ` · ₹${sec}` : ''}`}
            >
              {val > 0 && (
                <span className="text-[9.5px] font-mono font-semibold text-neutral-600 mb-0.5 tabular-nums">
                  {val}
                </span>
              )}
              <div
                className="w-full max-w-[26px] rounded-t transition-all"
                style={{
                  height: `${pct}%`,
                  backgroundColor: val > 0 ? accent : '#E5E7EB',
                }}
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-neutral-500 overflow-hidden">
        {data.map((item, idx) => (
          <span key={`${item[labelKey]}-lbl-${idx}`} className="flex-1 text-center truncate">
            {idx === 0 || idx === data.length - 1 || data.length <= 8 || idx % 3 === 0 ? item[labelKey] : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

export function InventoryCharts({ charts }) {
  const [salesGranularity, setSalesGranularity] = useState('daily'); // daily | weekly | monthly
  if (!charts) return null;

  const daily = charts.dailySales || [];
  const weekly = charts.weeklySales || [];
  const monthly = charts.monthlySales || [];
  const movement = charts.stockMovement || [];
  const trends = charts.demandTrends || [];

  const maxMove = Math.max(1, ...movement.map((m) => Math.max(m.inbound || 0, m.outbound || 0)));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Daily / Weekly / Monthly Switchable Sales Graph + Dedicated View */}
        <div className="rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold text-neutral-900">Sales Analytics</h3>
              <p className="text-[11.5px] text-neutral-500">Observed units sold & order revenue</p>
            </div>
            <div className="inline-flex rounded-md border border-neutral-200 bg-neutral-50 p-0.5 text-[11.5px] font-semibold">
              {[
                { id: 'daily', label: 'Daily (14d)' },
                { id: 'weekly', label: 'Weekly (8w)' },
                { id: 'monthly', label: 'Monthly (6m)' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSalesGranularity(t.id)}
                  className={`px-2.5 py-1 rounded ${
                    salesGranularity === t.id ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {salesGranularity === 'daily' && (
            <div className="border-t border-neutral-100 pt-2">
              <BarSeriesCard
                title="Daily Units Sold"
                subtitle="Last 14 days"
                data={daily}
                labelKey="label"
                valueKey="units"
                secondaryKey="revenue"
              />
            </div>
          )}
          {salesGranularity === 'weekly' && (
            <div className="border-t border-neutral-100 pt-2">
              <BarSeriesCard
                title="Weekly Units Sold"
                subtitle="Last 8 weeks"
                data={weekly}
                labelKey="week"
                valueKey="units"
                secondaryKey="revenue"
                accent="#166534"
              />
            </div>
          )}
          {salesGranularity === 'monthly' && (
            <div className="border-t border-neutral-100 pt-2">
              <BarSeriesCard
                title="Monthly Units Sold"
                subtitle="Last 6 months"
                data={monthly}
                labelKey="label"
                valueKey="units"
                secondaryKey="revenue"
                accent="#0F766E"
              />
            </div>
          )}
        </div>

        {/* Stock Movement Chart (Inbound Restocks vs Outbound Deductions) */}
        <div className="rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-semibold text-neutral-900">Stock Movement (14 Days)</h3>
              <p className="text-[11.5px] text-neutral-500">Inbound restocks vs outbound orders & write-offs</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold shrink-0">
              <span className="inline-flex items-center gap-1 text-brand-green">
                <span className="w-2.5 h-2.5 rounded-sm bg-brand-green" /> Inbound
              </span>
              <span className="inline-flex items-center gap-1 text-amber-700">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Outbound
              </span>
            </div>
          </div>

          <div className="h-44 flex items-end gap-1.5 pt-3 border-b border-neutral-100">
            {movement.map((m, idx) => {
              const inPct = m.inbound > 0 ? Math.max(8, Math.round((m.inbound / maxMove) * 100)) : 3;
              const outPct = m.outbound > 0 ? Math.max(8, Math.round((m.outbound / maxMove) * 100)) : 3;
              return (
                <div
                  key={`${m.date}-${idx}`}
                  className="flex-1 min-w-0 flex items-end justify-center gap-0.5 h-full"
                  title={`${m.date}: +${m.inbound} inbound, -${m.outbound} outbound`}
                >
                  <div
                    className="w-2.5 rounded-t"
                    style={{ height: `${inPct}%`, backgroundColor: m.inbound > 0 ? '#0C831F' : '#E5E7EB' }}
                  />
                  <div
                    className="w-2.5 rounded-t"
                    style={{ height: `${outPct}%`, backgroundColor: m.outbound > 0 ? '#F59E0B' : '#E5E7EB' }}
                  />
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between text-[10px] font-mono text-neutral-500">
            {movement.map((m, idx) => (
              <span key={`${m.date}-l-${idx}`} className="flex-1 text-center truncate">
                {idx === 0 || idx === movement.length - 1 || idx % 3 === 0 ? m.label : ''}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Product Demand Trends */}
      {trends.length > 0 && (
        <div className="rounded-lg bg-white border border-neutral-200 p-4">
          <h3 className="text-[14px] font-semibold text-neutral-900 mb-1">Product Demand Trends</h3>
          <p className="text-[11.5px] text-neutral-500 mb-3">
            Last 7 days vs prior 7 days (observed sales velocity)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {trends.map((t) => (
              <div key={t.productId} className="p-3 rounded-md border border-neutral-200 bg-neutral-50/60">
                <div className="text-[12.5px] font-semibold text-neutral-900 truncate">{t.name}</div>
                <div className="flex items-center justify-between mt-1.5 text-[12px]">
                  <span className="font-mono font-bold text-neutral-900">{t.sold7d} units (7d)</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      t.trend === 'rising'
                        ? 'bg-green-100 text-brand-green'
                        : t.trend === 'cooling'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-neutral-200 text-neutral-700'
                    }`}
                  >
                    {t.trend}
                  </span>
                </div>
                <div className="text-[11px] text-neutral-500 mt-1">
                  Avg {t.avgDailySales}/day · Prev 7d: {t.soldPrev7d}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
