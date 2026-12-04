import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, Link } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ShopProvider, useShop } from './context/ShopContext.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { CustomerHomePage } from './pages/CustomerHomePage.jsx';
import { CartCheckoutPage } from './pages/CartCheckoutPage.jsx';
import { OrderTrackingPage } from './pages/OrderTrackingPage.jsx';
import { CustomerAccountPage } from './pages/CustomerAccountPage.jsx';
import { OrderViewerDashboard } from './pages/OrderViewerDashboard.jsx';
import { InventoryDashboard } from './pages/InventoryDashboard.jsx';
import { PricingDashboard } from './pages/PricingDashboard.jsx';
import { SupportDashboard } from './pages/SupportDashboard.jsx';
import { OwnerAdminDashboard } from './pages/OwnerAdminDashboard.jsx';

function RoleRoute({ allowedRoles, children }) {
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
  if (!allowedRoles.includes(user.role)) {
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
    <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 pointer-events-none">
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
          <Routes>
            <Route path="/" element={<CustomerHomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/checkout" element={<CartCheckoutPage />} />
            <Route path="/track" element={<OrderTrackingPage />} />
            <Route path="/track/:orderNumber" element={<OrderTrackingPage />} />
            <Route path="/account" element={<CustomerAccountPage />} />
            <Route path="/returns" element={<Navigate to="/account?tab=returns" replace />} />

            <Route
              path="/dashboard/viewer"
              element={
                <RoleRoute allowedRoles={['order_viewer', 'owner_admin']}>
                  <OrderViewerDashboard />
                </RoleRoute>
              }
            />
            <Route
              path="/dashboard/inventory"
              element={
                <RoleRoute allowedRoles={['inventory_manager', 'owner_admin']}>
                  <InventoryDashboard />
                </RoleRoute>
              }
            />
            <Route
              path="/dashboard/pricing"
              element={
                <RoleRoute allowedRoles={['price_policy_manager', 'owner_admin']}>
                  <PricingDashboard />
                </RoleRoute>
              }
            />
            <Route
              path="/dashboard/support"
              element={
                <RoleRoute allowedRoles={['customer_support', 'owner_admin']}>
                  <SupportDashboard />
                </RoleRoute>
              }
            />
            <Route
              path="/dashboard/owner"
              element={
                <RoleRoute allowedRoles={['owner_admin']}>
                  <OwnerAdminDashboard />
                </RoleRoute>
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
