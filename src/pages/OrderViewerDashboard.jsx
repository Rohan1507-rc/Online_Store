import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';
import { hasAnyPerm } from '../utils/roleRouting.js';

const PENDING_ALERT_SECONDS = 20;

const STAGE_META = {
  pending_availability: { label: 'Confirm Availability', badge: 'bg-amber-50 text-amber-900 border-amber-200', step: 0 },
  out_of_stock: { label: 'Out of Stock Issue', badge: 'bg-red-50 text-red-800 border-red-200', step: 0 },
  order_confirmed: { label: 'Order Confirmed', badge: 'bg-blue-50 text-blue-800 border-blue-200', step: 1 },
  packing_in_progress: { label: 'Packing in Progress', badge: 'bg-indigo-50 text-indigo-800 border-indigo-200', step: 2 },
  packed_ready: { label: 'Packed & Ready', badge: 'bg-emerald-50 text-emerald-800 border-emerald-200', step: 3 },
  rider_assigned: { label: 'Rider Assigned', badge: 'bg-sky-50 text-sky-800 border-sky-200', step: 4 },
  out_for_delivery: { label: 'Out for Delivery', badge: 'bg-green-50 text-brand-green border-green-200', step: 5 },
  delivered: { label: 'Delivered', badge: 'bg-green-100 text-brand-green border-green-300', step: 6 },
  cancelled: { label: 'Cancelled', badge: 'bg-red-50 text-red-700 border-red-200', step: -1 },
};

const WORKFLOW_STEPS = [
  'Availability',
  'Confirmed',
  'Packing',
  'Packed & Ready',
  'Rider Assigned',
  'Out for Delivery',
  'Delivered',
];

function parseServerMs(ts) {
  if (!ts) return Date.now();
  const s = String(ts).trim();
  const iso = s.includes('T') ? s : `${s.replace(' ', 'T')}Z`;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : Date.now();
}

