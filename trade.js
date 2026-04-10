// ============================================================
// trade.js – Coin detail page: chart, buy/sell, trade history
// ============================================================

import {
  sb, fmt, fmtNum, fmtPct, timeAgo, coinInitial, calcNewPrice, currentProfile,
} from './supabaseClient.js';

// ── State ─────────────────────────────────────────────────────
let coin          = null;
let profile       = null;
let tradeMode     = 'buy';     // 'buy' | 'sell'
let priceHistory  = [];        // [{time, price}]
let chartCanvas   = null;
let chartCtx      = null;
const CHART_POINTS = 60;

const params = new URLSearchParams(location.search);
const COIN_ID = params.get('id');

// ── DOM refs ──────────────────────────────────────────────────
const $ = id => document.getElementById(id);

// ── Load coin ────────────────────────────────────────────────
async function loadCoin() {
  if (!COIN_ID) { location.href = 'index.html'; return; }

  const { data, error } = await sb
    .from('coins')
    .select(`*, users!coins_creator_id_fkey(username, id)`)
    .eq('id', COIN_ID)
    .single();

  if (error || !data) {
    toast('Coin not found.', 'error');
    setTimeout(() => location.href = 'index.html', 1200);
    return;
  }

  coin = data;
  coin.creator_name = data.users?.username;
  coin.creator_uid  = data.users?.id;

  renderCoinHeader();
  await loadTradeHistory();
  initChart();
  subscribeRealtime();
  startSimulation();
}

// ── Load profile ──────────────────────────────────────────────
async function loadProfile() {
  profile = await currentProfile();
  renderTradePanel();
  renderHoldings();
  showCreatorControls();
}

// ── Render coin header ────────────────────────────────────────
function renderCoinHeader() {
  if (!coin) return;
  const change = coin.price_change_24h || 0;
  const dir    = change >= 0 ? 'up' : 'down';

  $('coin-avatar')?.replaceChildren(...[]) ;
  const av = $('coin-avatar');
  if (av) av.textContent = coinInitial(coin.symbol);

  setText('coin-name',   coin.name);
  setText('coin-symbol', coin.symbol);
  setText('coin-price',  fmt(coin.price, 4));
  setText('coin-change', (change >= 0 ? '+' : '') + change.toFixed(2) + '%');
  $('coin-change')?.classList.add('price-' + dir);

  setText('coin-liquidity',  fmt(coin.liquidity));
  setText('coin-market-cap', fmt((coin.price || 0) * (coin.supply || 1_000_000)));
  setText('coin-supply',     fmtNum(coin.supply || 1_000_000, 0));
  setText('coin-volume',     fmt(coin.volume_24h || 0));
  setText('coin-creator',    coin.creator_name || 'unknown');
  setText('coin-created',    timeAgo(coin.created_at));

  document.title = `${coin.name} (${coin.symbol}) – Rugplay`;
}

// ── Render trade panel ────────────────────────────────────────
function renderTradePanel() {
  const balEl = $('trade-balance');
  if (balEl) {
    balEl.textContent = profile ? fmt(profile.balance) : '—';
  }

  // Update holdings label for sell mode
  renderHoldings();
}

// ── Render holdings ───────────────────────────────────────────
async function renderHoldings() {
  if (!profile || !coin) return;

  const { data } = await sb
    .from('holdings')
    .select('amount')
    .eq('user_id', profile.id)
    .eq('coin_id', COIN_ID)
    .maybeSingle();

  const amt  = data?.amount || 0;
  const val  = amt * (coin.price || 0);
  setText('holding-amount', fmtNum(amt, 4) + ' ' + coin.symbol);
  setText('holding-value',  fmt(val));
  if ($('sell-max')) $('sell-max').dataset.amount = amt;
}

// ── Show creator controls ─────────────────────────────────────
function showCreatorControls() {
  const el = $('creator-controls');
  if (!el || !profile || !coin) return;
  if (profile.id === coin.creator_uid) {
    el.style.display = 'block';
  }
}

