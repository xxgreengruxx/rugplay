// ============================================================
// supabaseClient.js
// Initialises and exports the shared Supabase client.
// Replace SUPABASE_URL and SUPABASE_ANON_KEY with your own.
// ============================================================

// ⚠️ FILL IN YOUR SUPABASE PROJECT DETAILS BELOW ⚠️
const SUPABASE_URL = 'https://ejqdzpcdqmrzodzyehgr.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVqcWR6cGNkcW1yem9kenllaGdyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzU3NzA4NDMsImV4cCI6MjA5MTM0Njg0M30.nthvB_5jCAp0dZ9zC2iKN4H3l25opekcH1MUNZOjjrA';

// Create the Supabase client
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// --- Utility functions ---
const fmt = (num) => {
  if (num === null || num === undefined) return '—';
  if (Math.abs(num) >= 1_000_000_000) return (num / 1_000_000_000).toFixed(2) + 'B';
  if (Math.abs(num) >= 1_000_000) return (num / 1_000_000).toFixed(2) + 'M';
  if (Math.abs(num) >= 1_000) return (num / 1_000).toFixed(2) + 'K';
  return num.toFixed(2);
};

const fmtPct = (num) => {
  if (num === null || num === undefined) return '—';
  return (num >= 0 ? '+' : '') + num.toFixed(1) + '%';
};

const timeAgo = (timestamp) => {
  const seconds = Math.floor((new Date() - new Date(timestamp)) / 1000);
  let interval = seconds / 31536000;
  if (interval > 1) return Math.floor(interval) + 'y ago';
  interval = seconds / 2592000;
  if (interval > 1) return Math.floor(interval) + 'mo ago';
  interval = seconds / 86400;
  if (interval > 1) return Math.floor(interval) + 'd ago';
  interval = seconds / 3600;
  if (interval > 1) return Math.floor(interval) + 'h ago';
  interval = seconds / 60;
  if (interval > 1) return Math.floor(interval) + 'm ago';
  return Math.floor(seconds) + 's ago';
};

export { sb, fmt, fmtPct, timeAgo };