function formatOrderTime(ts) {
  const ms = parseServerMs(ts);
  const d = new Date(ms);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${rem}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function OrderViewerDashboard() {
  const { user } = useAuth();
  const { showToast } = useShop();

  // Default Home Screen = LIVE ORDERS
  const [activeTab, setActiveTab] = useState('live');
  const [orders, setOrders] = useState([]);
  const [counts, setCounts] = useState({ live: 0, riderAssigned: 0, completed: 0, cancelled: 0 });
  const [partners, setPartners] = useState([]);

  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [busyOrder, setBusyOrder] = useState('');
  const [selectedRiders, setSelectedRiders] = useState({});
  const [oosEditorOrder, setOosEditorOrder] = useState(null);
  const [oosItemIds, setOosItemIds] = useState([]);
  const [oosNote, setOosNote] = useState('');
  const [historyOpen, setHistoryOpen] = useState({});

  const canProcessOrders = hasAnyPerm(user, [
    'orders:process',
    'orders:manage',
    'delivery:manage',
    'inventory:manage',
  ]);

  const loadOrders = useCallback(async () => {
    const params = new URLSearchParams();
    params.set('section', activeTab);
    if (search.trim()) params.set('search', search.trim());
    if (stageFilter !== 'all') params.set('workflowStage', stageFilter);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);

    try {
      const [ordRes, partnerRes] = await Promise.all([
        apiFetch(`/api/orders?${params.toString()}`),
        apiFetch('/api/delivery-partners'),
      ]);
      setOrders(ordRes.orders || []);
      if (ordRes.counts) setCounts(ordRes.counts);
      const partnerList = partnerRes.partners || [];
      setPartners(partnerList);
      setLastSyncedAt(
        new Date().toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        })
      );
    } catch (_) {
      // ignore transient poll failures
    }
  }, [activeTab, search, stageFilter, dateFrom, dateTo]);

  useEffect(() => {
    setStageFilter('all');
  }, [activeTab]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // Live updates every 4s across multiple staff members
  useEffect(() => {
    const pollId = setInterval(() => {
      loadOrders();
    }, 4000);
    return () => clearInterval(pollId);
  }, [loadOrders]);

  // 1-second local clock for accurate 20-second pending order alert timers
  useEffect(() => {
    const tickId = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tickId);
  }, []);

  const runWorkflowAction = async (order, action, extraBody = {}) => {
    if (!canProcessOrders || busyOrder) return;
    setBusyOrder(order.orderNumber);
    try {
      const res = await apiFetch(`/api/orders/${order.orderNumber}/workflow`, {
        method: 'POST',
        body: {
          action,
          expectedStage: order.workflowStage,
          ...extraBody,
        },
      });
      if (action === 'flag_out_of_stock') {
        setOosEditorOrder(null);
        setOosItemIds([]);
        setOosNote('');
      }
      const nextStage = res.order?.workflowStage;
      if (action === 'confirm_availability') {
        showToast(`Order ${order.orderNumber}: Availability confirmed`, 'success');
      } else if (action === 'flag_out_of_stock') {
        showToast(`Order ${order.orderNumber}: Marked out of stock`, 'warn');
      } else if (action === 'cancel_out_of_stock') {
        showToast(`Order ${order.orderNumber}: Cancelled & refunded`, 'info');
      } else if (action === 'assign_rider') {
        showToast(`Order ${order.orderNumber}: Rider assigned`, 'success');
      } else if (action === 'mark_delivered') {
        showToast(`Order ${order.orderNumber}: Delivered`, 'success');
      } else if (nextStage) {
        showToast(`Order ${order.orderNumber}: ${STAGE_META[nextStage]?.label || nextStage}`, 'success');
      }
      await loadOrders();
    } catch (err) {
      showToast(err.message, err.status === 409 ? 'warn' : 'error');
      await loadOrders();
    } finally {
      setBusyOrder('');
    }
  };

  // Prioritize pending/alert orders at the top during rush hour
  const sortedOrders = useMemo(() => {
    const list = [...orders];
    if (activeTab === 'live' || activeTab === 'rider_assigned') {
      return list.sort((a, b) => {
        const ageA = Math.floor((nowMs - parseServerMs(a.stageUpdatedAt || a.createdAt)) / 1000);
        const ageB = Math.floor((nowMs - parseServerMs(b.stageUpdatedAt || b.createdAt)) / 1000);
        const alertA = ageA >= PENDING_ALERT_SECONDS ? 1 : 0;
        const alertB = ageB >= PENDING_ALERT_SECONDS ? 1 : 0;
        if (alertA !== alertB) return alertB - alertA;
        if (a.availabilityStatus === 'out_of_stock' && b.availabilityStatus !== 'out_of_stock') return -1;
        if (b.availabilityStatus === 'out_of_stock' && a.availabilityStatus !== 'out_of_stock') return 1;
        return parseServerMs(b.createdAt) - parseServerMs(a.createdAt);
      });
    }
    return list;
  }, [orders, activeTab, nowMs]);

  const urgentCount = useMemo(() => {
    return sortedOrders.filter((o) => {
      if (activeTab !== 'live') return false;
      const elapsed = Math.floor((nowMs - parseServerMs(o.stageUpdatedAt || o.createdAt)) / 1000);
      return elapsed >= PENDING_ALERT_SECONDS || o.availabilityStatus === 'out_of_stock';
    }).length;
  }, [sortedOrders, activeTab, nowMs]);

  const navItems = [
    { id: 'live', label: 'LIVE ORDERS', icon: 'bolt', badge: counts.live },
    { id: 'rider_assigned', label: 'RIDER ASSIGNED', icon: 'two_wheeler', badge: counts.riderAssigned },
    { id: 'completed', label: 'COMPLETED ORDERS', icon: 'task_alt', badge: counts.completed },
    { id: 'cancelled', label: 'CANCELLED ORDERS', icon: 'cancel', badge: counts.cancelled },
  ];

  const defaultPartnerId = partners.find((p) => Number(p.is_available) === 1)?.id || partners[0]?.id || '';

  return (
    <div id="order-view">
      <StaffShell
        variant="topbar"
        hideStoreLink
        title="Order Processing Desk"
        subtitle="Rush-hour live orders, product availability check, packing & rider dispatch"
        navItems={navItems}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        headerActions={
          <div className="flex items-center gap-2">
            {urgentCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-50 border border-red-300 text-red-800 text-[11px] font-bold">
                <Icon name="warning" className="text-[14px]" />
                {urgentCount} Urgent
              </span>
            )}
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-green-50 border border-green-200 text-brand-green text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-green" />
              Live {lastSyncedAt ? `· ${lastSyncedAt}` : ''}
            </span>
          </div>
        }
      >
        {/* Rush-Hour Search & Filter Toolbar */}
        <section
          aria-label="Order filters"
          className="rounded-lg bg-white border border-neutral-200 p-3 mb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadOrders();
            }}
            className="lg:col-span-5 flex gap-2"
          >
            <div className="flex-1 flex items-center gap-2 rounded-md border border-neutral-300 px-2.5 py-2 bg-neutral-50 focus-within:bg-white focus-within:border-brand-green">
              <Icon name="search" className="text-[18px] text-neutral-400 shrink-0" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Order ID, customer name or mobile..."
                className="w-full bg-transparent text-[13px] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-semibold shrink-0"
            >
              Search
            </button>
          </form>

          <div className="lg:col-span-3">
            {activeTab === 'live' ? (
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                aria-label="Filter live order status"
                className="w-full rounded-md border border-neutral-300 px-2.5 py-2 text-[13px] bg-white"
              >
                <option value="all">All Live Stages ({counts.live})</option>
                <option value="pending_availability">Confirm Availability</option>
                <option value="out_of_stock">Out of Stock Alert</option>
                <option value="order_confirmed">Order Confirmed</option>
                <option value="packing_in_progress">Packing in Progress</option>
                <option value="packed_ready">Packed & Ready</option>
              </select>
            ) : activeTab === 'rider_assigned' ? (
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                aria-label="Filter rider stage"
                className="w-full rounded-md border border-neutral-300 px-2.5 py-2 text-[13px] bg-white"
              >
                <option value="all">All Rider Stages ({counts.riderAssigned})</option>
                <option value="rider_assigned">Rider Assigned</option>
                <option value="out_for_delivery">Out for Delivery</option>
              </select>
            ) : (
              <div className="text-[12.5px] font-medium text-neutral-600 px-1">
                Showing {orders.length} {activeTab === 'completed' ? 'delivered' : 'cancelled'} order(s)
              </div>
            )}
          </div>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="From date"
            className="lg:col-span-2 rounded-md border border-neutral-300 px-2.5 py-2 text-[13px] bg-white"
          />
          <div className="lg:col-span-2 flex items-center gap-2">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              className="flex-1 min-w-0 rounded-md border border-neutral-300 px-2.5 py-2 text-[13px] bg-white"
            />
            {(search || stageFilter !== 'all' || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStageFilter('all');
                  setDateFrom('');
                  setDateTo('');
                }}
                className="px-2.5 py-2 rounded-md border border-neutral-300 text-[12px] font-semibold text-neutral-700 hover:bg-neutral-100 shrink-0"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={loadOrders}
              aria-label="Refresh orders"
              className="p-2 rounded-md border border-neutral-300 text-neutral-700 hover:border-brand-green hover:text-brand-green shrink-0"
            >
              <Icon name="refresh" className="text-[18px]" />
            </button>
          </div>
        </section>

        {!canProcessOrders && (
          <div className="mb-4 rounded-lg border border-neutral-200 bg-white px-4 py-2.5 text-[12.5px] text-neutral-700 flex items-center gap-2">
            <Icon name="lock" className="text-[16px] text-neutral-500" />
            <span>Read-only access: you can monitor live orders, timers, and status. Staff with order processing permission execute actions.</span>
          </div>
        )}

        {/* Order Cards Grid */}
        {sortedOrders.length === 0 ? (
          <div className="rounded-lg bg-white border border-neutral-200 p-10 text-center">
            <Icon name="receipt_long" className="text-[36px] text-neutral-300 mb-2 mx-auto" />
            <p className="text-[15px] font-semibold text-neutral-800">
              {activeTab === 'live'
                ? 'No pending live orders right now'
                : activeTab === 'rider_assigned'
                ? 'No orders currently assigned to riders'
                : activeTab === 'completed'
                ? 'No completed orders match filters'
                : 'No cancelled orders match filters'}
            </p>
            <p className="text-[12.5px] text-neutral-500 mt-1">
              New incoming customer orders appear automatically in Live Orders.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {sortedOrders.map((order) => {
              const effectiveKey =
                order.availabilityStatus === 'out_of_stock' && order.status !== 'cancelled'
                  ? 'out_of_stock'
                  : order.workflowStage;
              const meta = STAGE_META[effectiveKey] || STAGE_META.pending_availability;
              const stageAgeSec = Math.max(
                0,
                Math.floor((nowMs - parseServerMs(order.stageUpdatedAt || order.createdAt)) / 1000)
              );
              const isActionRequired =
                activeTab === 'live' &&
                order.status !== 'delivered' &&
                order.status !== 'cancelled' &&
                (stageAgeSec >= PENDING_ALERT_SECONDS || order.availabilityStatus === 'out_of_stock');

              const isBusy = busyOrder === order.orderNumber;
              const isOosEditing = oosEditorOrder === order.orderNumber;
              const chosenRider = selectedRiders[order.orderNumber] || defaultPartnerId;
              const payBadge =
                order.paymentStatus === 'paid'
                  ? 'bg-green-50 text-brand-green border-green-200'
                  : order.paymentStatus === 'refunded'
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-amber-50 text-amber-900 border-amber-200';

              return (
                <article
                  key={order.orderNumber}
                  className={`rounded-lg bg-white overflow-hidden flex flex-col justify-between transition-colors ${
                    isActionRequired
                      ? 'border-2 border-red-500 bg-red-50/20 shadow-sm'
                      : 'border border-neutral-200'
                  }`}
                >
                  <div>
                    {/* 20-Second Pending Alert Strip */}
                    {isActionRequired && (
                      <div
                        role="alert"
                        className="px-3.5 py-2 bg-red-600 text-white flex flex-wrap items-center justify-between gap-2 text-[12px] font-bold tracking-wide"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Icon name="warning" className="text-[16px]" />
                          ACTION REQUIRED – ORDER PENDING
                        </span>
                        <span className="font-mono tabular-nums">
                          {order.availabilityStatus === 'out_of_stock'
                            ? 'Out of stock — resolve now'
                            : `Waiting ${formatDuration(stageAgeSec)}`}
                        </span>
                      </div>
                    )}

                    {/* Card Top Header: Order ID, Stage, Timestamp, Timer */}
                    <div className="px-3.5 py-3 border-b border-neutral-100 flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[14px] font-bold text-neutral-900">
                            {order.orderNumber}
                          </span>
                          <span className={`px-2 py-0.5 rounded border text-[11px] font-bold ${meta.badge}`}>
                            {meta.label}
                          </span>
                        </div>
                        <div className="text-[11.5px] text-neutral-500 mt-0.5">
                          Order Time: {formatOrderTime(order.createdAt)}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-[18px] font-bold text-neutral-900 tabular-nums leading-tight">
                          ₹{order.totalAmount}
                        </div>
                        <div className="flex items-center justify-end gap-1.5 mt-0.5">
                          <span className={`px-1.5 py-0.5 rounded border text-[10.5px] font-semibold uppercase ${payBadge}`}>
                            {order.paymentMethod} · {order.paymentStatus}
                          </span>
                          {activeTab === 'live' && !isActionRequired && (
                            <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700 font-mono text-[10.5px] tabular-nums">
                              {Math.max(0, PENDING_ALERT_SECONDS - stageAgeSec)}s
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Customer Name, Mobile & Dhule Address */}
                    <div className="px-3.5 py-2.5 bg-neutral-50/70 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                        <span className="font-semibold text-neutral-900">{order.customerName}</span>
                        <a
                          href={`tel:${order.customerPhone}`}
                          className="inline-flex items-center gap-1 font-mono text-brand-green font-semibold hover:underline"
                        >
                          <Icon name="call" className="text-[14px]" />
                          {order.customerPhone}
                        </a>
                      </div>
                      <div className="text-[12px] text-neutral-600 truncate max-w-full">
                        {order.deliveryAddress?.fullAddress} {order.deliveryAddress?.pincode}
                      </div>
                    </div>

                    {/* Ordered Products & Quantities (Always visible for rush hour!) */}
                    <div className="px-3.5 py-2.5 border-b border-neutral-100">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 mb-1.5">
                        Ordered Products ({order.items.reduce((s, i) => s + i.quantity, 0)} items)
                      </div>
                      <ul className="divide-y divide-neutral-100">
                        {order.items.map((item) => {
                          const flaggedOos = order.outOfStockItemIds?.includes(item.id);
                          return (
                            <li
                              key={item.id}
                              className={`py-1.5 flex items-center justify-between gap-2 text-[13px] ${
                                flaggedOos ? 'bg-red-50 px-2 rounded' : ''
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="px-1.5 py-0.5 rounded bg-neutral-900 text-white font-mono text-[11.5px] font-bold shrink-0">
                                  {item.quantity}×
                                </span>
                                <span className="font-semibold text-neutral-900 truncate">
                                  {item.productName}
                                </span>
                                <span className="text-neutral-500 text-[12px] shrink-0">
                                  ({item.packSize})
                                </span>
                                {flaggedOos && (
                                  <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold uppercase shrink-0">
                                    Out of stock
                                  </span>
                                )}
                              </div>
                              <span className="font-semibold text-neutral-800 tabular-nums shrink-0">
                                ₹{item.lineTotal}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {/* Compact Visual Stage Stepper */}
                    {order.status !== 'cancelled' && (
                      <div className="px-3.5 py-2 border-b border-neutral-100 bg-white">
                        <div className="flex flex-wrap items-center gap-1 text-[10.5px] font-semibold">
                          {WORKFLOW_STEPS.map((label, idx) => {
                            const done = meta.step > idx || order.workflowStage === 'delivered';
                            const current = meta.step === idx && order.workflowStage !== 'delivered';
                            return (
                              <React.Fragment key={label}>
                                <span
                                  className={`px-2 py-0.5 rounded-full border ${
                                    done
                                      ? 'bg-brand-green text-white border-brand-green'
                                      : current
                                      ? 'bg-brand-yellow text-neutral-900 border-amber-400'
                                      : 'bg-neutral-50 text-neutral-400 border-neutral-200'
                                  }`}
                                >
                                  {label}
                                </span>
                                {idx < WORKFLOW_STEPS.length - 1 && (
                                  <span className="text-neutral-300">→</span>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Out-of-Stock Inline Selector when staff clicks NO, OUT OF STOCK */}
                    {isOosEditing && (
                      <div className="px-3.5 py-3 bg-red-50 border-b border-red-200 flex flex-col gap-2">
                        <div className="text-[12.5px] font-bold text-red-900">
                          Select Out-of-Stock Product(s):
                        </div>
                        <div className="flex flex-col gap-1">
                          {order.items.map((it) => {
                            const checked = oosItemIds.includes(it.id);
                            return (
                              <label key={it.id} className="inline-flex items-center gap-2 text-[12.5px] text-red-950">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    setOosItemIds((prev) =>
                                      e.target.checked ? [...prev, it.id] : prev.filter((id) => id !== it.id)
                                    );
                                  }}
                                  className="rounded text-red-600 focus:ring-red-600"
                                />
                                <span>
                                  {it.quantity}× {it.productName} ({it.packSize})
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        <input
                          type="text"
                          value={oosNote}
                          onChange={(e) => setOosNote(e.target.value)}
                          placeholder="Reason / replacement note for customer..."
                          className="rounded border border-red-300 bg-white px-2.5 py-1.5 text-[12.5px]"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              runWorkflowAction(order, 'flag_out_of_stock', {
                                outOfStockItemIds: oosItemIds.length > 0 ? oosItemIds : order.items.map((i) => i.id),
                                note: oosNote,
                              })
                            }
                            className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-700 text-white text-[12px] font-bold"
                          >
                            Confirm Out of Stock
                          </button>
                          <button
                            type="button"
                            onClick={() => setOosEditorOrder(null)}
                            className="px-3 py-1.5 rounded border border-neutral-300 bg-white text-neutral-700 text-[12px] font-semibold"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Out-of-Stock Resolution Banner */}
                    {order.availabilityStatus === 'out_of_stock' && order.status !== 'cancelled' && !isOosEditing && (
                      <div className="px-3.5 py-2.5 bg-red-50 border-b border-red-200 text-[12.5px] text-red-900">
                        <strong>Stock Issue Pending:</strong> {order.outOfStockNote || 'Product unavailable.'} Handle before packing.
                      </div>
                    )}

                    {/* Assigned Rider Info (shown when rider assigned / delivered) */}
                    {order.deliveryPartner && (
                      <div className="px-3.5 py-2 bg-sky-50/70 border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-900">
                          <Icon name="two_wheeler" className="text-[16px] text-brand-green" />
                          Rider: {order.deliveryPartner.name} ({order.deliveryPartner.vehicleNo})
                        </span>
                        <span className="font-mono text-neutral-600">{order.deliveryPartner.phone}</span>
                      </div>
                    )}

                    {/* Cancellation Reason */}
                    {order.cancellationReason && order.status === 'cancelled' && (
                      <div className="px-3.5 py-2 bg-red-50 border-b border-red-100 text-[12px] text-red-800">
                        <strong>Cancelled:</strong> {order.cancellationReason}
                      </div>
                    )}
                  </div>

                  {/* Rush-Hour Action Footer */}
                  <div className="px-3.5 py-3 bg-neutral-50 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      {canProcessOrders && order.status !== 'delivered' && order.status !== 'cancelled' && (
                        <>
                          {/* Step 1: Product Availability */}
                          {order.workflowStage === 'pending_availability' &&
                            order.availabilityStatus !== 'out_of_stock' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => runWorkflowAction(order, 'confirm_availability')}
                                  className="px-4 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-bold transition-colors disabled:opacity-50"
                                >
                                  YES, AVAILABLE
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setOosEditorOrder(order.orderNumber);
                                    setOosItemIds(order.items.map((i) => i.id));
                                    setOosNote('');
                                  }}
                                  className="px-3.5 py-2 rounded-md border border-red-300 bg-white hover:bg-red-50 text-red-700 text-[13px] font-bold transition-colors disabled:opacity-50"
                                >
                                  NO, OUT OF STOCK
                                </button>
                              </>
                            )}

                          {/* Step 1b: Handle Out of Stock Before Proceeding */}
                          {order.availabilityStatus === 'out_of_stock' && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runWorkflowAction(order, 'confirm_availability')}
                                className="px-3.5 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[12.5px] font-bold"
                              >
                                Restocked · YES, AVAILABLE
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => runWorkflowAction(order, 'cancel_out_of_stock')}
                                className="px-3.5 py-2 rounded-md bg-red-600 hover:bg-red-700 text-white text-[12.5px] font-bold"
                              >
                                Cancel & Refund Order
                              </button>
                            </>
                          )}

                          {/* Step 2a: Confirmed -> Start Packing */}
                          {order.workflowStage === 'order_confirmed' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runWorkflowAction(order, 'start_packing')}
                              className="px-4 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-bold transition-colors disabled:opacity-50"
                            >
                              Start Packing
                            </button>
                          )}

                          {/* Step 2b: Packing in progress -> Packed and ready */}
                          {order.workflowStage === 'packing_in_progress' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runWorkflowAction(order, 'complete_packing')}
                              className="px-4 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-bold transition-colors disabled:opacity-50"
                            >
                              Mark Packed & Ready
                            </button>
                          )}

                          {/* Step 2c: Packed & Ready -> Assign Rider ONLY allowed after packing */}
                          {order.workflowStage === 'packed_ready' && (
                            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                              <select
                                aria-label={`Select rider for ${order.orderNumber}`}
                                value={chosenRider}
                                onChange={(e) =>
                                  setSelectedRiders((prev) => ({ ...prev, [order.orderNumber]: e.target.value }))
                                }
                                className="rounded-md border border-neutral-300 bg-white px-2.5 py-2 text-[12.5px] font-medium"
                              >
                                {partners.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} ({p.vehicle_no})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={isBusy || !chosenRider}
                                onClick={() =>
                                  runWorkflowAction(order, 'assign_rider', { deliveryPartnerId: Number(chosenRider) })
                                }
                                className="px-4 py-2 rounded-md bg-neutral-900 hover:bg-brand-green text-white text-[13px] font-bold transition-colors disabled:opacity-50"
                              >
                                Assign Rider
                              </button>
                            </div>
                          )}

                          {/* Step 2d: Rider Assigned -> Out for Delivery */}
                          {order.workflowStage === 'rider_assigned' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runWorkflowAction(order, 'out_for_delivery')}
                              className="px-4 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-bold transition-colors disabled:opacity-50"
                            >
                              Mark Out for Delivery
                            </button>
                          )}

                          {/* Step 2e: Out for Delivery -> Delivered */}
                          {order.workflowStage === 'out_for_delivery' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => runWorkflowAction(order, 'mark_delivered')}
                              className="px-4 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-bold transition-colors disabled:opacity-50"
                            >
                              Mark Delivered
                            </button>
                          )}
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setHistoryOpen((prev) => ({
                          ...prev,
                          [order.orderNumber]: !prev[order.orderNumber],
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-neutral-200 bg-white hover:border-neutral-300 text-[11.5px] font-semibold text-neutral-700 shrink-0"
                    >
                      <Icon name="history" className="text-[14px]" />
                      {historyOpen[order.orderNumber] ? 'Hide Log' : 'Timeline'}
                    </button>
                  </div>

                  {/* Collapsible Timestamp & Audit Trail */}
                  {historyOpen[order.orderNumber] && (
                    <div className="px-3.5 py-2.5 bg-white border-t border-neutral-200 text-[12px]">
                      <div className="font-semibold text-neutral-700 mb-1">Order History & Timestamps</div>
                      <ul className="flex flex-col gap-1 text-neutral-600">
                        {(order.timeline || []).map((ev) => (
                          <li key={ev.id} className="flex items-start justify-between gap-2">
                            <span>
                              <strong className="text-neutral-900">{ev.title}:</strong> {ev.description}
                            </span>
                            <span className="font-mono text-[10.5px] text-neutral-400 shrink-0">
                              {formatOrderTime(ev.created_at)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </StaffShell>
    </div>
  );
}
