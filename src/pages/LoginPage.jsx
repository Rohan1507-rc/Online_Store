import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Icon } from '../components/Icon.jsx';

const ROLE_HOME = {
  customer: '/',
  order_viewer: '/dashboard/viewer',
  inventory_manager: '/dashboard/inventory',
  price_policy_manager: '/dashboard/pricing',
  customer_support: '/dashboard/support',
  owner_admin: '/dashboard/owner',
};

const DEMO_ACCOUNTS = [
  {
    role: 'Customer',
    email: 'customer@sudhirshop.in',
    desc: 'Browse groceries, wishlist, cart, price confirmation, track orders & returns',
    icon: 'shopping_bag',
  },
  {
    role: 'Order Viewer (Read-Only)',
    email: 'viewer@sudhirshop.in',
    desc: 'Inspect all orders, search by SSS ID & filter — strictly read-only',
    icon: 'visibility',
  },
  {
    role: 'Inventory Manager',
    email: 'inventory@sudhirshop.in',
    desc: 'Products, stock quantities, expiry dates, damaged/expired logs & categories',
    icon: 'inventory_2',
  },
  {
    role: 'Price & Policy Manager',
    email: 'pricing@sudhirshop.in',
    desc: 'Daily/bulk price updates, scheduled future prices, history & return policies',
    icon: 'sell',
  },
  {
    role: 'Customer Support',
    email: 'support@sudhirshop.in',
    desc: 'Complaints & 3-stage return verification, confirmation & refund/exchange',
    icon: 'support_agent',
  },
  {
    role: 'Owner / Admin',
    email: 'admin@sudhirshop.in',
    desc: 'Full business analytics, role permissions, delivery dispatch, reports & audit logs',
    icon: 'admin_panel_settings',
  },
];

export function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('customer@sudhirshop.in');
  const [password, setPassword] = useState('Sudhir@123');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('560038');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      let loggedUser;
      if (mode === 'login') {
        loggedUser = await login(email, password);
      } else {
        loggedUser = await register({ name, email, phone, password, address, pincode });
      }
      navigate(ROLE_HOME[loggedUser.role] || '/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = async (demoEmail) => {
    setError('');
    setBusy(true);
    try {
      const loggedUser = await login(demoEmail, 'Sudhir@123');
      navigate(ROLE_HOME[loggedUser.role] || '/');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-light-background flex flex-col">
      <header className="bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-gutter-md lg:px-gutter-lg h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/assets/logo.png"
              alt="Sudhir Super Shop"
              className="w-10 h-10 rounded-full object-cover border border-light-outline-variant"
            />
            <div>
              <span className="font-headline text-title-lg text-light-on-surface block leading-tight">
                Sudhir Super Shop
              </span>
              <span className="font-label text-label-sm text-brand-green">
                10-Minute Grocery & Store Platform
              </span>
            </div>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant hover:border-brand-green font-label text-label-md"
          >
            <Icon name="arrow_back" className="text-[16px]" />
            <span>Back to Catalog</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-gutter-md py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Auth Card */}
        <section className="lg:col-span-5 rounded-lg bg-light-surface border border-light-outline-variant p-6 shadow-sm">
          <div className="flex gap-2 p-1 rounded-md bg-light-surface-container mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 rounded font-label text-label-lg transition-colors ${
                mode === 'login' ? 'bg-brand-green text-white' : 'text-light-on-surface-variant'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
                setEmail('');
                setPassword('');
              }}
              className={`flex-1 py-2 rounded font-label text-label-lg transition-colors ${
                mode === 'register' ? 'bg-brand-green text-white' : 'text-light-on-surface-variant'
              }`}
            >
              New Customer
            </button>
          </div>

          <h1 className="font-headline text-headline-md text-light-on-surface mb-1">
            {mode === 'login' ? 'Sign in to your account' : 'Create a Customer account'}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant mb-4">
            {mode === 'login'
              ? 'Access your storefront or role-based management dashboard.'
              : 'Get fresh groceries delivered to your doorstep in 10 minutes.'}
          </p>

          {error && (
            <div className="mb-4 p-3 rounded border border-light-error bg-light-error-container text-light-on-error-container font-body text-body-md">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block font-label text-label-md text-light-on-surface mb-1">
                    Full Name
                  </label>
                  <input
                    required
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Priya Deshmukh"
                    className="w-full rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md focus:border-brand-green focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-label text-label-md text-light-on-surface mb-1">
                    Mobile Number
                  </label>
                  <input
                    required
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98450 00000"
                    className="w-full rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md focus:border-brand-green focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block font-label text-label-md text-light-on-surface mb-1">
                Email Address
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@sudhirshop.in"
                className="w-full rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md focus:border-brand-green focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-label text-label-md text-light-on-surface mb-1">
                Password
              </label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md focus:border-brand-green focus:outline-none"
              />
            </div>

            {mode === 'register' && (
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block font-label text-label-md text-light-on-surface mb-1">
                    Delivery Address
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Flat / Street / Area"
                    className="w-full rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md focus:border-brand-green focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-label text-label-md text-light-on-surface mb-1">
                    Pincode
                  </label>
                  <input
                    type="text"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    className="w-full rounded-md border border-light-outline-variant px-3 py-2 font-body text-body-md focus:border-brand-green focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-2 w-full py-2.5 rounded-md bg-brand-green text-on-brand-green hover:bg-light-primary font-label text-label-lg transition-colors disabled:opacity-60"
            >
              {busy ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          </form>
        </section>

        {/* 6 Role Quick Access Cards */}
        <section className="lg:col-span-7 flex flex-col gap-4">
          <div className="rounded-md bg-brand-yellow-soft border border-brand-yellow p-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-headline-md text-on-brand-yellow-soft">
                Six Role-Based Dashboards (Quick Sign-In)
              </h2>
              <p className="font-body text-body-md text-on-brand-yellow-soft">
                All demo accounts use password <code className="font-mono font-bold">Sudhir@123</code> and authenticate via the central database.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                disabled={busy}
                onClick={() => quickLogin(acc.email)}
                className="text-left rounded-md bg-light-surface border border-light-outline-variant hover:border-brand-green p-4 flex items-start gap-3 transition-colors group"
              >
                <span className="w-10 h-10 rounded-md bg-brand-green-soft text-brand-green group-hover:bg-brand-green group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                  <Icon name={acc.icon} className="text-[22px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-title text-title-md text-light-on-surface">{acc.role}</div>
                  <div className="font-mono text-[12px] text-brand-green truncate">{acc.email}</div>
                  <p className="font-body text-label-md text-light-on-surface-variant mt-1">
                    {acc.desc}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
