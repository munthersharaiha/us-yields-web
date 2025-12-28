const state = {
  data: null,
  charts: {}
};

const numberFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const dateFormat = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "2-digit"
});

const palette = {
  teal: "#2f7a6d",
  tealDark: "#185a52",
  warm: "#d9894c",
  slate: "#3b4a5a",
  rose: "#c05f5f"
};

function formatNumber(value) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "--";
  }
  return numberFormat.format(value);
}

function formatDelta(value) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "--";
  }
  const sign = value > 0 ? "+" : "";
  return `${sign}${numberFormat.format(value)}`;
}

function formatDate(iso) {
  if (!iso) return "--";
  return dateFormat.format(new Date(`${iso}T00:00:00Z`));
}

function isNumber(val) {
  return typeof val === "number" && Number.isFinite(val);
}

function setText(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function setupTabs() {
  const tabs = document.querySelectorAll(".tab");
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      tabs.forEach((btn) => btn.classList.remove("active"));
      tab.classList.add("active");
      const target = tab.dataset.tab;
      document.querySelectorAll(".panel").forEach((panel) => {
        panel.classList.toggle("active", panel.id === target);
      });
    });
  });
}

function buildSummaryTable(data) {
  const tbody = document.querySelector("#summary-table tbody");
  tbody.innerHTML = "";

  const offsets = { WoW: 1, MoM: 4, QoQ: 13, YoY: 52 };

  data.meta.series.forEach((series) => {
    const values = data.series[series.key];
    const current = values[0];
    const row = document.createElement("tr");

    const cells = [
      series.label,
      formatNumber(current),
      formatDelta(current - (values[offsets.WoW] ?? NaN)),
      formatDelta(current - (values[offsets.MoM] ?? NaN)),
      formatDelta(current - (values[offsets.QoQ] ?? NaN)),
      formatDelta(current - (values[offsets.YoY] ?? NaN)),
      ""
    ];

    cells.forEach((text) => {
      const td = document.createElement("td");
      td.textContent = text;
      row.appendChild(td);
    });

    tbody.appendChild(row);
  });
}

function buildSnapshotTable(data) {
  const thead = document.querySelector("#snapshot-table thead");
  const tbody = document.querySelector("#snapshot-table tbody");
  thead.innerHTML = "";
  tbody.innerHTML = "";

  const headerRow = document.createElement("tr");
  const dateTh = document.createElement("th");
  dateTh.textContent = "Date";
  headerRow.appendChild(dateTh);

  data.meta.series.forEach((series) => {
    const th = document.createElement("th");
    th.textContent = series.label;
    headerRow.appendChild(th);
  });

  thead.appendChild(headerRow);

  const rows = Math.min(33, data.weeks.length);
  for (let i = 0; i < rows; i++) {
    const tr = document.createElement("tr");
    const dateCell = document.createElement("td");
    dateCell.textContent = formatDate(data.weeks[i]);
    tr.appendChild(dateCell);

    data.meta.series.forEach((series) => {
      const val = data.series[series.key][i];
      const td = document.createElement("td");
      td.textContent = formatNumber(val);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }
}

function createLineChart(ctx, label, color, pointRadius) {
  return new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label,
          data: [],
          borderColor: color,
          backgroundColor: color + "33",
          tension: 0.2,
          borderWidth: 2,
          pointRadius,
          spanGaps: true
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: {
          ticks: { maxTicksLimit: 8, color: "#5b554d" },
          grid: { display: false }
        },
        y: {
          ticks: { color: "#5b554d" }
        }
      },
      plugins: {
        legend: { display: false }
      }
    }
  });
}

function createCurveChart(ctx, colors) {
  return new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [
        {
          label: "Curve A",
          data: [],
          borderColor: colors[0],
          backgroundColor: colors[0] + "33",
          tension: 0.25,
          borderWidth: 2,
          pointRadius: 4,
          spanGaps: true
        },
        {
          label: "Curve B",
          data: [],
          borderColor: colors[1],
          backgroundColor: colors[1] + "33",
          tension: 0.25,
          borderWidth: 2,
          pointRadius: 4,
          spanGaps: true
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: {
          ticks: { color: "#5b554d" },
          grid: { display: false }
        },
        y: {
          ticks: { color: "#5b554d" }
        }
      },
      plugins: {
        legend: { position: "bottom", labels: { usePointStyle: true } }
      }
    }
  });
}

function fillSelect(select, items, defaultValue) {
  select.innerHTML = "";
  items.forEach((item) => {
    const opt = document.createElement("option");
    opt.value = item;
    opt.textContent = item;
    select.appendChild(opt);
  });
  if (defaultValue && items.includes(defaultValue)) {
    select.value = defaultValue;
  }
}

function updateSpreadChart() {
  const data = state.data;
  const left = document.getElementById("spread-left").value;
  const right = document.getElementById("spread-right").value;
  const leftValues = data.series[left];
  const rightValues = data.series[right];

  const spread = leftValues.map((val, idx) =>
    isNumber(val) && isNumber(rightValues[idx]) ? val - rightValues[idx] : null
  );

  const labels = data.weeks.slice().reverse();
  const values = spread.slice().reverse();

  const chart = state.charts.spread;
  chart.data.labels = labels;
  chart.data.datasets[0].label = `${left} - ${right} Spread`;
  chart.data.datasets[0].data = values;
  chart.update();

  const latest = spread[0];
  setText("spread-latest", formatDelta(latest));
}

