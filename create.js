// ============================================================
// create.js – Create new coin
// ============================================================

import { sb, fmt, currentProfile } from './supabaseClient.js';

let profile = null;

const INITIAL_SUPPLY    = 1_000_000_000;  // 1 billion tokens
const CREATION_FEE      = 100;            // $100 to create a coin
const MIN_LIQUIDITY     = 500;            // $500 minimum liquidity

document.addEventListener('DOMContentLoaded', async () => {
  profile = await currentProfile();

  if (!profile) {
    document.getElementById('create-gate').style.display = 'block';
    document.getElementById('create-form-wrap').style.display = 'none';
    return;
  }

  document.getElementById('creator-balance').textContent = fmt(profile.balance);
  document.getElementById('create-form-wrap').style.display = 'block';
  document.getElementById('create-gate').style.display = 'none';

  // Live preview
  document.getElementById('coin-name-input')?.addEventListener('input', updatePreview);
  document.getElementById('coin-symbol-input')?.addEventListener('input', updatePreview);
  document.getElementById('coin-price-input')?.addEventListener('input', updatePreview);
  document.getElementById('coin-liquidity-input')?.addEventListener('input', updatePreview);

  // Form submit
  document.getElementById('create-coin-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await handleCreate();
  });

  updatePreview();
});

function updatePreview() {
  const name      = val('coin-name-input')     || 'My Coin';
  const symbol    = val('coin-symbol-input')   || 'COIN';
  const price     = parseFloat(val('coin-price-input'))     || 0.001;
  const liquidity = parseFloat(val('coin-liquidity-input')) || MIN_LIQUIDITY;

  const marketCap = price * INITIAL_SUPPLY;

  setHtml('preview-name',    escHtml(name));
  setHtml('preview-symbol',  escHtml(symbol.toUpperCase()));
  setHtml('preview-price',   fmt(price, 4));
  setHtml('preview-mcap',    fmt(marketCap));
  setHtml('preview-supply',  Number(INITIAL_SUPPLY).toLocaleString());
  setHtml('preview-liq',     fmt(liquidity));
  setHtml('preview-initial', escHtml(symbol.slice(0,2).toUpperCase() || '??'));

  // Cost preview
  const totalCost = CREATION_FEE + liquidity;
  setHtml('cost-fee',       fmt(CREATION_FEE));
  setHtml('cost-liquidity', fmt(liquidity));
  setHtml('cost-total',     fmt(totalCost));

  // Can afford?
  const canAfford = profile && profile.balance >= totalCost;
  const btn = document.getElementById('create-submit-btn');
  if (btn) {
    btn.disabled = !canAfford;
    if (!canAfford && profile) {
      btn.title = `Need ${fmt(totalCost)}, you have ${fmt(profile.balance)}`;
    }
  }
}

async function handleCreate() {
  if (!profile) { openAuthModal(); return; }

  const name        = val('coin-name-input').trim();
  const symbol      = val('coin-symbol-input').trim().toUpperCase();
  const description = val('coin-desc-input').trim();
  const price       = parseFloat(val('coin-price-input'));
  const liquidity   = parseFloat(val('coin-liquidity-input'));

  // Validation
  if (!name || name.length < 2)    { toast('Name must be at least 2 characters.', 'warning'); return; }
  if (!symbol || symbol.length < 2){ toast('Symbol must be at least 2 characters.', 'warning'); return; }
  if (symbol.length > 6)           { toast('Symbol max 6 characters.', 'warning'); return; }
  if (!/^[A-Z0-9]+$/.test(symbol)) { toast('Symbol must be letters/numbers only.', 'warning'); return; }
  if (isNaN(price) || price <= 0)  { toast('Price must be a positive number.', 'warning'); return; }
  if (liquidity < MIN_LIQUIDITY)   { toast(`Minimum liquidity is ${fmt(MIN_LIQUIDITY)}.`, 'warning'); return; }

  const totalCost = CREATION_FEE + liquidity;
  if (profile.balance < totalCost) {
    toast(`Insufficient balance. Need ${fmt(totalCost)}.`, 'error'); return;
  }

  // Check symbol uniqueness
  const { data: existing } = await sb
    .from('coins')
    .select('id')
    .eq('symbol', symbol)
    .maybeSingle();

  if (existing) { toast(`Symbol ${symbol} is already taken.`, 'error'); return; }

  const btn = document.getElementById('create-submit-btn');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Creating…';

  try {
    // 1. Create the coin
    const { data: newCoin, error: coinErr } = await sb.from('coins').insert({
      name,
      symbol,
      description: description || null,
      creator_id:  profile.id,
      price:       price,
      liquidity:   liquidity,
      supply:      INITIAL_SUPPLY,
      volume_24h:  0,
      price_change_24h: 0,
    }).select().single();

    if (coinErr) throw coinErr;

    // 2. Give creator 10% of supply
    const creatorAlloc = INITIAL_SUPPLY * 0.10;
    await sb.from('holdings').insert({
      user_id: profile.id,
      coin_id: newCoin.id,
      amount:  creatorAlloc,
    });

    // 3. Deduct cost from balance
    await sb.from('users')
      .update({ balance: profile.balance - totalCost })
      .eq('id', profile.id);

    // 4. Record trade (initial mint)
    await sb.from('trades').insert({
      user_id: profile.id,
      coin_id: newCoin.id,
      type:    'mint',
      amount:  creatorAlloc,
      price:   price,
      total:   0,
    });

    toast(`🚀 ${name} (${symbol}) launched!`, 'success');

    setTimeout(() => {
      location.href = 'coin.html?id=' + newCoin.id;
    }, 800);

  } catch (err) {
    toast(err.message || 'Failed to create coin.', 'error');
    btn.disabled = false;
    btn.textContent = 'Launch Coin 🚀';
  }
}

// ── Helpers ───────────────────────────────────────────────────
function val(id) {
  return document.getElementById(id)?.value || '';
}
function setHtml(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}
function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
