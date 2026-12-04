import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { useShop } from '../context/ShopContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';

export function PricingDashboard() {
  const { showToast, refreshCatalog } = useShop();
  const [activeTab, setActiveTab] = useState('prices');
  const [products, setProducts] = useState([]);
  const [history, setHistory] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [edits, setEdits] = useState({});
  const [bulkPct, setBulkPct] = useState('');
  const [bulkReason, setBulkReason] = useState('Festival / Daily bulk adjustment');
  const [schedForm, setSchedForm] = useState({
    productId: '',
    newMrp: '',
    newSellingPrice: '',
    effectiveAt: '',
    reason: 'Scheduled future price update',
  });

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
    const map = {};
    for (const p of list) {
      map[p.id] = {
        mrp: p.mrp,
        sellingPrice: p.sellingPrice,
        isRefundable: p.isRefundable,
        isExchangeable: p.isExchangeable,
        returnWindowHours: p.returnWindowHours,
        returnPolicyText: p.returnPolicyText,
        reason: 'Daily price review',
      };
    }
    setEdits(map);
    if (list[0] && !schedForm.productId) {
      setSchedForm((f) => ({ ...f, productId: list[0].id }));
    }
  }, [schedForm.productId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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
      showToast(`Updated ${p.name} (notified affected customers if price changed)`, 'success');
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
      showToast(`Bulk updated ${res.updatedCount} products`, 'success');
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
      showToast('Future price change scheduled', 'success');
      setSchedForm((f) => ({ ...f, newMrp: '', newSellingPrice: '', effectiveAt: '' }));
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const navItems = [
    { id: 'prices', label: 'Prices & MRP', icon: 'sell' },
    { id: 'policies', label: 'Return Policies', icon: 'policy' },
    { id: 'scheduled', label: 'Scheduled Prices', icon: 'schedule', badge: schedules.filter((s) => s.status === 'pending').length },
    { id: 'history', label: 'Price History', icon: 'history' },
  ];

  return (
    <StaffShell
      title="Price & Product Policy Manager"
      subtitle="Manage MRP, selling prices, bulk updates, scheduled changes, customer alerts & return policies"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {/* Rule reminder */}
      <div className="mb-5 rounded-md bg-brand-yellow-soft border border-brand-yellow px-4 py-3 flex items-center gap-2.5 text-on-brand-yellow-soft font-body text-body-md">
        <Icon name="notifications_active" className="text-[20px] text-brand-green shrink-0" />
        <span>
          <strong>Customer Price Protection Active:</strong> Any price change automatically notifies customers who have that item in their cart or wishlist and requires checkout reconfirmation.
        </span>
      </div>

      {activeTab === 'prices' && (
        <div className="flex flex-col gap-5">
          {/* Bulk Price Update */}
          <form
            onSubmit={handleBulkPercent}
            className="rounded-md bg-light-surface border border-light-outline-variant p-4 flex flex-wrap items-end gap-3"
          >
            <div>
              <label className="block font-label text-label-sm mb-1">Bulk % Adjustment (all products)</label>
              <input
                type="number"
                step="0.5"
                value={bulkPct}
                onChange={(e) => setBulkPct(e.target.value)}
                placeholder="e.g. -5 or 5"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md w-40"
              />
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block font-label text-label-sm mb-1">Reason</label>
              <input
                value={bulkReason}
                onChange={(e) => setBulkReason(e.target.value)}
                className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded bg-brand-green text-white font-label text-label-md">
              Apply Bulk Update
            </button>
          </form>

          {/* Daily Price Table */}
          <div className="rounded-md bg-light-surface border border-light-outline-variant overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase">
                <tr>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">MRP (₹)</th>
                  <th className="px-4 py-2.5">Selling Price (₹)</th>
                  <th className="px-4 py-2.5">Change Reason</th>
                  <th className="px-4 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant text-body-md">
                {products.map((p) => {
                  const ed = edits[p.id] || {};
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-3">
                        <div className="font-title">{p.name}</div>
                        <div className="font-label text-label-sm text-light-on-surface-variant">
                          {p.packSize} · {p.categoryName}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          value={ed.mrp ?? p.mrp}
                          onChange={(e) =>
                            setEdits({ ...edits, [p.id]: { ...ed, mrp: e.target.value } })
                          }
                          className="w-24 rounded border border-light-outline-variant px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          value={ed.sellingPrice ?? p.sellingPrice}
                          onChange={(e) =>
                            setEdits({ ...edits, [p.id]: { ...ed, sellingPrice: e.target.value } })
                          }
                          className="w-24 rounded border border-light-outline-variant px-2 py-1 font-mono"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={ed.reason ?? ''}
                          onChange={(e) =>
                            setEdits({ ...edits, [p.id]: { ...ed, reason: e.target.value } })
                          }
                          className="w-full min-w-[180px] rounded border border-light-outline-variant px-2.5 py-1 text-body-md"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleSaveRow(p)}
                          className="px-3.5 py-1.5 rounded bg-brand-green text-white font-label text-label-sm hover:bg-light-primary"
                        >
                          Save Price
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'policies' && (
        <div className="rounded-md bg-light-surface border border-light-outline-variant overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase">
              <tr>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5">Refundable</th>
                <th className="px-4 py-2.5">Exchangeable</th>
                <th className="px-4 py-2.5">Window (hrs)</th>
                <th className="px-4 py-2.5">Policy Text</th>
                <th className="px-4 py-2.5">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant text-body-md">
              {products.map((p) => {
                const ed = edits[p.id] || {};
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-title">{p.name}</td>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={Boolean(ed.isRefundable)}
                        onChange={(e) =>
                          setEdits({ ...edits, [p.id]: { ...ed, isRefundable: e.target.checked } })
                        }
                        className="rounded text-brand-green"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={Boolean(ed.isExchangeable)}
                        onChange={(e) =>
                          setEdits({ ...edits, [p.id]: { ...ed, isExchangeable: e.target.checked } })
                        }
                        className="rounded text-brand-green"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        value={ed.returnWindowHours ?? 24}
                        onChange={(e) =>
                          setEdits({ ...edits, [p.id]: { ...ed, returnWindowHours: e.target.value } })
                        }
                        className="w-20 rounded border border-light-outline-variant px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="text"
                        value={ed.returnPolicyText ?? ''}
                        onChange={(e) =>
                          setEdits({ ...edits, [p.id]: { ...ed, returnPolicyText: e.target.value } })
                        }
                        className="w-full min-w-[240px] rounded border border-light-outline-variant px-2.5 py-1"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleSaveRow(p)}
                        className="px-3.5 py-1.5 rounded bg-brand-green text-white font-label text-label-sm"
                      >
                        Save Policy
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'scheduled' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSchedulePrice}
            className="lg:col-span-5 rounded-md bg-light-surface border border-light-outline-variant p-5 flex flex-col gap-3"
          >
            <h2 className="font-headline text-headline-md">Schedule Future Price Change</h2>
            <select
              value={schedForm.productId}
              onChange={(e) => setSchedForm({ ...schedForm, productId: e.target.value })}
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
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
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
              <input
                required
                type="number"
                value={schedForm.newSellingPrice}
                onChange={(e) => setSchedForm({ ...schedForm, newSellingPrice: e.target.value })}
                placeholder="New Selling Price"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
            </div>
            <div>
              <label className="block font-label text-label-sm mb-1">Effective Date & Time</label>
              <input
                required
                type="datetime-local"
                value={schedForm.effectiveAt}
                onChange={(e) => setSchedForm({ ...schedForm, effectiveAt: e.target.value })}
                className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
            </div>
            <input
              value={schedForm.reason}
              onChange={(e) => setSchedForm({ ...schedForm, reason: e.target.value })}
              placeholder="Reason"
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            />
            <button type="submit" className="py-2.5 rounded bg-brand-green text-white font-label text-label-lg">
              Schedule Price Change
            </button>
          </form>

          <div className="lg:col-span-7 rounded-md bg-light-surface border border-light-outline-variant p-5">
            <h2 className="font-headline text-headline-md mb-3">Scheduled Price Queue</h2>
            <div className="divide-y divide-light-outline-variant">
              {schedules.length === 0 ? (
                <p className="py-6 text-light-on-surface-variant">No scheduled price changes.</p>
              ) : (
                schedules.map((s) => (
                  <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-title">{s.product_name}</div>
                      <div className="font-body text-body-md text-light-on-surface-variant">
                        New Price: <strong>₹{s.new_selling_price}</strong> · Effective: {new Date(s.effective_at).toLocaleString()}
                      </div>
                      <div className="font-label text-label-sm text-light-outline">
                        By {s.created_by_name} · {s.reason}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-brand-yellow-soft font-label text-label-sm uppercase">
                        {s.status}
                      </span>
                      {s.status === 'pending' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/pricing/scheduled/${s.id}`, { method: 'DELETE' });
                            loadData();
                          }}
                          className="text-light-error font-label text-label-sm hover:underline"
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

      {activeTab === 'history' && (
        <div className="rounded-md bg-light-surface border border-light-outline-variant overflow-x-auto">
          <table className="w-full text-left border-collapse text-body-md">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase">
              <tr>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5">Old → New Price</th>
                <th className="px-4 py-2.5">Old → New MRP</th>
                <th className="px-4 py-2.5">Changed By</th>
                <th className="px-4 py-2.5">Reason</th>
                <th className="px-4 py-2.5">Changed At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="px-4 py-2.5 font-title">{h.product_name}</td>
                  <td className="px-4 py-2.5 font-mono">₹{h.old_selling_price} → ₹{h.new_selling_price}</td>
                  <td className="px-4 py-2.5 font-mono">₹{h.old_mrp} → ₹{h.new_mrp}</td>
                  <td className="px-4 py-2.5">{h.changed_by_name}</td>
                  <td className="px-4 py-2.5">{h.change_reason}</td>
                  <td className="px-4 py-2.5 font-mono text-[12px]">{h.changed_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </StaffShell>
  );
}
