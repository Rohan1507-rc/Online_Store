import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';

export function OrderViewerDashboard() {
  const [activeTab, setActiveTab] = useState('all');
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);

  const loadOrders = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    const effStatus =
      activeTab === 'completed'
        ? 'delivered'
        : activeTab === 'cancelled'
        ? 'cancelled'
        : statusFilter;
    if (effStatus && effStatus !== 'all') params.set('status', effStatus);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);

    const data = await apiFetch(`/api/orders?${params.toString()}`);
    const list = data.orders || [];
    setOrders(list);
    if (list.length > 0 && (!selectedOrder || !list.some((o) => o.orderNumber === selectedOrder.orderNumber))) {
      setSelectedOrder(list[0]);
    } else if (list.length === 0) {
      setSelectedOrder(null);
    }
  }, [search, statusFilter, activeTab, dateFrom, dateTo, selectedOrder]);

  useEffect(() => {
    loadOrders();
  }, [activeTab, statusFilter, dateFrom, dateTo]);

  const navItems = [
    { id: 'all', label: 'All Orders', icon: 'receipt_long' },
    { id: 'completed', label: 'Completed Orders', icon: 'task_alt' },
    { id: 'cancelled', label: 'Cancelled Orders', icon: 'cancel' },
  ];

  return (
    <StaffShell
      title="Order Viewer Dashboard"
      subtitle="Read-only order inspection — no editing permissions for orders, prices, products, or stock"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {/* Read-only notice */}
      <div className="mb-4 rounded-md bg-brand-yellow-soft border border-brand-yellow px-4 py-2.5 flex items-center gap-2 text-on-brand-yellow-soft font-label text-label-md">
        <Icon name="lock" className="text-[18px]" />
        <span>Read-Only Mode: Viewing live customer orders, payment status, and delivery progress.</span>
      </div>

      {/* Filters */}
      <div className="rounded-md bg-light-surface border border-light-outline-variant p-4 mb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadOrders();
          }}
          className="lg:col-span-2 flex gap-2"
        >
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order ID (SSS-...) or customer..."
            className="flex-1 rounded border border-light-outline-variant px-3 py-2 text-body-md"
          />
          <button type="submit" className="px-4 py-2 rounded bg-brand-green text-white font-label text-label-md">
            Search
          </button>
        </form>

        {activeTab === 'all' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
          >
            <option value="all">All Statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="packed">Packed</option>
            <option value="out_for_delivery">Out for Delivery</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>
        )}

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="From date"
          className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
        />
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="To date"
          className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Orders Table */}
        <div className="lg:col-span-7 rounded-md bg-light-surface border border-light-outline-variant overflow-hidden">
          <div className="px-4 py-3 border-b border-light-outline-variant flex items-center justify-between bg-light-surface-container-low">
            <span className="font-title text-title-md">Orders ({orders.length})</span>
            <button
              type="button"
              onClick={loadOrders}
              className="inline-flex items-center gap-1 font-label text-label-md text-brand-green"
            >
              <Icon name="refresh" className="text-[16px]" />
              Refresh
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm text-light-on-surface-variant uppercase">
                <tr>
                  <th className="px-4 py-2.5">Order ID</th>
                  <th className="px-4 py-2.5">Customer</th>
                  <th className="px-4 py-2.5">Total</th>
                  <th className="px-4 py-2.5">Payment</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant text-body-md">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-light-on-surface-variant">
                      No matching orders found.
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => (
                    <tr
                      key={o.orderNumber}
                      onClick={() => setSelectedOrder(o)}
                      className={`cursor-pointer hover:bg-light-surface-container-low transition-colors ${
                        selectedOrder?.orderNumber === o.orderNumber ? 'bg-brand-green-soft/50' : ''
                      }`}
                    >
                      <td className="px-4 py-3 font-mono text-mono-md text-brand-green whitespace-nowrap">
                        {o.orderNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-title text-label-lg">{o.customerName}</div>
                        <div className="font-label text-label-sm text-light-on-surface-variant">
                          {o.customerPhone}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-title tabular-nums">₹{o.totalAmount}</td>
                      <td className="px-4 py-3 font-label text-label-sm">
                        {o.paymentMethod} · <span className="uppercase">{o.paymentStatus}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full font-label text-label-sm uppercase whitespace-nowrap ${
                            o.status === 'cancelled'
                              ? 'bg-light-error-container text-light-on-error-container'
                              : o.status === 'delivered'
                              ? 'bg-brand-green-soft text-on-brand-green-soft'
                              : 'bg-brand-yellow-soft text-on-brand-yellow-soft'
                          }`}
                        >
                          {o.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Order Detail Drawer */}
        <div className="lg:col-span-5 rounded-md bg-light-surface border border-light-outline-variant p-5">
          {!selectedOrder ? (
            <div className="py-12 text-center text-light-on-surface-variant">
              Select an order to inspect full customer, product, payment, and delivery details.
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between border-b border-light-outline-variant pb-3">
                <div>
                  <span className="font-mono text-mono-md text-brand-green">
                    {selectedOrder.orderNumber}
                  </span>
                  <h2 className="font-headline text-headline-md mt-0.5">
                    ₹{selectedOrder.totalAmount} · {selectedOrder.status.replace(/_/g, ' ').toUpperCase()}
                  </h2>
                  <p className="font-label text-label-sm text-light-on-surface-variant">
                    Placed: {selectedOrder.createdAt}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
                <div className="font-label text-label-sm text-light-on-surface-variant mb-1">
                  CUSTOMER DETAILS
                </div>
                <div className="font-title text-title-md">{selectedOrder.customerName}</div>
                <div className="font-body text-body-md text-light-on-surface-variant">
                  {selectedOrder.customerPhone} · {selectedOrder.customerEmail}
                </div>
                <div className="font-body text-label-md mt-1">
                  {selectedOrder.deliveryAddress?.label}: {selectedOrder.deliveryAddress?.fullAddress}{' '}
                  {selectedOrder.deliveryAddress?.pincode}
                </div>
              </div>

              <div>
                <div className="font-label text-label-sm text-light-on-surface-variant mb-2">
                  ORDERED PRODUCTS ({selectedOrder.items.length})
                </div>
                <ul className="divide-y divide-light-outline-variant border rounded border-light-outline-variant">
                  {selectedOrder.items.map((it) => (
                    <li key={it.id} className="p-2.5 flex items-center justify-between gap-2 text-body-md">
                      <div>
                        <span className="font-title">{it.productName}</span>
                        <span className="block font-label text-label-sm text-light-on-surface-variant">
                          {it.packSize} · {it.quantity} × ₹{it.unitPrice}
                        </span>
                      </div>
                      <span className="font-title tabular-nums">₹{it.lineTotal}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant text-body-md">
                <div className="flex justify-between">
                  <span>Payment Method</span>
                  <span className="font-title">{selectedOrder.paymentMethod} ({selectedOrder.paymentStatus})</span>
                </div>
                <div className="flex justify-between mt-1">
                  <span>Delivery Partner</span>
                  <span className="font-title">
                    {selectedOrder.deliveryPartner ? selectedOrder.deliveryPartner.name : 'Unassigned'}
                  </span>
                </div>
                {selectedOrder.cancellationReason && (
                  <div className="mt-2 text-light-error font-label text-label-md">
                    Cancellation Reason: {selectedOrder.cancellationReason}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </StaffShell>
  );
}
