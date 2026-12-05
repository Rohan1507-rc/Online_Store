import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';

const ROUTE_LENGTH = 760;

// Sample points along our isometric SVG spline for deterministic stage progress mapping
function interpolatePoint(stageIndex, isCancelled) {
  if (isCancelled) {
    return { x: 105, y: 320, progress: 0 };
  }
  switch (stageIndex) {
    case 0: // Order confirmed
      return { x: 105, y: 320, progress: 0.02 };
    case 1: // Preparing / Packing
      return { x: 150, y: 320, progress: 0.14 };
    case 2: // Packed & Rider Assigned
      return { x: 225, y: 300, progress: 0.28 };
    case 3: // Out for Delivery (mid-route in Dhule neighborhood)
      return { x: 350, y: 145, progress: 0.62 };
    case 4: // Delivered
      return { x: 560, y: 320, progress: 1.0 };
    default:
      return { x: 105, y: 320, progress: 0.02 };
  }
}

export function LiveTrackingMap3D({ order, stageIndex, isCancelled }) {
  const [topView, setTopView] = useState(false);
  const [pulseNonce, setPulseNonce] = useState(0);
  const worldRef = useRef(null);

  const partner = order?.deliveryPartner;
  const addrLabel = order?.deliveryAddress?.label || 'Home';
  const addrPin = order?.deliveryAddress?.pincode || '424001';
  const etaMins = Math.max(0, Number(order?.estimatedDeliveryMins ?? 10));

  const point = useMemo(() => interpolatePoint(stageIndex, isCancelled), [stageIndex, isCancelled]);
  const dashOffset = Math.max(0, Math.round(ROUTE_LENGTH * (1 - point.progress)));

  const telemetry = useMemo(() => {
    if (isCancelled) {
      return {
        pill: 'Order Cancelled',
        etaBadge: 'Cancelled',
        headline: 'Delivery stopped · Refund handled per policy',
      };
    }
    if (stageIndex === 0) {
      return {
        pill: 'Order Confirmed · In Store',
        etaBadge: `ETA ${etaMins || 10} mins`,
        headline: 'Store team verifying product availability in Dhule Hub',
      };
    }
    if (stageIndex === 1) {
      return {
        pill: 'Packing in Progress',
        etaBadge: `ETA ${Math.max(4, etaMins - 2)} mins`,
        headline: 'Picking fresh groceries and sealing temperature-safe bags',
      };
    }
    if (stageIndex === 2) {
      return {
        pill: partner ? `Rider Assigned · ${partner.name}` : 'Packed & Ready for Dispatch',
        etaBadge: `ETA ${Math.max(3, etaMins - 4)} mins`,
        headline: partner
          ? `${partner.name} (${partner.vehicleNo}) is picking up your packed order`
          : 'Order packed and awaiting Dhule delivery rider pickup',
      };
    }
    if (stageIndex === 3) {
      return {
        pill: partner ? `En Route · ${partner.name}` : 'Out for Delivery',
        etaBadge: `ETA ${Math.max(2, etaMins || 4)} mins`,
        headline: partner
          ? `${partner.name} is riding toward ${addrLabel} (${addrPin})`
          : `Delivery rider is on the way to ${addrLabel}`,
      };
    }
    return {
      pill: 'Delivered to Doorstep',
      etaBadge: 'Arrived',
      headline: `Delivered safely to ${addrLabel} (${addrPin})`,
    };
  }, [isCancelled, stageIndex, etaMins, partner, addrLabel, addrPin]);

  useEffect(() => {
    if (pulseNonce === 0 || !worldRef.current) return;
    const t = setTimeout(() => {}, 10);
    return () => clearTimeout(t);
  }, [pulseNonce]);

  const firstPartnerName = partner?.name ? partner.name.split(' ')[0] : 'Rider';
  const showScooter = !isCancelled && stageIndex >= 2 && stageIndex <= 3;

  return (
    <div className="map-viewport relative h-[320px] sm:h-[380px] lg:h-[430px] rounded-2xl border border-[#bccbb7]/70 shadow-[0_14px_38px_-8px_rgba(0,103,20,0.12)] select-none">
      {/* Subtle 3D Grid Floor */}
      <div
        className="absolute inset-0 opacity-35 pointer-events-none"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(0,103,20,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,103,20,0.08) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />

      {/* Top-Left Map Controls */}
      <div className="absolute top-3.5 left-3.5 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTopView((v) => !v)}
          className="glass-hud px-3 py-2 rounded-xl flex items-center gap-1.5 text-[12px] font-bold text-[#151d19] hover:bg-white transition-colors"
        >
          <Icon name="3d_rotation" className="text-[16px] text-[#006714]" />
          <span>{topView ? '3D View' : 'Top View'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setTopView(false);
            setPulseNonce((n) => n + 1);
          }}
          aria-label="Recenter map"
          className="glass-hud w-9 h-9 rounded-xl flex items-center justify-center text-[#151d19] hover:bg-white transition-colors"
        >
          <Icon name="my_location" className="text-[17px] text-[#006714]" />
        </button>
      </div>

      {/* Top-Right Telemetry Tag */}
      <div className="absolute top-3.5 right-3.5 z-20 glass-hud px-3.5 py-2 rounded-xl flex items-center gap-2">
        <span
          className={`w-2 h-2 rounded-full ${
            isCancelled ? 'bg-red-500' : stageIndex === 4 ? 'bg-[#006714]' : 'bg-[#006714] animate-pulse'
          }`}
        />
        <span className="text-[11.5px] font-bold text-[#151d19] tracking-tight">{telemetry.pill}</span>
      </div>

      {/* 3D Isometric World */}
      <div className="w-full h-full flex items-center justify-center">
        <div
          ref={worldRef}
          className={`map-world ${topView ? 'top-view' : ''} relative w-[680px] h-[440px] shrink-0`}
        >
          {/* Main Roads */}
          <div className="absolute left-[40px] top-[300px] w-[590px] h-[40px] rounded-full bg-[#e9f0e9] border-2 border-white/80 shadow-inner" />
          <div className="absolute left-[230px] top-[125px] w-[40px] h-[200px] rounded-full bg-[#e9f0e9] border-2 border-white/80" />
          <div className="absolute left-[230px] top-[125px] w-[235px] h-[40px] rounded-full bg-[#e9f0e9] border-2 border-white/80" />
          <div className="absolute left-[425px] top-[125px] w-[40px] h-[200px] rounded-full bg-[#e9f0e9] border-2 border-white/80" />

          {/* Road Labels (Dhule local flavor) */}
          <span className="absolute left-[305px] top-[137px] text-[9px] font-bold tracking-[0.18em] uppercase text-[#567458] pointer-events-none">
            AGRA ROAD · DHULE
          </span>
          <span className="absolute left-[110px] top-[312px] text-[9px] font-bold tracking-[0.18em] uppercase text-[#567458] pointer-events-none">
            STATION RD · {addrPin}
          </span>

          {/* Extruded Neighborhood Blocks & Parks */}
          <div className="building-3d absolute left-[70px] top-[95px] w-[110px] h-[145px] rounded-2xl bg-[#f3f7f3] border border-white/80" />
          <div className="building-3d absolute left-[295px] top-[205px] w-[105px] h-[82px] rounded-2xl bg-[#cbe3c8] border border-white/70 flex items-center justify-center">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#2f6030] opacity-75">
              Dhule Park
            </span>
          </div>
          <div className="building-3d absolute left-[490px] top-[80px] w-[125px] h-[160px] rounded-2xl bg-[#eef3ee] border border-white/80" />
          <div className="building-3d absolute left-[100px] top-[360px] w-[140px] h-[55px] rounded-xl bg-[#f1f5f1] border border-white/80" />
          <div className="building-3d absolute left-[310px] top-[360px] w-[145px] h-[55px] rounded-xl bg-[#f1f5f1] border border-white/80" />

          {/* SVG Route Spline Overlay */}
          <svg
            viewBox="0 0 680 440"
            className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
          >
            <defs>
              <linearGradient id="sssRouteGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#006714" />
                <stop offset="100%" stopColor="#1e7822" />
              </linearGradient>
            </defs>
            {/* Inactive remaining trail */}
            <path
              d="M 105 320 L 210 320 Q 250 320 250 280 L 250 185 Q 250 145 290 145 L 405 145 Q 445 145 445 185 L 445 280 Q 445 320 485 320 L 560 320"
              fill="none"
              stroke="#bfd3bf"
              strokeWidth="8"
              strokeLinecap="round"
            />
            {/* Completed route */}
            <path
              d="M 105 320 L 210 320 Q 250 320 250 280 L 250 185 Q 250 145 290 145 L 405 145 Q 445 145 445 185 L 445 280 Q 445 320 485 320 L 560 320"
              fill="none"
              stroke={isCancelled ? '#dc2626' : 'url(#sssRouteGrad)'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={ROUTE_LENGTH}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 0.8s ease' }}
            />
            {/* Animated dashed flow */}
            {!isCancelled && stageIndex < 4 && (
              <path
                d="M 105 320 L 210 320 Q 250 320 250 280 L 250 185 Q 250 145 290 145 L 405 145 Q 445 145 445 185 L 445 280 Q 445 320 485 320 L 560 320"
                fill="none"
                stroke="#F8CB46"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray="10 10"
                className="route-dash-flow"
              />
            )}
          </svg>

          {/* Store 3D Hub Marker */}
          <div className="absolute left-[75px] top-[285px]">
            <div className="store-3d w-[58px] h-[58px] rounded-2xl bg-gradient-to-br from-[#1e7822] to-[#006714] flex items-center justify-center text-white border border-white/25">
              <Icon name="storefront" className="text-[24px]" />
            </div>
            <div className="billboard-upright absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-full bg-white text-[#151d19] text-[10px] font-bold shadow-md border border-[#d6e0d5]">
              Sudhir Hub
            </div>
          </div>

          {/* Customer Home Beacon */}
          <div className="absolute left-[536px] top-[292px] flex items-center justify-center">
            {!isCancelled && (
              <span className="beacon-ring absolute w-12 h-12 rounded-full bg-[#006714]/25 pointer-events-none" />
            )}
            <div className="building-3d relative w-[48px] h-[48px] rounded-2xl bg-white border-2 border-[#006714] flex items-center justify-center text-[#006714]">
              <Icon name="home_pin" className="text-[22px]" />
            </div>
            <div className="billboard-upright absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-1 rounded-full bg-[#151d19] text-white text-[10px] font-bold shadow-md">
              {addrLabel} ({addrPin})
            </div>
          </div>

          {/* Live Scooter Marker */}
          {showScooter && (
            <div
              className="absolute z-20 transition-all duration-700 ease-out"
              style={{
                left: `${point.x}px`,
                top: `${point.y}px`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <span className="beacon-ring absolute -inset-3 rounded-full bg-[#F8CB46]/45 pointer-events-none" />
              <div className="billboard-upright flex flex-col items-center">
                <div className="mb-1 px-2.5 py-0.5 rounded-full bg-[#F8CB46] text-[#151d19] text-[10px] font-extrabold shadow-md whitespace-nowrap border border-white">
                  {firstPartnerName} · {Math.max(2, etaMins || 4)}m
                </div>
                <div className="scooter-bounce w-11 h-11 rounded-2xl bg-[#006714] text-white border-2 border-white shadow-xl flex items-center justify-center">
                  <Icon name="electric_moped" className="text-[22px]" />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Floating Telemetry HUD */}
      <div className="absolute bottom-3.5 left-3.5 right-3.5 z-20 glass-hud rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#e6f3e4] text-[#006714] flex items-center justify-center shrink-0">
            <Icon name={stageIndex === 4 ? 'task_alt' : 'local_shipping'} className="text-[18px]" />
          </div>
          <div className="min-w-0">
            <p className="text-[12.5px] font-bold text-[#151d19] truncate">{telemetry.headline}</p>
            <p className="text-[11px] text-[#556159] truncate">
              {order?.deliveryAddress?.fullAddress || 'Dhule City Delivery Zone'}
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#006714] text-white text-[11.5px] font-bold tabular-nums shrink-0">
          {telemetry.etaBadge}
        </span>
      </div>
    </div>
  );
}