// ── Trade panel tabs ──────────────────────────────────────────
window.setTradeMode = function(mode) {
  tradeMode = mode;
  document.querySelectorAll('.trade-tab').forEach(t => t.classList.remove('active'));
  document.querySelector(`.trade-tab.${mode}`)?.classList.add('active');
  $('trade-btn')?.classList.remove('btn-outline-green', 'btn-outline-red');
  $('trade-btn')?.classList.add(mode === 'buy' ? 'btn-outline-green' : 'btn-outline-red');
  setText('trade-btn', mode === 'buy' ? 'BUY' : 'SELL');
  updateTradeSummary();
};

// ── Preset amounts ────────────────────────────────────────────
window.setPreset = function(pct) {
  if (!profile || !coin) return;
  const input = $('trade-amount');
  if (!input) return;

  if (tradeMode === 'buy') {
    const dollars = profile.balance * pct;
    input.value   = dollars.toFixed(2);
  } else {
    // For sell, percentage of holdings
    const maxSell = parseFloat($('sell-max')?.dataset.amount || 0);
    input.value   = (maxSell * pct).toFixed(4);
  }
  updateTradeSummary();
};

// ── Update trade summary ──────────────────────────────────────
function updateTradeSummary() {
  if (!coin) return;
  const input = $('trade-amount');
  const amt   = parseFloat(input?.value || 0);
  if (isNaN(amt) || amt <= 0) {
    setText('summary-units',  '—');
    setText('summary-impact', '—');
    setText('summary-total',  '—');
    return;
  }

  let units, total, newPrice;

  if (tradeMode === 'buy') {
    // amt is USD
    units    = amt / (coin.price || 1);
    newPrice = calcNewPrice(coin.price, coin.liquidity || 10000, amt, true);
    total    = amt;
  } else {
    // amt is coin units
    units    = amt;
    total    = amt * (coin.price || 0);
    newPrice = calcNewPrice(coin.price, coin.liquidity || 10000, total, false);
  }

  const impact = ((newPrice - coin.price) / coin.price * 100);

  setText('summary-units',  fmtNum(units, 4) + ' ' + coin.symbol);
  setText('summary-impact', (impact >= 0 ? '+' : '') + impact.toFixed(2) + '%');
  $('summary-impact')?.classList.toggle('price-up',   impact >= 0);
  $('summary-impact')?.classList.toggle('price-down', impact < 0);
  setText('summary-total', fmt(total));
}

