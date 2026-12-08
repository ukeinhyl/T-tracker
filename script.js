/* ===== T-TRACKER – Trading Performance Tracker ===== */
(() => {
  'use strict';

  // ---------- State ----------
  const STORAGE_KEY = 'ttracker_data_v1';
  let state = {
    settings: {
      accountName: 'My Trading Account',
      startBalance: 10000,
      currency: 'USD',
      theme: 'dark'
    },
    goals: {
      dailyProfit: 100,
      weeklyProfit: 500,
      monthlyProfit: 2000,
      maxDailyLoss: 200,
      monthlyTrades: 40,
      monthlyDays: 15
    },
    trades: []
  };

  let charts = {};
  let calendarDate = new Date();
  let confirmCallback = null;

  const CURRENCY_SYMBOLS = {
    USD: '$', EUR: '€', GBP: '£', PHP: '₱', JPY: '¥',
    AUD: 'A$', CAD: 'C$', INR: '₹'
  };

  // ---------- Utils ----------
  function uid() {
    return 'T' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
  }

  function $(sel, ctx = document) {
    return ctx.querySelector(sel);
  }

  function $$(sel, ctx = document) {
    return Array.from(ctx.querySelectorAll(sel));
  }

  function formatMoney(n, showSign = false) {
    const sym = CURRENCY_SYMBOLS[state.settings.currency] || '$';
    const abs = Math.abs(n);
    const formatted = abs.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (showSign) {
      return (n >= 0 ? '+' : '-') + sym + formatted;
    }
    return (n < 0 ? '-' : '') + sym + formatted;
  }

  function formatDate(d) {
    if (!d) return '';
    const date = typeof d === 'string' ? new Date(d + 'T00:00:00') : d;
    return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function todayStr() {
    return new Date().toISOString().slice(0, 10);
  }

  function calcPnL(trade) {
    if (trade.manualPnl !== null && trade.manualPnl !== undefined && trade.manualPnl !== '') {
      return parseFloat(trade.manualPnl);
    }
    const entry = parseFloat(trade.entry);
    const exit = parseFloat(trade.exit);
    const size = parseFloat(trade.size);
    const fees = parseFloat(trade.fees) || 0;
    if (trade.direction === 'Long') {
      return (exit - entry) * size - fees;
    }
    return (entry - exit) * size - fees;
  }

  function getResult(pnl) {
    if (Math.abs(pnl) < 0.0001) return 'Breakeven';
    return pnl > 0 ? 'Win' : 'Loss';
  }

  function showToast(msg, type = 'info') {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show ' + type;
    setTimeout(() => t.classList.remove('show'), 2800);
  }

  function openModal(id) {
    $(id).classList.add('open');
  }

  function closeModal(id) {
    $(id).classList.remove('open');
  }

  function confirmDialog(title, message, onConfirm) {
    $('#confirmTitle').textContent = title;
    $('#confirmMessage').textContent = message;
    confirmCallback = onConfirm;
    openModal('#confirmModal');
  }

  // ---------- Persistence ----------
  function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        state = { ...state, ...data };
        if (!state.trades) state.trades = [];
        if (!state.settings) state.settings = { accountName: 'My Trading Account', startBalance: 10000, currency: 'USD', theme: 'dark' };
        if (!state.goals) state.goals = { dailyProfit: 100, weeklyProfit: 500, monthlyProfit: 2000, maxDailyLoss: 200, monthlyTrades: 40, monthlyDays: 15 };
      }
    } catch (e) {
      console.warn('Failed to load data', e);
    }
  }

  // ---------- Calculations ----------
  function getStats(trades = state.trades) {
    const completed = trades.filter(t => t.exit !== '' && t.exit != null);
    let totalProfit = 0, totalLoss = 0, wins = 0, losses = 0, be = 0;
    let sumWin = 0, sumLoss = 0;
    let largestWin = 0, largestLoss = 0;

    completed.forEach(t => {
      const pnl = calcPnL(t);
      if (pnl > 0) {
        totalProfit += pnl;
        wins++;
        sumWin += pnl;
        if (pnl > largestWin) largestWin = pnl;
      } else if (pnl < 0) {
        totalLoss += Math.abs(pnl);
        losses++;
        sumLoss += Math.abs(pnl);
        if (Math.abs(pnl) > largestLoss) largestLoss = Math.abs(pnl);
      } else {
        be++;
      }
    });

    const totalTrades = completed.length;
    const decided = wins + losses;
    const winRate = decided > 0 ? (wins / decided) * 100 : 0;
    const net = totalProfit - totalLoss;
    const avgWin = wins > 0 ? sumWin / wins : 0;
    const avgLoss = losses > 0 ? sumLoss / losses : 0;
    const profitFactor = totalLoss > 0 ? totalProfit / totalLoss : (totalProfit > 0 ? Infinity : 0);
    const balance = state.settings.startBalance + net;

    // Streaks
    let maxWinStreak = 0, maxLossStreak = 0, curWin = 0, curLoss = 0;
    const sorted = [...completed].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    sorted.forEach(t => {
      const r = getResult(calcPnL(t));
      if (r === 'Win') {
        curWin++;
        curLoss = 0;
        if (curWin > maxWinStreak) maxWinStreak = curWin;
      } else if (r === 'Loss') {
        curLoss++;
        curWin = 0;
        if (curLoss > maxLossStreak) maxLossStreak = curLoss;
      } else {
        curWin = 0;
        curLoss = 0;
      }
    });

    // Daily aggregates
    const byDay = {};
    completed.forEach(t => {
      if (!byDay[t.date]) byDay[t.date] = { pnl: 0, trades: 0, wins: 0, losses: 0 };
      const pnl = calcPnL(t);
      byDay[t.date].pnl += pnl;
      byDay[t.date].trades++;
      if (pnl > 0) byDay[t.date].wins++;
      else if (pnl < 0) byDay[t.date].losses++;
    });

    const days = Object.keys(byDay);
    let bestDay = null, worstDay = null, bestPnl = -Infinity, worstPnl = Infinity;
    days.forEach(d => {
      if (byDay[d].pnl > bestPnl) { bestPnl = byDay[d].pnl; bestDay = d; }
      if (byDay[d].pnl < worstPnl) { worstPnl = byDay[d].pnl; worstDay = d; }
    });

    const winDays = days.filter(d => byDay[d].pnl > 0).length;
    const lossDays = days.filter(d => byDay[d].pnl < 0).length;
    const avgDaily = days.length ? net / days.length : 0;

    return {
      totalTrades, wins, losses, be, winRate, totalProfit, totalLoss, net, balance,
      avgWin, avgLoss, profitFactor, largestWin, largestLoss,
      maxWinStreak, maxLossStreak, byDay, bestDay, worstDay, bestPnl, worstPnl,
      tradingDays: days.length, winDays, lossDays, avgDaily
    };
  }

  function filterTradesByRange(from, to) {
    return state.trades.filter(t => {
      if (from && t.date < from) return false;
      if (to && t.date > to) return false;
      return true;
    });
  }

  // ---------- Render Helpers ----------
  function renderStatCards(container, items) {
    container.innerHTML = items.map(i => `
      <div class="stat-card">
        <div class="stat-label">${i.label}</div>
        <div class="stat-value ${i.cls || 'neutral'}">${i.value}</div>
      </div>
    `).join('');
  }

  function destroyChart(key) {
    if (charts[key]) {
      charts[key].destroy();
      delete charts[key];
    }
  }

  function chartDefaults() {
    const isDark = document.body.classList.contains('dark');
    return {
      color: isDark ? '#94a3b8' : '#64748b',
      grid: isDark ? 'rgba(45,58,79,0.6)' : 'rgba(203,213,225,0.6)',
      font: { family: "'Inter', system-ui, sans-serif" }
    };
  }

  // ---------- Dashboard ----------
  function renderDashboard() {
    const s = getStats();
    const el = $('#dashboardStats');
    renderStatCards(el, [
      { label: 'Total Balance', value: formatMoney(s.balance), cls: s.net >= 0 ? 'positive' : 'negative' },
      { label: 'Net P&L', value: formatMoney(s.net, true), cls: s.net >= 0 ? 'positive' : 'negative' },
      { label: 'Total Profit', value: formatMoney(s.totalProfit), cls: 'positive' },
      { label: 'Total Loss', value: formatMoney(s.totalLoss), cls: 'negative' },
      { label: 'Total Trades', value: s.totalTrades },
      { label: 'Winning Trades', value: s.wins, cls: 'positive' },
      { label: 'Losing Trades', value: s.losses, cls: 'negative' },
      { label: 'Win Rate', value: s.winRate.toFixed(1) + '%' },
      { label: 'Avg Profit', value: formatMoney(s.avgWin), cls: 'positive' },
      { label: 'Avg Loss', value: formatMoney(s.avgLoss), cls: 'negative' }
    ]);

    // Recent trades
    const tbody = $('#recentTradesTable tbody');
    const recent = [...state.trades].sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))).slice(0, 8);
    if (!recent.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No trades yet</td></tr>';
    } else {
      tbody.innerHTML = recent.map(t => {
        const pnl = calcPnL(t);
        const res = getResult(pnl);
        return `<tr>
          <td>${formatDate(t.date)}</td>
          <td>${t.asset}</td>
          <td><span class="badge badge-${t.direction.toLowerCase()}">${t.direction}</span></td>
          <td class="${pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}">${formatMoney(pnl, true)}</td>
          <td><span class="badge badge-${res === 'Win' ? 'win' : res === 'Loss' ? 'loss' : 'be'}">${res}</span></td>
        </tr>`;
      }).join('');
    }

    renderEquityChart('equityChart', 'equity');
    renderDailyPnlChart('dailyPnlChart', 'dailyPnl');
  }

  function renderEquityChart(canvasId, key) {
    destroyChart(key);
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const s = getStats();
    const days = Object.keys(s.byDay).sort();
    let running = state.settings.startBalance;
    const labels = [];
    const data = [];
    if (days.length === 0) {
      labels.push('Start');
      data.push(running);
    } else {
      labels.push('Start');
      data.push(running);
      days.forEach(d => {
        running += s.byDay[d].pnl;
        labels.push(d.slice(5)); // MM-DD
        data.push(running);
      });
    }
    const opts = chartDefaults();
    charts[key] = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Equity',
          data,
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59,130,246,0.12)',
          fill: true,
          tension: 0.3,
          pointRadius: days.length > 30 ? 0 : 3
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: opts.color, maxTicksLimit: 10 }, grid: { color: opts.grid } },
          y: { ticks: { color: opts.color }, grid: { color: opts.grid } }
        }
      }
    });
  }

  function renderDailyPnlChart(canvasId, key) {
    destroyChart(key);
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const s = getStats();
    const days = Object.keys(s.byDay).sort().slice(-30);
    const labels = days.map(d => d.slice(5));
    const data = days.map(d => s.byDay[d].pnl);
    const colors = data.map(v => v >= 0 ? 'rgba(34,197,94,0.75)' : 'rgba(239,68,68,0.75)');
    const opts = chartDefaults();
    charts[key] = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [{ label: 'Daily P&L', data, backgroundColor: colors, borderRadius: 4 }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: opts.color, maxTicksLimit: 12 }, grid: { display: false } },
          y: { ticks: { color: opts.color }, grid: { color: opts.grid } }
        }
      }
    });
  }

  // ---------- Journal ----------
  function getFilteredTrades() {
    const q = ($('#tradeSearch')?.value || '').toLowerCase();
    const result = $('#filterResult')?.value || '';
    const dir = $('#filterDirection')?.value || '';
    const from = $('#filterDateFrom')?.value || '';
    const to = $('#filterDateTo')?.value || '';

    return state.trades.filter(t => {
      if (q) {
        const hay = [t.asset, t.strategy, t.notes, t.id, t.market].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (result) {
        const r = getResult(calcPnL(t));
        if (r !== result) return false;
      }
      if (dir && t.direction !== dir) return false;
      if (from && t.date < from) return false;
      if (to && t.date > to) return false;
      return true;
    }).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  }

  function renderJournal() {
    const trades = getFilteredTrades();
    const tbody = $('#tradesTable tbody');
    const empty = $('#tradesEmpty');

    if (!trades.length) {
      tbody.innerHTML = '';
      empty.style.display = 'block';
      return;
    }
    empty.style.display = 'none';
    tbody.innerHTML = trades.map(t => {
      const pnl = calcPnL(t);
      const res = getResult(pnl);
      return `<tr>
        <td>${t.id.slice(0, 8)}</td>
        <td>${formatDate(t.date)}${t.time ? ' ' + t.time : ''}</td>
        <td>${t.asset}</td>
        <td><span class="badge badge-${t.direction.toLowerCase()}">${t.direction}</span></td>
        <td>${parseFloat(t.entry).toFixed(5)}</td>
        <td>${parseFloat(t.exit).toFixed(5)}</td>
        <td>${t.size}</td>
        <td>${formatMoney(parseFloat(t.fees) || 0)}</td>
        <td class="${pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}">${formatMoney(pnl, true)}</td>
        <td><span class="badge badge-${res === 'Win' ? 'win' : res === 'Loss' ? 'loss' : 'be'}">${res}</span></td>
        <td>${t.strategy || '—'}</td>
        <td>
          <button class="btn btn-sm btn-secondary" data-edit="${t.id}" title="Edit"><i data-lucide="pencil"></i></button>
          <button class="btn btn-sm btn-danger" data-delete="${t.id}" title="Delete"><i data-lucide="trash-2"></i></button>
        </td>
      </tr>`;
    }).join('');
    lucide.createIcons();
  }

  // ---------- Daily Progress ----------
  function renderDaily() {
    const date = $('#dailyDatePicker').value || todayStr();
    $('#dailyDatePicker').value = date;
    const dayTrades = state.trades.filter(t => t.date === date).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const s = getStats(dayTrades);

    renderStatCards($('#dailyStats'), [
      { label: "Today's Trades", value: s.totalTrades },
      { label: 'Winning', value: s.wins, cls: 'positive' },
      { label: 'Losing', value: s.losses, cls: 'negative' },
      { label: 'Net P&L', value: formatMoney(s.net, true), cls: s.net >= 0 ? 'positive' : 'negative' },
      { label: 'Total Profit', value: formatMoney(s.totalProfit), cls: 'positive' },
      { label: 'Total Loss', value: formatMoney(s.totalLoss), cls: 'negative' },
      { label: 'Win Rate', value: s.winRate.toFixed(1) + '%' },
      { label: 'Goal Progress', value: state.goals.dailyProfit ? Math.min(100, Math.max(0, (s.net / state.goals.dailyProfit) * 100)).toFixed(0) + '%' : '—' }
    ]);

    const timeline = $('#dailyTimeline');
    const empty = $('#dailyEmpty');
    if (!dayTrades.length) {
      timeline.innerHTML = '';
      empty.style.display = 'block';
    } else {
      empty.style.display = 'none';
      timeline.innerHTML = dayTrades.map(t => {
        const pnl = calcPnL(t);
        const res = getResult(pnl);
        return `<div class="timeline-item ${res === 'Win' ? 'win' : res === 'Loss' ? 'loss' : 'be'}">
          <div class="timeline-time">${t.time || '—'}</div>
          <div class="timeline-content">
            <strong>${t.asset} · ${t.direction}</strong>
            <span class="${pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}">${formatMoney(pnl, true)}</span>
            ${t.strategy ? ' · ' + t.strategy : ''}
            ${t.notes ? `<div style="font-size:0.85rem;color:var(--text-muted);margin-top:0.25rem;">${t.notes}</div>` : ''}
          </div>
        </div>`;
      }).join('');
    }
  }

  // ---------- P&L Page ----------
  function renderPnL() {
    const s = getStats();
    const now = new Date();
    const thisMonth = now.toISOString().slice(0, 7);
    const thisYear = now.getFullYear().toString();

    let weekly = 0, monthly = 0, yearly = 0;
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);
    const weekStr = weekAgo.toISOString().slice(0, 10);

    Object.entries(s.byDay).forEach(([d, v]) => {
      if (d >= weekStr) weekly += v.pnl;
      if (d.startsWith(thisMonth)) monthly += v.pnl;
      if (d.startsWith(thisYear)) yearly += v.pnl;
    });

    renderStatCards($('#pnlStats'), [
      { label: 'Total Profit', value: formatMoney(s.totalProfit), cls: 'positive' },
      { label: 'Total Loss', value: formatMoney(s.totalLoss), cls: 'negative' },
      { label: 'Net P&L', value: formatMoney(s.net, true), cls: s.net >= 0 ? 'positive' : 'negative' },
      { label: 'Profit Factor', value: s.profitFactor === Infinity ? '∞' : s.profitFactor.toFixed(2) },
      { label: 'Weekly P&L', value: formatMoney(weekly, true), cls: weekly >= 0 ? 'positive' : 'negative' },
      { label: 'Monthly P&L', value: formatMoney(monthly, true), cls: monthly >= 0 ? 'positive' : 'negative' },
      { label: 'Yearly P&L', value: formatMoney(yearly, true), cls: yearly >= 0 ? 'positive' : 'negative' },
      { label: 'Best Day', value: s.bestDay ? formatMoney(s.bestPnl, true) + ' (' + formatDate(s.bestDay) + ')' : '—', cls: 'positive' },
      { label: 'Worst Day', value: s.worstDay ? formatMoney(s.worstPnl, true) + ' (' + formatDate(s.worstDay) + ')' : '—', cls: 'negative' },
      { label: 'Avg Daily P&L', value: formatMoney(s.avgDaily, true), cls: s.avgDaily >= 0 ? 'positive' : 'negative' }
    ]);

    // Monthly comparison chart
    destroyChart('monthlyPnl');
    const canvas = document.getElementById('monthlyPnlChart');
    if (canvas) {
      const months = {};
      Object.entries(s.byDay).forEach(([d, v]) => {
        const m = d.slice(0, 7);
        months[m] = (months[m] || 0) + v.pnl;
      });
      const labels = Object.keys(months).sort().slice(-12);
      const data = labels.map(m => months[m]);
      const colors = data.map(v => v >= 0 ? 'rgba(34,197,94,0.75)' : 'rgba(239,68,68,0.75)');
      const opts = chartDefaults();
      charts.monthlyPnl = new Chart(canvas, {
        type: 'bar',
        data: { labels, datasets: [{ label: 'Monthly P&L', data, backgroundColor: colors, borderRadius: 4 }] },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: opts.color }, grid: { display: false } },
            y: { ticks: { color: opts.color }, grid: { color: opts.grid } }
          }
        }
      });
    }

    // Overview (reuse equity style)
    renderEquityChart('pnlOverviewChart', 'pnlOverview');
  }

  // ---------- Calendar ----------
  function renderCalendar() {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    $('#calendarMonthLabel').textContent = calendarDate.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

    const first = new Date(year, month, 1);
    const startDay = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const s = getStats();
    const grid = $('#calendarGrid');

    const headers = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let html = headers.map(h => `<div class="cal-day-header">${h}</div>`).join('');

    // Previous month fillers
    const prevDays = new Date(year, month, 0).getDate();
    for (let i = startDay - 1; i >= 0; i--) {
      html += `<div class="cal-day other-month"><span class="cal-day-num">${prevDays - i}</span></div>`;
    }

    const today = todayStr();
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayData = s.byDay[dateStr];
      let cls = 'cal-day';
      if (dateStr === today) cls += ' today';
      if (dayData) {
        cls += dayData.pnl > 0 ? ' profit' : dayData.pnl < 0 ? ' loss' : '';
      }
      const pnlHtml = dayData
        ? `<span class="cal-day-pnl ${dayData.pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}">${formatMoney(dayData.pnl, true)}</span>
           <span class="cal-day-count">${dayData.trades} trade${dayData.trades > 1 ? 's' : ''}</span>`
        : '';
      html += `<div class="${cls}" data-date="${dateStr}">
        <span class="cal-day-num">${d}</span>
        ${pnlHtml}
      </div>`;
    }

    // Next month fillers
    const totalCells = startDay + daysInMonth;
    const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
    for (let i = 1; i <= remaining; i++) {
      html += `<div class="cal-day other-month"><span class="cal-day-num">${i}</span></div>`;
    }

    grid.innerHTML = html;

    // Click handlers
    $$('.cal-day[data-date]', grid).forEach(el => {
      el.addEventListener('click', () => showDayDetail(el.dataset.date));
    });
  }

  function showDayDetail(dateStr) {
    const dayTrades = state.trades.filter(t => t.date === dateStr).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    const s = getStats(dayTrades);
    const panel = $('#calendarDayDetail');
    panel.style.display = 'block';
    $('#calendarDayTitle').textContent = formatDate(dateStr);

    $('#calendarDayStats').innerHTML = `
      <div class="stat-item"><span>Trades</span><strong>${s.totalTrades}</strong></div>
      <div class="stat-item"><span>Net P&L</span><strong class="${s.net >= 0 ? 'pnl-positive' : 'pnl-negative'}">${formatMoney(s.net, true)}</strong></div>
      <div class="stat-item"><span>Wins</span><strong class="pnl-positive">${s.wins}</strong></div>
      <div class="stat-item"><span>Losses</span><strong class="pnl-negative">${s.losses}</strong></div>
    `;

    const tbody = $('#calendarDayTrades tbody');
    if (!dayTrades.length) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No trades</td></tr>';
    } else {
      tbody.innerHTML = dayTrades.map(t => {
        const pnl = calcPnL(t);
        const res = getResult(pnl);
        return `<tr>
          <td>${t.time || '—'}</td>
          <td>${t.asset}</td>
          <td><span class="badge badge-${t.direction.toLowerCase()}">${t.direction}</span></td>
          <td class="${pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}">${formatMoney(pnl, true)}</td>
          <td><span class="badge badge-${res === 'Win' ? 'win' : res === 'Loss' ? 'loss' : 'be'}">${res}</span></td>
        </tr>`;
      }).join('');
    }
  }

  // ---------- Analytics ----------
  function renderAnalytics() {
    const from = $('#analyticsFrom')?.value || '';
    const to = $('#analyticsTo')?.value || '';
    const trades = filterTradesByRange(from, to);
    const s = getStats(trades);

    const rr = s.avgLoss > 0 ? (s.avgWin / s.avgLoss) : 0;

    renderStatCards($('#analyticsStats'), [
      { label: 'Win Rate', value: s.winRate.toFixed(1) + '%' },
      { label: 'Loss Rate', value: (100 - s.winRate).toFixed(1) + '%' },
      { label: 'Profit Factor', value: s.profitFactor === Infinity ? '∞' : s.profitFactor.toFixed(2) },
      { label: 'Risk : Reward', value: '1 : ' + rr.toFixed(2) },
      { label: 'Avg Win', value: formatMoney(s.avgWin), cls: 'positive' },
      { label: 'Avg Loss', value: formatMoney(s.avgLoss), cls: 'negative' },
      { label: 'Largest Win', value: formatMoney(s.largestWin), cls: 'positive' },
      { label: 'Largest Loss', value: formatMoney(s.largestLoss), cls: 'negative' },
      { label: 'Trading Days', value: s.tradingDays },
      { label: 'Winning Days', value: s.winDays, cls: 'positive' },
      { label: 'Losing Days', value: s.lossDays, cls: 'negative' },
      { label: 'Max Win Streak', value: s.maxWinStreak },
      { label: 'Max Loss Streak', value: s.maxLossStreak }
    ]);

    // Equity
    destroyChart('aEquity');
    const eqCanvas = document.getElementById('analyticsEquityChart');
    if (eqCanvas) {
      const days = Object.keys(s.byDay).sort();
      let running = state.settings.startBalance;
      const labels = ['Start'], data = [running];
      days.forEach(d => { running += s.byDay[d].pnl; labels.push(d.slice(5)); data.push(running); });
      const opts = chartDefaults();
      charts.aEquity = new Chart(eqCanvas, {
        type: 'line',
        data: { labels, datasets: [{ data, borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,0.1)', fill: true, tension: 0.3, pointRadius: 0 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
          scales: { x: { ticks: { color: opts.color, maxTicksLimit: 10 }, grid: { color: opts.grid } }, y: { ticks: { color: opts.color }, grid: { color: opts.grid } } } }
      });
    }

    // Win vs Loss pie
    destroyChart('winLoss');
    const wlCanvas = document.getElementById('winLossChart');
    if (wlCanvas) {
      charts.winLoss = new Chart(wlCanvas, {
        type: 'doughnut',
        data: {
          labels: ['Wins', 'Losses', 'Breakeven'],
          datasets: [{ data: [s.wins, s.losses, s.be], backgroundColor: ['#22c55e', '#ef4444', '#eab308'], borderWidth: 0 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: chartDefaults().color } } } }
      });
    }

    // Day of week
    destroyChart('dow');
    const dowCanvas = document.getElementById('dowChart');
    if (dowCanvas) {
      const dow = [0, 0, 0, 0, 0, 0, 0];
      trades.forEach(t => {
        const day = new Date(t.date + 'T00:00:00').getDay();
        dow[day] += calcPnL(t);
      });
      const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const colors = dow.map(v => v >= 0 ? 'rgba(34,197,94,0.75)' : 'rgba(239,68,68,0.75)');
      const opts = chartDefaults();
      charts.dow = new Chart(dowCanvas, {
        type: 'bar',
        data: { labels, datasets: [{ data: dow, backgroundColor: colors, borderRadius: 4 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
          scales: { x: { ticks: { color: opts.color }, grid: { display: false } }, y: { ticks: { color: opts.color }, grid: { color: opts.grid } } } }
      });
    }

    // Asset performance
    destroyChart('asset');
    const assetCanvas = document.getElementById('assetChart');
    if (assetCanvas) {
      const assets = {};
      trades.forEach(t => {
        assets[t.asset] = (assets[t.asset] || 0) + calcPnL(t);
      });
      const sorted = Object.entries(assets).sort((a, b) => b[1] - a[1]).slice(0, 10);
      const labels = sorted.map(x => x[0]);
      const data = sorted.map(x => x[1]);
      const colors = data.map(v => v >= 0 ? 'rgba(34,197,94,0.75)' : 'rgba(239,68,68,0.75)');
      const opts = chartDefaults();
      charts.asset = new Chart(assetCanvas, {
        type: 'bar',
        data: { labels, datasets: [{ data, backgroundColor: colors, borderRadius: 4 }] },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } },
          scales: { x: { ticks: { color: opts.color }, grid: { color: opts.grid } }, y: { ticks: { color: opts.color }, grid: { display: false } } } }
      });
    }
  }

  // ---------- Goals ----------
  function renderGoals() {
    const form = $('#goalsForm');
    if (form) {
      $('#goalDailyProfit').value = state.goals.dailyProfit || '';
      $('#goalWeeklyProfit').value = state.goals.weeklyProfit || '';
      $('#goalMonthlyProfit').value = state.goals.monthlyProfit || '';
      $('#goalMaxDailyLoss').value = state.goals.maxDailyLoss || '';
      $('#goalMonthlyTrades').value = state.goals.monthlyTrades || '';
      $('#goalMonthlyDays').value = state.goals.monthlyDays || '';
    }

    const s = getStats();
    const now = new Date();
    const thisMonth = now.toISOString().slice(0, 7);
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);
    const weekStr = weekAgo.toISOString().slice(0, 10);
    const today = todayStr();

    let dailyNet = s.byDay[today]?.pnl || 0;
    let weeklyNet = 0, monthlyNet = 0, monthlyTrades = 0, monthlyDays = 0;
    Object.entries(s.byDay).forEach(([d, v]) => {
      if (d >= weekStr) weeklyNet += v.pnl;
      if (d.startsWith(thisMonth)) {
        monthlyNet += v.pnl;
        monthlyTrades += v.trades;
        monthlyDays++;
      }
    });

    const items = [
      { label: 'Daily Profit Target', current: dailyNet, target: state.goals.dailyProfit, higherBetter: true },
      { label: 'Weekly Profit Target', current: weeklyNet, target: state.goals.weeklyProfit, higherBetter: true },
      { label: 'Monthly Profit Target', current: monthlyNet, target: state.goals.monthlyProfit, higherBetter: true },
      { label: 'Max Daily Loss', current: Math.abs(Math.min(0, dailyNet)), target: state.goals.maxDailyLoss, higherBetter: false },
      { label: 'Monthly Trades', current: monthlyTrades, target: state.goals.monthlyTrades, higherBetter: true },
      { label: 'Monthly Trading Days', current: monthlyDays, target: state.goals.monthlyDays, higherBetter: true }
    ];

    const container = $('#goalsProgress');
    container.innerHTML = items.map(i => {
      const target = i.target || 0;
      let pct = target > 0 ? (i.current / target) * 100 : 0;
      if (!i.higherBetter) pct = target > 0 ? Math.min(100, (i.current / target) * 100) : 0;
      pct = Math.max(0, Math.min(150, pct));
      let fillCls = 'good';
      if (!i.higherBetter) {
        fillCls = pct > 80 ? 'bad' : pct > 50 ? 'warn' : 'good';
      } else {
        fillCls = pct >= 100 ? 'good' : pct >= 50 ? 'warn' : '';
      }
      const displayCurrent = typeof i.current === 'number' && i.label.includes('Profit') || i.label.includes('Loss')
        ? formatMoney(i.current, true) : i.current;
      const displayTarget = typeof i.target === 'number' && (i.label.includes('Profit') || i.label.includes('Loss'))
        ? formatMoney(i.target) : i.target;

      return `<div class="stat-card">
        <div class="stat-label">${i.label}</div>
        <div class="stat-value ${i.higherBetter && i.current >= 0 ? 'positive' : (!i.higherBetter ? '' : 'negative')}">${displayCurrent}</div>
        <div class="progress-bar-wrap">
          <div class="progress-bar"><div class="progress-fill ${fillCls}" style="width:${Math.min(100, pct)}%"></div></div>
          <div class="progress-label"><span>${pct.toFixed(0)}%</span><span>Target: ${displayTarget || '—'}</span></div>
        </div>
      </div>`;
    }).join('');
  }

  // ---------- Settings ----------
  function renderSettings() {
    $('#settingAccountName').value = state.settings.accountName;
    $('#settingStartBalance').value = state.settings.startBalance;
    $('#settingCurrency').value = state.settings.currency;
    $('#settingTheme').value = state.settings.theme;
  }

  function applyTheme() {
    document.body.classList.remove('dark', 'light');
    document.body.classList.add(state.settings.theme);
    const icon = $('#themeToggle i');
    if (icon) {
      icon.setAttribute('data-lucide', state.settings.theme === 'dark' ? 'moon' : 'sun');
      lucide.createIcons();
    }
  }

  function updateSidebar() {
    $('#sidebarAccountName').textContent = state.settings.accountName;
    const s = getStats();
    const bal = $('#sidebarBalance');
    bal.textContent = formatMoney(s.balance);
    bal.className = 'account-balance ' + (s.net >= 0 ? 'positive' : 'negative');
  }

  // ---------- Navigation ----------
  function showSection(name) {
    $$('.section').forEach(s => s.classList.remove('active'));
    $$('.nav-item').forEach(n => n.classList.remove('active'));
    const section = document.getElementById(name);
    if (section) section.classList.add('active');
    const nav = $(`.nav-item[data-section="${name}"]`);
    if (nav) nav.classList.add('active');

    const titles = {
      dashboard: 'Dashboard', journal: 'Trade Journal', daily: 'Daily Progress',
      pnl: 'Profit & Loss', calendar: 'Trading Calendar', analytics: 'Analytics',
      goals: 'Trading Goals', settings: 'Settings'
    };
    $('#pageTitle').textContent = titles[name] || 'T-TRACKER';

    // Close mobile sidebar
    $('#sidebar').classList.remove('open');
    const overlay = $('.sidebar-overlay');
    if (overlay) overlay.classList.remove('show');

    // Render section
    refreshSection(name);
  }

  function refreshSection(name) {
    switch (name) {
      case 'dashboard': renderDashboard(); break;
      case 'journal': renderJournal(); break;
      case 'daily': renderDaily(); break;
      case 'pnl': renderPnL(); break;
      case 'calendar': renderCalendar(); break;
      case 'analytics': renderAnalytics(); break;
      case 'goals': renderGoals(); break;
      case 'settings': renderSettings(); break;
    }
    updateSidebar();
    lucide.createIcons();
  }

  function refreshAll() {
    const active = $('.section.active');
    if (active) refreshSection(active.id);
    else refreshSection('dashboard');
  }

  // ---------- Trade CRUD ----------
  function openTradeModal(trade = null) {
    const form = $('#tradeForm');
    form.reset();
    $('#tradeId').value = '';
    $('#tradeModalTitle').textContent = trade ? 'Edit Trade' : 'Add Trade';
    if (trade) {
      $('#tradeId').value = trade.id;
      $('#tradeDate').value = trade.date;
      $('#tradeTime').value = trade.time || '';
      $('#tradeAsset').value = trade.asset;
      $('#tradeMarket').value = trade.market || 'Forex';
      $('#tradeDirection').value = trade.direction;
      $('#tradeEntry').value = trade.entry;
      $('#tradeExit').value = trade.exit;
      $('#tradeSize').value = trade.size;
      $('#tradeFees').value = trade.fees || 0;
      $('#tradeManualPnl').value = trade.manualPnl != null ? trade.manualPnl : '';
      $('#tradeStrategy').value = trade.strategy || '';
      $('#tradeNotes').value = trade.notes || '';
    } else {
      $('#tradeDate').value = todayStr();
      const now = new Date();
      $('#tradeTime').value = now.toTimeString().slice(0, 5);
    }
    openModal('#tradeModal');
  }

  function saveTrade(e) {
    e.preventDefault();
    const id = $('#tradeId').value;
    const trade = {
      id: id || uid(),
      date: $('#tradeDate').value,
      time: $('#tradeTime').value,
      asset: $('#tradeAsset').value.trim(),
      market: $('#tradeMarket').value,
      direction: $('#tradeDirection').value,
      entry: parseFloat($('#tradeEntry').value),
      exit: parseFloat($('#tradeExit').value),
      size: parseFloat($('#tradeSize').value),
      fees: parseFloat($('#tradeFees').value) || 0,
      manualPnl: $('#tradeManualPnl').value !== '' ? parseFloat($('#tradeManualPnl').value) : null,
      strategy: $('#tradeStrategy').value.trim(),
      notes: $('#tradeNotes').value.trim()
    };

    if (!trade.asset || isNaN(trade.entry) || isNaN(trade.exit) || isNaN(trade.size) || trade.size <= 0) {
      showToast('Please fill required fields correctly.', 'error');
      return;
    }

    if (id) {
      const idx = state.trades.findIndex(t => t.id === id);
      if (idx !== -1) state.trades[idx] = trade;
    } else {
      state.trades.push(trade);
    }
    save();
    closeModal('#tradeModal');
    showToast(id ? 'Trade updated' : 'Trade added', 'success');
    refreshAll();
  }

  function deleteTrade(id) {
    confirmDialog('Delete Trade', 'Are you sure you want to delete this trade? This cannot be undone.', () => {
      state.trades = state.trades.filter(t => t.id !== id);
      save();
      showToast('Trade deleted', 'success');
      refreshAll();
    });
  }

  // ---------- Import / Export ----------
  function exportCSV() {
    const headers = ['ID', 'Date', 'Time', 'Asset', 'Market', 'Direction', 'Entry', 'Exit', 'Size', 'Fees', 'ManualPnL', 'Strategy', 'Notes', 'NetPnL', 'Result'];
    const rows = state.trades.map(t => {
      const pnl = calcPnL(t);
      return [t.id, t.date, t.time || '', t.asset, t.market, t.direction, t.entry, t.exit, t.size, t.fees, t.manualPnl ?? '', t.strategy || '', (t.notes || '').replace(/"/g, '""'), pnl, getResult(pnl)];
    });
    const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${c}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ttracker-trades-${todayStr()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('CSV exported', 'success');
  }

  function importCSV(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target.result;
        const lines = text.split(/\r?\n/).filter(l => l.trim());
        if (lines.length < 2) throw new Error('Empty file');
        const header = lines[0].toLowerCase();
        let added = 0;
        for (let i = 1; i < lines.length; i++) {
          const cols = parseCSVLine(lines[i]);
          if (cols.length < 8) continue;
          // Flexible mapping
          const trade = {
            id: uid(),
            date: cols[1] || todayStr(),
            time: cols[2] || '',
            asset: cols[3] || 'UNKNOWN',
            market: cols[4] || 'Other',
            direction: (cols[5] || 'Long').includes('Short') || (cols[5] || '').includes('Sell') ? 'Short' : 'Long',
            entry: parseFloat(cols[6]) || 0,
            exit: parseFloat(cols[7]) || 0,
            size: parseFloat(cols[8]) || 1,
            fees: parseFloat(cols[9]) || 0,
            manualPnl: cols[10] !== '' && cols[10] != null ? parseFloat(cols[10]) : null,
            strategy: cols[11] || '',
            notes: cols[12] || ''
          };
          if (trade.asset && !isNaN(trade.entry)) {
            state.trades.push(trade);
            added++;
          }
        }
        save();
        showToast(`Imported ${added} trades`, 'success');
        refreshAll();
      } catch (err) {
        showToast('Import failed: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  function parseCSVLine(line) {
    const result = [];
    let cur = '', inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (c === ',' && !inQuotes) {
        result.push(cur);
        cur = '';
      } else {
        cur += c;
      }
    }
    result.push(cur);
    return result;
  }

  function backupData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ttracker-backup-${todayStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup downloaded', 'success');
  }

  function restoreData(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        if (!data.trades || !Array.isArray(data.trades)) throw new Error('Invalid backup');
        confirmDialog('Restore Data', 'This will replace all current data. Continue?', () => {
          state = data;
          if (!state.settings) state.settings = { accountName: 'My Trading Account', startBalance: 10000, currency: 'USD', theme: 'dark' };
          if (!state.goals) state.goals = { dailyProfit: 100, weeklyProfit: 500, monthlyProfit: 2000, maxDailyLoss: 200, monthlyTrades: 40, monthlyDays: 15 };
          save();
          applyTheme();
          showToast('Data restored', 'success');
          refreshAll();
        });
      } catch (err) {
        showToast('Restore failed: ' + err.message, 'error');
      }
    };
    reader.readAsText(file);
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    // Navigation
    $$('.nav-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        showSection(item.dataset.section);
      });
    });

    $$('[data-section]').forEach(el => {
      if (el.classList.contains('nav-item')) return;
      el.addEventListener('click', (e) => {
        e.preventDefault();
        showSection(el.dataset.section);
      });
    });

    // Mobile menu
    const overlay = document.createElement('div');
    overlay.className = 'sidebar-overlay';
    document.body.appendChild(overlay);
    $('#mobileMenuBtn').addEventListener('click', () => {
      $('#sidebar').classList.add('open');
      overlay.classList.add('show');
    });
    overlay.addEventListener('click', () => {
      $('#sidebar').classList.remove('open');
      overlay.classList.remove('show');
    });

    // Theme
    $('#themeToggle').addEventListener('click', () => {
      state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
      save();
      applyTheme();
      refreshAll();
    });

    // Quick add / Add trade
    $('#quickAddTradeBtn').addEventListener('click', () => openTradeModal());
    $('#addTradeBtn')?.addEventListener('click', () => openTradeModal());
    $('#emptyAddTradeBtn')?.addEventListener('click', () => openTradeModal());

    // Trade form
    $('#tradeForm').addEventListener('submit', saveTrade);
    $$('.modal-close').forEach(btn => {
      btn.addEventListener('click', () => {
        closeModal('#tradeModal');
        closeModal('#confirmModal');
      });
    });
    $$('.modal-backdrop').forEach(b => {
      b.addEventListener('click', () => {
        closeModal('#tradeModal');
        closeModal('#confirmModal');
      });
    });

    $('#confirmActionBtn').addEventListener('click', () => {
      closeModal('#confirmModal');
      if (confirmCallback) confirmCallback();
      confirmCallback = null;
    });

    // Journal actions (delegated)
    $('#tradesTable').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit]');
      const delBtn = e.target.closest('[data-delete]');
      if (editBtn) {
        const trade = state.trades.find(t => t.id === editBtn.dataset.edit);
        if (trade) openTradeModal(trade);
      }
      if (delBtn) deleteTrade(delBtn.dataset.delete);
    });

    // Filters
    ['tradeSearch', 'filterResult', 'filterDirection', 'filterDateFrom', 'filterDateTo'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('input', () => renderJournal());
      if (el) el.addEventListener('change', () => renderJournal());
    });
    $('#clearFiltersBtn')?.addEventListener('click', () => {
      $('#tradeSearch').value = '';
      $('#filterResult').value = '';
      $('#filterDirection').value = '';
      $('#filterDateFrom').value = '';
      $('#filterDateTo').value = '';
      renderJournal();
    });

    // Daily
    $('#dailyDatePicker')?.addEventListener('change', renderDaily);
    $('#dailyTodayBtn')?.addEventListener('click', () => {
      $('#dailyDatePicker').value = todayStr();
      renderDaily();
    });

    // Calendar
    $('#prevMonthBtn')?.addEventListener('click', () => {
      calendarDate.setMonth(calendarDate.getMonth() - 1);
      renderCalendar();
    });
    $('#nextMonthBtn')?.addEventListener('click', () => {
      calendarDate.setMonth(calendarDate.getMonth() + 1);
      renderCalendar();
    });
    $('#closeDayDetail')?.addEventListener('click', () => {
      $('#calendarDayDetail').style.display = 'none';
    });

    // Analytics range
    $('#analyticsApplyBtn')?.addEventListener('click', renderAnalytics);
    $('#analyticsResetBtn')?.addEventListener('click', () => {
      $('#analyticsFrom').value = '';
      $('#analyticsTo').value = '';
      renderAnalytics();
    });

    // Goals
    $('#goalsForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      state.goals = {
        dailyProfit: parseFloat($('#goalDailyProfit').value) || 0,
        weeklyProfit: parseFloat($('#goalWeeklyProfit').value) || 0,
        monthlyProfit: parseFloat($('#goalMonthlyProfit').value) || 0,
        maxDailyLoss: parseFloat($('#goalMaxDailyLoss').value) || 0,
        monthlyTrades: parseInt($('#goalMonthlyTrades').value) || 0,
        monthlyDays: parseInt($('#goalMonthlyDays').value) || 0
      };
      save();
      showToast('Goals saved', 'success');
      renderGoals();
    });

    // Settings
    $('#settingsForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      state.settings.accountName = $('#settingAccountName').value.trim() || 'My Trading Account';
      state.settings.startBalance = parseFloat($('#settingStartBalance').value) || 0;
      state.settings.currency = $('#settingCurrency').value;
      state.settings.theme = $('#settingTheme').value;
      save();
      applyTheme();
      showToast('Settings saved', 'success');
      refreshAll();
    });

    // Data management
    $('#exportCsvBtn')?.addEventListener('click', exportCSV);
    $('#importCsvInput')?.addEventListener('change', (e) => {
      if (e.target.files[0]) importCSV(e.target.files[0]);
      e.target.value = '';
    });
    $('#backupBtn')?.addEventListener('click', backupData);
    $('#restoreInput')?.addEventListener('change', (e) => {
      if (e.target.files[0]) restoreData(e.target.files[0]);
      e.target.value = '';
    });
    $('#resetDataBtn')?.addEventListener('click', () => {
      confirmDialog('Reset All Data', 'This will permanently delete all trades, goals, and settings. Are you sure?', () => {
        localStorage.removeItem(STORAGE_KEY);
        state = {
          settings: { accountName: 'My Trading Account', startBalance: 10000, currency: 'USD', theme: 'dark' },
          goals: { dailyProfit: 100, weeklyProfit: 500, monthlyProfit: 2000, maxDailyLoss: 200, monthlyTrades: 40, monthlyDays: 15 },
          trades: []
        };
        save();
        applyTheme();
        showToast('All data reset', 'success');
        showSection('dashboard');
      });
    });
  }

  // ---------- Init ----------
  function init() {
    load();
    applyTheme();
    bindEvents();
    $('#dailyDatePicker').value = todayStr();
    showSection('dashboard');
    lucide.createIcons();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
