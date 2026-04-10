// ============================================================
// leaderboard.js – Leaderboard page
// ============================================================

import { sb, fmt, timeAgo } from './supabaseClient.js';

let currentUserId = null;

document.addEventListener('DOMContentLoaded', async () => {
  const { data: { user } } = await sb.auth.getUser();
  currentUserId = user?.id || null;

  await loadLeaderboard();
  await loadTopCoins();
  subscribeRealtime();
});

// ── Net-worth leaderboard ─────────────────────────────────────
async function loadLeaderboard() {
  const tbody = document.getElementById('lb-body');
  if (!tbody) return;

  tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:2rem">
    <span class="spinner"></span></td></tr>`;

  // Join leaderboard with users
  const { data, error } = await sb
    .from('leaderboard')
    .select(`net_worth, updated_at, users(id, username, created_at, balance)`)
    .order('net_worth', { ascending: false })
    .limit(100);

  if (error || !data) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--red-dim);padding:2rem">
      Failed to load leaderboard</td></tr>`;
    return;
  }

  if (!data.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-mute);padding:3rem">
      No rankings yet. Make some trades!</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map((row, i) => {
    const rank = i + 1;
    const u    = row.users || {};
    const isMe = u.id === currentUserId;
    const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '';

    return `
      <tr class="rank-${rank} ${isMe ? 'current-user-row' : ''}"
          style="${isMe ? 'background:rgba(0,255,136,0.04);' : ''}${rank <= 3 ? 'font-weight:700;' : ''}">
        <td data-label="#">
          <div style="display:flex;align-items:center;gap:0.5rem">
            <span class="rank-num">${medal || rank}</span>
          </div>
        </td>
        <td data-label="User">
          <a href="profile.html?id=${u.id}" style="color:var(--text);text-decoration:none;display:flex;align-items:center;gap:0.6rem">
            <div style="width:28px;height:28px;border-radius:50%;background:var(--bg3);border:1px solid var(--border);
              display:flex;align-items:center;justify-content:center;font-family:var(--sans);font-weight:800;font-size:0.7rem;color:var(--green)">
              ${escHtml((u.username || '?').slice(0, 2).toUpperCase())}
            </div>
            <span>${escHtml(u.username || 'anon')}</span>
            ${isMe ? '<span class="badge badge-green" style="font-size:0.6rem">YOU</span>' : ''}
          </a>
        </td>
        <td data-label="Net Worth">
          <span style="font-family:var(--sans);font-weight:700;font-size:0.95rem">${fmt(row.net_worth)}</span>
        </td>
        <td data-label="Cash">
          <span style="color:var(--yellow)">${fmt(u.balance)}</span>
        </td>
        <td data-label="Member Since" style="color:var(--text-mute);font-size:0.75rem">
          ${timeAgo(u.created_at)}
        </td>
      </tr>`;
  }).join('');

  // Update summary stats
  const total = data.reduce((s, r) => s + (r.net_worth || 0), 0);
  document.getElementById('lb-total-players').textContent = data.length;
  document.getElementById('lb-total-wealth').textContent  = fmt(total);
  if (data[0]) {
    document.getElementById('lb-top-player').textContent = data[0].users?.username || '—';
    document.getElementById('lb-top-worth').textContent  = fmt(data[0].net_worth);
  }
}

// ── Top coins by volume ───────────────────────────────────────
async function loadTopCoins() {
  const tbody = document.getElementById('top-coins-body');
  if (!tbody) return;

  const { data } = await sb
    .from('coins')
    .select('id, name, symbol, price, volume_24h, price_change_24h, liquidity, users!coins_creator_id_fkey(username)')
    .order('volume_24h', { ascending: false })
    .limit(10);

  if (!data?.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-mute);padding:2rem">No coins yet</td></tr>`;
    return;
  }

  tbody.innerHTML = data.map((c, i) => {
    const change = c.price_change_24h || 0;
    const dir    = change >= 0 ? 'up' : 'down';
    return `
      <tr onclick="location.href='coin.html?id=${c.id}'" style="cursor:pointer">
        <td data-label="#">${i + 1}</td>
        <td data-label="Coin">
          <div style="display:flex;align-items:center;gap:0.6rem">
            <div style="width:28px;height:28px;border-radius:50%;background:var(--bg3);border:1px solid var(--border);
              display:flex;align-items:center;justify-content:center;font-family:var(--sans);font-weight:800;font-size:0.7rem;color:var(--green)">
              ${escHtml(c.symbol.slice(0,2))}
            </div>
            <div>
              <div style="font-size:0.85rem;font-weight:700">${escHtml(c.name)}</div>
              <div style="font-size:0.72rem;color:var(--text-mute)">${escHtml(c.symbol)}</div>
            </div>
          </div>
        </td>
        <td data-label="Price">${fmt(c.price, 4)}</td>
        <td data-label="24h"><span class="price-${dir}">${change >= 0 ? '+' : ''}${change.toFixed(2)}%</span></td>
        <td data-label="Volume">${fmt(c.volume_24h || 0)}</td>
        <td data-label="Creator" style="color:var(--text-mute);font-size:0.75rem">${escHtml(c.users?.username || '—')}</td>
      </tr>`;
  }).join('');
}

// ── Realtime ──────────────────────────────────────────────────
function subscribeRealtime() {
  sb.channel('leaderboard-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'leaderboard' }, () => {
      loadLeaderboard();
    })
    .subscribe();
}

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
