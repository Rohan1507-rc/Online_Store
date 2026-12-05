export function hasAnyPerm(user, required = []) {
  if (!user) return false;
  if (user.role === 'owner_admin') return true;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (perms.includes('*')) return true;
  return required.some((p) => perms.includes(p));
}

export function getStaffHome(user) {
  if (!user || user.role === 'customer') return null;
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  if (user.role === 'owner_admin' || perms.includes('*')) {
    return { label: 'Owner Admin', path: '/dashboard/owner' };
  }
  if (perms.includes('employees:manage') || perms.includes('roles:manage') || perms.includes('riders:manage')) {
    return { label: 'HR Console', path: '/dashboard/hr' };
  }
  if (perms.includes('inventory:manage') || perms.includes('categories:manage') || perms.includes('expiry:manage')) {
    return { label: 'Inventory', path: '/dashboard/inventory' };
  }
  if (perms.includes('pricing:manage') || perms.includes('policies:manage') || perms.includes('price_history:view')) {
    return { label: 'Price & Policy', path: '/dashboard/pricing' };
  }
  if (perms.includes('returns:manage') || perms.includes('complaints:manage')) {
    return { label: 'Support', path: '/dashboard/support' };
  }
  if (perms.includes('orders:view')) {
    return { label: 'Order Viewer', path: '/dashboard/viewer' };
  }
  if (perms.includes('delivery:rider') || user.role === 'rider') {
    return { label: 'Rider Deliveries', path: '/dashboard/rider' };
  }
  return null;
}

export function getDefaultHomePath(user) {
  const staff = getStaffHome(user);
  return staff ? staff.path : '/';
}
