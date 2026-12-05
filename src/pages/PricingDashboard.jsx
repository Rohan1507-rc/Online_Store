import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';
import { hasAnyPerm } from '../utils/roleRouting.js';

function computeLiveDiscount(baseSellingPrice, pctInput) {
  const base = Number(baseSellingPrice || 0);
  const pct = Math.max(0, Math.min(99.9, Number(pctInput || 0)));
  const discountAmount = Number(((base * pct) / 100).toFixed(2));
  const finalPrice = Number(Math.max(0, base - discountAmount).toFixed(2));
  return { discountAmount, finalPrice };
}

function DiscountStatusBadge({ label }) {
  const cls =
    label === 'Active'
      ? 'bg-green-50 text-brand-green border-green-200'
      : label === 'Scheduled'
      ? 'bg-blue-50 text-blue-800 border-blue-200'
      : label === 'Expired'
      ? 'bg-red-50 text-red-700 border-red-200'
      : 'bg-neutral-100 text-neutral-600 border-neutral-200';
  return (
    <span className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-bold uppercase ${cls}`}>
      {label}
    </span>
  );
}

export function PricingDashboard() {
  const { user } = useAuth();
  const { showToast, refreshCatalog } = useShop();
  const [activeTab, setActiveTab] = useState('discounts');
  const [products, setProducts] = useState([]);
  const [history, setHistory] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [edits, setEdits] = useState({});
  const [discEdits, setDiscEdits] = useState({});
  const [searchFilter, setSearchFilter] = useState('');
  const [discFilter, setDiscFilter] = useState('all'); // all | active | inactive

  const [bulkPct, setBulkPct] = useState('');
  const [bulkReason, setBulkReason] = useState('Daily store price revision');
  const [schedForm, setSchedForm] = useState({
    productId: '',
    newMrp: '',
    newSellingPrice: '',
    effectiveAt: '',
    reason: 'Scheduled future price',
  });

  const canManagePricing = hasAnyPerm(user, ['pricing:manage']);
  const canManagePolicies = hasAnyPerm(user, ['policies:manage', 'pricing:manage']);

  const loadData = useCallback(async () => {
    const [pRes, hRes, sRes] = await Promise.all([
      apiFetch('/api/pricing/products'),
      apiFetch('/api/pricing/history'),
      apiFetch('/api/pricing/scheduled'),
    ]);
    const list = pRes.products || [];
    setProducts(list);
    setHistory(hRes.history || []);
    setSchedules(sRes.schedules || []);

    const priceMap = {};
    const discountMap = {};
    for (const p of list) {
      priceMap[p.id] = {
        mrp: p.mrp,
        sellingPrice: p.baseSellingPrice ?? p.sellingPrice,
        isRefundable: p.isRefundable,
        isExchangeable: p.isExchangeable,
        returnWindowHours: p.returnWindowHours,
        returnPolicyText: p.returnPolicyText,
        reason: 'Daily price update',
      };
      discountMap[p.id] = {
        discountPct: p.promoDiscountPct || 0,
        discountStartAt: p.discountStartAt || '',
        discountEndAt: p.discountEndAt || '',
        discountActive: Boolean(p.discountActive),
        reason: 'Dynamic discount update',
      };
    }
    setEdits(priceMap);
    setDiscEdits(discountMap);
    if (list[0] && !schedForm.productId) {
      setSchedForm((f) => ({ ...f, productId: list[0].id }));
    }
  }, [schedForm.productId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return products.filter((p) => {
      const matchText = !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      if (!matchText) return false;
      if (activeTab === 'discounts') {
        if (discFilter === 'active') return p.discountEffectiveActive;
        if (discFilter === 'inactive') return !p.discountEffectiveActive;
      }
      return true;
    });
  }, [products, searchFilter, discFilter, activeTab]);

  const handleSaveRow = async (p) => {
    const ed = edits[p.id];
    if (!ed) return;
    try {
      await apiFetch(`/api/pricing/products/${p.id}`, {
        method: 'PATCH',
        body: {
          mrp: Number(ed.mrp),
          sellingPrice: Number(ed.sellingPrice),
          isRefundable: ed.isRefundable,
          isExchangeable: ed.isExchangeable,
          returnWindowHours: Number(ed.returnWindowHours),
          returnPolicyText: ed.returnPolicyText,
          changeReason: ed.reason || 'Daily price update',
        },
      });
      showToast(`Saved ${p.name} — customer prices & notifications updated`, 'success');
      await Promise.all([loadData(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveDiscount = async (p, overrideActive = undefined) => {
    const d = discEdits[p.id] || {};
    const pct = Number(d.discountPct ?? 0);
    const active = overrideActive !== undefined ? overrideActive : Boolean(d.discountActive);

    if (Number.isNaN(pct) || pct < 0 || pct >= 100) {
      showToast('Discount percentage must be between 0% and 99.9%.', 'error');
      return;
    }
    if (active && pct <= 0) {
      showToast('Enter a discount percentage greater than 0% to activate.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/pricing/products/${p.id}/discount`, {
        method: 'PUT',
        body: {
          discountPct: pct,
          discountStartAt: d.discountStartAt || '',
          discountEndAt: d.discountEndAt || '',
          discountActive: active,
          reason: d.reason || 'Dynamic discount update',
        },
      });
      showToast(
        active ? `Applied ${pct}% discount to ${p.name}` : `Updated discount status for ${p.name}`,
        'success'
      );
      await Promise.all([loadData(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRemoveDiscount = async (p) => {
    try {
      await apiFetch(`/api/pricing/products/${p.id}/discount`, { method: 'DELETE' });
      showToast(`Removed discount from ${p.name}`, 'info');
      await Promise.all([loadData(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleBulkPercent = async (e) => {
    e.preventDefault();
    if (!bulkPct) return;
    try {
      const res = await apiFetch('/api/pricing/bulk', {
        method: 'POST',
        body: { percentageDelta: Number(bulkPct), reason: bulkReason },
      });
      showToast(`Updated ${res.updatedCount} products`, 'success');
      setBulkPct('');
      await Promise.all([loadData(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSchedulePrice = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/pricing/scheduled', {
        method: 'POST',
        body: {
          productId: Number(schedForm.productId),
          newMrp: schedForm.newMrp ? Number(schedForm.newMrp) : undefined,
          newSellingPrice: Number(schedForm.newSellingPrice),
          effectiveAt: schedForm.effectiveAt,
          reason: schedForm.reason,
        },
      });
      showToast('Scheduled future price update', 'success');
      setSchedForm((f) => ({ ...f, newMrp: '', newSellingPrice: '', effectiveAt: '' }));
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const activeDiscCount = products.filter((p) => p.discountEffectiveActive).length;
  const scheduledDiscCount = products.filter((p) => p.discountStatusLabel === 'Scheduled').length;
  const expiredDiscCount = products.filter((p) => p.discountStatusLabel === 'Expired').length;

  const navItems = [
    { id: 'discounts', label: 'Dynamic Discounts', icon: 'sell', badge: activeDiscCount },
    { id: 'prices', label: 'Price Matrix', icon: 'price_change' },
    { id: 'policies', label: 'Return Policies', icon: 'policy' },
    {
      id: 'scheduled',
      label: 'Scheduled Queue',
      icon: 'schedule',
      badge: schedules.filter((s) => s.status === 'pending').length,
    },
    { id: 'history', label: 'Price Audit Log', icon: 'history' },
  ];

  return (
    <div id="price-and-policy-manager">
      <StaffShell
        variant="topbar"
        title="Price & Policy Manager"
        subtitle="Dynamic promotional discounts, automatic price calculation & checkout reconfirmation"
        navItems={navItems}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      >
        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
          <div className="rounded-lg bg-white border border-neutral-200 p-3.5 border-l-4 border-l-neutral-800">
            <div className="text-[11px] font-semibold uppercase text-neutral-500">Catalog SKUs</div>
            <div className="text-[22px] font-bold text-neutral-900 tabular-nums">{products.length}</div>
          </div>
          <div className="rounded-lg bg-white border border-neutral-200 p-3.5 border-l-4 border-l-brand-green">
            <div className="text-[11px] font-semibold uppercase text-neutral-500">Active Discounts</div>
            <div className="text-[22px] font-bold text-brand-green tabular-nums">{activeDiscCount}</div>
          </div>
          <div className="rounded-lg bg-white border border-neutral-200 p-3.5 border-l-4 border-l-blue-600">
            <div className="text-[11px] font-semibold uppercase text-neutral-500">Scheduled Discounts</div>
            <div className="text-[22px] font-bold text-blue-700 tabular-nums">{scheduledDiscCount}</div>
          </div>
          <div className="rounded-lg bg-white border border-neutral-200 p-3.5 border-l-4 border-l-amber-500">
            <div className="text-[11px] font-semibold uppercase text-neutral-500">Price Audit Logs</div>
            <div className="text-[22px] font-bold text-amber-800 tabular-nums">{history.length}</div>
          </div>
        </div>

        {/* Search & Filter Bar for Discounts & Price Matrix */}
        {(activeTab === 'discounts' || activeTab === 'prices') && (
          <div className="rounded-lg bg-white border border-neutral-200 p-3 mb-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 rounded-md border border-neutral-300 px-2.5 py-1.5 bg-neutral-50 w-full sm:w-80">
              <Icon name="search" className="text-[18px] text-neutral-400" />
              <input
                type="search"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Filter by product name or SKU..."
                className="w-full bg-transparent text-[13px] focus:outline-none"
              />
            </div>

            {activeTab === 'discounts' && (
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: `All (${products.length})` },
                  { id: 'active', label: `Active (${activeDiscCount})` },
                  { id: 'inactive', label: `No Active Promo (${products.length - activeDiscCount})` },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDiscFilter(f.id)}
                    className={`px-3 py-1 rounded-md text-[12px] font-semibold border transition-colors ${
                      discFilter === f.id
                        ? 'bg-neutral-900 text-white border-neutral-900'
                        : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
                {expiredDiscCount > 0 && (
                  <span className="px-2.5 py-1 rounded-md bg-red-50 text-red-700 text-[12px] font-semibold">
                    {expiredDiscCount} auto-expired
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 1: DYNAMIC DISCOUNT MANAGEMENT */}
        {activeTab === 'discounts' && (
          <div className="flex flex-col gap-3">
            {/* Mobile Discount Cards (< xl) */}
            <div className="grid grid-cols-1 gap-3 xl:hidden">
              {filteredProducts.map((p) => {
                const d = discEdits[p.id] || {};
                const baseSell = p.baseSellingPrice ?? p.sellingPrice;
                const { discountAmount, finalPrice } = computeLiveDiscount(baseSell, d.discountPct);
                const hasStoredDiscount = p.promoDiscountPct > 0 || p.discountActive;

                return (
                  <article key={p.id} className="rounded-lg bg-white border border-neutral-200 p-3.5 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[14px] font-semibold text-neutral-900">{p.name}</h3>
                          <DiscountStatusBadge label={p.discountStatusLabel} />
                        </div>
                        <p className="text-[12px] text-neutral-500">
                          {p.packSize} · MRP ₹{p.mrp} · Selling ₹{baseSell}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[11px] uppercase text-neutral-500 font-semibold">Final Price</div>
                        <div className="text-[17px] font-bold text-brand-green tabular-nums">₹{finalPrice}</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12.5px]">
                      <div>
                        <label className="block text-[11px] font-semibold text-neutral-500 mb-0.5">Discount %</label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="99"
                          disabled={!canManagePricing}
                          value={d.discountPct ?? 0}
                          onChange={(e) =>
                            setDiscEdits((prev) => ({
                              ...prev,
                              [p.id]: { ...d, discountPct: e.target.value, discountActive: Number(e.target.value) > 0 },
                            }))
                          }
                          className="w-full rounded border border-neutral-300 px-2.5 py-1.5 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-neutral-500 mb-0.5">Discount Amt (₹)</label>
                        <div className="rounded border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 font-mono font-semibold text-neutral-800">
                          ₹{discountAmount}
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-neutral-500 mb-0.5">Start Date</label>
                        <input
                          type="date"
                          disabled={!canManagePricing}
                          value={d.discountStartAt || ''}
                          onChange={(e) =>
                            setDiscEdits((prev) => ({ ...prev, [p.id]: { ...d, discountStartAt: e.target.value } }))
                          }
                          className="w-full rounded border border-neutral-300 px-2 py-1.5 text-[12px]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-neutral-500 mb-0.5">Expiry Date</label>
                        <input
                          type="date"
                          disabled={!canManagePricing}
                          value={d.discountEndAt || ''}
                          onChange={(e) =>
                            setDiscEdits((prev) => ({ ...prev, [p.id]: { ...d, discountEndAt: e.target.value } }))
                          }
                          className="w-full rounded border border-neutral-300 px-2 py-1.5 text-[12px]"
                        />
                      </div>
                    </div>

                    {canManagePricing && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                        <label className="inline-flex items-center gap-1.5 text-[12.5px] font-medium">
                          <input
                            type="checkbox"
                            checked={Boolean(d.discountActive)}
                            onChange={(e) =>
                              setDiscEdits((prev) => ({ ...prev, [p.id]: { ...d, discountActive: e.target.checked } }))
                            }
                            className="rounded text-brand-green"
                          />
                          <span>Active</span>
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSaveDiscount(p)}
                            className="px-3 py-1.5 rounded bg-brand-green text-white text-[12px] font-semibold"
                          >
                            Save Discount
                          </button>
                          {hasStoredDiscount && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSaveDiscount(p, !p.discountActive)}
                                className="px-2.5 py-1.5 rounded border border-neutral-300 text-[12px] font-semibold"
                              >
                                {p.discountActive ? 'Deactivate' : 'Activate'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveDiscount(p)}
                                className="px-2.5 py-1.5 rounded border border-red-300 text-red-700 text-[12px] font-semibold"
                              >
                                Remove
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Desktop Discount Matrix Table (>= xl) */}
            <div className="hidden xl:block rounded-lg bg-white border border-neutral-200 overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                  <tr>
                    <th className="px-3.5 py-2.5">Product</th>
                    <th className="px-3 py-2.5">MRP</th>
                    <th className="px-3 py-2.5">Selling Price</th>
                    <th className="px-3 py-2.5">Discount %</th>
                    <th className="px-3 py-2.5">Discount ₹</th>
                    <th className="px-3 py-2.5">Final Price</th>
                    <th className="px-3 py-2.5">Start Date</th>
                    <th className="px-3 py-2.5">Expiry Date</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3.5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredProducts.map((p) => {
                    const d = discEdits[p.id] || {};
                    const baseSell = p.baseSellingPrice ?? p.sellingPrice;
                    const { discountAmount, finalPrice } = computeLiveDiscount(baseSell, d.discountPct);
                    const hasStoredDiscount = p.promoDiscountPct > 0 || p.discountActive;

                    return (
                      <tr key={p.id} className="hover:bg-neutral-50/70">
                        <td className="px-3.5 py-2.5">
                          <div className="font-semibold text-neutral-900">{p.name}</div>
                          <div className="text-[11px] text-neutral-500">{p.packSize}</div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-neutral-500">₹{p.mrp}</td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-neutral-900">₹{baseSell}</td>
                        <td className="px-3 py-2.5">
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            max="99"
                            disabled={!canManagePricing}
                            aria-label={`Discount % for ${p.name}`}
                            value={d.discountPct ?? 0}
                            onChange={(e) =>
                              setDiscEdits((prev) => ({
                                ...prev,
                                [p.id]: { ...d, discountPct: e.target.value, discountActive: Number(e.target.value) > 0 },
                              }))
                            }
                            className="w-20 rounded border border-neutral-300 px-2 py-1 font-mono"
                          />
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-amber-800">₹{discountAmount}</td>
                        <td className="px-3 py-2.5 font-mono font-bold text-brand-green text-[14px]">₹{finalPrice}</td>
                        <td className="px-3 py-2.5">
                          <input
                            type="date"
                            disabled={!canManagePricing}
                            value={d.discountStartAt || ''}
                            onChange={(e) =>
                              setDiscEdits((prev) => ({ ...prev, [p.id]: { ...d, discountStartAt: e.target.value } }))
                            }
                            className="rounded border border-neutral-300 px-2 py-1 text-[12px]"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <input
                            type="date"
                            disabled={!canManagePricing}
                            value={d.discountEndAt || ''}
                            onChange={(e) =>
                              setDiscEdits((prev) => ({ ...prev, [p.id]: { ...d, discountEndAt: e.target.value } }))
                            }
                            className="rounded border border-neutral-300 px-2 py-1 text-[12px]"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex flex-col gap-1">
                            <DiscountStatusBadge label={p.discountStatusLabel} />
                            {canManagePricing && (
                              <label className="inline-flex items-center gap-1 text-[11px] text-neutral-600">
                                <input
                                  type="checkbox"
                                  checked={Boolean(d.discountActive)}
                                  onChange={(e) =>
                                    setDiscEdits((prev) => ({
                                      ...prev,
                                      [p.id]: { ...d, discountActive: e.target.checked },
                                    }))
                                  }
                                  className="rounded text-brand-green"
                                />
                                Active
                              </label>
                            )}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          {canManagePricing && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSaveDiscount(p)}
                                className="px-2.5 py-1.5 rounded bg-brand-green hover:bg-light-primary text-white text-[12px] font-semibold"
                              >
                                {hasStoredDiscount ? 'Update' : 'Apply'}
                              </button>
                              {hasStoredDiscount && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveDiscount(p, !p.discountActive)}
                                    className="px-2 py-1.5 rounded border border-neutral-300 hover:border-brand-green text-[11.5px] font-semibold"
                                  >
                                    {p.discountActive ? 'Pause' : 'Enable'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveDiscount(p)}
                                    className="px-2 py-1.5 rounded border border-red-300 text-red-700 hover:bg-red-50 text-[11.5px] font-semibold"
                                  >
                                    Remove
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: BASE PRICE MATRIX & BULK UPDATE */}
        {activeTab === 'prices' && (
          <div className="flex flex-col gap-4">
            {canManagePricing && (
              <form
                onSubmit={handleBulkPercent}
                className="rounded-lg bg-white border border-neutral-200 p-3.5 flex flex-wrap items-end gap-3"
              >
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-500 uppercase mb-1">
                    Bulk % Adjustment
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={bulkPct}
                    onChange={(e) => setBulkPct(e.target.value)}
                    placeholder="-5 or +5"
                    className="rounded-md border border-neutral-300 px-3 py-1.5 text-[13px] w-32"
                  />
                </div>
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[11px] font-semibold text-neutral-500 uppercase mb-1">Reason</label>
                  <input
                    value={bulkReason}
                    onChange={(e) => setBulkReason(e.target.value)}
                    className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-[13px]"
                  />
                </div>
                <button type="submit" className="px-4 py-1.5 rounded-md bg-brand-green text-white text-[13px] font-semibold">
                  Apply Bulk Update
                </button>
              </form>
            )}

            {/* Mobile Pricing Cards */}
            <div className="grid grid-cols-1 gap-2.5 md:hidden">
              {filteredProducts.map((p) => {
                const ed = edits[p.id] || {};
                const baseOrig = p.baseSellingPrice ?? p.sellingPrice;
                const dirty = Number(ed.mrp) !== p.mrp || Number(ed.sellingPrice) !== baseOrig;
                return (
                  <div
                    key={p.id}
                    className={`rounded-lg bg-white border p-3.5 flex flex-col gap-2.5 ${
                      dirty ? 'border-amber-400 bg-amber-50/30' : 'border-neutral-200'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="text-[14px] font-semibold">{p.name}</div>
                        <div className="text-[12px] text-neutral-500">
                          {p.packSize} · Live Customer: ₹{p.sellingPrice}
                        </div>
                      </div>
                      {canManagePricing && (
                        <button
                          type="button"
                          onClick={() => handleSaveRow(p)}
                          className="px-3 py-1 rounded-md bg-brand-green text-white text-[12px] font-semibold"
                        >
                          Save
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[13px]">
                      <div>
                        <label className="block text-[11px] text-neutral-500">MRP (₹)</label>
                        <input
                          type="number"
                          disabled={!canManagePricing}
                          value={ed.mrp ?? p.mrp}
                          onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, mrp: e.target.value } })}
                          className="w-full rounded border border-neutral-300 px-2 py-1 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-neutral-500">Original Selling (₹)</label>
                        <input
                          type="number"
                          disabled={!canManagePricing}
                          value={ed.sellingPrice ?? baseOrig}
                          onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, sellingPrice: e.target.value } })}
                          className="w-full rounded border border-neutral-300 px-2 py-1 font-mono"
                        />
                      </div>
                    </div>
                    <input
                      type="text"
                      disabled={!canManagePricing}
                      value={ed.reason ?? ''}
                      onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, reason: e.target.value } })}
                      placeholder="Change reason"
                      className="rounded border border-neutral-300 px-2.5 py-1 text-[12.5px]"
                    />
                  </div>
                );
              })}
            </div>

            {/* Desktop Price Matrix */}
            <div className="hidden md:block rounded-lg bg-white border border-neutral-200 overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">MRP (₹)</th>
                    <th className="px-4 py-2.5">Selling Price (₹)</th>
                    <th className="px-4 py-2.5">Promo / Final Price</th>
                    <th className="px-4 py-2.5">Reason</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {filteredProducts.map((p) => {
                    const ed = edits[p.id] || {};
                    const baseOrig = p.baseSellingPrice ?? p.sellingPrice;
                    const mrpVal = Number(ed.mrp ?? p.mrp);
                    const spVal = Number(ed.sellingPrice ?? baseOrig);
                    const finalAfterPromo = p.discountEffectiveActive
                      ? computeLiveDiscount(spVal, p.promoDiscountPct).finalPrice
                      : spVal;
                    const dirty = mrpVal !== p.mrp || spVal !== baseOrig;

                    return (
                      <tr key={p.id} className={dirty ? 'bg-amber-50/40' : 'hover:bg-neutral-50/60'}>
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-neutral-900">{p.name}</div>
                          <div className="text-[11.5px] text-neutral-500">
                            {p.packSize} · {p.categoryName}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="number"
                            disabled={!canManagePricing}
                            value={ed.mrp ?? p.mrp}
                            onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, mrp: e.target.value } })}
                            className="w-24 rounded border border-neutral-300 px-2 py-1 font-mono"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="number"
                            disabled={!canManagePricing}
                            value={ed.sellingPrice ?? baseOrig}
                            onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, sellingPrice: e.target.value } })}
                            className="w-24 rounded border border-neutral-300 px-2 py-1 font-mono"
                          />
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[12px]">
                          <span className="font-bold text-brand-green">₹{finalAfterPromo}</span>
                          {p.discountEffectiveActive ? (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-green-50 text-brand-green font-semibold">
                              {p.promoDiscountPct}% Promo
                            </span>
                          ) : (
                            <span className="ml-1.5 text-neutral-500">({p.discountPct}% off MRP)</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="text"
                            disabled={!canManagePricing}
                            value={ed.reason ?? ''}
                            onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, reason: e.target.value } })}
                            className="w-full min-w-[180px] rounded border border-neutral-300 px-2.5 py-1 text-[12.5px]"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {canManagePricing && (
                            <button
                              type="button"
                              onClick={() => handleSaveRow(p)}
                              className={`px-3 py-1.5 rounded-md text-[12px] font-semibold ${
                                dirty
                                  ? 'bg-brand-green text-white'
                                  : 'border border-neutral-300 text-neutral-700 hover:border-brand-green'
                              }`}
                            >
                              {dirty ? 'Save Change' : 'Update'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: RETURN & EXCHANGE POLICIES */}
        {activeTab === 'policies' && (
          <div className="rounded-lg bg-white border border-neutral-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">Refundable</th>
                  <th className="px-4 py-2.5">Exchangeable</th>
                  <th className="px-4 py-2.5">Window (hrs)</th>
                  <th className="px-4 py-2.5">Policy Text</th>
                  <th className="px-4 py-2.5 text-right">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {products.map((p) => {
                  const ed = edits[p.id] || {};
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5 font-semibold">{p.name}</td>
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          disabled={!canManagePolicies}
                          checked={Boolean(ed.isRefundable)}
                          onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, isRefundable: e.target.checked } })}
                          className="rounded text-brand-green"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          disabled={!canManagePolicies}
                          checked={Boolean(ed.isExchangeable)}
                          onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, isExchangeable: e.target.checked } })}
                          className="rounded text-brand-green"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="number"
                          disabled={!canManagePolicies}
                          value={ed.returnWindowHours ?? 24}
                          onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, returnWindowHours: e.target.value } })}
                          className="w-20 rounded border border-neutral-300 px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <input
                          type="text"
                          disabled={!canManagePolicies}
                          value={ed.returnPolicyText ?? ''}
                          onChange={(e) => setEdits({ ...edits, [p.id]: { ...ed, returnPolicyText: e.target.value } })}
                          className="w-full min-w-[240px] rounded border border-neutral-300 px-2.5 py-1"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {canManagePolicies && (
                          <button
                            type="button"
                            onClick={() => handleSaveRow(p)}
                            className="px-3 py-1.5 rounded-md bg-brand-green text-white text-[12px] font-semibold"
                          >
                            Save Policy
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 4: SCHEDULED FUTURE PRICE CHANGES */}
        {activeTab === 'scheduled' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {canManagePricing && (
              <form
                onSubmit={handleSchedulePrice}
                className="lg:col-span-5 rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3 text-[13px]"
              >
                <h2 className="text-[15px] font-semibold">Schedule Future Price Change</h2>
                <select
                  value={schedForm.productId}
                  onChange={(e) => setSchedForm({ ...schedForm, productId: e.target.value })}
                  className="rounded-md border border-neutral-300 px-3 py-2"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Current ₹{p.sellingPrice})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    value={schedForm.newMrp}
                    onChange={(e) => setSchedForm({ ...schedForm, newMrp: e.target.value })}
                    placeholder="New MRP (optional)"
                    className="rounded-md border border-neutral-300 px-3 py-2"
                  />
                  <input
                    required
                    type="number"
                    value={schedForm.newSellingPrice}
                    onChange={(e) => setSchedForm({ ...schedForm, newSellingPrice: e.target.value })}
                    placeholder="New Selling Price"
                    className="rounded-md border border-neutral-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-neutral-500 uppercase mb-1">
                    Effective Date & Time
                  </label>
                  <input
                    required
                    type="datetime-local"
                    value={schedForm.effectiveAt}
                    onChange={(e) => setSchedForm({ ...schedForm, effectiveAt: e.target.value })}
                    className="w-full rounded-md border border-neutral-300 px-3 py-2"
                  />
                </div>
                <input
                  value={schedForm.reason}
                  onChange={(e) => setSchedForm({ ...schedForm, reason: e.target.value })}
                  placeholder="Reason"
                  className="rounded-md border border-neutral-300 px-3 py-2"
                />
                <button type="submit" className="py-2 rounded-md bg-brand-green text-white font-semibold">
                  Schedule Price
                </button>
              </form>
            )}

            <div className={`${canManagePricing ? 'lg:col-span-7' : 'lg:col-span-12'} rounded-lg bg-white border border-neutral-200 p-4`}>
              <h2 className="text-[15px] font-semibold mb-3">Scheduled Price Queue</h2>
              <div className="divide-y divide-neutral-100">
                {schedules.length === 0 ? (
                  <p className="py-6 text-[13px] text-neutral-500">No scheduled price changes.</p>
                ) : (
                  schedules.map((s) => (
                    <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-[13px]">
                      <div>
                        <div className="font-semibold">{s.product_name}</div>
                        <div className="text-neutral-600">
                          New Price: <strong>₹{s.new_selling_price}</strong> · {new Date(s.effective_at).toLocaleString()}
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          {s.created_by_name} · {s.reason}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-neutral-100 text-[11px] font-semibold uppercase">
                          {s.status}
                        </span>
                        {s.status === 'pending' && canManagePricing && (
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/pricing/scheduled/${s.id}`, { method: 'DELETE' });
                              loadData();
                            }}
                            className="text-red-600 text-[12px] font-semibold hover:underline"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: PRICE & DISCOUNT AUDIT LOG */}
        {activeTab === 'history' && (
          <div className="rounded-lg bg-white border border-neutral-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">Customer Price Change</th>
                  <th className="px-4 py-2.5">MRP Change</th>
                  <th className="px-4 py-2.5">Changed By</th>
                  <th className="px-4 py-2.5">Reason</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {history.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-semibold">{h.product_name}</td>
                    <td className="px-4 py-2.5 font-mono">
                      ₹{h.old_selling_price} → ₹{h.new_selling_price}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      ₹{h.old_mrp} → ₹{h.new_mrp}
                    </td>
                    <td className="px-4 py-2.5">{h.changed_by_name}</td>
                    <td className="px-4 py-2.5">{h.change_reason}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px] text-neutral-500">{h.changed_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </StaffShell>
    </div>
  );
}
