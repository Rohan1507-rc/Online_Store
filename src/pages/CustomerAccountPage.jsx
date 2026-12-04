import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { apiFetch } from '../api.js';
import { CustomerNavbar } from '../components/CustomerNavbar.jsx';
import { ReturnProgressTracker } from '../components/ReturnProgressTracker.jsx';
import { Icon } from '../components/Icon.jsx';

export function CustomerAccountPage() {
  const { user, addresses, addAddress, deleteAddress } = useAuth();
  const { products, wishlistIds, addToCart, toggleWishlist, showToast } = useShop();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [tab, setTab] = useState(searchParams.get('tab') || 'orders');
  const [orders, setOrders] = useState([]);
  const [returns, setReturns] = useState([]);
  const [newLabel, setNewLabel] = useState('');
  const [newAddr, setNewAddr] = useState('');

  const loadAccountData = useCallback(async () => {
    if (!user) return;
    try {
      const [ordRes, retRes] = await Promise.all([
        apiFetch('/api/orders'),
        apiFetch('/api/returns'),
      ]);
      setOrders(ordRes.orders || []);
      setReturns(retRes.returns || []);
    } catch (_) {}
  }, [user]);

  useEffect(() => {
    loadAccountData();
  }, [loadAccountData]);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t) setTab(t);
  }, [searchParams]);

  if (!user) {
    return (
      <div className="min-h-screen bg-light-background flex flex-col">
        <CustomerNavbar showSearch={false} />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <h1 className="font-headline text-headline-lg mb-2">Sign in to view your account</h1>
          <Link to="/login" className="px-5 py-2.5 rounded bg-brand-green text-white font-label text-label-lg">
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  const wishlistProducts = products.filter((p) => wishlistIds.includes(p.id));

  const handleReorder = async (order) => {
    let added = 0;
    for (const item of order.items) {
      const ok = await addToCart(item.productId, item.quantity);
      if (ok) added += 1;
    }
    if (added > 0) navigate('/checkout');
  };

  const handleCustomerStage2 = async (requestNumber, preference) => {
    try {
      await apiFetch(`/api/returns/${requestNumber}/stage2`, {
        method: 'POST',
        body: { preference, note: `Customer selected ${preference} online` },
      });
      showToast(`Confirmed ${preference} for ${requestNumber}`, 'success');
      loadAccountData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background pb-24 lg:pb-8">
      <CustomerNavbar showSearch={false} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-lg py-gutter-lg grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left Sidebar (preserved from Stitch) */}
        <aside className="lg:col-span-4 flex flex-col gap-gutter-md">
          <div className="rounded-md bg-light-surface border border-light-outline-variant p-gutter-lg flex items-center gap-4">
            <div className="w-16 h-16 rounded-full bg-brand-yellow text-on-brand-yellow flex items-center justify-center font-headline text-headline-lg shrink-0">
              {user.name
                .split(' ')
                .map((n) => n[0])
                .join('')
                .slice(0, 2)}
            </div>
            <div className="min-w-0">
              <h1 className="font-headline text-headline-md text-light-on-surface truncate">
                {user.name}
              </h1>
              <p className="font-body text-body-md text-light-on-surface-variant">{user.phone}</p>
              <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-brand-green-soft text-on-brand-green-soft font-label text-label-sm">
                {user.membershipTier} · {user.roleLabel}
              </span>
            </div>
          </div>

          <div className="rounded-md bg-brand-green text-on-brand-green p-gutter-lg flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="px-2.5 py-0.5 rounded-full bg-brand-yellow text-on-brand-yellow font-label text-label-sm">
                SUDHIR CASH WALLET
              </span>
              <Icon name="account_balance_wallet" className="text-[24px] text-on-brand-green" />
            </div>
            <span className="font-headline text-display-lg-mobile lg:text-display-lg text-on-brand-green tabular-nums">
              ₹{user.walletBalance}
            </span>
            <p className="font-body text-body-md text-on-brand-green">
              Available for refunds & fast checkout.
            </p>
          </div>

          {/* Saved Addresses */}
          <div className="rounded-md bg-light-surface border border-light-outline-variant p-gutter-lg flex flex-col gap-3">
            <h2 className="font-title text-title-lg text-light-on-surface">Saved Addresses</h2>
            {addresses.map((a) => (
              <div
                key={a.id}
                className={`p-3 rounded border flex items-start justify-between gap-2 ${
                  Number(a.is_default) === 1
                    ? 'border-brand-green bg-brand-green-soft'
                    : 'border-light-outline-variant'
                }`}
              >
                <div>
                  <span className="font-title text-title-md text-light-on-surface block">
                    {a.label} {Number(a.is_default) === 1 && '(Default)'}
                  </span>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {a.full_address} {a.pincode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteAddress(a.id)}
                  className="text-light-outline hover:text-light-error"
                  title="Delete address"
                >
                  <Icon name="delete" className="text-[18px]" />
                </button>
              </div>
            ))}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newLabel || !newAddr) return;
                await addAddress({ label: newLabel, fullAddress: newAddr, pincode: '560038', isDefault: false });
                setNewLabel('');
                setNewAddr('');
              }}
              className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant"
            >
              <input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="New label (e.g. Parents Home)"
                className="rounded border border-light-outline-variant px-3 py-1.5 text-body-md"
              />
              <input
                value={newAddr}
                onChange={(e) => setNewAddr(e.target.value)}
                placeholder="Full address"
                className="rounded border border-light-outline-variant px-3 py-1.5 text-body-md"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded bg-light-surface-container hover:bg-brand-green hover:text-white font-label text-label-md transition-colors"
              >
                + Add Address
              </button>
            </form>
          </div>
        </aside>

        {/* Right Tabs: Orders / Wishlist / Returns */}
        <section className="lg:col-span-8 flex flex-col gap-gutter-md">
          <div className="flex flex-wrap gap-2 border-b border-light-outline-variant pb-3">
            {[
              { id: 'orders', label: `Your Orders (${orders.length})` },
              { id: 'wishlist', label: `Wishlist (${wishlistProducts.length})` },
              { id: 'returns', label: `Return Requests (${returns.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setSearchParams({ tab: t.id });
                }}
                className={`px-4 py-2 rounded-full font-label text-label-lg transition-colors ${
                  tab === t.id
                    ? 'bg-brand-green text-white'
                    : 'bg-light-surface border border-light-outline-variant text-light-on-surface'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'orders' && (
            <div className="flex flex-col gap-3">
              {orders.length === 0 ? (
                <div className="rounded-md bg-light-surface border border-light-outline-variant p-8 text-center">
                  No orders placed yet.
                </div>
              ) : (
                orders.map((o) => {
                  const active = ['confirmed', 'packed', 'out_for_delivery'].includes(o.status);
                  return (
                    <article
                      key={o.orderNumber}
                      className={`rounded-md p-gutter-lg flex flex-wrap items-center justify-between gap-4 border ${
                        active
                          ? 'bg-brand-yellow-soft border-brand-yellow'
                          : 'bg-light-surface border-light-outline-variant'
                      }`}
                    >
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-mono-md text-light-on-surface">
                            #{o.orderNumber}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-label text-label-sm uppercase ${
                              o.status === 'cancelled'
                                ? 'bg-light-error-container text-light-on-error-container'
                                : active
                                ? 'bg-brand-green text-white'
                                : 'bg-light-surface-container text-light-on-surface-variant'
                            }`}
                          >
                            {o.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <h3 className="font-title text-title-lg text-light-on-surface">
                          {o.items.map((i) => i.productName).join(', ')}
                        </h3>
                        <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                          {o.items.reduce((s, i) => s + i.quantity, 0)} items · ₹{o.totalAmount} · {o.paymentMethod} ({o.paymentStatus})
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/track/${o.orderNumber}`}
                          className="px-4 py-2 rounded bg-brand-green text-white font-label text-label-md hover:bg-light-primary"
                        >
                          {active ? 'Track Live' : 'View Details'}
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleReorder(o)}
                          className="px-4 py-2 rounded border border-brand-green bg-light-surface text-brand-green font-label text-label-md hover:bg-brand-green hover:text-white transition-colors"
                        >
                          Reorder
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {tab === 'wishlist' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {wishlistProducts.length === 0 ? (
                <div className="sm:col-span-2 rounded-md bg-light-surface border border-light-outline-variant p-8 text-center">
                  Your wishlist is empty. Tap the heart icon on any grocery item to save it here.
                </div>
              ) : (
                wishlistProducts.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-md bg-light-surface border border-light-outline-variant p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img src={p.imageUrl} alt={p.name} className="w-16 h-16 rounded object-contain" />
                      <div className="min-w-0">
                        <h3 className="font-title text-title-md truncate">{p.name}</h3>
                        <p className="font-label text-label-md text-light-on-surface-variant">
                          {p.packSize} · ₹{p.sellingPrice}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {p.isAvailable && (
                        <button
                          type="button"
                          onClick={() => addToCart(p.id, 1)}
                          className="px-3 py-1.5 rounded bg-brand-green text-white font-label text-label-md"
                        >
                          ADD
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleWishlist(p.id)}
                        className="p-1.5 rounded border border-light-outline-variant text-light-error"
                      >
                        <Icon name="delete" className="text-[18px]" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'returns' && (
            <div className="flex flex-col gap-4">
              {returns.length === 0 ? (
                <div className="rounded-md bg-light-surface border border-light-outline-variant p-8 text-center">
                  No return requests yet. You can file a complaint or return from any delivered order.
                </div>
              ) : (
                returns.map((rr) => (
                  <article
                    key={rr.requestNumber}
                    className="rounded-md bg-light-surface border border-light-outline-variant p-gutter-lg flex flex-col gap-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-mono-md text-brand-green">
                            {rr.requestNumber}
                          </span>
                          <span className="font-mono text-[12px] text-light-on-surface-variant">
                            Order #{rr.orderNumber}
                          </span>
                        </div>
                        <h3 className="font-title text-title-lg text-light-on-surface mt-0.5">
                          {rr.productName} ({rr.packSize})
                        </h3>
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          Issue: <strong className="capitalize">{rr.issueType.replace(/_/g, ' ')}</strong> — {rr.description}
                        </p>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-brand-yellow-soft text-on-brand-yellow-soft font-label text-label-sm uppercase">
                        {rr.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <ReturnProgressTracker returnRequest={rr} />

                    {rr.stage === 2 && rr.status === 'awaiting_customer_confirmation' && (
                      <div className="p-3.5 rounded-md bg-brand-yellow-soft border border-brand-yellow flex flex-wrap items-center justify-between gap-3">
                        <span className="font-title text-title-md text-on-brand-yellow-soft">
                          Stage 2 Action: Choose your preferred resolution
                        </span>
                        <div className="flex gap-2">
                          {rr.isRefundable && (
                            <button
                              type="button"
                              onClick={() => handleCustomerStage2(rr.requestNumber, 'refund')}
                              className="px-4 py-2 rounded bg-brand-green text-white font-label text-label-md"
                            >
                              Confirm Refund
                            </button>
                          )}
                          {rr.isExchangeable && (
                            <button
                              type="button"
                              onClick={() => handleCustomerStage2(rr.requestNumber, 'exchange')}
                              className="px-4 py-2 rounded border border-brand-green bg-white text-brand-green font-label text-label-md"
                            >
                              Confirm Exchange
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {rr.verificationReason && (
                      <p className="font-body text-label-md text-light-on-surface-variant">
                        Support Note: {rr.verificationReason}
                      </p>
                    )}
                    {rr.resolutionType && (
                      <p className="font-label text-label-md text-brand-green">
                        Resolution:{' '}
                        {rr.resolutionType === 'refund'
                          ? `₹${rr.refundAmount} refunded via ${rr.refundMethod}`
                          : `Replacement arranged (${rr.replacementNote})`}
                      </p>
                    )}
                  </article>
                ))
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
