import React, { useState, useEffect, useCallback } from 'react'
import {
  Users,
  Activity,
  Package,
  Calendar,
  HardDrive,
  LifeBuoy,
  Shield,
  Search,
  RefreshCw,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Lock,
  Loader2,
  Upload,
  Download,
  Trash2,
  Send,
  UserCheck,
  UserX,
  Database,
} from 'lucide-react'
import { supabase } from './lib/supabase'
import { api, formatInr, PERMISSION_LIST } from './lib/api'

const STATUS_CLS = {
  active: 'bg-[#00B090]/15 text-[#008C73]',
  paid: 'bg-[#00B090]/15 text-[#008C73]',
  confirmed: 'bg-[#00B090]/15 text-[#008C73]',
  resolved: 'bg-[#00B090]/15 text-[#008C73]',
  completed: 'bg-blue-100 text-blue-700',
  admin: 'bg-[#673DE6]/15 text-[#673DE6]',
  staff: 'bg-indigo-100 text-indigo-700',
  customer: 'bg-slate-100 text-slate-700',
  pending: 'bg-amber-100 text-amber-800',
  open: 'bg-amber-100 text-amber-800',
  suspended: 'bg-red-100 text-red-700',
  cancelled: 'bg-red-100 text-red-700',
  closed: 'bg-slate-200 text-slate-600',
}

