// ============================================================
// market.js – Home / Market page logic
// ============================================================

import { sb, fmt, fmtPct, coinInitial, timeAgo } from './supabaseClient.js';

let allCoins   = [];
let sortCol    = 'market_cap';
let sortDir    = 'desc';
let searchQuery = '';
let viewMode   = 'grid'; // 'grid' | 'table'

// ── DOM ──────────────────────────────────────────────────────
const gridEl    = document.getElementById('market-grid');
const tableBody = document.getElementById('market-table-body');
const tableWrap = document.getElementById('market-table-wrap');
const gridWrap  = document.getElementById('market-grid-wrap');
const searchEl  = document.getElementById('market-search');
const sortEl    = document.getElementById('market-sort');
const countEl   = document.getElementById('coin-count');
const tickerEl  = document.getElementById('ticker-inner');
const statsEl   = {
  totalCoins:  document.getElementById('stat-total-coins'),
  totalVolume: document.getElementById('stat-total-volume'),
  topGainer:   document.getElementById('stat-top-gainer'),
  activeUsers: document.getElementById('stat-active-users'),
};

// ── Load coins ───────────────────────────────────────────────
async function loadCoins() {
  const { data, error } = await sb
    .from('coins')
    .select(`
      id, name, symbol, price, liquidity, supply,
      volume_24h, price_change_24h, created_at,
      creator_id,
      users!coins_creator_id_fkey(username)
    `)
    .order('created_at', { ascending: false });

  if (error) { console.error(error); return; }

  allCoins = (data || []).map(c => ({
    ...c,
    market_cap: (c.price || 0) * (c.supply || 1_000_000),
    creator_name: c.users?.username || 'unknown',
  }));

  renderStats();
  renderTicker();
  renderCoins();
}

// ── Stats bar ────────────────────────────────────────────────
function renderStats() {
  if (statsEl.totalCoins)
    statsEl.totalCoins.textContent = allCoins.length;

  const vol = allCoins.reduce((s, c) => s + (c.volume_24h || 0), 0);
  if (statsEl.totalVolume)
    statsEl.totalVolume.textContent = fmt(vol);

  const sorted = [...allCoins].sort((a,b) => (b.price_change_24h||0) - (a.price_change_24h||0));
  if (statsEl.topGainer && sorted[0]) {
    statsEl.topGainer.textContent = sorted[0].symbol + ' ' +
      (sorted[0].price_change_24h >= 0 ? '+' : '') +
      Number(sorted[0].price_change_24h || 0).toFixed(1) + '%';
    statsEl.topGainer.className = 'stat-value ' + (sorted[0].price_change_24h >= 0 ? 'price-up' : 'price-down');
  }

  if (statsEl.activeUsers)
    statsEl.activeUsers.textContent = Math.max(allCoins.length * 3, 12); // simulated
}

// ── Ticker tape ──────────────────────────────────────────────
function renderTicker() {
  if (!tickerEl) return;
  const items = [...allCoins].slice(0, 20);
  const doubled = [...items, ...items]; // infinite scroll trick
  tickerEl.innerHTML = doubled.map(c => `
    <span class="ticker-item">
      <span class="ticker-sym">${c.symbol}</span>
      <span class="ticker-price">${fmt(c.price)}</span>
      <span class="ticker-change ${(c.price_change_24h||0) >= 0 ? 'up' : 'down'}">
        ${fmtPct(c.price_change_24h || 0)}
      </span>
    </span>
  `).join('');
}

// ── Filter & sort ────────────────────────────────────────────
function filteredCoins() {
  let list = [...allCoins];

  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    list = list.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.symbol.toLowerCase().includes(q)
    );
  }

  list.sort((a, b) => {
    let av = a[sortCol] ?? 0;
    let bv = b[sortCol] ?? 0;
    if (typeof av === 'string') {
      return sortDir === 'asc'
        ? av.localeCompare(bv)
        : bv.localeCompare(av);
    }
    return sortDir === 'asc' ? av - bv : bv - av;
  });

  return list;
}

