import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL =
  import.meta.env?.VITE_SUPABASE_URL || 'https://fmpvzmmrbmiumevvcqcr.supabase.co'
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_VBLGWw2HjGK7wrgm-BUoyg_9FEEfKrU'

export const STORAGE_BUCKET = 'sdm-attachments'
export const DEFAULT_TIME_SLOTS = [
  '09:30',
  '10:30',
  '11:30',
  '12:30',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
]

// Safe SSR initialization (prerender.mjs runs in Node without window/localStorage)
const isBrowser = typeof window !== 'undefined'

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: isBrowser,
    autoRefreshToken: isBrowser,
    detectSessionInUrl: isBrowser,
    storageKey: 'sdm-supabase-auth',
  },
})

export { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY }
