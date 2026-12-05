import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { CustomerNavbar } from '../components/CustomerNavbar.jsx';
import { Icon } from '../components/Icon.jsx';

export function CustomerHomePage() {
  const { user } = useAuth();
  const {
    categories,
    products,
    cart,
    wishlistIds,
    searchQuery,
    activeCategory,
    setActiveCategory,
    addToCart,
    updateCartQty,
    toggleWishlist,
  } = useShop();

  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState('default');
  const [maxPrice, setMaxPrice] = useState('');
  const [selectedProduct, setSelectedProduct] = useState(null);

  const cartQtyMap = useMemo(() => {
    const map = {};
    for (const item of cart.items) {
      map[item.productId] = item.quantity;
    }
    return map;
  }, [cart.items]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = products.filter((p) => {
      const catOk = activeCategory === 'all' || p.categorySlug === activeCategory;
      const qOk =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q);
      const stockOk = !inStockOnly || p.isAvailable;
      const priceOk = !maxPrice || p.sellingPrice <= Number(maxPrice);
      return catOk && qOk && stockOk && priceOk;
    });

    if (sortBy === 'price_asc') list = [...list].sort((a, b) => a.sellingPrice - b.sellingPrice);
    else if (sortBy === 'price_desc') list = [...list].sort((a, b) => b.sellingPrice - a.sellingPrice);
    else if (sortBy === 'discount') list = [...list].sort((a, b) => b.discountPct - a.discountPct);
    return list;
  }, [products, activeCategory, searchQuery, inStockOnly, maxPrice, sortBy]);

  const activeCategoryName =
    activeCategory === 'all'
      ? 'All Groceries'
      : categories.find((c) => c.slug === activeCategory)?.name || 'All Groceries';

  return (
    <CustomerNavbar showStickySearch>
      {() => (
        <div className="min-h-screen flex flex-col bg-[#F6F7F5] pb-32 lg:pb-0">
          <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 flex flex-col gap-5 sm:gap-7">
            {/* Clean Commercial Hero Banner */}
            <section
              aria-label="Storefront banner"
              className="rounded-xl overflow-hidden bg-white border border-neutral-200 grid grid-cols-1 md:grid-cols-12 items-center"
            >
              <div className="md:col-span-7 p-4 sm:p-7 flex flex-col gap-2.5 sm:gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-brand-yellow text-neutral-900 text-[11px] font-bold uppercase tracking-wide">
                    <Icon name="bolt" filled className="text-[13px]" />
                    10-Min Delivery · Dhule
                  </span>
                  <span className="text-[12px] font-medium text-neutral-500">
                    PIN codes 424001 & 424002 · Free delivery above ₹199
                  </span>
                </div>
                <h1 className="font-headline text-[24px] sm:text-[32px] leading-tight text-neutral-900">
                  Fresh Farm Produce & Daily Staples
                </h1>
                <p className="text-[13.5px] sm:text-[15px] text-neutral-600 max-w-xl">
                  Handpicked vegetables, chilled Amul dairy, and pantry essentials delivered across Dhule from Sudhir Super Shop.
                </p>
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <a
                    href="#catalog-grid"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-green hover:bg-light-primary text-white text-[13.5px] font-semibold transition-colors"
                  >
                    Shop Now
                    <Icon name="arrow_forward" className="text-[16px]" />
                  </a>
                  <Link
                    to={user ? '/account' : '/login'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-neutral-200 hover:border-brand-green text-neutral-800 text-[13px] font-medium transition-colors"
                  >
                    {user ? `${user.name} · Wallet ₹${user.walletBalance}` : 'Sign in / Register'}
                  </Link>
                </div>
              </div>
              <div className="md:col-span-5 h-40 sm:h-52 md:h-64 bg-neutral-100">
                <img
                  src="/assets/hero-groceries.jpg"
                  alt="Fresh Indian vegetables and Alphonso mangoes"
                  className="w-full h-full object-cover"
                />
              </div>
            </section>

        {/* Category Strip */}
        <section aria-label="Categories" className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-[16px] sm:text-[18px] font-semibold text-neutral-900">
              Shop by Category
            </h2>
            {activeCategory !== 'all' && (
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className="text-[13px] font-semibold text-brand-green hover:underline"
              >
                Show All
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
            {categories.map((cat) => {
              const selected = activeCategory === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(selected ? 'all' : cat.slug)}
                  className={`rounded-lg bg-white p-2.5 sm:p-3 flex items-center gap-3 text-left border transition-colors ${
                    selected
                      ? 'border-brand-green ring-1 ring-brand-green bg-green-50/40'
                      : 'border-neutral-200 hover:border-neutral-300'
                  }`}
                >
                  <img
                    src={cat.image_url}
                    alt={cat.name}
                    className="w-11 h-11 sm:w-14 sm:h-14 rounded-md object-cover bg-neutral-100 shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="text-[13px] sm:text-[14px] font-semibold text-neutral-900 truncate">
                      {cat.name}
                    </h3>
                    <p className="text-[11px] sm:text-[12px] text-neutral-500 truncate">
                      {cat.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Product Grid & Toolbar */}
        <section id="catalog-grid" aria-label="Grocery catalog" className="scroll-mt-36 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-baseline gap-2">
              <h2 className="font-title text-[16px] sm:text-[18px] font-semibold text-neutral-900">
                {activeCategoryName}
              </h2>
              <span className="text-[12px] text-neutral-500 tabular-nums">
                ({filteredProducts.length} items)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-neutral-200 bg-white text-[12px] font-medium text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="rounded text-brand-green focus:ring-brand-green"
                />
                <span>In stock</span>
              </label>

              <select
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                aria-label="Max price"
                className="rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-[12px] font-medium text-neutral-700"
              >
                <option value="">All Prices</option>
                <option value="50">Under ₹50</option>
                <option value="150">Under ₹150</option>
                <option value="300">Under ₹300</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort products"
                className="rounded-md border border-neutral-200 bg-white px-2.5 py-1.5 text-[12px] font-medium text-neutral-700"
              >
                <option value="default">Sort: Featured</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="discount">Highest Discount</option>
              </select>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="rounded-lg bg-white border border-neutral-200 p-10 text-center">
              <p className="text-[15px] font-semibold text-neutral-800">No matching groceries found</p>
              <button
                type="button"
                onClick={() => {
                  setActiveCategory('all');
                  setInStockOnly(false);
                  setMaxPrice('');
                }}
                className="mt-3 px-4 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3.5 items-stretch">
              {filteredProducts.map((p) => {
                const qty = cartQtyMap[p.id] || 0;
                const wished = wishlistIds.includes(p.id);
                const unavailable = !p.isAvailable;

                return (
                  <article
                    key={p.id}
                    className={`h-full rounded-lg bg-white border border-neutral-200 p-2.5 sm:p-3 flex flex-col justify-between gap-2 transition-colors ${
                      unavailable ? 'opacity-70' : 'hover:border-neutral-300'
                    }`}
                  >
                    <div className="flex flex-col gap-1.5">
                      {/* Image Stage */}
                      <div className="relative aspect-square rounded-md bg-[#F8F9FA] p-2 flex items-center justify-center overflow-hidden">
                        {p.discountPct > 0 && (
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-brand-green text-white text-[10px] font-bold">
                            {p.discountPct}% OFF
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleWishlist(p.id)}
                          aria-label={wished ? 'Remove from wishlist' : 'Save to wishlist'}
                          className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center bg-white/90 border border-neutral-200 ${
                            wished ? 'text-red-500' : 'text-neutral-400 hover:text-red-500'
                          }`}
                        >
                          <Icon name="favorite" filled={wished} className="text-[14px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedProduct(p)}
                          className="w-full h-full flex items-center justify-center focus:outline-none"
                        >
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="w-full h-full object-contain"
                          />
                        </button>
                      </div>

                      {/* Delivery + Low Stock */}
                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700 text-[10px] font-semibold">
                          <Icon name="schedule" className="text-[11px] text-brand-green" />
                          10 MINS
                        </span>
                        {p.isLowStock && p.isAvailable && (
                          <span className="text-[10px] font-semibold text-amber-700">
                            {p.stockQty} left
                          </span>
                        )}
                      </div>

                      {/* Title & Pack Size */}
                      <button
                        type="button"
                        onClick={() => setSelectedProduct(p)}
                        className="text-left focus:outline-none"
                      >
                        <h3 className="text-[13px] font-semibold text-neutral-900 leading-snug line-clamp-2 min-h-[36px] hover:text-brand-green">
                          {p.name}
                        </h3>
                      </button>
                      <p className="text-[12px] text-neutral-500">{p.packSize}</p>
                    </div>

                    {/* Price & ADD / Stepper */}
                    <footer className="flex items-end justify-between gap-1.5 pt-1">
                      <div className="flex flex-col leading-tight min-w-0">
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className="text-[14px] font-bold text-neutral-900 tabular-nums">
                            ₹{p.sellingPrice}
                          </span>
                          {(p.strikePrice || p.mrp > p.sellingPrice) && (
                            <span className="text-[11px] text-neutral-400 line-through tabular-nums">
                              ₹{p.strikePrice || p.mrp}
                            </span>
                          )}
                        </div>
                        {p.unitSavings > 0 && (
                          <span className="text-[10.5px] font-semibold text-brand-green tabular-nums truncate">
                            You Save ₹{p.unitSavings}
                          </span>
                        )}
                      </div>

                      {unavailable ? (
                        <span className="px-2 py-1 rounded bg-neutral-100 text-neutral-500 text-[10px] font-semibold">
                          {p.isExpired ? 'Expired' : 'Sold Out'}
                        </span>
                      ) : qty <= 0 ? (
                        <button
                          type="button"
                          onClick={() => addToCart(p.id, 1)}
                          className="px-3.5 py-1.5 rounded-md border border-brand-green bg-green-50/40 text-brand-green text-[12px] font-bold hover:bg-brand-green hover:text-white transition-colors"
                        >
                          ADD
                        </button>
                      ) : (
                        <div className="inline-flex items-center rounded-md bg-brand-green text-white h-8 overflow-hidden">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => updateCartQty(p.id, qty - 1)}
                            className="w-7 h-full flex items-center justify-center hover:bg-light-primary"
                          >
                            <Icon name="remove" className="text-[14px]" />
                          </button>
                          <span className="w-5 text-center text-[12px] font-bold tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => updateCartQty(p.id, qty + 1)}
                            className="w-7 h-full flex items-center justify-center hover:bg-light-primary"
                          >
                            <Icon name="add" className="text-[14px]" />
                          </button>
                        </div>
                      )}
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Product Detail Modal */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            className="bg-white rounded-t-2xl sm:rounded-xl max-w-lg w-full p-5 border border-neutral-200 shadow-xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3.5">
                <img
                  src={selectedProduct.imageUrl}
                  alt={selectedProduct.name}
                  className="w-20 h-20 rounded-lg bg-[#F8F9FA] p-1.5 object-contain border border-neutral-200 shrink-0"
                />
                <div>
                  <span className="font-mono text-[11px] text-neutral-400">{selectedProduct.sku}</span>
                  <h3 className="font-title text-[18px] font-semibold text-neutral-900">
                    {selectedProduct.name}
                  </h3>
                  <p className="text-[13px] text-neutral-500">
                    {selectedProduct.packSize} · {selectedProduct.categoryName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="p-1.5 rounded-full hover:bg-neutral-100"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>

            <p className="text-[13.5px] text-neutral-600 mb-4">
              {selectedProduct.description || 'Quality-checked daily grocery essential from Sudhir Super Shop.'}
            </p>

            <div className="grid grid-cols-2 gap-3 mb-4">
              <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
                <div className="text-[11px] font-semibold text-neutral-500 uppercase">Price</div>
                <div className="text-[18px] font-bold text-neutral-900 tabular-nums mt-0.5 flex flex-wrap items-baseline gap-2">
                  <span>₹{selectedProduct.sellingPrice}</span>
                  {(selectedProduct.strikePrice || selectedProduct.mrp > selectedProduct.sellingPrice) && (
                    <span className="text-[13px] font-normal line-through text-neutral-400">
                      ₹{selectedProduct.strikePrice || selectedProduct.mrp}
                    </span>
                  )}
                </div>
                {selectedProduct.unitSavings > 0 && (
                  <div className="text-[11.5px] font-semibold text-brand-green mt-0.5">
                    {selectedProduct.discountPct}% OFF · You Save ₹{selectedProduct.unitSavings}
                  </div>
                )}
              </div>
              <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
                <div className="text-[11px] font-semibold text-neutral-500 uppercase">Stock & Expiry</div>
                <div className="text-[14px] font-semibold text-neutral-900 mt-0.5">
                  {selectedProduct.isAvailable ? `${selectedProduct.stockQty} available` : 'Unavailable'}
                </div>
                {selectedProduct.expiryDate && (
                  <div className="font-mono text-[11px] text-neutral-500">
                    Exp: {selectedProduct.expiryDate}
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 mb-4">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-[12px] font-semibold text-neutral-800">Return & Exchange Policy:</span>
                <span className="px-2 py-0.5 rounded bg-white border border-neutral-200 text-[11px] font-medium">
                  {selectedProduct.isRefundable ? 'Refundable' : 'Non-Refundable'}
                </span>
                <span className="px-2 py-0.5 rounded bg-white border border-neutral-200 text-[11px] font-medium">
                  {selectedProduct.isExchangeable ? 'Exchangeable' : 'No Exchange'}
                </span>
              </div>
              <p className="text-[12px] text-neutral-600">{selectedProduct.returnPolicyText}</p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="px-4 py-2 rounded-lg border border-neutral-200 text-[13px] font-medium"
              >
                Close
              </button>
              {selectedProduct.isAvailable && (
                <button
                  type="button"
                  onClick={async () => {
                    await addToCart(selectedProduct.id, 1);
                    setSelectedProduct(null);
                  }}
                  className="px-5 py-2 rounded-lg bg-brand-green text-white text-[13px] font-semibold"
                >
                  Add to Cart · ₹{selectedProduct.sellingPrice}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <footer className="hidden lg:block bg-white border-t border-neutral-200 mt-auto">
        <div className="max-w-7xl mx-auto px-6 py-5 flex items-center justify-between text-[13px] text-neutral-600">
          <div className="flex items-center gap-2.5">
            <img src="/assets/logo.png" alt="Sudhir Super Shop" className="w-7 h-7 rounded-md object-cover" />
            <span>Sudhir Super Shop · Express delivery in Dhule (424001 & 424002).</span>
          </div>
          <div className="flex items-center gap-5 font-medium">
            <Link to="/" className="hover:text-brand-green">Catalog</Link>
            <Link to="/checkout" className="hover:text-brand-green">Checkout</Link>
            <Link to="/track" className="hover:text-brand-green">Orders & Tracking</Link>
            <Link to="/notifications" className="hover:text-brand-green">Notifications</Link>
            <Link to="/account" className="hover:text-brand-green">Account</Link>
          </div>
        </div>
      </footer>
        </div>
      )}
    </CustomerNavbar>
  );
}
