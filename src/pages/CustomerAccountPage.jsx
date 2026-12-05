import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { apiFetch } from '../api.js';
import { CustomerNavbar, CustomerSectionNav } from '../components/CustomerNavbar.jsx';
import { ReturnProgressTracker } from '../components/ReturnProgressTracker.jsx';
import { Icon } from '../components/Icon.jsx';
import {
  DHULE_RESTRICTION_MESSAGE,
  normalizePincode,
  isServiceablePincode,
} from '../utils/serviceArea.js';

function getInitials(name) {
  return (
    String(name || 'US')
      .trim()
      .split(/\s+/)
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'US'
  );
}

export function CustomerAccountPage() {
  const {
    user,
    addresses,
    monthlySavings,
    addAddress,
    deleteAddress,
    updateProfile,
    logout,
    unreadCount,
  } = useAuth();
  const { products, wishlistIds, addToCart, toggleWishlist, showToast } = useShop();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [tab, setTab] = useState(searchParams.get('tab') || 'overview');
  const [orders, setOrders] = useState([]);
  const [returns, setReturns] = useState([]);
  const [trackOrderInput, setTrackOrderInput] = useState('');

  // Address form state (Dhule 424001/424002 enforced)
  const [newLabel, setNewLabel] = useState('');
  const [newAddr, setNewAddr] = useState('');
  const [newPin, setNewPin] = useState('424001');
  const [newDefault, setNewDefault] = useState(true);
  const [addrError, setAddrError] = useState('');
  const [savingAddr, setSavingAddr] = useState(false);

  // Edit profile modal / inline state
  const [editModal, setEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editUpi, setEditUpi] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const loadAccountData = useCallback(async () => {
    if (!user) return;
    try {
      const [ordRes, retRes] = await Promise.all([apiFetch('/api/orders'), apiFetch('/api/returns')]);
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

  const selectTab = (nextTab) => {
    setTab(nextTab);
    if (nextTab === 'overview') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: nextTab }, { replace: true });
    }
  };

  const openEditProfile = () => {
    setEditName(user?.name || '');
    setEditPhone(user?.phone || '');
    setEditUpi(user?.defaultUpi || '');
    setEditModal(true);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({
        name: editName.trim(),
        phone: editPhone.trim(),
        defaultUpi: editUpi.trim(),
      });
      showToast('Profile updated successfully', 'success');
      setEditModal(false);
    } catch (err) {
      showToast(err.message || 'Could not update profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleToggleWhatsapp = async () => {
    try {
      const next = !(user?.whatsappAlerts ?? true);
      await updateProfile({ whatsappAlerts: next });
      showToast(next ? 'Order alerts enabled' : 'Order alerts paused', 'info');
    } catch (err) {
      showToast(err.message || 'Failed to update alert preference', 'error');
    }
  };

  if (!user) {
    return (
      <CustomerNavbar>
        {({ openCart }) => (
          <div className="min-h-screen bg-[#F4F6FB] flex flex-col pb-24 lg:pb-8">
            <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col gap-6">
              <CustomerSectionNav onOpenCart={openCart} showSearchNotice />
              <div className="flex-1 flex flex-col items-center justify-center p-10 text-center rounded-2xl bg-white border border-[#E2E6EE]">
                <div className="w-12 h-12 rounded-2xl bg-[#EAF7ED] text-[#0C831F] flex items-center justify-center mb-3">
                  <Icon name="person" className="text-[24px]" />
                </div>
                <h1 className="font-title text-[20px] font-bold text-[#14171A] mb-1">
                  Sign in to view your Account Hub
                </h1>
                <p className="text-[13px] text-[#5C6470] mb-4 max-w-sm">
                  Access saved Dhule addresses, Sudhir Cash wallet, past orders, and live delivery tracking.
                </p>
                <Link
                  to="/login"
                  className="px-6 py-2.5 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-[14px] font-bold"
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

  const wishlistProducts = products.filter((p) => wishlistIds.includes(p.id));
  const defaultAddress = addresses.find((a) => Number(a.is_default) === 1) || addresses[0] || null;
  const recentOrder = orders[0] || null;
  const effectiveMonthlySavings =
    monthlySavings > 0
      ? monthlySavings
      : orders
          .filter((o) => o.status !== 'cancelled')
          .reduce((acc, o) => acc + Number(o.totalSavings || 0), 0);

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
        body: { preference, note: `Customer confirmed ${preference} online` },
      });
      showToast(`Confirmed ${preference} for ${requestNumber}`, 'success');
      loadAccountData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleAddAddress = async (e) => {
    e.preventDefault();
    setAddrError('');
    if (!newLabel.trim() || !newAddr.trim()) {
      setAddrError('Enter label and full Dhule address.');
      return;
    }
    const cleanPin = normalizePincode(newPin);
    if (!isServiceablePincode(cleanPin)) {
      setAddrError(DHULE_RESTRICTION_MESSAGE);
      return;
    }
    setSavingAddr(true);
    try {
      await addAddress({
        label: newLabel.trim(),
        fullAddress: newAddr.trim(),
        pincode: cleanPin,
        isDefault: newDefault,
      });
      setNewLabel('');
      setNewAddr('');
      showToast('Dhule delivery address saved', 'success');
    } catch (err) {
      setAddrError(err.message || 'Could not save address');
    } finally {
      setSavingAddr(false);
    }
  };

  const NAV_ITEMS = [
    { id: 'overview', label: 'Account overview', icon: 'person', badge: null },
    { id: 'orders', label: 'Your orders', icon: 'receipt_long', badge: orders.length },
    { id: 'addresses', label: 'Address book', icon: 'location_on', badge: addresses.length },
    { id: 'wishlist', label: 'Saved for later', icon: 'favorite', badge: wishlistProducts.length },
    { id: 'returns', label: 'Returns & Support', icon: 'assignment_return', badge: returns.length },
  ];

  return (
    <CustomerNavbar>
      {({ openCart }) => (
        <div className="min-h-screen flex flex-col bg-[#F4F6FB] pb-28 lg:pb-10">
          <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col gap-5">
            <CustomerSectionNav onOpenCart={openCart} showSearchNotice />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT RAIL (4 Cols on Desktop, Stack on Mobile) */}
              <aside className="lg:col-span-4 flex flex-col gap-4">
                {/* Profile & Monthly Savings Card (ZIP 2 Reference) */}
                <section className="rounded-2xl bg-white border border-[#E2E6EE] p-5 flex flex-col gap-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-14 h-14 rounded-2xl bg-[#0C831F] text-white flex items-center justify-center font-extrabold text-[19px] shrink-0 shadow-sm">
                        {getInitials(user.name)}
                      </div>
                      <div className="min-w-0">
                        <h1 className="text-[18px] font-extrabold text-[#14171A] truncate">{user.name}</h1>
                        <p className="text-[12.5px] font-medium text-[#5C6470]">
                          +91 {user.phone}
                        </p>
                        <p className="text-[11.5px] text-[#7D8694] truncate">{user.email}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={openEditProfile}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E2E6EE] hover:border-[#0C831F] text-[12px] font-bold text-[#14171A] hover:text-[#0C831F] inline-flex items-center gap-1 shrink-0 transition-colors"
                    >
                      <Icon name="edit" className="text-[13px]" />
                      <span>Edit</span>
                    </button>
                  </div>

                  {/* Monthly Savings Banner */}
                  <div className="rounded-xl bg-[#EAF7ED] border border-[#CBEBD2] px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-7 h-7 rounded-lg bg-[#0C831F] text-white flex items-center justify-center shrink-0">
                        <Icon name="savings" className="text-[15px]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-extrabold text-[#0A6C19] truncate">
                          Saved ₹{Math.round(effectiveMonthlySavings)} on groceries
                        </p>
                        <p className="text-[11px] text-[#356F40] truncate">
                          {user.membershipTier} Member · Dhule Service Area
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Mobile 3-Column Quick Actions (ZIP 2 Mobile Hub) */}
                  <div className="grid grid-cols-3 gap-2 lg:hidden pt-1">
                    <button
                      type="button"
                      onClick={() => selectTab('orders')}
                      className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 transition-colors ${
                        tab === 'orders'
                          ? 'border-[#0C831F] bg-[#EAF7ED] text-[#0C831F]'
                          : 'border-[#E2E6EE] bg-[#F8FAFC] text-[#14171A]'
                      }`}
                    >
                      <Icon name="receipt_long" className="text-[18px]" />
                      <span className="text-[11.5px] font-bold">Orders</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => selectTab('wishlist')}
                      className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 transition-colors ${
                        tab === 'wishlist'
                          ? 'border-[#0C831F] bg-[#EAF7ED] text-[#0C831F]'
                          : 'border-[#E2E6EE] bg-[#F8FAFC] text-[#14171A]'
                      }`}
                    >
                      <Icon name="favorite" className="text-[18px]" />
                      <span className="text-[11.5px] font-bold">Saved ({wishlistProducts.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => selectTab('addresses')}
                      className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 transition-colors ${
                        tab === 'addresses'
                          ? 'border-[#0C831F] bg-[#EAF7ED] text-[#0C831F]'
                          : 'border-[#E2E6EE] bg-[#F8FAFC] text-[#14171A]'
                      }`}
                    >
                      <Icon name="location_on" className="text-[18px]" />
                      <span className="text-[11.5px] font-bold">Addresses</span>
                    </button>
                  </div>
                </section>

                {/* Navigation Rail */}
                <nav className="rounded-2xl bg-white border border-[#E2E6EE] p-2 flex flex-col gap-1 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                  {NAV_ITEMS.map((item) => {
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectTab(item.id)}
                        className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-left transition-colors ${
                          active
                            ? 'bg-[#EAF7ED] text-[#0C831F]'
                            : 'text-[#313842] hover:bg-[#F4F6FB]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 text-[13.5px] font-bold">
                          <Icon name={item.icon} className="text-[18px]" />
                          <span>{item.label}</span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          {item.badge !== null && item.badge > 0 && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                                active ? 'bg-[#0C831F] text-white' : 'bg-[#EFF2F7] text-[#5C6470]'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                          <Icon name="chevron_right" className="text-[16px] opacity-60" />
                        </span>
                      </button>
                    );
                  })}

                  <Link
                    to="/notifications"
                    className="w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-[#313842] hover:bg-[#F4F6FB] transition-colors"
                  >
                    <span className="flex items-center gap-2.5 text-[13.5px] font-bold">
                      <Icon name="notifications" className="text-[18px]" />
                      <span>Notifications</span>
                    </span>
                    <span className="flex items-center gap-1.5">
                      {unreadCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#F8CB46] text-[#14171A] text-[11px] font-bold tabular-nums">
                          {unreadCount}
                        </span>
                      )}
                      <Icon name="chevron_right" className="text-[16px] opacity-60" />
                    </span>
                  </Link>
                </nav>

                {/* Isolated Log Out Row (ZIP 2 Reference) */}
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('/login');
                  }}
                  className="w-full rounded-2xl bg-white border border-[#E2E6EE] hover:border-red-300 hover:bg-red-50/70 px-4 py-3.5 flex items-center justify-between text-red-600 font-bold text-[13.5px] transition-colors shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon name="logout" className="text-[18px]" />
                    <span>Log out</span>
                  </span>
                  <Icon name="chevron_right" className="text-[16px] opacity-70" />
                </button>
              </aside>

              {/* RIGHT WORKSPACE (8 Cols on Desktop) */}
              <section className="lg:col-span-8 flex flex-col gap-5">
                {/* OVERVIEW HUB TAB */}
                {(tab === 'overview' || tab === 'settings') && (
                  <>
                    {/* Wallet & Default Dhule Address 2-Col Summary Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Sudhir Cash Wallet */}
                      <div className="rounded-2xl bg-white border border-[#E2E6EE] p-5 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="text-[11.5px] font-bold uppercase tracking-wider text-[#5C6470]">
                              Sudhir Cash Wallet
                            </p>
                            <div className="text-[28px] font-extrabold text-[#14171A] tabular-nums mt-1">
                              ₹{Number(user.walletBalance || 0).toFixed(0)}
                            </div>
                          </div>
                          <div className="w-10 h-10 rounded-xl bg-[#EAF7ED] text-[#0C831F] flex items-center justify-center">
                            <Icon name="account_balance_wallet" className="text-[21px]" />
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-3 border-t border-[#EFF2F7]">
                          <span className="text-[12px] text-[#5C6470]">Instant refund &amp; promo credit</span>
                          <Link
                            to="/"
                            className="text-[12.5px] font-bold text-[#0C831F] hover:underline"
                          >
                            Shop now
                          </Link>
                        </div>
                      </div>

                      {/* Default Address Card */}
                      <div className="rounded-2xl bg-white border border-[#E2E6EE] p-5 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11.5px] font-bold uppercase tracking-wider text-[#5C6470]">
                              Default Delivery Address
                            </p>
                            {defaultAddress ? (
                              <>
                                <p className="text-[15px] font-extrabold text-[#14171A] mt-1 truncate">
                                  {defaultAddress.label} · Dhule {defaultAddress.pincode}
                                </p>
                                <p className="text-[12.5px] text-[#5C6470] line-clamp-2 mt-0.5">
                                  {defaultAddress.full_address}
                                </p>
                              </>
                            ) : (
                              <p className="text-[13px] font-semibold text-[#5C6470] mt-1.5">
                                Add a Dhule address (424001 / 424002) for 10-minute delivery.
                              </p>
                            )}
                          </div>
                          <div className="w-10 h-10 rounded-xl bg-[#FEF7E0] text-[#9A6800] flex items-center justify-center shrink-0">
                            <Icon name="location_on" className="text-[21px]" />
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-3 border-t border-[#EFF2F7]">
                          <span className="text-[11.5px] font-semibold text-[#0C831F]">
                            Dhule PINs: 424001 &amp; 424002
                          </span>
                          <button
                            type="button"
                            onClick={() => selectTab('addresses')}
                            className="text-[12.5px] font-bold text-[#0C831F] hover:underline"
                          >
                            Manage ({addresses.length})
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Recent Order Quick Reorder Card (ZIP 2 Reference) */}
                    <div className="rounded-2xl bg-white border border-[#E2E6EE] p-5 flex flex-col gap-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h2 className="text-[16px] font-extrabold text-[#14171A]">Recent Order</h2>
                          <p className="text-[12px] text-[#5C6470]">
                            Quickly track live delivery or reorder your basket in one tap
                          </p>
                        </div>
                        {orders.length > 0 && (
                          <button
                            type="button"
                            onClick={() => selectTab('orders')}
                            className="text-[13px] font-bold text-[#0C831F] hover:underline"
                          >
                            See all ({orders.length})
                          </button>
                        )}
                      </div>

                      {!recentOrder ? (
                        <div className="rounded-xl bg-[#F8FAFC] border border-dashed border-[#D6DCE5] p-6 text-center">
                          <p className="text-[13.5px] font-semibold text-[#5C6470]">
                            You haven&apos;t placed an order yet.
                          </p>
                          <Link
                            to="/"
                            className="mt-2 inline-block px-4 py-2 rounded-xl bg-[#0C831F] text-white text-[12.5px] font-bold"
                          >
                            Browse Groceries
                          </Link>
                        </div>
                      ) : (
                        <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E6EE] p-4 flex flex-col gap-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                                  recentOrder.status === 'delivered'
                                    ? 'bg-[#EAF7ED] text-[#0C831F]'
                                    : recentOrder.status === 'cancelled'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-[#FEF7E0] text-[#9A6800]'
                                }`}
                              >
                                {recentOrder.status.replace(/_/g, ' ')}
                              </span>
                              <span className="font-mono text-[12.5px] font-bold text-[#14171A]">
                                {recentOrder.orderNumber}
                              </span>
                            </div>
                            <span className="text-[12px] text-[#5C6470]">
                              {new Date(recentOrder.createdAt).toLocaleDateString()} · ₹{recentOrder.totalAmount}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-2">
                              {recentOrder.items.slice(0, 4).map((it) => (
                                <img
                                  key={it.id}
                                  src={it.imageUrl}
                                  alt={it.productName}
                                  title={it.productName}
                                  className="w-11 h-11 rounded-xl bg-white border border-[#E2E6EE] object-contain p-1"
                                />
                              ))}
                              {recentOrder.items.length > 4 && (
                                <span className="w-11 h-11 rounded-xl bg-white border border-[#E2E6EE] flex items-center justify-center text-[11.5px] font-bold text-[#5C6470]">
                                  +{recentOrder.items.length - 4}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <Link
                                to={`/track/${recentOrder.orderNumber}`}
                                className="px-4 py-2 rounded-xl border border-[#0C831F] text-[#0C831F] hover:bg-[#EAF7ED] text-[12.5px] font-bold transition-colors"
                              >
                                Track Live
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleReorder(recentOrder)}
                                className="px-4 py-2 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-[12.5px] font-bold transition-colors"
                              >
                                Reorder
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Manage & Preferences Card (ZIP 2 Reference) */}
                    <div className="rounded-2xl bg-white border border-[#E2E6EE] p-5 flex flex-col gap-3 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                      <h2 className="text-[16px] font-extrabold text-[#14171A]">Payments &amp; Preferences</h2>

                      <div className="divide-y divide-[#EFF2F7]">
                        {/* WhatsApp & Order Alerts Toggle */}
                        <div className="py-3 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-[#EAF7ED] text-[#0C831F] flex items-center justify-center shrink-0">
                              <Icon name="notifications" className="text-[18px]" />
                            </div>
                            <div>
                              <p className="text-[13.5px] font-bold text-[#14171A]">Order &amp; Dispatch Alerts</p>
                              <p className="text-[12px] text-[#5C6470]">
                                Instant updates when packing starts or your rider arrives
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={user.whatsappAlerts !== false}
                            onClick={handleToggleWhatsapp}
                            className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 ${
                              user.whatsappAlerts !== false ? 'bg-[#0C831F]' : 'bg-[#CBD5E1]'
                            }`}
                          >
                            <span
                              className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                                user.whatsappAlerts !== false ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        {/* Default UPI ID */}
                        <div className="py-3 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-xl bg-[#F4F6FB] text-[#14171A] flex items-center justify-center shrink-0">
                              <Icon name="qr_code_2" className="text-[18px]" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-bold text-[#14171A]">Saved UPI Handle</p>
                              <p className="text-[12px] text-[#5C6470] truncate">
                                {user.defaultUpi ? user.defaultUpi : 'No default UPI handle set yet'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={openEditProfile}
                            className="text-[12.5px] font-bold text-[#0C831F] hover:underline shrink-0"
                          >
                            {user.defaultUpi ? 'Change' : 'Add UPI'}
                          </button>
                        </div>

                        {/* Dhule Service Coverage Info */}
                        <div className="pt-3 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-[#FEF7E0] text-[#9A6800] flex items-center justify-center shrink-0">
                              <Icon name="verified_user" className="text-[18px]" />
                            </div>
                            <div>
                              <p className="text-[13.5px] font-bold text-[#14171A]">
                                Sudhir Super Shop Dhule Guarantee
                              </p>
                              <p className="text-[12px] text-[#5C6470]">
                                Exclusive local delivery for PIN codes 424001 &amp; 424002
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* ORDERS HISTORY TAB */}
                {tab === 'orders' && (
                  <div className="flex flex-col gap-3">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (trackOrderInput.trim()) {
                          navigate(`/track/${encodeURIComponent(trackOrderInput.trim())}`);
                        }
                      }}
                      className="rounded-2xl bg-white border border-[#E2E6EE] p-3.5 flex flex-wrap sm:flex-nowrap items-center gap-2"
                    >
                      <Icon name="search" className="text-[18px] text-[#5C6470] shrink-0 hidden sm:inline" />
                      <input
                        type="text"
                        value={trackOrderInput}
                        onChange={(e) => setTrackOrderInput(e.target.value)}
                        placeholder="Enter Order ID to track live (e.g. SSS-20261205-0001)"
                        className="flex-1 min-w-0 rounded-xl border border-[#E2E6EE] px-3 py-2 font-mono text-[12.5px] focus:border-[#0C831F] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-xl bg-[#0C831F] text-white text-[12.5px] font-bold shrink-0"
                      >
                        Track Order
                      </button>
                    </form>

                    {orders.length === 0 ? (
                      <div className="rounded-2xl bg-white border border-[#E2E6EE] p-10 text-center text-[#5C6470]">
                        No orders yet.{' '}
                        <Link to="/" className="text-[#0C831F] font-bold underline">
                          Browse groceries
                        </Link>
                      </div>
                    ) : (
                      orders.map((o) => {
                        const statusColor =
                          o.status === 'delivered'
                            ? 'bg-[#EAF7ED] text-[#0C831F]'
                            : o.status === 'cancelled'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-[#FEF7E0] text-[#9A6800]';
                        return (
                          <article
                            key={o.orderNumber}
                            className="rounded-2xl bg-white border border-[#E2E6EE] p-4 sm:p-5 flex flex-col gap-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFF2F7]">
                              <div>
                                <div className="font-mono text-[13.5px] font-bold text-[#0C831F]">
                                  {o.orderNumber}
                                </div>
                                <div className="text-[12px] text-[#5C6470]">
                                  {new Date(o.createdAt).toLocaleString()} · {o.paymentMethod} ({o.paymentStatus})
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${statusColor}`}>
                                  {o.status.replace(/_/g, ' ')}
                                </span>
                                <span className="text-[16px] font-extrabold text-[#14171A] tabular-nums">
                                  ₹{o.totalAmount}
                                </span>
                              </div>
                            </div>

                            <div className="text-[13px] text-[#313842] flex flex-col gap-1">
                              {o.items.map((it) => (
                                <div key={it.id} className="flex justify-between gap-2">
                                  <span>
                                    {it.productName} ({it.packSize}) × {it.quantity}
                                  </span>
                                  <span className="font-semibold tabular-nums">₹{it.lineTotal}</span>
                                </div>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 pt-2.5 border-t border-[#EFF2F7]">
                              <Link
                                to={`/track/${o.orderNumber}`}
                                className="px-3.5 py-1.5 rounded-xl border border-[#E2E6EE] hover:border-[#0C831F] text-[12.5px] font-bold text-[#14171A]"
                              >
                                Track 3D Live
                              </Link>
                              <Link
                                to={`/track/${o.orderNumber}?view=chat`}
                                className="px-3.5 py-1.5 rounded-xl border border-[#E2E6EE] hover:border-[#0C831F] text-[12.5px] font-bold text-[#14171A]"
                              >
                                Partner Chat
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleReorder(o)}
                                className="px-4 py-1.5 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-[12.5px] font-bold"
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

                {/* ADDRESS BOOK TAB (DHULE 424001/424002 ENFORCED) */}
                {tab === 'addresses' && (
                  <div className="rounded-2xl bg-white border border-[#E2E6EE] p-5 flex flex-col gap-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                    <div>
                      <h2 className="text-[17px] font-extrabold text-[#14171A]">Dhule Address Book</h2>
                      <p className="text-[12.5px] text-[#5C6470]">
                        Sudhir Super Shop operates exclusively in Dhule city PIN codes{' '}
                        <span className="font-bold text-[#14171A]">424001</span> and{' '}
                        <span className="font-bold text-[#14171A]">424002</span>.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2.5">
                      {addresses.map((a) => {
                        const serviceable = isServiceablePincode(a.pincode);
                        return (
                          <div
                            key={a.id}
                            className={`p-3.5 rounded-xl border flex items-start justify-between gap-3 ${
                              Number(a.is_default) === 1
                                ? 'border-[#0C831F] bg-[#EAF7ED]/60'
                                : 'border-[#E2E6EE] bg-[#F8FAFC]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[13.5px] font-extrabold text-[#14171A]">{a.label}</span>
                                {Number(a.is_default) === 1 && (
                                  <span className="px-2 py-0.5 rounded-full bg-[#0C831F] text-white text-[10px] font-bold">
                                    Default
                                  </span>
                                )}
                                <span className="px-2 py-0.5 rounded-full bg-white border border-[#E2E6EE] text-[11px] font-mono font-bold text-[#313842]">
                                  {a.pincode}
                                </span>
                              </div>
                              <p className="text-[12.5px] text-[#5C6470] mt-1">{a.full_address}</p>
                              {!serviceable && (
                                <p className="text-[11.5px] font-bold text-red-600 mt-1">
                                  {DHULE_RESTRICTION_MESSAGE}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => deleteAddress(a.id)}
                              className="p-1.5 rounded-lg text-[#7D8694] hover:text-red-600 hover:bg-red-50"
                              aria-label="Delete address"
                            >
                              <Icon name="delete" className="text-[18px]" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    <form
                      onSubmit={handleAddAddress}
                      className="pt-4 border-t border-[#EFF2F7] flex flex-col gap-3"
                    >
                      <h3 className="text-[14px] font-extrabold text-[#14171A]">Add New Dhule Address</h3>
                      {addrError && (
                        <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-[12px] font-semibold text-red-700">
                          {addrError}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input
                          type="text"
                          value={newLabel}
                          onChange={(e) => setNewLabel(e.target.value)}
                          placeholder="Label (Home, Office)"
                          className="rounded-xl border border-[#E2E6EE] px-3 py-2 text-[13px] focus:border-[#0C831F] focus:outline-none"
                        />
                        <input
                          type="text"
                          value={newPin}
                          onChange={(e) => setNewPin(e.target.value)}
                          placeholder="PIN (424001 or 424002)"
                          maxLength={6}
                          className="rounded-xl border border-[#E2E6EE] px-3 py-2 font-mono text-[13px] focus:border-[#0C831F] focus:outline-none"
                        />
                        <label className="flex items-center gap-2 text-[12.5px] font-semibold text-[#313842] px-1">
                          <input
                            type="checkbox"
                            checked={newDefault}
                            onChange={(e) => setNewDefault(e.target.checked)}
                            className="accent-[#0C831F]"
                          />
                          Set as default
                        </label>
                      </div>
                      <input
                        type="text"
                        value={newAddr}
                        onChange={(e) => setNewAddr(e.target.value)}
                        placeholder="Flat / Street / Landmark in Dhule"
                        className="rounded-xl border border-[#E2E6EE] px-3 py-2 text-[13px] focus:border-[#0C831F] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={savingAddr}
                        className="self-start px-5 py-2 rounded-xl bg-[#0C831F] hover:bg-[#096b19] text-white text-[13px] font-bold disabled:opacity-50"
                      >
                        {savingAddr ? 'Saving...' : 'Save Address'}
                      </button>
                    </form>
                  </div>
                )}

                {/* SAVED FOR LATER / WISHLIST TAB */}
                {tab === 'wishlist' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {wishlistProducts.length === 0 ? (
                      <div className="sm:col-span-2 rounded-2xl bg-white border border-[#E2E6EE] p-10 text-center text-[#5C6470]">
                        No saved items in your wishlist yet.
                      </div>
                    ) : (
                      wishlistProducts.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-2xl bg-white border border-[#E2E6EE] p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              className="w-14 h-14 rounded-xl bg-[#F8F9FA] object-contain p-1 shrink-0 border border-[#EFF2F7]"
                            />
                            <div className="min-w-0">
                              <h3 className="text-[13.5px] font-bold text-[#14171A] truncate">{p.name}</h3>
                              <p className="text-[12px] text-[#5C6470]">
                                {p.packSize} · <span className="font-bold text-[#14171A]">₹{p.sellingPrice}</span>
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {p.isAvailable && (
                              <button
                                type="button"
                                onClick={() => addToCart(p.id, 1)}
                                className="px-3.5 py-1.5 rounded-xl bg-[#0C831F] text-white text-[12px] font-bold"
                              >
                                ADD
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleWishlist(p.id)}
                              className="p-2 rounded-xl border border-[#E2E6EE] text-[#5C6470] hover:text-red-600"
                              aria-label="Remove"
                            >
                              <Icon name="delete" className="text-[17px]" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* RETURNS TAB */}
                {tab === 'returns' && (
                  <div className="flex flex-col gap-3.5">
                    {returns.length === 0 ? (
                      <div className="rounded-2xl bg-white border border-[#E2E6EE] p-10 text-center text-[#5C6470]">
                        No return requests yet. Report an item issue from any delivered order&apos;s tracking page.
                      </div>
                    ) : (
                      returns.map((rr) => (
                        <article
                          key={rr.requestNumber}
                          className="rounded-2xl bg-white border border-[#E2E6EE] p-4 sm:p-5 flex flex-col gap-3.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[13px] font-bold text-[#0C831F]">
                                  {rr.requestNumber}
                                </span>
                                <span className="font-mono text-[12px] text-[#5C6470]">
                                  Order #{rr.orderNumber}
                                </span>
                              </div>
                              <h3 className="text-[15px] font-bold text-[#14171A] mt-0.5">
                                {rr.productName} ({rr.packSize})
                              </h3>
                              <p className="text-[13px] text-[#5C6470]">
                                <strong className="capitalize text-[#14171A]">
                                  {rr.issueType.replace(/_/g, ' ')}:
                                </strong>{' '}
                                {rr.description}
                              </p>
                            </div>
                            <span className="px-2.5 py-1 rounded-full bg-[#F4F6FB] text-[#313842] text-[11px] font-bold uppercase">
                              {rr.status.replace(/_/g, ' ')}
                            </span>
                          </div>

                          <ReturnProgressTracker returnRequest={rr} />

                          {rr.stage === 2 && rr.status === 'awaiting_customer_confirmation' && (
                            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                              <span className="text-[13px] font-bold text-amber-950">
                                Stage 2: Select your preferred resolution
                              </span>
                              <div className="flex gap-2">
                                {rr.isRefundable && (
                                  <button
                                    type="button"
                                    onClick={() => handleCustomerStage2(rr.requestNumber, 'refund')}
                                    className="px-3.5 py-1.5 rounded-xl bg-[#0C831F] text-white text-[12.5px] font-bold"
                                  >
                                    Confirm Refund
                                  </button>
                                )}
                                {rr.isExchangeable && (
                                  <button
                                    type="button"
                                    onClick={() => handleCustomerStage2(rr.requestNumber, 'exchange')}
                                    className="px-3.5 py-1.5 rounded-xl border border-[#0C831F] bg-white text-[#0C831F] text-[12.5px] font-bold"
                                  >
                                    Confirm Exchange
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          {rr.resolutionType && (
                            <p className="text-[12.5px] font-bold text-[#0C831F]">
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
            </div>
          </main>

          {/* Edit Profile Modal */}
          {editModal && (
            <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveProfile}
                className="bg-white rounded-2xl max-w-md w-full p-5 border border-[#E2E6EE] shadow-xl flex flex-col gap-3.5"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-[16px] font-extrabold text-[#14171A]">Edit Profile &amp; UPI</h3>
                  <button type="button" onClick={() => setEditModal(false)}>
                    <Icon name="close" className="text-[20px] text-[#5C6470]" />
                  </button>
                </div>

                <div>
                  <label className="block text-[12px] font-bold text-[#313842] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E6EE] px-3 py-2 text-[13.5px] focus:border-[#0C831F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-bold text-[#313842] mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    required
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-xl border border-[#E2E6EE] px-3 py-2 text-[13.5px] focus:border-[#0C831F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-bold text-[#313842] mb-1">
                    Default UPI Handle (optional)
                  </label>
                  <input
                    type="text"
                    value={editUpi}
                    onChange={(e) => setEditUpi(e.target.value)}
                    placeholder="e.g. name@upi"
                    className="w-full rounded-xl border border-[#E2E6EE] px-3 py-2 text-[13.5px] focus:border-[#0C831F] focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditModal(false)}
                    className="px-4 py-2 rounded-xl border border-[#E2E6EE] text-[13px] font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="px-4 py-2 rounded-xl bg-[#0C831F] text-white text-[13px] font-bold disabled:opacity-50"
                  >
                    {savingProfile ? 'Saving...' : 'Save Changes'}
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
