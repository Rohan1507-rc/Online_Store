import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { Icon } from './Icon.jsx';

const QUICK_REPLIES = [
  'Please leave at door / gate',
  'Call me on arrival',
  'I am near the gate now',
  'Carry bag needed please',
];

const TIP_AMOUNTS = [10, 20, 30, 50];

function getInitials(name) {
  const parts = String(name || 'DP').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'DP';
}

function formatChatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function PartnerProfileChat({ order, onOrderUpdated, onBackToMap }) {
  const { user } = useAuth();
  const { showToast } = useShop();
  const [messages, setMessages] = useState([]);
  const [loadingChat, setLoadingChat] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showTipOptions, setShowTipOptions] = useState(false);
  const [tipping, setTipping] = useState(false);
  const feedRef = useRef(null);

  const partner = order?.deliveryPartner;
  const orderNumber = order?.orderNumber;
  const isCancelled = order?.status === 'cancelled';

  const loadChat = useCallback(async () => {
    if (!orderNumber) return;
    try {
      const data = await apiFetch(`/api/orders/${orderNumber}/chat`);
      setMessages(data.messages || []);
    } catch (_) {
      // keep silent during background polling
    } finally {
      setLoadingChat(false);
    }
  }, [orderNumber]);

  useEffect(() => {
    setLoadingChat(true);
    loadChat();
    const timer = setInterval(loadChat, 4000);
    return () => clearInterval(timer);
  }, [loadChat]);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages.length]);

  const sendMessage = async (text) => {
    const clean = String(text || '').trim();
    if (!clean || !orderNumber || sending) return;
    setSending(true);
    try {
      const data = await apiFetch(`/api/orders/${orderNumber}/chat`, {
        method: 'POST',
        body: { message: clean },
      });
      if (data.message) {
        setMessages((prev) => [...prev, data.message]);
      }
      setDraft('');
    } catch (err) {
      showToast(err.message || 'Could not send message', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleTip = async (amount) => {
    if (!orderNumber || tipping) return;
    setTipping(true);
    try {
      const data = await apiFetch(`/api/orders/${orderNumber}/tip`, {
        method: 'POST',
        body: { amount },
      });
      showToast(`Added ₹${amount} appreciation tip for delivery partner!`, 'success');
      setShowTipOptions(false);
      if (onOrderUpdated && data.order) {
        onOrderUpdated(data.order);
      }
    } catch (err) {
      showToast(err.message || 'Failed to add tip', 'error');
    } finally {
      setTipping(false);
    }
  };

  const stageStatusText =
    order?.status === 'delivered'
      ? 'Delivered Order'
      : order?.status === 'out_for_delivery'
      ? 'Delivering Order'
      : partner
      ? 'Assigned to Order'
      : 'Assigning Partner';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left 4 cols: Delivery Partner Profile & Safety */}
      <div className="lg:col-span-4 flex flex-col gap-5">
        <div className="glass-card rounded-[24px] overflow-hidden">
          <div className="h-24 bg-gradient-to-br from-[#006714] via-[#13741c] to-[#1e7822] relative p-4 flex items-start justify-between">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur text-white text-[11px] font-semibold">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F8CB46]" />
              {stageStatusText}
            </span>
            {onBackToMap && (
              <button
                type="button"
                onClick={onBackToMap}
                className="px-2.5 py-1 rounded-full bg-white/20 hover:bg-white/30 text-white text-[11px] font-semibold transition-colors"
              >
                View 3D Map
              </button>
            )}
          </div>

          <div className="px-5 pb-5 -mt-9 relative">
            <div className="flex items-end justify-between mb-3">
              <div className="relative">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#e6f3e4] to-[#c7e6c4] border-4 border-white shadow-md flex items-center justify-center text-[#006714] font-extrabold text-[20px]">
                  {partner ? getInitials(partner.name) : <Icon name="two_wheeler" className="text-[26px]" />}
                </div>
                {partner && (
                  <span
                    className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#006714] text-white border-2 border-white flex items-center justify-center"
                    title="Verified Partner"
                  >
                    <Icon name="verified" className="text-[13px]" />
                  </span>
                )}
              </div>

              {partner && (
                <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#fef7e0] border border-[#f8cb46]/60 text-[#151d19] text-[12px] font-bold">
                  <Icon name="star" filled className="text-[#e6a800] text-[14px]" />
                  <span>{Number(partner.rating || 4.9).toFixed(1)}</span>
                </div>
              )}
            </div>

            {partner ? (
              <>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="text-[19px] font-extrabold text-[#151d19]">{partner.name}</h3>
                  <span className="px-2 py-0.5 rounded-full bg-[#e6f3e4] text-[#006714] text-[10.5px] font-bold">
                    Verified Partner
                  </span>
                </div>
                <p className="text-[12.5px] text-[#556159] mt-0.5">
                  Vehicle: <span className="font-mono font-semibold text-[#151d19]">{partner.vehicleNo}</span> · Dhule EV Fleet
                </p>

                <div className="grid grid-cols-3 gap-2 my-4">
                  <div className="rounded-xl bg-[#f5fbee] border border-[#dcebd6] py-2.5 px-2 text-center">
                    <div className="text-[14px] font-extrabold text-[#151d19] tabular-nums">
                      {partner.completedDeliveries || 120}+
                    </div>
                    <div className="text-[10px] font-semibold text-[#556159] uppercase">Deliveries</div>
                  </div>
                  <div className="rounded-xl bg-[#f5fbee] border border-[#dcebd6] py-2.5 px-2 text-center">
                    <div className="text-[14px] font-extrabold text-[#151d19] tabular-nums">
                      {Number(partner.rating || 4.9).toFixed(1)} ★
                    </div>
                    <div className="text-[10px] font-semibold text-[#556159] uppercase">Rating</div>
                  </div>
                  <div className="rounded-xl bg-[#f5fbee] border border-[#dcebd6] py-2.5 px-2 text-center">
                    <div className="text-[14px] font-extrabold text-[#006714] tabular-nums">99%</div>
                    <div className="text-[10px] font-semibold text-[#556159] uppercase">On-Time</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href={`tel:${partner.phone}`}
                    className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#006714] hover:bg-[#005510] text-white text-[13px] font-bold transition-colors shadow-sm"
                  >
                    <Icon name="call" className="text-[16px]" />
                    Call {partner.name.split(' ')[0]}
                  </a>
                  {!isCancelled && (
                    <button
                      type="button"
                      onClick={() => setShowTipOptions((v) => !v)}
                      className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-[#bccbb7] bg-white hover:bg-[#f5fbee] text-[#151d19] text-[13px] font-bold transition-colors"
                    >
                      <Icon name="volunteer_activism" className="text-[16px] text-[#006714]" />
                      {order?.partnerTip > 0 ? `Tip ₹${order.partnerTip}` : 'Add Tip'}
                    </button>
                  )}
                </div>

                {showTipOptions && !isCancelled && (
                  <div className="mt-3 p-3 rounded-2xl bg-[#f5fbee] border border-[#cce0c7]">
                    <p className="text-[11.5px] font-bold text-[#151d19] mb-2">
                      100% of your tip goes directly to {partner.name}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {TIP_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          disabled={tipping}
                          onClick={() => handleTip(amt)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-[#006714]/40 hover:bg-[#006714] hover:text-white text-[#006714] text-[12px] font-bold transition-colors disabled:opacity-50"
                        >
                          +₹{amt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="py-2">
                <h3 className="text-[17px] font-extrabold text-[#151d19]">Assigning Dhule Partner</h3>
                <p className="text-[12.5px] text-[#556159] mt-1 leading-relaxed">
                  Our store team is packing your order first. Once packed, the nearest verified rider in Dhule will be assigned and appear here.
                </p>
                <p className="mt-3 text-[12px] font-semibold text-[#006714]">
                  You can still message the store team in chat right now!
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Safety & Hygiene Standards */}
        <div className="glass-card rounded-[24px] p-5 flex flex-col gap-3.5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#e6f3e4] text-[#006714] flex items-center justify-center shrink-0">
              <Icon name="health_and_safety" className="text-[20px]" />
            </div>
            <div>
              <h4 className="text-[13.5px] font-bold text-[#151d19]">Safety &amp; Freshness Checked</h4>
              <p className="text-[12px] text-[#556159] mt-0.5 leading-snug">
                Sealed tamper-proof grocery crates &amp; insulated dairy compartment from Sudhir Super Shop Dhule.
              </p>
            </div>
          </div>
          <div className="h-px bg-[#e7eee6]" />
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#fef7e0] text-[#9b6a00] flex items-center justify-center shrink-0">
              <Icon name="door_front" className="text-[20px]" />
            </div>
            <div>
              <h4 className="text-[13.5px] font-bold text-[#151d19]">Contactless Drop-off Available</h4>
              <p className="text-[12px] text-[#556159] mt-0.5 leading-snug">
                Use quick chat replies to ask your partner to leave bags safely at your doorstep or gate.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right 8 cols: Live Interactive Chat */}
      <div className="lg:col-span-8 glass-card rounded-[24px] flex flex-col min-h-[460px] max-h-[640px] overflow-hidden">
        {/* Chat Header */}
        <div className="px-5 py-4 border-b border-[#e4ece2] bg-white/75 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative shrink-0">
              <div className="w-10 h-10 rounded-full bg-[#006714] text-white flex items-center justify-center text-[13px] font-bold">
                {partner ? getInitials(partner.name) : 'SS'}
              </div>
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15px] font-extrabold text-[#151d19] truncate">
                {partner ? `Chat with ${partner.name}` : 'Sudhir Super Shop Dispatch Chat'}
              </h3>
              <p className="text-[11.5px] text-[#556159] truncate">
                {partner
                  ? `Active rider on ${orderNumber} · Vehicle ${partner.vehicleNo}`
                  : `Order support & delivery instructions for ${orderNumber}`}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#e6f3e4] text-[#006714] text-[11px] font-mono font-bold shrink-0">
            {orderNumber}
          </span>
        </div>

        {/* Messages Feed */}
        <div ref={feedRef} className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3 bg-[#f9fcf8]">
          <div className="self-center px-3 py-1 rounded-full bg-[#e9f2e7] text-[#3c593e] text-[11px] font-semibold">
            Order {orderNumber} · {formatChatTime(order?.createdAt)} · Dhule Local Delivery
          </div>

          {loadingChat ? (
            <p className="text-center text-[13px] text-[#556159] py-8">Loading chat messages...</p>
          ) : messages.length === 0 ? (
            <div className="my-auto text-center max-w-sm mx-auto py-8">
              <div className="w-12 h-12 rounded-2xl bg-[#e6f3e4] text-[#006714] flex items-center justify-center mx-auto mb-2.5">
                <Icon name="chat" className="text-[22px]" />
              </div>
              <p className="text-[13.5px] font-bold text-[#151d19]">No messages yet</p>
              <p className="text-[12px] text-[#556159] mt-1">
                Send delivery instructions (landmark, gate bell, contactless drop-off) directly to your rider &amp; store desk.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isCustomerMsg = msg.sender_id === user?.id || msg.sender_role === 'customer';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-[82%] ${isCustomerMsg ? 'self-end items-end' : 'self-start items-start'}`}
                >
                  <span className="text-[10.5px] font-semibold text-[#556159] mb-1 px-1">
                    {isCustomerMsg ? 'You' : msg.sender_name} · {formatChatTime(msg.created_at)}
                  </span>
                  <div
                    className={`px-4 py-2.5 rounded-2xl text-[13.5px] leading-relaxed shadow-sm ${
                      isCustomerMsg
                        ? 'bg-[#006714] text-white rounded-br-sm'
                        : 'bg-white border border-[#dce8da] text-[#151d19] rounded-bl-sm'
                    }`}
                  >
                    {msg.message}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Quick Reply Chips + Input Composer */}
        <div className="p-4 border-t border-[#e4ece2] bg-white">
          <div className="flex flex-wrap gap-1.5 mb-3">
            {QUICK_REPLIES.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                onClick={() => sendMessage(chip)}
                className="px-3 py-1.5 rounded-full bg-[#f5fbee] hover:bg-[#e6f3e4] border border-[#cce0c7] text-[#006714] text-[11.5px] font-semibold transition-colors disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(draft);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Message your delivery partner..."
              maxLength={500}
              className="flex-1 h-11 px-4 rounded-xl border border-[#bccbb7] bg-[#f8fbf7] focus:bg-white focus:border-[#006714] outline-none text-[13.5px] text-[#151d19]"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Send message"
              className="h-11 px-4 rounded-xl bg-[#006714] hover:bg-[#005510] text-white font-bold text-[13px] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
            >
              <span>{sending ? 'Sending...' : 'Send'}</span>
              <Icon name="send" className="text-[16px]" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
