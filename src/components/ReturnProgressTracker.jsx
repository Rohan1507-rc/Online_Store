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
      subtitle:
        isRejected
          ? 'Rejected by Support'
          : stage > 1 || verificationDecision === 'approved'
          ? 'Verified & Approved'
          : 'Inspecting complaint & photos',
      done: stage > 1 || verificationDecision === 'approved',
      active: stage === 1 && !isRejected,
      failed: isRejected,
    },
    {
      num: 2,
      title: 'Customer Confirmation',
      subtitle:
        stage > 2
          ? `Confirmed: ${customerPreference || 'Preference recorded'}`
          : stage === 2
          ? 'Choose Refund or Exchange'
          : 'Waiting for verification',
      done: stage > 2,
      active: stage === 2,
      failed: false,
    },
    {
      num: 3,
      title: 'Refund or Exchange',
      subtitle:
        isClosed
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
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {stages.map((st) => {
        let badgeCls = 'bg-light-surface-container-high text-light-on-surface-variant';
        let borderCls = 'border-light-outline-variant bg-light-surface-container-low';
        let iconName = 'hourglass_empty';

        if (st.failed) {
          badgeCls = 'bg-light-error text-white';
          borderCls = 'border-light-error bg-light-error-container/40';
          iconName = 'close';
        } else if (st.done) {
          badgeCls = 'bg-brand-green text-white';
          borderCls = 'border-brand-green bg-brand-green-soft/60';
          iconName = 'check';
        } else if (st.active) {
          badgeCls = 'bg-brand-yellow text-on-brand-yellow';
          borderCls = 'border-brand-yellow bg-brand-yellow-soft';
          iconName = 'pending';
        }

        return (
          <div key={st.num} className={`rounded-md border p-3 flex items-start gap-3 ${borderCls}`}>
            <span className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${badgeCls}`}>
              <Icon name={iconName} className="text-[16px]" />
            </span>
            <div className="min-w-0">
              <div className="font-label text-label-sm text-light-on-surface-variant">
                STAGE {st.num}
              </div>
              <div className="font-title text-title-md text-light-on-surface leading-snug">
                {st.title}
              </div>
              <div className="font-body text-label-md text-light-on-surface-variant mt-0.5">
                {st.subtitle}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
