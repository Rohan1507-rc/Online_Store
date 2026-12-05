import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useShop } from '../context/ShopContext.jsx';
import { StaffShell } from '../components/StaffShell.jsx';
import { Icon } from '../components/Icon.jsx';

export function HrDashboard() {
  const { user } = useAuth();
  const { showToast } = useShop();
  const [activeTab, setActiveTab] = useState('overview');

  const [summary, setSummary] = useState(null);
  const [roles, setRoles] = useState([]);
  const [permCatalog, setPermCatalog] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [riders, setRiders] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  // Create Employee
  const [empForm, setEmpForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    password: '',
    role: 'order_viewer',
    permissions: ['orders:view'],
  });
  const [editingEmp, setEditingEmp] = useState(null);
  const [empDetail, setEmpDetail] = useState(null);

  // Create / Edit Custom Role
  const [roleForm, setRoleForm] = useState({ name: '', description: '', permissions: ['orders:view'] });
  const [editingRole, setEditingRole] = useState(null);

  // Create / Edit Rider
  const [riderForm, setRiderForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    vehicleNo: '',
    riderCode: '',
    password: '',
    permissions: ['delivery:rider'],
  });
  const [riderDetail, setRiderDetail] = useState(null);
  const [editingRider, setEditingRider] = useState(null);

  const loadAll = useCallback(async () => {
    const [sumRes, roleRes, permRes, empRes, ridRes, audRes] = await Promise.all([
      apiFetch('/api/hr/summary'),
      apiFetch('/api/hr/roles'),
      apiFetch('/api/hr/permissions'),
      apiFetch('/api/hr/employees'),
      apiFetch('/api/hr/riders'),
      apiFetch('/api/hr/audit-logs'),
    ]);
    setSummary(sumRes);
    setRoles(roleRes.roles || []);
    setPermCatalog(permRes.permissions || []);
    setEmployees(empRes.employees || []);
    setRiders(ridRes.riders || []);
    setAuditLogs(audRes.logs || []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const assignableRoles = roles.filter((r) => {
    if (r.slug === 'customer' || r.slug === 'owner_admin' || r.slug === 'rider') return false;
    if (r.slug === 'hr' && user?.role !== 'owner_admin' && !user?.canCreateHr) return false;
    return true;
  });

  const handleEmpRoleChange = (slug) => {
    const found = roles.find((r) => r.slug === slug);
    setEmpForm((f) => ({
      ...f,
      role: slug,
      permissions: found ? [...found.permissions] : [],
    }));
  };

  const toggleArrItem = (arr, item) =>
    arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item];

  const handleCreateEmployee = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/hr/employees', { method: 'POST', body: empForm });
      setEmpForm({
        name: '',
        email: '',
        phone: '',
        address: '',
        password: '',
        role: 'order_viewer',
        permissions: ['orders:view'],
      });
      showToast('Employee account created', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveEmployeePerms = async (e) => {
    e.preventDefault();
    if (!editingEmp) return;
    try {
      await apiFetch(`/api/hr/employees/${editingEmp.id}`, {
        method: 'PATCH',
        body: {
          name: editingEmp.name,
          phone: editingEmp.phone,
          address: editingEmp.address,
          role: editingEmp.role,
          permissions: editingEmp.permissions,
        },
      });
      setEditingEmp(null);
      showToast('Employee role & permissions updated', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const toggleEmployeeActive = async (emp) => {
    try {
      await apiFetch(`/api/hr/employees/${emp.id}`, {
        method: 'PATCH',
        body: { isActive: !emp.isActive },
      });
      showToast(`${emp.name} ${emp.isActive ? 'deactivated' : 'activated'}`, 'info');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openEmployeeDetail = async (emp) => {
    try {
      const data = await apiFetch(`/api/hr/employees/${emp.id}`);
      setEmpDetail(data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateRole = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/hr/roles', { method: 'POST', body: roleForm });
      setRoleForm({ name: '', description: '', permissions: ['orders:view'] });
      showToast('Custom role created', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    if (!editingRole) return;
    try {
      await apiFetch(`/api/hr/roles/${editingRole.slug}`, {
        method: 'PATCH',
        body: {
          name: editingRole.name,
          description: editingRole.description,
          permissions: editingRole.permissions,
        },
      });
      setEditingRole(null);
      showToast('Role updated', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleDeleteRole = async (slug) => {
    try {
      await apiFetch(`/api/hr/roles/${slug}`, { method: 'DELETE' });
      showToast('Custom role deleted', 'info');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCreateRider = async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/hr/riders', { method: 'POST', body: riderForm });
      setRiderForm({
        name: '',
        email: '',
        phone: '',
        address: '',
        vehicleNo: '',
        riderCode: '',
        password: '',
        permissions: ['delivery:rider'],
      });
      showToast('Delivery rider registered', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const toggleRiderActive = async (r) => {
    try {
      await apiFetch(`/api/hr/riders/${r.id}`, {
        method: 'PATCH',
        body: { isActive: !r.isActive },
      });
      showToast(`Rider ${r.name} ${r.isActive ? 'deactivated' : 'activated'}`, 'info');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSaveRider = async (e) => {
    e.preventDefault();
    if (!editingRider) return;
    try {
      await apiFetch(`/api/hr/riders/${editingRider.id}`, {
        method: 'PATCH',
        body: {
          name: editingRider.name,
          phone: editingRider.phone,
          address: editingRider.address,
          vehicleNo: editingRider.vehicleNo,
          permissions: editingRider.permissions,
        },
      });
      setEditingRider(null);
      showToast('Rider updated', 'success');
      loadAll();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const openRiderDetail = async (r) => {
    try {
      const data = await apiFetch(`/api/hr/riders/${r.id}`);
      setRiderDetail(data);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const m = summary?.metrics || {};
  const roleDist = summary?.roleDistribution || [];
  const maxRoleCount = Math.max(1, ...roleDist.map((r) => Number(r.user_count || 0)));

  const navItems = [
    { id: 'overview', label: 'HR Overview', icon: 'analytics' },
    { id: 'employees', label: 'Employees & Perms', icon: 'manage_accounts', badge: employees.length },
    { id: 'roles', label: 'Custom Roles', icon: 'security' },
    { id: 'riders', label: 'Rider Management', icon: 'two_wheeler', badge: riders.length },
    { id: 'audit', label: 'Permission Audit', icon: 'history' },
  ];

  return (
    <StaffShell
      title="HR & Workforce Management"
      subtitle="Manage store employees, custom roles, granular permissions & delivery riders"
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {activeTab === 'overview' && (
        <div className="flex flex-col gap-5">
          {/* 4 Core HR Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg bg-white border border-neutral-200 p-4 border-l-4 border-l-neutral-900">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Total Employees</div>
              <div className="text-[24px] font-bold text-neutral-900 tabular-nums mt-0.5">
                {m.totalEmployees ?? 0}
              </div>
              <div className="text-[12px] text-neutral-500">Store staff & managers</div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-4 border-l-4 border-l-brand-green">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Active Employees</div>
              <div className="text-[24px] font-bold text-brand-green tabular-nums mt-0.5">
                {m.activeEmployees ?? 0}
              </div>
              <div className="text-[12px] text-neutral-500">Authorized & active</div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-4 border-l-4 border-l-brand-yellow">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Total Riders</div>
              <div className="text-[24px] font-bold text-neutral-900 tabular-nums mt-0.5">
                {m.totalRiders ?? 0}
              </div>
              <div className="text-[12px] text-neutral-500">Registered delivery fleet</div>
            </div>
            <div className="rounded-lg bg-white border border-neutral-200 p-4 border-l-4 border-l-emerald-600">
              <div className="text-[11px] font-semibold uppercase text-neutral-500">Active Riders</div>
              <div className="text-[24px] font-bold text-emerald-700 tabular-nums mt-0.5">
                {m.activeRiders ?? 0}
              </div>
              <div className="text-[12px] text-neutral-500">Available for dispatch</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Role Distribution */}
            <div className="lg:col-span-5 rounded-lg bg-white border border-neutral-200 p-4">
              <h2 className="text-[15px] font-semibold text-neutral-900 mb-3">Role Distribution</h2>
              <div className="flex flex-col gap-2.5">
                {roleDist.map((r) => {
                  const pct = Math.max(4, Math.round((Number(r.user_count) / maxRoleCount) * 100));
                  return (
                    <div key={r.slug} className="flex flex-col gap-1">
                      <div className="flex justify-between text-[13px]">
                        <span className="font-medium text-neutral-800">
                          {r.name} {!r.is_system && <span className="text-[11px] text-brand-green">(Custom)</span>}
                        </span>
                        <span className="font-mono font-semibold tabular-nums">{r.user_count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-neutral-100 overflow-hidden">
                        <div className="h-full bg-brand-green rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recently Created Accounts */}
            <div className="lg:col-span-7 rounded-lg bg-white border border-neutral-200 p-4">
              <h2 className="text-[15px] font-semibold text-neutral-900 mb-3">Recently Created Accounts</h2>
              <div className="divide-y divide-neutral-100">
                {(summary?.recentlyCreated || []).map((u) => (
                  <div key={u.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div className="min-w-0">
                      <div className="font-semibold text-neutral-900">
                        {u.name} {u.riderCode && <span className="font-mono text-[11px] text-brand-green">({u.riderCode})</span>}
                      </div>
                      <div className="font-mono text-[11.5px] text-neutral-500">{u.email}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded bg-neutral-100 text-[11px] font-medium">
                        {u.roleLabel}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${u.isActive ? 'bg-green-50 text-brand-green' : 'bg-red-50 text-red-700'}`}>
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Recent Permission Changes */}
          <div className="rounded-lg bg-white border border-neutral-200 p-4">
            <h2 className="text-[15px] font-semibold text-neutral-900 mb-3">Recent Permission & Role Changes</h2>
            <div className="divide-y divide-neutral-100">
              {(summary?.recentPermissionChanges || []).map((log) => (
                <div key={log.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <div>
                    <span className="font-mono font-semibold text-brand-green mr-2">{log.action}</span>
                    <span className="text-neutral-700">by <strong>{log.actor_name}</strong></span>
                    <span className="font-mono text-[11px] text-neutral-500 ml-2">{log.details_json}</span>
                  </div>
                  <span className="font-mono text-[11px] text-neutral-400">{log.created_at}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'employees' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Create Employee Form */}
          <form
            onSubmit={handleCreateEmployee}
            className="lg:col-span-5 rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3 text-[13px]"
          >
            <h2 className="text-[15px] font-semibold">Add Employee Account</h2>
            <input
              required
              value={empForm.name}
              onChange={(e) => setEmpForm({ ...empForm, name: e.target.value })}
              placeholder="Full Name"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                required
                type="email"
                value={empForm.email}
                onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                placeholder="Email"
                className="rounded-md border border-neutral-300 px-3 py-2"
              />
              <input
                required
                value={empForm.phone}
                onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })}
                placeholder="Mobile Number"
                className="rounded-md border border-neutral-300 px-3 py-2"
              />
            </div>
            <input
              value={empForm.address}
              onChange={(e) => setEmpForm({ ...empForm, address: e.target.value })}
              placeholder="Address"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                required
                type="password"
                value={empForm.password}
                onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })}
                placeholder="Login Password (min 6)"
                className="rounded-md border border-neutral-300 px-3 py-2"
              />
              <select
                value={empForm.role}
                onChange={(e) => handleEmpRoleChange(e.target.value)}
                className="rounded-md border border-neutral-300 px-3 py-2 bg-white"
              >
                {assignableRoles.map((r) => (
                  <option key={r.slug} value={r.slug}>{r.name}</option>
                ))}
              </select>
            </div>

            <div>
              <div className="text-[11px] font-semibold uppercase text-neutral-500 mb-1.5">
                Assign Granular Permissions
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-2.5 rounded-md border border-neutral-200 bg-neutral-50">
                {permCatalog.map((p) => (
                  <label key={p.key} className="flex items-center gap-2 text-[12px]">
                    <input
                      type="checkbox"
                      checked={empForm.permissions.includes(p.key)}
                      onChange={() =>
                        setEmpForm((f) => ({
                          ...f,
                          permissions: toggleArrItem(f.permissions, p.key),
                        }))
                      }
                      className="rounded text-brand-green"
                    />
                    <span className="truncate">{p.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <button type="submit" className="py-2 rounded-md bg-brand-green text-white font-semibold">
              Create Employee Account
            </button>
          </form>

          {/* Employee List */}
          <div className="lg:col-span-7 rounded-lg bg-white border border-neutral-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-200 font-semibold text-[14px] bg-neutral-50">
              Store Employees ({employees.length})
            </div>
            <div className="divide-y divide-neutral-100">
              {employees.map((emp) => {
                const isOwner = emp.role === 'owner_admin';
                return (
                  <div key={emp.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-neutral-900">{emp.name}</span>
                        <span className={`px-2 py-0.5 rounded text-[10.5px] font-semibold ${emp.isActive ? 'bg-green-50 text-brand-green' : 'bg-red-50 text-red-700'}`}>
                          {emp.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <div className="font-mono text-[11.5px] text-neutral-500">
                        {emp.email} · {emp.phone}
                      </div>
                      <div className="text-[12px] text-neutral-600 mt-0.5">
                        Role: <strong>{emp.roleLabel}</strong> · {emp.permissions.length} permission(s)
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEmployeeDetail(emp)}
                        className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium hover:border-brand-green"
                      >
                        Activity
                      </button>
                      {(!isOwner || user?.role === 'owner_admin') && (
                        <>
                          <button
                            type="button"
                            onClick={() => setEditingEmp({ ...emp })}
                            className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium hover:border-brand-green"
                          >
                            Permissions
                          </button>
                          {!isOwner && (
                            <button
                              type="button"
                              onClick={() => toggleEmployeeActive(emp)}
                              className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium"
                            >
                              {emp.isActive ? 'Deactivate' : 'Activate'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'roles' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={handleCreateRole}
            className="lg:col-span-5 rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3 text-[13px]"
          >
            <h2 className="text-[15px] font-semibold">Create Custom Employee Role</h2>
            <input
              required
              value={roleForm.name}
              onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
              placeholder="Role Name (e.g. Shift Supervisor)"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <input
              value={roleForm.description}
              onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
              placeholder="Role description"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <div>
              <div className="text-[11px] font-semibold uppercase text-neutral-500 mb-1.5">
                Default Role Permissions
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto p-2.5 rounded-md border border-neutral-200 bg-neutral-50">
                {permCatalog.map((p) => (
                  <label key={p.key} className="flex items-center gap-2 text-[12px]">
                    <input
                      type="checkbox"
                      checked={roleForm.permissions.includes(p.key)}
                      onChange={() =>
                        setRoleForm((f) => ({
                          ...f,
                          permissions: toggleArrItem(f.permissions, p.key),
                        }))
                      }
                      className="rounded text-brand-green"
                    />
                    <span className="truncate">{p.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <button type="submit" className="py-2 rounded-md bg-brand-green text-white font-semibold">
              Create Custom Role
            </button>
          </form>

          <div className="lg:col-span-7 rounded-lg bg-white border border-neutral-200 divide-y divide-neutral-100">
            <div className="px-4 py-3 font-semibold text-[14px] bg-neutral-50">
              All Roles ({roles.length})
            </div>
            {roles.map((r) => (
              <div key={r.slug} className="p-3.5 flex flex-wrap items-start justify-between gap-3 text-[13px]">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-neutral-900">{r.name}</span>
                    <span className="px-2 py-0.5 rounded bg-neutral-100 text-[10.5px] font-semibold">
                      {r.isSystem ? 'System' : 'Custom'}
                    </span>
                    <span className="text-[11.5px] text-neutral-500">· {r.assignedCount} user(s)</span>
                  </div>
                  <p className="text-[12px] text-neutral-600 mt-0.5">{r.description}</p>
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {r.permissions.map((p) => (
                      <span key={p} className="px-1.5 py-0.5 rounded bg-green-50 text-brand-green font-mono text-[10.5px]">
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
                {r.slug !== 'owner_admin' && r.slug !== 'customer' && (
                  <div className="flex gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingRole({ ...r })}
                      className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium hover:border-brand-green"
                    >
                      Edit
                    </button>
                    {!r.isSystem && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRole(r.slug)}
                        className="px-2.5 py-1 rounded border border-red-200 text-red-700 text-[12px] font-medium hover:bg-red-50"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'riders' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <form
            onSubmit={handleCreateRider}
            className="lg:col-span-5 rounded-lg bg-white border border-neutral-200 p-4 flex flex-col gap-3 text-[13px]"
          >
            <h2 className="text-[15px] font-semibold">Register Delivery Rider</h2>
            <input
              required
              value={riderForm.name}
              onChange={(e) => setRiderForm({ ...riderForm, name: e.target.value })}
              placeholder="Rider Full Name"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                required
                type="email"
                value={riderForm.email}
                onChange={(e) => setRiderForm({ ...riderForm, email: e.target.value })}
                placeholder="Login Email"
                className="rounded-md border border-neutral-300 px-3 py-2"
              />
              <input
                required
                value={riderForm.phone}
                onChange={(e) => setRiderForm({ ...riderForm, phone: e.target.value })}
                placeholder="Mobile Number"
                className="rounded-md border border-neutral-300 px-3 py-2"
              />
            </div>
            <input
              required
              value={riderForm.address}
              onChange={(e) => setRiderForm({ ...riderForm, address: e.target.value })}
              placeholder="Home / Base Address"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                value={riderForm.riderCode}
                onChange={(e) => setRiderForm({ ...riderForm, riderCode: e.target.value })}
                placeholder="Rider ID (auto e.g. RDR-0002)"
                className="rounded-md border border-neutral-300 px-3 py-2 font-mono"
              />
              <input
                required
                value={riderForm.vehicleNo}
                onChange={(e) => setRiderForm({ ...riderForm, vehicleNo: e.target.value })}
                placeholder="Vehicle No (KA-01-...)"
                className="rounded-md border border-neutral-300 px-3 py-2 font-mono"
              />
            </div>
            <input
              required
              type="password"
              value={riderForm.password}
              onChange={(e) => setRiderForm({ ...riderForm, password: e.target.value })}
              placeholder="Login Password (min 6)"
              className="rounded-md border border-neutral-300 px-3 py-2"
            />
            <div className="p-2.5 rounded-md border border-neutral-200 bg-neutral-50 flex flex-wrap gap-3">
              {permCatalog
                .filter((p) => ['delivery:rider', 'orders:view'].includes(p.key))
                .map((p) => (
                  <label key={p.key} className="flex items-center gap-2 text-[12px]">
                    <input
                      type="checkbox"
                      checked={riderForm.permissions.includes(p.key)}
                      onChange={() =>
                        setRiderForm((f) => ({
                          ...f,
                          permissions: toggleArrItem(f.permissions, p.key),
                        }))
                      }
                      className="rounded text-brand-green"
                    />
                    {p.label}
                  </label>
                ))}
            </div>
            <button type="submit" className="py-2 rounded-md bg-brand-green text-white font-semibold">
              Create Rider Account
            </button>
          </form>

          <div className="lg:col-span-7 rounded-lg bg-white border border-neutral-200 divide-y divide-neutral-100">
            <div className="px-4 py-3 font-semibold text-[14px] bg-neutral-50">
              Delivery Riders ({riders.length})
            </div>
            {riders.map((r) => (
              <div key={r.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] font-bold text-brand-green">{r.riderCode}</span>
                    <span className="font-semibold text-neutral-900">{r.name}</span>
                    <span className={`px-2 py-0.5 rounded text-[10.5px] font-semibold ${r.isActive ? 'bg-green-50 text-brand-green' : 'bg-red-50 text-red-700'}`}>
                      {r.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                  <div className="font-mono text-[11.5px] text-neutral-500">
                    {r.email} · {r.phone} · {r.vehicleNo}
                  </div>
                  <div className="text-[12px] text-neutral-600 mt-0.5">
                    {r.address || 'No address'} · Deliveries: {r.completedDeliveries}/{r.totalDeliveries}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openRiderDetail(r)}
                    className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium hover:border-brand-green"
                  >
                    Activity
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingRider({ ...r })}
                    className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleRiderActive(r)}
                    className="px-2.5 py-1 rounded border border-neutral-300 text-[12px] font-medium"
                  >
                    {r.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'audit' && (
        <div className="rounded-lg bg-white border border-neutral-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-[12.5px]">
            <thead className="bg-neutral-50 border-b border-neutral-200 text-[11px] uppercase text-neutral-500">
              <tr>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Entity</th>
                <th className="px-4 py-2.5">Details</th>
                <th className="px-4 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 font-semibold">{log.actor_name}</td>
                  <td className="px-4 py-2.5 font-mono text-brand-green">{log.action}</td>
                  <td className="px-4 py-2.5 font-mono">{log.entity_type} #{log.entity_id}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] max-w-md truncate">{log.details_json}</td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-neutral-500">{log.created_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit Employee Permissions Modal */}
      {editingEmp && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEmployeePerms} className="bg-white rounded-xl max-w-lg w-full p-5 border border-neutral-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[16px] font-semibold">Edit Employee: {editingEmp.name}</h3>
              <button type="button" onClick={() => setEditingEmp(null)}>
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3 text-[13px]">
              <input
                value={editingEmp.name}
                onChange={(e) => setEditingEmp({ ...editingEmp, name: e.target.value })}
                placeholder="Name"
                className="rounded-md border border-neutral-300 px-3 py-1.5"
              />
              <input
                value={editingEmp.phone}
                onChange={(e) => setEditingEmp({ ...editingEmp, phone: e.target.value })}
                placeholder="Phone"
                className="rounded-md border border-neutral-300 px-3 py-1.5"
              />
              <input
                value={editingEmp.address || ''}
                onChange={(e) => setEditingEmp({ ...editingEmp, address: e.target.value })}
                placeholder="Address"
                className="sm:col-span-2 rounded-md border border-neutral-300 px-3 py-1.5"
              />
              <select
                value={editingEmp.role}
                onChange={(e) => {
                  const slug = e.target.value;
                  const found = roles.find((r) => r.slug === slug);
                  setEditingEmp({
                    ...editingEmp,
                    role: slug,
                    permissions: found ? [...found.permissions] : editingEmp.permissions,
                  });
                }}
                className="sm:col-span-2 rounded-md border border-neutral-300 px-3 py-1.5"
              >
                {assignableRoles.map((r) => (
                  <option key={r.slug} value={r.slug}>{r.name}</option>
                ))}
              </select>
            </div>

            <div className="mb-4">
              <div className="text-[12px] font-semibold mb-1.5">Grant / Revoke Permissions</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto p-2.5 border border-neutral-200 rounded-md">
                {permCatalog.map((p) => (
                  <label key={p.key} className="flex items-center gap-2 text-[12px]">
                    <input
                      type="checkbox"
                      checked={editingEmp.permissions.includes(p.key)}
                      onChange={() =>
                        setEditingEmp({
                          ...editingEmp,
                          permissions: toggleArrItem(editingEmp.permissions, p.key),
                        })
                      }
                      className="rounded text-brand-green"
                    />
                    <span>{p.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingEmp(null)} className="px-4 py-2 rounded-md border border-neutral-200 text-[13px]">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Custom Role Modal */}
      {editingRole && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form onSubmit={handleSaveRole} className="bg-white rounded-xl max-w-lg w-full p-5 border border-neutral-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[16px] font-semibold">Edit Role: {editingRole.name}</h3>
              <button type="button" onClick={() => setEditingRole(null)}>
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="flex flex-col gap-2.5 mb-3 text-[13px]">
              <input
                value={editingRole.name}
                onChange={(e) => setEditingRole({ ...editingRole, name: e.target.value })}
                className="rounded-md border border-neutral-300 px-3 py-1.5"
              />
              <input
                value={editingRole.description}
                onChange={(e) => setEditingRole({ ...editingRole, description: e.target.value })}
                className="rounded-md border border-neutral-300 px-3 py-1.5"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto p-2.5 border border-neutral-200 rounded-md mb-4">
              {permCatalog.map((p) => (
                <label key={p.key} className="flex items-center gap-2 text-[12px]">
                  <input
                    type="checkbox"
                    checked={editingRole.permissions.includes(p.key)}
                    onChange={() =>
                      setEditingRole({
                        ...editingRole,
                        permissions: toggleArrItem(editingRole.permissions, p.key),
                      })
                    }
                    className="rounded text-brand-green"
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingRole(null)} className="px-4 py-2 rounded-md border border-neutral-200 text-[13px]">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold">
                Save Role
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Rider Modal */}
      {editingRider && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form onSubmit={handleSaveRider} className="bg-white rounded-xl max-w-md w-full p-5 border border-neutral-200">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[16px] font-semibold">Edit Rider: {editingRider.riderCode}</h3>
              <button type="button" onClick={() => setEditingRider(null)}>
                <Icon name="close" className="text-[20px]" />
              </button>
            </div>
            <div className="flex flex-col gap-2.5 mb-3 text-[13px]">
              <input
                value={editingRider.name}
                onChange={(e) => setEditingRider({ ...editingRider, name: e.target.value })}
                className="rounded-md border border-neutral-300 px-3 py-1.5"
              />
              <input
                value={editingRider.phone}
                onChange={(e) => setEditingRider({ ...editingRider, phone: e.target.value })}
                className="rounded-md border border-neutral-300 px-3 py-1.5"
              />
              <input
                value={editingRider.address || ''}
                onChange={(e) => setEditingRider({ ...editingRider, address: e.target.value })}
                className="rounded-md border border-neutral-300 px-3 py-1.5"
              />
              <input
                value={editingRider.vehicleNo || ''}
                onChange={(e) => setEditingRider({ ...editingRider, vehicleNo: e.target.value })}
                className="rounded-md border border-neutral-300 px-3 py-1.5 font-mono"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingRider(null)} className="px-4 py-2 rounded-md border border-neutral-200 text-[13px]">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-md bg-brand-green text-white text-[13px] font-semibold">
                Save Rider
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Employee Activity Detail Modal */}
      {empDetail && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={() => setEmpDetail(null)}>
          <div className="bg-white rounded-xl max-w-lg w-full p-5 border border-neutral-200 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-[16px] font-semibold">{empDetail.employee.name}</h3>
                <p className="text-[12px] text-neutral-500">{empDetail.employee.roleLabel} · {empDetail.employee.email}</p>
              </div>
              <button type="button" onClick={() => setEmpDetail(null)}><Icon name="close" className="text-[20px]" /></button>
            </div>
            <div className="text-[12px] text-neutral-600 mb-3">
              Address: {empDetail.employee.address || 'Not set'} · Phone: {empDetail.employee.phone}
            </div>
            <div className="text-[12px] font-semibold uppercase text-neutral-500 mb-2">Activity History</div>
            <div className="divide-y divide-neutral-100 text-[12px]">
              {empDetail.activity.length === 0 ? (
                <p className="py-4 text-neutral-500">No recorded activity yet.</p>
              ) : (
                empDetail.activity.map((a) => (
                  <div key={a.id} className="py-2">
                    <div className="font-mono font-semibold text-brand-green">{a.action}</div>
                    <div className="text-neutral-500">{a.created_at} · {a.details_json}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Rider Delivery Activity Modal */}
      {riderDetail && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" onClick={() => setRiderDetail(null)}>
          <div className="bg-white rounded-xl max-w-lg w-full p-5 border border-neutral-200 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-[16px] font-semibold">{riderDetail.rider.name} ({riderDetail.rider.riderCode})</h3>
                <p className="text-[12px] text-neutral-500">{riderDetail.rider.phone} · {riderDetail.rider.vehicleNo}</p>
              </div>
              <button type="button" onClick={() => setRiderDetail(null)}><Icon name="close" className="text-[20px]" /></button>
            </div>
            <div className="text-[12px] font-semibold uppercase text-neutral-500 mb-2">Assigned Delivery History</div>
            <div className="divide-y divide-neutral-100 text-[12.5px]">
              {riderDetail.deliveries.length === 0 ? (
                <p className="py-4 text-neutral-500">No deliveries assigned yet.</p>
              ) : (
                riderDetail.deliveries.map((d) => (
                  <div key={d.order_number} className="py-2 flex justify-between">
                    <div>
                      <span className="font-mono font-semibold text-brand-green">{d.order_number}</span>
                      <span className="ml-2 text-neutral-500">{d.created_at}</span>
                    </div>
                    <span className="uppercase font-semibold">{d.status.replace(/_/g, ' ')} · ₹{d.total_amount}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </StaffShell>
  );
}
