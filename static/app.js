const stamp = document.querySelector("#stamp");
const listingBody = document.querySelector("#listingBody");
const volumeBody = document.querySelector("#volumeBody");
const gainersBody = document.querySelector("#gainersBody");
const detailPanel = document.querySelector("#detailPanel");
const refreshBtn = document.querySelector("#refreshBtn");
const symbolSearch = document.querySelector("#symbolSearch");

const money = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});

const number = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 8,
});

function fmtDate(ms) {
  if (!ms) return "时间未披露";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

function fmtPct(value) {
  const numeric = Number(value || 0);
  return `${numeric >= 0 ? "+" : ""}${numeric.toFixed(2)}%`;
}

function baseAsset(symbol) {
  return symbol.replace(/USDT$/, "");
}

function rowTemplate(item, index) {
  const change = Number(item.priceChangePercent || 0);
  return `
    <button class="row" type="button" data-symbol="${item.symbol}">
      <span class="rank">${String(index + 1).padStart(2, "0")}</span>
      <span class="symbol">${baseAsset(item.symbol)}</span>
      <span class="metric">$${money.format(Number(item.quoteVolume || 0))}</span>
      <span class="${change >= 0 ? "up" : "down"}">${fmtPct(change)}</span>
    </button>
  `;
}

async function fetchJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`请求失败：${response.status}`);
  return response.json();
}

function renderListings(payload) {
  const items = payload.items || [];
  if (!items.length) {
    listingBody.innerHTML = `
      <div class="announcement">
        <strong>暂无官方确认的近一周即将上线新币</strong>
        <span>公告源暂不可用或未返回新上币公告。</span>
      </div>
    `;
    return;
  }

  listingBody.innerHTML = items
    .slice(0, 8)
    .map(
      (item) => `
        <a class="announcement" href="${item.url}" target="_blank" rel="noreferrer">
          <strong>${item.title}</strong>
          <span>${fmtDate(item.releaseDate)} · 点开查看官方公告</span>
        </a>
      `,
    )
    .join("");
}

function bindRows() {
  document.querySelectorAll("[data-symbol]").forEach((button) => {
    button.addEventListener("click", () => showDetail(button.dataset.symbol));
  });
}

function renderBriefing(payload) {
  stamp.textContent = `${fmtDate(payload.generatedAt)} · ${payload.scope} · ${payload.filters}`;
  volumeBody.innerHTML = payload.volumeTop.map(rowTemplate).join("");
  gainersBody.innerHTML = payload.gainersTop.map(rowTemplate).join("");
  bindRows();
}

function renderDepth(title, rows) {
  return `
    <section class="mini-table">
      <h3>${title}</h3>
      ${(rows || [])
        .slice(0, 6)
        .map(
          ([price, qty]) => `
            <div>
              <span>${number.format(Number(price))}</span>
              <span class="metric">${number.format(Number(qty))}</span>
            </div>
          `,
        )
        .join("")}
    </section>
  `;
}

function renderSpark(klines) {
  const closes = klines
    .map((row) => Number(Array.isArray(row) ? row[4] : row?.value?.[4]))
    .filter((value) => Number.isFinite(value));
  if (!closes.length) {
    return `<div class="spark" aria-label="近 7 日日线收盘价"></div>`;
  }
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const range = Math.max(max - min, 0.00000001);
  return `
    <div class="spark" aria-label="近 7 日日线收盘价">
      ${closes
        .map((close) => {
          const height = 20 + ((close - min) / range) * 54;
          return `<span class="bar" style="height:${height}px" title="${number.format(close)}"></span>`;
        })
        .join("")}
    </div>
  `;
}

async function showDetail(symbol) {
  const cleanSymbol = String(symbol || "").trim().toUpperCase();
  if (!cleanSymbol) return;
  detailPanel.innerHTML = `<div class="detail-empty">正在查询 ${cleanSymbol}...</div>`;

  const payload = await fetchJson(`/api/detail?symbol=${encodeURIComponent(cleanSymbol)}`);
  if (payload.error) {
    detailPanel.innerHTML = `<div class="detail-empty">${cleanSymbol} 查询失败：${payload.error}</div>`;
    return;
  }

  const ticker = payload.ticker;
  const change = Number(ticker.priceChangePercent || 0);
  detailPanel.innerHTML = `
    <div class="detail-title">
      <div>
        <p class="eyebrow">${payload.symbol}</p>
        <h2>${baseAsset(payload.symbol)} 详细行情</h2>
      </div>
      <p class="${change >= 0 ? "up" : "down"}">${fmtPct(change)}</p>
    </div>
    <section class="detail-grid">
      <div class="stat"><span>最新价</span><strong>${number.format(Number(ticker.lastPrice))}</strong></div>
      <div class="stat"><span>24h 高点</span><strong>${number.format(Number(ticker.highPrice))}</strong></div>
      <div class="stat"><span>24h 低点</span><strong>${number.format(Number(ticker.lowPrice))}</strong></div>
      <div class="stat"><span>24h 成交额</span><strong>$${money.format(Number(ticker.quoteVolume))}</strong></div>
    </section>
    ${renderSpark(payload.dailyKlines || [])}
    <section class="depth">
      ${renderDepth("买盘 Bid", payload.orderBook.bids)}
      ${renderDepth("卖盘 Ask", payload.orderBook.asks)}
    </section>
  `;
}

async function load() {
  refreshBtn.disabled = true;
  refreshBtn.textContent = "刷新中";
  try {
    const [briefing, listings] = await Promise.all([
      fetchJson("/api/briefing"),
      fetchJson("/api/listings"),
    ]);
    renderBriefing(briefing);
    renderListings(listings);
  } catch (error) {
    stamp.textContent = error.message;
  } finally {
    refreshBtn.disabled = false;
    refreshBtn.textContent = "刷新";
  }
}

refreshBtn.addEventListener("click", load);
symbolSearch.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    const raw = symbolSearch.value.trim().toUpperCase();
    const symbol = raw.endsWith("USDT") ? raw : `${raw}USDT`;
    showDetail(symbol);
  }
});

load();
