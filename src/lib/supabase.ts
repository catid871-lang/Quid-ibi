import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env;
const procEnv = typeof process !== 'undefined' ? process.env : undefined;
const supabaseUrl = (metaEnv?.VITE_SUPABASE_URL ?? procEnv?.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const supabasePublishableKey = (metaEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ?? procEnv?.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

export const supabaseConfig = {
  url: supabaseUrl,
  publishableKey: supabasePublishableKey,
  isConfigured: Boolean(supabaseUrl && supabasePublishableKey),
};

export const supabase: SupabaseClient | null = supabaseConfig.isConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;
