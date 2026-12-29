import { supabase, STORAGE_BUCKET, DEFAULT_TIME_SLOTS } from './supabase'

function throwIfError(error, fallback = 'Request failed') {
  if (error) {
    throw new Error(error.message || fallback)
  }
}

export function formatInr(amount) {
  const num = Number(amount) || 0
  return `₹${num.toLocaleString('en-IN')}`
}

export function getTodayYmd() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export const PERMISSION_LIST = [
  { id: 'view_users', label: 'View Users & Login Emails' },
  { id: 'view_logs', label: 'View Activity & Audit Logs' },
  { id: 'manage_orders', label: 'Manage Orders & Domains' },
  { id: 'manage_appointments', label: 'Manage Appointments & Slots' },
  { id: 'manage_tickets', label: 'Manage Support Tickets' },
  { id: 'manage_coupons', label: 'Manage Promo Coupons' },
  { id: 'manage_storage', label: 'Manage Supabase Storage Files' },
]

async function getCurrentProfile() {
  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession()
  if (sessionErr || !sessionData?.session?.user) return null
  const authUser = sessionData.session.user

  const { data: profile } = await supabase
    .from('sdm_user_profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle()

  if (profile) return profile

  return {
    id: authUser.id,
    email: authUser.email,
    name: authUser.user_metadata?.name || authUser.email?.split('@')[0] || 'User',
    phone: authUser.user_metadata?.phone || '',
    company: authUser.user_metadata?.company || '',
    role: authUser.app_metadata?.role || 'customer',
    permissions: [],
    status: 'active',
    last_sign_in_at: authUser.last_sign_in_at,
    created_at: authUser.created_at,
  }
}

export const api = {
  // Catalog & domains
  async getProducts(category) {
    let query = supabase.from('sdm_products').select('*').eq('active', true).order('sort_order', { ascending: true })
    if (category) query = query.eq('category', category)
    const { data, error } = await query
    throwIfError(error)
    return { products: data || [] }
  },

  async checkDomains(name) {
    const { data, error } = await supabase.rpc('sdm_check_domains', { p_name: name })
    throwIfError(error)
    return data
  },

  // Auth (Supabase Auth + synced sdm_user_profiles)
  async me() {
    const user = await getCurrentProfile()
    return { user }
  },

  async register({ name, email, phone = '', company = '', password }) {
    const { data, error } = await supabase.auth.signUp({
      email: String(email).trim().toLowerCase(),
      password,
      options: {
        data: { name: name.trim(), phone: phone.trim(), company: company.trim() },
      },
    })
    throwIfError(error)
    if (!data.session) {
      throw new Error(
        'Account created! Please check your email inbox to confirm your login email, then sign in.'
      )
    }
    const user = await getCurrentProfile()
    return { user }
  },

  async login({ email, password }) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: String(email).trim().toLowerCase(),
      password,
    })
    throwIfError(error)
    const user = await getCurrentProfile()
    if (user?.status === 'suspended') {
      await supabase.auth.signOut()
      throw new Error('This account has been suspended by an administrator.')
    }
    // Also record explicit login event in activity logs
    try {
      await supabase.rpc('sdm_log_activity', {
        p_action: 'user.login',
        p_entity_type: 'auth',
        p_entity_id: data.user.id,
        p_details: { email: data.user.email, source: 'web' },
      })
    } catch {
      // Non-blocking audit log
    }
    return { user }
  },

  async logout() {
    try {
      await supabase.rpc('sdm_log_activity', {
        p_action: 'user.logout',
        p_entity_type: 'auth',
        p_entity_id: '',
        p_details: {},
      })
    } catch {
      // Non-blocking audit log
    }
    const { error } = await supabase.auth.signOut()
    throwIfError(error)
    return { ok: true }
  },

  async updateProfile({ name, phone, company }) {
    const user = await getCurrentProfile()
    if (!user) throw new Error('Please sign in first.')
    const { data, error } = await supabase
      .from('sdm_user_profiles')
      .update({ name, phone, company })
      .eq('id', user.id)
      .select()
      .single()
    throwIfError(error)
    return { user: data }
  },

  // Orders & checkout (server-side Postgres RPC pricing + 18% GST)
  async quoteOrder({ product_id, billing_cycle, coupon_code = '', domain_name = '' }) {
    const { data, error } = await supabase.rpc('sdm_quote_order', {
      p_product_id: product_id,
      p_billing_cycle: billing_cycle,
      p_coupon_code: coupon_code,
      p_domain_name: domain_name,
    })
    throwIfError(error)
    return data
  },

  async createOrder(payload) {
    const { data, error } = await supabase.rpc('sdm_create_order', {
      p_product_id: payload.product_id,
      p_billing_cycle: payload.billing_cycle,
      p_coupon_code: payload.coupon_code || '',
      p_domain_name: payload.domain_name || '',
      p_payment_method: payload.payment_method || 'upi',
      p_customer_name: payload.customer_name || '',
      p_customer_email: payload.customer_email || '',
      p_customer_phone: payload.customer_phone || '',
      p_company: payload.company || '',
      p_notes: payload.notes || '',
    })
    throwIfError(error)
    return data
  },

  async payOrder(orderId, { payment_method = 'upi', customer_email = '' } = {}) {
    const { data, error } = await supabase.rpc('sdm_confirm_sandbox_payment', {
      p_order_id: orderId,
      p_payment_method: payment_method,
      p_email: customer_email,
    })
    throwIfError(error)
    return data
  },

  async myOrders() {
    const [ordRes, domRes] = await Promise.all([
      supabase.from('sdm_orders').select('*').order('id', { ascending: false }),
      supabase.from('sdm_domains').select('*').order('id', { ascending: false }),
    ])
    throwIfError(ordRes.error)
    throwIfError(domRes.error)
    return { orders: ordRes.data || [], domains: domRes.data || [] }
  },

  async cancelOrder(orderId) {
    const { data, error } = await supabase
      .from('sdm_orders')
      .update({ service_status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', orderId)
      .select()
      .single()
    throwIfError(error)
    return { order: data }
  },

  // Appointments
  async getSlots(date) {
    const { data, error } = await supabase.rpc('sdm_get_booked_slots', { p_date: date })
    throwIfError(error)
    const takenMap = new Map((data || []).map((r) => [r.time_slot, r.reason || 'Unavailable']))
    const todayYmd = getTodayYmd()
    const now = new Date()
    const currentHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    const isPast = date < todayYmd

    const slots = DEFAULT_TIME_SLOTS.map((slot) => {
      const takenReason = takenMap.get(slot)
      const passed = isPast || (date === todayYmd && slot <= currentHm)
      return {
        time_slot: slot,
        available: !takenReason && !passed,
        reason: takenReason || (passed ? 'Time passed' : null),
      }
    })
    return { date, slots }
  },

  async bookAppointment(payload) {
    const { data, error } = await supabase.rpc('sdm_book_appointment', {
      p_service_id: payload.service_id || 'consult-website',
      p_appointment_date: payload.appointment_date,
      p_time_slot: payload.time_slot,
      p_meeting_mode: payload.meeting_mode || 'video',
      p_customer_name: payload.customer_name || '',
      p_customer_email: payload.customer_email || '',
      p_customer_phone: payload.customer_phone || '',
      p_company: payload.company || '',
      p_notes: payload.notes || '',
    })
    throwIfError(error)
    return data
  },

  async lookupAppointment(code, email) {
    const { data, error } = await supabase.rpc('sdm_lookup_appointment', {
      p_code: code,
      p_email: email,
    })
    throwIfError(error)
    if (!data?.appointment) throw new Error('No appointment matched that booking code and email.')
    return data
  },

  async myAppointments() {
    const { data, error } = await supabase
      .from('sdm_appointments')
      .select('*')
      .order('appointment_date', { ascending: false })
      .order('time_slot', { ascending: false })
    throwIfError(error)
    return { appointments: data || [] }
  },

  async rescheduleAppointment(id, { appointment_date, time_slot }) {
    const { data, error } = await supabase
      .from('sdm_appointments')
      .update({ appointment_date, time_slot, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    throwIfError(error)
    return { appointment: data }
  },

  async cancelAppointment(id, payload = {}) {
    if (payload.booking_code && payload.email) {
      const { data, error } = await supabase.rpc('sdm_cancel_guest_appointment', {
        p_code: payload.booking_code,
        p_email: payload.email,
      })
      throwIfError(error)
      return data
    }
    const { data, error } = await supabase
      .from('sdm_appointments')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    throwIfError(error)
    return { appointment: data }
  },

  // Support tickets
  async createTicket(payload) {
    const { data, error } = await supabase.rpc('sdm_create_ticket', {
      p_customer_name: payload.customer_name || '',
      p_customer_email: payload.customer_email || '',
      p_subject: payload.subject || '',
      p_category: payload.category || 'technical',
      p_priority: payload.priority || 'normal',
      p_message: payload.message || '',
    })
    throwIfError(error)
    return data
  },

  async myTickets() {
    const { data, error } = await supabase
      .from('sdm_tickets')
      .select('*')
      .order('updated_at', { ascending: false })
    throwIfError(error)
    return { tickets: data || [] }
  },

  async getTicket(id) {
    const [tktRes, msgRes] = await Promise.all([
      supabase.from('sdm_tickets').select('*').eq('id', id).single(),
      supabase.from('sdm_ticket_messages').select('*').eq('ticket_id', id).order('id', { ascending: true }),
    ])
    throwIfError(tktRes.error)
    throwIfError(msgRes.error)
    return { ticket: tktRes.data, messages: msgRes.data || [] }
  },

  async replyTicket(id, message) {
    const user = await getCurrentProfile()
    if (!user) throw new Error('Please sign in to reply.')
    const senderRole = user.role === 'admin' ? 'admin' : user.role === 'staff' ? 'staff' : 'customer'
    const { error } = await supabase.from('sdm_ticket_messages').insert({
      ticket_id: id,
      sender_id: user.id,
      sender_role: senderRole,
      sender_name: user.name || user.email,
      body: message,
    })
    throwIfError(error)
    return api.getTicket(id)
  },

  // Admin & Staff Console APIs
  async adminOverview() {
    const { data, error } = await supabase.rpc('sdm_admin_overview')
    throwIfError(error)
    return { metrics: data }
  },

  async adminOrders() {
    const { data, error } = await supabase
      .from('sdm_orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200)
    throwIfError(error)
    return { orders: data || [] }
  },

  async adminUpdateOrder(id, payload) {
    const { data, error } = await supabase
      .from('sdm_orders')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    throwIfError(error)
    return { order: data }
  },

  async adminAppointments() {
    const { data, error } = await supabase
      .from('sdm_appointments')
      .select('*')
      .order('appointment_date', { ascending: false })
      .order('time_slot', { ascending: false })
      .limit(200)
    throwIfError(error)
    return { appointments: data || [] }
  },

  async adminUpdateAppointment(id, payload) {
    const { data, error } = await supabase
      .from('sdm_appointments')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    throwIfError(error)
    return { appointment: data }
  },

  async adminTickets() {
    const { data, error } = await supabase
      .from('sdm_tickets')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(200)
    throwIfError(error)
    return { tickets: data || [] }
  },

  async adminUpdateTicket(id, payload) {
    const { data, error } = await supabase
      .from('sdm_tickets')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    throwIfError(error)
    return { ticket: data }
  },

  async adminUsers() {
    const { data, error } = await supabase
      .from('sdm_user_profiles')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300)
    throwIfError(error)
    return { users: data || [] }
  },

  async adminUpdateUserAccess(userId, { role, permissions, status }) {
    const { data, error } = await supabase.rpc('sdm_admin_update_user_access', {
      p_user_id: userId,
      p_role: role,
      p_permissions: permissions,
      p_status: status,
    })
    throwIfError(error)
    return { user: data }
  },

  async adminActivityLogs(limit = 150) {
    const { data, error } = await supabase
      .from('sdm_activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit)
    throwIfError(error)
    return { logs: data || [] }
  },

  async adminErpAuditLogs(limit = 100) {
    const { data, error } = await supabase
      .from('audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) return { logs: [] }
    return { logs: data || [] }
  },

  async adminCoupons() {
    const { data, error } = await supabase.from('sdm_coupons').select('*').order('code', { ascending: true })
    throwIfError(error)
    return { coupons: data || [] }
  },

  async adminCreateCoupon({ code, discount_percent, min_subtotal_inr = 0, description }) {
    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
    const { data, error } = await supabase
      .from('sdm_coupons')
      .upsert({
        code: cleanCode,
        description: description || `${cleanCode} promotional discount`,
        discount_percent: Number(discount_percent),
        min_subtotal_inr: Number(min_subtotal_inr) || 0,
        active: true,
      })
      .select()
      .single()
    throwIfError(error)
    return { coupon: data }
  },

  async adminBlockedSlots() {
    const { data, error } = await supabase
      .from('sdm_blocked_slots')
      .select('*')
      .order('block_date', { ascending: true })
      .order('time_slot', { ascending: true })
    throwIfError(error)
    return { blocked_slots: data || [] }
  },

  async adminBlockSlot({ block_date, time_slot, reason = 'Blocked by admin' }) {
    const { data, error } = await supabase
      .from('sdm_blocked_slots')
      .upsert({ block_date, time_slot, reason }, { onConflict: 'block_date,time_slot' })
      .select()
      .single()
    throwIfError(error)
    return { blocked_slot: data }
  },

  async adminUnblockSlot(id) {
    const { error } = await supabase.from('sdm_blocked_slots').delete().eq('id', id)
    throwIfError(error)
    return { ok: true }
  },

  // Supabase Storage (bucket: sdm-attachments)
  async listStorageFiles(folder = '') {
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).list(folder, {
      limit: 100,
      sortBy: { column: 'created_at', order: 'desc' },
    })
    throwIfError(error)
    return { files: data || [] }
  },

  async uploadStorageFile(file, folder = '') {
    const user = await getCurrentProfile()
    if (!user) throw new Error('Please sign in to upload files.')
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const targetFolder = folder || user.id
    const path = `${targetFolder}/${Date.now()}_${safeName}`
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, file, {
      upsert: true,
    })
    throwIfError(error)
    try {
      await supabase.rpc('sdm_log_activity', {
        p_action: 'storage.upload',
        p_entity_type: 'storage',
        p_entity_id: data.path,
        p_details: { size: file.size, type: file.type },
      })
    } catch {
      // Non-blocking audit log
    }
    return data
  },

  async getStorageSignedUrl(path, expiresIn = 300) {
    const { data, error } = await supabase.storage.from(STORAGE_BUCKET).createSignedUrl(path, expiresIn)
    throwIfError(error)
    return data.signedUrl
  },

  async deleteStorageFile(path) {
    const { error } = await supabase.storage.from(STORAGE_BUCKET).remove([path])
    throwIfError(error)
    try {
      await supabase.rpc('sdm_log_activity', {
        p_action: 'storage.delete',
        p_entity_type: 'storage',
        p_entity_id: path,
        p_details: {},
      })
    } catch {
      // Non-blocking audit log
    }
    return { ok: true }
  },
}
