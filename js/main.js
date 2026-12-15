'use strict';

/* --------------------------------------------------------------------------
   Konfigurasi
   -------------------------------------------------------------------------- */

// Baris "Indonesia" di data BPS = pemegang paspor Indonesia yang tinggal di
// luar negeri. Secara bawaan dikeluarkan dari seluruh perhitungan.
const EXCLUDE_INDONESIA = true;

const DATA_URL = 'data/wisman_2020_2026.csv';
const DEFAULT_YEAR = 2025;
const MAX_COMPARE = 2;
const ALL = 'Semua';
const KAWASAN = ['ASEAN', 'Asia (non-ASEAN)', 'Timur Tengah', 'Eropa', 'Amerika', 'Oseania', 'Afrika'];

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
  'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const QUARTERS = [[1, 2, 3], [4, 5, 6], [7, 8, 9], [10, 11, 12]];

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", Inter, Arial, sans-serif';
const COLOR = {
  text: '#1d1d1f',
  text2: '#6e6e73',
  grid: 'rgba(20, 30, 50, 0.07)',
  accent: '#e65d8a',
  other: '#cfd4dd'
};
// Gradien hangat yang cerah tapi sedikit dilembutkan, untuk data utama
// (pembanding memakai warna sejuk).
const WARM = ['#f7ba62', '#f28470', '#e65d8a', '#d0406a'];
// Palet proporsi: dari hangat (slice terbesar) ke sejuk (slice terkecil).
const PALETTE = ['#e65d8a', '#f28470', '#f6b85c', '#52bcca', '#5e8fd0', '#8073da', '#b06cc8'];
const COMPARE_COLORS = ['#52bcca', '#8073da'];
// Warna tahun: sejuk di masa pandemi, bergeser ke hangat di masa pemulihan.
const YEAR_COLORS = ['#ade0e4', '#52bcca', '#5e8fd0', '#8073da', '#b06cc8', '#e65d8a', '#f28470'];

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* --------------------------------------------------------------------------
   State
   -------------------------------------------------------------------------- */

const state = {
  rows: [],
  years: [],
  monthsByYear: new Map(), // tahun -> array bulan yang ada datanya
  tahun: DEFAULT_YEAR,
  kawasan: ALL,
  compare: [],
  charts: {},
  quarterKawasan: null
};

const $ = (id) => document.getElementById(id);

/* --------------------------------------------------------------------------
   Format angka (Bahasa Indonesia)
   -------------------------------------------------------------------------- */

