import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { apiFetch } from '../api.js';
import { CustomerNavbar, CustomerSectionNav } from '../components/CustomerNavbar.jsx';
import { LiveTrackingMap3D } from '../components/LiveTrackingMap3D.jsx';
import { PartnerProfileChat } from '../components/PartnerProfileChat.jsx';
import { Icon } from '../components/Icon.jsx';

const STAGES_3D = [
  {
    key: 'confirmed',
    title: 'Order Confirmed',
    desc: 'Received & availability checked at Sudhir Super Shop',
    icon: 'check',
  },
  {
    key: 'preparing',
    title: 'Preparing Your Order',
    desc: 'Fresh groceries picked and inspected for quality',
    icon: 'shopping_basket',
  },
  {
    key: 'packed',
    title: 'Packed & Ready',
    desc: 'Sealed in crates & assigned to delivery partner',
    icon: 'inventory_2',
  },
  {
    key: 'out_for_delivery',
    title: 'Out for Delivery',
    desc: 'Rider en route in Dhule delivery corridor',
    icon: 'electric_moped',
  },
  {
    key: 'delivered',
    title: 'Delivered',
    desc: 'Order handed over safely at your doorstep',
    icon: 'home',
  },
];

function resolveStageIndex(order) {
  if (!order || order.status === 'cancelled') return -1;
  const wf = order.workflowStage || '';
  if (wf === 'delivered' || order.status === 'delivered') return 4;
  if (wf === 'out_for_delivery' || order.status === 'out_for_delivery') return 3;
  if (wf === 'packed_ready' || wf === 'rider_assigned' || order.status === 'packed') return 2;
  if (wf === 'packing_in_progress') return 1;
  return 0;
}

