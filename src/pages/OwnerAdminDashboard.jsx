import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { useShop } from '../context/ShopContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';

function RevenueBarChart({ series = [] }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  if (series.length === 0) {
    return <div className="py-10 text-center text-light-on-surface-variant">No sales data in selected period.</div>;
  }
  const maxRev = Math.max(100, ...series.map((d) => Number(d.revenue || 0)));
  return (
    <div className="flex flex-col gap-2">
      <div className="relative h-52 flex items-end gap-2 pt-6 pb-2 border-b border-light-outline-variant overflow-x-auto">
        {series.map((d, idx) => {
          const pct = Math.max(6, Math.round((Number(d.revenue) / maxRev) * 100));
          const active = hoverIdx === idx;
          return (
            <div
              key={d.day}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className="flex-1 min-w-[38px] flex flex-col items-center gap-1 h-full justify-end cursor-pointer"
            >
              {active && (
                <div className="px-2 py-0.5 rounded bg-light-inverse-surface text-light-inverse-on-surface font-mono text-[11px] whitespace-nowrap">
                  ₹{d.revenue} · {d.orders_count} ord
                </div>
              )}
              <div
                style={{ height: `${pct}%` }}
                className={`w-full max-w-[42px] rounded-t transition-colors ${
                  active ? 'bg-brand-yellow' : 'bg-brand-green'
                }`}
              />
              <span className="font-mono text-[10px] text-light-on-surface-variant">
                {d.day.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HorizontalBarList({ items = [], labelKey, valueKey, suffix = '', prefix = '' }) {
  const max = Math.max(1, ...items.map((i) => Number(i[valueKey] || 0)));
  return (
    <div className="flex flex-col gap-2.5">
      {items.length === 0 ? (
        <div className="text-light-on-surface-variant text-body-md">No records yet.</div>
      ) : (
        items.map((item, idx) => {
          const val = Number(item[valueKey] || 0);
          const w = Math.max(4, Math.round((val / max) * 100));
          return (
            <div key={idx} className="flex flex-col gap-1">
              <div className="flex justify-between text-body-md">
                <span className="font-title truncate pr-2">{item[labelKey]}</span>
                <span className="font-mono font-semibold tabular-nums shrink-0">
                  {prefix}{val}{suffix}
                </span>
              </div>
              <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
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

  // Create Employee Form
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'order_viewer',
  });
  const [editingUser, setEditingUser] = useState(null);

  // Delivery partner form
  const [newPartner, setNewPartner] = useState({ name: '', phone: '', vehicleNo: '' });

  const loadAnalytics = useCallback(async () => {
    const data = await apiFetch(`/api/admin/analytics?range=${range}`);
    setAnalytics(data);
  }, [range]);

  const loadAdminTabs = useCallback(async () => {
    const [uRes, rRes, oRes, dpRes, alRes] = await Promise.all([
      apiFetch('/api/admin/users'),
      apiFetch('/api/admin/roles'),
      apiFetch('/api/orders'),
      apiFetch('/api/delivery-partners'),
      apiFetch(`/api/admin/audit-logs?role=${auditRoleFilter}`),
    ]);
    setUsers(uRes.users || []);
    setRolesMeta(rRes);
    setOrders(oRes.orders || []);
    setPartners(dpRes.partners || []);
    setAuditLogs(alRes.logs || []);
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
      showToast('Employee account created', 'success');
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
      showToast('Role & permissions updated', 'success');
      loadAdminTabs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeliveryUpdate = async (orderNumber, updates) => {
    try {
      await apiFetch(`/api/orders/${orderNumber}/delivery`, {
        method: 'PATCH',
        body: updates,
      });
      showToast(`Updated delivery for ${orderNumber}`, 'success');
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
      showToast('Delivery partner added', 'success');
      loadAdminTabs();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const navItems = [
    { id: 'analytics', label: 'Business Analytics', icon: 'analytics' },
    { id: 'delivery', label: 'Delivery Dispatch', icon: 'two_wheeler' },
    { id: 'users', label: 'Roles & Employees', icon: 'manage_accounts' },
    { id: 'reports', label: 'Reports & Export', icon: 'download' },
    { id: 'audit', label: 'Audit & Activity', icon: 'security' },
  ];

  const kpis = analytics?.kpis || {};
  const charts = analytics?.charts || {};

  return (
    <StaffShell
      title="Owner / Admin Dashboard"
      subtitle="Central business analytics, role permissions, delivery dispatch, audit logs & downloadable reports"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {activeTab === 'analytics' && (
        <div className="flex flex-col gap-6">
          {/* Date Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-headline text-headline-md">Live Business Performance</h2>
            <div className="flex items-center gap-2">
              {[
                { id: '7d', label: '7 Days' },
                { id: '30d', label: '30 Days' },
                { id: '90d', label: '90 Days' },
                { id: 'all', label: 'All Time' },
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRange(r.id)}
                  className={`px-3.5 py-1.5 rounded-full font-label text-label-md border transition-colors ${
                    range === r.id
                      ? 'bg-brand-green text-white border-brand-green'
                      : 'bg-light-surface border-light-outline-variant hover:border-brand-green'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {/* 12 Core KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
              <div className="font-label text-label-sm text-light-on-surface-variant">TOTAL SALES ({range.toUpperCase()})</div>
              <div className="font-headline text-headline-lg tabular-nums text-brand-green">₹{kpis.totalSales ?? 0}</div>
              <div className="font-label text-label-sm text-light-on-surface-variant">
                Period comparison: {kpis.salesGrowthPct >= 0 ? `+${kpis.salesGrowthPct}%` : `${kpis.salesGrowthPct}%`}
              </div>
            </div>
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
              <div className="font-label text-label-sm text-light-on-surface-variant">DAILY / WEEKLY / MONTHLY</div>
              <div className="font-title text-title-md tabular-nums">₹{kpis.dailyRevenue ?? 0} today</div>
              <div className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                Wk: ₹{kpis.weeklyRevenue ?? 0} · Mo: ₹{kpis.monthlyRevenue ?? 0}
              </div>
            </div>
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
              <div className="font-label text-label-sm text-light-on-surface-variant">TOTAL ORDERS</div>
              <div className="font-headline text-headline-lg tabular-nums">{kpis.totalOrders ?? 0}</div>
              <div className="font-label text-label-sm text-light-on-surface-variant">
                Done: {kpis.completedOrders ?? 0} · Cancelled: {kpis.cancelledOrders ?? 0}
              </div>
            </div>
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
              <div className="font-label text-label-sm text-light-on-surface-variant">AVERAGE ORDER VALUE</div>
              <div className="font-headline text-headline-lg tabular-nums">₹{kpis.averageOrderValue ?? 0}</div>
              <div className="font-label text-label-sm text-light-on-surface-variant">
                Active orders: {kpis.activeOrders ?? 0}
              </div>
            </div>
            <div className="rounded-md bg-brand-yellow-soft border border-brand-yellow p-4">
              <div className="font-label text-label-sm text-on-brand-yellow-soft">REFUNDS & EXCHANGES</div>
              <div className="font-headline text-headline-md tabular-nums">
                {kpis.totalRefunds ?? 0} Refunds · {kpis.totalExchanges ?? 0} Exchanges
              </div>
              <div className="font-label text-label-sm text-on-brand-yellow-soft tabular-nums">
                Refunded: ₹{kpis.totalRefundAmount ?? 0} · Open: {kpis.openReturnRequests ?? 0}
              </div>
            </div>
            <div className="rounded-md bg-brand-green-soft border border-brand-green p-4">
              <div className="font-label text-label-sm text-on-brand-green-soft">CUSTOMER GROWTH</div>
              <div className="font-headline text-headline-lg tabular-nums">{kpis.totalCustomers ?? 0}</div>
              <div className="font-label text-label-sm text-on-brand-green-soft">
                +{kpis.newCustomersInRange ?? 0} new in selected range
              </div>
            </div>
            <div className="rounded-md bg-light-error-container border border-light-error p-4">
              <div className="font-label text-label-sm text-light-on-error-container">LOW-STOCK PRODUCTS</div>
              <div className="font-headline text-headline-lg tabular-nums">{kpis.lowStockCount ?? 0}</div>
              <div className="font-label text-label-sm text-light-on-error-container">Needs restock review</div>
            </div>
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
              <div className="font-label text-label-sm text-light-on-surface-variant">QUICK EXPORTS</div>
              <div className="flex flex-wrap gap-1.5 mt-1">
                <a href="/api/admin/reports/sales" className="px-2 py-1 rounded bg-brand-green text-white font-label text-label-sm">
                  Sales CSV
                </a>
                <a href="/api/admin/reports/orders" className="px-2 py-1 rounded border border-brand-green text-brand-green font-label text-label-sm">
                  Orders CSV
                </a>
              </div>
            </div>
          </div>

          {/* Interactive Revenue Graph & Best-Selling Categories */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-md bg-light-surface border border-light-outline-variant p-5">
              <h3 className="font-headline text-headline-md mb-1">Daily Revenue Trend</h3>
              <p className="font-label text-label-sm text-light-on-surface-variant mb-2">
                Hover bars to inspect daily revenue and order volume
              </p>
              <RevenueBarChart series={charts.dailySeries} />
            </div>

            <div className="lg:col-span-5 rounded-md bg-light-surface border border-light-outline-variant p-5">
              <h3 className="font-headline text-headline-md mb-3">Best-Selling Categories</h3>
              <HorizontalBarList
                items={charts.bestCategories}
                labelKey="category_name"
                valueKey="revenue"
                prefix="₹"
              />
            </div>
          </div>

          {/* Product Demand Insights */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
              <h3 className="font-title text-title-lg mb-3">Most Purchased</h3>
              <HorizontalBarList
                items={charts.mostPurchased}
                labelKey="product_name"
                valueKey="units_sold"
                suffix=" units"
              />
            </div>
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
              <h3 className="font-title text-title-lg mb-3">Most Added to Cart</h3>
              <HorizontalBarList
                items={charts.mostAddedToCart}
                labelKey="product_name"
                valueKey="cart_adds"
                suffix=" adds"
              />
            </div>
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
              <h3 className="font-title text-title-lg mb-3">High-Demand Products</h3>
              <HorizontalBarList
                items={charts.highDemandProducts}
                labelKey="name"
                valueKey="purchased_qty"
                suffix=" sold"
              />
            </div>
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
              <h3 className="font-title text-title-lg mb-3">Low-Stock Products</h3>
              <ul className="divide-y divide-light-outline-variant text-body-md">
                {(charts.lowStockProducts || []).map((p) => (
                  <li key={p.id} className="py-2 flex justify-between">
                    <span className="truncate pr-2">{p.name}</span>
                    <span className="font-mono text-light-error font-bold">{p.stock_qty} left</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'delivery' && (
        <div className="flex flex-col gap-5">
          <form
            onSubmit={handleAddPartner}
            className="rounded-md bg-light-surface border border-light-outline-variant p-4 flex flex-wrap items-end gap-3"
          >
            <div>
              <label className="block font-label text-label-sm mb-1">Delivery Partner Name</label>
              <input
                required
                value={newPartner.name}
                onChange={(e) => setNewPartner({ ...newPartner, name: e.target.value })}
                placeholder="e.g. Arun Kumar"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
            </div>
            <div>
              <label className="block font-label text-label-sm mb-1">Phone</label>
              <input
                required
                value={newPartner.phone}
                onChange={(e) => setNewPartner({ ...newPartner, phone: e.target.value })}
                placeholder="+91 99000 12345"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
            </div>
            <div>
              <label className="block font-label text-label-sm mb-1">Vehicle No.</label>
              <input
                required
                value={newPartner.vehicleNo}
                onChange={(e) => setNewPartner({ ...newPartner, vehicleNo: e.target.value })}
                placeholder="KA-01-XY-1234"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded bg-brand-green text-white font-label text-label-md">
              Add Delivery Partner
            </button>
          </form>

          <div className="rounded-md bg-light-surface border border-light-outline-variant overflow-x-auto">
            <table className="w-full text-left border-collapse text-body-md">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase">
                <tr>
                  <th className="px-4 py-2.5">Order ID</th>
                  <th className="px-4 py-2.5">Customer & Address</th>
                  <th className="px-4 py-2.5">Delivery Partner</th>
                  <th className="px-4 py-2.5">ETA (mins)</th>
                  <th className="px-4 py-2.5">Delivery Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {orders.map((o) => (
                  <tr key={o.orderNumber}>
                    <td className="px-4 py-3 font-mono text-brand-green">{o.orderNumber}</td>
                    <td className="px-4 py-3">
                      <div className="font-title">{o.customerName}</div>
                      <div className="font-label text-label-sm text-light-on-surface-variant">
                        {o.deliveryAddress?.fullAddress}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        disabled={o.status === 'cancelled'}
                        value={o.deliveryPartnerId || ''}
                        onChange={(e) =>
                          handleDeliveryUpdate(o.orderNumber, { deliveryPartnerId: Number(e.target.value) || null })
                        }
                        className="rounded border border-light-outline-variant px-2 py-1 text-body-md"
                      >
                        <option value="">Unassigned</option>
                        {partners.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.vehicle_no})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{o.estimatedDeliveryMins} min</td>
                    <td className="px-4 py-3">
                      {o.status === 'cancelled' ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
                          CANCELLED
                        </span>
                      ) : (
                        <select
                          value={o.status}
                          onChange={(e) =>
                            handleDeliveryUpdate(o.orderNumber, { status: e.target.value })
                          }
                          className="rounded border border-light-outline-variant px-2 py-1 font-label text-label-sm"
                        >
                          <option value="confirmed">Confirmed</option>
                          <option value="packed">Packed & Quality Checked</option>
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleCreateUser}
            className="lg:col-span-4 rounded-md bg-light-surface border border-light-outline-variant p-5 flex flex-col gap-3"
          >
            <h2 className="font-headline text-headline-md">Create Employee / Account</h2>
            <input
              required
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              placeholder="Full Name"
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            />
            <input
              required
              type="email"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              placeholder="Email"
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            />
            <input
              required
              value={newUser.phone}
              onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
              placeholder="Phone"
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            />
            <input
              required
              type="password"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              placeholder="Password"
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            />
            <select
              value={newUser.role}
              onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            >
              {rolesMeta.roles.map((r) => (
                <option key={r.role} value={r.role}>
                  {r.label}
                </option>
              ))}
            </select>
            <button type="submit" className="py-2.5 rounded bg-brand-green text-white font-label text-label-lg">
              Create Account
            </button>
          </form>

          <div className="lg:col-span-8 rounded-md bg-light-surface border border-light-outline-variant overflow-x-auto">
            <table className="w-full text-left border-collapse text-body-md">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase">
                <tr>
                  <th className="px-4 py-2.5">User</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="font-title">{u.name}</div>
                      <div className="font-mono text-[12px] text-light-on-surface-variant">{u.email}</div>
                    </td>
                    <td className="px-4 py-3 font-label text-label-sm">{u.roleLabel}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                          u.isActive
                            ? 'bg-brand-green-soft text-on-brand-green-soft'
                            : 'bg-light-error-container text-light-on-error-container'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="px-4 py-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingUser({ ...u })}
                        className="px-2.5 py-1 rounded border border-light-outline-variant hover:border-brand-green font-label text-label-sm"
                      >
                        Edit Role/Perms
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleUserActive(u)}
                        className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm"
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { id: 'sales', title: 'Sales Report', desc: 'Daily revenue, valid orders, cancellations & totals', icon: 'payments' },
            { id: 'inventory', title: 'Inventory Report', desc: 'Live SKUs, stock quantities, MRP, selling price & expiry', icon: 'inventory_2' },
            { id: 'orders', title: 'Order Report', desc: 'All SSS-YYYYMMDD-XXXX orders, payments & statuses', icon: 'receipt_long' },
            { id: 'returns', title: 'Refund & Exchange Report', desc: 'All return requests, 3-stage outcomes & refund amounts', icon: 'assignment_return' },
          ].map((rep) => (
            <div
              key={rep.id}
              className="rounded-md bg-light-surface border border-light-outline-variant p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <Icon name={rep.icon} className="text-[30px] text-brand-green mb-2" />
                <h3 className="font-headline text-headline-md">{rep.title}</h3>
                <p className="font-body text-body-md text-light-on-surface-variant mt-1">{rep.desc}</p>
              </div>
              <a
                href={`/api/admin/reports/${rep.id}`}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded bg-brand-green text-white font-label text-label-md hover:bg-light-primary"
              >
                <Icon name="download" className="text-[18px]" />
                <span>Download CSV</span>
              </a>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="rounded-md bg-light-surface border border-light-outline-variant overflow-hidden">
          <div className="px-4 py-3 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3 bg-light-surface-container-low">
            <h2 className="font-title text-title-lg">Employee Activity & Security Audit Logs</h2>
            <select
              value={auditRoleFilter}
              onChange={(e) => setAuditRoleFilter(e.target.value)}
              className="rounded border border-light-outline-variant px-3 py-1.5 text-body-md"
            >
              <option value="all">All Roles</option>
              {rolesMeta.roles.map((r) => (
                <option key={r.role} value={r.role}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-body-md">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase">
                <tr>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Entity</th>
                  <th className="px-4 py-2.5">Details</th>
                  <th className="px-4 py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-title">{log.actor_name}</td>
                    <td className="px-4 py-2.5 font-label text-label-sm">{log.actor_role}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px] text-brand-green">{log.action}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px]">
                      {log.entity_type} #{log.entity_id}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] max-w-md truncate">{log.details_json}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{log.created_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit User Role & Permissions Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveUserPerms}
            className="bg-light-surface rounded-lg max-w-lg w-full p-6 border border-light-outline-variant"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-headline text-headline-md">Edit Role & Permissions: {editingUser.name}</h3>
              <button type="button" onClick={() => setEditingUser(null)}>
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="mb-4">
              <label className="block font-label text-label-md mb-1">Role</label>
              <select
                value={editingUser.role}
                onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value })}
                className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"
              >
                {rolesMeta.roles.map((r) => (
                  <option key={r.role} value={r.role}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="mb-4">
              <label className="block font-label text-label-md mb-2">Permissions</label>
              <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto p-2 border rounded border-light-outline-variant">
                {rolesMeta.allPermissions.map((perm) => {
                  const checked = editingUser.permissions?.includes(perm) || editingUser.permissions?.includes('*');
                  return (
                    <label key={perm} className="flex items-center gap-2 font-mono text-[12px]">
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
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md"
              >
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded bg-brand-green text-white font-label text-label-md">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </StaffShell>
  );
}