// ── Render ───────────────────────────────────────────────────
function renderCoins() {
  const coins = filteredCoins();
  if (countEl) countEl.textContent = coins.length + ' coins';

  if (viewMode === 'grid') {
    renderGrid(coins);
    if (gridWrap)  gridWrap.style.display = '';
    if (tableWrap) tableWrap.style.display = 'none';
  } else {
    renderTable(coins);
    if (gridWrap)  gridWrap.style.display = 'none';
    if (tableWrap) tableWrap.style.display = '';
  }
}

function renderGrid(coins) {
  if (!gridEl) return;
  if (!coins.length) {
    gridEl.innerHTML = `
      <div class="empty-state" style="grid-column:1/-1">
        <div class="empty-state-icon">🪙</div>
        <div class="empty-state-title">No coins found</div>
        <div class="empty-state-text">Be the first to create one!</div>
        <br>
        <a href="create.html" class="btn btn-primary">Create Coin</a>
      </div>`;
    return;
  }

  gridEl.innerHTML = coins.map(c => {
    const change = c.price_change_24h || 0;
    const dir    = change >= 0 ? 'up' : 'down';
    const spark  = generateSparkPath(c.price, change);

    return `
      <div class="market-card" onclick="location.href='coin.html?id=${c.id}'">
        <div class="market-card-header">
          <div class="coin-info">
            <div class="coin-avatar">${coinInitial(c.symbol)}</div>
            <div>
              <div class="coin-name">${escHtml(c.name)}</div>
              <div class="coin-symbol">${escHtml(c.symbol)}</div>
            </div>
          </div>
          <span class="badge badge-${dir}">${change >= 0 ? '+' : ''}${change.toFixed(2)}%</span>
        </div>
        <svg class="w-full" viewBox="0 0 120 40" preserveAspectRatio="none" style="width:100%;height:40px;opacity:0.7">
          <path d="${spark}" fill="none"
            stroke="${change >= 0 ? 'var(--green)' : 'var(--red)'}"
            stroke-width="1.5" />
        </svg>
        <div class="market-card-price price-${dir}">${fmt(c.price, 4)}</div>
        <div class="market-card-volume">Vol 24h: ${fmt(c.volume_24h || 0)}</div>
        <div style="margin-top:0.5rem;font-size:0.72rem;color:var(--text-mute)">
          MC: ${fmt(c.market_cap)} · by ${escHtml(c.creator_name)}
        </div>
      </div>`;
  }).join('');
}

function renderTable(coins) {
  if (!tableBody) return;
  if (!coins.length) {
    tableBody.innerHTML = `
      <tr><td colspan="7" style="text-align:center;padding:3rem;color:var(--text-mute)">
        No coins found
      </td></tr>`;
    return;
  }

  tableBody.innerHTML = coins.map((c, i) => {
    const change = c.price_change_24h || 0;
    const dir    = change >= 0 ? 'up' : 'down';

    return `
      <tr onclick="location.href='coin.html?id=${c.id}'" style="cursor:pointer">
        <td data-label="#">${i + 1}</td>
        <td data-label="Coin">
          <div class="coin-info">
            <div class="coin-avatar" style="width:28px;height:28px;font-size:0.75rem">${coinInitial(c.symbol)}</div>
            <div>
              <div class="coin-name" style="font-size:0.85rem">${escHtml(c.name)}</div>
              <div class="coin-symbol">${escHtml(c.symbol)}</div>
            </div>
          </div>
        </td>
        <td data-label="Price">${fmt(c.price, 4)}</td>
        <td data-label="24h Change"><span class="price-${dir}">${change >= 0 ? '+' : ''}${change.toFixed(2)}%</span></td>
        <td data-label="Market Cap">${fmt(c.market_cap)}</td>
        <td data-label="Volume 24h">${fmt(c.volume_24h || 0)}</td>
        <td data-label="Created">${timeAgo(c.created_at)}</td>
      </tr>`;
  }).join('');
}

