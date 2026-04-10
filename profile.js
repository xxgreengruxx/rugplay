// ============================================================
// profile.js – User profile page
// ============================================================

import { sb, fmt, fmtNum, fmtPct, timeAgo, currentProfile } from './supabaseClient.js';

let viewedProfile = null;
let myProfile     = null;

const params    = new URLSearchParams(location.search);
const VIEW_ID   = params.get('id');   // if null, show own profile

document.addEventListener('DOMContentLoaded', async () => {
  myProfile = await currentProfile();

  const targetId = VIEW_ID || myProfile?.id;

  if (!targetId) {
    // Not logged in, show prompt
    document.getElementById('profile-loading').style.display = 'none';
    document.getElementById('profile-no-user').style.display = 'block';
    return;
  }

  await loadProfile(targetId);
  await loadHoldings(targetId);
  await loadTradeHistory(targetId);
  await loadCreatedCoins(targetId);
});

// ── Load profile data ─────────────────────────────────────────
async function loadProfile(userId) {
  const { data, error } = await sb
    .from('users')
    .select('*')
    .eq('id', userId)
    .single();

  if (error || !data) {
    document.getElementById('profile-loading').innerHTML =
      `<div class="empty-state"><div class="empty-state-icon">❌</div><div class="empty-state-title">User not found</div></div>`;
    return;
  }

  viewedProfile = data;

  // Get net worth from leaderboard
  const { data: lb } = await sb
    .from('leaderboard')
    .select('net_worth, rank')
    .eq('user_id', userId)
    .maybeSingle();

  // Get rank position
  let rank = null;
  if (lb?.net_worth) {
    const { count } = await sb
      .from('leaderboard')
      .select('user_id', { count: 'exact', head: true })
      .gt('net_worth', lb.net_worth);
    rank = (count || 0) + 1;
  }

  // Get trade count
  const { count: tradeCount } = await sb
    .from('trades')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId);

  // Get coin count
  const { count: coinCount } = await sb
    .from('coins')
    .select('id', { count: 'exact', head: true })
    .eq('creator_id', userId);

  // Show/hide edit controls
  const isOwn = myProfile?.id === userId;
  const editEl = document.getElementById('profile-edit-btn');
  if (editEl) editEl.style.display = isOwn ? 'inline-flex' : 'none';

  // Render
  document.getElementById('profile-loading').style.display   = 'none';
  document.getElementById('profile-content').style.display   = 'block';

  set('profile-avatar',   data.username.slice(0, 2).toUpperCase());
  set('profile-username', data.username);
  set('profile-joined',   'Joined ' + new Date(data.created_at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
  set('profile-balance',  fmt(data.balance));
  set('profile-net-worth', fmt(lb?.net_worth || data.balance));
  set('profile-rank',     rank ? '#' + rank : '—');
  set('profile-trades',   tradeCount || 0);
  set('profile-coins',    coinCount  || 0);
}

// ── Holdings ──────────────────────────────────────────────────
async function loadHoldings(userId) {
  const { data } = await sb
    .from('holdings')
    .select(`amount, coins(id, name, symbol, price, price_change_24h)`)
    .eq('user_id', userId)
    .order('amount', { ascending: false });

  const tbody = document.getElementById('holdings-body');
  if (!tbody) return;

  if (!data || !data.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-mute);padding:2rem">No holdings</td></tr>`;
    return;
  }

  tbody.innerHTML = data
    .filter(h => h.coins && h.amount > 0)
    .map(h => {
      const c      = h.coins;
      const value  = h.amount * c.price;
      const change = c.price_change_24h || 0;
      const dir    = change >= 0 ? 'up' : 'down';

      return `
        <tr onclick="location.href='coin.html?id=${c.id}'" style="cursor:pointer">
          <td data-label="Coin">
            <div style="display:flex;align-items:center;gap:0.6rem">
              <div style="width:28px;height:28px;border-radius:50%;background:var(--bg3);
                display:flex;align-items:center;justify-content:center;font-family:var(--sans);
                font-weight:800;font-size:0.7rem;color:var(--green);border:1px solid var(--border)">
                ${esc(c.symbol.slice(0,2))}
              </div>
              <div>
                <div style="font-size:0.85rem;font-weight:700">${esc(c.name)}</div>
                <div style="font-size:0.72rem;color:var(--text-mute)">${esc(c.symbol)}</div>
              </div>
            </div>
          </td>
          <td data-label="Amount">${fmtNum(h.amount, 4)}</td>
          <td data-label="Price">${fmt(c.price, 4)}</td>
          <td data-label="Value" style="font-weight:700">${fmt(value)}</td>
          <td data-label="24h"><span class="price-${dir}">${change >= 0 ? '+' : ''}${change.toFixed(2)}%</span></td>
        </tr>`;
    }).join('');
}

