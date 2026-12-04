import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { Icon } from './Icon.jsx';
import { NotificationBell } from './NotificationBell.jsx';

const STAFF_DASHBOARD_MAP = {
  order_viewer: { label: 'Order Viewer', path: '/dashboard/viewer' },
  inventory_manager: { label: 'Inventory', path: '/dashboard/inventory' },
  price_policy_manager: { label: 'Price & Policy', path: '/dashboard/pricing' },
  customer_support: { label: 'Support', path: '/dashboard/support' },
  owner_admin: { label: 'Owner Admin', path: '/dashboard/owner' },
};

export function CustomerNavbar({ showSearch = true }) {
  const { user, addresses, logout } = useAuth();
  const { cart, searchQuery, setSearchQuery } = useShop();
  const navigate = useNavigate();

  const defaultAddr = addresses.find((a) => Number(a.is_default) === 1) || addresses[0];
  const staffLink = user ? STAFF_DASHBOARD_MAP[user.role] : null;

  return (
    <>
      <header className="sticky top-0 z-40 bg-light-surface border-b border-light-outline-variant shadow-sm">
        <div className="max-w-7xl mx-auto px-gutter-md lg:px-gutter-lg py-3 lg:h-20 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3 lg:gap-gutter-lg">
          {/* Brand & Delivery Location */}
          <div className="flex items-center gap-3 lg:gap-gutter-lg shrink-0">
            <Link to="/" className="flex items-center gap-2.5">
              <img
                src="/assets/logo.png"
                alt="Sudhir Super Shop logo"
                className="w-10 h-10 lg:w-11 lg:h-11 rounded-full object-cover border border-light-outline-variant"
              />
              <div className="flex flex-col">
                <span className="font-headline text-title-md lg:text-title-lg text-light-on-surface leading-tight">
                  Sudhir Super Shop
                </span>
                <span className="inline-flex items-center gap-1 font-label text-label-sm text-brand-green">
                  <Icon name="bolt" filled className="text-[14px]" />
                  <span>Delivery in 10 mins</span>
                </span>
              </div>
            </Link>

            <div className="hidden md:block h-8 w-px bg-light-outline-variant" />

            <Link
              to={user ? '/account' : '/login'}
              className="hidden md:flex items-center gap-2 text-left hover:bg-light-surface-container-low px-2.5 py-1.5 rounded transition-colors duration-state-change"
            >
              <Icon name="location_on" filled className="text-[20px] text-brand-green" />
              <div className="flex flex-col max-w-[200px]">
                <span className="font-label text-label-md text-light-on-surface truncate">
                  {defaultAddr ? defaultAddr.label : 'Home — Indiranagar'}
                </span>
                <span className="font-body text-label-sm text-light-on-surface-variant truncate">
                  {defaultAddr ? defaultAddr.full_address : 'Bengaluru 560038'}
                </span>
              </div>
              <Icon name="expand_more" className="text-[18px] text-light-on-surface-variant" />
            </Link>
          </div>

          {/* Searchbar */}
          {showSearch && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                navigate('/');
              }}
              role="search"
              className="order-3 lg:order-2 w-full lg:flex-1 lg:max-w-xl flex items-center rounded-md bg-light-surface-container-low border border-light-outline-variant px-3.5 py-2 gap-2.5 focus-within:border-brand-green focus-within:bg-light-surface transition-colors duration-state-change"
            >
              <Icon name="search" className="text-[20px] text-light-on-surface-variant" />
              <input
                type="search"
                aria-label="Search groceries"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search 'amul milk', 'atta', 'cooking oil', 'mangoes'..."
                className="w-full bg-transparent border-none p-0 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none"
              />
            </form>
          )}

          {/* Global Actions */}
          <nav aria-label="Primary actions" className="order-2 lg:order-3 flex items-center gap-2 lg:gap-3 shrink-0">
            {staffLink && (
              <Link
                to={staffLink.path}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-brand-green-soft text-on-brand-green-soft hover:bg-brand-green hover:text-white font-label text-label-md transition-colors"
              >
                <Icon name="dashboard" className="text-[18px]" />
                <span className="hidden sm:inline">{staffLink.label}</span>
              </Link>
            )}

            <Link
              to="/track"
              className="inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-2 rounded bg-brand-yellow-soft text-on-brand-yellow-soft hover:bg-brand-yellow transition-colors duration-state-change"
            >
              <span className="w-2 h-2 rounded-full bg-brand-green" />
              <span className="font-label text-label-md">Track Order</span>
            </Link>

            <NotificationBell />

            {user ? (
              <div className="flex items-center gap-1">
                <Link
                  to="/account"
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded hover:bg-light-surface-container text-light-on-surface transition-colors"
                >
                  <Icon name="person" className="text-[20px]" />
                  <span className="hidden sm:inline font-label text-label-lg">
                    {user.name.split(' ')[0]}
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('/login');
                  }}
                  title="Sign Out"
                  className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded hover:bg-light-surface-container text-light-on-surface-variant"
                >
                  <Icon name="logout" className="text-[19px]" />
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-brand-green text-brand-green hover:bg-brand-green hover:text-white font-label text-label-lg transition-colors"
              >
                <Icon name="login" className="text-[18px]" />
                <span>Sign In</span>
              </Link>
            )}

            <Link
              to="/checkout"
              className="hidden lg:inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-brand-green text-on-brand-green hover:bg-light-primary transition-colors duration-state-change"
            >
              <Icon name="shopping_cart" className="text-[18px]" />
              <span className="font-label text-label-lg tabular-nums">
                {cart.totalItems > 0 ? `${cart.totalItems} items · ₹${cart.subtotal}` : 'Cart Empty'}
              </span>
            </Link>
          </nav>
        </div>
      </header>

      {/* Mobile Sticky Bottom Cart Bar (preserved from Stitch mobile prototype) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 p-3 bg-light-surface border-t border-light-outline-variant shadow-md">
        <Link
          to="/checkout"
          className="w-full rounded-md bg-brand-green text-on-brand-green px-4 py-3 flex items-center justify-between"
        >
          <div className="flex items-center gap-2">
            <Icon name="shopping_bag" className="text-[20px]" />
            <span className="font-label text-label-lg tabular-nums">
              {cart.totalItems > 0 ? `${cart.totalItems} items · ₹${cart.subtotal}` : 'Cart Empty'}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 font-label text-label-lg">
            <span>View Cart</span>
            <Icon name="arrow_right_alt" className="text-[18px]" />
          </span>
        </Link>
      </div>
    </>
  );
}
