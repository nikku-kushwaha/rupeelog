# RupeeLog — Personal Expense Tracker (PWA)

A mobile-first, offline-ready Progressive Web App (PWA) for tracking personal expenses in **INR (₹)** with category charts, monthly budgets, custom categories, dark mode, CSV export, and Google Sign-In cloud sync.

## Features
- **INR (₹) tracking** with Indian digit grouping (`₹1,24,500`) and paise support (`₹149.50`)
- **Monthly totals** with pill month switcher and previous-month comparison
- **Monthly budget limit** with frosted-glass progress bar and warning/over-budget alerts
- **Interactive SVG donut chart** with active slice glow and ranked category breakdown (tap to filter expenses)
- **Custom categories** alongside 18 defaults (`Food`, `Groceries`, `Transport`, `Bills`, `Shopping`, `Health`, `Entertainment`, `Rent`, `Fuel`, `Tea & Cafe`, `Recharge`, `Education`, `Travel`, `Investments`, `Insurance`, `Gifts`, `Self Care`, `Other`)
- **Search & filter** expenses by note, category, amount, or date — grouped by day with daily subtotals
- **Edit & delete** expenses with an Undo toast
- **Google Sign-In & real-time sync** via Firebase Auth and Firestore (owner-only Security Rules)
- **CSV export** for either the selected month or all saved expenses (UTF-8 BOM, RFC 4180, formula-injection safe, plain numeric `Amount (INR)` column for Excel / Google Sheets `SUM()`), plus native Web Share support on mobile
- **Light & dark themes** with system preference detection
- **Installable PWA** with Service Worker caching

## Live Demo
- Cloud Run: https://rupeelog-337790191432.asia-east1.run.app

## Deploy on Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and import this GitHub repository.
2. Keep the default static settings (`vercel.json` is preconfigured with `framework: null`, empty build command, and output directory `.`).
3. Click **Deploy**.
4. After Vercel gives you your `https://<your-app>.vercel.app` URL, add `<your-app>.vercel.app` to **Firebase Auth → Settings → Authorized domains** (so Google Sign-In works on the Vercel domain).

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
