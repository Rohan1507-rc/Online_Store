import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { apiFetch } from '../api.js';
import { Icon } from '../components/Icon.jsx';
import {
  DHULE_RESTRICTION_MESSAGE,
  normalizePincode,
  isServiceablePincode,
} from '../utils/serviceArea.js';

export function CartCheckoutPage() {
  const { user, addresses, addAddress, refreshNotifications } = useAuth();
  const { cart, updateCartQty, confirmCartPrices, refreshCart, refreshCatalog, showToast } = useShop();
  const navigate = useNavigate();

  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [newAddr, setNewAddr] = useState('');
  const [newPin, setNewPin] = useState('424001');
  const [addrError, setAddrError] = useState('');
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
      <div className="min-h-screen bg-[#F6F7F5] flex flex-col items-center justify-center p-6 text-center">
        <img src="/assets/logo.png" alt="Sudhir Super Shop" className="w-14 h-14 rounded-lg mb-3" />
        <h1 className="font-title text-[20px] font-semibold text-neutral-900 mb-1">
          Sign in to checkout
        </h1>
        <p className="text-[13.5px] text-neutral-500 mb-4 max-w-sm">
          Sign in to review your cart, confirm live prices, and place your 10-minute delivery order.
        </p>
        <Link to="/login" className="px-5 py-2.5 rounded-lg bg-brand-green text-white text-[14px] font-semibold">
          Sign In / Register
        </Link>
      </div>
    );
  }

  const selectedAddress =
    addresses.find((a) => a.id === selectedAddressId) ||
    addresses.find((a) => Number(a.is_default) === 1) ||
    addresses[0] ||
    null;
  const selectedPinValid = selectedAddress ? isServiceablePincode(selectedAddress.pincode) : false;

  const handlePlaceOrder = async () => {
    setCheckoutError('');
    if (!selectedAddress) {
      setCheckoutError('Please add and select a delivery address in Dhule (424001 or 424002).');
      return;
    }
    if (!isServiceablePincode(selectedAddress.pincode)) {
      setCheckoutError(DHULE_RESTRICTION_MESSAGE);
      return;
    }
    if (cart.hasPriceChanges) {
      setCheckoutError('Please review and confirm the updated product prices before payment.');
      return;
    }
    if (cart.hasStockIssues) {
      setCheckoutError('Please adjust or remove unavailable items before checkout.');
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
        body: { addressId: selectedAddress.id, paymentMethod, expectedPrices },
      });
      await Promise.all([refreshCart(), refreshCatalog(), refreshNotifications()]);
      showToast(`Order ${data.order.orderNumber} placed`, 'success');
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
    setAddrError('');
    if (!newLabel.trim() || !newAddr.trim()) {
      setAddrError('Enter both address label and street address.');
      return;
    }
    const cleanPin = normalizePincode(newPin);
    if (!isServiceablePincode(cleanPin)) {
      setAddrError(DHULE_RESTRICTION_MESSAGE);
      return;
    }
    try {
      const updated = await addAddress({
        label: newLabel.trim(),
        fullAddress: newAddr.trim(),
        pincode: cleanPin,
        isDefault: true,
      });
      if (updated && updated[0]) setSelectedAddressId(updated[0].id);
      setNewLabel('');
      setNewAddr('');
      setNewPin('424001');
      setShowAddrForm(false);
    } catch (err) {
      setAddrError(err.message);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F5] pb-24 lg:pb-8">
      <header className="sticky top-0 z-40 bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-3">
            <img src="/assets/logo.png" alt="Sudhir Super Shop" className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-cover border border-neutral-200" />
            <span className="font-headline text-[18px] sm:text-[20px] tracking-tight text-neutral-900">
              Sudhir Super Shop
            </span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-neutral-200 rounded-lg px-3.5 py-2.5">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-200 hover:border-brand-green text-[12.5px] font-medium text-neutral-700"
            >
              <Icon name="arrow_back" className="text-[16px]" />
              <span>Back to Shop</span>
            </Link>
            <h2 className="font-title text-[15px] font-semibold text-neutral-900">Checkout</h2>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-brand-green">
            <Icon name="verified_user" filled className="text-[16px]" />
            <span>Dhule 424001 & 424002 · Transparent Live Pricing</span>
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <div className="rounded-lg bg-white border border-neutral-200 px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-full bg-green-50 text-brand-green flex items-center justify-center shrink-0">
                <Icon name="bolt" filled className="text-[20px]" />
              </span>
              <div>
                <h1 className="text-[14px] font-semibold text-neutral-900">Delivery in 10 minutes</h1>
                <p className="text-[12px] text-neutral-500">
                  Shipment of <span className="tabular-nums font-medium">{cart.totalItems}</span> item(s)
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded bg-brand-yellow text-neutral-900 text-[11px] font-bold">
              EXPRESS
            </span>
          </div>

          {cart.hasPriceChanges && (
            <section className="rounded-lg bg-amber-50 border border-amber-300 p-4 flex flex-col gap-2.5">
              <div className="flex items-start gap-2.5">
                <Icon name="price_change" className="text-[22px] text-amber-700 shrink-0" />
                <div>
                  <h2 className="text-[14px] font-semibold text-amber-950">
                    Price Update Confirmation Required
                  </h2>
                  <p className="text-[12.5px] text-amber-900">
                    Prices changed since you added these items. Please confirm before payment:
                  </p>
                </div>
              </div>
              <ul className="flex flex-col gap-1.5 bg-white rounded-md p-2.5 border border-amber-200">
                {cart.priceChanges.map((ch) => (
                  <li key={ch.productId} className="flex items-center justify-between text-[13px]">
                    <span className="font-medium text-neutral-900">
                      {ch.productName} <span className="text-neutral-500">({ch.packSize})</span>
                    </span>
                    <span className="font-mono tabular-nums">
                      <span className="line-through text-neutral-400 mr-2">₹{ch.oldPrice}</span>
                      <span className="text-red-600 font-bold">₹{ch.newPrice}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={confirmCartPrices}
                  className="px-4 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold hover:bg-light-primary"
                >
                  Confirm New Prices
                </button>
              </div>
            </section>
          )}

          {cart.hasStockIssues && (
            <section className="rounded-lg bg-red-50 border border-red-200 p-3.5 text-[13px] text-red-800">
              <div className="font-semibold mb-1">Unavailable or low-stock items:</div>
              <ul className="list-disc pl-5">
                {cart.stockIssues.map((si) => (
                  <li key={si.productId}>
                    {si.productName}: {si.issue}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Basket */}
          <section className="rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-2">
            <h2 className="text-[15px] font-semibold text-neutral-900 pb-2 border-b border-neutral-100">
              Your Grocery Basket
            </h2>

            {cart.items.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-[14px] text-neutral-500 mb-3">Your basket is empty.</p>
                <Link to="/" className="inline-block px-4 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold">
                  Browse Groceries
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {cart.items.map((item) => (
                  <div key={item.productId} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.product.imageUrl}
                        alt={item.product.name}
                        className="w-14 h-14 rounded-md bg-[#F8F9FA] p-1 object-contain border border-neutral-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <h3 className="text-[13.5px] font-semibold text-neutral-900 truncate">
                          {item.product.name}
                        </h3>
                        <p className="text-[12px] text-neutral-500 flex flex-wrap items-center gap-1.5">
                          <span>{item.product.packSize} ·</span>
                          {item.product.strikePrice && item.product.strikePrice > item.livePrice && (
                            <span className="line-through text-neutral-400">₹{item.product.strikePrice}</span>
                          )}
                          <span className="font-semibold text-neutral-900">₹{item.livePrice}</span>
                          {item.linePromoSavings > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-green-50 text-brand-green text-[10.5px] font-semibold">
                              {item.product.discountPct}% OFF · Save ₹{item.linePromoSavings}
                            </span>
                          )}
                          {item.priceChanged && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                              Was ₹{item.addedPrice}
                            </span>
                          )}
                        </p>
                        {item.issue && (
                          <p className="text-[11px] text-red-600 font-medium">{item.issue}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="inline-flex items-center rounded-md bg-brand-green text-white h-8 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.productId, item.quantity - 1)}
                          className="w-7 h-full flex items-center justify-center hover:bg-light-primary"
                          aria-label="Decrease"
                        >
                          <Icon name="remove" className="text-[15px]" />
                        </button>
                        <span className="w-6 text-center text-[12px] font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.productId, item.quantity + 1)}
                          className="w-7 h-full flex items-center justify-center hover:bg-light-primary"
                          aria-label="Increase"
                        >
                          <Icon name="add" className="text-[15px]" />
                        </button>
                      </div>
                      <span className="w-14 text-right text-[14px] font-semibold tabular-nums">
                        ₹{item.lineTotal}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Delivery Address */}
          <section className="rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-neutral-900">Delivery Address (Dhule Only)</h2>
                <p className="text-[12px] text-neutral-500">
                  Delivering exclusively to PIN codes 424001 & 424002.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAddrError('');
                  setShowAddrForm((v) => !v);
                }}
                className="text-[12.5px] font-semibold text-brand-green hover:underline"
              >
                {showAddrForm ? 'Cancel' : '+ Add Address'}
              </button>
            </div>

            {showAddrForm && (
              <form
                onSubmit={handleSaveAddress}
                className="p-3 rounded-md bg-neutral-50 border border-neutral-200 flex flex-col gap-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
                  <input
                    required
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Label (Home)"
                    className="sm:col-span-2 rounded border border-neutral-300 px-2.5 py-1.5 text-[13px]"
                  />
                  <input
                    required
                    value={newAddr}
                    onChange={(e) => setNewAddr(e.target.value)}
                    placeholder="Street address in Dhule"
                    className="sm:col-span-2 rounded border border-neutral-300 px-2.5 py-1.5 text-[13px]"
                  />
                  <input
                    required
                    inputMode="numeric"
                    maxLength={6}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="PIN (424001)"
                    className="rounded border border-neutral-300 px-2.5 py-1.5 font-mono text-[13px]"
                  />
                  <button
                    type="submit"
                    className="rounded bg-brand-green text-white px-3 py-1.5 text-[13px] font-semibold"
                  >
                    Save
                  </button>
                </div>
                {addrError && (
                  <p role="alert" className="text-[12px] font-semibold text-red-700">
                    {addrError}
                  </p>
                )}
              </form>
            )}

            {selectedAddress && !selectedPinValid && (
              <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-[12.5px] font-medium text-red-800">
                {DHULE_RESTRICTION_MESSAGE}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {addresses.map((addr) => {
                const active = selectedAddress?.id === addr.id;
                const serviceable = isServiceablePincode(addr.pincode);
                return (
                  <label
                    key={addr.id}
                    className={`rounded-md p-3 cursor-pointer flex items-start gap-2.5 border transition-colors ${
                      active
                        ? serviceable
                          ? 'border-brand-green bg-green-50/50'
                          : 'border-red-300 bg-red-50/50'
                        : 'border-neutral-200 hover:border-neutral-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="address"
                      checked={active}
                      onChange={() => {
                        setCheckoutError('');
                        setSelectedAddressId(addr.id);
                      }}
                      className="mt-1 text-brand-green focus:ring-brand-green shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-[13.5px] font-semibold text-neutral-900 block">
                        {addr.label}
                      </span>
                      <span className="text-[12px] text-neutral-600 block">
                        {addr.full_address} {addr.pincode}
                      </span>
                      {!serviceable && (
                        <span className="text-[11px] font-semibold text-red-600 block mt-0.5">
                          Not serviceable (Dhule 424001/424002 only)
                        </span>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right Column */}
        <aside className="lg:col-span-5 flex flex-col gap-4">
          <div className="rounded-lg bg-white border border-neutral-200 p-4 sm:p-5 flex flex-col gap-4">
            <h2 className="text-[15px] font-semibold text-neutral-900">Bill Details</h2>

            <div className="flex flex-col gap-2 text-[13.5px] text-neutral-600">
              <div className="flex justify-between">
                <span>Items total</span>
                <span className="font-medium text-neutral-900 tabular-nums">₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery charge</span>
                <span className="text-brand-green font-semibold">FREE</span>
              </div>
              {cart.totalSavings > 0 && (
                <div className="flex justify-between text-brand-green font-semibold">
                  <span>Total Savings</span>
                  <span className="tabular-nums">-₹{cart.totalSavings}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Handling charge</span>
                <span className="tabular-nums">₹{cart.handlingFee}</span>
              </div>
              <div className="border-t border-neutral-200 pt-2.5 mt-1 flex justify-between items-baseline">
                <span className="font-semibold text-[15px] text-neutral-900">Grand Total</span>
                <span className="font-bold text-[18px] text-neutral-900 tabular-nums">
                  ₹{cart.grandTotal}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2 border-t border-neutral-200">
              <span className="text-[12px] font-semibold text-neutral-500 uppercase">Payment Option</span>
              {[
                { id: 'UPI', label: 'UPI (GPay / PhonePe / Paytm)', icon: 'qr_code_2' },
                { id: 'Card', label: 'Credit / Debit Card', icon: 'credit_card' },
                { id: 'COD', label: 'Cash on Delivery', icon: 'payments' },
              ].map((pm) => {
                const selected = paymentMethod === pm.id;
                return (
                  <label
                    key={pm.id}
                    className={`flex items-center justify-between p-2.5 rounded-md border cursor-pointer text-[13px] font-medium ${
                      selected
                        ? 'border-brand-green bg-green-50/50 text-neutral-900'
                        : 'border-neutral-200 hover:border-neutral-300 text-neutral-700'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon name={pm.icon} className="text-[17px]" />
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
              <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-[12.5px]">
                {checkoutError}
              </div>
            )}

            <button
              type="button"
              disabled={placing || cart.items.length === 0 || cart.hasPriceChanges || cart.hasStockIssues}
              onClick={handlePlaceOrder}
              className="hidden lg:flex w-full items-center justify-center gap-2 px-5 py-3 rounded-lg bg-brand-green hover:bg-light-primary text-white text-[14px] font-semibold transition-colors disabled:opacity-50"
            >
              <span className="tabular-nums">
                {placing ? 'Placing Order...' : `Place Order · ₹${cart.grandTotal}`}
              </span>
              <Icon name="arrow_forward" className="text-[17px]" />
            </button>
          </div>
        </aside>
        </div>
      </main>

      {/* Mobile Sticky Pay Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 p-3 bg-white border-t border-neutral-200">
        <button
          type="button"
          disabled={placing || cart.items.length === 0 || cart.hasPriceChanges || cart.hasStockIssues}
          onClick={handlePlaceOrder}
          className="w-full rounded-lg bg-brand-green text-white px-4 py-3 flex items-center justify-between disabled:opacity-50"
        >
          <div className="text-left leading-tight">
            <div className="text-[15px] font-bold tabular-nums">₹{cart.grandTotal}</div>
            <div className="text-[11px] opacity-90">{paymentMethod}</div>
          </div>
          <span className="inline-flex items-center gap-1 text-[14px] font-semibold">
            {placing ? 'Placing...' : 'Place Order'}
            <Icon name="arrow_forward" className="text-[17px]" />
          </span>
        </button>
      </div>
    </div>
  );
}
