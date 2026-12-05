import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { CustomerNavbar, CustomerSectionNav } from '../components/CustomerNavbar.jsx';
import { Icon } from '../components/Icon.jsx';

const TYPE_META = {
  price_change: { icon: 'price_change', badge: 'Price Update', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  delivery: { icon: 'local_shipping', badge: 'Delivery', tone: 'bg-green-50 text-brand-green border-green-200' },
  order: { icon: 'receipt_long', badge: 'Order', tone: 'bg-neutral-100 text-neutral-800 border-neutral-200' },
  low_stock: { icon: 'inventory_2', badge: 'Inventory', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  expiry: { icon: 'schedule', badge: 'Expiry', tone: 'bg-red-50 text-red-700 border-red-200' },
  support_pending: { icon: 'support_agent', badge: 'Support', tone: 'bg-blue-50 text-blue-800 border-blue-200' },
};

export function NotificationsPage() {
  const { user, notifications, unreadCount, markNotificationRead, markAllRead } = useAuth();
  const [filter, setFilter] = useState('all'); // 'all' | 'unread'
  const navigate = useNavigate();

  const visibleNotifications =
    filter === 'unread' ? notifications.filter((n) => Number(n.is_read) === 0) : notifications;

  return (
    <CustomerNavbar>
      {({ openCart }) => (
        <div className="min-h-screen flex flex-col bg-[#F6F7F5] pb-24 lg:pb-8">
          <main className="flex-1 max-w-5xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col gap-4">
            <CustomerSectionNav onOpenCart={openCart} showSearchNotice />

            {!user ? (
              <section className="rounded-lg bg-white border border-neutral-200 p-8 sm:p-12 text-center flex flex-col items-center gap-3">
                <span className="w-12 h-12 rounded-full bg-green-50 text-brand-green flex items-center justify-center">
                  <Icon name="notifications" className="text-[24px]" />
                </span>
                <h1 className="font-title text-[20px] font-semibold text-neutral-900">
                  Sign in to view notifications
                </h1>
                <p className="text-[13.5px] text-neutral-500 max-w-md">
                  Get instant alerts when product prices change in your cart, your order is packed, or your rider arrives in Dhule.
                </p>
                <Link
                  to="/login"
                  className="mt-1 px-5 py-2.5 rounded-lg bg-brand-green text-white text-[13.5px] font-semibold"
                >
                  Sign In
                </Link>
              </section>
            ) : (
              <section className="rounded-lg bg-white border border-neutral-200 overflow-hidden">
                <div className="px-4 sm:px-5 py-4 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h1 className="font-title text-[18px] sm:text-[20px] font-semibold text-neutral-900">
                        Notifications
                      </h1>
                      <span className="px-2 py-0.5 rounded-full bg-neutral-100 border border-neutral-200 text-[11.5px] font-semibold text-neutral-700 tabular-nums">
                        {unreadCount} unread
                      </span>
                    </div>
                    <p className="text-[12.5px] text-neutral-500 mt-0.5">
                      Price alerts, live order updates, and return resolutions
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-md border border-neutral-200 bg-neutral-50 p-0.5 text-[12px] font-medium">
                      <button
                        type="button"
                        onClick={() => setFilter('all')}
                        className={`px-3 py-1 rounded ${
                          filter === 'all' ? 'bg-white text-neutral-900 shadow-sm font-semibold' : 'text-neutral-600'
                        }`}
                      >
                        All ({notifications.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setFilter('unread')}
                        className={`px-3 py-1 rounded ${
                          filter === 'unread' ? 'bg-white text-neutral-900 shadow-sm font-semibold' : 'text-neutral-600'
                        }`}
                      >
                        Unread ({unreadCount})
                      </button>
                    </div>

                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="px-3 py-1.5 rounded-md border border-brand-green text-brand-green hover:bg-green-50 text-[12px] font-semibold transition-colors"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                </div>

                {visibleNotifications.length === 0 ? (
                  <div className="p-10 text-center text-neutral-500 text-[14px]">
                    {filter === 'unread' ? 'You are all caught up — no unread notifications.' : 'No notifications yet.'}
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-100">
                    {visibleNotifications.map((n) => {
                      const unread = Number(n.is_read) === 0;
                      const meta = TYPE_META[n.type] || TYPE_META.order;
                      return (
                        <article
                          key={n.id}
                          className={`px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                            unread ? 'bg-amber-50/40' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${meta.tone}`}
                            >
                              <Icon name={meta.icon} className="text-[18px]" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                {unread && <span className="w-2 h-2 rounded-full bg-brand-green shrink-0" />}
                                <h2 className="text-[14px] font-semibold text-neutral-900">{n.title}</h2>
                                <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[10.5px] font-medium">
                                  {meta.badge}
                                </span>
                              </div>
                              <p className="text-[13px] text-neutral-600 mt-0.5">{n.message}</p>
                              <span className="font-mono text-[11px] text-neutral-400 mt-1 block">
                                {n.created_at}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 sm:pl-4">
                            {n.link_path && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (unread) await markNotificationRead(n.id);
                                  navigate(n.link_path);
                                }}
                                className="px-3 py-1.5 rounded-md bg-brand-green text-white text-[12px] font-semibold hover:bg-light-primary"
                              >
                                Open
                              </button>
                            )}
                            {unread && (
                              <button
                                type="button"
                                onClick={() => markNotificationRead(n.id)}
                                className="px-3 py-1.5 rounded-md border border-neutral-200 hover:border-brand-green text-neutral-700 text-[12px] font-medium"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </main>
        </div>
      )}
    </CustomerNavbar>
  );
}
