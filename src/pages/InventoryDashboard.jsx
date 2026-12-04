import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { useShop } from '../context/ShopContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';

export function InventoryDashboard() {
  const { showToast, refreshCatalog } = useShop();
  const [activeTab, setActiveTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [alerts, setAlerts] = useState({ lowStockCount: 0, expiredCount: 0, expiringSoonCount: 0, lowStock: [], expired: [], expiringSoon: [] });
  const [categories, setCategories] = useState([]);
  const [stockHistory, setStockHistory] = useState([]);
  const [damagedRecords, setDamagedRecords] = useState([]);

  // Add/Edit Product Modal
  const [productModal, setProductModal] = useState(null);
  const [form, setForm] = useState({
    sku: '',
    name: '',
    categoryId: 1,
    packSize: '',
    description: '',
    imageUrl: '/assets/atta-rice-and-dal.jpg',
    mrp: 100,
    sellingPrice: 90,
    stockQty: 20,
    lowStockThreshold: 10,
    isInStock: true,
    mfgDate: '',
    expiryDate: '',
  });

  // Damaged / Expired form
  const [deForm, setDeForm] = useState({
    productId: '',
    recordType: 'expired',
    quantity: 1,
    batchNote: '',
    deductFromStock: true,
  });

  // New Category form
  const [catName, setCatName] = useState('');
  const [catSub, setCatSub] = useState('');

  const loadAll = useCallback(async () => {
    const [prodRes, catRes, histRes, deRes] = await Promise.all([
      apiFetch('/api/inventory/products'),
      apiFetch('/api/inventory/categories'),
      apiFetch('/api/inventory/stock-history'),
      apiFetch('/api/inventory/damaged-expired'),
    ]);
    setProducts(prodRes.products || []);
    setAlerts(prodRes.alerts || {});
    setCategories(catRes.categories || []);
    setStockHistory(histRes.history || []);
    setDamagedRecords(deRes.records || []);
    if (prodRes.products?.[0] && !deForm.productId) {
      setDeForm((f) => ({ ...f, productId: prodRes.products[0].id }));
    }
  }, [deForm.productId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openCreateModal = () => {
    setProductModal('create');
    setForm({
      sku: `SSS-NEW-${String(Math.floor(100 + Math.random() * 900))}`,
      name: '',
      categoryId: categories[0]?.id || 1,
      packSize: '',
      description: '',
      imageUrl: '/assets/atta-rice-and-dal.jpg',
      mrp: 100,
      sellingPrice: 90,
      stockQty: 25,
      lowStockThreshold: 10,
      isInStock: true,
      mfgDate: new Date().toISOString().slice(0, 10),
      expiryDate: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
    });
  };

  const openEditModal = (p) => {
    setProductModal(p);
    setForm({
      sku: p.sku,
      name: p.name,
      categoryId: p.categoryId,
      packSize: p.packSize,
      description: p.description,
      imageUrl: p.imageUrl,
      mrp: p.mrp,
      sellingPrice: p.sellingPrice,
      stockQty: p.stockQty,
      lowStockThreshold: p.lowStockThreshold,
      isInStock: p.isInStock,
      mfgDate: p.mfgDate || '',
      expiryDate: p.expiryDate || '',
    });
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    try {
      if (productModal === 'create') {
        await apiFetch('/api/inventory/products', { method: 'POST', body: form });
        showToast('Product added to catalog', 'success');
      } else {
        await apiFetch(`/api/inventory/products/${productModal.id}`, {
          method: 'PATCH',
          body: form,
        });
        showToast('Product details updated', 'success');
      }
      setProductModal(null);
      await Promise.all([loadAll(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const adjustStock = async (p, newQty, reason = 'Inventory adjustment') => {
    try {
      await apiFetch(`/api/inventory/products/${p.id}/stock`, {
        method: 'PATCH',
        body: { stockQty: Math.max(0, newQty), reason },
      });
      showToast(`Stock updated for ${p.name}`, 'success');
      await Promise.all([loadAll(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const toggleInStock = async (p) => {
    try {
      await apiFetch(`/api/inventory/products/${p.id}`, {
        method: 'PATCH',
        body: { isInStock: !p.isInStock },
      });
      await Promise.all([loadAll(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRecordDamagedExpired = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/inventory/damaged-expired', {
        method: 'POST',
        body: deForm,
      });
      showToast('Batch record logged', 'success');
      setDeForm((f) => ({ ...f, quantity: 1, batchNote: '' }));
      await Promise.all([loadAll(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/inventory/categories', {
        method: 'POST',
        body: { name: catName, subtitle: catSub },
      });
      setCatName('');
      setCatSub('');
      showToast('Category added', 'success');
      await Promise.all([loadAll(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const navItems = [
    { id: 'products', label: 'Products & Stock', icon: 'inventory_2' },
    {
      id: 'alerts',
      label: 'Low Stock & Expiry',
      icon: 'warning',
      badge: (alerts.lowStockCount || 0) + (alerts.expiredCount || 0) + (alerts.expiringSoonCount || 0),
    },
    { id: 'damaged', label: 'Expired & Damaged', icon: 'report_problem' },
    { id: 'categories', label: 'Categories', icon: 'category' },
    { id: 'history', label: 'Stock History', icon: 'history' },
  ];

  return (
    <StaffShell
      title="Inventory Manager Dashboard"
      subtitle="Manage grocery stock, expiry dates, availability, categories & write-offs"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <div className="rounded-md bg-light-surface border border-light-outline-variant p-4">
          <div className="font-label text-label-sm text-light-on-surface-variant">TOTAL SKUs</div>
          <div className="font-headline text-headline-lg tabular-nums">{products.length}</div>
        </div>
        <div className="rounded-md bg-brand-yellow-soft border border-brand-yellow p-4">
          <div className="font-label text-label-sm text-on-brand-yellow-soft">LOW STOCK ALERTS</div>
          <div className="font-headline text-headline-lg tabular-nums">{alerts.lowStockCount || 0}</div>
        </div>
        <div className="rounded-md bg-light-error-container border border-light-error p-4">
          <div className="font-label text-label-sm text-light-on-error-container">EXPIRED PRODUCTS</div>
          <div className="font-headline text-headline-lg tabular-nums">{alerts.expiredCount || 0}</div>
        </div>
        <div className="rounded-md bg-brand-green-soft border border-brand-green p-4">
          <div className="font-label text-label-sm text-on-brand-green-soft">EXPIRING IN 7 DAYS</div>
          <div className="font-headline text-headline-lg tabular-nums">{alerts.expiringSoonCount || 0}</div>
        </div>
      </div>

      {activeTab === 'products' && (
        <div className="rounded-md bg-light-surface border border-light-outline-variant overflow-hidden">
          <div className="px-4 py-3 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-title text-title-lg">Grocery Inventory</h2>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-brand-green text-white font-label text-label-md"
            >
              <Icon name="add" className="text-[18px]" />
              Add Product
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm text-light-on-surface-variant uppercase">
                <tr>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Price</th>
                  <th className="px-4 py-2.5">Stock Qty</th>
                  <th className="px-4 py-2.5">Expiry Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant text-body-md">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-light-surface-container-low">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <img src={p.imageUrl} alt={p.name} className="w-10 h-10 rounded object-contain bg-light-surface-container-low" />
                        <div>
                          <div className="font-title text-label-lg">{p.name}</div>
                          <div className="font-mono text-[11px] text-light-outline">
                            {p.sku} · {p.packSize}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-label text-label-md">{p.categoryName}</td>
                    <td className="px-4 py-3 tabular-nums">₹{p.sellingPrice}</td>
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => adjustStock(p, p.stockQty - 1, 'Quick decrement')}
                          className="w-7 h-7 rounded border border-light-outline-variant hover:border-brand-green"
                        >
                          -
                        </button>
                        <span
                          className={`w-10 text-center font-mono font-bold tabular-nums ${
                            p.stockQty <= p.lowStockThreshold ? 'text-light-error' : ''
                          }`}
                        >
                          {p.stockQty}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustStock(p, p.stockQty + 5, 'Quick restock (+5)')}
                          className="w-8 h-7 rounded border border-light-outline-variant hover:border-brand-green text-label-sm"
                        >
                          +5
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px]">
                      {p.expiryDate || '—'}
                      {p.isExpired && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-light-error text-white text-[10px]">
                          EXPIRED
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggleInStock(p)}
                        className={`px-2.5 py-1 rounded-full font-label text-label-sm ${
                          p.isAvailable
                            ? 'bg-brand-green-soft text-on-brand-green-soft'
                            : 'bg-light-error-container text-light-on-error-container'
                        }`}
                      >
                        {p.isAvailable ? 'In Stock' : p.isExpired ? 'Blocked (Expired)' : 'Out of Stock'}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="px-3 py-1 rounded border border-light-outline-variant hover:border-brand-green font-label text-label-sm"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'alerts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-md bg-light-surface border border-light-outline-variant p-5">
            <h2 className="font-headline text-headline-md mb-3">Low Stock Alerts</h2>
            {(alerts.lowStock || []).length === 0 ? (
              <p className="text-light-on-surface-variant">All products are above threshold.</p>
            ) : (
              <ul className="divide-y divide-light-outline-variant">
                {alerts.lowStock.map((p) => (
                  <li key={p.id} className="py-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-title">{p.name} ({p.packSize})</div>
                      <div className="font-label text-label-sm text-light-error">
                        {p.stockQty} left (Threshold: {p.lowStockThreshold})
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => adjustStock(p, p.stockQty + 20, 'Emergency restock')}
                      className="px-3 py-1.5 rounded bg-brand-green text-white font-label text-label-sm"
                    >
                      Restock +20
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-md bg-light-surface border border-light-outline-variant p-5">
            <h2 className="font-headline text-headline-md mb-3">Expired & Expiring Soon</h2>
            <ul className="divide-y divide-light-outline-variant">
              {[...(alerts.expired || []), ...(alerts.expiringSoon || [])].map((p) => (
                <li key={p.id} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-title">{p.name}</div>
                    <div className="font-mono text-[12px] text-light-on-surface-variant">
                      Expiry: {p.expiryDate} · Stock: {p.stockQty}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full font-label text-label-sm ${
                      p.isExpired
                        ? 'bg-light-error text-white'
                        : 'bg-brand-yellow text-on-brand-yellow'
                    }`}
                  >
                    {p.isExpired ? 'EXPIRED (Sale Blocked)' : 'Expiring Soon'}
                  </span>
                </li>
              ))}
              {!(alerts.expired?.length || alerts.expiringSoon?.length) && (
                <li className="py-4 text-light-on-surface-variant">No expiry alerts.</li>
              )}
            </ul>
          </div>
        </div>
      )}

      {activeTab === 'damaged' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleRecordDamagedExpired}
            className="lg:col-span-5 rounded-md bg-light-surface border border-light-outline-variant p-5 flex flex-col gap-3"
          >
            <h2 className="font-headline text-headline-md">Record Expired or Damaged Stock</h2>
            <select
              value={deForm.productId}
              onChange={(e) => setDeForm({ ...deForm, productId: Number(e.target.value) })}
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Stock: {p.stockQty})
                </option>
              ))}
            </select>
            <select
              value={deForm.recordType}
              onChange={(e) => setDeForm({ ...deForm, recordType: e.target.value })}
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            >
              <option value="expired">Expired Batch</option>
              <option value="damaged">Damaged Goods</option>
            </select>
            <input
              type="number"
              min="1"
              value={deForm.quantity}
              onChange={(e) => setDeForm({ ...deForm, quantity: Number(e.target.value) })}
              placeholder="Quantity"
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            />
            <textarea
              required
              rows={2}
              value={deForm.batchNote}
              onChange={(e) => setDeForm({ ...deForm, batchNote: e.target.value })}
              placeholder="Batch / shelf note..."
              className="rounded border border-light-outline-variant p-2.5 text-body-md"
            />
            <label className="flex items-center gap-2 font-label text-label-md">
              <input
                type="checkbox"
                checked={deForm.deductFromStock}
                onChange={(e) => setDeForm({ ...deForm, deductFromStock: e.target.checked })}
                className="rounded text-brand-green"
              />
              Deduct from active sellable stock
            </label>
            <button type="submit" className="py-2.5 rounded bg-brand-green text-white font-label text-label-lg">
              Log Record
            </button>
          </form>

          <div className="lg:col-span-7 rounded-md bg-light-surface border border-light-outline-variant p-5">
            <h2 className="font-headline text-headline-md mb-3">Expired & Damaged History</h2>
            <div className="divide-y divide-light-outline-variant">
              {damagedRecords.map((r) => (
                <div key={r.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <div className="font-title">{r.product_name} ({r.pack_size})</div>
                    <div className="font-body text-body-md text-light-on-surface-variant">{r.batch_note}</div>
                    <div className="font-label text-label-sm text-light-outline">
                      By {r.recorded_by_name} · {r.recorded_at}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full font-label text-label-sm uppercase shrink-0 ${
                      r.record_type === 'expired'
                        ? 'bg-light-error-container text-light-on-error-container'
                        : 'bg-brand-yellow-soft text-on-brand-yellow-soft'
                    }`}
                  >
                    {r.record_type} · {r.quantity} units
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleCreateCategory}
            className="lg:col-span-4 rounded-md bg-light-surface border border-light-outline-variant p-5 flex flex-col gap-3"
          >
            <h2 className="font-headline text-headline-md">Add Category</h2>
            <input
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Category Name (e.g. Beverages)"
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            />
            <input
              value={catSub}
              onChange={(e) => setCatSub(e.target.value)}
              placeholder="Subtitle (e.g. Tea, Coffee, Juices)"
              className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
            />
            <button type="submit" className="py-2 rounded bg-brand-green text-white font-label text-label-lg">
              Create Category
            </button>
          </form>

          <div className="lg:col-span-8 rounded-md bg-light-surface border border-light-outline-variant p-5">
            <h2 className="font-headline text-headline-md mb-3">Product Categories</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {categories.map((c) => (
                <div key={c.id} className="p-3 rounded border border-light-outline-variant flex items-center justify-between">
                  <div>
                    <div className="font-title text-title-md">{c.name}</div>
                    <div className="font-label text-label-sm text-light-on-surface-variant">{c.subtitle}</div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container font-label text-label-sm">
                    {c.product_count} SKUs
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="rounded-md bg-light-surface border border-light-outline-variant overflow-hidden">
          <div className="px-4 py-3 border-b border-light-outline-variant font-title text-title-lg">
            Stock Change Audit Log
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-body-md">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant font-label text-label-sm uppercase">
                <tr>
                  <th className="px-4 py-2.5">Product</th>
                  <th className="px-4 py-2.5">Delta</th>
                  <th className="px-4 py-2.5">Prev → New</th>
                  <th className="px-4 py-2.5">Reason / Ref</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {stockHistory.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-title">{h.product_name}</td>
                    <td className={`px-4 py-2.5 font-mono font-bold ${h.delta_qty < 0 ? 'text-light-error' : 'text-brand-green'}`}>
                      {h.delta_qty > 0 ? `+${h.delta_qty}` : h.delta_qty}
                    </td>
                    <td className="px-4 py-2.5 font-mono">{h.previous_qty} → {h.new_qty}</td>
                    <td className="px-4 py-2.5">{h.reason} {h.reference_id && `(${h.reference_id})`}</td>
                    <td className="px-4 py-2.5">{h.changed_by_name}</td>
                    <td className="px-4 py-2.5 font-mono text-[12px]">{h.changed_at}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {productModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveProduct}
            className="bg-light-surface rounded-lg max-w-xl w-full p-6 border border-light-outline-variant max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-headline text-headline-md">
                {productModal === 'create' ? 'Add New Grocery Product' : `Edit ${productModal.name}`}
              </h3>
              <button type="button" onClick={() => setProductModal(null)}>
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="SKU"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Product Name"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
              <select
                value={form.categoryId}
                onChange={(e) => setForm({ ...form, categoryId: Number(e.target.value) })}
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <input
                required
                value={form.packSize}
                onChange={(e) => setForm({ ...form, packSize: e.target.value })}
                placeholder="Pack Size (e.g. 500 g)"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
              {productModal === 'create' && (
                <>
                  <input
                    type="number"
                    required
                    value={form.mrp}
                    onChange={(e) => setForm({ ...form, mrp: Number(e.target.value) })}
                    placeholder="Initial MRP"
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                  <input
                    type="number"
                    required
                    value={form.sellingPrice}
                    onChange={(e) => setForm({ ...form, sellingPrice: Number(e.target.value) })}
                    placeholder="Initial Selling Price"
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                  <input
                    type="number"
                    required
                    value={form.stockQty}
                    onChange={(e) => setForm({ ...form, stockQty: Number(e.target.value) })}
                    placeholder="Initial Stock Qty"
                    className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
                  />
                </>
              )}
              <input
                type="number"
                value={form.lowStockThreshold}
                onChange={(e) => setForm({ ...form, lowStockThreshold: Number(e.target.value) })}
                placeholder="Low Stock Threshold"
                className="rounded border border-light-outline-variant px-3 py-2 text-body-md"
              />
              <div>
                <label className="block font-label text-label-sm mb-1">Mfg Date</label>
                <input
                  type="date"
                  value={form.mfgDate}
                  onChange={(e) => setForm({ ...form, mfgDate: e.target.value })}
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </div>
              <div>
                <label className="block font-label text-label-sm mb-1">Expiry Date</label>
                <input
                  type="date"
                  value={form.expiryDate}
                  onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                  className="w-full rounded border border-light-outline-variant px-3 py-2 text-body-md"
                />
              </div>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Product description"
                className="sm:col-span-2 rounded border border-light-outline-variant p-2.5 text-body-md"
              />
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setProductModal(null)}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md"
              >
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded bg-brand-green text-white font-label text-label-lg">
                Save Product
              </button>
            </div>
          </form>
        </div>
      )}
    </StaffShell>
  );
}