function Badge({ text }) {
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${STATUS_CLS[text] || 'bg-slate-100 text-slate-700'}`}>
      {String(text || '').replaceAll('_', ' ')}
    </span>
  )
}

function fmtDate(ts) {
  if (!ts) return 'Never'
  try {
    return new Date(ts).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
  } catch {
    return String(ts).slice(0, 16)
  }
}

export default function AdminMobileApp() {
  const [user, setUser] = useState(null)
  const [booting, setBooting] = useState(true)
  const [tab, setTab] = useState('members') // members | activity | orders | bookings | tickets | storage

  // Auth state
  const [authMode, setAuthMode] = useState('login')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // UI state
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [live, setLive] = useState(false)

  // Data state
  const [metrics, setMetrics] = useState(null)
  const [members, setMembers] = useState([])
  const [memberSearch, setMemberSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all') // all | customer | staff | admin | suspended
  const [expandedUserId, setExpandedUserId] = useState(null)

  const [logs, setLogs] = useState([])
  const [erpLogs, setErpLogs] = useState([])
  const [logTab, setLogTab] = useState('sdm')

  const [orders, setOrders] = useState([])
  const [appointments, setAppointments] = useState([])
  const [tickets, setTickets] = useState([])
  const [activeTicket, setActiveTicket] = useState(null)
  const [ticketMsgs, setTicketMsgs] = useState([])
  const [replyText, setReplyText] = useState('')

  const [storageFiles, setStorageFiles] = useState([])
  const [storageFolder, setStorageFolder] = useState('')
  const [uploading, setUploading] = useState(false)

  const isAllowed = user && (user.role === 'admin' || user.role === 'staff')

  useEffect(() => {
    api.me()
      .then((d) => setUser(d?.user || null))
      .catch(() => setUser(null))
      .finally(() => setBooting(false))

    const { data: sub } = supabase.auth.onAuthStateChange((_ev, session) => {
      if (session?.user) {
        api.me().then((d) => setUser(d?.user || null)).catch(() => {})
      } else {
        setUser(null)
      }
    })
    return () => sub?.subscription?.unsubscribe()
  }, [])

  const refreshData = useCallback(async () => {
    if (!isAllowed) return
    setLoading(true)
    setError('')
    try {
      const [ov, u, l, el, o, a, t] = await Promise.all([
        api.adminOverview().catch(() => ({ metrics: null })),
        api.adminUsers().catch(() => ({ users: [] })),
        api.adminActivityLogs(200).catch(() => ({ logs: [] })),
        api.adminErpAuditLogs(100).catch(() => ({ logs: [] })),
        api.adminOrders().catch(() => ({ orders: [] })),
        api.adminAppointments().catch(() => ({ appointments: [] })),
        api.adminTickets().catch(() => ({ tickets: [] })),
      ])
      setMetrics(ov.metrics)
      setMembers(u.users || [])
      setLogs(l.logs || [])
      setErpLogs(el.logs || [])
      setOrders(o.orders || [])
      setAppointments(a.appointments || [])
      setTickets(t.tickets || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [isAllowed])

  const refreshStorage = useCallback(async () => {
    if (!isAllowed) return
    try {
      const res = await api.listStorageFiles(storageFolder)
      setStorageFiles(res.files || [])
    } catch (err) {
      setError(err.message)
    }
  }, [isAllowed, storageFolder])

  useEffect(() => {
    if (isAllowed) {
      refreshData()
      refreshStorage()
    }
  }, [isAllowed, refreshData, refreshStorage])

  useEffect(() => {
    if (!isAllowed) return
    const ch = supabase
      .channel('sdm-apk-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sdm_user_profiles' }, () => refreshData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sdm_activity_logs' }, () => refreshData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sdm_orders' }, () => refreshData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sdm_appointments' }, () => refreshData())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sdm_tickets' }, () => refreshData())
      .subscribe((s) => setLive(s === 'SUBSCRIBED'))
    return () => { supabase.removeChannel(ch) }
  }, [isAllowed, refreshData])

  const handleAuth = async (e) => {
    e.preventDefault()
    setError('')
    setNotice('')
    setLoading(true)
    try {
      const res = authMode === 'signup'
        ? await api.register({ name: fullName, email, password })
        : await api.login({ email, password })
      setUser(res.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const updateAccess = async (member, patch) => {
    setError('')
    try {
      await api.adminUpdateUserAccess(member.id, {
        role: patch.role ?? member.role,
        permissions: patch.permissions ?? (Array.isArray(member.permissions) ? member.permissions : []),
        status: patch.status ?? member.status,
      })
      setNotice(`Updated access for ${member.email}`)
      refreshData()
    } catch (err) {
      setError(err.message)
    }
  }

  const togglePerm = (member, permId) => {
    const current = Array.isArray(member.permissions) ? member.permissions : []
    const next = current.includes(permId)
      ? current.filter((p) => p !== permId)
      : [...current, permId]
    updateAccess(member, { permissions: next })
  }

  const filteredMembers = members.filter((m) => {
    if (roleFilter === 'suspended' && m.status !== 'suspended') return false
    if (['customer', 'staff', 'admin'].includes(roleFilter) && m.role !== roleFilter) return false
    if (!memberSearch.trim()) return true
    const q = memberSearch.toLowerCase()
    return (
      String(m.email || '').toLowerCase().includes(q) ||
      String(m.name || '').toLowerCase().includes(q) ||
      String(m.company || '').toLowerCase().includes(q)
    )
  })

  if (booting) {
    return (
      <div className="min-h-screen bg-[#2F1C6A] text-white flex flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#00E0B8]" />
        <p className="text-sm font-semibold">Connecting to Supabase...</p>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#2F1C6A] via-[#3A2285] to-[#1D1E2C] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl overflow-hidden">
          <div className="bg-[#2F1C6A] text-white px-6 py-6 text-center space-y-2">
            <div className="mx-auto h-14 w-14 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center">
              <Shield className="h-7 w-7 text-[#00E0B8]" />
            </div>
            <h1 className="font-heading text-xl font-extrabold">SDM Members &amp; Access</h1>
            <p className="text-[11px] text-white/75 flex items-center justify-center gap-1.5">
              <Database className="h-3.5 w-3.5 text-[#00E0B8]" />
              Powered by Supabase Live Auth
            </p>
          </div>
          <div className="p-6 space-y-4">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F4F5FF] border border-[#E2E5F1]">
              <button
                type="button"
                onClick={() => { setAuthMode('login'); setError('') }}
                className={`py-2 rounded-lg text-xs font-bold ${authMode === 'login' ? 'bg-[#673DE6] text-white' : 'text-[#54577A]'}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setAuthMode('signup'); setError('') }}
                className={`py-2 rounded-lg text-xs font-bold ${authMode === 'signup' ? 'bg-[#673DE6] text-white' : 'text-[#54577A]'}`}
              >
                Admin Setup
              </button>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleAuth} className="space-y-3">
              {authMode === 'signup' && (
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full px-3.5 py-3 rounded-xl border border-[#E2E5F1] text-sm focus:border-[#673DE6] focus:outline-none"
                />
              )}
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@sdmachine.site"
                className="w-full px-3.5 py-3 rounded-xl border border-[#E2E5F1] text-sm focus:border-[#673DE6] focus:outline-none"
              />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full px-3.5 py-3 rounded-xl border border-[#E2E5F1] text-sm focus:border-[#673DE6] focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-[#673DE6] text-white font-bold text-sm shadow-lg flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{authMode === 'signup' ? 'Create Admin Account' : 'Open SDM Access App'}</span>
              </button>
            </form>
            <p className="text-[11px] text-[#54577A] text-center">
              Register with <code className="font-mono text-[#673DE6] font-bold">admin@sdmachine.site</code> for full admin access.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (!isAllowed) {
    return (
      <div className="min-h-screen bg-[#F4F5FF] flex items-center justify-center p-4">
        <div className="max-w-sm w-full bg-white rounded-3xl border border-[#E2E5F1] p-7 text-center space-y-4 shadow-md">
          <div className="mx-auto h-12 w-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="font-heading text-xl font-bold">Access Restricted</h1>
          <p className="text-xs text-[#54577A]">
            Signed in as <strong>{user.email}</strong> ({user.role}). Only SDM admins or staff can view member access data.
          </p>
          <button
            type="button"
            onClick={() => api.logout().then(() => setUser(null))}
            className="w-full py-2.5 rounded-xl bg-[#1D1E2C] text-white text-xs font-bold"
          >
            Sign Out
          </button>
        </div>
      </div>
    )
  }

  const navItems = [
    { id: 'members', label: 'Members', icon: Users },
    { id: 'activity', label: 'Activity', icon: Activity },
    { id: 'orders', label: 'Orders', icon: Package },
    { id: 'bookings', label: 'Bookings', icon: Calendar },
    { id: 'storage', label: 'Storage', icon: HardDrive },
  ]

  return (
    <div className="min-h-screen bg-[#F4F5FF] flex flex-col">
      {/* Native-style Top Header */}
      <header className="sticky top-0 z-40 bg-[#2F1C6A] text-white px-4 pt-3 pb-3 shadow-md">
        <div className="flex items-center justify-between gap-2 max-w-4xl mx-auto">
          <div>
            <h1 className="font-heading text-base font-extrabold leading-tight flex items-center gap-1.5">
              <Shield className="h-4 w-4 text-[#00E0B8]" />
              SDM Members &amp; Access
            </h1>
            <p className="text-[10px] text-white/75 flex items-center gap-1.5 mt-0.5">
              <span className={`h-2 w-2 rounded-full ${live ? 'bg-[#00E0B8] animate-pulse' : 'bg-amber-400'}`} />
              <span>{live ? 'Live Supabase Sync' : 'Syncing...'}</span>
              <span>•</span>
              <span className="truncate max-w-[150px]">{user.email}</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => { refreshData(); refreshStorage() }}
              aria-label="Refresh"
              className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setTab(tab === 'tickets' ? 'members' : 'tickets')}
              aria-label="Support Tickets"
              className={`h-9 w-9 rounded-xl flex items-center justify-center ${tab === 'tickets' ? 'bg-[#00E0B8] text-[#1D1E2C]' : 'bg-white/10'}`}
            >
              <LifeBuoy className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => api.logout().then(() => setUser(null))}
              aria-label="Sign out"
              className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Scrollable Body */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-3.5 py-4 pb-24 space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-3 py-2.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-start gap-2 rounded-xl bg-[#00B090]/15 border border-[#00B090]/30 px-3 py-2.5 text-xs text-[#008C73]">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {/* Quick Stats Row */}
        <div className="grid grid-cols-4 gap-2">
          <div className="rounded-2xl bg-white border border-[#E2E5F1] p-2.5 text-center">
            <p className="text-[10px] font-bold uppercase text-[#54577A]">Users</p>
            <p className="font-heading text-lg font-extrabold text-[#1D1E2C]">{members.length}</p>
          </div>
          <div className="rounded-2xl bg-white border border-[#E2E5F1] p-2.5 text-center">
            <p className="text-[10px] font-bold uppercase text-[#54577A]">Active</p>
            <p className="font-heading text-lg font-extrabold text-[#008C73]">{members.filter((m) => m.status === 'active').length}</p>
          </div>
          <div className="rounded-2xl bg-white border border-[#E2E5F1] p-2.5 text-center">
            <p className="text-[10px] font-bold uppercase text-[#54577A]">Revenue</p>
            <p className="font-heading text-sm font-extrabold text-[#673DE6] mt-1">{formatInr(metrics?.revenue_inr || 0)}</p>
          </div>
          <div className="rounded-2xl bg-white border border-[#E2E5F1] p-2.5 text-center">
            <p className="text-[10px] font-bold uppercase text-[#54577A]">Logs</p>
            <p className="font-heading text-lg font-extrabold text-[#1D1E2C]">{logs.length}</p>
          </div>
        </div>

        {/* MEMBERS & ACCESS TAB */}
        {tab === 'members' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="h-4 w-4 text-[#54577A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search registered member email or name..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-white border border-[#E2E5F1] text-xs focus:border-[#673DE6] focus:outline-none"
              />
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {['all', 'customer', 'staff', 'admin', 'suspended'].map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setRoleFilter(f)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold capitalize whitespace-nowrap ${
                    roleFilter === f ? 'bg-[#673DE6] text-white' : 'bg-white border border-[#E2E5F1] text-[#54577A]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {filteredMembers.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#E2E5F1] p-8 text-center text-xs text-[#54577A]">
                No registered members match this filter yet.
              </div>
            ) : (
              filteredMembers.map((m) => {
                const perms = Array.isArray(m.permissions) ? m.permissions : []
                const expanded = expandedUserId === m.id
                const isSuspended = m.status === 'suspended'
                return (
                  <div key={m.id} className="rounded-2xl bg-white border border-[#E2E5F1] p-4 space-y-3 shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="font-heading text-sm font-bold text-[#1D1E2C] truncate">{m.name || 'Unnamed'}</h2>
                          <Badge text={m.role} />
                          <Badge text={m.status} />
                        </div>
                        <p className="font-mono text-xs font-semibold text-[#673DE6] break-all">{m.email}</p>
                        <p className="text-[11px] text-[#54577A]">
                          Last login: <strong>{fmtDate(m.last_sign_in_at)}</strong>
                        </p>
                        <p className="text-[10px] text-[#54577A]">
                          Registered: {fmtDate(m.created_at)}{m.company ? ` • ${m.company}` : ''}
                        </p>
                      </div>
                    </div>

                    {user.role === 'admin' && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E2E5F1]">
                        <button
                          type="button"
                          onClick={() => updateAccess(m, { status: isSuspended ? 'active' : 'suspended' })}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold ${
                            isSuspended
                              ? 'bg-[#00B090] text-white'
                              : 'bg-red-50 text-red-600 border border-red-200'
                          }`}
                        >
                          {isSuspended ? <UserCheck className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />}
                          <span>{isSuspended ? 'Restore Access' : 'Suspend Access'}</span>
                        </button>

                        <select
                          value={m.role}
                          onChange={(e) => updateAccess(m, { role: e.target.value })}
                          className="px-2.5 py-1.5 rounded-xl border border-[#E2E5F1] bg-white text-[11px] font-bold"
                        >
                          <option value="customer">Customer</option>
                          <option value="staff">Staff</option>
                          <option value="admin">Admin</option>
                        </select>

                        {m.role === 'staff' && (
                          <button
                            type="button"
                            onClick={() => setExpandedUserId(expanded ? null : m.id)}
                            className="ml-auto text-[11px] font-bold text-[#673DE6]"
                          >
                            {expanded ? 'Hide Permissions' : 'Permissions ▾'}
                          </button>
                        )}
                      </div>
                    )}

                    {user.role === 'admin' && m.role === 'staff' && expanded && (
                      <div className="grid grid-cols-1 gap-1.5 pt-2 border-t border-[#E2E5F1]">
                        {PERMISSION_LIST.map((p) => {
                          const checked = perms.includes('*') || perms.includes(p.id)
                          return (
                            <label
                              key={p.id}
                              className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F4F5FF] text-[11px] font-semibold"
                            >
                              <span>{p.label}</span>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePerm(m, p.id)}
                                className="h-4 w-4 accent-[#673DE6]"
                              />
                            </label>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}

        {/* ACTIVITY TAB */}
        {tab === 'activity' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white border border-[#E2E5F1]">
              <button
                type="button"
                onClick={() => setLogTab('sdm')}
                className={`py-2 rounded-lg text-xs font-bold ${logTab === 'sdm' ? 'bg-[#673DE6] text-white' : 'text-[#54577A]'}`}
              >
                Website Activity ({logs.length})
              </button>
              <button
                type="button"
                onClick={() => setLogTab('erp')}
                className={`py-2 rounded-lg text-xs font-bold ${logTab === 'erp' ? 'bg-[#673DE6] text-white' : 'text-[#54577A]'}`}
              >
                ERP Audit ({erpLogs.length})
              </button>
            </div>
            <div className="rounded-2xl bg-white border border-[#E2E5F1] divide-y divide-[#E2E5F1]">
              {(logTab === 'sdm' ? logs : erpLogs).map((l) => (
                <div key={l.id} className="p-3.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#673DE6]">{l.action}</span>
                    <span className="font-mono text-[10px] text-[#54577A]">{fmtDate(l.created_at || l.timestamp)}</span>
                  </div>
                  <p className="font-mono text-[11px] text-[#1D1E2C] break-all">{l.actor_email || l.user}</p>
                  <p className="text-[10px] text-[#54577A] break-all">
                    {typeof l.details === 'string' ? l.details : JSON.stringify(l.details)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ORDERS TAB */}
        {tab === 'orders' && (
          <div className="space-y-2.5">
            {orders.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#E2E5F1] p-6 text-center text-xs text-[#54577A]">No orders yet.</div>
            ) : orders.map((o) => (
              <div key={o.id} className="rounded-2xl bg-white border border-[#E2E5F1] p-3.5 space-y-2 text-xs">
                <div className="flex justify-between items-center gap-2">
                  <span className="font-mono font-bold text-[#673DE6]">{o.order_number}</span>
                  <span className="font-mono font-bold text-[#008C73]">{formatInr(o.total_inr)}</span>
                </div>
                <p className="font-bold text-[#1D1E2C]">{o.product_name}</p>
                <p className="font-mono text-[11px] text-[#54577A]">{o.customer_email}{o.domain_name ? ` • ${o.domain_name}` : ''}</p>
                <div className="flex gap-2">
                  <select
                    value={o.payment_status}
                    onChange={async (e) => { await api.adminUpdateOrder(o.id, { payment_status: e.target.value }); refreshData() }}
                    className="flex-1 px-2 py-1.5 rounded-lg border border-[#E2E5F1] bg-white text-[11px] font-bold"
                  >
                    <option value="pending">pending</option>
                    <option value="paid">paid</option>
                    <option value="failed">failed</option>
                    <option value="refunded">refunded</option>
                  </select>
                  <select
                    value={o.service_status}
                    onChange={async (e) => { await api.adminUpdateOrder(o.id, { service_status: e.target.value }); refreshData() }}
                    className="flex-1 px-2 py-1.5 rounded-lg border border-[#E2E5F1] bg-white text-[11px] font-bold"
                  >
                    <option value="pending">pending</option>
                    <option value="provisioning">provisioning</option>
                    <option value="active">active</option>
                    <option value="suspended">suspended</option>
                    <option value="cancelled">cancelled</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* BOOKINGS TAB */}
        {tab === 'bookings' && (
          <div className="space-y-2.5">
            {appointments.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#E2E5F1] p-6 text-center text-xs text-[#54577A]">No appointments yet.</div>
            ) : appointments.map((a) => (
              <div key={a.id} className="rounded-2xl bg-white border border-[#E2E5F1] p-3.5 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-mono font-bold text-[#673DE6]">{a.booking_code}</span>
                  <Badge text={a.status} />
                </div>
                <p className="font-bold text-[#1D1E2C]">{a.service_name}</p>
                <p className="text-[11px] text-[#54577A]">{a.customer_name} • {a.customer_email}</p>
                <p className="font-mono text-[11px] text-[#1D1E2C]">{a.appointment_date} {a.time_slot} IST • {a.meeting_mode}</p>
                <select
                  value={a.status}
                  onChange={async (e) => { await api.adminUpdateAppointment(a.id, { status: e.target.value }); refreshData() }}
                  className="w-full px-2 py-1.5 rounded-lg border border-[#E2E5F1] bg-white text-[11px] font-bold"
                >
                  <option value="pending">pending</option>
                  <option value="confirmed">confirmed</option>
                  <option value="completed">completed</option>
                  <option value="cancelled">cancelled</option>
                </select>
              </div>
            ))}
          </div>
        )}

        {/* TICKETS TAB */}
        {tab === 'tickets' && (
          <div className="space-y-2.5">
            {activeTicket ? (
              <div className="rounded-2xl bg-white border border-[#E2E5F1] p-4 space-y-3 text-xs">
                <button type="button" onClick={() => setActiveTicket(null)} className="text-[#673DE6] font-bold">← Back to tickets</button>
                <div className="flex justify-between items-center gap-2">
                  <strong>{activeTicket.subject}</strong>
                  <Badge text={activeTicket.status} />
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {ticketMsgs.map((m) => (
                    <div key={m.id} className="p-2.5 rounded-xl bg-[#F4F5FF]">
                      <p className="font-bold text-[10px]">{m.sender_name} ({m.sender_role})</p>
                      <p className="mt-0.5">{m.body}</p>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault()
                    if (!replyText.trim()) return
                    const res = await api.replyTicket(activeTicket.id, replyText.trim())
                    setTicketMsgs(res.messages || [])
                    setReplyText('')
                  }}
                  className="flex gap-2"
                >
                  <input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Reply..." className="flex-1 px-3 py-2 rounded-xl border border-[#E2E5F1]" />
                  <button type="submit" className="px-3 py-2 rounded-xl bg-[#673DE6] text-white"><Send className="h-4 w-4" /></button>
                </form>
              </div>
            ) : tickets.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={async () => {
                  const res = await api.getTicket(t.id)
                  setActiveTicket(res.ticket)
                  setTicketMsgs(res.messages || [])
                }}
                className="w-full text-left rounded-2xl bg-white border border-[#E2E5F1] p-3.5 flex justify-between items-center gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono font-bold text-[#673DE6]">{t.ticket_number}</span>
                  <p className="font-bold truncate">{t.subject}</p>
                  <p className="font-mono text-[10px] text-[#54577A] truncate">{t.customer_email}</p>
                </div>
                <Badge text={t.status} />
              </button>
            ))}
          </div>
        )}

        {/* STORAGE TAB */}
        {tab === 'storage' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#1D1E2C]">Bucket: <code className="font-mono text-[#673DE6]">sdm-attachments</code></p>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#673DE6] text-white text-xs font-bold">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Uploading...' : 'Upload'}</span>
                <input
                  type="file"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    if (!f) return
                    setUploading(true)
                    try {
                      await api.uploadStorageFile(f, storageFolder || user.id)
                      setNotice(`Uploaded ${f.name}`)
                      refreshStorage()
                    } catch (err) {
                      setError(err.message)
                    } finally {
                      setUploading(false)
                      e.target.value = ''
                    }
                  }}
                />
              </label>
            </div>
            <div className="rounded-2xl bg-white border border-[#E2E5F1] divide-y divide-[#E2E5F1]">
              {storageFiles.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#54577A]">No files stored yet.</p>
              ) : storageFiles.map((f) => {
                const isFolder = !f.id
                const path = storageFolder ? `${storageFolder}/${f.name}` : f.name
                return (
                  <div key={f.name} className="p-3.5 flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono truncate">{isFolder ? `📁 ${f.name}/` : f.name}</span>
                    <div className="flex gap-1.5">
                      {isFolder ? (
                        <button type="button" onClick={() => setStorageFolder(path)} className="text-[#673DE6] font-bold">Open</button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              const url = await api.getStorageSignedUrl(path, 300)
                              window.open(url, '_blank', 'noopener,noreferrer')
                            }}
                            className="p-1.5 rounded-lg bg-[#F4F5FF] text-[#673DE6]"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.deleteStorageFile(path)
                              refreshStorage()
                            }}
                            className="p-1.5 rounded-lg bg-red-50 text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </main>

      {/* Native-style Bottom Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E2E5F1] px-2 py-1.5 shadow-[0_-4px_20px_rgba(29,30,44,0.06)]">
        <div className="max-w-4xl mx-auto grid grid-cols-5 gap-1">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => { setTab(item.id); setError(''); setNotice('') }}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl transition-colors ${
                  active ? 'text-[#673DE6] bg-[#F4F5FF]' : 'text-[#54577A]'
                }`}
              >
                <Icon className="h-4.5 w-4.5" />
                <span className="text-[10px] font-bold">{item.label}</span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
