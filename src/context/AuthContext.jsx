import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const refreshNotifications = useCallback(async (activeUser) => {
    const u = activeUser;
    if (!u) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const data = await apiFetch('/api/auth/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch (_) {
      // ignore background poll failures
    }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiFetch('/api/auth/me');
      setUser(data.user || null);
      setAddresses(data.addresses || []);
      if (data.user) {
        await refreshNotifications(data.user);
      } else {
        setNotifications([]);
        setUnreadCount(0);
      }
      return data.user || null;
    } catch (_) {
      setUser(null);
      setAddresses([]);
      return null;
    } finally {
      setLoading(false);
    }
  }, [refreshNotifications]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    if (!user) return undefined;
    const timer = setInterval(() => {
      refreshNotifications(user);
    }, 15000);
    return () => clearInterval(timer);
  }, [user, refreshNotifications]);

  const login = async (email, password) => {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    await refreshMe();
    return data.user;
  };

  const register = async (payload) => {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: payload,
    });
    await refreshMe();
    return data.user;
  };

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setAddresses([]);
    setNotifications([]);
    setUnreadCount(0);
  };

  const addAddress = async (payload) => {
    const data = await apiFetch('/api/auth/addresses', { method: 'POST', body: payload });
    setAddresses(data.addresses || []);
    return data.addresses;
  };

  const deleteAddress = async (id) => {
    const data = await apiFetch(`/api/auth/addresses/${id}`, { method: 'DELETE' });
    setAddresses(data.addresses || []);
  };

  const markNotificationRead = async (id) => {
    await apiFetch(`/api/auth/notifications/${id}/read`, { method: 'POST' });
    await refreshNotifications(user);
  };

  const markAllRead = async () => {
    await apiFetch('/api/auth/notifications/read-all', { method: 'POST' });
    await refreshNotifications(user);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        addresses,
        notifications,
        unreadCount,
        loading,
        login,
        register,
        logout,
        refreshMe,
        refreshNotifications: () => refreshNotifications(user),
        addAddress,
        deleteAddress,
        markNotificationRead,
        markAllRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