function updateCurveCharts() {
  const data = state.data;
  const nominalKeys = data.meta.nominalMaturities;
  const tipsKeys = data.meta.tipsMaturities;

  const idxA = Number(document.getElementById("nominal-slider-a").value);
  const idxB = Number(document.getElementById("nominal-slider-b").value);

  const nominalChart = state.charts.nominal;
  nominalChart.data.labels = nominalKeys;
  nominalChart.data.datasets[0].label = formatDate(data.weeks[idxA]);
  nominalChart.data.datasets[1].label = formatDate(data.weeks[idxB]);
  nominalChart.data.datasets[0].data = nominalKeys.map((k) => data.series[k][idxA]);
  nominalChart.data.datasets[1].data = nominalKeys.map((k) => data.series[k][idxB]);
  nominalChart.update();

  setText("nominal-date-a", formatDate(data.weeks[idxA]));
  setText("nominal-date-b", formatDate(data.weeks[idxB]));

  const tipsIdxA = Number(document.getElementById("tips-slider-a").value);
  const tipsIdxB = Number(document.getElementById("tips-slider-b").value);

  const tipsChart = state.charts.tips;
  tipsChart.data.labels = tipsKeys;
  tipsChart.data.datasets[0].label = formatDate(data.weeks[tipsIdxA]);
  tipsChart.data.datasets[1].label = formatDate(data.weeks[tipsIdxB]);
  tipsChart.data.datasets[0].data = tipsKeys.map((k) => data.series[k][tipsIdxA]);
  tipsChart.data.datasets[1].data = tipsKeys.map((k) => data.series[k][tipsIdxB]);
  tipsChart.update();

  setText("tips-date-a", formatDate(data.weeks[tipsIdxA]));
  setText("tips-date-b", formatDate(data.weeks[tipsIdxB]));
}

function updateSeriesCharts() {
  const data = state.data;
  const select = document.getElementById("series-select");
  const key = select.value;

  const seriesValues = data.series[key];
  const latest = seriesValues[0];
  setText("series-latest", formatNumber(latest));

  const labels = data.weeks.slice().reverse();
  const values = seriesValues.slice().reverse();

  state.charts.history.data.labels = labels;
  state.charts.history.data.datasets[0].label = key;
  state.charts.history.data.datasets[0].data = values;
  state.charts.history.update();

  const meta = data.meta.series.find((s) => s.key === key);
  const windowWeeks = Math.min(data.weeks.length, meta.windowYears * 52);

  const windowLabels = data.weeks.slice(0, windowWeeks).reverse();
  const windowValues = seriesValues.slice(0, windowWeeks).reverse();

  state.charts.window.data.labels = windowLabels;
  state.charts.window.data.datasets[0].label = `${key} (${meta.windowYears}y)`;
  state.charts.window.data.datasets[0].data = windowValues;
  state.charts.window.update();
}

function initCharts(data) {
  state.charts.spread = createLineChart(
    document.getElementById("spread-chart"),
    "Spread",
    palette.warm,
    0
  );

  state.charts.nominal = createCurveChart(document.getElementById("nominal-curve"), [
    palette.teal,
    palette.warm
  ]);

  state.charts.tips = createCurveChart(document.getElementById("tips-curve"), [
    palette.slate,
    palette.rose
  ]);

  state.charts.history = createLineChart(
    document.getElementById("series-history"),
    "History",
    palette.teal,
    0
  );

  state.charts.window = createLineChart(
    document.getElementById("series-window"),
    "Window",
    palette.warm,
    0
  );

  const maxNominal = data.weeks.length - 1;
  const tipsValues = data.series[data.meta.tipsMaturities[0]];
  let tipsMax = 0;
  for (let i = tipsValues.length - 1; i >= 0; i--) {
    if (isNumber(tipsValues[i])) {
      tipsMax = i;
      break;
    }
  }

  const nominalA = document.getElementById("nominal-slider-a");
  const nominalB = document.getElementById("nominal-slider-b");
  nominalA.max = maxNominal;
  nominalB.max = maxNominal;
  nominalA.value = 0;
  nominalB.value = Math.min(260, maxNominal);

  const tipsA = document.getElementById("tips-slider-a");
  const tipsB = document.getElementById("tips-slider-b");
  tipsA.max = tipsMax;
  tipsB.max = tipsMax;
  tipsA.value = 0;
  tipsB.value = Math.min(260, tipsMax);

  nominalA.addEventListener("input", updateCurveCharts);
  nominalB.addEventListener("input", updateCurveCharts);
  tipsA.addEventListener("input", updateCurveCharts);
  tipsB.addEventListener("input", updateCurveCharts);
}

async function init() {
  setupTabs();

  try {
    const res = await fetch("/api/data");
    if (!res.ok) {
      throw new Error(`API error ${res.status}`);
    }
    const data = await res.json();
    state.data = data;

    setText("latest-week", formatDate(data.latestWeek));
    setText("data-refresh", formatDate(data.latestWeek));
    setText("cache-status", `Cached at ${formatDate(data.latestWeek)} | Generated ${formatDate(data.generatedAt?.slice(0, 10))}`);

    buildSummaryTable(data);
    buildSnapshotTable(data);

    const allKeys = data.meta.series.map((s) => s.key);
    fillSelect(document.getElementById("spread-left"), allKeys, "10yr");
    fillSelect(document.getElementById("spread-right"), allKeys, "1yr");
    fillSelect(document.getElementById("series-select"), allKeys, "10yr");

    initCharts(data);
    updateSpreadChart();
    updateCurveCharts();
    updateSeriesCharts();

    document.getElementById("spread-left").addEventListener("change", updateSpreadChart);
    document.getElementById("spread-right").addEventListener("change", updateSpreadChart);
    document.getElementById("series-select").addEventListener("change", updateSeriesCharts);
  } catch (err) {
    setText("cache-status", `Error loading data: ${err.message}`);
  }
}

init();
