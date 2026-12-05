import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../api.js';
import { useShop } from '../context/ShopContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';
import { InventoryCharts } from '../components/InventoryCharts.jsx';

const PRODUCT_UNITS = ['kg', 'gram', 'litre', 'ml', 'packet', 'piece', 'dozen', 'box'];

function formatDateTime(ts) {
  if (!ts) return '—';
  const s = String(ts).trim();
  const iso = s.includes('T') ? s : `${s.replace(' ', 'T')}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function PriorityBadge({ priority }) {
  const cls =
    priority === 'HIGH'
      ? 'bg-red-50 text-red-700 border-red-200'
      : priority === 'MEDIUM'
      ? 'bg-amber-50 text-amber-800 border-amber-200'
      : 'bg-green-50 text-brand-green border-green-200';
  return (
    <span className={`inline-block px-2 py-0.5 rounded border text-[10.5px] font-bold uppercase ${cls}`}>
      {priority}
    </span>
  );
}

export function InventoryDashboard() {
  const { showToast, refreshCatalog } = useShop();
  const [activeTab, setActiveTab] = useState('products');
  const [products, setProducts] = useState([]);
  const [alerts, setAlerts] = useState({
    lowStockCount: 0,
    expiredCount: 0,
    expiringSoonCount: 0,
    lowStock: [],
    expired: [],
    expiringSoon: [],
  });
  const [categories, setCategories] = useState([]);
  const [stockHistory, setStockHistory] = useState([]);
  const [damagedRecords, setDamagedRecords] = useState([]);

  // AI Inventory Intelligence & Restock Requests state
  const [aiReport, setAiReport] = useState(null);
  const [recentReports, setRecentReports] = useState([]);
  const [restockRequests, setRestockRequests] = useState([]);
  const [runningAi, setRunningAi] = useState(false);
  const [restockModal, setRestockModal] = useState(null); // insight object
  const [restockQty, setRestockQty] = useState(20);
  const [restockNote, setRestockNote] = useState('');

  const [filterText, setFilterText] = useState('');
  const [stockFilter, setStockFilter] = useState('all'); // all | low | out | expiring

  const [productModal, setProductModal] = useState(null);
  const [formError, setFormError] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [aiDescLoading, setAiDescLoading] = useState(false);
  const [aiDraftPreview, setAiDraftPreview] = useState(null);
  const [form, setForm] = useState({
    sku: '',
    barcode: '',
    name: '',
    brandName: '',
    categoryId: 1,
    packSize: '',
    unit: 'piece',
    description: '',
    imageUrl: '',
    purchasePrice: 0,
    mrp: 100,
    sellingPrice: 90,
    stockQty: 25,
    lowStockThreshold: 10,
    maxStockLevel: 100,
    supplierName: '',
    isInStock: true,
    mfgDate: '',
    expiryDate: '',
  });

  const [deForm, setDeForm] = useState({
    productId: '',
    recordType: 'expired',
    quantity: 1,
    batchNote: '',
    deductFromStock: true,
  });

  const [catName, setCatName] = useState('');
  const [catSub, setCatSub] = useState('');

  const loadAll = useCallback(async () => {
    const [prodRes, catRes, histRes, deRes, aiRes] = await Promise.all([
      apiFetch('/api/inventory/products'),
      apiFetch('/api/inventory/categories'),
      apiFetch('/api/inventory/stock-history'),
      apiFetch('/api/inventory/damaged-expired'),
      apiFetch('/api/inventory/ai-insights'),
    ]);
    setProducts(prodRes.products || []);
    setAlerts(prodRes.alerts || {});
    setCategories(catRes.categories || []);
    setStockHistory(histRes.history || []);
    setDamagedRecords(deRes.records || []);
    setAiReport(aiRes.report || null);
    setRecentReports(aiRes.recentReports || []);
    setRestockRequests(aiRes.restockRequests || []);
    if (prodRes.products?.[0] && !deForm.productId) {
      setDeForm((f) => ({ ...f, productId: prodRes.products[0].id }));
    }
  }, [deForm.productId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredProducts = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return products.filter((p) => {
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.brandName || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q);
      if (!matchQ) return false;
      if (stockFilter === 'low') return p.stockQty > 0 && p.stockQty <= p.lowStockThreshold;
      if (stockFilter === 'out') return !p.isAvailable;
      if (stockFilter === 'expiring') {
        const soon = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
        return p.isExpired || (p.expiryDate && p.expiryDate <= soon);
      }
      return true;
    });
  }, [products, filterText, stockFilter]);

  const insightByProductId = useMemo(() => {
    const map = new Map();
    for (const item of aiReport?.productInsights || []) {
      map.set(item.productId, item);
    }
    return map;
  }, [aiReport]);

  const openCreateModal = () => {
    setFormError('');
    setAiDraftPreview(null);
    setProductModal('create');
    setForm({
      sku: `SSS-NEW-${String(Math.floor(100 + Math.random() * 900))}`,
      barcode: '',
      name: '',
      brandName: '',
      categoryId: categories[0]?.id || 1,
      packSize: '',
      unit: 'packet',
      description: '',
      imageUrl: '/assets/prod-atta.webp',
      purchasePrice: 80,
      mrp: 110,
      sellingPrice: 99,
      stockQty: 25,
      lowStockThreshold: 10,
      maxStockLevel: 120,
      supplierName: '',
      isInStock: true,
      mfgDate: new Date().toISOString().slice(0, 10),
      expiryDate: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
    });
  };

  const openEditModal = (p) => {
    setFormError('');
    setAiDraftPreview(null);
    setProductModal(p);
    setForm({
      sku: p.sku || '',
      barcode: p.barcode || '',
      name: p.name || '',
      brandName: p.brandName || '',
      categoryId: p.categoryId || categories[0]?.id || 1,
      packSize: p.packSize || '',
      unit: p.unit || 'piece',
      description: p.description || '',
      imageUrl: p.imageUrl || '',
      purchasePrice: p.purchasePrice ?? 0,
      mrp: p.mrp ?? 0,
      sellingPrice: p.sellingPrice ?? 0,
      stockQty: p.stockQty ?? 0,
      lowStockThreshold: p.lowStockThreshold ?? 10,
      maxStockLevel: p.maxStockLevel ?? 100,
      supplierName: p.supplierName || '',
      isInStock: p.isInStock,
      mfgDate: p.mfgDate || '',
      expiryDate: p.expiryDate || '',
    });
  };

  const handleImageUpload = async (file) => {
    if (!file) return;
    setUploadingImg(true);
    setFormError('');
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiFetch('/api/inventory/upload-image', {
        method: 'POST',
        body: fd,
        isFormData: true,
      });
      if (form.imageUrl && form.imageUrl.startsWith('/uploads/prod-')) {
        apiFetch('/api/inventory/upload-image', {
          method: 'DELETE',
          body: { imageUrl: form.imageUrl },
        }).catch(() => {});
      }
      setForm((prev) => ({ ...prev, imageUrl: res.imageUrl }));
      showToast('Product image uploaded', 'success');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setUploadingImg(false);
    }
  };

  const handleDeleteImage = async () => {
    if (form.imageUrl && form.imageUrl.startsWith('/uploads/prod-')) {
      try {
        await apiFetch('/api/inventory/upload-image', {
          method: 'DELETE',
          body: { imageUrl: form.imageUrl },
        });
      } catch (_) {}
    }
    setForm((prev) => ({ ...prev, imageUrl: '' }));
  };

  const handleGenerateAiDescription = async () => {
    setFormError('');
    if (!form.name.trim()) {
      setFormError('Enter Product Name before generating an AI description.');
      return;
    }
    setAiDescLoading(true);
    try {
      const res = await apiFetch('/api/inventory/ai-description', {
        method: 'POST',
        body: {
          name: form.name.trim(),
          brandName: form.brandName.trim(),
          categoryId: form.categoryId,
          packSize: form.packSize.trim(),
          unit: form.unit,
          imageUrl: form.imageUrl,
        },
      });
      // IMPORTANT: Never overwrite an existing description automatically!
      if (!form.description.trim()) {
        setForm((prev) => ({ ...prev, description: res.description }));
        setAiDraftPreview(null);
        showToast('AI description drafted for review', 'success');
      } else {
        setAiDraftPreview(res);
      }
    } catch (err) {
      setFormError(err.message);
    } finally {
      setAiDescLoading(false);
    }
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    setFormError('');
    const numPurchase = Number(form.purchasePrice || 0);
    const numSell = Number(form.sellingPrice);
    const numMrp = Number(form.mrp);
    const numQty = Number(form.stockQty);
    const numMin = Number(form.lowStockThreshold);
    const numMax = Number(form.maxStockLevel);

    if (!form.name.trim() || !form.sku.trim()) {
      setFormError('Product Name and SKU are required.');
      return;
    }
    if (!Number.isFinite(numPurchase) || numPurchase < 0) {
      setFormError('Purchase Price cannot be negative.');
      return;
    }
    if (!Number.isFinite(numSell) || numSell <= 0 || !Number.isFinite(numMrp) || numMrp <= 0) {
      setFormError('MRP and Selling Price must be greater than ₹0.');
      return;
    }
    if (numSell > numMrp) {
      setFormError('Selling Price cannot exceed MRP.');
      return;
    }
    if (!Number.isFinite(numQty) || numQty < 0 || !Number.isFinite(numMin) || numMin < 0 || numMax < numMin) {
      setFormError('Check stock quantities: Stock >= 0, Min >= 0, and Max Stock Level >= Min Stock Level.');
      return;
    }

    const payload = {
      ...form,
      purchasePrice: numPurchase,
      mrp: numMrp,
      sellingPrice: numSell,
      stockQty: Math.floor(numQty),
      lowStockThreshold: Math.floor(numMin),
      maxStockLevel: Math.floor(numMax),
      packSize: form.packSize.trim() || `1 ${form.unit}`,
    };

    try {
      if (productModal === 'create') {
        await apiFetch('/api/inventory/products', { method: 'POST', body: payload });
        showToast('Product created & saved', 'success');
      } else {
        await apiFetch(`/api/inventory/products/${productModal.id}`, { method: 'PATCH', body: payload });
        showToast('Product updated', 'success');
      }
      setProductModal(null);
      await Promise.all([loadAll(), refreshCatalog()]);
    } catch (err) {
      setFormError(err.message);
    }
  };

  // Automatic Pricing Calculations in Form
  const liveMrp = Number(form.mrp || 0);
  const liveSell = Number(form.sellingPrice || 0);
  const liveBuy = Number(form.purchasePrice || 0);
  const calcDiscountPct = liveMrp > 0 && liveMrp >= liveSell ? Math.round(((liveMrp - liveSell) / liveMrp) * 100) : 0;
  const calcDiscountAmt = liveMrp > liveSell ? Number((liveMrp - liveSell).toFixed(2)) : 0;
  const calcProfitAmt = Number((liveSell - liveBuy).toFixed(2));
  const calcMarginPct = liveSell > 0 ? Number((((liveSell - liveBuy) / liveSell) * 100).toFixed(1)) : 0;

  const adjustStock = async (p, newQty, reason = 'Inventory adjustment') => {
    try {
      await apiFetch(`/api/inventory/products/${p.id}/stock`, {
        method: 'PATCH',
        body: { stockQty: Math.max(0, newQty), reason },
      });
      showToast(`Updated ${p.name} stock`, 'success');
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

  const handleRunHourlyAnalysisNow = async () => {
    setRunningAi(true);
    try {
      const res = await apiFetch('/api/inventory/ai-insights/run', { method: 'POST' });
      setAiReport(res.report);
      setRecentReports(res.recentReports || []);
      showToast('AI inventory analysis completed', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setRunningAi(false);
    }
  };

  const openRestockRequestModal = (insight) => {
    setRestockModal(insight);
    setRestockQty(insight.recommendedRestockQty || Math.max(10, insight.minStockLevel * 2));
    setRestockNote(insight.recommendationText || '');
  };

  const handleSubmitRestockRequest = async (e) => {
    e.preventDefault();
    if (!restockModal) return;
    try {
      await apiFetch('/api/inventory/restock-requests', {
        method: 'POST',
        body: {
          productId: restockModal.productId,
          requestedQty: Number(restockQty),
          note: restockNote,
        },
      });
      setRestockModal(null);
      showToast('Restock request submitted for approval', 'success');
      await loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRestockDecision = async (reqId, decision) => {
    try {
      await apiFetch(`/api/inventory/restock-requests/${reqId}/decision`, {
        method: 'POST',
        body: { decision },
      });
      showToast(
        decision === 'fulfill'
          ? 'Restock fulfilled & added to inventory'
          : decision === 'approve'
          ? 'Restock request approved'
          : 'Restock request rejected',
        decision === 'reject' ? 'info' : 'success'
      );
      await Promise.all([loadAll(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRecordDamagedExpired = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/inventory/damaged-expired', { method: 'POST', body: deForm });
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
      showToast('Category created', 'success');
      await Promise.all([loadAll(), refreshCatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const pendingRestockCount = restockRequests.filter((r) => r.status === 'pending' || r.status === 'approved').length;

  const navItems = [
    { id: 'products', label: 'Stock Ledger', icon: 'inventory_2' },
    { id: 'ai', label: 'AI Inventory', icon: 'sparkles', badge: aiReport?.immediateRestockCount || 0 },
    { id: 'restock', label: 'Restock Requests', icon: 'list_alt', badge: pendingRestockCount },
    {
      id: 'alerts',
      label: 'Alerts & Expiry',
      icon: 'warning',
      badge: (alerts.lowStockCount || 0) + (alerts.expiredCount || 0) + (alerts.expiringSoonCount || 0),
    },
    { id: 'damaged', label: 'Damaged / Expired', icon: 'report_problem' },
    { id: 'categories', label: 'Categories', icon: 'category' },
    { id: 'history', label: 'Stock Audit', icon: 'history' },
  ];

  const overview = aiReport?.overview || {
    totalProducts: products.length,
    inStockProducts: products.filter((p) => p.isAvailable).length,
    lowStockProducts: alerts.lowStockCount || 0,
    outOfStockProducts: products.filter((p) => !p.isAvailable).length,
    expiringProducts: (alerts.expiredCount || 0) + (alerts.expiringSoonCount || 0),
  };

  return (
    <div id="inventory_manager">
      <StaffShell
        title="Inventory Workbench"
        subtitle="Complete catalog management, AI stock predictions, hourly reports & restock approvals"
        navItems={navItems}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        headerActions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('ai')}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-brand-green text-brand-green hover:bg-green-50 text-[12px] font-semibold"
            >
              <Icon name="sparkles" className="text-[15px]" />
              <span>AI Insights</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-brand-green hover:bg-light-primary text-white text-[12.5px] font-semibold"
            >
              <Icon name="add" className="text-[16px]" />
              <span>Add Product</span>
            </button>
          </div>
        }
      >
        {/* Stock Overview KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-4">
          <div className="rounded-lg bg-white border border-neutral-200 p-3.5 border-l-4 border-l-neutral-800">
            <div className="text-[11px] font-semibold uppercase text-neutral-500">Total Products</div>
            <div className="text-[22px] font-bold text-neutral-900 tabular-nums">{overview.totalProducts}</div>
          </div>
          <div className="rounded-lg bg-white border border-neutral-200 p-3.5 border-l-4 border-l-brand-green">
            <div className="text-[11px] font-semibold uppercase text-neutral-500">In-Stock</div>
            <div className="text-[22px] font-bold text-brand-green tabular-nums">{overview.inStockProducts}</div>
          </div>
          <div className="rounded-lg bg-white border border-neutral-200 p-3.5 border-l-4 border-l-amber-500">
            <div className="text-[11px] font-semibold uppercase text-neutral-500">Low-Stock</div>
            <div className="text-[22px] font-bold text-amber-700 tabular-nums">{overview.lowStockProducts}</div>
          </div>
          <div className="rounded-lg bg-white border border-neutral-200 p-3.5 border-l-4 border-l-red-600">
            <div className="text-[11px] font-semibold uppercase text-neutral-500">Out of Stock</div>
            <div className="text-[22px] font-bold text-red-700 tabular-nums">{overview.outOfStockProducts}</div>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-lg bg-white border border-neutral-200 p-3.5 border-l-4 border-l-orange-500">
            <div className="text-[11px] font-semibold uppercase text-neutral-500">Expiring / Expired</div>
            <div className="text-[22px] font-bold text-orange-700 tabular-nums">{overview.expiringProducts}</div>
          </div>
        </div>

        {/* TAB 1: STOCK LEDGER & PRODUCT MANAGEMENT */}
        {activeTab === 'products' && (
          <div className="flex flex-col gap-3">
            <div className="rounded-lg bg-white border border-neutral-200 p-3 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 rounded-md border border-neutral-300 px-2.5 py-1.5 bg-neutral-50 w-full sm:w-80">
                <Icon name="search" className="text-[18px] text-neutral-400" />
                <input
                  type="search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="Search name, SKU, brand, barcode..."
                  className="w-full bg-transparent text-[13px] focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'All SKUs' },
                  { id: 'low', label: 'Low Stock' },
                  { id: 'out', label: 'Out of Stock' },
                  { id: 'expiring', label: 'Expiring / Expired' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStockFilter(f.id)}
                    className={`px-3 py-1 rounded-md text-[12px] font-semibold border transition-colors ${
                      stockFilter === f.id
                        ? 'bg-neutral-900 text-white border-neutral-900'
                        : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Mobile Product Cards */}
            <div className="grid grid-cols-1 gap-2.5 md:hidden">
              {filteredProducts.map((p) => {
                const ins = insightByProductId.get(p.id);
                return (
                  <div key={p.id} className="rounded-lg bg-white border border-neutral-200 p-3.5 flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={p.imageUrl || '/assets/prod-atta.webp'}
                          alt={p.name}
                          className="w-12 h-12 rounded bg-neutral-50 object-contain border border-neutral-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[14px] font-semibold text-neutral-900 truncate">{p.name}</div>
                          <div className="font-mono text-[11px] text-neutral-500">
                            {p.sku} · {p.packSize} {p.brandName ? `· ${p.brandName}` : ''}
                          </div>
                          <div className="text-[11.5px] text-neutral-600 mt-0.5 tabular-nums">
                            Sell ₹{p.sellingPrice} / MRP ₹{p.mrp} ({p.discountPct}% off)
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditModal(p)}
                        className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-semibold shrink-0"
                      >
                        Edit
                      </button>
                    </div>

                    {ins && (
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-neutral-50 rounded px-2.5 py-1.5 text-[11.5px]">
                        <span>
                          Avg: <strong>{ins.avgDailySales}/day</strong> · Runway: <strong>{ins.estimatedRemainingLabel}</strong>
                        </span>
                        <PriorityBadge priority={ins.priority} />
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-neutral-100 gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => adjustStock(p, p.stockQty - 1, 'Quick decrement')}
                          className="w-8 h-8 rounded border border-neutral-300 font-bold"
                        >
                          -
                        </button>
                        <span className={`w-10 text-center font-mono font-bold text-[14px] ${p.stockQty <= p.lowStockThreshold ? 'text-red-600' : ''}`}>
                          {p.stockQty}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustStock(p, p.stockQty + 5, 'Quick restock (+5)')}
                          className="px-2.5 h-8 rounded border border-neutral-300 text-[12px] font-semibold"
                        >
                          +5
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {ins && (
                          <button
                            type="button"
                            onClick={() => openRestockRequestModal(ins)}
                            className="px-2.5 py-1 rounded border border-brand-green text-brand-green text-[11px] font-semibold"
                          >
                            Restock Req
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleInStock(p)}
                          className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                            p.isAvailable ? 'bg-green-50 text-brand-green' : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {p.isAvailable ? 'In Stock' : p.isExpired ? 'Expired' : 'Out'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Product Table */}
            <div className="hidden md:block rounded-lg bg-white border border-neutral-200 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] font-semibold text-neutral-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">SKU & Product</th>
                    <th className="px-4 py-2.5">Pricing & Margin</th>
                    <th className="px-4 py-2.5">Stock Control</th>
                    <th className="px-4 py-2.5">AI Velocity & Priority</th>
                    <th className="px-4 py-2.5">Expiry</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-[13px]">
                  {filteredProducts.map((p) => {
                    const ins = insightByProductId.get(p.id);
                    return (
                      <tr key={p.id} className="hover:bg-neutral-50/70">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={p.imageUrl || '/assets/prod-atta.webp'}
                              alt={p.name}
                              className="w-10 h-10 rounded object-contain bg-neutral-50 border border-neutral-200 shrink-0"
                            />
                            <div>
                              <div className="font-semibold text-neutral-900">{p.name}</div>
                              <div className="font-mono text-[11px] text-neutral-500">
                                {p.sku} · {p.packSize} {p.brandName ? `· ${p.brandName}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">
                          <div className="font-semibold text-neutral-900">
                            ₹{p.sellingPrice}{' '}
                            <span className="text-[11px] font-normal text-neutral-400 line-through">₹{p.mrp}</span>
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {p.discountPct}% off{p.purchasePrice > 0 ? ` · Margin ₹${p.profitAmount} (${p.profitMarginPct}%)` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => adjustStock(p, p.stockQty - 1, 'Quick decrement')}
                              className="w-7 h-7 rounded border border-neutral-300 hover:border-brand-green"
                            >
                              -
                            </button>
                            <span
                              className={`w-9 text-center font-mono font-bold tabular-nums ${
                                p.stockQty <= p.lowStockThreshold ? 'text-red-600' : 'text-neutral-900'
                              }`}
                            >
                              {p.stockQty}
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustStock(p, p.stockQty + 5, 'Quick restock (+5)')}
                              className="px-2 h-7 rounded border border-neutral-300 hover:border-brand-green text-[11px] font-semibold"
                            >
                              +5
                            </button>
                          </div>
                          <div className="text-[10.5px] text-neutral-400 mt-0.5">
                            Min {p.lowStockThreshold} / Max {p.maxStockLevel} {p.unit}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          {ins ? (
                            <div className="flex flex-col gap-0.5">
                              <div className="flex items-center gap-1.5">
                                <PriorityBadge priority={ins.priority} />
                                <span className="text-[11.5px] font-mono text-neutral-700">
                                  {ins.avgDailySales}/day
                                </span>
                              </div>
                              <span className="text-[11px] text-neutral-500">
                                {ins.estimatedRemainingLabel}
                              </span>
                            </div>
                          ) : (
                            <span className="text-neutral-400 text-[12px]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[12px] text-neutral-600">
                          {p.expiryDate || '—'}
                          {p.isExpired && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-sans font-semibold">
                              EXPIRED
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => toggleInStock(p)}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                              p.isAvailable ? 'bg-green-50 text-brand-green' : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {p.isAvailable ? 'In Stock' : p.isExpired ? 'Blocked' : 'Out of Stock'}
                          </button>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {ins && (
                            <button
                              type="button"
                              onClick={() => openRestockRequestModal(ins)}
                              className="mr-1.5 px-2.5 py-1 rounded border border-brand-green text-brand-green hover:bg-green-50 text-[12px] font-semibold"
                            >
                              Restock
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            className="px-2.5 py-1 rounded border border-neutral-300 hover:border-brand-green text-[12px] font-medium"
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: AI INVENTORY INTELLIGENCE DASHBOARD */}
        {activeTab === 'ai' && aiReport && (
          <div className="flex flex-col gap-5">
            {/* Hourly Analysis Scheduler Banner */}
            <section className="rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3.5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-green-50 border border-green-200 text-brand-green text-[11px] font-bold">
                      <Icon name="sparkles" className="text-[13px]" />
                      HOURLY AI INVENTORY REPORT
                    </span>
                    <span className="text-[11.5px] font-medium text-neutral-500">
                      Observed window: {aiReport.observedWindowDays || 0} day(s) · {aiReport.seasonContext?.season} Season
                    </span>
                  </div>
                  <h2 className="text-[16px] font-semibold text-neutral-900 mt-1.5">
                    Automated Store Stock & Demand Intelligence
                  </h2>
                  <p className="text-[12.5px] text-neutral-600 mt-0.5 max-w-3xl">
                    {aiReport.seasonContext?.note} Predictions are derived from real database orders, stock movement, pending orders, and expiry dates.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={runningAi}
                  onClick={handleRunHourlyAnalysisNow}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-semibold disabled:opacity-50 shrink-0"
                >
                  <Icon name="refresh" className="text-[16px]" />
                  <span>{runningAi ? 'Analyzing...' : 'Run Analysis Now'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12px]">
                <div className="px-3 py-2 rounded-md bg-neutral-50 border border-neutral-200">
                  <div className="text-[10.5px] text-neutral-500 font-semibold uppercase">Last Analysis</div>
                  <div className="font-mono font-semibold text-neutral-900">{formatDateTime(aiReport.lastAnalyzedAt)}</div>
                </div>
                <div className="px-3 py-2 rounded-md bg-neutral-50 border border-neutral-200">
                  <div className="text-[10.5px] text-neutral-500 font-semibold uppercase">Next Scheduled</div>
                  <div className="font-mono font-semibold text-neutral-900">{formatDateTime(aiReport.nextScheduledAt)}</div>
                </div>
                <div className="px-3 py-2 rounded-md bg-red-50 border border-red-200">
                  <div className="text-[10.5px] text-red-700 font-semibold uppercase">Immediate Restock</div>
                  <div className="font-mono font-bold text-red-800 text-[15px]">{aiReport.immediateRestockCount}</div>
                </div>
                <div className="px-3 py-2 rounded-md bg-amber-50 border border-amber-200">
                  <div className="text-[10.5px] text-amber-800 font-semibold uppercase">Predicted Shortages</div>
                  <div className="font-mono font-bold text-amber-900 text-[15px]">{aiReport.predictedShortagesCount}</div>
                </div>
              </div>
            </section>

            {/* AI Restock Recommendations Cards + Smart Restocking Table */}
            <section className="rounded-lg bg-white border border-neutral-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2 bg-neutral-50">
                <div>
                  <h3 className="text-[15px] font-semibold text-neutral-900">
                    AI Stock & Restocking Recommendations ({aiReport.productInsights?.length || 0} SKUs)
                  </h3>
                  <p className="text-[12px] text-neutral-500">
                    Observed Sales vs AI Stockout Predictions — Store Manager or Owner approves every restock request.
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-neutral-500 uppercase">
                  Report Source: {aiReport.triggerSource}
                </span>
              </div>

              {/* Mobile Cards */}
              <div className="grid grid-cols-1 gap-2.5 p-3 md:hidden">
                {(aiReport.productInsights || []).map((ins) => (
                  <div key={ins.productId} className="rounded-lg border border-neutral-200 p-3 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[13.5px] text-neutral-900">
                          {ins.name} ({ins.packSize})
                        </div>
                        <div className="text-[11.5px] text-neutral-500">
                          Stock: <strong>{ins.currentStock}</strong> · Pending: {ins.pendingOrderQty} · Avg/day: {ins.avgDailySales}
                        </div>
                      </div>
                      <PriorityBadge priority={ins.priority} />
                    </div>
                    <p className="text-[12px] text-neutral-700 bg-neutral-50 p-2 rounded border border-neutral-100">
                      {ins.recommendationText}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span>
                        Runway: <strong>{ins.estimatedRemainingLabel}</strong> · Rec: <strong>{ins.recommendedRestockQty}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => openRestockRequestModal(ins)}
                        className="px-3 py-1.5 rounded bg-brand-green text-white text-[12px] font-semibold"
                      >
                        Create Restock Request
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                    <tr>
                      <th className="px-4 py-2.5">Product</th>
                      <th className="px-4 py-2.5">Current Stock</th>
                      <th className="px-4 py-2.5">Observed Sales</th>
                      <th className="px-4 py-2.5">AI Est. Days Left</th>
                      <th className="px-4 py-2.5">AI Rec. Restock</th>
                      <th className="px-4 py-2.5">Priority & Recommendation</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {(aiReport.restockRecommendations?.length ? aiReport.restockRecommendations : aiReport.productInsights || []).map((ins) => (
                      <tr key={ins.productId} className="hover:bg-neutral-50/70">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-neutral-900">{ins.name}</div>
                          <div className="text-[11px] text-neutral-500">
                            {ins.packSize} · {ins.supplierName || 'No supplier set'}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono">
                          <span className={`font-bold ${ins.currentStock <= ins.minStockLevel ? 'text-red-600' : ''}`}>
                            {ins.currentStock}
                          </span>{' '}
                          <span className="text-[11px] text-neutral-400">
                            (pend {ins.pendingOrderQty})
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-[12px]">
                          {ins.dataStatus === 'no_sales_yet' ? (
                            <span className="text-neutral-500 italic">No sales data yet</span>
                          ) : (
                            <span>
                              <strong className="font-mono">{ins.avgDailySales}/day</strong>{' '}
                              <span className="text-neutral-500">({ins.sold30d} in 30d)</span>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-neutral-800">
                          {ins.estimatedRemainingLabel}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-bold text-brand-green">
                          {ins.recommendedRestockQty} {ins.unit || 'units'}
                        </td>
                        <td className="px-4 py-2.5 max-w-md">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <PriorityBadge priority={ins.priority} />
                            {ins.dataStatus === 'limited' && (
                              <span className="px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[10px] font-medium">
                                Limited history
                              </span>
                            )}
                          </div>
                          <p className="text-[12px] text-neutral-600">{ins.recommendationText}</p>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openRestockRequestModal(ins)}
                            className="px-3 py-1.5 rounded-md bg-brand-green hover:bg-light-primary text-white text-[12px] font-semibold"
                          >
                            Create Restock Request
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* AI Insights Grid: Fastest-Selling, Slow-Moving, Overstock Warnings, Frequently Bought Together */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg bg-white border border-neutral-200 p-4">
                <h3 className="text-[14.5px] font-semibold text-neutral-900 mb-2">Fastest-Selling Products</h3>
                {(aiReport.fastestSelling || []).length === 0 ? (
                  <p className="text-[12.5px] text-neutral-500">No completed or active order velocity recorded yet.</p>
                ) : (
                  <ul className="divide-y divide-neutral-100 text-[13px]">
                    {aiReport.fastestSelling.map((p) => (
                      <li key={p.productId} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-neutral-900">{p.name} ({p.packSize})</div>
                          <div className="text-[11.5px] text-neutral-500">
                            {p.sold30d} units sold · Stock: {p.currentStock}
                          </div>
                        </div>
                        <span className="font-mono font-bold text-brand-green text-[12.5px]">
                          {p.avgDailySales}/day
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-lg bg-white border border-neutral-200 p-4">
                <h3 className="text-[14.5px] font-semibold text-neutral-900 mb-2">Slow-Moving & Overstock Warnings</h3>
                <ul className="divide-y divide-neutral-100 text-[13px]">
                  {(aiReport.overstockWarnings || []).map((p) => (
                    <li key={`ov-${p.productId}`} className="py-2 flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-amber-900">{p.name} · Overstock Warning</div>
                        <div className="text-[11.5px] text-neutral-600">{p.recommendationText}</div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10.5px] font-bold shrink-0">
                        {p.currentStock} qty
                      </span>
                    </li>
                  ))}
                  {(aiReport.slowMoving || []).map((p) => (
                    <li key={`sl-${p.productId}`} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-neutral-900">{p.name}</div>
                        <div className="text-[11.5px] text-neutral-500">
                          {p.sold30d} sold in 30d · {p.currentStock} sitting in stock
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 text-[10.5px] font-semibold">
                        Slow
                      </span>
                    </li>
                  ))}
                  {!(aiReport.overstockWarnings?.length || aiReport.slowMoving?.length) && (
                    <li className="py-4 text-[12.5px] text-neutral-500">No slow-moving or overstock anomalies detected.</li>
                  )}
                </ul>
              </div>
            </div>

            {/* Frequently Purchased Together + Hourly Run Log */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-6 rounded-lg bg-white border border-neutral-200 p-4">
                <h3 className="text-[14.5px] font-semibold text-neutral-900 mb-1">
                  Frequently Purchased Together
                </h3>
                <p className="text-[11.5px] text-neutral-500 mb-2.5">
                  Customer basket combinations detected from order history
                </p>
                {(aiReport.frequentlyBoughtTogether || []).length === 0 ? (
                  <p className="text-[12.5px] text-neutral-500">Not enough multi-item orders yet.</p>
                ) : (
                  <ul className="divide-y divide-neutral-100 text-[13px]">
                    {aiReport.frequentlyBoughtTogether.map((pair, idx) => (
                      <li key={idx} className="py-2 flex items-center justify-between gap-2">
                        <span className="text-neutral-800">
                          <strong>{pair.productA.name}</strong> + <strong>{pair.productB.name}</strong>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-green-50 text-brand-green font-mono text-[11px] font-bold">
                          {pair.coOrderCount} orders
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="lg:col-span-6 rounded-lg bg-white border border-neutral-200 p-4">
                <h3 className="text-[14.5px] font-semibold text-neutral-900 mb-1">
                  Automated Hourly Analysis History
                </h3>
                <p className="text-[11.5px] text-neutral-500 mb-2.5">
                  Backend scheduled & manual inventory reports
                </p>
                <div className="divide-y divide-neutral-100 text-[12px] max-h-52 overflow-y-auto">
                  {recentReports.map((rep) => (
                    <div key={rep.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-semibold text-neutral-900">
                          {formatDateTime(rep.last_analyzed_at)}
                        </span>
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[10px] uppercase font-semibold">
                          {rep.trigger_source}
                        </span>
                      </div>
                      <span className="text-neutral-600 tabular-nums">
                        Low {rep.low_stock_count} · Urgent {rep.immediate_restock_count} · Shortages {rep.predicted_shortages_count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Visual Analytics Charts */}
            <InventoryCharts charts={aiReport.charts} />
          </div>
        )}

        {/* TAB 3: RESTOCK REQUESTS APPROVAL QUEUE */}
        {activeTab === 'restock' && (
          <div className="rounded-lg bg-white border border-neutral-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-2 bg-neutral-50">
              <div>
                <h2 className="text-[15px] font-semibold text-neutral-900">Smart Restock Approval Queue</h2>
                <p className="text-[12px] text-neutral-500">
                  AI recommends quantities; Store Manager or Owner must approve and receive stock.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('ai')}
                className="px-3 py-1.5 rounded-md border border-brand-green text-brand-green text-[12px] font-semibold"
              >
                View AI Recommendations
              </button>
            </div>

            {restockRequests.length === 0 ? (
              <div className="p-10 text-center text-[13.5px] text-neutral-500">
                No restock requests submitted yet. Create one from the Stock Ledger or AI Inventory tab.
              </div>
            ) : (
              <div className="divide-y divide-neutral-100">
                {restockRequests.map((rr) => (
                  <div key={rr.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[13px] font-bold text-neutral-900">{rr.request_number}</span>
                        <PriorityBadge priority={rr.priority} />
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${
                            rr.status === 'fulfilled'
                              ? 'bg-green-50 text-brand-green'
                              : rr.status === 'rejected'
                              ? 'bg-red-50 text-red-700'
                              : rr.status === 'approved'
                              ? 'bg-blue-50 text-blue-800'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {rr.status}
                        </span>
                      </div>
                      <div className="text-[14px] font-semibold text-neutral-900 mt-1">
                        {rr.product_name} ({rr.sku}) — Request: {rr.requested_qty} units
                        <span className="font-normal text-neutral-500 text-[12px] ml-2">
                          (AI Rec: {rr.recommended_qty} · Current: {rr.current_stock} · Avg {rr.avg_daily_sales}/day)
                        </span>
                      </div>
                      {rr.supplier_name && (
                        <div className="text-[12px] text-neutral-500">Supplier: {rr.supplier_name}</div>
                      )}
                      {rr.note && <p className="text-[12px] text-neutral-600 mt-0.5">{rr.note}</p>}
                      <div className="text-[11px] text-neutral-400 mt-1">
                        Requested by {rr.requested_by_name}
                        {rr.reviewed_by_name ? ` · Reviewed by ${rr.reviewed_by_name}` : ''}
                      </div>
                    </div>

                    {(rr.status === 'pending' || rr.status === 'approved') && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {rr.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleRestockDecision(rr.id, 'approve')}
                            className="px-3 py-1.5 rounded border border-blue-300 text-blue-800 hover:bg-blue-50 text-[12px] font-semibold"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRestockDecision(rr.id, 'fulfill')}
                          className="px-3.5 py-1.5 rounded bg-brand-green hover:bg-light-primary text-white text-[12px] font-semibold"
                        >
                          Receive Stock (+{rr.requested_qty})
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRestockDecision(rr.id, 'reject')}
                          className="px-3 py-1.5 rounded border border-red-300 text-red-700 hover:bg-red-50 text-[12px] font-semibold"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: ALERTS & EXPIRY */}
        {activeTab === 'alerts' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg bg-white border border-neutral-200 p-4">
              <h2 className="text-[15px] font-semibold mb-3">Low Stock Items</h2>
              {(alerts.lowStock || []).length === 0 ? (
                <p className="text-[13px] text-neutral-500">All SKUs are adequately stocked.</p>
              ) : (
                <ul className="divide-y divide-neutral-100">
                  {alerts.lowStock.map((p) => (
                    <li key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[13.5px] font-semibold">
                          {p.name} ({p.packSize})
                        </div>
                        <div className="text-[12px] text-red-600">
                          {p.stockQty} remaining (threshold: {p.lowStockThreshold})
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => adjustStock(p, p.stockQty + 20, 'Emergency restock')}
                        className="px-3 py-1.5 rounded-md bg-brand-green text-white text-[12px] font-semibold shrink-0"
                      >
                        Restock +20
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg bg-white border border-neutral-200 p-4">
              <h2 className="text-[15px] font-semibold mb-3">Expiry Monitor</h2>
              <ul className="divide-y divide-neutral-100">
                {[...(alerts.expired || []), ...(alerts.expiringSoon || [])].map((p) => (
                  <li key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[13.5px] font-semibold">{p.name}</div>
                      <div className="font-mono text-[12px] text-neutral-500">
                        Exp: {p.expiryDate} · Stock: {p.stockQty}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        p.isExpired ? 'bg-red-600 text-white' : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {p.isExpired ? 'Expired (Blocked)' : 'Expiring Soon'}
                    </span>
                  </li>
                ))}
                {!(alerts.expired?.length || alerts.expiringSoon?.length) && (
                  <li className="py-4 text-[13px] text-neutral-500">No expiry alerts.</li>
                )}
              </ul>
            </div>
          </div>
        )}

        {/* TAB 5: DAMAGED / EXPIRED */}
        {activeTab === 'damaged' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <form
              onSubmit={handleRecordDamagedExpired}
              className="lg:col-span-5 rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3"
            >
              <h2 className="text-[15px] font-semibold">Log Expired or Damaged Batch</h2>
              <select
                value={deForm.productId}
                onChange={(e) => setDeForm({ ...deForm, productId: Number(e.target.value) })}
                className="rounded-md border border-neutral-300 px-3 py-2 text-[13px]"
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
                className="rounded-md border border-neutral-300 px-3 py-2 text-[13px]"
              >
                <option value="expired">Expired Batch</option>
                <option value="damaged">Damaged Stock</option>
              </select>
              <input
                type="number"
                min="1"
                value={deForm.quantity}
                onChange={(e) => setDeForm({ ...deForm, quantity: Number(e.target.value) })}
                className="rounded-md border border-neutral-300 px-3 py-2 text-[13px]"
              />
              <textarea
                required
                rows={2}
                value={deForm.batchNote}
                onChange={(e) => setDeForm({ ...deForm, batchNote: e.target.value })}
                placeholder="Shelf / batch inspection note..."
                className="rounded-md border border-neutral-300 p-2.5 text-[13px]"
              />
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={deForm.deductFromStock}
                  onChange={(e) => setDeForm({ ...deForm, deductFromStock: e.target.checked })}
                  className="rounded text-brand-green"
                />
                Deduct from active stock
              </label>
              <button type="submit" className="py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold">
                Save Write-off Record
              </button>
            </form>

            <div className="lg:col-span-7 rounded-lg bg-white border border-neutral-200 p-4">
              <h2 className="text-[15px] font-semibold mb-3">Write-off Log</h2>
              <div className="divide-y divide-neutral-100">
                {damagedRecords.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[13.5px] font-semibold">
                        {r.product_name} ({r.pack_size})
                      </div>
                      <div className="text-[12.5px] text-neutral-600">{r.batch_note}</div>
                      <div className="text-[11px] text-neutral-400">
                        {r.recorded_by_name} · {r.recorded_at}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase shrink-0 ${
                        r.record_type === 'expired' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {r.record_type} · {r.quantity}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: CATEGORIES */}
        {activeTab === 'categories' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <form
              onSubmit={handleCreateCategory}
              className="lg:col-span-4 rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3"
            >
              <h2 className="text-[15px] font-semibold">Add Category</h2>
              <input
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Category Name"
                className="rounded-md border border-neutral-300 px-3 py-2 text-[13px]"
              />
              <input
                value={catSub}
                onChange={(e) => setCatSub(e.target.value)}
                placeholder="Subtitle"
                className="rounded-md border border-neutral-300 px-3 py-2 text-[13px]"
              />
              <button type="submit" className="py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold">
                Create Category
              </button>
            </form>

            <div className="lg:col-span-8 rounded-lg bg-white border border-neutral-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {categories.map((c) => (
                <div key={c.id} className="p-3 rounded-md border border-neutral-200 flex items-center justify-between">
                  <div>
                    <div className="text-[14px] font-semibold">{c.name}</div>
                    <div className="text-[12px] text-neutral-500">{c.subtitle}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-neutral-100 text-[11px] font-semibold">
                    {c.product_count} SKUs
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 7: STOCK AUDIT */}
        {activeTab === 'history' && (
          <div className="rounded-lg bg-white border border-neutral-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-200 font-semibold text-[14px]">Stock Movement Ledger</div>
            <div className="divide-y divide-neutral-100 md:hidden">
              {stockHistory.map((h) => (
                <div key={h.id} className="p-3 text-[13px]">
                  <div className="flex justify-between font-semibold">
                    <span>{h.product_name}</span>
                    <span className={`font-mono ${h.delta_qty < 0 ? 'text-red-600' : 'text-brand-green'}`}>
                      {h.delta_qty > 0 ? `+${h.delta_qty}` : h.delta_qty}
                    </span>
                  </div>
                  <div className="text-[12px] text-neutral-500">
                    {h.previous_qty} → {h.new_qty} · {h.reason} · {h.changed_by_name}
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
                  <tr>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5">Change</th>
                    <th className="px-4 py-2.5">Before → After</th>
                    <th className="px-4 py-2.5">Reason</th>
                    <th className="px-4 py-2.5">Actor</th>
                    <th className="px-4 py-2.5">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {stockHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="px-4 py-2.5 font-medium">{h.product_name}</td>
                      <td className={`px-4 py-2.5 font-mono font-bold ${h.delta_qty < 0 ? 'text-red-600' : 'text-brand-green'}`}>
                        {h.delta_qty > 0 ? `+${h.delta_qty}` : h.delta_qty}
                      </td>
                      <td className="px-4 py-2.5 font-mono">
                        {h.previous_qty} → {h.new_qty}
                      </td>
                      <td className="px-4 py-2.5">
                        {h.reason} {h.reference_id && `(${h.reference_id})`}
                      </td>
                      <td className="px-4 py-2.5">{h.changed_by_name}</td>
                      <td className="px-4 py-2.5 font-mono text-[12px] text-neutral-500">{h.changed_at}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* COMPLETE ADD / EDIT PRODUCT MODAL */}
        {productModal && (
          <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-3 sm:p-4">
            <form
              onSubmit={handleSaveProduct}
              className="bg-white rounded-xl max-w-3xl w-full p-5 sm:p-6 border border-neutral-200 max-h-[92vh] overflow-y-auto shadow-xl"
            >
              <div className="flex items-center justify-between pb-3 mb-4 border-b border-neutral-200">
                <div>
                  <h3 className="text-[17px] font-semibold text-neutral-900">
                    {productModal === 'create' ? 'Add New Grocery Product' : `Edit Product: ${productModal.name}`}
                  </h3>
                  <p className="text-[12px] text-neutral-500">
                    All pricing, stock limits, image, and metadata fields are saved directly to store inventory.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProductModal(null)}
                  className="p-1.5 rounded-full hover:bg-neutral-100"
                >
                  <Icon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="flex flex-col gap-5 text-[13px]">
                {/* Section 1: Product Information */}
                <section className="flex flex-col gap-3">
                  <h4 className="text-[12px] font-bold uppercase tracking-wide text-brand-green border-b border-neutral-100 pb-1">
                    1. Product Information
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Product Name <span className="text-red-600">*</span>
                      </label>
                      <input
                        required
                        value={form.name}
                        onChange={(e) => setForm({ ...form, name: e.target.value })}
                        placeholder="e.g. Fortune Sunlite Sunflower Oil"
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 focus:border-brand-green focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">Brand Name</label>
                      <input
                        value={form.brandName}
                        onChange={(e) => setForm({ ...form, brandName: e.target.value })}
                        placeholder="e.g. Fortune / Amul / Tata"
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 focus:border-brand-green focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Product Category <span className="text-red-600">*</span>
                      </label>
                      <select
                        value={form.categoryId}
                        onChange={(e) => setForm({ ...form, categoryId: Number(e.target.value) })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 bg-white focus:border-brand-green focus:outline-none"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                          Product SKU / ID <span className="text-red-600">*</span>
                        </label>
                        <input
                          required
                          value={form.sku}
                          onChange={(e) => setForm({ ...form, sku: e.target.value })}
                          placeholder="SSS-STP-099"
                          className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono text-[12.5px] focus:border-brand-green focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                          Barcode (Optional)
                        </label>
                        <input
                          value={form.barcode}
                          onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                          placeholder="890149900..."
                          className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono text-[12.5px] focus:border-brand-green focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Product Image Upload + Preview + Replace + Delete */}
                  <div>
                    <label className="block text-[12px] font-semibold text-neutral-700 mb-1.5">
                      Product Image / Logo
                    </label>
                    <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 flex flex-wrap items-center gap-4">
                      <div className="w-20 h-20 rounded-md bg-white border border-neutral-200 flex items-center justify-center overflow-hidden shrink-0">
                        {form.imageUrl ? (
                          <img src={form.imageUrl} alt="Preview" className="w-full h-full object-contain p-1" />
                        ) : (
                          <span className="text-[11px] text-neutral-400">No Image</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-[200px] flex flex-col gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-neutral-900 hover:bg-brand-green text-white text-[12px] font-semibold cursor-pointer transition-colors">
                            <Icon name="upload" className="text-[15px]" />
                            <span>{uploadingImg ? 'Uploading...' : form.imageUrl ? 'Replace Image' : 'Upload Image'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={uploadingImg}
                              onChange={(e) => handleImageUpload(e.target.files?.[0])}
                              className="hidden"
                            />
                          </label>
                          {form.imageUrl && (
                            <button
                              type="button"
                              onClick={handleDeleteImage}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-red-300 text-red-700 hover:bg-red-50 text-[12px] font-semibold"
                            >
                              <Icon name="delete" className="text-[15px]" />
                              <span>Delete Image</span>
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={form.imageUrl}
                          onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                          placeholder="Or enter existing /assets/... image path"
                          className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-[12px] font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Product Description + AI Generator */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                      <label className="text-[12px] font-semibold text-neutral-700">Product Description</label>
                      <button
                        type="button"
                        disabled={aiDescLoading}
                        onClick={handleGenerateAiDescription}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-brand-green bg-green-50 hover:bg-brand-green hover:text-white text-brand-green text-[12px] font-semibold transition-colors disabled:opacity-50"
                      >
                        <span>✨ {aiDescLoading ? 'Generating...' : 'Generate with AI'}</span>
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                      placeholder="Short customer-friendly description..."
                      className="w-full rounded-md border border-neutral-300 p-2.5 focus:border-brand-green focus:outline-none"
                    />
                    {aiDraftPreview && (
                      <div className="mt-2 p-3 rounded-md bg-green-50/70 border border-brand-green/30 flex flex-col gap-2">
                        <div className="text-[11.5px] font-semibold text-brand-green">
                          AI Suggestion ({aiDraftPreview.source}) — existing text preserved:
                        </div>
                        <p className="text-[12.5px] text-neutral-800">{aiDraftPreview.description}</p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setForm((prev) => ({ ...prev, description: aiDraftPreview.description }));
                              setAiDraftPreview(null);
                            }}
                            className="px-2.5 py-1 rounded bg-brand-green text-white text-[11.5px] font-semibold"
                          >
                            Replace Existing
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setForm((prev) => ({
                                ...prev,
                                description: `${prev.description.trim()} ${aiDraftPreview.description}`.trim(),
                              }));
                              setAiDraftPreview(null);
                            }}
                            className="px-2.5 py-1 rounded border border-brand-green text-brand-green bg-white text-[11.5px] font-semibold"
                          >
                            Append
                          </button>
                          <button
                            type="button"
                            onClick={() => setAiDraftPreview(null)}
                            className="px-2.5 py-1 rounded border border-neutral-300 text-neutral-600 bg-white text-[11.5px]"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* Section 2: Pricing Information */}
                <section className="flex flex-col gap-3">
                  <h4 className="text-[12px] font-bold uppercase tracking-wide text-brand-green border-b border-neutral-100 pb-1">
                    2. Pricing Information
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Purchase Price (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={form.purchasePrice}
                        onChange={(e) => setForm({ ...form, purchasePrice: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono focus:border-brand-green focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Selling Price (₹) <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        value={form.sellingPrice}
                        onChange={(e) => setForm({ ...form, sellingPrice: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono focus:border-brand-green focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        MRP (₹) <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        required
                        value={form.mrp}
                        onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono focus:border-brand-green focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Auto-Calculated Discount & Profit Margin */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg bg-neutral-50 border border-neutral-200 p-3">
                    <div>
                      <div className="text-[11px] font-semibold uppercase text-neutral-500">
                        Discount (Auto Calculated)
                      </div>
                      <div className="text-[15px] font-bold text-brand-green tabular-nums mt-0.5">
                        {calcDiscountPct}% OFF (₹{calcDiscountAmt} saved)
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold uppercase text-neutral-500">
                        Profit Margin (Auto Calculated)
                      </div>
                      <div
                        className={`text-[15px] font-bold tabular-nums mt-0.5 ${
                          calcProfitAmt < 0 ? 'text-red-600' : 'text-neutral-900'
                        }`}
                      >
                        ₹{calcProfitAmt} / unit ({calcMarginPct}%)
                      </div>
                    </div>
                  </div>
                </section>

                {/* Section 3: Stock Information */}
                <section className="flex flex-col gap-3">
                  <h4 className="text-[12px] font-bold uppercase tracking-wide text-brand-green border-b border-neutral-100 pb-1">
                    3. Stock & Supply Information
                  </h4>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Available Stock Quantity <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={form.stockQty}
                        onChange={(e) => setForm({ ...form, stockQty: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono focus:border-brand-green focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Minimum Stock Level <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={form.lowStockThreshold}
                        onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono focus:border-brand-green focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Maximum Stock Level <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={form.maxStockLevel}
                        onChange={(e) => setForm({ ...form, maxStockLevel: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono focus:border-brand-green focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">Unit</label>
                      <select
                        value={form.unit}
                        onChange={(e) => setForm({ ...form, unit: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 bg-white focus:border-brand-green focus:outline-none"
                      >
                        {PRODUCT_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Pack Size Label <span className="text-red-600">*</span>
                      </label>
                      <input
                        required
                        value={form.packSize}
                        onChange={(e) => setForm({ ...form, packSize: e.target.value })}
                        placeholder={`e.g. 1 ${form.unit}`}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 focus:border-brand-green focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">Supplier Name</label>
                      <input
                        value={form.supplierName}
                        onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                        placeholder="e.g. Dhule Agro Distributors"
                        className="w-full rounded-md border border-neutral-300 px-3 py-2 focus:border-brand-green focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Manufacturing Date (Optional)
                      </label>
                      <input
                        type="date"
                        value={form.mfgDate}
                        onChange={(e) => setForm({ ...form, mfgDate: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                        Expiry Date (Optional)
                      </label>
                      <input
                        type="date"
                        value={form.expiryDate}
                        onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-3 py-2"
                      />
                    </div>
                  </div>
                </section>

                {formError && (
                  <div role="alert" className="p-3 rounded-md bg-red-50 border border-red-200 text-red-800 text-[12.5px] font-semibold">
                    {formError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-3 border-t border-neutral-200">
                  <button
                    type="button"
                    onClick={() => setProductModal(null)}
                    className="px-4 py-2 rounded-md border border-neutral-300 text-[13px] font-semibold text-neutral-700 hover:bg-neutral-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-semibold"
                  >
                    Save Product
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* CREATE RESTOCK REQUEST MODAL */}
        {restockModal && (
          <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
            <form
              onSubmit={handleSubmitRestockRequest}
              className="bg-white rounded-xl max-w-md w-full p-5 border border-neutral-200 shadow-xl flex flex-col gap-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold">Create Restock Request</h3>
                <button type="button" onClick={() => setRestockModal(null)}>
                  <Icon name="close" className="text-[20px]" />
                </button>
              </div>
              <div className="p-3 rounded-md bg-neutral-50 border border-neutral-200 text-[12.5px]">
                <div className="font-semibold text-neutral-900">
                  {restockModal.name} ({restockModal.packSize})
                </div>
                <div className="text-neutral-600 mt-0.5">
                  Stock: <strong>{restockModal.currentStock}</strong> · Avg Daily Sales:{' '}
                  <strong>{restockModal.avgDailySales}/day</strong> · AI Rec:{' '}
                  <strong>{restockModal.recommendedRestockQty}</strong> ({restockModal.priority})
                </div>
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-neutral-700 mb-1">
                  Requested Restock Quantity
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full rounded-md border border-neutral-300 px-3 py-2 font-mono text-[13px]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-neutral-700 mb-1">Manager Note</label>
                <textarea
                  rows={2}
                  value={restockNote}
                  onChange={(e) => setRestockNote(e.target.value)}
                  className="w-full rounded-md border border-neutral-300 p-2.5 text-[13px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRestockModal(null)}
                  className="px-4 py-2 rounded-md border border-neutral-300 text-[13px] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-md bg-brand-green hover:bg-light-primary text-white text-[13px] font-semibold"
                >
                  Submit Restock Request
                </button>
              </div>
            </form>
          </div>
        )}
      </StaffShell>
    </div>
  );
}
