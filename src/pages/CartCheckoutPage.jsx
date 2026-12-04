import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { apiFetch } from '../api.js';
import { Icon } from '../components/Icon.jsx';

export function CartCheckoutPage() {
  const { user, addresses, addAddress, refreshNotifications } = useAuth();
  const { cart, updateCartQty, confirmCartPrices, refreshCart, refreshCatalog, showToast } = useShop();
  const navigate = useNavigate();

  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newAddr, setNewAddr] = useState('');
  const [newPin, setNewPin] = useState('560038');
  const [placing, setPlacing] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  useEffect(() => {
    if (addresses.length > 0 && !selectedAddressId) {
      const def = addresses.find((a) => Number(a.is_default) === 1) || addresses[0];
      setSelectedAddressId(def.id);
    }
  }, [addresses, selectedAddressId]);

  if (!user) {
    return (
      <div className="min-h-screen bg-light-background flex flex-col items-center justify-center p-6 text-center">
        <img src="/assets/logo.png" alt="Sudhir Super Shop" className="w-16 h-16 rounded-full mb-4" />
        <h1 className="font-headline text-headline-lg text-light-on-surface mb-2">
          Sign in to view your cart & checkout
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant mb-5 max-w-md">
          Your cart, saved addresses, and price-change protection sync directly with your Sudhir Super Shop account.
        </p>
        <Link
          to="/login"
          className="px-6 py-2.5 rounded bg-brand-green text-white font-label text-label-lg"
        >
          Sign In / Register
        </Link>
      </div>
    );
  }

  const handlePlaceOrder = async () => {
    setCheckoutError('');
    if (cart.hasPriceChanges) {
      setCheckoutError('Please review and confirm the updated product prices above before payment.');
      return;
    }
    if (cart.hasStockIssues) {
      setCheckoutError('Please remove or adjust unavailable / out-of-stock items before checkout.');
      return;
    }
    setPlacing(true);
    try {
      const expectedPrices = {};
      for (const item of cart.items) {
        expectedPrices[item.productId] = item.livePrice;
      }
      const data = await apiFetch('/api/orders', {
        method: 'POST',
        body: {
          addressId: selectedAddressId,
          paymentMethod,
          expectedPrices,
        },
      });
      await Promise.all([refreshCart(), refreshCatalog(), refreshNotifications()]);
      showToast(`Order ${data.order.orderNumber} placed!`, 'success');
      navigate(`/track/${data.order.orderNumber}`);
    } catch (err) {
      if (err.data?.code === 'PRICE_CHANGED') {
        await refreshCart();
      }
      setCheckoutError(err.message);
    } finally {
      setPlacing(false);
    }
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    if (!newLabel || !newAddr) return;
    const updated = await addAddress({
      label: newLabel,
      fullAddress: newAddr,
      pincode: newPin,
      isDefault: true,
    });
    if (updated && updated[0]) setSelectedAddressId(updated[0].id);
    setNewLabel('');
    setNewAddr('');
    setShowAddrForm(false);
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-background">
      {/* Task Flow Header (preserved from Stitch) */}
      <header className="sticky top-0 z-40 bg-light-surface border-b border-light-outline-variant shadow-sm">
        <div className="max-w-6xl mx-auto px-gutter-md lg:px-gutter-lg h-20 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant hover:bg-light-surface-container text-light-on-surface font-label text-label-md transition-colors"
            >
              <Icon name="arrow_back" className="text-[18px]" />
              <span>Back to Shop</span>
            </Link>
            <div className="flex items-center gap-2.5">
              <img
                src="/assets/logo.png"
                alt="Sudhir Super Shop"
                className="w-9 h-9 rounded-full object-cover border border-light-outline-variant"
              />
              <span className="font-headline text-title-lg text-light-on-surface">Checkout</span>
            </div>
          </div>
          <div className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-yellow-soft text-on-brand-yellow-soft font-label text-label-md">
            <Icon name="verified_user" filled className="text-[18px] text-brand-green" />
            <span>100% Freshness & Transparent Pricing</span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-gutter-md lg:px-gutter-lg py-gutter-lg grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left Column */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
          {/* Delivery Speed Banner */}
          <section className="rounded-md bg-brand-green-soft border border-brand-green p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-brand-green text-on-brand-green flex items-center justify-center shrink-0">
                <Icon name="bolt" filled className="text-[22px]" />
              </span>
              <div>
                <h1 className="font-title text-title-lg text-on-brand-green-soft">Delivery in 10 minutes</h1>
                <p className="font-body text-body-md text-on-brand-green-soft">
                  Shipment of <span className="tabular-nums font-semibold">{cart.totalItems}</span> items from Sudhir Super Shop
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-brand-yellow text-on-brand-yellow font-label text-label-sm shrink-0">
              EXPRESS
            </span>
          </section>

          {/* IMPORTANT PRICE RULE ALERT */}
          {cart.hasPriceChanges && (
            <section className="rounded-md bg-brand-yellow-soft border-2 border-warning p-4 flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <Icon name="price_change" className="text-[26px] text-warning shrink-0" />
                <div className="flex-1">
                  <h2 className="font-title text-title-lg text-on-brand-yellow-soft">
                    Price Update Confirmation Required
                  </h2>
                  <p className="font-body text-body-md text-on-brand-yellow-soft">
                    Prices changed for item(s) in your basket since you added them. We never charge a different price without your confirmation:
                  </p>
                </div>
              </div>
              <ul className="flex flex-col gap-1.5 bg-white/80 rounded p-3 border border-light-outline-variant">
                {cart.priceChanges.map((ch) => (
                  <li key={ch.productId} className="flex items-center justify-between font-body text-body-md">
                    <span>
                      <strong>{ch.productName}</strong> ({ch.packSize})
                    </span>
                    <span className="font-mono text-mono-md tabular-nums">
                      <span className="line-through text-light-outline mr-2">₹{ch.oldPrice}</span>
                      <span className="text-light-error font-bold">₹{ch.newPrice}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={confirmCartPrices}
                  className="px-4 py-2 rounded bg-brand-green text-white font-label text-label-lg hover:bg-light-primary transition-colors"
                >
                  Confirm New Prices & Proceed
                </button>
              </div>
            </section>
          )}

          {/* Stock / Expiry Issues Alert */}
          {cart.hasStockIssues && (
            <section className="rounded-md bg-light-error-container border border-light-error p-4 flex flex-col gap-2">
              <div className="flex items-center gap-2 font-title text-title-md text-light-on-error-container">
                <Icon name="warning" className="text-[20px]" />
                <span>Unavailable or Low-Stock Items in Basket</span>
              </div>
              <ul className="list-disc pl-5 font-body text-body-md text-light-on-error-container">
                {cart.stockIssues.map((si) => (
                  <li key={si.productId}>
                    {si.productName}: {si.issue}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Basket Items */}
          <section className="rounded-md bg-light-surface border border-light-outline-variant p-gutter-md lg:p-gutter-lg flex flex-col gap-gutter-md">
            <h2 className="font-headline text-headline-md text-light-on-surface">Your Grocery Basket</h2>

            {cart.items.length === 0 ? (
              <div className="py-10 text-center">
                <Icon name="shopping_cart" className="text-[42px] text-light-outline mb-2" />
                <p className="font-body text-body-lg text-light-on-surface-variant mb-4">
                  Your basket is empty.
                </p>
                <Link
                  to="/"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-brand-green text-white font-label text-label-lg"
                >
                  Browse Groceries
                </Link>
              </div>
            ) : (
              <div className="flex flex-col divide-y divide-light-outline-variant">
                {cart.items.map((item) => (
                  <div
                    key={item.productId}
                    className="py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <img
                        src={item.product.imageUrl}
                        alt={item.product.name}
                        className="w-16 h-16 rounded bg-light-surface-container-low p-1 object-contain border border-light-outline-variant shrink-0"
                      />
                      <div className="min-w-0">
                        <h3 className="font-title text-title-md text-light-on-surface">
                          {item.product.name}
                        </h3>
                        <p className="font-label text-label-md text-light-on-surface-variant">
                          {item.product.packSize} · ₹{item.livePrice} each
                          {item.priceChanged && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-brand-yellow text-on-brand-yellow text-[10px]">
                              Was ₹{item.addedPrice}
                            </span>
                          )}
                        </p>
                        {item.issue && (
                          <p className="font-label text-label-sm text-light-error mt-0.5">
                            {item.issue}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="inline-flex items-center rounded bg-brand-green text-on-brand-green overflow-hidden">
                        <button
                          type="button"
                          aria-label="Decrease quantity"
                          onClick={() => updateCartQty(item.productId, item.quantity - 1)}
                          className="w-8 h-8 flex items-center justify-center hover:bg-light-primary"
                        >
                          <Icon name="remove" className="text-[16px]" />
                        </button>
                        <span className="w-7 text-center font-label text-label-md tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase quantity"
                          onClick={() => updateCartQty(item.productId, item.quantity + 1)}
                          className="w-8 h-8 flex items-center justify-center hover:bg-light-primary"
                        >
                          <Icon name="add" className="text-[16px]" />
                        </button>
                      </div>
                      <span className="w-16 text-right font-title text-title-md text-light-on-surface tabular-nums">
                        ₹{item.lineTotal}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Delivery Address */}
          <section className="rounded-md bg-light-surface border border-light-outline-variant p-gutter-md lg:p-gutter-lg flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-headline-md text-light-on-surface">Delivery Address</h2>
              <button
                type="button"
                onClick={() => setShowAddrForm((v) => !v)}
                className="font-label text-label-md text-brand-green hover:underline"
              >
                {showAddrForm ? 'Cancel' : '+ Add New Address'}
              </button>
            </div>

            {showAddrForm && (
              <form
                onSubmit={handleSaveAddress}
                className="p-3.5 rounded-md bg-light-surface-container-low border border-light-outline-variant grid grid-cols-1 sm:grid-cols-4 gap-2"
              >
                <input
                  required
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Label (e.g. Home)"
                  className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
                <input
                  required
                  value={newAddr}
                  onChange={(e) => setNewAddr(e.target.value)}
                  placeholder="Full street address"
                  className="sm:col-span-2 rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
                <button
                  type="submit"
                  className="rounded bg-brand-green text-white px-4 py-2 font-label text-label-md"
                >
                  Save Address
                </button>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {addresses.map((addr) => {
                const active = selectedAddressId === addr.id;
                return (
                  <label
                    key={addr.id}
                    className={`rounded-md p-3.5 cursor-pointer flex items-start gap-2.5 transition-colors ${
                      active
                        ? 'border-2 border-brand-green bg-brand-green-soft'
                        : 'border border-light-outline-variant bg-light-surface hover:border-brand-green'
                    }`}
                  >
                    <input
                      type="radio"
                      name="address"
                      checked={active}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="mt-1 text-brand-green focus:ring-brand-green shrink-0"
                    />
                    <div>
                      <span className="font-title text-title-md text-light-on-surface block">
                        {addr.label}
                      </span>
                      <span className="font-body text-body-md text-light-on-surface-variant">
                        {addr.full_address} {addr.pincode}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column: Bill Details & Payment */}
        <aside className="lg:col-span-5 flex flex-col gap-gutter-md">
          <article className="rounded-md bg-light-surface border border-light-outline-variant p-gutter-lg shadow-sm flex flex-col gap-4">
            <header>
              <h2 className="font-headline text-headline-md text-light-on-surface">Bill Details</h2>
            </header>

            <div className="flex flex-col gap-2.5 font-body text-body-md text-light-on-surface-variant">
              <div className="flex justify-between">
                <span>Items total</span>
                <span className="font-title text-light-on-surface tabular-nums">₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery charge</span>
                <span className="font-label text-brand-green">FREE</span>
              </div>
              <div className="flex justify-between">
                <span>Handling charge</span>
                <span className="tabular-nums">₹{cart.handlingFee}</span>
              </div>
              <div className="border-t border-light-outline-variant pt-3 mt-1 flex justify-between items-baseline">
                <span className="font-title text-title-lg text-light-on-surface">Grand Total</span>
                <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                  ₹{cart.grandTotal}
                </span>
              </div>
            </div>

            {/* Payment Method */}
            <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant">
              <span className="font-label text-label-md text-light-on-surface-variant">Payment Method</span>
              {[
                { id: 'UPI', label: 'UPI (GPay / PhonePe / Paytm)', icon: 'qr_code_2' },
                { id: 'Card', label: 'Credit / Debit Card', icon: 'credit_card' },
                { id: 'COD', label: 'Cash on Delivery', icon: 'payments' },
              ].map((pm) => {
                const selected = paymentMethod === pm.id;
                return (
                  <label
                    key={pm.id}
                    className={`flex items-center justify-between p-2.5 rounded border cursor-pointer ${
                      selected
                        ? 'border-brand-green bg-brand-green-soft'
                        : 'border-light-outline-variant hover:border-brand-green'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-label text-label-lg text-light-on-surface">
                      <Icon name={pm.icon} className="text-[18px]" />
                      {pm.label}
                    </span>
                    <input
                      type="radio"
                      name="payment"
                      checked={selected}
                      onChange={() => setPaymentMethod(pm.id)}
                      className="text-brand-green focus:ring-brand-green"
                    />
                  </label>
                );
              })}
            </div>

            {checkoutError && (
              <div className="p-3 rounded bg-light-error-container text-light-on-error-container font-body text-label-md">
                {checkoutError}
              </div>
            )}

            <button
              type="button"
              disabled={placing || cart.items.length === 0 || cart.hasPriceChanges || cart.hasStockIssues}
              onClick={handlePlaceOrder}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-brand-green text-on-brand-green hover:bg-light-primary transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <span className="font-label text-label-lg tabular-nums">
                {placing ? 'Placing Order...' : `Place Order · ₹${cart.grandTotal}`}
              </span>
              <Icon name="arrow_forward" className="text-[18px]" />
            </button>
          </article>
        </aside>
      </main>
    </div>
  );
}