const nfInt = new Intl.NumberFormat('id-ID');
const nfPct = new Intl.NumberFormat('id-ID', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nfPctSigned = new Intl.NumberFormat('id-ID', {
  style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero'
});

function decimal(value, min, max) {
  return new Intl.NumberFormat('id-ID', { minimumFractionDigits: min, maximumFractionDigits: max }).format(value);
}

/** Angka lengkap dengan titik ribuan: 15.386.646 */
function formatNumber(value) {
  return nfInt.format(Math.round(value));
}

/** Format singkat untuk KPI: "15,39 juta", "412,9 ribu" */
function formatShort(value) {
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${decimal(value / 1e6, 2, 2)} juta`;
  if (abs >= 1e3) return `${decimal(value / 1e3, 0, 1)} ribu`;
  return formatNumber(value);
}

/** Format ringkas untuk axis/label chart: "1,5 jt", "500 rb" */
function formatAxis(value, digits = 1) {
  const abs = Math.abs(value);
  if (abs >= 1e6) return `${decimal(value / 1e6, 0, digits)} jt`;
  if (abs >= 1e3) return `${decimal(value / 1e3, 0, 0)} rb`;
  return formatNumber(value);
}

function formatPercent(ratio, signed = false) {
  return (signed ? nfPctSigned : nfPct).format(ratio);
}

/* --------------------------------------------------------------------------
   Helper data
   -------------------------------------------------------------------------- */

const isResidual = (negara) => /^lain-lain/i.test(negara);
const sum = (rows) => rows.reduce((acc, r) => acc + r.jumlah, 0);

function monthsOf(tahun) {
  return state.monthsByYear.get(tahun) || [];
}

function isPartialYear(tahun) {
  return monthsOf(tahun).length < 12;
}

/** Rentang bulan singkat, misal "Jan–Okt" */
function monthRange(tahun) {
  const m = monthsOf(tahun);
  return m.length ? `${MONTHS_SHORT[m[0] - 1]}–${MONTHS_SHORT[m[m.length - 1] - 1]}` : '';
}

/** Label tahun, misal "2026 (Jan–Okt)" untuk tahun yang belum lengkap */
function yearLabel(tahun) {
  return isPartialYear(tahun) ? `${tahun} (${monthRange(tahun)})` : String(tahun);
}

function kawasanPhrase(kawasan) {
  return kawasan === ALL ? '' : ` dari kawasan ${kawasan}`;
}

/** Total per bulan (indeks 0–11). Bulan tanpa data bernilai null. */
function monthlyTotals(rows, tahun) {
  const totals = new Array(12).fill(null);
  monthsOf(tahun).forEach((m) => { totals[m - 1] = 0; });
  rows.forEach((r) => { totals[r.bulan - 1] = (totals[r.bulan - 1] || 0) + r.jumlah; });
  return totals;
}

/** Negara diurutkan dari kunjungan terbesar (tanpa baris "Lain-lain"). */
function rankCountries(rows) {
  const map = new Map();
  rows.forEach((r) => {
    if (isResidual(r.negara)) return;
    map.set(r.negara, (map.get(r.negara) || 0) + r.jumlah);
  });
  return [...map.entries()]
    .map(([negara, value]) => ({ negara, value }))
    .sort((a, b) => b.value - a.value);
}

/* --------------------------------------------------------------------------
   loadData
   -------------------------------------------------------------------------- */

function loadData(url) {
  return new Promise((resolve, reject) => {
    Papa.parse(url, {
      download: true,
      header: true,
      dynamicTyping: true,
      skipEmptyLines: true,
      complete(result) {
        const rows = (result.data || [])
          .map((r) => ({
            tahun: Number(r.tahun),
            bulan: Number(r.bulan),
            negara: String(r.negara || '').trim(),
            kawasan: String(r.kawasan || '').trim(),
            jumlah: Number(r.jumlah_kunjungan) || 0
          }))
          .filter((r) => r.tahun && r.bulan >= 1 && r.bulan <= 12 && r.negara)
          .filter((r) => !(EXCLUDE_INDONESIA && r.negara === 'Indonesia'));

        if (!rows.length) {
          reject(new Error('file CSV kosong atau formatnya tidak dikenali'));
          return;
        }
        resolve(rows);
      },
      error(err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}

function indexData(rows) {
  state.rows = rows;
  const months = new Map();
  rows.forEach((r) => {
    if (!months.has(r.tahun)) months.set(r.tahun, new Set());
    months.get(r.tahun).add(r.bulan);
  });
  state.years = [...months.keys()].sort((a, b) => a - b);
  state.years.forEach((y) => state.monthsByYear.set(y, [...months.get(y)].sort((a, b) => a - b)));
  if (!state.monthsByYear.has(state.tahun)) state.tahun = state.years[state.years.length - 1];
}

/* --------------------------------------------------------------------------
   filterData
   -------------------------------------------------------------------------- */

/**
 * @param {object} f  { tahun?, kawasan?, months? (Set bulan) }
 */
function filterData(rows, f = {}) {
  return rows.filter((r) =>
    (f.tahun == null || r.tahun === f.tahun) &&
    (!f.kawasan || f.kawasan === ALL || r.kawasan === f.kawasan) &&
    (!f.months || f.months.has(r.bulan))
  );
}

/* --------------------------------------------------------------------------
   KPI
   -------------------------------------------------------------------------- */

function computeKPI(tahun, kawasan) {
  const months = monthsOf(tahun);
  const rows = filterData(state.rows, { tahun, kawasan });
  const total = sum(rows);
  const monthly = monthlyTotals(rows, tahun);

  const peakMonth = months.reduce((best, m) => (monthly[m - 1] > monthly[best - 1] ? m : best), months[0]);
  const top = rankCountries(rows)[0] || null;

  // Perubahan vs tahun sebelumnya pada periode bulan yang sama.
  const prevYear = tahun - 1;
  let change = null;
  if (state.monthsByYear.has(prevYear)) {
    const prevTotal = sum(filterData(state.rows, { tahun: prevYear, kawasan, months: new Set(months) }));
    if (prevTotal > 0) change = (total - prevTotal) / prevTotal;
  }

  return {
    tahun,
    kawasan,
    total,
    top,
    peak: { bulan: peakMonth, value: monthly[peakMonth - 1] || 0 },
    monthCount: months.length,
    average: months.length ? total / months.length : 0,
    change,
    prevYear,
    partial: months.length < 12
  };
}

const ARROW_UP = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1.5 9 6.5H1z" fill="currentColor"/></svg>';
const ARROW_DOWN = '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 8.5 1 3.5h8z" fill="currentColor"/></svg>';

function renderChange(el, kpi) {
  if (kpi.change == null) {
    el.hidden = true;
    return;
  }
  const up = kpi.change >= 0;
  const period = kpi.partial ? `${monthRange(kpi.tahun)} ${kpi.prevYear}` : kpi.prevYear;
  el.className = `kpi__change ${up ? 'is-up' : 'is-down'}`;
  el.innerHTML = `${up ? ARROW_UP : ARROW_DOWN}<span>${formatPercent(kpi.change, true)}</span>` +
    ` <span class="muted">dari ${period}</span>`;
  el.hidden = false;
}

function renderKPI(kpi) {
  $('kpi-total').textContent = formatShort(kpi.total);
  $('kpi-total-sub').textContent = `${formatNumber(kpi.total)} kunjungan`;
  renderChange($('kpi-total-change'), kpi);

  $('kpi-country').textContent = kpi.top ? kpi.top.negara : '–';
  $('kpi-country-sub').textContent = kpi.top ? `${formatShort(kpi.top.value)} kunjungan` : '';

  $('kpi-month').textContent = MONTHS[kpi.peak.bulan - 1];
  $('kpi-month-sub').textContent = `${formatShort(kpi.peak.value)} kunjungan`;

  $('kpi-avg').textContent = formatShort(kpi.average);
  $('kpi-avg-sub').textContent = `Rata-rata dari ${kpi.monthCount} bulan`;
  renderChange($('kpi-avg-change'), kpi);

  const scope = kpi.kawasan === ALL ? 'semua kawasan' : `kawasan ${kpi.kawasan}`;
  let desc = `Angka utama tahun ${yearLabel(kpi.tahun)} untuk ${scope}.`;
  if (kpi.partial && kpi.change != null) {
    desc += ` Perubahan dibandingkan periode ${monthRange(kpi.tahun)} ${kpi.prevYear}.`;
  }
  $('desc-kpi').textContent = desc;
}

/* --------------------------------------------------------------------------
   Pengaturan Chart.js
   -------------------------------------------------------------------------- */

function setupChartDefaults() {
  const d = Chart.defaults;
  d.font.family = FONT;
  d.font.size = 12;
  d.color = COLOR.text2;
  d.responsive = true;
  d.maintainAspectRatio = false;
  d.animation.duration = REDUCED_MOTION ? 0 : 600;
  d.animation.easing = 'easeOutQuart';

  const tt = d.plugins.tooltip;
  tt.backgroundColor = COLOR.text;
  tt.titleColor = '#ffffff';
  tt.bodyColor = 'rgba(255, 255, 255, 0.86)';
  tt.titleFont = { family: FONT, size: 13, weight: '600' };
  tt.bodyFont = { family: FONT, size: 12 };
  tt.padding = 12;
  tt.cornerRadius = 12;
  tt.caretSize = 6;
  tt.boxPadding = 6;
  tt.usePointStyle = true;
  tt.titleMarginBottom = 6;

  // Dataset bergradien menyimpan warna polos di `solid` agar legend dan
  // kotak warna tooltip tetap tampil jelas.
  const baseLabelColor = tt.callbacks.labelColor;
  tt.callbacks.labelColor = function labelColor(ctx) {
    const solid = ctx.dataset.solid;
    return solid ? { borderColor: solid, backgroundColor: solid } : baseLabelColor.call(this, ctx);
  };

  const lg = d.plugins.legend.labels;
  lg.usePointStyle = true;
  lg.pointStyle = 'circle';
  lg.boxWidth = 8;
  lg.boxHeight = 8;
  lg.padding = 18;
  lg.color = COLOR.text2;
  const baseGenerate = lg.generateLabels;
  lg.generateLabels = (chart) => baseGenerate(chart).map((item) => {
    const solid = chart.data.datasets[item.datasetIndex]?.solid;
    return solid ? { ...item, fillStyle: solid, strokeStyle: solid } : item;
  });
}

/** Ubah warna hex menjadi rgba dengan transparansi tertentu. */
function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * Gradien linear selebar/setinggi area chart. Mengembalikan null bila area
 * chart belum dihitung (render pertama), sehingga pemanggil memakai warna cadangan.
 */
function areaGradient(chart, stops, horizontal = false) {
  const area = chart.chartArea;
  if (!area) return null;
  const g = horizontal
    ? chart.ctx.createLinearGradient(area.left, 0, area.right, 0)
    : chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
  stops.forEach((color, i) => g.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), color));
  return g;
}

function valueScale(extra = {}) {
  return {
    beginAtZero: true,
    border: { display: false },
    grid: { color: COLOR.grid, lineWidth: 1, drawTicks: false },
    ticks: { padding: 10, maxTicksLimit: 6, callback: (v) => formatAxis(v) },
    ...extra
  };
}

function categoryScale(extra = {}) {
  return {
    border: { display: false },
    grid: { display: false },
    ticks: { padding: 8 },
    ...extra
  };
}

function tooltipLabel(ctx) {
  const v = ctx.parsed[ctx.chart.options.indexAxis === 'y' ? 'x' : 'y'];
  return ` ${ctx.dataset.label}: ${formatNumber(v)}`;
}

/* --------------------------------------------------------------------------
   Line chart: tren bulanan
   -------------------------------------------------------------------------- */

function lineDataset(tahun, kawasan, color, main) {
  const rows = filterData(state.rows, { tahun, kawasan });
  // Garis utama: stroke gradien hangat dan area berlapis pink-oranye.
  // Garis pembanding: warna sejuk dengan area tipis yang memudar ke bawah.
  const stroke = main ? (ctx) => areaGradient(ctx.chart, WARM, true) || color : color;
  const fillStops = main
    ? [rgba('#e65d8a', 0.28), rgba('#f28470', 0.13), rgba('#f7ba62', 0)]
    : [rgba(color, 0.14), rgba(color, 0)];
  return {
    label: yearLabel(tahun),
    data: monthlyTotals(rows, tahun),
    solid: color,
    borderColor: stroke,
    backgroundColor: (ctx) => areaGradient(ctx.chart, fillStops) || rgba(color, 0.1),
    pointBackgroundColor: color,
    pointBorderColor: '#ffffff',
    pointHoverBorderColor: '#ffffff',
    borderWidth: main ? 3 : 2,
    tension: 0.35,
    pointRadius: 0,
    pointHoverRadius: 5,
    pointHoverBorderWidth: 2,
    pointHitRadius: 12,
    fill: 'origin',
    spanGaps: false,
    order: main ? 0 : 1
  };
}

function renderLineChart() {
  const { tahun, kawasan } = state;
  const datasets = [
    lineDataset(tahun, kawasan, COLOR.accent, true),
    ...state.compare.map((y, i) => lineDataset(y, kawasan, COMPARE_COLORS[i], false))
  ];

  // Insight: bulan puncak pada tahun terpilih.
  const main = datasets[0].data;
  let peak = 0;
  main.forEach((v, i) => { if (v != null && v > (main[peak] ?? -1)) peak = i; });
  $('desc-tren').textContent =
    `Puncak kunjungan${kawasanPhrase(kawasan)} pada ${yearLabel(tahun)} terjadi di bulan ${MONTHS[peak]}, ` +
    `sebanyak ${formatShort(main[peak] || 0)} kunjungan.`;

  if (state.charts.line) {
    state.charts.line.data.datasets = datasets;
    state.charts.line.update();
    return;
  }

  state.charts.line = new Chart($('chart-line'), {
    type: 'line',
    data: { labels: MONTHS_SHORT, datasets },
    options: {
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 8 } },
      scales: {
        x: categoryScale(),
        y: valueScale()
      },
      plugins: {
        legend: { position: 'bottom', align: 'start' },
        tooltip: {
          callbacks: {
            title: (items) => MONTHS[items[0].dataIndex],
            label: tooltipLabel
          }
        }
      }
    }
  });
}

/* --------------------------------------------------------------------------
   Horizontal bar: Top 10 negara
   -------------------------------------------------------------------------- */

// Plugin kecil: tulis nilai di ujung setiap batang.
const barValuePlugin = {
  id: 'barValues',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    const data = chart.data.datasets[0].data;
    ctx.save();
    ctx.font = `500 12px ${FONT}`;
    ctx.fillStyle = COLOR.text2;
    ctx.textBaseline = 'middle';
    meta.data.forEach((bar, i) => {
      if (data[i] == null) return;
      ctx.fillText(formatAxis(data[i], 2), bar.x + 8, bar.y);
    });
    ctx.restore();
  }
};

// Batang ke-1 bergradien hangat, sisanya gradien sejuk transparan.
const TOP_REST_STOPS = [rgba('#93dad8', 0.55), rgba('#52bcca', 0.68), rgba('#5e8fd0', 0.82)];
function topBarColor(ctx) {
  const first = ctx.dataIndex === 0;
  return areaGradient(ctx.chart, first ? WARM : TOP_REST_STOPS, true) || (first ? COLOR.accent : '#52bcca');
}

function renderTopCountries() {
  const { tahun, kawasan } = state;
  const rows = filterData(state.rows, { tahun, kawasan });
  const total = sum(rows);
  const top = rankCountries(rows).slice(0, 10);

  const labels = top.map((d) => d.negara);
  const values = top.map((d) => d.value);

  if (top.length && total > 0) {
    const share10 = values.reduce((a, b) => a + b, 0) / total;
    $('desc-top').textContent =
      `${top[0].negara} menyumbang ${formatPercent(top[0].value / total)} kunjungan${kawasanPhrase(kawasan)} ` +
      `pada ${yearLabel(tahun)}; ${top.length} negara teratas mencakup ${formatPercent(share10)}.`;
  } else {
    $('desc-top').textContent = 'Tidak ada data untuk filter ini.';
  }

  if (state.charts.top) {
    const chart = state.charts.top;
    chart.data.labels = labels;
    chart.data.datasets[0].data = values;
    chart.data.datasets[0].label = yearLabel(tahun);
    chart.update();
    return;
  }

  state.charts.top = new Chart($('chart-top'), {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: yearLabel(tahun),
        data: values,
        backgroundColor: topBarColor,
        hoverBackgroundColor: topBarColor,
        borderRadius: 8,
        borderSkipped: false,
        barPercentage: 0.74,
        categoryPercentage: 0.92
      }]
    },
    plugins: [barValuePlugin],
    options: {
      indexAxis: 'y',
      layout: { padding: { right: 64 } },
      scales: {
        x: valueScale({ display: false, grid: { display: false } }),
        y: categoryScale({
          ticks: {
            color: COLOR.text,
            font: { size: 13 },
            padding: 10,
            // Persingkat nama negara yang panjang di layar sempit.
            callback(value) {
              const label = this.getLabelForValue(value);
              const max = this.chart.width < 480 ? 13 : 22;
              return label.length > max ? `${label.slice(0, max - 1).trimEnd()}…` : label;
            }
          }
        })
      },
      plugins: {
        legend: { display: false },
        tooltip: { displayColors: false, callbacks: { label: tooltipLabel } }
      }
    }
  });
}

/* --------------------------------------------------------------------------
   Doughnut: proporsi kawasan / negara
   -------------------------------------------------------------------------- */

// Plugin kecil buatan sendiri: tampilkan total di tengah doughnut.
const centerTextPlugin = {
  id: 'centerText',
  afterDatasetsDraw(chart, _args, opts) {
    const arc = chart.getDatasetMeta(0).data[0];
    if (!arc || !opts || !opts.value) return;
    const { x, y } = arc.getProps(['x', 'y'], true);
    const inner = chart.getDatasetMeta(0).controller.innerRadius || 60;
    const size = Math.max(16, Math.min(30, inner * 0.25));
    const { ctx } = chart;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLOR.text2;
    ctx.font = `500 ${Math.round(size * 0.5)}px ${FONT}`;
    ctx.fillText(opts.label, x, y - size * 0.62);
    ctx.fillStyle = COLOR.text;
    ctx.font = `600 ${Math.round(size)}px ${FONT}`;
    ctx.fillText(opts.value, x, y + size * 0.38);
    ctx.restore();
  }
};

function doughnutItems(rows, kawasan) {
  if (kawasan === ALL) {
    return KAWASAN
      .map((k) => ({ label: k, value: sum(rows.filter((r) => r.kawasan === k)) }))
      .filter((d) => d.value > 0)
      .sort((a, b) => b.value - a.value)
      .map((d, i) => ({ ...d, color: PALETTE[i % PALETTE.length] }));
  }
  const ranked = rankCountries(rows);
  const items = ranked.slice(0, 6).map((d, i) => ({ label: d.negara, value: d.value, color: PALETTE[i] }));
  const rest = sum(rows) - items.reduce((a, d) => a + d.value, 0);
  if (rest > 0) items.push({ label: 'Lainnya', value: rest, color: COLOR.other });
  return items;
}

function renderLegend(items, total) {
  const list = $('legend-doughnut');
  list.replaceChildren(...items.map((d, i) => {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'legend__dot';
    dot.style.background = d.color;
    const name = document.createElement('span');
    name.className = 'legend__name';
    name.textContent = d.label;
    name.title = d.label;
    const pct = document.createElement('span');
    pct.className = 'legend__pct';
    pct.textContent = formatPercent(total ? d.value / total : 0);
    li.append(dot, name, pct);

    // Sorot slice terkait saat legend di-hover.
    li.addEventListener('mouseenter', () => {
      const chart = state.charts.doughnut;
      if (!chart) return;
      const active = [{ datasetIndex: 0, index: i }];
      chart.setActiveElements(active);
      chart.tooltip.setActiveElements(active, { x: 0, y: 0 });
      chart.update();
    });
    li.addEventListener('mouseleave', () => {
      const chart = state.charts.doughnut;
      if (!chart) return;
      chart.setActiveElements([]);
      chart.tooltip.setActiveElements([], { x: 0, y: 0 });
      chart.update();
    });
    return li;
  }));
}

function renderDoughnut() {
  const { tahun, kawasan } = state;
  const rows = filterData(state.rows, { tahun, kawasan });
  const total = sum(rows);
  const items = doughnutItems(rows, kawasan);

  $('title-doughnut').textContent = kawasan === ALL ? 'Proporsi per Kawasan' : `Proporsi Negara di ${kawasan}`;
  if (items.length && total > 0) {
    const first = items[0];
    $('desc-doughnut').textContent = kawasan === ALL
      ? `${first.label} menjadi kawasan asal terbesar dengan ${formatPercent(first.value / total)} dari seluruh kunjungan ${yearLabel(tahun)}.`
      : `${first.label} mendominasi kawasan ${kawasan} dengan ${formatPercent(first.value / total)} kunjungan pada ${yearLabel(tahun)}.`;
  } else {
    $('desc-doughnut').textContent = 'Tidak ada data untuk filter ini.';
  }
  renderLegend(items, total);

  const data = {
    labels: items.map((d) => d.label),
    datasets: [{
      label: 'Kunjungan',
      data: items.map((d) => d.value),
      backgroundColor: items.map((d) => d.color),
      hoverBackgroundColor: items.map((d) => d.color),
      borderColor: 'rgba(255, 255, 255, 0.9)',
      borderWidth: 3,
      borderRadius: 4,
      hoverOffset: 6
    }]
  };
  const center = { label: 'Total kunjungan', value: formatShort(total) };

  if (state.charts.doughnut) {
    const chart = state.charts.doughnut;
    chart.data = data;
    chart.options.plugins.centerText = center;
    chart.update();
    return;
  }

  state.charts.doughnut = new Chart($('chart-doughnut'), {
    type: 'doughnut',
    data,
    plugins: [centerTextPlugin],
    options: {
      cutout: '72%',
      layout: { padding: 8 },
      plugins: {
        legend: { display: false },
        centerText: center,
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const all = ctx.dataset.data.reduce((a, b) => a + b, 0);
              return ` ${formatNumber(ctx.parsed)} (${formatPercent(all ? ctx.parsed / all : 0)})`;
            }
          }
        }
      }
    }
  });
}

/* --------------------------------------------------------------------------
   Grouped bar: kuartal antar tahun (ikut kawasan, tidak ikut tahun)
   -------------------------------------------------------------------------- */

function renderQuarterChart() {
  const { kawasan } = state;
  if (state.charts.quarter && state.quarterKawasan === kawasan) return;
  state.quarterKawasan = kawasan;

  const rows = filterData(state.rows, { kawasan });
  const incomplete = [];
  let best = null;

  const datasets = state.years.map((tahun, i) => {
    const available = new Set(monthsOf(tahun));
    const yearRows = rows.filter((r) => r.tahun === tahun);
    const data = QUARTERS.map((months, q) => {
      // Kuartal yang bulannya belum lengkap tidak ditampilkan.
      if (!months.every((m) => available.has(m))) {
        incomplete.push(`Q${q + 1} ${tahun}`);
        return null;
      }
      const value = sum(yearRows.filter((r) => months.includes(r.bulan)));
      if (!best || value > best.value) best = { value, label: `Q${q + 1} ${tahun}` };
      return value;
    });
    // Batang memudar ke bawah, mirip efek kaca.
    const color = YEAR_COLORS[i % YEAR_COLORS.length];
    const fade = (ctx) => areaGradient(ctx.chart, [rgba(color, 0.95), rgba(color, 0.32)]) || color;
    return {
      label: String(tahun),
      data,
      solid: color,
      backgroundColor: fade,
      hoverBackgroundColor: color,
      borderRadius: 5,
      borderSkipped: false,
      barPercentage: 0.86,
      categoryPercentage: 0.82
    };
  });

  const first = state.years[0];
  const last = state.years[state.years.length - 1];
  $('desc-kuartal').textContent = best
    ? `Kuartal tertinggi${kawasanPhrase(kawasan)} sepanjang ${first}–${last} adalah ${best.label}, dengan ${formatShort(best.value)} kunjungan.`
    : 'Tidak ada data untuk filter ini.';
  $('note-kuartal').textContent = incomplete.length
    ? `${incomplete.join(', ')} tidak ditampilkan karena data ${last} baru tersedia sampai ${MONTHS[monthsOf(last).slice(-1)[0] - 1]}.`
    : '';

  if (state.charts.quarter) {
    state.charts.quarter.data.datasets.forEach((ds, i) => { ds.data = datasets[i].data; });
    state.charts.quarter.update();
    return;
  }

  state.charts.quarter = new Chart($('chart-quarter'), {
    type: 'bar',
    data: { labels: ['Q1', 'Q2', 'Q3', 'Q4'], datasets },
    options: {
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: categoryScale({ ticks: { color: COLOR.text, font: { size: 13, weight: '500' }, padding: 8 } }),
        y: valueScale()
      },
      plugins: {
        legend: { position: 'bottom', align: 'start' },
        tooltip: {
          filter: (item) => item.raw != null,
          callbacks: { label: tooltipLabel }
        }
      }
    }
  });
}

/* --------------------------------------------------------------------------
   Filter & interaksi
   -------------------------------------------------------------------------- */

function initFilters() {
  // Dropdown tahun
  const select = $('filter-tahun');
  select.replaceChildren(...state.years.map((y) => {
    const opt = document.createElement('option');
    opt.value = String(y);
    opt.textContent = yearLabel(y);
    return opt;
  }));
  select.value = String(state.tahun);
  select.disabled = false;
  select.addEventListener('change', () => {
    state.tahun = Number(select.value);
    state.compare = state.compare.filter((y) => y !== state.tahun);
    update();
  });

  // Segmented control kawasan
  const group = $('filter-kawasan');
  const options = [ALL, ...KAWASAN];
  const buttons = options.map((k) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'segmented__item';
    btn.setAttribute('role', 'radio');
    btn.dataset.value = k;
    btn.textContent = k;
    btn.addEventListener('click', () => selectKawasan(k));
    return btn;
  });
  group.replaceChildren(...buttons);

  group.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const idx = options.indexOf(state.kawasan);
    let next = idx;
    if (e.key === 'ArrowLeft') next = (idx - 1 + options.length) % options.length;
    if (e.key === 'ArrowRight') next = (idx + 1) % options.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = options.length - 1;
    selectKawasan(options[next]);
    buttons[next].focus();
  });

  syncSegmented();
}

function selectKawasan(k) {
  if (state.kawasan === k) return;
  state.kawasan = k;
  syncSegmented();
  update();
}

function syncSegmented() {
  const group = $('filter-kawasan');
  group.querySelectorAll('.segmented__item').forEach((btn) => {
    const active = btn.dataset.value === state.kawasan;
    btn.setAttribute('aria-checked', String(active));
    btn.tabIndex = active ? 0 : -1;
    // Di layar sempit, geser segmented control (horizontal saja) agar item aktif terlihat.
    if (active && group.scrollWidth > group.clientWidth) {
      const left = btn.offsetLeft - (group.clientWidth - btn.offsetWidth) / 2;
      group.scrollTo({ left: Math.max(0, left), behavior: REDUCED_MOTION ? 'auto' : 'smooth' });
    }
  });
}

function renderCompareChips() {
  const wrap = $('compare-chips');
  const full = state.compare.length >= MAX_COMPARE;
  wrap.replaceChildren(...state.years.filter((y) => y !== state.tahun).map((y) => {
    const idx = state.compare.indexOf(y);
    const pressed = idx !== -1;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.setAttribute('aria-pressed', String(pressed));
    btn.disabled = !pressed && full;
    btn.title = btn.disabled ? `Maksimal ${MAX_COMPARE} tahun pembanding` : `Bandingkan dengan ${yearLabel(y)}`;
    const dot = document.createElement('span');
    dot.className = 'chip__dot';
    if (pressed) dot.style.background = COMPARE_COLORS[idx];
    btn.append(dot, document.createTextNode(String(y)));
    btn.addEventListener('click', () => {
      if (!pressed && state.compare.length >= MAX_COMPARE) return;
      state.compare = pressed ? state.compare.filter((c) => c !== y) : [...state.compare, y];
      renderCompareChips();
      renderLineChart();
    });
    return btn;
  }));
}

function update() {
  renderKPI(computeKPI(state.tahun, state.kawasan));
  renderCompareChips();
  renderLineChart();
  renderTopCountries();
  renderDoughnut();
  renderQuarterChart();
}

/* --------------------------------------------------------------------------
   Efek tampilan
   -------------------------------------------------------------------------- */

function initReveal() {
  const items = document.querySelectorAll('.reveal');
  if (REDUCED_MOTION || !('IntersectionObserver' in window)) {
    items.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      io.unobserve(entry.target);
    });
  }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
  items.forEach((el) => io.observe(el));
}

function initStickyShadow() {
  const bar = $('filterbar');
  const navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 48;
  let ticking = false;
  const check = () => {
    bar.classList.toggle('is-stuck', bar.getBoundingClientRect().top <= navH + 0.5 && window.scrollY > 0);
    ticking = false;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(check);
    }
  }, { passive: true });
  check();
}

/* --------------------------------------------------------------------------
   Loading & error
   -------------------------------------------------------------------------- */

function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showError(html) {
  $('state-loading').hidden = true;
  $('dashboard').hidden = true;
  $('state-error-text').innerHTML = html;
  $('state-error').hidden = false;
}

const SERVER_HINT = 'Jalankan lewat server lokal, misalnya <code>python -m http.server</code> lalu buka ' +
  '<code>http://localhost:8000</code>, atau gunakan ekstensi Live Server di VS Code.';

/* --------------------------------------------------------------------------
   Init
   -------------------------------------------------------------------------- */

async function init() {
  if (window.location.protocol === 'file:') {
    showError('Halaman dibuka langsung dari file (<code>file://</code>), sehingga browser memblokir pembacaan CSV. ' + SERVER_HINT);
    return;
  }
  if (typeof Chart === 'undefined' || typeof Papa === 'undefined') {
    showError('Library Chart.js atau PapaParse gagal dimuat dari CDN jsDelivr. Periksa koneksi internet, lalu muat ulang halaman.');
    return;
  }

  let rows;
  try {
    const fontsReady = document.fonts ? document.fonts.ready.catch(() => null) : Promise.resolve();
    [rows] = await Promise.all([loadData(DATA_URL), fontsReady]);
  } catch (err) {
    showError(`File <code>${DATA_URL}</code> tidak dapat dibaca (${escapeHTML(err.message || err)}). ` +
      'Pastikan file tersedia dan halaman dijalankan lewat server. ' + SERVER_HINT);
    return;
  }

  indexData(rows);
  if (!EXCLUDE_INDONESIA) {
    $('note-indonesia').textContent = 'Data BPS juga mencatat pemegang paspor Indonesia yang tinggal di luar negeri. ' +
      'Pada tampilan ini, baris tersebut ikut dihitung.';
  }

  setupChartDefaults();
  $('state-loading').hidden = true;
  $('dashboard').hidden = false;

  initFilters();
  update();
  initReveal();
  initStickyShadow();
}

document.addEventListener('DOMContentLoaded', init);
