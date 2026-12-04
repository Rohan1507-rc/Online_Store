import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { useAuth } from './AuthContext.jsx';

const ShopContext = createContext(null);

const EMPTY_CART = {
  items: [],
  totalItems: 0,
  subtotal: 0,
  handlingFee: 0,
  grandTotal: 0,
  priceChanges: [],
  stockIssues: [],
  hasPriceChanges: false,
  hasStockIssues: false,
};

export function ShopProvider({ children }) {
  const { user, refreshNotifications } = useAuth();
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState(EMPTY_CART);
  const [wishlistIds, setWishlistIds] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone, id: Date.now() });
    setTimeout(() => {
      setToast((prev) => (prev && Date.now() - prev.id >= 3200 ? null : prev));
    }, 3400);
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const [catRes, prodRes] = await Promise.all([
        apiFetch('/api/categories'),
        apiFetch('/api/products'),
      ]);
      setCategories(catRes.categories || []);
      setProducts(prodRes.products || []);
    } catch (_) {}
  }, []);

  const refreshCart = useCallback(async () => {
    if (!user) {
      setCart(EMPTY_CART);
      setWishlistIds([]);
      return;
    }
    try {
      const [cartData, wishData] = await Promise.all([
        apiFetch('/api/cart'),
        apiFetch('/api/wishlist'),
      ]);
      setCart(cartData);
      setWishlistIds(wishData.wishlistIds || []);
    } catch (_) {}
  }, [user]);

  useEffect(() => {
    refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const addToCart = async (productId, quantity = 1) => {
    if (!user) {
      showToast('Please sign in as a Customer to add items to your cart.', 'warn');
      return false;
    }
    try {
      const data = await apiFetch('/api/cart', { method: 'POST', body: { productId, quantity } });
      setCart(data);
      showToast('Added to basket', 'success');
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    }
  };

  const updateCartQty = async (productId, quantity) => {
    if (!user) return;
    try {
      const data = await apiFetch(`/api/cart/${productId}`, {
        method: 'PATCH',
        body: { quantity },
      });
      setCart(data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const confirmCartPrices = async () => {
    const data = await apiFetch('/api/cart/confirm-prices', { method: 'POST' });
    setCart(data);
    refreshNotifications();
    showToast('New prices confirmed!', 'success');
    return data;
  };

  const toggleWishlist = async (productId) => {
    if (!user) {
      showToast('Please sign in to save items to your wishlist.', 'warn');
      return;
    }
    try {
      const data = await apiFetch('/api/wishlist/toggle', {
        method: 'POST',
        body: { productId },
      });
      setWishlistIds(data.wishlistIds || []);
      showToast(data.saved ? 'Saved to wishlist' : 'Removed from wishlist', 'info');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <ShopContext.Provider
      value={{
        categories,
        products,
        cart,
        wishlistIds,
        searchQuery,
        setSearchQuery,
        activeCategory,
        setActiveCategory,
        toast,
        showToast,
        refreshCatalog,
        refreshCart,
        addToCart,
        updateCartQty,
        confirmCartPrices,
        toggleWishlist,
      }}
    >
      {children}
    </ShopContext.Provider>
  );
}

export function useShop() {
  return useContext(ShopContext);
}
