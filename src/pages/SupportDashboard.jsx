import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { useShop } from '../context/ShopContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { ReturnProgressTracker } from '../components/ReturnProgressTracker.jsx';
import { Icon } from '../components/Icon.jsx';

export function SupportDashboard() {
  const { showToast } = useShop();
  const { refreshNotifications } = useAuth();
  const [activeTab, setActiveTab] = useState('open');
  const [returns, setReturns] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState('');

  const [s1Reason, setS1Reason] = useState('');
  const [s2Pref, setS2Pref] = useState('refund');
  const [s2Note, setS2Note] = useState('');
  const [s3Type, setS3Type] = useState('refund');
  const [s3Amount, setS3Amount] = useState('');
  const [s3Method, setS3Method] = useState('UPI');
  const [s3Replacement, setS3Replacement] = useState('Replacement dispatched with next 10-min rider');

  const loadReturns = useCallback(async () => {
    const data = await apiFetch('/api/returns');
    const list = data.returns || [];
    setReturns(list);
    if (selected) {
      const fresh = list.find((r) => r.requestNumber === selected.requestNumber);
      if (fresh) {
        setSelected(fresh);
        setS3Amount(String(fresh.unitPrice || ''));
        if (fresh.customerPreference) setS3Type(fresh.customerPreference);
      }
    } else if (list[0]) {
      setSelected(list[0]);
      setS3Amount(String(list[0].unitPrice || ''));
      if (list[0].customerPreference) setS3Type(list[0].customerPreference);
    }
  }, [selected]);

  useEffect(() => {
    loadReturns();
  }, []);

  const filtered = returns.filter((r) => {
    if (activeTab === 'open' && ['closed', 'verification_rejected'].includes(r.status)) return false;
    if (activeTab === 'closed' && !['closed', 'completed', 'verification_rejected'].includes(r.status)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.requestNumber.toLowerCase().includes(q) ||
      r.orderNumber.toLowerCase().includes(q) ||
      r.customerName.toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    if (filtered.length === 0) {
      if (selected) setSelected(null);
    } else if (!selected || !filtered.some((r) => r.requestNumber === selected.requestNumber)) {
      const first = filtered[0];
      setSelected(first);
      setS3Amount(String(first.unitPrice || ''));
      if (first.customerPreference) setS3Type(first.customerPreference);
    }
  }, [activeTab, returns.length]);

  const handleStage1 = async (decision) => {
    if (!selected) return;
    try {
      const res = await apiFetch(`/api/returns/${selected.requestNumber}/stage1`, {
        method: 'POST',
        body: { decision, reason: s1Reason || (decision === 'approved' ? 'Verified order & photos' : '') },
      });
      setSelected(res.returnRequest);
      setS1Reason('');
      await Promise.all([loadReturns(), refreshNotifications()]);
      showToast(`Stage 1 ${decision}`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleStage2 = async (e) => {
    e.preventDefault();
    if (!selected) return;
    try {
      const res = await apiFetch(`/api/returns/${selected.requestNumber}/stage2`, {
        method: 'POST',
        body: { preference: s2Pref, note: s2Note || `Customer confirmed ${s2Pref}` },
      });
      setSelected(res.returnRequest);
      setS3Type(s2Pref);
      setS3Amount(String(res.returnRequest.unitPrice || ''));
      setS2Note('');
      await Promise.all([loadReturns(), refreshNotifications()]);
      showToast('Stage 2 confirmation saved', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleStage3 = async (e) => {
    e.preventDefault();
    if (!selected) return;
    try {
      const res = await apiFetch(`/api/returns/${selected.requestNumber}/stage3`, {
        method: 'POST',
        body: {
          resolutionType: s3Type,
          refundAmount: Number(s3Amount || 0),
          refundMethod: s3Method,
          replacementNote: s3Replacement,
          closeRequest: true,
        },
      });
      setSelected(res.returnRequest);
      await Promise.all([loadReturns(), refreshNotifications()]);
      showToast(`Return ${selected.requestNumber} resolved & closed`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openCount = returns.filter((r) => !['closed', 'verification_rejected'].includes(r.status)).length;

  const navItems = [
    { id: 'open', label: 'Open Tickets', icon: 'support_agent', badge: openCount },
    { id: 'closed', label: 'Resolved & Rejected', icon: 'task_alt' },
    { id: 'all', label: 'All Tickets', icon: 'list_alt' },
  ];

  return (
    <StaffShell
      title="Customer Support Helpdesk"
      subtitle="3-stage complaint resolution: Verification → Customer Confirmation → Refund or Exchange"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Ticket Inbox */}
        <section className="lg:col-span-5 rounded-lg bg-white border border-neutral-200 overflow-hidden">
          <div className="p-3 border-b border-neutral-200 flex items-center gap-2 bg-neutral-50">
            <div className="flex-1 flex items-center gap-2 rounded-md border border-neutral-300 bg-white px-2.5 py-1.5">
              <Icon name="search" className="text-[17px] text-neutral-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search RET-..., SSS-..., or customer"
                className="w-full text-[13px] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={loadReturns}
              className="p-1.5 rounded border border-neutral-200 bg-white hover:border-brand-green"
              aria-label="Refresh"
            >
              <Icon name="refresh" className="text-[17px]" />
            </button>
          </div>

          <div className="divide-y divide-neutral-100 max-h-[68vh] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-neutral-500">No tickets in this queue.</div>
            ) : (
              filtered.map((rr) => {
                const active = selected?.requestNumber === rr.requestNumber;
                return (
                  <button
                    key={rr.requestNumber}
                    type="button"
                    onClick={() => {
                      setSelected(rr);
                      setS3Amount(String(rr.unitPrice || ''));
                      if (rr.customerPreference) setS3Type(rr.customerPreference);
                    }}
                    className={`w-full text-left p-3.5 flex flex-col gap-1 transition-colors ${
                      active ? 'bg-green-50/60 border-l-4 border-l-brand-green' : 'hover:bg-neutral-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] font-semibold text-brand-green">
                        {rr.requestNumber}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-neutral-100 text-[10px] font-semibold uppercase text-neutral-700">
                        Stage {rr.stage} · {rr.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="text-[13.5px] font-semibold text-neutral-900">{rr.productName}</div>
                    <div className="text-[12px] text-neutral-500">
                      {rr.customerName} · #{rr.orderNumber} · {rr.issueType.replace(/_/g, ' ')}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right Resolution Desk */}
        <section className="lg:col-span-7 rounded-lg bg-white border border-neutral-200 p-4 sm:p-5 flex flex-col gap-4">
          {!selected ? (
            <div className="py-12 text-center text-[13.5px] text-neutral-500">
              Select a ticket from the inbox to inspect details and process return stages.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-neutral-200">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[13px] font-semibold text-brand-green">
                      {selected.requestNumber}
                    </span>
                    <span className="font-mono text-[12px] text-neutral-500">
                      Order #{selected.orderNumber}
                    </span>
                  </div>
                  <h2 className="text-[17px] font-bold text-neutral-900 mt-0.5">
                    {selected.productName} ({selected.packSize})
                  </h2>
                  <p className="text-[12.5px] text-neutral-600">
                    {selected.customerName} · {selected.customerPhone} · {selected.createdAt}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-semibold uppercase text-neutral-500">Item Value</div>
                  <div className="text-[18px] font-bold tabular-nums">₹{selected.unitPrice}</div>
                </div>
              </div>

              <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded bg-brand-yellow text-neutral-900 text-[11px] font-bold uppercase">
                    {selected.issueType.replace(/_/g, ' ')}
                  </span>
                  <span className="text-[12px] text-neutral-600">
                    {selected.isRefundable ? 'Refundable' : 'Non-Refundable'} ·{' '}
                    {selected.isExchangeable ? 'Exchange Eligible' : 'No Exchange'}
                  </span>
                </div>
                <p className="text-[13.5px] text-neutral-800">{selected.description}</p>
                {selected.photos && selected.photos.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {selected.photos.map((src, i) => (
                      <a key={i} href={src} target="_blank" rel="noreferrer">
                        <img
                          src={src}
                          alt={`Evidence ${i + 1}`}
                          className="w-20 h-20 rounded-md object-cover border border-neutral-200"
                        />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              <ReturnProgressTracker returnRequest={selected} />

              {selected.stage === 1 && selected.status === 'pending_verification' && (
                <div className="p-4 rounded-md border border-amber-300 bg-amber-50/70 flex flex-col gap-3">
                  <h3 className="text-[14px] font-semibold text-neutral-900">
                    Stage 1: Product Verification
                  </h3>
                  <input
                    value={s1Reason}
                    onChange={(e) => setS1Reason(e.target.value)}
                    placeholder="Verification note or rejection reason..."
                    className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-[13px]"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleStage1('approved')}
                      className="px-4 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold"
                    >
                      Approve & Move to Stage 2
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStage1('rejected')}
                      className="px-4 py-2 rounded-md bg-red-600 text-white text-[13px] font-semibold"
                    >
                      Reject Request
                    </button>
                  </div>
                </div>
              )}

              {selected.stage === 2 && selected.status === 'awaiting_customer_confirmation' && (
                <form
                  onSubmit={handleStage2}
                  className="p-4 rounded-md border border-amber-300 bg-amber-50/70 flex flex-col gap-3"
                >
                  <h3 className="text-[14px] font-semibold text-neutral-900">
                    Stage 2: Customer Confirmation
                  </h3>
                  <div className="flex flex-wrap gap-4 text-[13px] font-medium">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="radio"
                        name="pref"
                        checked={s2Pref === 'refund'}
                        onChange={() => setS2Pref('refund')}
                        className="text-brand-green"
                      />
                      Refund
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="radio"
                        name="pref"
                        checked={s2Pref === 'exchange'}
                        onChange={() => setS2Pref('exchange')}
                        className="text-brand-green"
                      />
                      Exchange / Replacement
                    </label>
                  </div>
                  <input
                    value={s2Note}
                    onChange={(e) => setS2Note(e.target.value)}
                    placeholder="Customer call / confirmation note..."
                    className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-[13px]"
                  />
                  <button
                    type="submit"
                    className="w-fit px-4 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold"
                  >
                    Record Confirmation & Proceed to Stage 3
                  </button>
                </form>
              )}

              {selected.stage === 3 && selected.status === 'confirmed_for_resolution' && (
                <form
                  onSubmit={handleStage3}
                  className="p-4 rounded-md border border-green-300 bg-green-50/60 flex flex-col gap-3"
                >
                  <h3 className="text-[14px] font-semibold text-neutral-900">
                    Stage 3: Process Refund or Exchange & Close
                  </h3>
                  <div className="flex flex-wrap gap-4 text-[13px] font-medium">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="radio"
                        name="resType"
                        checked={s3Type === 'refund'}
                        onChange={() => setS3Type('refund')}
                        className="text-brand-green"
                      />
                      Process Refund
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="radio"
                        name="resType"
                        checked={s3Type === 'exchange'}
                        onChange={() => setS3Type('exchange')}
                        className="text-brand-green"
                      />
                      Arrange Replacement
                    </label>
                  </div>

                  {s3Type === 'refund' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        required
                        type="number"
                        step="0.01"
                        value={s3Amount}
                        onChange={(e) => setS3Amount(e.target.value)}
                        placeholder="Refund Amount (₹)"
                        className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-[13px]"
                      />
                      <select
                        value={s3Method}
                        onChange={(e) => setS3Method(e.target.value)}
                        className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-[13px]"
                      >
                        <option value="UPI">UPI</option>
                        <option value="Sudhir Cash Wallet">Sudhir Cash Wallet</option>
                        <option value="Original Card">Original Card</option>
                        <option value="Cash">Cash</option>
                      </select>
                    </div>
                  ) : (
                    <input
                      required
                      value={s3Replacement}
                      onChange={(e) => setS3Replacement(e.target.value)}
                      placeholder="Replacement dispatch note"
                      className="rounded-md border border-neutral-300 bg-white px-3 py-2 text-[13px]"
                    />
                  )}

                  <button
                    type="submit"
                    className="w-fit px-4 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold"
                  >
                    Complete & Close Ticket
                  </button>
                </form>
              )}

              {(selected.status === 'closed' || selected.status === 'verification_rejected') && (
                <div className="p-3.5 rounded-md bg-neutral-50 border border-neutral-200 text-[13px]">
                  <div className="font-semibold flex items-center gap-1.5 text-neutral-900">
                    <Icon name="verified" className="text-brand-green text-[18px]" />
                    Ticket {selected.status === 'closed' ? 'Closed' : 'Rejected'}
                  </div>
                  <p className="text-neutral-600 mt-1">
                    {selected.status === 'closed'
                      ? selected.resolutionType === 'refund'
                        ? `Refunded ₹${selected.refundAmount} via ${selected.refundMethod}. Closed at ${selected.closedAt}.`
                        : `Replacement arranged: ${selected.replacementNote}. Closed at ${selected.closedAt}.`
                      : `Rejection reason: ${selected.verificationReason}`}
                  </p>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </StaffShell>
  );
}
