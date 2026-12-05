import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Icon } from './Icon.jsx';
import { NotificationBell } from './NotificationBell.jsx';

export function StaffShell({
  title,
  subtitle,
  navItems = [],
  activeTab,
  onTabChange,
  headerActions = null,
  hideStoreLink = false,
  variant = 'sidebar', // 'sidebar' | 'topbar'
  children,
}) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  // Top-navigation operational layout (used by Order Viewer / Pricing so not all dashboards look identical!)
  if (variant === 'topbar') {
    return (
      <div className="min-h-screen bg-[#F6F7F5] text-neutral-900 flex flex-col">
        <header className="sticky top-0 z-30 bg-white border-b border-neutral-200">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Link to="/" className="flex items-center gap-2 shrink-0">
                <img
                  src="/assets/logo.png"
                  alt="Sudhir Super Shop"
                  className="w-8 h-8 rounded-md object-cover border border-neutral-200"
                />
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="font-title text-[15px] sm:text-[16px] font-semibold text-neutral-900 truncate">
                    {title}
                  </h1>
                  <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-neutral-100 border border-neutral-200 text-[11px] font-medium text-neutral-700 shrink-0">
                    {user?.roleLabel}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {headerActions}
              <NotificationBell />
              {!hideStoreLink && (
                <Link
                  to="/"
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-neutral-200 hover:border-brand-green text-[12px] font-medium text-neutral-700"
                >
                  <Icon name="storefront" className="text-[15px] text-brand-green" />
                  Store
                </Link>
              )}
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/login');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-neutral-100 hover:bg-neutral-200 text-[12px] font-medium text-neutral-800"
              >
                <Icon name="logout" className="text-[15px]" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>

          <div className="border-t border-neutral-100 bg-neutral-50/70">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 flex items-center justify-between gap-4 overflow-x-auto no-scrollbar">
              <nav className="flex items-center gap-1" aria-label="Workspace tabs">
                {navItems.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onTabChange(item.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-[13px] font-medium border-b-2 whitespace-nowrap transition-colors ${
                        active
                          ? 'border-brand-green text-brand-green font-semibold'
                          : 'border-transparent text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      <Icon name={item.icon} className="text-[17px]" />
                      <span>{item.label}</span>
                      {item.badge > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-semibold tabular-nums">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
              {subtitle && (
                <span className="hidden lg:inline text-[12px] text-neutral-500 whitespace-nowrap">
                  {subtitle}
                </span>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6">{children}</main>
      </div>
    );
  }

  // Crisp left-rail operational console (with collapsible mobile drawer)
  return (
    <div className="min-h-screen bg-[#F6F7F5] text-neutral-900 flex flex-col lg:flex-row">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`${
          mobileOpen ? 'fixed inset-y-0 left-0 z-50 flex w-64' : 'hidden'
        } lg:static lg:flex lg:w-60 lg:shrink-0 flex-col bg-white border-r border-neutral-200`}
      >
        <div className="h-14 px-4 border-b border-neutral-200 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 min-w-0">
            <img
              src="/assets/logo.png"
              alt="Sudhir Super Shop"
              className="w-8 h-8 rounded-md object-cover border border-neutral-200 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-headline text-[14px] text-neutral-900 truncate leading-tight">
                Sudhir Super Shop
              </div>
              <span className="text-[11px] font-medium text-brand-green block truncate">
                {user?.roleLabel}
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 rounded hover:bg-neutral-100"
            aria-label="Close navigation"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        <nav className="flex-1 p-2.5 flex flex-col gap-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onTabChange(item.id);
                  setMobileOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium transition-colors text-left ${
                  active
                    ? 'bg-brand-green text-white font-semibold'
                    : 'text-neutral-700 hover:bg-neutral-100'
                }`}
              >
                <Icon name={item.icon} className="text-[18px] shrink-0" />
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${
                      active ? 'bg-brand-yellow text-neutral-900' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-neutral-200 flex flex-col gap-1.5">
          <Link
            to="/"
            className="w-full flex items-center gap-2 px-3 py-2 rounded-md border border-neutral-200 hover:border-brand-green text-neutral-800 text-[12px] font-medium"
          >
            <Icon name="storefront" className="text-[16px] text-brand-green" />
            <span>Customer Storefront</span>
          </Link>
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/login');
            }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-md bg-neutral-100 hover:bg-red-50 hover:text-red-700 text-neutral-700 text-[12px] font-medium transition-colors"
          >
            <Icon name="logout" className="text-[16px]" />
            <span>Sign Out ({user?.name?.split(' ')[0]})</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-neutral-200 px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-md hover:bg-neutral-100"
              aria-label="Open menu"
            >
              <Icon name="menu" className="text-[21px]" />
            </button>
            <div className="min-w-0">
              <h1 className="font-title text-[16px] sm:text-[17px] font-semibold text-neutral-900 truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[12px] text-neutral-500 truncate hidden md:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerActions}
            <NotificationBell />
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-neutral-100 text-[12px] font-medium text-neutral-700">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-green" />
              <span>{user?.name}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-5 lg:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