export function OrderTrackingPage() {
  const { orderNumber } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, refreshNotifications } = useAuth();
  const { showToast } = useShop();
  const navigate = useNavigate();

  const initialView = searchParams.get('view') === 'chat' ? 'chat' : 'map';
  const [activeView, setActiveView] = useState(initialView);

  const [orders, setOrders] = useState([]);
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchId, setSearchId] = useState(orderNumber || '');
  const [itemsOpen, setItemsOpen] = useState(true);
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelModal, setShowCancelModal] = useState(false);

  const [returnModal, setReturnModal] = useState(false);
  const [returnItemId, setReturnItemId] = useState('');
  const [issueType, setIssueType] = useState('damaged_product');
  const [issueDesc, setIssueDesc] = useState('');
  const [photos, setPhotos] = useState([]);
  const [submittingReturn, setSubmittingReturn] = useState(false);

  useEffect(() => {
    setActiveView(searchParams.get('view') === 'chat' ? 'chat' : 'map');
  }, [searchParams]);

  const switchView = (next) => {
    setActiveView(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'chat') nextParams.set('view', 'chat');
    else nextParams.delete('view');
    setSearchParams(nextParams, { replace: true });
  };

  const loadOrders = useCallback(async (silent = false) => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const listData = await apiFetch('/api/orders');
      const all = listData.orders || [];
      setOrders(all);
      const targetNum = orderNumber || (all[0] && all[0].orderNumber);
      if (targetNum) {
        const detail = await apiFetch(`/api/orders/${targetNum}`);
        setOrder(detail.order);
        if (detail.order?.items?.[0]) {
          setReturnItemId((prev) => prev || String(detail.order.items[0].id));
        }
      } else if (!silent) {
        setOrder(null);
      }
    } catch (_) {
      if (!silent) setOrder(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [user, orderNumber]);

  useEffect(() => {
    setLoading(true);
    loadOrders(false);
  }, [loadOrders]);

  // Live dynamic polling while order is active
  useEffect(() => {
    if (!user || !order || ['delivered', 'cancelled'].includes(order.status)) return undefined;
    const timer = setInterval(() => {
      loadOrders(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [user, order, loadOrders]);

  const handleCopyId = async () => {
    if (!order?.orderNumber) return;
    try {
      await navigator.clipboard.writeText(order.orderNumber);
      showToast(`Copied ${order.orderNumber}`, 'success');
    } catch {
      showToast(order.orderNumber, 'info');
    }
  };

  const handleCancelOrder = async (e) => {
    e.preventDefault();
    if (!order) return;
    try {
      const data = await apiFetch(`/api/orders/${order.orderNumber}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason || 'Cancelled by customer' },
      });
      setOrder(data.order);
      setShowCancelModal(false);
      refreshNotifications();
      showToast(`Order ${order.orderNumber} cancelled`, 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSubmitReturn = async (e) => {
    e.preventDefault();
    if (!order) return;
    setSubmittingReturn(true);
    try {
      const fd = new FormData();
      fd.append('orderNumber', order.orderNumber);
      fd.append('orderItemId', returnItemId);
      fd.append('issueType', issueType);
      fd.append('description', issueDesc);
      for (const file of photos) {
        fd.append('photos', file);
      }
      const data = await apiFetch('/api/returns', {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      setReturnModal(false);
      setIssueDesc('');
      setPhotos([]);
      refreshNotifications();
      showToast(`Return ${data.returnRequest.requestNumber} submitted`, 'success');
      navigate('/account?tab=returns');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const stageIndex = useMemo(() => resolveStageIndex(order), [order]);
  const isCancelled = order?.status === 'cancelled';
  const progressPct = isCancelled ? 0 : stageIndex >= 0 ? Math.min(100, Math.round(((stageIndex + 1) / 5) * 100)) : 0;

  if (!user) {
    return (
      <CustomerNavbar>
        {({ openCart }) => (
          <div className="min-h-screen bg-[#f5fbee] flex flex-col pb-24 lg:pb-8">
            <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col gap-6">
              <CustomerSectionNav onOpenCart={openCart} showSearchNotice />
              <div className="glass-card rounded-[24px] p-10 text-center flex flex-col items-center gap-3">
                <div className="w-14 h-14 rounded-2xl bg-[#e6f3e4] text-[#006714] flex items-center justify-center">
                  <Icon name="local_shipping" className="text-[28px]" />
                </div>
                <h1 className="font-title text-[20px] font-extrabold text-[#151d19]">
                  Sign in to track your live deliveries
                </h1>
                <p className="text-[13px] text-[#556159] max-w-md">
                  View real-time 3D courier tracking, order verification updates, and chat with your Sudhir Super Shop partner.
                </p>
                <Link
                  to="/login"
                  className="mt-1 px-6 py-2.5 rounded-xl bg-[#006714] text-white text-[13.5px] font-bold"
                >
                  Sign In
                </Link>
              </div>
            </main>
          </div>
        )}
      </CustomerNavbar>
    );
  }

  return (
    <CustomerNavbar>
      {({ openCart }) => (
        <div className="min-h-screen flex flex-col bg-[#f5fbee] pb-24 lg:pb-10">
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col gap-4">
            <CustomerSectionNav onOpenCart={openCart} showSearchNotice />

            {/* Order ID Search + Recent Orders Switcher + View Switcher */}
            <div className="glass-card rounded-2xl p-3 sm:p-4 flex flex-col gap-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (searchId.trim()) {
                      navigate(`/track/${encodeURIComponent(searchId.trim())}`);
                    }
                  }}
                  className="flex items-center gap-2 flex-1 max-w-xl"
                >
                  <div className="relative flex-1 min-w-0">
                    <Icon
                      name="receipt_long"
                      className="text-[17px] text-[#556159] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={searchId}
                      onChange={(e) => setSearchId(e.target.value)}
                      placeholder="Track Order ID (e.g. SSS-20261205-0001)"
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#bccbb7] bg-white font-mono text-[12.5px] focus:border-[#006714] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="h-10 px-4 rounded-xl bg-[#006714] hover:bg-[#005510] text-white text-[12.5px] font-bold shrink-0 transition-colors"
                  >
                    Track Order
                  </button>
                </form>

                {order && (
                  <div className="inline-flex items-center p-1 rounded-xl bg-[#e9f2e7] border border-[#cce0c7] self-start md:self-auto">
                    <button
                      type="button"
                      onClick={() => switchView('map')}
                      className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-bold inline-flex items-center gap-1.5 transition-all ${
                        activeView === 'map'
                          ? 'bg-[#006714] text-white shadow-sm'
                          : 'text-[#314434] hover:text-[#006714]'
                      }`}
                    >
                      <Icon name="3d_rotation" className="text-[15px]" />
                      <span>3D Live Tracking</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchView('chat')}
                      className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-bold inline-flex items-center gap-1.5 transition-all ${
                        activeView === 'chat'
                          ? 'bg-[#006714] text-white shadow-sm'
                          : 'text-[#314434] hover:text-[#006714]'
                      }`}
                    >
                      <Icon name="chat" className="text-[15px]" />
                      <span>Partner &amp; Live Chat</span>
                    </button>
                  </div>
                )}
              </div>

              {orders.length > 0 && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1 border-t border-[#e7efe5]">
                  <span className="text-[11.5px] font-bold text-[#556159] uppercase tracking-wide shrink-0">
                    Your Orders:
                  </span>
                  {orders.slice(0, 8).map((o) => (
                    <Link
                      key={o.orderNumber}
                      to={`/track/${o.orderNumber}${activeView === 'chat' ? '?view=chat' : ''}`}
                      className={`px-3 py-1 rounded-full font-mono text-[11.5px] font-semibold shrink-0 border transition-colors ${
                        order?.orderNumber === o.orderNumber
                          ? 'bg-[#006714] text-white border-[#006714]'
                          : 'bg-white text-[#314434] border-[#d3e0d0] hover:border-[#006714]'
                      }`}
                    >
                      {o.orderNumber}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {loading ? (
              <div className="glass-card rounded-[24px] p-12 text-center text-[#556159] font-medium">
                Loading live telemetry &amp; order details...
              </div>
            ) : !order ? (
              <div className="glass-card rounded-[24px] p-10 text-center flex flex-col items-center gap-3">
                <Icon name="shopping_bag" className="text-[36px] text-[#006714]" />
                <h1 className="text-[18px] font-extrabold text-[#151d19]">No order found</h1>
                <p className="text-[13px] text-[#556159]">
                  Place a fresh grocery order from our store or enter a valid Order ID above.
                </p>
                <Link
                  to="/"
                  className="px-5 py-2.5 rounded-xl bg-[#006714] text-white text-[13px] font-bold"
                >
                  Start Shopping
                </Link>
              </div>
            ) : (
              <>
                {/* Live ETA Hero Bar */}
                <section
                  className={`rounded-[22px] p-4 sm:p-5 border flex flex-col gap-3 ${
                    isCancelled
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-gradient-to-r from-[#006714] via-[#13741c] to-[#1e7822] text-white border-[#005510] shadow-lg'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider ${
                          isCancelled
                            ? 'bg-red-200 text-red-900'
                            : 'bg-[#F8CB46] text-[#151d19]'
                        }`}
                      >
                        {isCancelled
                          ? 'Cancelled'
                          : order.status === 'delivered'
                          ? 'Delivered'
                          : `ETA ~${Math.max(2, order.estimatedDeliveryMins || 10)} mins`}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyId}
                        className={`inline-flex items-center gap-1.5 font-mono text-[13px] font-bold px-2.5 py-1 rounded-lg ${
                          isCancelled
                            ? 'bg-white text-red-900'
                            : 'bg-white/15 hover:bg-white/25 text-white'
                        } transition-colors`}
                      >
                        <span>{order.orderNumber}</span>
                        <Icon name="content_copy" className="text-[13px]" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2 text-[12.5px] font-semibold">
                      <span className={isCancelled ? 'text-red-700' : 'text-white/90'}>
                        {order.paymentMethod} ({order.paymentStatus}) ·
                      </span>
                      <span className="text-[16px] font-extrabold tabular-nums">
                        ₹{order.totalAmount + (order.partnerTip || 0)}
                      </span>
                    </div>
                  </div>

                  {!isCancelled ? (
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-[11.5px] text-white/90 font-semibold">
                        <span>{STAGES_3D[stageIndex]?.title || 'Processing'}</span>
                        <span className="tabular-nums">{progressPct}% complete</span>
                      </div>
                      <div className="h-2 rounded-full bg-white/25 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#F8CB46] transition-all duration-700"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    order.cancellationReason && (
                      <p className="text-[13px]">Reason: {order.cancellationReason}</p>
                    )
                  )}
                </section>

                {/* Active Tab Content */}
                {activeView === 'chat' ? (
                  <PartnerProfileChat
                    order={order}
                    onOrderUpdated={setOrder}
                    onBackToMap={() => switchView('map')}
                  />
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* Left 7 cols: 3D Isometric Map + Delivery Actions */}
                    <section className="lg:col-span-7 flex flex-col gap-4">
                      <LiveTrackingMap3D order={order} stageIndex={stageIndex} isCancelled={isCancelled} />

                      {/* Quick Partner & Order Actions Bar */}
                      <div className="glass-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-2xl icon-3d-badge text-white flex items-center justify-center shrink-0">
                            <Icon name="two_wheeler" className="text-[22px]" />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <p className="text-[14px] font-extrabold text-[#151d19]">
                                {order.deliveryPartner?.name || 'Delivery Partner Assigning'}
                              </p>
                              {order.deliveryPartner && (
                                <Icon name="verified" className="text-[16px] text-[#006714]" />
                              )}
                            </div>
                            <p className="text-[12px] text-[#556159]">
                              {order.deliveryPartner
                                ? `${order.deliveryPartner.vehicleNo} · Rated ${order.deliveryPartner.rating}★`
                                : 'Assigned automatically once store staff completes packing'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => switchView('chat')}
                            className="px-4 py-2 rounded-xl bg-[#006714] hover:bg-[#005510] text-white text-[12.5px] font-bold inline-flex items-center gap-1.5 transition-colors shadow-sm"
                          >
                            <Icon name="chat" className="text-[15px]" />
                            <span>Chat with Partner</span>
                          </button>
                          {order.deliveryPartner?.phone && (
                            <a
                              href={`tel:${order.deliveryPartner.phone}`}
                              className="px-3.5 py-2 rounded-xl border border-[#bccbb7] bg-white hover:bg-[#f5fbee] text-[#151d19] text-[12.5px] font-bold inline-flex items-center gap-1.5"
                            >
                              <Icon name="call" className="text-[15px] text-[#006714]" />
                              <span>Call</span>
                            </a>
                          )}
                          {['confirmed', 'packed'].includes(order.status) && (
                            <button
                              type="button"
                              onClick={() => setShowCancelModal(true)}
                              className="px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[12.5px] font-bold"
                            >
                              Cancel Order
                            </button>
                          )}
                          {order.status === 'delivered' && (
                            <button
                              type="button"
                              onClick={() => setReturnModal(true)}
                              className="px-3.5 py-2 rounded-xl border border-[#006714]/40 bg-[#e6f3e4] text-[#006714] text-[12.5px] font-bold"
                            >
                              Report Issue / Return
                            </button>
                          )}
                        </div>
                      </div>
                    </section>

                    {/* Right 5 cols: 5-Stage 3D Timeline + Address + Items */}
                    <aside className="lg:col-span-5 flex flex-col gap-4">
                      {/* 5-Stage 3D Order Timeline */}
                      <div className="glass-card rounded-[24px] p-5">
                        <div className="flex items-center justify-between mb-4">
                          <h2 className="text-[16px] font-extrabold text-[#151d19]">Live Order Progress</h2>
                          <span className="text-[11px] font-bold text-[#006714] bg-[#e6f3e4] px-2.5 py-1 rounded-full">
                            {isCancelled ? 'Stopped' : `Step ${stageIndex + 1} of 5`}
                          </span>
                        </div>

                        <ol className="flex flex-col gap-3">
                          {STAGES_3D.map((step, idx) => {
                            const done = !isCancelled && stageIndex > idx;
                            const current = !isCancelled && stageIndex === idx;
                            return (
                              <li
                                key={step.key}
                                className={`flex items-start gap-3 p-3 rounded-2xl transition-all ${
                                  current
                                    ? 'bg-[#e9f5e7] border border-[#b4dbb0] shadow-sm'
                                    : done
                                    ? 'bg-[#f8fcf7]'
                                    : 'opacity-55'
                                }`}
                              >
                                <div
                                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform ${
                                    current
                                      ? 'icon-3d-active bg-[#006714] text-white'
                                      : done
                                      ? 'bg-[#006714] text-white'
                                      : 'bg-[#e6ece5] text-[#6d7a70]'
                                  }`}
                                >
                                  <Icon name={done ? 'check' : step.icon} className="text-[18px]" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="text-[13.5px] font-bold text-[#151d19]">{step.title}</p>
                                    {current && (
                                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#006714]">
                                        Active
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11.5px] text-[#556159] mt-0.5 leading-snug">{step.desc}</p>
                                </div>
                              </li>
                            );
                          })}
                        </ol>

                        {order.timeline?.length > 0 && (
                          <div className="mt-4 pt-3 border-t border-[#e4ece2]">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-[#556159] mb-2">
                              Latest Store Updates
                            </p>
                            <ul className="flex flex-col gap-1.5">
                              {order.timeline.slice(-3).map((ev) => (
                                <li key={ev.id} className="text-[11.5px] text-[#414c45] flex justify-between gap-2">
                                  <span className="truncate font-medium">{ev.description}</span>
                                  <span className="text-[10.5px] text-[#6d7a70] shrink-0 tabular-nums">
                                    {new Date(ev.created_at).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      {/* Delivery Address & Collapsible Items */}
                      <div className="glass-card rounded-[24px] p-5 flex flex-col gap-4">
                        <div className="flex items-start gap-3 pb-3 border-b border-[#e4ece2]">
                          <div className="w-9 h-9 rounded-xl bg-[#e6f3e4] text-[#006714] flex items-center justify-center shrink-0">
                            <Icon name="location_on" className="text-[18px]" />
                          </div>
                          <div>
                            <p className="text-[12px] font-bold uppercase tracking-wide text-[#556159]">
                              Delivering To · {order.deliveryAddress?.label || 'Address'}
                            </p>
                            <p className="text-[13px] font-semibold text-[#151d19] mt-0.5">
                              {order.deliveryAddress?.fullAddress} · PIN {order.deliveryAddress?.pincode}
                            </p>
                          </div>
                        </div>

                        <div>
                          <button
                            type="button"
                            onClick={() => setItemsOpen((v) => !v)}
                            className="w-full flex items-center justify-between text-left"
                          >
                            <span className="text-[14px] font-extrabold text-[#151d19]">
                              Order Items ({order.items.length})
                            </span>
                            <Icon
                              name="expand_more"
                              className={`text-[20px] text-[#556159] transition-transform ${
                                itemsOpen ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {itemsOpen && (
                            <div className="mt-3 flex flex-col gap-2.5">
                              <ul className="flex flex-col gap-2.5 max-h-60 overflow-y-auto pr-1">
                                {order.items.map((it) => (
                                  <li key={it.id} className="flex items-center justify-between gap-2.5">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <img
                                        src={it.imageUrl}
                                        alt={it.productName}
                                        className="w-10 h-10 rounded-xl object-cover border border-[#e4ece2] shrink-0"
                                      />
                                      <div className="min-w-0">
                                        <p className="text-[12.5px] font-bold text-[#151d19] truncate">
                                          {it.productName}
                                        </p>
                                        <p className="text-[11px] text-[#556159]">
                                          {it.packSize} × {it.quantity}
                                        </p>
                                      </div>
                                    </div>
                                    <span className="text-[13px] font-bold text-[#151d19] tabular-nums shrink-0">
                                      ₹{it.lineTotal}
                                    </span>
                                  </li>
                                ))}
                              </ul>

                              {order.partnerTip > 0 && (
                                <div className="pt-2 border-t border-[#e4ece2] flex justify-between text-[12px] font-semibold text-[#556159]">
                                  <span>Delivery Partner Tip</span>
                                  <span className="tabular-nums text-[#151d19]">₹{order.partnerTip}</span>
                                </div>
                              )}
                              {order.totalSavings > 0 && (
                                <div className="pt-2 border-t border-[#e4ece2] flex justify-between text-[12.5px] font-bold text-[#006714]">
                                  <span>Total Savings on Order</span>
                                  <span className="tabular-nums">₹{order.totalSavings}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </aside>
                  </div>
                )}
              </>
            )}
          </main>

          {showCancelModal && (
            <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
              <form
                onSubmit={handleCancelOrder}
                className="bg-white rounded-2xl max-w-md w-full p-5 border border-neutral-200 shadow-xl"
              >
                <h3 className="text-[16px] font-bold mb-1">Cancel Order {order?.orderNumber}?</h3>
                <p className="text-[13px] text-neutral-500 mb-3">
                  Stock is restored automatically and any online payment is marked refunded.
                </p>
                <textarea
                  required
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Reason for cancellation..."
                  className="w-full rounded-xl border border-neutral-300 p-3 text-[13px] mb-4"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCancelModal(false)}
                    className="px-4 py-2 rounded-xl border border-neutral-200 text-[13px] font-semibold"
                  >
                    Keep Order
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-red-600 text-white text-[13px] font-bold"
                  >
                    Confirm Cancellation
                  </button>
                </div>
              </form>
            </div>
          )}

          {returnModal && order && (
            <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
              <form
                onSubmit={handleSubmitReturn}
                className="bg-white rounded-2xl max-w-lg w-full p-5 border border-neutral-200 max-h-[90vh] overflow-y-auto shadow-xl"
              >
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-[16px] font-bold">Report Issue / Request Return</h3>
                  <button type="button" onClick={() => setReturnModal(false)}>
                    <Icon name="close" className="text-[20px]" />
                  </button>
                </div>
                <p className="font-mono text-[12px] text-[#006714] mb-4">Order #{order.orderNumber}</p>

                <div className="flex flex-col gap-3">
                  <div>
                    <label className="block text-[12px] font-semibold mb-1">Product</label>
                    <select
                      value={returnItemId}
                      onChange={(e) => setReturnItemId(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-[13px]"
                    >
                      {order.items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.productName} ({it.packSize}) · ₹{it.unitPrice}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] font-semibold mb-1">Issue Type</label>
                    <select
                      value={issueType}
                      onChange={(e) => setIssueType(e.target.value)}
                      className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-[13px]"
                    >
                      <option value="wrong_product">Wrong Product Delivered</option>
                      <option value="expired_product">Expired Product</option>
                      <option value="damaged_product">Damaged / Leaking Product</option>
                      <option value="missing_product">Missing Product</option>
                      <option value="incorrect_quantity">Incorrect Quantity</option>
                      <option value="other">Other Issue</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12px] font-semibold mb-1">Description</label>
                    <textarea
                      required
                      rows={3}
                      value={issueDesc}
                      onChange={(e) => setIssueDesc(e.target.value)}
                      placeholder="Describe the issue..."
                      className="w-full rounded-xl border border-neutral-300 p-2.5 text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-semibold mb-1">Upload Photographs (up to 4)</label>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => setPhotos(Array.from(e.target.files || []))}
                      className="w-full text-[13px]"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 mt-4">
                  <button
                    type="button"
                    onClick={() => setReturnModal(false)}
                    className="px-4 py-2 rounded-xl border border-neutral-200 text-[13px] font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingReturn}
                    className="px-4 py-2 rounded-xl bg-[#006714] text-white text-[13px] font-bold"
                  >
                    {submittingReturn ? 'Submitting...' : 'Submit Return Request'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </CustomerNavbar>
  );
}
