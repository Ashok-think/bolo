import { createClient } from '@supabase/supabase-js';
import { judgeFetch } from './judgeDemo';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isLocalJudge = !supabaseUrl?.trim() || !supabaseAnonKey?.trim();

export const supabase = isLocalJudge
  ? createClient('http://127.0.0.1:54321', 'local-demo-not-an-api-key', {
      global: { fetch: judgeFetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'bolo-local-demo' },
    })
  : createClient(supabaseUrl!, supabaseAnonKey!);
