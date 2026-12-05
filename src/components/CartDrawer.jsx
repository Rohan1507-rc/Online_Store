import React from 'react';
import { Link } from 'react-router-dom';
import { useShop } from '../context/ShopContext.jsx';
import { Icon } from './Icon.jsx';

export function CartDrawer({ open, onClose }) {
  const { cart, updateCartQty, confirmCartPrices } = useShop();

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        aria-label="Shopping cart drawer"
        className="relative z-10 w-full max-w-md bg-white h-full flex flex-col border-l border-neutral-200 shadow-xl"
      >
        <header className="px-4 py-3.5 border-b border-neutral-200 flex items-center justify-between bg-white">
          <div>
            <h2 className="font-title text-[16px] font-semibold text-neutral-900">
              My Cart ({cart.totalItems})
            </h2>
            <p className="text-[12px] text-brand-green font-medium flex items-center gap-1">
              <Icon name="bolt" filled className="text-[14px]" />
              Delivery in 10 minutes
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cart"
            className="w-8 h-8 rounded-full hover:bg-neutral-100 flex items-center justify-center text-neutral-600"
          >
            <Icon name="close" className="text-[20px]" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 bg-[#F6F7F5]">
          {cart.hasPriceChanges && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 flex flex-col gap-2">
              <div className="flex items-start gap-2 text-amber-900 text-[13px] font-semibold">
                <Icon name="price_change" className="text-[18px] shrink-0 mt-0.5" />
                <span>Price changed on {cart.priceChanges.length} item(s). Confirm before payment:</span>
              </div>
              {cart.priceChanges.map((ch) => (
                <div key={ch.productId} className="flex justify-between text-[12px] text-amber-900 bg-white/80 px-2.5 py-1.5 rounded">
                  <span className="truncate pr-2">{ch.productName}</span>
                  <span className="font-mono shrink-0">
                    <span className="line-through text-neutral-400 mr-1.5">₹{ch.oldPrice}</span>
                    <span className="text-red-600 font-bold">₹{ch.newPrice}</span>
                  </span>
                </div>
              ))}
              <button
                type="button"
                onClick={confirmCartPrices}
                className="w-full py-1.5 rounded bg-brand-green text-white text-[12px] font-semibold hover:bg-light-primary"
              >
                Confirm New Prices
              </button>
            </div>
          )}

          {cart.items.length === 0 ? (
            <div className="bg-white rounded-lg border border-neutral-200 p-8 text-center my-auto">
              <Icon name="shopping_basket" className="text-[40px] text-neutral-300 mb-2" />
              <p className="text-[15px] font-semibold text-neutral-800">Your cart is empty</p>
              <p className="text-[13px] text-neutral-500 mt-1">
                Add fresh dairy, produce, or daily staples to start.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-lg border border-neutral-200 divide-y divide-neutral-100">
              {cart.items.map((item) => (
                <div key={item.productId} className="p-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={item.product.imageUrl}
                      alt={item.product.name}
                      className="w-12 h-12 rounded bg-neutral-50 border border-neutral-200 object-contain p-1 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-neutral-900 truncate">
                        {item.product.name}
                      </div>
                      <div className="text-[12px] text-neutral-500 flex flex-wrap items-center gap-1.5">
                        <span>{item.product.packSize} ·</span>
                        {item.product.strikePrice && item.product.strikePrice > item.livePrice && (
                          <span className="line-through text-neutral-400">₹{item.product.strikePrice}</span>
                        )}
                        <span className="font-semibold text-neutral-800">₹{item.livePrice}</span>
                        {item.linePromoSavings > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-green-50 text-brand-green text-[10px] font-semibold">
                            Save ₹{item.linePromoSavings}
                          </span>
                        )}
                      </div>
                      {item.issue && (
                        <div className="text-[11px] text-red-600 font-medium">{item.issue}</div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="inline-flex items-center rounded bg-brand-green text-white h-7">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.quantity - 1)}
                        className="w-6 h-full flex items-center justify-center hover:bg-light-primary rounded-l"
                        aria-label="Decrease"
                      >
                        <Icon name="remove" className="text-[14px]" />
                      </button>
                      <span className="w-6 text-center text-[12px] font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.quantity + 1)}
                        className="w-6 h-full flex items-center justify-center hover:bg-light-primary rounded-r"
                        aria-label="Increase"
                      >
                        <Icon name="add" className="text-[14px]" />
                      </button>
                    </div>
                    <span className="w-12 text-right text-[13px] font-semibold tabular-nums text-neutral-900">
                      ₹{item.lineTotal}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {cart.items.length > 0 && (
            <div className="bg-white rounded-lg border border-neutral-200 p-3.5 text-[13px] flex flex-col gap-1.5">
              <div className="flex justify-between text-neutral-600">
                <span>Items total</span>
                <span className="tabular-nums text-neutral-900 font-medium">₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-neutral-600">
                <span>Delivery fee</span>
                <span className="text-brand-green font-semibold">FREE</span>
              </div>
              {cart.totalSavings > 0 && (
                <div className="flex justify-between text-brand-green font-semibold">
                  <span>Total Savings</span>
                  <span className="tabular-nums">-₹{cart.totalSavings}</span>
                </div>
              )}
              <div className="flex justify-between text-neutral-600">
                <span>Handling fee</span>
                <span className="tabular-nums">₹{cart.handlingFee}</span>
              </div>
              <div className="border-t border-neutral-200 pt-2 mt-1 flex justify-between font-semibold text-[14px] text-neutral-900">
                <span>Grand Total</span>
                <span className="tabular-nums">₹{cart.grandTotal}</span>
              </div>
            </div>
          )}
        </div>

        {cart.items.length > 0 && (
          <footer className="p-3.5 border-t border-neutral-200 bg-white">
            <Link
              to="/checkout"
              onClick={onClose}
              className="w-full py-3 px-4 rounded-lg bg-brand-green hover:bg-light-primary text-white flex items-center justify-between font-semibold text-[14px] transition-colors"
            >
              <span className="tabular-nums">₹{cart.grandTotal} · TOTAL</span>
              <span className="inline-flex items-center gap-1">
                Proceed to Checkout
                <Icon name="arrow_forward" className="text-[17px]" />
              </span>
            </Link>
          </footer>
        )}
      </aside>
    </div>
  );
}
