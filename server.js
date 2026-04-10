const express = require("express");
const path = require("path");
require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const DAT_COMPANIES = {
  MSTR: {
    name: "MicroStrategy",
    btcHoldings: 214246,
    sharesOutstanding: 173000000
  },
  MARA: {
    name: "MARA Holdings",
    btcHoldings: 17400,
    sharesOutstanding: 303000000
  },
  RIOT: {
    name: "Riot Platforms",
    btcHoldings: 8790,
    sharesOutstanding: 344000000
  },
  CLSK: {
    name: "CleanSpark",
    btcHoldings: 6800,
    sharesOutstanding: 255000000
  },
  HUT: {
    name: "Hut 8",
    btcHoldings: 9100,
    sharesOutstanding: 112000000
  },
  CIFR: {
    name: "Cipher Mining",
    btcHoldings: 1870,
    sharesOutstanding: 276000000
  },
  BTBT: {
    name: "Bit Digital",
    btcHoldings: 950,
    sharesOutstanding: 172000000
  }
};

function formatDate(tsMs) {
  return new Date(tsMs).toISOString().slice(0, 10);
}

async function fetchYahooDailyClose(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1y`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" }
  });
  if (!res.ok) {
    throw new Error(`Yahoo API error: ${res.status}`);
  }

  const data = await res.json();
  const result = data?.chart?.result?.[0];
  if (!result) {
    throw new Error("Yahoo API returned empty result");
  }

  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];
  const dailyCloseMap = new Map();

  timestamps.forEach((sec, i) => {
    const close = closes[i];
    if (typeof close === "number" && Number.isFinite(close)) {
      dailyCloseMap.set(formatDate(sec * 1000), close);
    }
  });

  return dailyCloseMap;
}

async function fetchBitcoinDailyPrice() {
  const url = "https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=365&interval=daily";
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`CoinGecko API error: ${res.status}`);
  }

  const data = await res.json();
  const prices = data?.prices || [];
  const dailyPriceMap = new Map();

  prices.forEach(([tsMs, price]) => {
    if (typeof price === "number" && Number.isFinite(price)) {
      dailyPriceMap.set(formatDate(tsMs), price);
    }
  });

  return dailyPriceMap;
}

function buildMnavSeries(symbol, stockCloseMap, btcPriceMap) {
  const company = DAT_COMPANIES[symbol];
  if (!company) {
    throw new Error(`Unsupported symbol: ${symbol}`);
  }

  const dates = [...stockCloseMap.keys()].filter((d) => btcPriceMap.has(d)).sort();
  return dates.map((date) => {
    const stockClose = stockCloseMap.get(date);
    const btcPrice = btcPriceMap.get(date);

    const marketCap = stockClose * company.sharesOutstanding;
    const nav = company.btcHoldings * btcPrice;
    const mnav = marketCap / nav;

    return {
      date,
      stockClose: Number(stockClose.toFixed(4)),
      btcPrice: Number(btcPrice.toFixed(2)),
      marketCap: Number(marketCap.toFixed(2)),
      nav: Number(nav.toFixed(2)),
      mnav: Number(mnav.toFixed(4))
    };
  });
}

function summarizeSeries(series) {
  if (!series.length) return null;
  const latest = series[series.length - 1];
  const first = series[0];
  const mnavValues = series.map((x) => x.mnav);
  const max = Math.max(...mnavValues);
  const min = Math.min(...mnavValues);

  return {
    latestDate: latest.date,
    latestMnav: latest.mnav,
    changeFromStartPct: Number((((latest.mnav - first.mnav) / first.mnav) * 100).toFixed(2)),
    maxMnav: max,
    minMnav: min
  };
}

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "datco-mnav-dashboard",
    now: new Date().toISOString()
  });
});

app.get("/api/companies", (_req, res) => {
  res.json(
    Object.entries(DAT_COMPANIES).map(([symbol, c]) => ({
      symbol,
      name: c.name,
      btcHoldings: c.btcHoldings,
      sharesOutstanding: c.sharesOutstanding
    }))
  );
});

app.get("/api/mnav", async (req, res) => {
  try {
    const symbol = String(req.query.symbol || "MSTR").toUpperCase();
    if (!DAT_COMPANIES[symbol]) {
      return res.status(400).json({ error: "Invalid symbol" });
    }

    const [stockCloseMap, btcPriceMap] = await Promise.all([
      fetchYahooDailyClose(symbol),
      fetchBitcoinDailyPrice()
    ]);

    const series = buildMnavSeries(symbol, stockCloseMap, btcPriceMap);
    const summary = summarizeSeries(series);

    res.json({
      symbol,
      company: DAT_COMPANIES[symbol],
      summary,
      series
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to fetch mNAV data", detail: String(error.message || error) });
  }
});

app.get("/api/mnav-batch", async (req, res) => {
  try {
    const raw = String(req.query.symbols || "").trim();
    const symbols = [
      ...new Set(
        raw
          .split(/[,\s]+/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean)
      )
    ];

    if (symbols.length === 0) {
      return res.status(400).json({ error: "Provide symbols query, e.g. ?symbols=MSTR,MARA" });
    }

    const invalid = symbols.filter((s) => !DAT_COMPANIES[s]);
    if (invalid.length) {
      return res.status(400).json({ error: "Invalid symbol(s)", invalid });
    }

    const btcPriceMap = await fetchBitcoinDailyPrice();
    const settled = await Promise.allSettled(symbols.map((sym) => fetchYahooDailyClose(sym)));

    const results = symbols.map((sym, i) => {
      const out = settled[i];
      if (out.status === "rejected") {
        return {
          symbol: sym,
          error: String(out.reason?.message || out.reason)
        };
      }
      const stockCloseMap = out.value;
      const series = buildMnavSeries(sym, stockCloseMap, btcPriceMap);
      const summary = summarizeSeries(series);
      return {
        symbol: sym,
        company: DAT_COMPANIES[sym],
        summary,
        series
      };
    });

    res.json({ results });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to fetch batch mNAV data", detail: String(error.message || error) });
  }
});

app.post("/api/insight", async (req, res) => {
  try {
    const bodyApiKey = String(req.body?.apiKey || "").trim();
    const apiKey = bodyApiKey || process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return res.status(400).json({ error: "OPENAI_API_KEY is not configured and no API key provided from UI" });
    }

    const { symbol, summary } = req.body || {};
    if (!symbol || !summary) {
      return res.status(400).json({ error: "symbol and summary are required" });
    }

    const prompt = `You are a financial analyst. Write a concise insight in Traditional Chinese about DAT.co mNAV.\nSymbol: ${symbol}\nLatest date: ${summary.latestDate}\nLatest mNAV: ${summary.latestMnav}\nChange from start (%): ${summary.changeFromStartPct}\nMax mNAV: ${summary.maxMnav}\nMin mNAV: ${summary.minMnav}\nProvide 3 bullet points and one risk reminder.`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: [
          { role: "system", content: "You are a concise financial assistant." },
          { role: "user", content: prompt }
        ],
        temperature: 0.3
      })
    });

    if (!response.ok) {
      const text = await response.text();
      return res.status(500).json({ error: "LLM API request failed", detail: text });
    }

    const data = await response.json();
    const insight = data?.choices?.[0]?.message?.content || "";
    res.json({ insight });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Failed to generate insight", detail: String(error.message || error) });
  }
});

if (process.env.VERCEL) {
  module.exports = app;
} else {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}
