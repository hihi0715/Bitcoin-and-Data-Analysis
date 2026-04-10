const symbolCheckboxes = document.getElementById("symbolCheckboxes");
const loadBtn = document.getElementById("loadBtn");
const systemStatus = document.getElementById("systemStatus");
const companyCards = document.getElementById("companyCards");
const summaryCards = document.getElementById("summaryCards");
const insightBtn = document.getElementById("insightBtn");
const insightOutput = document.getElementById("insightOutput");
const apiKeyInput = document.getElementById("apiKeyInput");
const saveKeyBtn = document.getElementById("saveKeyBtn");
const clearKeyBtn = document.getElementById("clearKeyBtn");
const apiKeyStatus = document.getElementById("apiKeyStatus");

let chart;
let currentPayload = null;
let lastMultiPayloads = [];
const API_KEY_STORAGE_KEY = "openai_api_key_local";

const LINE_COLORS = [
  "#60a5fa",
  "#34d399",
  "#fbbf24",
  "#f472b6",
  "#a78bfa",
  "#fb923c",
  "#2dd4bf"
];

function formatNumber(x, digits = 2) {
  return Number(x).toLocaleString(undefined, { maximumFractionDigits: digits });
}

function getSelectedSymbols() {
  const boxes = symbolCheckboxes.querySelectorAll('input[type="checkbox"]:checked');
  return [...boxes].map((el) => el.value);
}

function renderSummaryMulti(payloads) {
  summaryCards.innerHTML = "";
  payloads.forEach((payload) => {
    const s = payload.summary;
    if (!s) return;
    const wrap = document.createElement("div");
    wrap.className = "summary-group";
    wrap.innerHTML = `<div class="summary-group-title">${payload.symbol}</div>`;
    const grid = document.createElement("div");
    grid.className = "cards summary-inner";
    const items = [
      ["最新日期", s.latestDate],
      ["最新 mNAV", formatNumber(s.latestMnav, 4)],
      ["相對起點變化(%)", `${formatNumber(s.changeFromStartPct, 2)}%`],
      ["區間最高 mNAV", formatNumber(s.maxMnav, 4)],
      ["區間最低 mNAV", formatNumber(s.minMnav, 4)]
    ];
    items.forEach(([k, v]) => {
      const div = document.createElement("div");
      div.className = "card";
      div.innerHTML = `<div class="k">${k}</div><div class="v">${v}</div>`;
      grid.appendChild(div);
    });
    wrap.appendChild(grid);
    summaryCards.appendChild(wrap);
  });
}

function renderCompanyInfoMulti(payloads) {
  companyCards.innerHTML = "";
  payloads.forEach((payload) => {
    const company = payload.company || {};
    const wrap = document.createElement("div");
    wrap.className = "company-group";
    wrap.innerHTML = `<div class="company-group-title">${payload.symbol} · ${company.name || "-"}</div>`;
    const grid = document.createElement("div");
    grid.className = "cards company-inner";
    const items = [
      ["BTC 持有量", formatNumber(company.btcHoldings || 0, 0)],
      ["流通股數", formatNumber(company.sharesOutstanding || 0, 0)]
    ];
    items.forEach(([k, v]) => {
      const div = document.createElement("div");
      div.className = "card";
      div.innerHTML = `<div class="k">${k}</div><div class="v">${v}</div>`;
      grid.appendChild(div);
    });
    wrap.appendChild(grid);
    companyCards.appendChild(wrap);
  });
}

function buildUnifiedLabelsAndDatasets(payloads) {
  const dateSet = new Set();
  payloads.forEach((p) => {
    (p.series || []).forEach((row) => dateSet.add(row.date));
  });
  const labels = [...dateSet].sort();

  const datasets = payloads.map((p, i) => {
    const map = new Map((p.series || []).map((row) => [row.date, row.mnav]));
    const data = labels.map((d) => (map.has(d) ? map.get(d) : null));
    return {
      label: `${p.symbol} mNAV`,
      data,
      borderColor: LINE_COLORS[i % LINE_COLORS.length],
      backgroundColor: "transparent",
      borderWidth: 2,
      pointRadius: 0,
      spanGaps: false
    };
  });

  return { labels, datasets };
}

