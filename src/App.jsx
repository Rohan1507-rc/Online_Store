import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, Link } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ShopProvider, useShop } from './context/ShopContext.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { CustomerHomePage } from './pages/CustomerHomePage.jsx';
import { CartCheckoutPage } from './pages/CartCheckoutPage.jsx';
import { OrderTrackingPage } from './pages/OrderTrackingPage.jsx';
import { CustomerAccountPage } from './pages/CustomerAccountPage.jsx';
import { NotificationsPage } from './pages/NotificationsPage.jsx';
import { OrderViewerDashboard } from './pages/OrderViewerDashboard.jsx';
import { InventoryDashboard } from './pages/InventoryDashboard.jsx';
import { PricingDashboard } from './pages/PricingDashboard.jsx';
import { SupportDashboard } from './pages/SupportDashboard.jsx';
import { OwnerAdminDashboard } from './pages/OwnerAdminDashboard.jsx';
import { HrDashboard } from './pages/HrDashboard.jsx';
import { RiderDashboard } from './pages/RiderDashboard.jsx';
import { ScrollManager } from './components/ScrollManager.jsx';
import { hasAnyPerm } from './utils/roleRouting.js';

function PermissionRoute({ requiredPermissions, children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-background font-body text-body-lg">
        Loading Sudhir Super Shop...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!hasAnyPerm(user, requiredPermissions)) {
    return (
      <div className="min-h-screen bg-light-background flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-md rounded-lg bg-light-surface border border-light-outline-variant p-8 shadow-sm">
          <h1 className="font-headline text-headline-lg text-light-error mb-2">Access Restricted</h1>
          <p className="font-body text-body-md text-light-on-surface-variant mb-5">
            Your current role (<strong>{user.roleLabel}</strong>) does not have permission to open this dashboard.
          </p>
          <div className="flex justify-center gap-3">
            <Link to="/" className="px-4 py-2 rounded bg-brand-green text-white font-label text-label-md">
              Go to Storefront
            </Link>
            <Link to="/login" className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md">
              Switch Role
            </Link>
          </div>
        </div>
      </div>
    );
  }
  return children;
}

function ToastBanner() {
  const { toast } = useShop();
  if (!toast) return null;
  const cls =
    toast.tone === 'error'
      ? 'bg-light-error text-white'
      : toast.tone === 'warn'
      ? 'bg-brand-yellow text-on-brand-yellow'
      : 'bg-light-inverse-surface text-light-inverse-on-surface';

  return (
    <div className="fixed bottom-24 lg:bottom-6 right-16 z-50 pointer-events-none">
      <div className={`px-4 py-2.5 rounded-md shadow-lg font-label text-label-lg ${cls}`}>
        {toast.message}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ShopProvider>
          <ScrollManager />
          <Routes>
            <Route path="/" element={<CustomerHomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/checkout" element={<CartCheckoutPage />} />
            <Route path="/track" element={<OrderTrackingPage />} />
            <Route path="/track/:orderNumber" element={<OrderTrackingPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/account" element={<CustomerAccountPage />} />
            <Route path="/returns" element={<Navigate to="/account?tab=returns" replace />} />

            <Route
              path="/dashboard/viewer"
              element={
                <PermissionRoute requiredPermissions={['orders:view']}>
                  <OrderViewerDashboard />
                </PermissionRoute>
              }
            />
            <Route
              path="/dashboard/inventory"
              element={
                <PermissionRoute requiredPermissions={['inventory:manage', 'categories:manage', 'expiry:manage']}>
                  <InventoryDashboard />
                </PermissionRoute>
              }
            />
            <Route
              path="/dashboard/pricing"
              element={
                <PermissionRoute requiredPermissions={['pricing:manage', 'policies:manage', 'price_history:view']}>
                  <PricingDashboard />
                </PermissionRoute>
              }
            />
            <Route
              path="/dashboard/support"
              element={
                <PermissionRoute requiredPermissions={['returns:manage', 'complaints:manage']}>
                  <SupportDashboard />
                </PermissionRoute>
              }
            />
            <Route
              path="/dashboard/hr"
              element={
                <PermissionRoute requiredPermissions={['employees:manage', 'roles:manage', 'riders:manage', 'hr:manage']}>
                  <HrDashboard />
                </PermissionRoute>
              }
            />
            <Route
              path="/dashboard/rider"
              element={
                <PermissionRoute requiredPermissions={['delivery:rider']}>
                  <RiderDashboard />
                </PermissionRoute>
              }
            />
            <Route
              path="/dashboard/owner"
              element={
                <PermissionRoute requiredPermissions={['*', 'analytics:view']}>
                  <OwnerAdminDashboard />
                </PermissionRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <ToastBanner />
        </ShopProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