// ── Fake sparkline SVG path ───────────────────────────────────
function generateSparkPath(currentPrice, change24h) {
  const points = 20;
  const w = 120, h = 40;
  const priceFactor = 1 - change24h / 100;
  const startPrice  = currentPrice * priceFactor;

  const prices = [];
  for (let i = 0; i < points; i++) {
    const progress = i / (points - 1);
    const base     = startPrice + (currentPrice - startPrice) * progress;
    const noise    = (Math.random() - 0.5) * currentPrice * 0.04;
    prices.push(base + noise);
  }

  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const range = max - min || 1;

  const pts = prices.map((p, i) => {
    const x = (i / (points - 1)) * w;
    const y = h - ((p - min) / range) * (h - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return 'M ' + pts.join(' L ');
}

// ── Realtime subscription ─────────────────────────────────────
function subscribeRealtime() {
  sb.channel('coins-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'coins' }, async (payload) => {
      if (payload.eventType === 'DELETE') {
        allCoins = allCoins.filter(c => c.id !== payload.old.id);
      } else {
        const updated = payload.new;
        updated.market_cap = (updated.price || 0) * (updated.supply || 1_000_000);
        const idx = allCoins.findIndex(c => c.id === updated.id);
        if (idx >= 0) {
          allCoins[idx] = { ...allCoins[idx], ...updated };
        } else {
          allCoins.unshift(updated);
        }
      }
      renderStats();
      renderTicker();
      renderCoins();

      // Update conn indicator
      const dot = document.querySelector('.conn-dot');
      if (dot) {
        dot.classList.add('live');
        dot.parentElement.querySelector('.conn-text').textContent = 'LIVE';
      }
    })
    .subscribe();
}

// ── Simulate price drift (visual only, no DB writes) ─────────
function startPriceSimulation() {
  setInterval(() => {
    allCoins.forEach(c => {
      const drift = (Math.random() - 0.48) * 0.003; // slight upward bias
      c.price = Math.max(0.0001, c.price * (1 + drift));
      c.volume_24h = (c.volume_24h || 0) + Math.random() * 50;
      c.price_change_24h = (c.price_change_24h || 0) + drift * 50;
      c.market_cap = c.price * (c.supply || 1_000_000);
    });
    renderTicker();
    // Silently update grid prices without full re-render
    document.querySelectorAll('.market-card').forEach((card, i) => {
      const coin = filteredCoins()[i];
      if (!coin) return;
      const priceEl = card.querySelector('.market-card-price');
      if (priceEl) priceEl.textContent = fmt(coin.price, 4);
    });
  }, 3000);
}

// ── Escape HTML ───────────────────────────────────────────────
function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g,'&amp;')
    .replace(/</g,'&lt;')
    .replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;');
}

// ── Event listeners ───────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // Search
  searchEl?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderCoins();
  });

  // Sort select
  sortEl?.addEventListener('change', (e) => {
    sortCol = e.target.value;
    renderCoins();
  });

  // View toggle
  document.getElementById('view-grid')?.addEventListener('click', () => {
    viewMode = 'grid';
    document.getElementById('view-grid').classList.add('active');
    document.getElementById('view-table').classList.remove('active');
    renderCoins();
  });
  document.getElementById('view-table')?.addEventListener('click', () => {
    viewMode = 'table';
    document.getElementById('view-table').classList.add('active');
    document.getElementById('view-grid').classList.remove('active');
    renderCoins();
  });

  // Table header sort
  document.querySelectorAll('thead th[data-col]').forEach(th => {
    th.addEventListener('click', () => {
      const col = th.dataset.col;
      if (sortCol === col) {
        sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      } else {
        sortCol = col; sortDir = 'desc';
      }
      document.querySelectorAll('thead th').forEach(t => {
        t.classList.remove('sort-asc','sort-desc');
      });
      th.classList.add('sort-' + sortDir);
      renderCoins();
    });
  });

  await loadCoins();
  subscribeRealtime();
  startPriceSimulation();
});
