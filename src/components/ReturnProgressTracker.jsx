import React from 'react';
import { Icon } from './Icon.jsx';

export function ReturnProgressTracker({ returnRequest }) {
  const { stage, status, verificationDecision, customerPreference, resolutionType } = returnRequest;
  const isRejected = status === 'verification_rejected';
  const isClosed = status === 'closed' || status === 'completed';

  const stages = [
    {
      num: 1,
      title: 'Product Verification',
      subtitle: isRejected
        ? 'Rejected by Support'
        : stage > 1 || verificationDecision === 'approved'
        ? 'Verified & Approved'
        : 'Reviewing order & photos',
      done: stage > 1 || verificationDecision === 'approved',
      active: stage === 1 && !isRejected,
      failed: isRejected,
    },
    {
      num: 2,
      title: 'Customer Confirmation',
      subtitle:
        stage > 2
          ? `Confirmed: ${customerPreference || 'Recorded'}`
          : stage === 2
          ? 'Select Refund or Exchange'
          : 'Awaiting Stage 1',
      done: stage > 2,
      active: stage === 2,
      failed: false,
    },
    {
      num: 3,
      title: 'Refund or Exchange',
      subtitle: isClosed
        ? `${resolutionType === 'refund' ? 'Refunded' : 'Exchanged'} & Closed`
        : stage === 3
        ? 'Processing resolution'
        : 'Pending confirmation',
      done: isClosed,
      active: stage === 3 && !isClosed,
      failed: false,
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
      {stages.map((st) => {
        let dotCls = 'bg-neutral-200 text-neutral-600';
        let boxCls = 'border-neutral-200 bg-neutral-50';
        let iconName = 'schedule';

        if (st.failed) {
          dotCls = 'bg-red-600 text-white';
          boxCls = 'border-red-200 bg-red-50';
          iconName = 'close';
        } else if (st.done) {
          dotCls = 'bg-brand-green text-white';
          boxCls = 'border-green-200 bg-green-50/70';
          iconName = 'check';
        } else if (st.active) {
          dotCls = 'bg-brand-yellow text-neutral-900';
          boxCls = 'border-amber-300 bg-amber-50';
          iconName = 'pending';
        }

        return (
          <div key={st.num} className={`rounded-md border p-3 flex items-start gap-2.5 ${boxCls}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${dotCls}`}>
              <Icon name={iconName} className="text-[14px]" />
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
                Stage {st.num}
              </div>
              <div className="text-[13px] font-semibold text-neutral-900 leading-snug">
                {st.title}
              </div>
              <div className="text-[12px] text-neutral-600 mt-0.5">{st.subtitle}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
