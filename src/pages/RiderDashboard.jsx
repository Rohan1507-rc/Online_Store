import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';

export function RiderDashboard() {
  const { user } = useAuth();
  const { showToast } = useShop();
  const [activeTab, setActiveTab] = useState('active');
  const [orders, setOrders] = useState([]);
  const [openChatOrder, setOpenChatOrder] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatDraft, setChatDraft] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  const loadDeliveries = useCallback(async () => {
    const data = await apiFetch('/api/orders');
    setOrders(data.orders || []);
  }, []);

  useEffect(() => {
    loadDeliveries();
  }, [loadDeliveries]);

  const updateStatus = async (orderNumber, nextStatus) => {
    try {
      await apiFetch(`/api/orders/${orderNumber}/delivery`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      showToast(`Order ${orderNumber} updated to ${nextStatus.replace(/_/g, ' ')}`, 'success');
      loadDeliveries();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const loadOrderChat = useCallback(async (orderNum) => {
    if (!orderNum) return;
    try {
      const data = await apiFetch(`/api/orders/${orderNum}/chat`);
      setChatMessages(data.messages || []);
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (!openChatOrder) return undefined;
    loadOrderChat(openChatOrder);
    const timer = setInterval(() => loadOrderChat(openChatOrder), 4000);
    return () => clearInterval(timer);
  }, [openChatOrder, loadOrderChat]);

  const sendRiderChat = async (e) => {
    e.preventDefault();
    if (!openChatOrder || !chatDraft.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      const data = await apiFetch(`/api/orders/${openChatOrder}/chat`, {
        method: 'POST',
        body: { message: chatDraft.trim() },
      });
      if (data.message) setChatMessages((prev) => [...prev, data.message]);
      setChatDraft('');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSendingChat(false);
    }
  };

  const activeOrders = orders.filter((o) => ['confirmed', 'packed', 'out_for_delivery'].includes(o.status));
  const completedOrders = orders.filter((o) => o.status === 'delivered');
  const list = activeTab === 'active' ? activeOrders : completedOrders;

  const navItems = [
    { id: 'active', label: 'Assigned Deliveries', icon: 'two_wheeler', badge: activeOrders.length },
    { id: 'completed', label: 'Completed', icon: 'task_alt' },
  ];

  return (
    <StaffShell
      variant="topbar"
      title="Rider Delivery Console"
      subtitle={`Rider ID: ${user?.riderCode || 'RDR'} · Vehicle: ${user?.vehicleNo || 'Assigned'}`}
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      headerActions={
        user?.riderCode ? (
          <span className="px-2.5 py-1 rounded bg-green-50 text-brand-green font-mono text-[11px] font-bold">
            {user.riderCode}
          </span>
        ) : null
      }
    >
      <div className="flex flex-col gap-3">
        {list.length === 0 ? (
          <div className="rounded-lg bg-white border border-neutral-200 p-10 text-center text-[14px] text-neutral-500">
            {activeTab === 'active' ? 'No active deliveries assigned to you right now.' : 'No completed deliveries yet.'}
          </div>
        ) : (
          list.map((o) => (
            <article key={o.orderNumber} className="rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-100">
                <div>
                  <span className="font-mono text-[13px] font-bold text-brand-green">{o.orderNumber}</span>
                  <div className="text-[15px] font-semibold text-neutral-900 mt-0.5">{o.customerName}</div>
                </div>
                <span className="px-2.5 py-1 rounded bg-neutral-100 text-[11px] font-semibold uppercase">
                  {o.status.replace(/_/g, ' ')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
                <div className="flex items-start gap-2 text-neutral-700">
                  <Icon name="location_on" className="text-[18px] text-brand-green mt-0.5" />
                  <div>
                    <div className="font-semibold">{o.deliveryAddress?.label}</div>
                    <div className="text-neutral-500">
                      {o.deliveryAddress?.fullAddress} {o.deliveryAddress?.pincode}
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3">
                  <a
                    href={`tel:${o.customerPhone}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-300 text-[12.5px] font-semibold"
                  >
                    <Icon name="call" className="text-[15px]" />
                    {o.customerPhone}
                  </a>
                  <span className="text-[14px] font-bold tabular-nums">
                    ₹{o.totalAmount} ({o.paymentMethod})
                  </span>
                </div>
              </div>

              <div className="text-[12.5px] text-neutral-600 bg-neutral-50 rounded-md p-2.5">
                {o.items.map((it) => `${it.quantity}× ${it.productName} (${it.packSize})`).join(', ')}
              </div>

              {o.status !== 'delivered' && o.status !== 'cancelled' && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {o.status !== 'out_for_delivery' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(o.orderNumber, 'out_for_delivery')}
                      className="px-4 py-2 rounded-md bg-brand-yellow text-neutral-900 text-[13px] font-bold"
                    >
                      Start Delivery (Out for Delivery)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => updateStatus(o.orderNumber, 'delivered')}
                    className="px-4 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold"
                  >
                    Mark Delivered
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setOpenChatOrder((prev) => (prev === o.orderNumber ? null : o.orderNumber))
                    }
                    className="px-4 py-2 rounded-md border border-neutral-300 bg-white hover:border-brand-green text-[13px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Icon name="chat" className="text-[15px] text-brand-green" />
                    <span>{openChatOrder === o.orderNumber ? 'Close Chat' : 'Customer Chat'}</span>
                  </button>
                </div>
              )}

              {openChatOrder === o.orderNumber && (
                <div className="mt-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 flex flex-col gap-2.5">
                  <div className="max-h-40 overflow-y-auto flex flex-col gap-1.5">
                    {chatMessages.length === 0 ? (
                      <p className="text-[12px] text-neutral-500">No messages from customer yet.</p>
                    ) : (
                      chatMessages.map((m) => (
                        <div
                          key={m.id}
                          className={`px-3 py-1.5 rounded-lg text-[12.5px] max-w-[85%] ${
                            m.sender_id === user?.id
                              ? 'self-end bg-brand-green text-white'
                              : 'self-start bg-white border border-neutral-200 text-neutral-900'
                          }`}
                        >
                          <span className="font-semibold text-[10.5px] block opacity-80">
                            {m.sender_name}
                          </span>
                          {m.message}
                        </div>
                      ))
                    )}
                  </div>
                  <form onSubmit={sendRiderChat} className="flex gap-2">
                    <input
                      type="text"
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      placeholder="Reply to customer..."
                      className="flex-1 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-[12.5px]"
                    />
                    <button
                      type="submit"
                      disabled={!chatDraft.trim() || sendingChat}
                      className="px-3.5 py-1.5 rounded-md bg-brand-green text-white text-[12.5px] font-semibold disabled:opacity-50"
                    >
                      Send
                    </button>
                  </form>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </StaffShell>
  );
}
