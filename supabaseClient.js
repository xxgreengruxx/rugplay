// ============================================================
// supabaseClient.js
// Initialises and exports the shared Supabase client.
// Replace SUPABASE_URL and SUPABASE_ANON_KEY with your own.
// ============================================================

// ⚠️  FILL IN YOUR SUPABASE PROJECT DETAILS BELOW ⚠️
const SUPABASE_URL      = 'https://ejqdzpcdqmrzodzyehgr.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVqcWR6cGNkcW1yem9kenllaGdyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3NzA4NDMsImV4cCI6MjA5MTM0Njg0M30.nthvB_5jCAp0dZ9zC2iKN4H3l25opekcH1MUNZOjjrA';

// Import Supabase from CDN (loaded in <script> tags before this module)
const { createClient } = supabase;

export const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
  realtime: {
    params: { eventsPerSecond: 10 },
  },
});

// ── Convenience: get current user (may be null) ──────────────
export async function currentUser() {
  const { data: { user } } = await sb.auth.getUser();
  return user;
}

// ── Fetch the users row for the current auth user ────────────
export async function currentProfile() {
  const user = await currentUser();
  if (!user) return null;
  const { data } = await sb.from('users').select('*').eq('id', user.id).single();
  return data;
}

// ── Upsert profile row after sign-in ─────────────────────────
export async function ensureProfile(user) {
  if (!user) return;
  // Check if profile already exists
  const { data: existing } = await sb
    .from('users')
    .select('id')
    .eq('id', user.id)
    .maybeSingle();

  if (!existing) {
    const username = user.user_metadata?.full_name
      || user.email?.split('@')[0]
      || 'anon_' + user.id.slice(0, 6);

    await sb.from('users').insert({
      id: user.id,
      username,
      balance: 10000,   // starting balance $10,000
    });
  }
}

// ── Format currency ──────────────────────────────────────────
export function fmt(n, decimals = 2) {
  if (n == null) return '—';
  if (Math.abs(n) >= 1_000_000) return '$' + (n / 1_000_000).toFixed(2) + 'M';
  if (Math.abs(n) >= 1_000)     return '$' + (n / 1_000).toFixed(2) + 'K';
  return '$' + Number(n).toFixed(decimals);
}

export function fmtNum(n, d = 4) {
  if (n == null) return '—';
  return Number(n).toLocaleString(undefined, {
    minimumFractionDigits: d > 2 ? 0 : d,
    maximumFractionDigits: d,
  });
}

export function fmtPct(n) {
  if (n == null) return '—';
  const sign = n >= 0 ? '+' : '';
  return sign + Number(n).toFixed(2) + '%';
}

export function timeAgo(dateStr) {
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 60)     return Math.floor(diff) + 's ago';
  if (diff < 3600)   return Math.floor(diff / 60) + 'm ago';
  if (diff < 86400)  return Math.floor(diff / 3600) + 'h ago';
  return Math.floor(diff / 86400) + 'd ago';
}

// ── Derive avatar initials from coin symbol ───────────────────
export function coinInitial(symbol) {
  return (symbol || '?').slice(0, 2).toUpperCase();
}

// ── AMM-style price formula ───────────────────────────────────
// price = liquidity / supply  (simplified constant-product)
export function calcNewPrice(currentPrice, liquidityUSD, tradeAmountUSD, isBuy) {
  const impact = tradeAmountUSD / (liquidityUSD + tradeAmountUSD);
  if (isBuy) {
    return currentPrice * (1 + impact);
  } else {
    return currentPrice * (1 - impact * 0.95);
  }
}
