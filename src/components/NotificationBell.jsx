import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Icon } from './Icon.jsx';

export function NotificationBell() {
  const { user, notifications, unreadCount, markNotificationRead, markAllRead } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    function onDocClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  if (!user) return null;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        className="relative w-10 h-10 rounded-full hover:bg-light-surface-container flex items-center justify-center text-light-on-surface transition-colors"
      >
        <Icon name="notifications" className="text-[22px]" />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-light-error text-white font-label text-[10px] flex items-center justify-center tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-md bg-light-surface border border-light-outline-variant shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-light-outline-variant flex items-center justify-between bg-light-surface-container-low">
            <span className="font-title text-title-md text-light-on-surface">
              Notifications ({unreadCount} unread)
            </span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="font-label text-label-sm text-brand-green hover:underline"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-light-outline-variant">
            {notifications.length === 0 ? (
              <div className="p-6 text-center font-body text-body-md text-light-on-surface-variant">
                No notifications yet.
              </div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={async () => {
                    await markNotificationRead(n.id);
                    setOpen(false);
                    if (n.link_path) navigate(n.link_path);
                  }}
                  className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-light-surface-container-low transition-colors ${
                    Number(n.is_read) === 0 ? 'bg-brand-yellow-soft/50' : ''
                  }`}
                >
                  <span
                    className={`mt-1 w-2 h-2 rounded-full shrink-0 ${
                      Number(n.is_read) === 0 ? 'bg-brand-green' : 'bg-light-outline-variant'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-title text-label-lg text-light-on-surface">{n.title}</p>
                    <p className="font-body text-label-md text-light-on-surface-variant mt-0.5">
                      {n.message}
                    </p>
                    <span className="font-mono text-[11px] text-light-outline mt-1 block">
                      {n.created_at}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
