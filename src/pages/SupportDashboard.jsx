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

  // Stage 1 inputs
  const [s1Reason, setS1Reason] = useState('');
  // Stage 2 inputs
  const [s2Pref, setS2Pref] = useState('refund');
  const [s2Note, setS2Note] = useState('');
  // Stage 3 inputs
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
    if (activeTab === 'open') return !['closed', 'verification_rejected'].includes(r.status);
    if (activeTab === 'closed') return ['closed', 'completed', 'verification_rejected'].includes(r.status);
    return true;
  });

  const handleStage1 = async (decision) => {
    if (!selected) return;
    try {
      const res = await apiFetch(`/api/returns/${selected.requestNumber}/stage1`, {
        method: 'POST',
        body: { decision, reason: s1Reason || (decision === 'approved' ? 'Complaint verified with order & photo' : '') },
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
      showToast('Stage 2 customer confirmation recorded', 'success');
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
    { id: 'open', label: 'Active Complaints', icon: 'support_agent', badge: openCount },
    { id: 'closed', label: 'Closed & Rejected', icon: 'task_alt' },
    { id: 'all', label: 'All Requests', icon: 'list_alt' },
  ];

  return (
    <StaffShell
      title="Customer Support Dashboard"
      subtitle="3-Stage Return & Complaint Resolution: Verification → Customer Confirmation → Refund or Exchange"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Request Queue */}
        <div className="lg:col-span-5 rounded-md bg-light-surface border border-light-outline-variant overflow-hidden">
          <div className="px-4 py-3 border-b border-light-outline-variant flex items-center justify-between bg-light-surface-container-low">
            <span className="font-title text-title-md">Requests ({filtered.length})</span>
            <button type="button" onClick={loadReturns} className="font-label text-label-md text-brand-green">
              Refresh
            </button>
          </div>
          <div className="divide-y divide-light-outline-variant max-h-[75vh] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-8 text-center text-light-on-surface-variant">No requests in this view.</div>
            ) : (
              filtered.map((rr) => (
                <button
                  key={rr.requestNumber}
                  type="button"
                  onClick={() => {
                    setSelected(rr);
                    setS3Amount(String(rr.unitPrice || ''));
                    if (rr.customerPreference) setS3Type(rr.customerPreference);
                  }}
                  className={`w-full text-left p-4 flex flex-col gap-1 hover:bg-light-surface-container-low transition-colors ${
                    selected?.requestNumber === rr.requestNumber ? 'bg-brand-green-soft/60' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-mono-md text-brand-green">{rr.requestNumber}</span>
                    <span className="px-2 py-0.5 rounded-full bg-brand-yellow-soft font-label text-[11px] uppercase">
                      Stage {rr.stage} · {rr.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="font-title text-title-md">{rr.productName}</div>
                  <div className="font-body text-label-md text-light-on-surface-variant">
                    {rr.customerName} · Order #{rr.orderNumber} · {rr.issueType.replace(/_/g, ' ')}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Selected Return 3-Stage Workspace */}
        <div className="lg:col-span-7 rounded-md bg-light-surface border border-light-outline-variant p-5 flex flex-col gap-5">
          {!selected ? (
            <div className="py-12 text-center text-light-on-surface-variant">
              Select a complaint / return request to begin verification.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-light-outline-variant pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-mono-md text-brand-green">{selected.requestNumber}</span>
                    <span className="font-mono text-[12px] text-light-on-surface-variant">
                      Order #{selected.orderNumber}
                    </span>
                  </div>
                  <h2 className="font-headline text-headline-md mt-1">
                    {selected.productName} ({selected.packSize})
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Customer: <strong>{selected.customerName}</strong> ({selected.customerPhone}) · Reported: {selected.createdAt}
                  </p>
                </div>
                <div className="text-right">
                  <div className="font-label text-label-sm text-light-on-surface-variant">ITEM VALUE</div>
                  <div className="font-headline text-headline-md tabular-nums">₹{selected.unitPrice}</div>
                </div>
              </div>

              {/* Complaint Details & Uploaded Photographs */}
              <div className="p-4 rounded-md bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 rounded bg-brand-yellow text-on-brand-yellow font-label text-label-sm uppercase">
                    {selected.issueType.replace(/_/g, ' ')}
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Policy: {selected.isRefundable ? 'Refundable' : 'Non-Refundable'} ·{' '}
                    {selected.isExchangeable ? 'Exchange Eligible' : 'No Exchange'}
                  </span>
                </div>
                <p className="font-body text-body-md text-light-on-surface">{selected.description}</p>
                {selected.photos && selected.photos.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {selected.photos.map((src, i) => (
                      <a key={i} href={src} target="_blank" rel="noreferrer">
                        <img
                          src={src}
                          alt={`Complaint evidence ${i + 1}`}
                          className="w-24 h-24 rounded object-cover border border-light-outline-variant"
                        />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {/* Visual 3-Stage Progress Tracker */}
              <ReturnProgressTracker returnRequest={selected} />

              {/* Stage 1 Action Panel */}
              {selected.stage === 1 && selected.status === 'pending_verification' && (
                <div className="p-4 rounded-md border-2 border-brand-yellow bg-brand-yellow-soft flex flex-col gap-3">
                  <h3 className="font-title text-title-lg">Stage 1: Product Verification</h3>
                  <input
                    value={s1Reason}
                    onChange={(e) => setS1Reason(e.target.value)}
                    placeholder="Verification note or rejection reason (required if rejecting)"
                    className="rounded border border-light-outline-variant bg-white px-3 py-2 text-body-md"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleStage1('approved')}
                      className="px-4 py-2 rounded bg-brand-green text-white font-label text-label-md"
                    >
                      Approve & Move to Stage 2
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStage1('rejected')}
                      className="px-4 py-2 rounded bg-light-error text-white font-label text-label-md"
                    >
                      Reject Request
                    </button>
                  </div>
                </div>
              )}

              {/* Stage 2 Action Panel */}
              {selected.stage === 2 && selected.status === 'awaiting_customer_confirmation' && (
                <form
                  onSubmit={handleStage2}
                  className="p-4 rounded-md border-2 border-brand-yellow bg-brand-yellow-soft flex flex-col gap-3"
                >
                  <h3 className="font-title text-title-lg">Stage 2: Record Customer Confirmation</h3>
                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-2 font-label text-label-md">
                      <input
                        type="radio"
                        name="pref"
                        checked={s2Pref === 'refund'}
                        onChange={() => setS2Pref('refund')}
                        className="text-brand-green"
                      />
                      Refund
                    </label>
                    <label className="inline-flex items-center gap-2 font-label text-label-md">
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
                    placeholder="Call / contact note with customer..."
                    className="rounded border border-light-outline-variant bg-white px-3 py-2 text-body-md"
                  />
                  <button
                    type="submit"
                    className="w-fit px-5 py-2 rounded bg-brand-green text-white font-label text-label-md"
                  >
                    Record Confirmation & Move to Stage 3
                  </button>
                </form>
              )}

              {/* Stage 3 Action Panel */}
              {selected.stage === 3 && selected.status === 'confirmed_for_resolution' && (
                <form
                  onSubmit={handleStage3}
                  className="p-4 rounded-md border-2 border-brand-green bg-brand-green-soft flex flex-col gap-3"
                >
                  <h3 className="font-title text-title-lg">Stage 3: Process Refund or Exchange & Close</h3>
                  <div className="flex gap-4">
                    <label className="inline-flex items-center gap-2 font-label text-label-md">
                      <input
                        type="radio"
                        name="resType"
                        checked={s3Type === 'refund'}
                        onChange={() => setS3Type('refund')}
                        className="text-brand-green"
                      />
                      Process Refund
                    </label>
                    <label className="inline-flex items-center gap-2 font-label text-label-md">
                      <input
                        type="radio"
                        name="resType"
                        checked={s3Type === 'exchange'}
                        onChange={() => setS3Type('exchange')}
                        className="text-brand-green"
                      />
                      Arrange Exchange
                    </label>
                  </div>

                  {s3Type === 'refund' ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        required
                        type="number"
                        step="0.01"
                        value={s3Amount}
                        onChange={(e) => setS3Amount(e.target.value)}
                        placeholder="Refund Amount (₹)"
                        className="rounded border border-light-outline-variant bg-white px-3 py-2 text-body-md"
                      />
                      <select
                        value={s3Method}
                        onChange={(e) => setS3Method(e.target.value)}
                        className="rounded border border-light-outline-variant bg-white px-3 py-2 text-body-md"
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
                      placeholder="Replacement dispatch details"
                      className="rounded border border-light-outline-variant bg-white px-3 py-2 text-body-md"
                    />
                  )}

                  <button
                    type="submit"
                    className="w-fit px-5 py-2.5 rounded bg-brand-green text-white font-label text-label-lg"
                  >
                    Complete & Close Request
                  </button>
                </form>
              )}

              {/* Closed summary */}
              {(selected.status === 'closed' || selected.status === 'verification_rejected') && (
                <div className="p-4 rounded-md bg-light-surface-container border border-light-outline-variant">
                  <div className="font-title text-title-md flex items-center gap-2">
                    <Icon name="verified" className="text-brand-green text-[20px]" />
                    <span>
                      Request {selected.status === 'closed' ? 'Closed' : 'Rejected'}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant mt-1">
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
        </div>
      </div>
    </StaffShell>
  );
}
