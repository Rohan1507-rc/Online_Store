import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Icon } from './Icon.jsx';
import { NotificationBell } from './NotificationBell.jsx';

export function StaffShell({ title, subtitle, navItems = [], activeTab, onTabChange, children }) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-light-background text-light-on-surface flex flex-col lg:flex-row">
      {/* Sidebar (Desktop & Mobile Drawer) */}
      <aside
        className={`${
          mobileOpen ? 'fixed inset-0 z-50 flex' : 'hidden'
        } lg:static lg:flex lg:w-64 lg:shrink-0 flex-col bg-light-surface border-r border-light-outline-variant`}
      >
        <div className="p-4 border-b border-light-outline-variant flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/assets/logo.png"
              alt="Sudhir Super Shop"
              className="w-10 h-10 rounded-full object-cover border border-light-outline-variant"
            />
            <div>
              <div className="font-headline text-title-md text-light-on-surface leading-tight">
                Sudhir Super Shop
              </div>
              <span className="inline-block px-2 py-0.5 mt-0.5 rounded-full bg-brand-yellow-soft text-on-brand-yellow-soft font-label text-[10px]">
                {user?.roleLabel}
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded hover:bg-light-surface-container"
          >
            <Icon name="close" className="text-[22px]" />
          </button>
        </div>

        <nav className="flex-1 p-3 flex flex-col gap-1 overflow-y-auto">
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
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-md font-label text-label-lg transition-colors text-left ${
                  active
                    ? 'bg-brand-green text-on-brand-green'
                    : 'text-light-on-surface hover:bg-light-surface-container'
                }`}
              >
                <Icon name={item.icon} className="text-[20px]" />
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] tabular-nums ${
                      active
                        ? 'bg-brand-yellow text-on-brand-yellow'
                        : 'bg-brand-yellow-soft text-on-brand-yellow-soft'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-light-outline-variant flex flex-col gap-2">
          <Link
            to="/"
            className="w-full flex items-center gap-2 px-3 py-2 rounded border border-light-outline-variant hover:border-brand-green text-light-on-surface font-label text-label-md"
          >
            <Icon name="storefront" className="text-[18px] text-brand-green" />
            <span>Customer Storefront</span>
          </Link>
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/login');
            }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded bg-light-surface-container hover:bg-light-error-container hover:text-light-on-error-container text-light-on-surface font-label text-label-md transition-colors"
          >
            <Icon name="logout" className="text-[18px]" />
            <span>Sign Out ({user?.name?.split(' ')[0]})</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant px-4 lg:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded hover:bg-light-surface-container"
              aria-label="Open menu"
            >
              <Icon name="menu" className="text-[22px]" />
            </button>
            <div className="min-w-0">
              <h1 className="font-headline text-title-lg lg:text-headline-md text-light-on-surface truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="font-body text-label-md text-light-on-surface-variant truncate hidden sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <NotificationBell />
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-full bg-light-surface-container border border-light-outline-variant">
              <span className="w-2 h-2 rounded-full bg-brand-green" />
              <span className="font-label text-label-md text-light-on-surface">{user?.name}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
