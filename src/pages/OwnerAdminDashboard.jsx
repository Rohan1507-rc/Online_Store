import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api.js';
import { useShop } from '../context/ShopContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';

function RevenueBarChart({ series = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  if (series.length === 0) {
    return <div className="py-10 text-center text-[13px] text-neutral-500">No sales data in selected period.</div>;
  }
  const maxRev = Math.max(100, ...series.map((d) => Number(d.revenue || 0)));
  return (
    <div className="relative h-52 flex items-end gap-2 pt-6 pb-2 border-b border-neutral-200 overflow-x-auto">
      {series.map((d, idx) => {
        const pct = Math.max(6, Math.round((Number(d.revenue) / maxRev) * 100));
        const active = hoverIdx === idx;
        return (
          <div
            key={d.day}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            className="flex-1 min-w-[36px] flex flex-col items-center gap-1 h-full justify-end cursor-pointer"
          >
            {active && (
              <div className="px-2 py-0.5 rounded bg-neutral-900 text-white font-mono text-[11px] whitespace-nowrap">
                ₹{d.revenue} · {d.orders_count} ord
              </div>
            )}
            <div
              style={{ height: `${pct}%` }}
              className={`w-full max-w-[36px] rounded-t transition-colors ${
                active ? 'bg-brand-yellow' : 'bg-brand-green'
              }`}
            />
            <span className="font-mono text-[10px] text-neutral-500">{d.day.slice(5)}</span>
          </div>
        );
      })}
    </div>
  );
}

function HorizontalBarList({ items = [], labelKey, valueKey, suffix = '', prefix = '' }) {
  const max = Math.max(1, ...items.map((i) => Number(i[valueKey] || 0)));
  return (
    <div className="flex flex-col gap-2.5">
      {items.length === 0 ? (
        <div className="text-neutral-500 text-[13px]">No records yet.</div>
      ) : (
        items.map((item, idx) => {
          const val = Number(item[valueKey] || 0);
          const w = Math.max(4, Math.round((val / max) * 100));
          return (
            <div key={idx} className="flex flex-col gap-1">
              <div className="flex justify-between text-[12.5px]">
                <span className="font-medium text-neutral-800 truncate pr-2">{item[labelKey]}</span>
                <span className="font-mono font-semibold tabular-nums shrink-0 text-neutral-900">
                  {prefix}{val}{suffix}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-neutral-100 overflow-hidden">
                <div className="h-full bg-brand-green rounded-full" style={{ width: `${w}%` }} />
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

export function OwnerAdminDashboard() {
  const { showToast } = useShop();
  const [activeTab, setActiveTab] = useState('analytics');
  const [range, setRange] = useState('30d');
  const [analytics, setAnalytics] = useState(null);
  const [users, setUsers] = useState([]);
  const [rolesMeta, setRolesMeta] = useState({ roles: [], allPermissions: [] });
  const [orders, setOrders] = useState([]);
  const [partners, setPartners] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditRoleFilter, setAuditRoleFilter] = useState('all');

  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'order_viewer',
  });
  const [editingUser, setEditingUser] = useState(null);
  const [newPartner, setNewPartner] = useState({ name: '', phone: '', vehicleNo: '' });
  const [hrAccounts, setHrAccounts] = useState([]);
  const [hrForm, setHrForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    password: '',
    canCreateHr: false,
  });

  const loadAnalytics = useCallback(async () => {
    const data = await apiFetch(`/api/admin/analytics?range=${range}`);
    setAnalytics(data);
  }, [range]);

  const loadAdminTabs = useCallback(async () => {
    const [uRes, rRes, oRes, dpRes, alRes, hrRes] = await Promise.all([
      apiFetch('/api/admin/users'),
      apiFetch('/api/admin/roles'),
      apiFetch('/api/orders'),
      apiFetch('/api/delivery-partners'),
      apiFetch(`/api/admin/audit-logs?role=${auditRoleFilter}`),
      apiFetch('/api/admin/hr'),
    ]);
    setUsers(uRes.users || []);
    setRolesMeta(rRes);
    setOrders(oRes.orders || []);
    setPartners(dpRes.partners || []);
    setAuditLogs(alRes.logs || []);
    setHrAccounts(hrRes.hrAccounts || []);
  }, [auditRoleFilter]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  useEffect(() => {
    loadAdminTabs();
  }, [loadAdminTabs]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/users', { method: 'POST', body: newUser });
      setNewUser({ name: '', email: '', phone: '', password: '', role: 'order_viewer' });
      showToast('Account created', 'success');
      loadAdminTabs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const toggleUserActive = async (u) => {
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: { isActive: !u.isActive },
      });
      showToast(`${u.name} ${u.isActive ? 'deactivated' : 'activated'}`, 'info');
      loadAdminTabs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveUserPerms = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    try {
      await apiFetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        body: { role: editingUser.role, permissions: editingUser.permissions },
      });
      setEditingUser(null);
      showToast('Permissions updated', 'success');
      loadAdminTabs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeliveryUpdate = async (orderNumber, updates) => {
    try {
      await apiFetch(`/api/orders/${orderNumber}/delivery`, { method: 'PATCH', body: updates });
      showToast(`Updated ${orderNumber}`, 'success');
      loadAdminTabs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddPartner = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/delivery-partners', { method: 'POST', body: newPartner });
      setNewPartner({ name: '', phone: '', vehicleNo: '' });
      showToast('Partner added', 'success');
      loadAdminTabs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateHr = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/hr', { method: 'POST', body: hrForm });
      setHrForm({ name: '', email: '', phone: '', address: '', password: '', canCreateHr: false });
      showToast('HR account created', 'success');
      loadAdminTabs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleUpdateHr = async (id, payload, msg) => {
    try {
      await apiFetch(`/api/admin/hr/${id}`, { method: 'PATCH', body: payload });
      showToast(msg, 'info');
      loadAdminTabs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const navItems = [
    { id: 'analytics', label: 'Analytics', icon: 'analytics' },
    { id: 'hr', label: 'HR Accounts', icon: 'badge', badge: hrAccounts.length },
    { id: 'delivery', label: 'Delivery Dispatch', icon: 'two_wheeler' },
    { id: 'users', label: 'Staff & Roles', icon: 'manage_accounts' },
    { id: 'reports', label: 'CSV Reports', icon: 'download' },
    { id: 'audit', label: 'Audit Logs', icon: 'security' },
  ];

  const kpis = analytics?.kpis || {};
  const charts = analytics?.charts || {};

  return (
    <StaffShell
      title="Owner Command Center"
      subtitle="Revenue analytics, delivery dispatch, role permissions, audit trail & exports"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {activeTab === 'analytics' && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[16px] font-semibold text-neutral-900">Store Performance</h2>
            <div className="inline-flex rounded-md border border-neutral-200 bg-white p-0.5">
              {[
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: '90d', label: '90D' },
                { id: 'all', label: 'All' },
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={`px-3 py-1 rounded text-[12px] font-semibold transition-colors ${
                    range === r.id ? 'bg-brand-green text-white' : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-lg bg-white border border-neutral-200 p-3.5">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Total Sales ({range.toUpperCase()})</div>
              <div className="text-[22px] font-bold text-brand-green tabular-nums mt-0.5">₹{kpis.totalSales ?? 0}</div>
              <div className="text-[11.5px] text-neutral-500">
                vs prev: {kpis.salesGrowthPct >= 0 ? `+${kpis.salesGrowthPct}%` : `${kpis.salesGrowthPct}%`}
              </div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-3.5">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Revenue Breakdown</div>
              <div className="text-[16px] font-bold text-neutral-900 tabular-nums mt-0.5">₹{kpis.dailyRevenue ?? 0} today</div>
              <div className="text-[11.5px] text-neutral-500 tabular-nums">
                Wk ₹{kpis.weeklyRevenue ?? 0} · Mo ₹{kpis.monthlyRevenue ?? 0}
              </div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-3.5">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Orders</div>
              <div className="text-[22px] font-bold text-neutral-900 tabular-nums mt-0.5">{kpis.totalOrders ?? 0}</div>
              <div className="text-[11.5px] text-neutral-500">
                Done {kpis.completedOrders ?? 0} · Cancelled {kpis.cancelledOrders ?? 0}
              </div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-3.5">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Avg Order Value</div>
              <div className="text-[22px] font-bold text-neutral-900 tabular-nums mt-0.5">₹{kpis.averageOrderValue ?? 0}</div>
              <div className="text-[11.5px] text-neutral-500">Active: {kpis.activeOrders ?? 0}</div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-3.5">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Refunds & Exchanges</div>
              <div className="text-[16px] font-bold text-neutral-900 tabular-nums mt-0.5">
                {kpis.totalRefunds ?? 0} Refunds · {kpis.totalExchanges ?? 0} Exch
              </div>
              <div className="text-[11.5px] text-neutral-500 tabular-nums">
                ₹{kpis.totalRefundAmount ?? 0} refunded · {kpis.openReturnRequests ?? 0} open
              </div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-3.5">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Customer Growth</div>
              <div className="text-[22px] font-bold text-neutral-900 tabular-nums mt-0.5">{kpis.totalCustomers ?? 0}</div>
              <div className="text-[11.5px] text-brand-green font-medium">
                +{kpis.newCustomersInRange ?? 0} new in range
              </div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-3.5">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Low-Stock SKUs</div>
              <div className="text-[22px] font-bold text-red-600 tabular-nums mt-0.5">{kpis.lowStockCount ?? 0}</div>
              <div className="text-[11.5px] text-neutral-500">Below threshold</div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-3.5 flex flex-col justify-between">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Quick Exports</div>
              <div className="flex flex-wrap gap-1.5 mt-1">
                <a href="/api/admin/reports/sales" className="px-2.5 py-1 rounded bg-brand-green text-white text-[11px] font-semibold">
                  Sales CSV
                </a>
                <a href="/api/admin/reports/orders" className="px-2.5 py-1 rounded border border-neutral-300 text-neutral-800 text-[11px] font-semibold">
                  Orders CSV
                </a>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-lg bg-white border border-neutral-200 p-4">
              <h3 className="text-[15px] font-semibold text-neutral-900">Daily Revenue Trend</h3>
              <p className="text-[12px] text-neutral-500 mb-2">Hover bars to inspect daily figures</p>
              <RevenueBarChart series={charts.dailySeries} />
            </div>
            <div className="lg:col-span-5 rounded-lg bg-white border border-neutral-200 p-4">
              <h3 className="text-[15px] font-semibold text-neutral-900 mb-3">Best-Selling Categories</h3>
              <HorizontalBarList items={charts.bestCategories} labelKey="category_name" valueKey="revenue" prefix="₹" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-lg bg-white border border-neutral-200 p-4">
              <h3 className="text-[14px] font-semibold mb-3">Most Purchased</h3>
              <HorizontalBarList items={charts.mostPurchased} labelKey="product_name" valueKey="units_sold" suffix=" u" />
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-4">
              <h3 className="text-[14px] font-semibold mb-3">Most Added to Cart</h3>
              <HorizontalBarList items={charts.mostAddedToCart} labelKey="product_name" valueKey="cart_adds" suffix=" adds" />
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-4">
              <h3 className="text-[14px] font-semibold mb-3">High-Demand SKUs</h3>
              <HorizontalBarList items={charts.highDemandProducts} labelKey="name" valueKey="purchased_qty" suffix=" sold" />
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-4">
              <h3 className="text-[14px] font-semibold mb-3">Low-Stock Watchlist</h3>
              <ul className="divide-y divide-neutral-100 text-[13px]">
                {(charts.lowStockProducts || []).map((p) => (
                  <li key={p.id} className="py-2 flex justify-between">
                    <span className="truncate pr-2">{p.name}</span>
                    <span className="font-mono text-red-600 font-bold">{p.stock_qty}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'hr' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={handleCreateHr}
            className="lg:col-span-5 rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3 text-[13px]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">
                {hrAccounts.length === 0 ? 'Create First HR Account' : 'Create HR Account'}
              </h2>
              <Link to="/dashboard/hr" className="text-[12px] font-semibold text-brand-green hover:underline">
                Open HR Console →
              </Link>
            </div>
            <input
              required
              value={hrForm.name}
              onChange={(e) => setHrForm({ ...hrForm, name: e.target.value })}
              placeholder="HR Manager Name"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <input
              required
              type="email"
              value={hrForm.email}
              onChange={(e) => setHrForm({ ...hrForm, email: e.target.value })}
              placeholder="HR Login Email (e.g. hr@sudhirshop.in)"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <input
              required
              value={hrForm.phone}
              onChange={(e) => setHrForm({ ...hrForm, phone: e.target.value })}
              placeholder="Mobile Number"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <input
              value={hrForm.address}
              onChange={(e) => setHrForm({ ...hrForm, address: e.target.value })}
              placeholder="Office / Contact Address"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <input
              required
              type="password"
              value={hrForm.password}
              onChange={(e) => setHrForm({ ...hrForm, password: e.target.value })}
              placeholder="Initial Login Password (min 6)"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <label className="flex items-center gap-2 text-[12.5px] text-neutral-700">
              <input
                type="checkbox"
                checked={hrForm.canCreateHr}
                onChange={(e) => setHrForm({ ...hrForm, canCreateHr: e.target.checked })}
                className="rounded text-brand-green"
              />
              Authorize this HR account to create other HR accounts
            </label>
            <button type="submit" className="py-2 rounded-md bg-brand-green text-white font-semibold">
              Provision HR Account
            </button>
          </form>

          <div className="lg:col-span-7 rounded-lg bg-white border border-neutral-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-200 font-semibold text-[14px] bg-neutral-50">
              HR Accounts ({hrAccounts.length})
            </div>
            {hrAccounts.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-neutral-500">
                No HR accounts created yet. Use the form to create the first HR account.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {hrAccounts.map((hr) => (
                  <div key={hr.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-neutral-900">{hr.name}</span>
                        <span className={`px-2 py-0.5 rounded text-[10.5px] font-semibold ${hr.isActive ? 'bg-green-50 text-brand-green' : 'bg-red-50 text-red-700'}`}>
                          {hr.isActive ? 'Active' : 'Deactivated / Revoked'}
                        </span>
                      </div>
                      <div className="font-mono text-[11.5px] text-neutral-500">
                        {hr.email} · {hr.phone}
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[12px] text-neutral-700 mt-1">
                        <input
                          type="checkbox"
                          checked={hr.canCreateHr}
                          onChange={(e) =>
                            handleUpdateHr(
                              hr.id,
                              { canCreateHr: e.target.checked },
                              `HR creation authorization ${e.target.checked ? 'granted' : 'revoked'}`
                            )
                          }
                          className="rounded text-brand-green"
                        />
                        Can create other HR accounts
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateHr(
                            hr.id,
                            { isActive: !hr.isActive },
                            `HR ${hr.name} ${hr.isActive ? 'deactivated' : 'activated'}`
                          )
                        }
                        className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium"
                      >
                        {hr.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateHr(hr.id, { revoke: true }, `HR access revoked for ${hr.name}`)
                        }
                        className="px-2.5 py-1 rounded border border-red-200 text-red-700 text-[12px] font-medium hover:bg-red-50"
                      >
                        Revoke
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'delivery' && (
        <div className="flex flex-col gap-4">
          <form
            onSubmit={handleAddPartner}
            className="rounded-lg bg-white border border-neutral-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold uppercase text-neutral-500 mb-1">Rider Name</label>
              <input
                required
                value={newPartner.name}
                onChange={(e) => setNewPartner({ ...newPartner, name: e.target.value })}
                placeholder="Arun Kumar"
                className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-neutral-500 mb-1">Phone</label>
              <input
                required
                value={newPartner.phone}
                onChange={(e) => setNewPartner({ ...newPartner, phone: e.target.value })}
                placeholder="+91 99000 12345"
                className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-[13px]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase text-neutral-500 mb-1">Vehicle No.</label>
              <input
                required
                value={newPartner.vehicleNo}
                onChange={(e) => setNewPartner({ ...newPartner, vehicleNo: e.target.value })}
                placeholder="KA-01-XY-1234"
                className="w-full rounded-md border border-neutral-300 px-3 py-1.5 text-[13px]"
              />
            </div>
            <button type="submit" className="py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold">
              Add Partner
            </button>
          </form>

          {/* Mobile Cards */}
          <div className="grid grid-cols-1 gap-2.5 md:hidden">
            {orders.map((o) => (
              <div key={o.orderNumber} className="rounded-lg bg-white border border-neutral-200 p-3.5 flex flex-col gap-2.5 text-[13px]">
                <div className="flex justify-between items-center">
                  <span className="font-mono font-semibold text-brand-green">{o.orderNumber}</span>
                  <span className="text-[12px] text-neutral-500">{o.estimatedDeliveryMins} min</span>
                </div>
                <div className="font-semibold">{o.customerName}</div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    disabled={o.status === 'cancelled'}
                    value={o.deliveryPartnerId || ''}
                    onChange={(e) => handleDeliveryUpdate(o.orderNumber, { deliveryPartnerId: Number(e.target.value) || null })}
                    className="rounded border border-neutral-300 px-2 py-1 text-[12px]"
                  >
                    <option value="">Unassigned</option>
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  {o.status === 'cancelled' ? (
                    <span className="px-2 py-1 rounded bg-red-50 text-red-700 text-center text-[11px] font-semibold">
                      CANCELLED
                    </span>
                  ) : (
                    <select
                      value={o.status}
                      onChange={(e) => handleDeliveryUpdate(o.orderNumber, { status: e.target.value })}
                      className="rounded border border-neutral-300 px-2 py-1 text-[12px]"
                    >
                      <option value="confirmed">Confirmed</option>
                      <option value="packed">Packed</option>
                      <option value="out_for_delivery">Out for Delivery</option>
                      <option value="delivered">Delivered</option>
                    </select>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-lg bg-white border border-neutral-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-2.5">Order ID</th>
                  <th className="px-4 py-2.5">Customer & Address</th>
                  <th className="px-4 py-2.5">Partner</th>
                  <th className="px-4 py-2.5">ETA</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {orders.map((o) => (
                  <tr key={o.orderNumber}>
                    <td className="px-4 py-2.5 font-mono text-brand-green font-semibold">{o.orderNumber}</td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold">{o.customerName}</div>
                      <div className="text-[12px] text-neutral-500">{o.deliveryAddress?.fullAddress}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        disabled={o.status === 'cancelled'}
                        value={o.deliveryPartnerId || ''}
                        onChange={(e) => handleDeliveryUpdate(o.orderNumber, { deliveryPartnerId: Number(e.target.value) || null })}
                        className="rounded border border-neutral-300 px-2 py-1"
                      >
                        <option value="">Unassigned</option>
                        {partners.map((p) => (
                          <option key={p.id} value={p.id}>{p.name} ({p.vehicle_no})</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{o.estimatedDeliveryMins} min</td>
                    <td className="px-4 py-2.5">
                      {o.status === 'cancelled' ? (
                        <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 text-[11px] font-semibold">CANCELLED</span>
                      ) : (
                        <select
                          value={o.status}
                          onChange={(e) => handleDeliveryUpdate(o.orderNumber, { status: e.target.value })}
                          className="rounded border border-neutral-300 px-2 py-1 text-[12px] font-medium"
                        >
                          <option value="confirmed">Confirmed</option>
                          <option value="packed">Packed & Checked</option>
                          <option value="out_for_delivery">Out for Delivery</option>
                          <option value="delivered">Delivered</option>
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={handleCreateUser}
            className="lg:col-span-4 rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3 text-[13px]"
          >
            <h2 className="text-[15px] font-semibold">Create Employee Account</h2>
            <input
              required
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              placeholder="Full Name"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <input
              required
              type="email"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              placeholder="Email"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <input
              required
              value={newUser.phone}
              onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
              placeholder="Phone"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <input
              required
              type="password"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              placeholder="Password"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <select
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              className="rounded-md border border-neutral-300 px-3 py-2"
            >
              {rolesMeta.roles.map((r) => (
                <option key={r.role} value={r.role}>{r.label}</option>
              ))}
            </select>
            <button type="submit" className="py-2 rounded-md bg-brand-green text-white font-semibold">
              Create Account
            </button>
          </form>

          <div className="lg:col-span-8 rounded-lg bg-white border border-neutral-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-2.5">User</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold">{u.name}</div>
                      <div className="font-mono text-[11.5px] text-neutral-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-2.5 text-[12px] font-medium">{u.roleLabel}</td>
                    <td className="px-4 py-2.5">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${u.isActive ? 'bg-green-50 text-brand-green' : 'bg-red-50 text-red-700'}`}>
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setEditingUser({ ...u })}
                        className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium"
                      >
                        Permissions
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleUserActive(u)}
                        className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium"
                      >
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            { id: 'sales', title: 'Sales Report', desc: 'Daily revenue, valid orders & cancellations', icon: 'payments' },
            { id: 'inventory', title: 'Inventory Report', desc: 'Live SKUs, stock, MRP, prices & expiry', icon: 'inventory_2' },
            { id: 'orders', title: 'Order Report', desc: 'Unique SSS order IDs, payments & status', icon: 'receipt_long' },
            { id: 'returns', title: 'Returns & Refunds', desc: '3-stage return records & refund amounts', icon: 'assignment_return' },
          ].map((rep) => (
            <div key={rep.id} className="rounded-lg bg-white border border-neutral-200 p-4 flex flex-col justify-between gap-4">
              <div>
                <Icon name={rep.icon} className="text-[24px] text-brand-green mb-2" />
                <h3 className="text-[15px] font-semibold text-neutral-900">{rep.title}</h3>
                <p className="text-[12.5px] text-neutral-500 mt-1">{rep.desc}</p>
              </div>
              <a
                href={`/api/admin/reports/${rep.id}`}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-semibold"
              >
                <Icon name="download" className="text-[16px]" />
                Download CSV
              </a>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="rounded-lg bg-white border border-neutral-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3 bg-neutral-50">
            <h2 className="text-[14px] font-semibold">Employee Activity & Audit Trail</h2>
            <select
              value={auditRoleFilter}
              onChange={(e) => setAuditRoleFilter(e.target.value)}
              className="rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-[12.5px]"
            >
              <option value="all">All Roles</option>
              {rolesMeta.roles.map((r) => (
                <option key={r.role} value={r.role}>{r.label}</option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[12.5px]">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                <tr>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Entity</th>
                  <th className="px-4 py-2.5">Details</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-semibold">{log.actor_name}</td>
                    <td className="px-4 py-2.5 text-neutral-600">{log.actor_role}</td>
                    <td className="px-4 py-2.5 font-mono text-brand-green">{log.action}</td>
                    <td className="px-4 py-2.5 font-mono">{log.entity_type} #{log.entity_id}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] max-w-md truncate">{log.details_json}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-neutral-500">{log.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form onSubmit={handleSaveUserPerms} className="bg-white rounded-xl max-w-lg w-full p-5 border border-neutral-200">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[16px] font-semibold">Edit Role: {editingUser.name}</h3>
              <button type="button" onClick={() => setEditingUser(null)}>
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="mb-3">
              <label className="block text-[12px] font-semibold mb-1">Role</label>
              <select
                value={editingUser.role}
                onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value })}
                className="w-full rounded-md border border-neutral-300 px-3 py-2 text-[13px]"
              >
                {rolesMeta.roles.map((r) => (
                  <option key={r.role} value={r.role}>{r.label}</option>
                ))}
              </select>
            </div>
            <div className="mb-4">
              <label className="block text-[12px] font-semibold mb-1.5">Permissions</label>
              <div className="grid grid-cols-2 gap-2 max-h-52 overflow-y-auto p-2.5 border border-neutral-200 rounded-md">
                {rolesMeta.allPermissions.map((perm) => {
                  const checked = editingUser.permissions?.includes(perm) || editingUser.permissions?.includes('*');
                  return (
                    <label key={perm} className="flex items-center gap-2 font-mono text-[11.5px]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const base = (editingUser.permissions || []).filter((x) => x !== '*');
                          const next = e.target.checked
                            ? [...new Set([...base, perm])]
                            : base.filter((x) => x !== perm);
                          setEditingUser({ ...editingUser, permissions: next });
                        }}
                        className="rounded text-brand-green"
                      />
                      {perm}
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 rounded-md border border-neutral-200 text-[13px] font-medium"
              >
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </StaffShell>
  );
}