// ── Execute trade ─────────────────────────────────────────────
window.executeTrade = async function() {
  if (!profile) { openAuthModal(); return; }
  if (!coin)    return;

  const input  = $('trade-amount');
  const amount = parseFloat(input?.value || 0);
  if (isNaN(amount) || amount <= 0) {
    toast('Enter a valid amount.', 'warning'); return;
  }

  const btn = $('trade-btn');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>';

  try {
    if (tradeMode === 'buy') {
      await doBuy(amount);
    } else {
      await doSell(amount);
    }
    if (input) input.value = '';
    updateTradeSummary();
    await loadProfile();
  } catch (err) {
    toast(err.message || 'Trade failed.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = tradeMode === 'buy' ? 'BUY' : 'SELL';
  }
};

// ── Buy logic ─────────────────────────────────────────────────
async function doBuy(usdAmount) {
  if (profile.balance < usdAmount) {
    throw new Error('Insufficient balance.');
  }

  const units    = usdAmount / coin.price;
  const newPrice = calcNewPrice(coin.price, coin.liquidity, usdAmount, true);
  const slippage = Math.abs(newPrice - coin.price) / coin.price;

  if (slippage > 0.5) {
    throw new Error('Price impact too high (>50%). Reduce amount.');
  }

  // 1. Deduct balance
  const { error: e1 } = await sb
    .from('users')
    .update({ balance: profile.balance - usdAmount })
    .eq('id', profile.id);
  if (e1) throw e1;

  // 2. Update holding
  const { data: holding } = await sb
    .from('holdings')
    .select('amount')
    .eq('user_id', profile.id)
    .eq('coin_id', COIN_ID)
    .maybeSingle();

  if (holding) {
    await sb.from('holdings').update({
      amount: holding.amount + units,
    }).eq('user_id', profile.id).eq('coin_id', COIN_ID);
  } else {
    await sb.from('holdings').insert({
      user_id: profile.id,
      coin_id: COIN_ID,
      amount: units,
    });
  }

  // 3. Update coin price + liquidity + volume
  await sb.from('coins').update({
    price:            newPrice,
    liquidity:        (coin.liquidity || 0) + usdAmount * 0.3,
    volume_24h:       (coin.volume_24h || 0) + usdAmount,
    price_change_24h: ((newPrice - coin.price) / coin.price * 100) + (coin.price_change_24h || 0),
  }).eq('id', COIN_ID);

  // 4. Record trade
  await sb.from('trades').insert({
    user_id:  profile.id,
    coin_id:  COIN_ID,
    type:     'buy',
    amount:   units,
    price:    coin.price,
    total:    usdAmount,
  });

  // 5. Update leaderboard
  await upsertLeaderboard(profile.id);

  toast(`Bought ${fmtNum(units, 4)} ${coin.symbol} for ${fmt(usdAmount)}`, 'success');
  addPricePoint(newPrice);
  coin.price     = newPrice;
  coin.liquidity = (coin.liquidity || 0) + usdAmount * 0.3;
  coin.volume_24h = (coin.volume_24h || 0) + usdAmount;
  renderCoinHeader();
}

// ── Sell logic ────────────────────────────────────────────────
async function doSell(coinUnits) {
  const { data: holding } = await sb
    .from('holdings')
    .select('amount')
    .eq('user_id', profile.id)
    .eq('coin_id', COIN_ID)
    .maybeSingle();

  if (!holding || holding.amount < coinUnits) {
    throw new Error('Insufficient holdings.');
  }

  const usdOut   = coinUnits * coin.price;
  const newPrice = calcNewPrice(coin.price, coin.liquidity, usdOut, false);

  // 1. Update holding
  const newAmt = holding.amount - coinUnits;
  if (newAmt < 0.000001) {
    await sb.from('holdings')
      .delete()
      .eq('user_id', profile.id)
      .eq('coin_id', COIN_ID);
  } else {
    await sb.from('holdings').update({ amount: newAmt })
      .eq('user_id', profile.id).eq('coin_id', COIN_ID);
  }

  // 2. Add to balance
  const { error: e2 } = await sb
    .from('users')
    .update({ balance: profile.balance + usdOut })
    .eq('id', profile.id);
  if (e2) throw e2;

  // 3. Update coin
  await sb.from('coins').update({
    price:            newPrice,
    liquidity:        Math.max(100, (coin.liquidity || 0) - usdOut * 0.3),
    volume_24h:       (coin.volume_24h || 0) + usdOut,
    price_change_24h: ((newPrice - coin.price) / coin.price * 100) + (coin.price_change_24h || 0),
  }).eq('id', COIN_ID);

  // 4. Record trade
  await sb.from('trades').insert({
    user_id: profile.id,
    coin_id: COIN_ID,
    type:    'sell',
    amount:  coinUnits,
    price:   coin.price,
    total:   usdOut,
  });

  await upsertLeaderboard(profile.id);

  toast(`Sold ${fmtNum(coinUnits, 4)} ${coin.symbol} for ${fmt(usdOut)}`, 'success');
  addPricePoint(newPrice);
  coin.price     = newPrice;
  renderCoinHeader();
}

// ── Rug pull ──────────────────────────────────────────────────
window.rugPull = async function() {
  if (!confirm('⚠️ RUG PULL: This will collapse the coin price to near zero and you will collect the remaining liquidity. This cannot be undone. Continue?')) return;

  const liquidity = coin.liquidity || 0;

  // Drain liquidity to creator
  await sb.from('users')
    .update({ balance: profile.balance + liquidity * 0.95 })
    .eq('id', profile.id);

  // Destroy coin price
  await sb.from('coins').update({
    price:     0.0001,
    liquidity: 1,
    volume_24h: 0,
    price_change_24h: -99.99,
    rugged: true,
  }).eq('id', COIN_ID);

  // Record rug trade
  await sb.from('trades').insert({
    user_id: profile.id,
    coin_id: COIN_ID,
    type:    'rug',
    amount:  0,
    price:   0.0001,
    total:   liquidity,
  });

  toast(`💀 RUG PULLED! You collected ${fmt(liquidity * 0.95)}`, 'warning');
  coin.price     = 0.0001;
  coin.liquidity = 1;
  renderCoinHeader();
  await loadProfile();
};

// ── Load trade history ────────────────────────────────────────
async function loadTradeHistory() {
  const { data } = await sb
    .from('trades')
    .select(`*, users(username)`)
    .eq('coin_id', COIN_ID)
    .order('created_at', { ascending: false })
    .limit(50);

  renderTradeHistory(data || []);

  // Build price history from trades
  if (data && data.length > 0) {
    const historical = [...data].reverse().map(t => ({
      time:  new Date(t.created_at).getTime(),
      price: t.price,
    }));
    priceHistory = historical.slice(-CHART_POINTS);
  }
  priceHistory.push({ time: Date.now(), price: coin.price });
  drawChart();
}

function renderTradeHistory(trades) {
  const tbody = $('trade-history-body');
  if (!tbody) return;

  if (!trades.length) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--text-mute)">No trades yet</td></tr>`;
    return;
  }

  tbody.innerHTML = trades.map(t => {
    const isRug = t.type === 'rug';
    const dir   = t.type === 'buy' ? 'green' : (isRug ? 'yellow' : 'red');
    return `
      <tr class="trade-row-${t.type}">
        <td data-label="Type">
          <span class="badge badge-${dir}">${t.type.toUpperCase()}</span>
        </td>
        <td data-label="User">${escHtml(t.users?.username || 'anon')}</td>
        <td data-label="Amount">${fmtNum(t.amount, 4)} ${coin?.symbol || ''}</td>
        <td data-label="Price">${fmt(t.price, 4)}</td>
        <td data-label="Total" style="color:var(--text-dim)">${fmt(t.total)}</td>
        <td data-label="Time" style="color:var(--text-mute);font-size:0.72rem">${timeAgo(t.created_at)}</td>
      </tr>`;
  }).join('');
}

