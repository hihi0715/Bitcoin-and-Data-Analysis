const symbolSelect = document.getElementById("symbolSelect");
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
const API_KEY_STORAGE_KEY = "openai_api_key_local";

function formatNumber(x, digits = 2) {
  return Number(x).toLocaleString(undefined, { maximumFractionDigits: digits });
}

function renderSummary(summary) {
  summaryCards.innerHTML = "";
  const items = [
    ["最新日期", summary.latestDate],
    ["最新 mNAV", formatNumber(summary.latestMnav, 4)],
    ["相對起點變化(%)", `${formatNumber(summary.changeFromStartPct, 2)}%`],
    ["區間最高 mNAV", formatNumber(summary.maxMnav, 4)],
    ["區間最低 mNAV", formatNumber(summary.minMnav, 4)]
  ];

  items.forEach(([k, v]) => {
    const div = document.createElement("div");
    div.className = "card";
    div.innerHTML = `<div class="k">${k}</div><div class="v">${v}</div>`;
    summaryCards.appendChild(div);
  });
}

function renderCompanyInfo(payload) {
  companyCards.innerHTML = "";
  const company = payload.company || {};
  const items = [
    ["公司代號", payload.symbol],
    ["公司名稱", company.name || "-"],
    ["BTC 持有量", formatNumber(company.btcHoldings || 0, 0)],
    ["流通股數", formatNumber(company.sharesOutstanding || 0, 0)]
  ];

  items.forEach(([k, v]) => {
    const div = document.createElement("div");
    div.className = "card";
    div.innerHTML = `<div class="k">${k}</div><div class="v">${v}</div>`;
    companyCards.appendChild(div);
  });
}

function renderChart(series, symbol) {
  const labels = series.map((x) => x.date);
  const mnavData = series.map((x) => x.mnav);
  const ctx = document.getElementById("mnavChart");

  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: `${symbol} mNAV`,
          data: mnavData,
          borderColor: "#60a5fa",
          borderWidth: 2,
          pointRadius: 0
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { ticks: { maxTicksLimit: 12 } },
        y: { beginAtZero: false }
      }
    }
  });
}

async function loadCompanies() {
  const res = await fetch("/api/companies");
  const companies = await res.json();
  companies.forEach((c) => {
    const opt = document.createElement("option");
    opt.value = c.symbol;
    opt.textContent = `${c.symbol} - ${c.name}`;
    symbolSelect.appendChild(opt);
  });
}

async function loadData() {
  const symbol = symbolSelect.value || "MSTR";
  insightOutput.textContent = "尚未產生分析";
  loadBtn.disabled = true;
  try {
    const res = await fetch(`/api/mnav?symbol=${encodeURIComponent(symbol)}`);
    const payload = await res.json();
    if (!res.ok) {
      throw new Error(payload.error || "資料載入失敗");
    }
    currentPayload = payload;
    renderCompanyInfo(payload);
    renderSummary(payload.summary);
    renderChart(payload.series, payload.symbol);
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
