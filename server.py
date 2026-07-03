from __future__ import annotations

import json
import time
import urllib.parse
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


ROOT = Path(__file__).resolve().parent
STATIC_ROOT = ROOT / "static"
# Binance's primary API can return 451 in some regions. This official public
# market-data mirror keeps the local dashboard usable for read-only quotes.
BINANCE_API = "https://data-api.binance.vision"
BINANCE_WEB = "https://www.binance.com"
REQUEST_TIMEOUT = 12
CACHE_TTL_SECONDS = 45

cache: dict[str, tuple[float, object]] = {}


def get_json(url: str, cache_key: str | None = None, ttl: int = CACHE_TTL_SECONDS):
    key = cache_key or url
    now = time.time()
    if key in cache and now - cache[key][0] < ttl:
        return cache[key][1]

    request = urllib.request.Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "Codex Binance Briefing/1.0",
        },
    )
    with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
        payload = json.loads(response.read().decode("utf-8"))
    cache[key] = (now, payload)
    return payload


def pct(value) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def public_symbol(symbol: str) -> bool:
    blocked_suffixes = ("UPUSDT", "DOWNUSDT", "BULLUSDT", "BEARUSDT")
    return symbol.endswith("USDT") and not symbol.endswith(blocked_suffixes)


def ticker_payload():
    tickers = get_json(
        f"{BINANCE_API}/api/v3/ticker/24hr",
        "spot_24hr_full",
    )
    rows = [row for row in tickers if public_symbol(row.get("symbol", ""))]
    for row in rows:
        row["quoteVolumeNumber"] = pct(row.get("quoteVolume"))
        row["priceChangePercentNumber"] = pct(row.get("priceChangePercent"))

    by_volume = sorted(rows, key=lambda item: item["quoteVolumeNumber"], reverse=True)[:10]
    liquid_rows = [row for row in rows if row["quoteVolumeNumber"] >= 1_000_000]
    by_gain = sorted(liquid_rows, key=lambda item: item["priceChangePercentNumber"], reverse=True)[:10]

    return {
        "generatedAt": int(time.time() * 1000),
        "scope": "Binance Spot USDT trading pairs, 24h rolling window",
        "filters": "USDT spot pairs only; leveraged-token suffixes are excluded; gainers require quote volume >= 1,000,000 USDT.",
        "volumeTop": by_volume,
        "gainersTop": by_gain,
    }


def announcements_payload():
    # Catalog 48 is Binance's public announcement category for new cryptocurrency listings.
    url = (
        f"{BINANCE_WEB}/bapi/composite/v1/public/cms/article/catalog/list/query?"
        + urllib.parse.urlencode({"catalogId": "48", "pageNo": "1", "pageSize": "12"})
    )
    try:
        payload = get_json(url, "listing_announcements", ttl=15 * 60)
        articles = payload.get("data", {}).get("articles", [])
    except Exception:
        articles = []

    normalized = []
    for article in articles:
        release_ms = article.get("releaseDate") or article.get("publishDate")
        normalized.append(
            {
                "title": article.get("title", ""),
                "code": article.get("code", ""),
                "url": f"{BINANCE_WEB}/en/support/announcement/{article.get('code', '')}",
                "releaseDate": release_ms,
            }
        )

    return {
        "generatedAt": int(time.time() * 1000),
        "scope": "Binance official announcement feed: New Cryptocurrency Listing",
        "items": normalized,
    }


def detail_payload(symbol: str):
    safe_symbol = "".join(ch for ch in symbol.upper() if ch.isalnum())
    ticker = get_json(
        f"{BINANCE_API}/api/v3/ticker/24hr?{urllib.parse.urlencode({'symbol': safe_symbol})}",
        f"ticker_{safe_symbol}",
    )
    order_book = get_json(
        f"{BINANCE_API}/api/v3/depth?{urllib.parse.urlencode({'symbol': safe_symbol, 'limit': 10})}",
        f"depth_{safe_symbol}",
        ttl=8,
    )
    klines = get_json(
        f"{BINANCE_API}/api/v3/klines?{urllib.parse.urlencode({'symbol': safe_symbol, 'interval': '1d', 'limit': 7})}",
        f"klines_{safe_symbol}",
        ttl=5 * 60,
    )

    return {
        "generatedAt": int(time.time() * 1000),
        "symbol": safe_symbol,
        "ticker": ticker,
        "orderBook": order_book,
        "dailyKlines": klines,
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STATIC_ROOT), **kwargs)

    def send_json(self, payload, status: int = 200):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/briefing":
            return self.send_json(ticker_payload())
        if parsed.path == "/api/listings":
            return self.send_json(announcements_payload())
        if parsed.path == "/api/detail":
            params = urllib.parse.parse_qs(parsed.query)
            symbol = params.get("symbol", ["BTCUSDT"])[0]
            try:
                return self.send_json(detail_payload(symbol))
            except Exception as exc:
                return self.send_json({"error": str(exc), "symbol": symbol.upper()}, 502)
        return super().do_GET()


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    print("Binance briefing running at http://127.0.0.1:8765", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