// ── Chart ─────────────────────────────────────────────────────
function initChart() {
  chartCanvas = $('priceChart');
  if (!chartCanvas) return;
  chartCtx = chartCanvas.getContext('2d');
  resizeChart();
  window.addEventListener('resize', resizeChart);
}

function resizeChart() {
  if (!chartCanvas) return;
  const wrap = chartCanvas.parentElement;
  chartCanvas.width  = wrap.offsetWidth;
  chartCanvas.height = 300;
  drawChart();
}

function addPricePoint(price) {
  priceHistory.push({ time: Date.now(), price });
  if (priceHistory.length > CHART_POINTS) priceHistory.shift();
  drawChart();
}

function drawChart() {
  if (!chartCtx || !chartCanvas || priceHistory.length < 2) return;

  const W = chartCanvas.width;
  const H = chartCanvas.height;
  const PAD = { top: 20, right: 20, bottom: 30, left: 60 };
  const IW = W - PAD.left - PAD.right;
  const IH = H - PAD.top  - PAD.bottom;

  const prices = priceHistory.map(p => p.price);
  const minP   = Math.min(...prices) * 0.99;
  const maxP   = Math.max(...prices) * 1.01;
  const range  = maxP - minP || 1;
  const isUp   = prices[prices.length - 1] >= prices[0];

  const toX = (i)   => PAD.left + (i / (priceHistory.length - 1)) * IW;
  const toY = (p)   => PAD.top  + IH - ((p - minP) / range) * IH;

  chartCtx.clearRect(0, 0, W, H);

  // ── Grid ──────────────────────────────────────────────────
  chartCtx.strokeStyle = 'rgba(30,42,56,0.8)';
  chartCtx.lineWidth   = 1;
  for (let i = 0; i <= 4; i++) {
    const y = PAD.top + (IH / 4) * i;
    chartCtx.beginPath();
    chartCtx.moveTo(PAD.left, y);
    chartCtx.lineTo(PAD.left + IW, y);
    chartCtx.stroke();

    // Price labels
    const pVal = maxP - (range / 4) * i;
    chartCtx.fillStyle = '#2e4050';
    chartCtx.font      = '10px Space Mono, monospace';
    chartCtx.textAlign = 'right';
    chartCtx.fillText(fmt(pVal, 4), PAD.left - 6, y + 4);
  }

  // ── Area fill ─────────────────────────────────────────────
  const grad = chartCtx.createLinearGradient(0, PAD.top, 0, PAD.top + IH);
  const colour = isUp ? '#00ff88' : '#ff3355';
  grad.addColorStop(0, isUp ? 'rgba(0,255,136,0.15)' : 'rgba(255,51,85,0.15)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');

  chartCtx.beginPath();
  priceHistory.forEach((pt, i) => {
    const x = toX(i), y = toY(pt.price);
    i === 0 ? chartCtx.moveTo(x, y) : chartCtx.lineTo(x, y);
  });
  chartCtx.lineTo(toX(priceHistory.length - 1), PAD.top + IH);
  chartCtx.lineTo(toX(0), PAD.top + IH);
  chartCtx.closePath();
  chartCtx.fillStyle = grad;
  chartCtx.fill();

  // ── Line ──────────────────────────────────────────────────
  chartCtx.beginPath();
  chartCtx.strokeStyle = colour;
  chartCtx.lineWidth   = 2;
  chartCtx.lineJoin    = 'round';
  priceHistory.forEach((pt, i) => {
    const x = toX(i), y = toY(pt.price);
    i === 0 ? chartCtx.moveTo(x, y) : chartCtx.lineTo(x, y);
  });
  chartCtx.stroke();

  // ── Last price dot ────────────────────────────────────────
  const lastX = toX(priceHistory.length - 1);
  const lastY = toY(prices[prices.length - 1]);
  chartCtx.beginPath();
  chartCtx.arc(lastX, lastY, 4, 0, Math.PI * 2);
  chartCtx.fillStyle = colour;
  chartCtx.fill();
  chartCtx.strokeStyle = '#080a0e';
  chartCtx.lineWidth   = 2;
  chartCtx.stroke();
}

