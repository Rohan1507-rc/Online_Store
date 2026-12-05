import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { Icon } from './Icon.jsx';
import { CartDrawer } from './CartDrawer.jsx';
import { AnimatedSearchBar } from './AnimatedSearchBar.jsx';
import { getStaffHome } from '../utils/roleRouting.js';

export function CustomerSectionNav({ onOpenCart, showSearchNotice = false }) {
  const { user, unreadCount } = useAuth();
  const { cart } = useShop();
  const location = useLocation();
  const path = location.pathname;
  const staffLink = getStaffHome(user);

  const navItems = [
    { to: '/', label: 'Shop', icon: 'storefront', active: path === '/' },
    { to: '/track', label: 'Orders & Tracking', icon: 'local_shipping', active: path.startsWith('/track') },
    {
      to: '/notifications',
      label: 'Notifications',
      icon: 'notifications',
      active: path.startsWith('/notifications'),
      badge: unreadCount,
    },
    {
      to: user ? '/account' : '/login',
      label: user ? 'My Account' : 'Sign In',
      icon: 'person',
      active: path.startsWith('/account') || path === '/login',
    },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white border border-neutral-200 rounded-lg px-3 py-2">
      <nav aria-label="Customer sections" className="hidden lg:flex items-center gap-1.5">
        {navItems.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[13px] font-medium transition-colors ${
              item.active
                ? 'bg-green-50 text-brand-green font-semibold border border-brand-green/25'
                : 'text-neutral-700 hover:bg-neutral-100 border border-transparent'
            }`}
          >
            <Icon name={item.icon} filled={item.active} className="text-[16px]" />
            <span>{item.label}</span>
            {item.badge > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-light-error text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {item.badge > 9 ? '9+' : item.badge}
              </span>
            )}
          </Link>
        ))}

        {staffLink && (
          <Link
            to={staffLink.path}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-neutral-900 text-white hover:bg-neutral-800 text-[12.5px] font-semibold transition-colors ml-1"
          >
            <Icon name="dashboard" className="text-[15px]" />
            <span>{staffLink.label}</span>
          </Link>
        )}
      </nav>

      <div className="flex items-center justify-between lg:justify-end gap-2.5 w-full lg:w-auto">
        {showSearchNotice && (
          <div className="inline-flex items-center gap-1.5 text-[12px] text-neutral-600">
            <Icon name="location_on" filled className="text-[15px] text-brand-green shrink-0" />
            <span>
              Delivering in <strong className="text-neutral-900">Dhule</strong> (424001 &amp; 424002)
            </span>
          </div>
        )}

        <div className="flex items-center gap-2 ml-auto">
          {staffLink && (
            <Link
              to={staffLink.path}
              className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-neutral-900 text-white text-[12px] font-semibold"
            >
              <Icon name="dashboard" className="text-[14px]" />
              <span>Dashboard</span>
            </Link>
          )}
          {onOpenCart && (
            <button
              type="button"
              onClick={onOpenCart}
              className="hidden lg:inline-flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-semibold transition-colors"
            >
              <Icon name="shopping_cart" className="text-[16px]" />
              <span className="tabular-nums">
                {cart.totalItems > 0 ? `${cart.totalItems} items · ₹${cart.subtotal}` : 'My Cart'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function CustomerNavbar({ children, showStickySearch = false }) {
  const { user, unreadCount } = useAuth();
  const { cart } = useShop();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  const location = useLocation();
  const path = location.pathname;
  const staffLink = getStaffHome(user);

  const navContainerRef = useRef(null);
  const triggerBtnRef = useRef(null);
  const menuItemsRef = useRef([]);

  // Track scroll position for subtle separation shadow on sticky header
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 8);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close logo dropdown automatically when navigating
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname, location.search]);

  // Close logo dropdown on click outside or Escape key
  useEffect(() => {
    if (!menuOpen) return undefined;

    const handlePointerDown = (e) => {
      if (navContainerRef.current && !navContainerRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        triggerBtnRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const logoMenuItems = [
    {
      to: '/',
      label: 'Shop',
      subtitle: 'Browse groceries & deals',
      icon: 'storefront',
      active: path === '/',
    },
    {
      to: user ? '/account?tab=orders' : '/login',
      label: 'My Orders',
      subtitle: 'View order history & reorder',
      icon: 'receipt_long',
      active: path === '/account' && location.search.includes('tab=orders'),
    },
    {
      to: '/track',
      label: 'Track Order',
      subtitle: 'Live 3D delivery & rider chat',
      icon: 'local_shipping',
      active: path.startsWith('/track'),
    },
    {
      to: user ? '/account' : '/login',
      label: user ? 'My Account' : 'My Account (Sign In)',
      subtitle: user ? `${user.name} · Wallet ₹${user.walletBalance}` : 'Profile, addresses & wallet',
      icon: 'person',
      active: path === '/account' && !location.search.includes('tab=orders'),
    },
  ];

  const handleTriggerKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!menuOpen) {
        setMenuOpen(true);
        requestAnimationFrame(() => menuItemsRef.current[0]?.focus());
      } else {
        menuItemsRef.current[0]?.focus();
      }
    }
  };

  const handleMenuItemKeyDown = (e, idx) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = (idx + 1) % logoMenuItems.length;
      menuItemsRef.current[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = (idx - 1 + logoMenuItems.length) % logoMenuItems.length;
      menuItemsRef.current[prev]?.focus();
    }
  };

  return (
    <>
      {/* Unified Sticky Brand Header + Optional Full-Width Sticky Search Bar */}
      <header
        className={`sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b transition-shadow duration-200 ${
          scrolled
            ? 'border-neutral-200 shadow-[0_6px_22px_-6px_rgba(15,23,42,0.12)]'
            : 'border-neutral-200/80 shadow-none'
        }`}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* LEFT: Clickable Sudhir Super Shop Logo Navigation */}
          <div ref={navContainerRef} className="relative flex items-center min-w-0">
            <button
              ref={triggerBtnRef}
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              onKeyDown={handleTriggerKeyDown}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-controls="brand-nav-menu"
              className={`group inline-flex items-center gap-2 sm:gap-2.5 pr-2 sm:pr-2.5 pl-1 py-1 rounded-xl border transition-all min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green ${
                menuOpen
                  ? 'border-brand-green/40 bg-green-50/70'
                  : 'border-transparent hover:border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              <img
                src="/assets/logo.png"
                alt="Sudhir Super Shop"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border border-neutral-200 shrink-0"
              />
              <span className="font-headline text-[16px] sm:text-[20px] tracking-tight text-neutral-900 truncate">
                Sudhir Super Shop
              </span>
              <span
                className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  menuOpen
                    ? 'bg-brand-green text-white'
                    : 'bg-neutral-100 text-neutral-600 group-hover:bg-green-100 group-hover:text-brand-green'
                }`}
              >
                <Icon
                  name="expand_more"
                  className={`text-[16px] transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`}
                />
              </span>
            </button>

            {menuOpen && (
              <nav
                id="brand-nav-menu"
                role="menu"
                aria-label="Sudhir Super Shop navigation"
                className="nav-dropdown-enter absolute left-0 top-[calc(100%+8px)] w-[min(19.5rem,calc(100vw-24px))] rounded-2xl bg-white border border-neutral-200 shadow-[0_18px_40px_-10px_rgba(15,23,42,0.18)] p-2 z-50"
              >
                <div className="px-3 py-2 mb-1 rounded-xl bg-[#F6F7F5] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-neutral-700">
                    <Icon name="location_on" filled className="text-[14px] text-brand-green shrink-0" />
                    <span>Dhule Delivery · 424001 &amp; 424002</span>
                  </div>
                </div>

                <ul className="flex flex-col gap-0.5">
                  {logoMenuItems.map((item, idx) => (
                    <li key={item.label} role="none">
                      <Link
                        ref={(el) => {
                          menuItemsRef.current[idx] = el;
                        }}
                        to={item.to}
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        onKeyDown={(e) => handleMenuItemKeyDown(e, idx)}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green ${
                          item.active
                            ? 'bg-green-50 text-brand-green'
                            : 'text-neutral-800 hover:bg-neutral-50'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            item.active
                              ? 'bg-brand-green text-white'
                              : 'bg-neutral-100 text-neutral-700'
                          }`}
                        >
                          <Icon name={item.icon} filled={item.active} className="text-[18px]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13.5px] font-bold leading-tight">
                            {item.label}
                          </span>
                          <span className="block text-[11.5px] text-neutral-500 truncate mt-0.5">
                            {item.subtitle}
                          </span>
                        </span>
                        <Icon name="chevron_right" className="text-[16px] text-neutral-400 shrink-0" />
                      </Link>
                    </li>
                  ))}
                </ul>

                {(staffLink || unreadCount > 0) && (
                  <div className="mt-1.5 pt-1.5 border-t border-neutral-100 flex flex-col gap-0.5">
                    {unreadCount > 0 && (
                      <Link
                        to="/notifications"
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between px-3 py-2 rounded-xl text-[12.5px] font-semibold text-neutral-700 hover:bg-neutral-50"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon name="notifications" className="text-[16px] text-brand-green" />
                          <span>Notifications</span>
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-light-error text-white text-[10.5px] font-bold tabular-nums">
                          {unreadCount}
                        </span>
                      </Link>
                    )}
                    {staffLink && (
                      <Link
                        to={staffLink.path}
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center justify-between px-3 py-2 rounded-xl bg-neutral-900 text-white hover:bg-neutral-800 text-[12.5px] font-semibold"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon name="dashboard" className="text-[16px]" />
                          <span>{staffLink.label}</span>
                        </span>
                        <Icon name="chevron_right" className="text-[15px]" />
                      </Link>
                    )}
                  </div>
                )}
              </nav>
            )}
          </div>

          {/* RIGHT: Top-Right Shopping Cart Button with Live Item Count Badge & Total */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={`Open shopping cart with ${cart.totalItems} item${cart.totalItems === 1 ? '' : 's'}`}
              className={`relative inline-flex items-center gap-2 px-3 sm:px-4 h-10 sm:h-11 rounded-xl font-bold text-[13px] transition-all shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-green ${
                cart.totalItems > 0
                  ? 'bg-brand-green hover:bg-light-primary text-white shadow-sm'
                  : 'bg-[#F4F6F4] hover:bg-green-50 text-neutral-900 border border-neutral-200 hover:border-brand-green/40'
              }`}
            >
              <Icon name="shopping_cart" className="text-[18px] shrink-0" />
              <span className="hidden sm:inline">My Cart</span>
              {cart.totalItems > 0 && (
                <span className="hidden sm:inline tabular-nums font-extrabold">
                  · ₹{cart.subtotal}
                </span>
              )}
              <span
                aria-label={`${cart.totalItems} items in cart`}
                className={`min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-extrabold flex items-center justify-center tabular-nums transition-transform ${
                  cart.totalItems > 0
                    ? 'bg-brand-yellow text-neutral-900'
                    : 'bg-neutral-200 text-neutral-700'
                }`}
              >
                {cart.totalItems}
              </span>
            </button>
          </div>
        </div>

        {/* Sticky Full-Width Search Bar Row directly below Header (Homepage) */}
        {showStickySearch && (
          <div className="border-t border-neutral-100 bg-white/95">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 flex items-center gap-3">
              <AnimatedSearchBar className="flex-1 shadow-none border-neutral-200/90 bg-[#F8F9F8] focus-within:bg-white" />
              <div className="hidden md:inline-flex items-center gap-1.5 px-3 h-11 rounded-lg bg-[#F6F7F5] border border-neutral-200/80 text-[12px] text-neutral-700 shrink-0">
                <Icon name="location_on" filled className="text-[15px] text-brand-green shrink-0" />
                <span>
                  <strong className="text-neutral-900">Dhule</strong> (424001 &amp; 424002)
                </span>
              </div>
            </div>
          </div>
        )}
      </header>

      {typeof children === 'function' ? children({ openCart: () => setDrawerOpen(true) }) : children}

      {/* Mobile Floating Cart Pill + Bottom Navigation Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-neutral-200">
        {cart.totalItems > 0 && path !== '/checkout' && (
          <div className="px-3 pt-2 pb-1 bg-white">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="w-full rounded-lg bg-brand-green text-white px-3.5 py-2.5 flex items-center justify-between text-[13px] font-semibold"
            >
              <span className="inline-flex items-center gap-2 tabular-nums">
                <Icon name="shopping_bag" className="text-[18px]" />
                {cart.totalItems} item{cart.totalItems > 1 ? 's' : ''} · ₹{cart.subtotal}
              </span>
              <span className="inline-flex items-center gap-1">
                View Cart
                <Icon name="chevron_right" className="text-[17px]" />
              </span>
            </button>
          </div>
        )}

        <nav
          aria-label="Mobile bottom navigation"
          className="grid grid-cols-5 h-14 text-[10.5px] font-medium text-neutral-600"
        >
          <Link
            to="/"
            className={`flex flex-col items-center justify-center gap-0.5 ${
              path === '/' ? 'text-brand-green font-semibold' : ''
            }`}
          >
            <Icon name="storefront" filled={path === '/'} className="text-[19px]" />
            <span>Shop</span>
          </Link>
          <Link
            to="/track"
            className={`flex flex-col items-center justify-center gap-0.5 ${
              path.startsWith('/track') ? 'text-brand-green font-semibold' : ''
            }`}
          >
            <Icon name="local_shipping" filled={path.startsWith('/track')} className="text-[19px]" />
            <span>Orders</span>
          </Link>
          <Link
            to="/notifications"
            className={`relative flex flex-col items-center justify-center gap-0.5 ${
              path.startsWith('/notifications') ? 'text-brand-green font-semibold' : ''
            }`}
          >
            <span className="relative">
              <Icon name="notifications" filled={path.startsWith('/notifications')} className="text-[19px]" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-light-error" />
              )}
            </span>
            <span>Alerts</span>
          </Link>
          <Link
            to={user ? '/account' : '/login'}
            className={`flex flex-col items-center justify-center gap-0.5 ${
              path === '/account' || path === '/login' ? 'text-brand-green font-semibold' : ''
            }`}
          >
            <Icon name="person" filled={path === '/account'} className="text-[19px]" />
            <span>{user ? 'Account' : 'Sign In'}</span>
          </Link>
          <Link
            to="/checkout"
            className={`flex flex-col items-center justify-center gap-0.5 ${
              path === '/checkout' ? 'text-brand-green font-semibold' : ''
            }`}
          >
            <Icon name="shopping_cart" filled={path === '/checkout'} className="text-[19px]" />
            <span>Cart{cart.totalItems > 0 ? ` (${cart.totalItems})` : ''}</span>
          </Link>
        </nav>
      </div>

      <CartDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </>
  );
}
