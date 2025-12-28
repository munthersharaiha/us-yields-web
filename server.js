import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

const SERIES = [
  { id: "DFF", key: "Fed Funds", type: "nominal", windowYears: 20 },
  { id: "DGS1MO", key: "1mo", type: "nominal", windowYears: 20 },
  { id: "DGS3MO", key: "3mo", type: "nominal", windowYears: 20 },
  { id: "DGS6MO", key: "6mo", type: "nominal", windowYears: 20 },
  { id: "DGS1", key: "1yr", type: "nominal", windowYears: 20 },
  { id: "DGS2", key: "2yr", type: "nominal", windowYears: 20 },
  { id: "DGS3", key: "3yr", type: "nominal", windowYears: 20 },
  { id: "DGS5", key: "5yr", type: "nominal", windowYears: 20 },
  { id: "DGS7", key: "7yr", type: "nominal", windowYears: 20 },
  { id: "DGS10", key: "10yr", type: "nominal", windowYears: 20 },
  { id: "DGS20", key: "20yr", type: "nominal", windowYears: 20 },
  { id: "DGS30", key: "30yr", type: "nominal", windowYears: 20 },
  { id: "DFII5", key: "5yr TIPS", type: "tips", windowYears: 10 },
  { id: "DFII7", key: "7yr TIPS", type: "tips", windowYears: 10 },
  { id: "DFII10", key: "10yr TIPS", type: "tips", windowYears: 10 },
  { id: "DFII20", key: "20yr TIPS", type: "tips", windowYears: 10 },
  { id: "DFII30", key: "30yr TIPS", type: "tips", windowYears: 10 }
];

const NOMINAL_KEYS = SERIES.filter((s) => s.type === "nominal").map((s) => s.key);
const TIPS_KEYS = SERIES.filter((s) => s.type === "tips").map((s) => s.key);

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
let cache = { data: null, fetchedAt: 0 };
let inflight = null;

function toUTCDate(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`);
}

function toISODate(date) {
  return date.toISOString().slice(0, 10);
}

function weekEndSunday(date) {
  const addDays = (7 - date.getUTCDay()) % 7;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + addDays));
}

async function fetchCsv(seriesId) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${seriesId}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`FRED ${seriesId} error: ${res.status}`);
  }
  return res.text();
}

function parseWeeklySeries(csvText) {
  const map = new Map();
  let min = null;
  let max = null;

  const lines = csvText.split("\n");
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("observation_date")) {
      continue;
    }
    const parts = line.split(",");
    if (parts.length < 2) {
      continue;
    }
    const valStr = parts[1];
    if (!valStr || valStr === ".") {
      continue;
    }
    const date = toUTCDate(parts[0]);
    const weekEnd = weekEndSunday(date);
    const iso = toISODate(weekEnd);
    map.set(iso, Number(valStr));

    if (!min || weekEnd < min) {
      min = weekEnd;
    }
    if (!max || weekEnd > max) {
      max = weekEnd;
    }
  }

  if (!min || !max) {
    throw new Error("No data parsed from CSV.");
  }

  return { map, min, max };
}

async function buildDataset() {
  const results = await Promise.all(
    SERIES.map(async (s) => {
      const csv = await fetchCsv(s.id);
      const parsed = parseWeeklySeries(csv);
      return { ...s, ...parsed };
    })
  );

  let overallMin = null;
  let overallMax = null;
  let tipsMin = null;
  let tipsMax = null;

  for (const r of results) {
    if (!overallMin || r.min < overallMin) overallMin = r.min;
    if (!overallMax || r.max > overallMax) overallMax = r.max;

    if (r.type === "tips") {
      if (!tipsMin || r.min < tipsMin) tipsMin = r.min;
      if (!tipsMax || r.max > tipsMax) tipsMax = r.max;
    }
  }

  const weeks = [];
  for (let d = new Date(overallMax); d >= overallMin; d = new Date(d.getTime() - 7 * 24 * 60 * 60 * 1000)) {
    weeks.push(toISODate(d));
  }

  const indexByWeek = new Map(weeks.map((w, i) => [w, i]));
  const series = {};

  for (const r of results) {
    const values = new Array(weeks.length).fill(null);
    for (const [iso, val] of r.map.entries()) {
      const idx = indexByWeek.get(iso);
      if (idx !== undefined) {
        values[idx] = val;
      }
    }
    series[r.key] = values;
  }

  return {
    generatedAt: new Date().toISOString(),
    latestWeek: weeks[0],
    earliestWeek: weeks[weeks.length - 1],
    weeks,
    series,
    meta: {
      series: SERIES.map((s) => ({
        key: s.key,
        label: s.key,
        type: s.type,
        windowYears: s.windowYears
      })),
      nominalMaturities: NOMINAL_KEYS,
      tipsMaturities: TIPS_KEYS,
      tipsEarliestWeek: tipsMin ? toISODate(tipsMin) : null,
      tipsLatestWeek: tipsMax ? toISODate(tipsMax) : null
    }
  };
}

async function getData(force) {
  const now = Date.now();
  if (!force && cache.data && now - cache.fetchedAt < CACHE_TTL_MS) {
    return cache.data;
  }
  if (inflight) {
    return inflight;
  }
  inflight = buildDataset()
    .then((data) => {
      cache = { data, fetchedAt: Date.now() };
      inflight = null;
      return data;
    })
    .catch((err) => {
      inflight = null;
      throw err;
    });
  return inflight;
}

app.get("/api/data", async (req, res) => {
  try {
    const force = req.query.refresh === "1";
    const data = await getData(force);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, cached: Boolean(cache.data) });
});

app.listen(PORT, () => {
  console.log(`US Yields web app running on http://localhost:${PORT}`);
});
