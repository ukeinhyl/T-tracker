# T-TRACKER – Trading Performance and Progress Tracking System

A fully functional, modern, responsive web-based trading journal and performance tracker. Track every trade, monitor daily progress, analyze profits & losses, and improve your trading with data-driven insights.

**No backend required.** Works entirely in the browser using LocalStorage. Perfect for GitHub Pages.

![T-TRACKER](https://img.shields.io/badge/Status-Ready-green) ![HTML](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white) ![CSS](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white) ![JS](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)

## Features

- **Dashboard** – Balance, Net P&L, Win Rate, Avg Win/Loss, Equity Curve, Daily P&L chart, Recent Trades
- **Trade Journal** – Add / Edit / Delete trades with full details, search & filters
- **Daily Progress** – Day-by-day stats, timeline of trades, goal progress
- **Profit & Loss** – Total / Weekly / Monthly / Yearly P&L, Best/Worst day, Profit Factor
- **Trading Calendar** – Color-coded monthly calendar (green = profit, red = loss)
- **Analytics** – Win rate, Risk:Reward, Streaks, Equity curve, Win/Loss pie, Day-of-week & Asset performance
- **Goals** – Daily/Weekly/Monthly profit targets, max loss limit, trade & day targets with progress bars
- **Settings** – Account name, starting balance, currency, theme (Dark/Light)
- **Data Management** – Export/Import CSV, Backup/Restore JSON, Reset all data

## Quick Start (Local)

1. Download or clone this repository
2. Open `index.html` in any modern browser (Chrome, Firefox, Edge, Safari)
3. Start adding trades – everything saves automatically in your browser

## Deploy to GitHub Pages (Free)

1. Create a new repository on GitHub (e.g. `t-tracker`)
2. Upload these files:
   - `index.html`
   - `style.css`
   - `script.js`
   - `README.md` (optional)
3. Go to **Settings → Pages**
4. Under **Source**, select **Deploy from a branch**
5. Choose `main` (or `master`) and `/ (root)`
6. Click **Save**
7. Your site will be live at:  
   `https://<your-username>.github.io/t-tracker/`

No domain or paid hosting needed.

## Tech Stack

- HTML5
- CSS3 (Dark theme by default, fully responsive)
- Vanilla JavaScript
- [Chart.js](https://www.chartjs.org/) for charts
- [Lucide Icons](https://lucide.dev/) for clean icons
- LocalStorage for persistence

## Profit & Loss Calculation

**Long:**  
`Net P&L = (Exit − Entry) × Position Size − Fees`

**Short:**  
`Net P&L = (Entry − Exit) × Position Size − Fees`

You can also enter a **Manual Net P&L** to override the calculation (useful for different contract sizes, multipliers, or broker-reported P&L).

## Browser Support

Works on all modern browsers. Data is stored locally per browser/device.

## License

MIT – free to use, modify, and share.

---

**T-TRACKER** – Track every trade. Improve every session.
