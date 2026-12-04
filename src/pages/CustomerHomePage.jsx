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
      ? 'All Categories'
      : categories.find((c) => c.slug === activeCategory)?.name || 'All Categories';

  return (
    <div className="min-h-screen flex flex-col bg-light-background pb-24 lg:pb-0">
      <CustomerNavbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-gutter-md lg:px-gutter-lg py-gutter-lg flex flex-col gap-section">
        {/* Promotional Hero Banner (preserved from Stitch) */}
        <section
          aria-label="Promotional banner"
          className="relative rounded-lg overflow-hidden bg-brand-yellow border border-light-outline-variant grid grid-cols-1 lg:grid-cols-12 items-center"
        >
          <div className="lg:col-span-6 p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-md">
            <span className="inline-flex items-center gap-1.5 w-fit px-3 py-1 rounded-full bg-light-surface text-light-on-surface font-label text-label-md whitespace-nowrap">
              <Icon name="local_shipping" filled className="text-[16px] text-brand-green" />
              <span>FREE DELIVERY ABOVE ₹199</span>
            </span>
            <h1 className="font-headline text-display-lg-mobile lg:text-display-lg text-on-brand-yellow text-balance">
              Fresh Farm Produce & Daily Staples in 10 Mins
            </h1>
            <p className="font-body text-body-lg text-on-brand-yellow max-w-prose">
              Handpicked Indian vegetables, Amul dairy, and pantry essentials delivered straight from Sudhir Super Shop.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#catalog-grid"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-brand-green text-on-brand-green hover:bg-light-primary transition-colors font-label text-label-lg whitespace-nowrap"
              >
                <span>Shop Fresh Deals</span>
                <Icon name="arrow_forward" className="text-[18px]" />
              </a>
              <Link
                to="/account"
                className="font-mono text-mono-md text-on-brand-yellow px-3 py-2 rounded bg-brand-yellow-soft border border-light-outline-variant whitespace-nowrap hover:bg-light-surface"
              >
                {user ? `Signed in: ${user.name}` : 'Sign in for 6 Roles'}
              </Link>
            </div>
          </div>
          <div className="lg:col-span-6 h-full">
            <img
              src="/assets/fresh-indian-vegetables-mangoes-and-daily-greens.jpg"
              alt="Fresh Indian vegetables, mangoes, and daily greens"
              className="w-full h-48 lg:h-80 object-cover"
            />
          </div>
        </section>

        {/* Secondary Promo Strip (preserved from Stitch) */}
        <section aria-label="Quick offers" className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          <button
            type="button"
            onClick={() => setActiveCategory('dairy')}
            className="text-left rounded-md bg-brand-green text-on-brand-green p-gutter-md flex items-center justify-between gap-3 hover:opacity-95 transition-opacity"
          >
            <div className="flex flex-col gap-1 min-w-0">
              <span className="font-label text-label-md text-on-brand-green">DAIRY & MORNINGS</span>
              <h2 className="font-headline text-headline-md text-on-brand-green">Fresh Milk & Paneer</h2>
              <p className="font-body text-body-md text-on-brand-green">Chilled delivery in 10 mins</p>
            </div>
            <Icon name="egg_alt" className="text-[36px] text-on-brand-green shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setActiveCategory('produce')}
            className="text-left rounded-md bg-light-surface border border-light-outline-variant p-gutter-md flex items-center justify-between gap-3 hover:border-brand-green transition-colors"
          >
            <div className="flex flex-col gap-1 min-w-0">
              <span className="font-label text-label-md text-brand-green">MANGO SEASON</span>
              <h2 className="font-headline text-headline-md text-light-on-surface">Ratnagiri Alphonso</h2>
              <p className="font-body text-body-md text-light-on-surface-variant">Naturally ripened · 4 pcs ₹349</p>
            </div>
            <Icon name="eco" className="text-[36px] text-warning shrink-0" />
          </button>

          <Link
            to="/account"
            className="rounded-md bg-brand-yellow-soft border border-light-outline-variant p-gutter-md flex items-center justify-between gap-3 hover:border-brand-green transition-colors"
          >
            <div className="flex flex-col gap-1 min-w-0">
              <span className="font-label text-label-md text-on-brand-yellow-soft">SUDHIR CASH</span>
              <h2 className="font-headline text-headline-md text-on-brand-yellow-soft tabular-nums">
                ₹{user ? user.walletBalance : 240} Wallet Balance
              </h2>
              <p className="font-body text-body-md text-on-brand-yellow-soft">View orders, wishlist & returns</p>
            </div>
            <Icon name="account_balance_wallet" className="text-[36px] text-brand-green shrink-0" />
          </Link>
        </section>

        {/* Shop by Category */}
        <section aria-label="Shop by category" className="flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-headline-lg text-light-on-surface">Shop by Category</h2>
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className="font-label text-label-lg text-brand-green hover:underline whitespace-nowrap"
            >
              View All Items
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
            {categories.map((cat) => {
              const selected = activeCategory === cat.slug;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(selected ? 'all' : cat.slug)}
                  className={`rounded-md bg-light-surface border p-3 lg:p-4 transition-colors duration-state-change flex items-center gap-3 text-left ${
                    selected ? 'border-2 border-brand-green bg-brand-green-soft/40' : 'border-light-outline-variant hover:border-brand-green'
                  }`}
                >
                  <img
                    src={cat.image_url}
                    alt={cat.name}
                    className="w-12 h-12 lg:w-16 lg:h-16 rounded object-cover shrink-0"
                  />
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <h3 className="font-title text-title-md text-light-on-surface truncate">{cat.name}</h3>
                    <p className="font-label text-label-sm text-light-on-surface-variant truncate">
                      {cat.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Grocery Product Grid */}
        <section id="catalog-grid" aria-label="Grocery products" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="font-headline text-headline-lg text-light-on-surface">
                Daily Indian Essentials
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-brand-yellow-soft text-on-brand-yellow-soft font-label text-label-sm whitespace-nowrap">
                {activeCategoryName}
              </span>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-md cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="rounded text-brand-green focus:ring-brand-green"
                />
                <span>In-Stock Only</span>
              </label>
              <select
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                aria-label="Filter by max price"
                className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-label text-label-md"
              >
                <option value="">Any Price</option>
                <option value="50">Under ₹50</option>
                <option value="150">Under ₹150</option>
                <option value="300">Under ₹300</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort products"
                className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-label text-label-md"
              >
                <option value="default">Featured</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="discount">Highest Discount</option>
              </select>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="rounded-md bg-light-surface border border-light-outline-variant p-10 text-center">
              <Icon name="search_off" className="text-[40px] text-light-outline mb-2" />
              <p className="font-title text-title-md text-light-on-surface">No products match your filter</p>
              <button
                type="button"
                onClick={() => {
                  setActiveCategory('all');
                  setInStockOnly(false);
                  setMaxPrice('');
                }}
                className="mt-3 px-4 py-2 rounded bg-brand-green text-white font-label text-label-md"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-md items-stretch">
              {filteredProducts.map((p) => {
                const qty = cartQtyMap[p.id] || 0;
                const wished = wishlistIds.includes(p.id);
                const unavailable = !p.isAvailable;

                return (
                  <article
                    key={p.id}
                    className={`h-full rounded-md bg-light-surface border border-light-outline-variant p-3 transition-colors duration-state-change flex flex-col justify-between gap-2.5 ${
                      unavailable ? 'opacity-75' : 'hover:border-brand-green'
                    }`}
                  >
                    <div className="flex flex-col gap-2">
                      <div className="relative rounded bg-light-surface-container-low p-2 flex items-center justify-center">
                        {(p.badgeText || p.discountPct > 0) && (
                          <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-sm bg-brand-yellow text-on-brand-yellow font-label text-[10px]">
                            {p.badgeText || `${p.discountPct}% OFF`}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleWishlist(p.id)}
                          aria-label={wished ? 'Remove from wishlist' : 'Add to wishlist'}
                          className={`absolute top-1.5 right-1.5 w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                            wished
                              ? 'bg-light-error-container text-light-error'
                              : 'bg-white/80 text-light-outline hover:text-light-error'
                          }`}
                        >
                          <Icon name="favorite" filled={wished} className="text-[16px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedProduct(p)}
                          className="focus:outline-none"
                        >
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="w-28 h-28 object-contain"
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 w-fit px-1.5 py-0.5 rounded-sm bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
                          <Icon name="schedule" className="text-[12px] text-brand-green" />
                          <span>10 MINS</span>
                        </span>
                        {p.isLowStock && p.isAvailable && (
                          <span className="font-label text-[10px] text-warning">
                            Only {p.stockQty} left
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedProduct(p)}
                        className="text-left focus:outline-none"
                      >
                        <h3 className="font-title text-title-md text-light-on-surface line-clamp-2 hover:text-brand-green">
                          {p.name}
                        </h3>
                      </button>
                      <p className="font-label text-label-md text-light-on-surface-variant">
                        {p.packSize}
                      </p>
                    </div>

                    <footer className="flex items-center justify-between gap-2 pt-1">
                      <div className="flex flex-col">
                        <span className="font-title text-title-md text-light-on-surface tabular-nums">
                          ₹{p.sellingPrice}
                        </span>
                        {p.mrp > p.sellingPrice && (
                          <span className="font-label text-label-sm text-light-on-surface-variant line-through tabular-nums">
                            ₹{p.mrp}
                          </span>
                        )}
                      </div>

                      {unavailable ? (
                        <span className="px-2 py-1 rounded bg-light-surface-container-high text-light-on-surface-variant font-label text-[11px]">
                          {p.isExpired ? 'EXPIRED' : 'OUT OF STOCK'}
                        </span>
                      ) : qty <= 0 ? (
                        <button
                          type="button"
                          onClick={() => addToCart(p.id, 1)}
                          className="px-3.5 py-1.5 rounded border border-brand-green bg-light-surface text-brand-green font-label text-label-md hover:bg-brand-green hover:text-on-brand-green transition-colors"
                        >
                          ADD
                        </button>
                      ) : (
                        <div className="inline-flex items-center rounded bg-brand-green text-on-brand-green overflow-hidden">
                          <button
                            type="button"
                            aria-label="Decrease quantity"
                            onClick={() => updateCartQty(p.id, qty - 1)}
                            className="w-7 h-7 flex items-center justify-center hover:bg-light-primary"
                          >
                            <Icon name="remove" className="text-[15px]" />
                          </button>
                          <span className="w-6 text-center font-label text-label-md tabular-nums">
                            {qty}
                          </span>
                          <button
                            type="button"
                            aria-label="Increase quantity"
                            onClick={() => updateCartQty(p.id, qty + 1)}
                            className="w-7 h-7 flex items-center justify-center hover:bg-light-primary"
                          >
                            <Icon name="add" className="text-[15px]" />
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

      {/* Product Detail & Return Policy Modal */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setSelectedProduct(null)}
        >
          <div
            className="bg-light-surface rounded-lg max-w-lg w-full p-6 border border-light-outline-variant shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <img
                  src={selectedProduct.imageUrl}
                  alt={selectedProduct.name}
                  className="w-20 h-20 rounded bg-light-surface-container-low p-1.5 object-contain border border-light-outline-variant"
                />
                <div>
                  <span className="font-mono text-[11px] text-light-outline">{selectedProduct.sku}</span>
                  <h3 className="font-headline text-headline-md text-light-on-surface">
                    {selectedProduct.name}
                  </h3>
                  <p className="font-label text-label-md text-light-on-surface-variant">
                    {selectedProduct.packSize} · {selectedProduct.categoryName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="p-1.5 rounded hover:bg-light-surface-container"
              >
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>

            <p className="font-body text-body-md text-light-on-surface-variant mb-4">
              {selectedProduct.description || 'Fresh quality-checked grocery item from Sudhir Super Shop.'}
            </p>

            <div className="grid grid-cols-2 gap-3 mb-4 text-body-md">
              <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
                <div className="font-label text-label-sm text-light-on-surface-variant">Price</div>
                <div className="font-headline text-headline-md text-light-on-surface tabular-nums">
                  ₹{selectedProduct.sellingPrice}{' '}
                  {selectedProduct.mrp > selectedProduct.sellingPrice && (
                    <span className="text-body-md line-through text-light-outline">
                      ₹{selectedProduct.mrp}
                    </span>
                  )}
                </div>
              </div>
              <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
                <div className="font-label text-label-sm text-light-on-surface-variant">Availability & Expiry</div>
                <div className="font-title text-title-md text-light-on-surface">
                  {selectedProduct.isAvailable ? `${selectedProduct.stockQty} in stock` : 'Unavailable'}
                </div>
                {selectedProduct.expiryDate && (
                  <div className="font-mono text-[11px] text-light-on-surface-variant">
                    Exp: {selectedProduct.expiryDate}
                  </div>
                )}
              </div>
            </div>

            <div className="p-3 rounded bg-brand-yellow-soft border border-brand-yellow mb-4">
              <div className="font-title text-label-lg text-on-brand-yellow-soft mb-1">
                Return & Exchange Policy
              </div>
              <div className="flex flex-wrap gap-2 mb-1.5">
                <span className="px-2 py-0.5 rounded-full bg-white text-light-on-surface font-label text-label-sm">
                  {selectedProduct.isRefundable ? 'Refundable' : 'Non-Refundable'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white text-light-on-surface font-label text-label-sm">
                  {selectedProduct.isExchangeable ? 'Exchange Eligible' : 'No Exchange'}
                </span>
              </div>
              <p className="font-body text-label-md text-on-brand-yellow-soft">
                {selectedProduct.returnPolicyText}
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md"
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
                  className="px-5 py-2 rounded bg-brand-green text-white font-label text-label-lg"
                >
                  Add to Basket · ₹{selectedProduct.sellingPrice}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Shared Footer */}
      <footer className="bg-light-surface border-t border-light-outline-variant mt-auto">
        <div className="max-w-7xl mx-auto px-gutter-lg py-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img src="/assets/logo.png" alt="Sudhir Super Shop" className="w-8 h-8 rounded-full object-cover" />
            <span className="font-body text-body-md text-light-on-surface-variant">
              Sudhir Super Shop · Fresh groceries delivered in 10 minutes across Bengaluru.
            </span>
          </div>
          <div className="flex items-center gap-6 font-label text-label-md text-light-on-surface-variant">
            <Link to="/" className="hover:text-brand-green">Catalog</Link>
            <Link to="/checkout" className="hover:text-brand-green">Cart</Link>
            <Link to="/track" className="hover:text-brand-green">Live Tracking</Link>
            <Link to="/account" className="hover:text-brand-green">Account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
