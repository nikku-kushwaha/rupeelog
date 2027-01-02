# RupeeLog — Personal Expense Tracker (PWA)

A mobile-first, responsive, offline-ready Progressive Web App (PWA) for tracking personal expenses & income in **INR (₹)**. Works **local-first with zero login required** (`IndexedDB` on your device — unlimited free users) with **optional Google Sign-In cloud sync** via Firebase Firestore.

## Features
- **Local-first by default (`IndexedDB`)** — start tracking immediately on your device with no login required; unlimited free users
- **Optional Google Sign-In & real-time cloud sync** via Firebase Auth and Firestore (with one-time local-to-cloud migration prompt)
- **Full JSON Backup & Restore** — lossless backup of expenses, income, recurring bills, favorites, custom categories, and monthly budget
- **Income Tracking & Net Savings** with saved rate % and cashflow summary
- **INR (₹) tracking** with Indian digit grouping (`₹1,24,500`) and paise support (`₹149.50`)
- **Payment Modes** (`UPI`, `Cash`, `Credit Card`, `Debit Card`, `NetBanking`) with filter chips & donut breakdown
- **Recurring Bills** (auto-remind overdue/due today + 1-tap Pay) & **Quick-Add Favorites**
- **Monthly / Yearly Trend Chart** (`6M` / `12M` SVG bar chart) & **Spending Insights** (daily avg, projected total, top day, top 3 expenses)
- **Smart Quick Entry** (local keyword parser, e.g. `250 lunch upi` or `45000 salary`)
- **Custom Date Range Filter** (`Month | This week | 30 days | Custom`)
- **18 Built-in + Custom Categories** (`Food`, `Groceries`, `Transport`, `Bills`, `Shopping`, `Health`, `Entertainment`, `Rent`, `Fuel`, `Tea & Cafe`, `Recharge`, `Education`, `Travel`, `Investments`, `Insurance`, `Gifts`, `Self Care`, `Other`)
- **CSV Export / Import & PDF Monthly Report** (print-optimized `@media print`)
- **Legal pages** (`privacy.html`, `terms.html`), **Light & Dark themes**, and **Installable PWA** (`sw.js` offline cache)

## Live Demos
- Cloud Run: https://rupeelog-337790191432.asia-east1.run.app
- Vercel: https://rupeelog-gamma.vercel.app

## Deploy Lifetime-Free on Cloudflare Pages (Recommended for Custom Domain & Commercial Use)
Cloudflare Pages Free includes **unlimited static bandwidth**, **free custom domain + SSL**, and permits commercial/monetized apps (with `_headers` and `_redirects` already preconfigured).
1. Go to [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Select your `rupeelog` repository and branch (`setup-rupeelog` or `main`).
3. Leave **Build command** empty and set **Build output directory** to `.` (or `/`).
4. Click **Save and Deploy**.
5. To attach your custom domain: **Pages project → Custom domains → Set up a custom domain**.
6. If you want **optional Google Sign-In** on your custom domain, add your domain to **Firebase Console → Authentication → Settings → Authorized domains**.

## Run Locally
```bash
npm start
# or
node server.js
```
Open `http://localhost:8080`.

## Install on Your Phone
- **Android (Chrome)**: Open the HTTPS URL → tap the install icon (or menu `⋮` → **Install app** / **Add to Home screen**).
- **iPhone (Safari)**: Open the HTTPS URL → tap **Share** → **Add to Home Screen**.

## Run Unit Tests
```bash
npm test
# or
node --test tests/utils.test.mjs
```