// ── Realtime ──────────────────────────────────────────────────
function subscribeRealtime() {
  sb.channel('coin-' + COIN_ID)
    .on('postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'coins', filter: 'id=eq.' + COIN_ID },
      (payload) => {
        const prev = coin?.price || 0;
        coin = { ...coin, ...payload.new };
        coin.creator_name = coin.creator_name;  // preserve enriched data
        renderCoinHeader();
        addPricePoint(coin.price);

        // Flash effect
        const priceEl = $('coin-price');
        if (priceEl) {
          priceEl.classList.remove('flash-green', 'flash-red');
          void priceEl.offsetWidth;
          priceEl.classList.add(coin.price >= prev ? 'flash-green' : 'flash-red');
        }
      })
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'trades', filter: 'coin_id=eq.' + COIN_ID },
      async () => {
        await loadTradeHistory();
      })
    .subscribe((status) => {
      const dot  = document.querySelector('.conn-dot');
      const text = document.querySelector('.conn-text');
      if (dot && text) {
        if (status === 'SUBSCRIBED') {
          dot.classList.add('live');
          text.textContent = 'LIVE';
        } else {
          dot.classList.remove('live');
          text.textContent = 'CONNECTING';
        }
      }
    });
}

// ── Price simulation ──────────────────────────────────────────
function startSimulation() {
  setInterval(() => {
    if (!coin) return;
    const drift = (Math.random() - 0.49) * 0.005;
    const sim   = coin.price * (1 + drift);
    addPricePoint(sim);
  }, 4000);
}

// ── Leaderboard upsert ────────────────────────────────────────
async function upsertLeaderboard(userId) {
  // Re-fetch balance + all holdings
  const { data: usr } = await sb.from('users').select('balance').eq('id', userId).single();
  const { data: hdgs } = await sb
    .from('holdings')
    .select('amount, coins(price)')
    .eq('user_id', userId);

  let net_worth = usr?.balance || 0;
  (hdgs || []).forEach(h => {
    net_worth += (h.amount || 0) * (h.coins?.price || 0);
  });

  await sb.from('leaderboard').upsert({ user_id: userId, net_worth });
}

// ── Helpers ───────────────────────────────────────────────────
function setText(id, val) {
  const el = $(id); if (el) el.textContent = val;
}
function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── Init ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // Trade amount input → update summary
  $('trade-amount')?.addEventListener('input', updateTradeSummary);

  // Initial mode
  setTradeMode('buy');

  await loadCoin();
  await loadProfile();
});