function renderChartMulti(payloads) {
  const { labels, datasets } = buildUnifiedLabelsAndDatasets(payloads);
  const ctx = document.getElementById("mnavChart");

  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: "line",
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          display: true,
          labels: { color: "#e2e8f0" }
        }
      },
      scales: {
        x: {
          ticks: { maxTicksLimit: 12, color: "#94a3b8" },
          grid: { color: "#334155" }
        },
        y: {
          beginAtZero: false,
          ticks: { color: "#94a3b8" },
          grid: { color: "#334155" }
        }
      }
    }
  });
}

async function loadCompanies() {
  const res = await fetch("/api/companies");
  const companies = await res.json();
  symbolCheckboxes.innerHTML = "";
  companies.forEach((c, idx) => {
    const id = `sym-${c.symbol}`;
    const label = document.createElement("label");
    label.htmlFor = id;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = id;
    input.value = c.symbol;
    if (c.symbol === "MSTR" || idx === 0) {
      input.checked = true;
    }
    label.appendChild(input);
    label.appendChild(document.createTextNode(`${c.symbol} · ${c.name}`));
    symbolCheckboxes.appendChild(label);
  });
}

async function loadData() {
  const symbols = getSelectedSymbols();
  if (symbols.length === 0) {
    alert("請至少勾選一間公司");
    return;
  }

  insightOutput.textContent = "尚未產生分析";
  loadBtn.disabled = true;
  try {
    const results = await Promise.all(
      symbols.map(async (symbol) => {
        const res = await fetch(`/api/mnav?symbol=${encodeURIComponent(symbol)}`);
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(`${symbol}: ${payload.error || "資料載入失敗"}`);
        }
        return payload;
      })
    );

    lastMultiPayloads = results;
    currentPayload = results[0];
    renderCompanyInfoMulti(results);
    renderSummaryMulti(results);
    renderChartMulti(results);
  } finally {
    loadBtn.disabled = false;
  }
}

async function generateInsight() {
  if (!currentPayload) return;
  insightOutput.textContent = "AI 分析產生中...";
  insightBtn.disabled = true;
  try {
    const userApiKey = localStorage.getItem(API_KEY_STORAGE_KEY) || "";
    const res = await fetch("/api/insight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiKey: userApiKey,
        symbol: currentPayload.symbol,
        summary: currentPayload.summary
      })
    });

    const data = await res.json();
    if (!res.ok) {
      insightOutput.textContent = `失敗：${data.error}\n${data.detail || ""}`;
      return;
    }
    insightOutput.textContent = data.insight || "沒有收到分析內容";
  } finally {
    insightBtn.disabled = false;
  }
}

function refreshApiKeyStatus() {
  const key = localStorage.getItem(API_KEY_STORAGE_KEY) || "";
  if (key) {
    const masked = `${key.slice(0, 6)}...${key.slice(-4)}`;
    apiKeyStatus.textContent = `已儲存 API Key (${masked})`;
    return;
  }
  apiKeyStatus.textContent = "未輸入 API Key（可使用後端 .env）";
}

function saveApiKey() {
  const key = apiKeyInput.value.trim();
  if (!key) {
    apiKeyStatus.textContent = "請先輸入 API Key";
    return;
  }
  localStorage.setItem(API_KEY_STORAGE_KEY, key);
  apiKeyInput.value = "";
  refreshApiKeyStatus();
}

function clearApiKey() {
  localStorage.removeItem(API_KEY_STORAGE_KEY);
  apiKeyInput.value = "";
  refreshApiKeyStatus();
}

async function checkSystemHealth() {
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    if (res.ok && data.ok) {
      systemStatus.textContent = `系統正常 (${new Date(data.now).toLocaleString()})`;
      return;
    }
    systemStatus.textContent = "系統狀態異常，請稍後重試";
  } catch (_e) {
    systemStatus.textContent = "無法連線後端，請確認伺服器已啟動";
  }
}

loadBtn.addEventListener("click", () => {
  loadData().catch((e) => {
    alert(e.message);
  });
});

insightBtn.addEventListener("click", () => {
  generateInsight().catch((e) => {
    insightOutput.textContent = e.message;
  });
});
saveKeyBtn.addEventListener("click", saveApiKey);
clearKeyBtn.addEventListener("click", clearApiKey);

checkSystemHealth()
  .then(loadCompanies)
  .then(loadData)
  .catch((e) => {
    systemStatus.textContent = `初始化失敗: ${e.message}`;
  });

refreshApiKeyStatus();
