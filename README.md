# 📈 Rugplay — Static Edition

A fully static Rugplay clone using **pure HTML + CSS + Vanilla JS** + **Supabase** as the backend.
Runs entirely on **GitHub Pages** — no server, no build step.

---

## 🗂️ Project Structure

```
rugplay/
├── index.html          ← Market / Home
├── coin.html           ← Coin detail + Trade
├── create.html         ← Create a new coin
├── leaderboard.html    ← Top traders
├── profile.html        ← User profile & holdings
├── css/
│   └── styles.css      ← All styles (dark terminal theme)
├── js/
│   ├── supabaseClient.js  ← Supabase client + helpers
│   ├── auth.js            ← Auth modal, sign in/out
│   ├── market.js          ← Market page logic
│   ├── trade.js           ← Coin page + trading logic
│   ├── create.js          ← Create coin logic
│   ├── leaderboard.js     ← Leaderboard page logic
│   └── profile.js         ← Profile page logic
└── supabase_schema.sql    ← Full database schema + RLS
```

---

## 🔧 Step 1: Create a Supabase Project

1. Go to [https://supabase.com](https://supabase.com) and create a free account
2. Create a **New Project**
3. Choose a name (e.g. `rugplay`), set a password, pick a region
4. Wait for the project to provision (~1–2 minutes)

---

## 🗄️ Step 2: Set Up the Database

1. In your Supabase dashboard, navigate to **SQL Editor**
2. Click **New Query**
3. Copy and paste the entire contents of `supabase_schema.sql`
4. Click **Run** (or press `Ctrl+Enter`)

This creates:
- `users` — profiles with starting $10,000 balance
- `coins` — all created tokens
- `trades` — every buy/sell/rug event
- `holdings` — each user's coin balances
- `leaderboard` — net worth rankings

All with Row Level Security (RLS) enabled.

---

## 🔑 Step 3: Get Your API Keys

1. In Supabase dashboard, go to **Project Settings → API**
2. Copy:
   - **Project URL** (e.g. `https://abcxyz.supabase.co`)
   - **anon / public** key (the long JWT string)

> ⚠️ **Never use the `service_role` key in frontend code.**
> The `anon` key is safe to expose — RLS policies protect your data.

---

## ⚙️ Step 4: Configure the App

Open `js/supabaseClient.js` and replace the placeholders:

```js
const SUPABASE_URL      = 'https://YOUR_PROJECT.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR_ANON_KEY';
```

---

## 🔐 Step 5: Enable Authentication (Optional: Google OAuth)

### Email/Password (enabled by default):
1. Go to **Authentication → Providers**
2. **Email** should already be enabled

### Google OAuth:
1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create OAuth 2.0 credentials
3. Set the redirect URI to: `https://YOUR_PROJECT.supabase.co/auth/v1/callback`
4. In Supabase → **Authentication → Providers → Google**:
   - Paste your **Client ID** and **Client Secret**
5. Add your GitHub Pages URL to **Allowed Redirect URLs**:
   `https://YOUR_USERNAME.github.io/rugplay/index.html`

---

## 🌐 Step 6: Deploy to GitHub Pages

### Option A: Direct upload
1. Create a new GitHub repository (e.g. `rugplay`)
2. Upload all files to the root of the `main` branch
3. Go to **Settings → Pages**
4. Source: **Deploy from a branch**, Branch: `main`, Folder: `/` (root)
5. Your site will be live at `https://YOUR_USERNAME.github.io/rugplay/`

### Option B: Git CLI
```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/YOUR_USERNAME/rugplay.git
git push -u origin main
```
Then enable Pages as above.

---

## ✅ Step 7: Enable Realtime

In Supabase → **Database → Replication**, make sure these tables are enabled for realtime:
- `coins`
- `trades`
- `leaderboard`

(The schema SQL tries to do this automatically via `ALTER PUBLICATION`.)

---

## 🎮 Features

| Feature | Status |
|---|---|
| View all coins (market) | ✅ |
| Grid & table view | ✅ |
| Live ticker tape | ✅ |
| Create a coin | ✅ |
| Buy / sell coins | ✅ |
| AMM price formula (simplified) | ✅ |
| Price chart (canvas) | ✅ |
| Trade history | ✅ |
| Leaderboard (net worth) | ✅ |
| User profile + holdings | ✅ |
| Realtime updates via Supabase | ✅ |
| Price drift simulation | ✅ |
| Rug pull button (creators only) | ✅ |
| Email/password auth | ✅ |
| Google OAuth | ✅ (needs config) |
| Dark terminal UI | ✅ |
| Responsive / mobile | ✅ |

---

## ⚠️ Limitations vs Original Rugplay

| Original | This Version |
|---|---|
| Svelte SPA | Plain HTML/JS (no SPA routing) |
| Redis for caching/sessions | No cache layer — Supabase only |
| True WebSockets | Supabase Realtime (Postgres changes) |
| Complex AMM (Uniswap-style) | Simplified constant-product formula |
| Real-time price feed | Simulated price drift in browser |
| Server-side validation | Client-side + RLS policies |
| Image uploads for coins | Text/emoji avatars only |
| Prediction markets | Not implemented |
| Volume/price history storage | Generated from trades, not persisted |

---

## 💡 Tips

- **Price simulation**: prices drift ±0.5% every 3 seconds client-side. Real prices only change on trades.
- **Rug pull**: depletes coin liquidity to near-zero; creator gets 95% of the liquidity pool.
- **Leaderboard**: updates after every trade by recalculating balance + holdings value.
- **Starting capital**: $10,000 per new user. Change `balance: 10000` in `supabaseClient.js` to adjust.
- **Creation cost**: $100 fee + your liquidity. Edit `CREATION_FEE` in `create.js` to change.

---

## 🔒 Security Notes

- All sensitive operations go through Supabase RLS policies
- Users can only modify their own rows
- Coin prices can only be updated by the creator (for manual changes) or by the trade flow
- The `service_role` key is never used or exposed
- All user inputs are HTML-escaped before rendering

---

## 📦 Dependencies (CDN only, no npm)

- `@supabase/supabase-js@2` — via jsDelivr CDN
- `Space Mono` + `Syne` fonts — via Google Fonts

No bundler. No Node.js. No build step.