// ── Trade history ─────────────────────────────────────────────
async function loadTradeHistory(userId) {
  const { data } = await sb
    .from('trades')
    .select(`type, amount, price, total, created_at, coins(name, symbol)`)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);

  const tbody = document.getElementById('trades-body');
  if (!tbody) return;

  if (!data?.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-mute);padding:2rem">No trades yet</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map(t => {
    const dir = t.type === 'buy' || t.type === 'mint' ? 'green'
              : t.type === 'rug' ? 'yellow' : 'red';
    return `
      <tr>
        <td data-label="Type"><span class="badge badge-${dir}">${t.type.toUpperCase()}</span></td>
        <td data-label="Coin">${esc(t.coins?.name || '—')}</td>
        <td data-label="Amount">${fmtNum(t.amount, 4)} ${esc(t.coins?.symbol || '')}</td>
        <td data-label="Total">${fmt(t.total || 0)}</td>
        <td data-label="Time" style="color:var(--text-mute);font-size:0.75rem">${timeAgo(t.created_at)}</td>
      </tr>`;
  }).join('');
}

// ── Created coins ─────────────────────────────────────────────
async function loadCreatedCoins(userId) {
  const { data } = await sb
    .from('coins')
    .select('id, name, symbol, price, price_change_24h, volume_24h, created_at')
    .eq('creator_id', userId)
    .order('created_at', { ascending: false });

  const tbody = document.getElementById('created-coins-body');
  if (!tbody) return;

  if (!data?.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-mute);padding:2rem">No coins created</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map(c => {
    const change = c.price_change_24h || 0;
    const dir    = change >= 0 ? 'up' : 'down';
    return `
      <tr onclick="location.href='coin.html?id=${c.id}'" style="cursor:pointer">
        <td data-label="Coin">
          <div style="display:flex;align-items:center;gap:0.5rem">
            <div style="width:24px;height:24px;border-radius:50%;background:var(--bg3);display:flex;align-items:center;
              justify-content:center;font-family:var(--sans);font-weight:800;font-size:0.65rem;color:var(--green);border:1px solid var(--border)">
              ${esc(c.symbol.slice(0,2))}
            </div>
            <span style="font-size:0.85rem">${esc(c.name)}</span>
          </div>
        </td>
        <td data-label="Symbol" style="color:var(--text-mute);font-size:0.75rem">${esc(c.symbol)}</td>
        <td data-label="Price">${fmt(c.price, 4)}</td>
        <td data-label="24h"><span class="price-${dir}">${change >= 0 ? '+' : ''}${change.toFixed(2)}%</span></td>
        <td data-label="Volume">${fmt(c.volume_24h || 0)}</td>
        <td data-label="Launched" style="color:var(--text-mute);font-size:0.75rem">${timeAgo(c.created_at)}</td>
      </tr>`;
  }).join('');
}

// ── Edit username ─────────────────────────────────────────────
window.editUsername = async function() {
  const newName = prompt('Enter new username:', myProfile?.username || '');
  if (!newName || newName.trim() === myProfile?.username) return;

  const clean = newName.trim().replace(/[^a-zA-Z0-9_]/g, '');
  if (clean.length < 2) { toast('Username must be at least 2 chars.', 'warning'); return; }
  if (clean.length > 20){ toast('Username max 20 chars.', 'warning'); return; }

  // Check uniqueness
  const { data: exists } = await sb
    .from('users')
    .select('id')
    .eq('username', clean)
    .neq('id', myProfile.id)
    .maybeSingle();

  if (exists) { toast('Username taken.', 'error'); return; }

  const { error } = await sb
    .from('users')
    .update({ username: clean })
    .eq('id', myProfile.id);

  if (error) { toast('Failed to update username.', 'error'); return; }

  toast('Username updated!', 'success');
  set('profile-username', clean);
  myProfile.username = clean;
};

// ── Helpers ───────────────────────────────────────────────────
function set(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}
function esc(s) {
  return String(s ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
