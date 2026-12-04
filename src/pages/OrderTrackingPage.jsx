import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { apiFetch } from '../api.js';
import { CustomerNavbar } from '../components/CustomerNavbar.jsx';
import { Icon } from '../components/Icon.jsx';

const TIMELINE_STEPS = [
  { key: 'confirmed', title: 'Order Confirmed', icon: 'check' },
  { key: 'packed', title: 'Packed & Quality Checked', icon: 'inventory_2' },
  { key: 'out_for_delivery', title: 'Out for Delivery', icon: 'two_wheeler' },
  { key: 'delivered', title: 'Delivered to Doorstep', icon: 'home' },
];

export function OrderTrackingPage() {
  const { orderNumber } = useParams();
  const { user, refreshNotifications } = useAuth();
  const { showToast } = useShop();
  const navigate = useNavigate();

  const [orders, setOrders] = useState([]);
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cancelReason, setCancelReason] = useState('');
  const [showCancelModal, setShowCancelModal] = useState(false);

  // Return request modal state
  const [returnModal, setReturnModal] = useState(false);
  const [returnItemId, setReturnItemId] = useState('');
  const [issueType, setIssueType] = useState('damaged_product');
  const [issueDesc, setIssueDesc] = useState('');
  const [photos, setPhotos] = useState([]);
  const [submittingReturn, setSubmittingReturn] = useState(false);

  const loadOrders = useCallback(async () => {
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
        if (detail.order?.items?.[0]) setReturnItemId(String(detail.order.items[0].id));
      } else {
        setOrder(null);
      }
    } catch (_) {
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [user, orderNumber]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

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

  if (!user) {
    return (
      <div className="min-h-screen bg-light-background flex flex-col">
        <CustomerNavbar showSearch={false} />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <h1 className="font-headline text-headline-lg mb-2">Sign in to track your orders</h1>
          <Link to="/login" className="px-5 py-2.5 rounded bg-brand-green text-white font-label text-label-lg">
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  const currentIdx = order ? TIMELINE_STEPS.findIndex((s) => s.key === order.status) : -1;

  return (
    <div className="min-h-screen flex flex-col bg-light-background pb-24 lg:pb-6">
      <CustomerNavbar showSearch={false} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-lg py-gutter-lg flex flex-col gap-gutter-lg">
        {/* Order Switcher */}
        {orders.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="font-label text-label-md text-light-on-surface-variant shrink-0">
              Select Order:
            </span>
            {orders.slice(0, 8).map((o) => (
              <Link
                key={o.orderNumber}
                to={`/track/${o.orderNumber}`}
                className={`px-3 py-1.5 rounded-full font-mono text-[12px] shrink-0 border transition-colors ${
                  order?.orderNumber === o.orderNumber
                    ? 'bg-brand-green text-white border-brand-green'
                    : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-brand-green'
                }`}
              >
                {o.orderNumber}
              </Link>
            ))}
          </div>
        )}

        {loading ? (
          <div className="p-12 text-center font-body text-body-lg">Loading order tracking...</div>
        ) : !order ? (
          <div className="rounded-md bg-light-surface border border-light-outline-variant p-10 text-center">
            <h1 className="font-headline text-headline-md mb-2">No order found</h1>
            <Link to="/" className="px-5 py-2 rounded bg-brand-green text-white font-label text-label-md">
              Start Shopping
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
            {/* Left: Live Map & Partner */}
            <section className="lg:col-span-7 flex flex-col gap-gutter-md">
              <div
                className={`rounded-lg p-gutter-lg flex flex-wrap items-center justify-between gap-3 ${
                  order.status === 'cancelled'
                    ? 'bg-light-error-container text-light-on-error-container'
                    : 'bg-brand-yellow text-on-brand-yellow'
                }`}
              >
                <div className="flex flex-col gap-1">
                  <span className="font-mono text-mono-md">ORDER #{order.orderNumber}</span>
                  <h1 className="font-headline text-headline-lg">
                    {order.status === 'delivered'
                      ? 'Delivered Safely'
                      : order.status === 'cancelled'
                      ? 'Order Cancelled'
                      : `Arriving in ${order.estimatedDeliveryMins} mins`}
                  </h1>
                  <p className="font-body text-body-md">
                    {order.status === 'cancelled'
                      ? order.cancellationReason
                      : order.deliveryPartner
                      ? `${order.deliveryPartner.name} is assigned to your delivery`
                      : 'Preparing fresh at Sudhir Super Shop'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-brand-green text-on-brand-green font-label text-label-md shrink-0 whitespace-nowrap uppercase">
                  <Icon name="two_wheeler" className="text-[16px]" />
                  <span>{order.status.replace(/_/g, ' ')}</span>
                </span>
              </div>

              <div className="rounded-lg overflow-hidden border border-light-outline-variant bg-light-surface">
                <img
                  src="/assets/delivery-map.png"
                  alt="Live delivery route"
                  className="w-full h-64 lg:h-96 object-cover"
                />
                {order.deliveryPartner && (
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3 border-t border-light-outline-variant">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-brand-green-soft text-on-brand-green-soft flex items-center justify-center font-headline text-title-lg shrink-0">
                        {order.deliveryPartner.name
                          .split(' ')
                          .map((w) => w[0])
                          .join('')
                          .slice(0, 2)}
                      </div>
                      <div>
                        <h2 className="font-title text-title-md text-light-on-surface">
                          {order.deliveryPartner.name} · Delivery Partner
                        </h2>
                        <p className="font-label text-label-md text-light-on-surface-variant">
                          {order.deliveryPartner.rating} ★ · {order.deliveryPartner.vehicleNo} · Thermal Bag
                        </p>
                      </div>
                    </div>
                    <a
                      href={`tel:${order.deliveryPartner.phone}`}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded border border-brand-green bg-light-surface text-brand-green hover:bg-brand-green hover:text-on-brand-green font-label text-label-md transition-colors"
                    >
                      <Icon name="call" className="text-[18px]" />
                      <span>{order.deliveryPartner.phone}</span>
                    </a>
                  </div>
                )}
              </div>
            </section>

            {/* Right: Blinkit-Style Timeline & Actions */}
            <aside className="lg:col-span-5 flex flex-col gap-gutter-md">
              <div className="rounded-md bg-light-surface border border-light-outline-variant p-gutter-lg flex flex-col gap-5">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Live Order Status
                </h2>

                {order.status === 'cancelled' ? (
                  <div className="p-4 rounded bg-light-error-container text-light-on-error-container">
                    <div className="font-title text-title-md">Order Cancelled</div>
                    <p className="font-body text-body-md mt-1">{order.cancellationReason}</p>
                  </div>
                ) : (
                  <ol className="flex flex-col gap-5">
                    {TIMELINE_STEPS.map((step, idx) => {
                      const done = idx < currentIdx || order.status === 'delivered';
                      const active = idx === currentIdx && order.status !== 'delivered';
                      const evt = [...(order.timeline || [])]
                        .reverse()
                        .find((e) => e.status === step.key);

                      return (
                        <li key={step.key} className="flex items-start gap-3.5">
                          <span
                            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                              done
                                ? 'bg-brand-green text-on-brand-green'
                                : active
                                ? 'bg-brand-yellow text-on-brand-yellow'
                                : 'bg-light-surface-container-high text-light-on-surface-variant'
                            }`}
                          >
                            <Icon name={step.icon} className="text-[18px]" />
                          </span>
                          <div>
                            <h3
                              className={`font-title text-title-md ${
                                done || active ? 'text-light-on-surface' : 'text-light-on-surface-variant'
                              }`}
                            >
                              {step.title}
                            </h3>
                            <p className="font-body text-body-md text-light-on-surface-variant">
                              {evt ? evt.description : done ? 'Completed' : 'Pending'}
                            </p>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}

                {/* Order Actions */}
                <div className="flex flex-wrap gap-2 pt-3 border-t border-light-outline-variant">
                  {order.status !== 'delivered' && order.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => setShowCancelModal(true)}
                      className="px-4 py-2 rounded border border-light-error text-light-error hover:bg-light-error hover:text-white font-label text-label-md transition-colors"
                    >
                      Cancel Order
                    </button>
                  )}
                  {order.status === 'delivered' && (
                    <button
                      type="button"
                      onClick={() => setReturnModal(true)}
                      className="px-4 py-2 rounded bg-brand-yellow text-on-brand-yellow hover:opacity-90 font-label text-label-md"
                    >
                      Report Issue / Request Return
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-md bg-light-surface border border-light-outline-variant p-gutter-lg flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-title text-title-lg text-light-on-surface">
                    Items in Order ({order.items.reduce((s, i) => s + i.quantity, 0)})
                  </h2>
                  <span className="font-title text-title-md text-light-on-surface tabular-nums">
                    ₹{order.totalAmount} ({order.paymentMethod} · {order.paymentStatus})
                  </span>
                </div>
                <ul className="flex flex-col gap-2 font-body text-body-md text-light-on-surface-variant">
                  {order.items.map((it) => (
                    <li key={it.id} className="flex justify-between gap-2">
                      <span>
                        {it.quantity} × {it.productName} ({it.packSize})
                      </span>
                      <span className="tabular-nums">₹{it.lineTotal}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Cancel Order Modal */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleCancelOrder}
            className="bg-light-surface rounded-lg max-w-md w-full p-6 border border-light-outline-variant"
          >
            <h3 className="font-headline text-headline-md mb-2">Cancel Order {order?.orderNumber}?</h3>
            <p className="font-body text-body-md text-light-on-surface-variant mb-3">
              Stock will be restored automatically and any paid amount will be marked refunded.
            </p>
            <textarea
              required
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation (e.g. Ordered by mistake)"
              className="w-full rounded border border-light-outline-variant p-2.5 text-body-md mb-4"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md"
              >
                Keep Order
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-light-error text-white font-label text-label-md"
              >
                Confirm Cancellation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Return / Complaint Modal */}
      {returnModal && order && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitReturn}
            className="bg-light-surface rounded-lg max-w-lg w-full p-6 border border-light-outline-variant max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-headline text-headline-md">Report Issue / Request Return</h3>
              <button type="button" onClick={() => setReturnModal(false)}>
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <p className="font-mono text-mono-md text-brand-green mb-4">Order #{order.orderNumber}</p>

            <div className="flex flex-col gap-3">
              <div>
                <label className="block font-label text-label-md mb-1">Affected Product</label>
                <select
                  value={returnItemId}
                  onChange={(e) => setReturnItemId(e.target.value)}
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"
                >
                  {order.items.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.productName} ({it.packSize}) · ₹{it.unitPrice}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-label text-label-md mb-1">Issue Type</label>
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value)}
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"
                >
                  <option value="wrong_product">Wrong Product Delivered</option>
                  <option value="expired_product">Expired Product</option>
                  <option value="damaged_product">Damaged / Leaking Product</option>
                  <option value="missing_product">Missing Product</option>
                  <option value="incorrect_quantity">Incorrect Quantity</option>
                  <option value="other">Other Order Issue</option>
                </select>
              </div>

              <div>
                <label className="block font-label text-label-md mb-1">Complaint Description</label>
                <textarea
                  required
                  rows={3}
                  value={issueDesc}
                  onChange={(e) => setIssueDesc(e.target.value)}
                  placeholder="Describe the issue clearly..."
                  className="w-full rounded border border-light-outline-variant p-2.5 text-body-md"
                />
              </div>

              <div>
                <label className="block font-label text-label-md mb-1">
                  Upload Photographs (up to 4 images)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => setPhotos(Array.from(e.target.files || []))}
                  className="w-full text-body-md"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setReturnModal(false)}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReturn}
                className="px-5 py-2 rounded bg-brand-green text-white font-label text-label-lg"
              >
                {submittingReturn ? 'Submitting...' : 'Submit Return Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
