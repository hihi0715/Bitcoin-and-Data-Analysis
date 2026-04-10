# DAT.co mNAV 監控平台（HW2）

這個專案提供一個網頁儀表板，追蹤 DAT.co（以持有 BTC 為主的上市公司）之 `mNAV` 指標，並支援可選的 AI 文字洞察。

## 1) 指標選擇

- 指標：`mNAV`（Modified Net Asset Value）
- 定義：
  - `mNAV = 公司市值 / (BTC 持有量 × BTC 價格)`
- 解讀：
  - `mNAV > 1`：市場給予公司相對 BTC 淨資產的溢價
  - `mNAV < 1`：市場給予折價

## 2) 資料來源

- 股票價格（日頻，近一年）：Yahoo Finance Chart API
- BTC 價格（日頻，近一年）：CoinGecko API
- 公司 BTC 持有量與流通股數：程式內設定（可依最新財報手動更新）

目前內建公司：
`MSTR`、`MARA`、`RIOT`、`CLSK`、`HUT`、`CIFR`、`BTBT`

## 3) 本機執行

```bash
npm install
npm run dev
```

開啟 `http://localhost:3000`

## 4) 可選 AI 洞察（加分）

1. 複製 `.env.example` 為 `.env`
2. 填入：
   - `OPENAI_API_KEY`
   - `OPENAI_MODEL`（可選）
3. 於前端按下「產生 AI 洞察（選填加分）」

## 5) 部署建議（Vercel）

1. 上傳專案至 GitHub
2. 在 Vercel 匯入專案（Framework Preset 可選 Other）
3. 專案已提供 `vercel.json`，會將所有路由導向 `server.js`
4. Environment Variables:
   - `OPENAI_API_KEY`（如需 AI）
   - `OPENAI_MODEL`（可選）

部署後即可取得公開網址，填入作業報告。

---

## 報告撰寫參考（可直接改寫）

### A. Selected Indicator

我選擇 `mNAV` 作為 DAT.co 相關指標，因為它能同時反映：

1. 公司股價評價（市場情緒、成長預期）
2. 公司所持 BTC 的資產價值（與幣價直接相關）

與只看股價相比，`mNAV` 更能評估「公司估值相對 BTC 淨資產是否偏高或偏低」。

### B. Relationship with Bitcoin (BTC)

`mNAV` 與 BTC 的關係來自分母：

- 分母為 `BTC 持有量 × BTC 價格`
- 當 BTC 上漲時，若股價上漲幅度較慢，`mNAV` 可能下降
- 當 BTC 上漲且股價上漲更快，`mNAV` 會上升，代表市場給予更高成長溢價

可能假設：

1. 在牛市期間，投資人可能願意給 DAT.co 更高溢價，`mNAV` 上行
2. 在風險趨避時，溢價收斂，`mNAV` 下行接近 1 或低於 1

### C. Deployed Website URL

請填入你的部署網址，例如：

`https://your-app-name.vercel.app`
