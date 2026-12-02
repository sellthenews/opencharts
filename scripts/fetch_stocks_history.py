#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Swapwick contributors
"""Build static daily OHLCV for the hybrid stock charts.

USA: S&P 500 names and GICS sectors from Wikipedia, prices from yfinance.
Europe: STOXX Europe 50, preferring a liquid USD ADR when one does not collide
with a US ticker, otherwise the Yahoo ticker for that listing.
Poland: WIG20 constituents plus XTB. History is read from Stooq (about 1.5s
between requests). If Stooq answers with a browser check, yfinance `.WA` is
used so the files can still be generated.

No API key is read or written. Output:
  public/data/stocks/{SYMBOL}.json
  public/data/stocks-index.json

    python3 scripts/fetch_stocks_history.py
    python3 scripts/fetch_stocks_history.py --years 10
"""

from __future__ import annotations

import argparse
import json
import re
import time
import unicodedata
from datetime import datetime, timezone
from io import StringIO
from pathlib import Path

import pandas as pd
import requests
import yfinance as yf

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "public" / "data" / "stocks"
INDEX_PATH = ROOT / "public" / "data" / "stocks-index.json"
UA = "Swapwick/0.2 (https://swapwick.com/; stocks-history)"
SESSION = requests.Session()
SESSION.headers["User-Agent"] = UA

GICS = {
    "information technology": "Technology",
    "technology": "Technology",
    "financials": "Financials",
    "financial services": "Financials",
    "health care": "Healthcare",
    "healthcare": "Healthcare",
    "energy": "Energy",
    "consumer discretionary": "Consumer Cyclical",
    "consumer cyclical": "Consumer Cyclical",
    "consumer staples": "Consumer Defensive",
    "consumer defensive": "Consumer Defensive",
    "industrials": "Industrials",
    "materials": "Basic Materials",
    "basic materials": "Basic Materials",
    "utilities": "Utilities",
    "communication services": "Communication Services",
    "real estate": "Real Estate",
}

SUPERSECTOR = {
    "technology": "Technology",
    "banks": "Financials",
    "insurance": "Financials",
    "financial services": "Financials",
    "healthcare": "Healthcare",
    "health care": "Healthcare",
    "energy": "Energy",
    "food, beverage and tobacco": "Consumer Defensive",
    "personal care, drug and grocery stores": "Consumer Defensive",
    "consumer products and services": "Consumer Cyclical",
    "retail": "Consumer Cyclical",
    "automobiles and parts": "Consumer Cyclical",
    "travel and leisure": "Consumer Cyclical",
    "industrial goods and services": "Industrials",
    "construction and materials": "Industrials",
    "chemicals": "Basic Materials",
    "basic resources": "Basic Materials",
    "utilities": "Utilities",
    "telecommunications": "Communication Services",
    "media": "Communication Services",
    "real estate": "Real Estate",
}

# (local ticker, country) -> (chart symbol, currency). ADR when it is liquid and not a US ticker.
EU_SYMBOL = {
    ("ABBN", "Switzerland"): ("ABBNY", "USD"),
    ("AI", "France"): ("AI.PA", "EUR"),
    ("AIR", "France"): ("AIR.PA", "EUR"),
    ("ALV", "Germany"): ("ALV.DE", "EUR"),
    ("ABI", "Belgium"): ("BUD", "USD"),
    ("ASML", "Netherlands"): ("ASML", "USD"),
    ("AZN", "United Kingdom"): ("AZN", "USD"),
    ("CS", "France"): ("CS.PA", "EUR"),
    ("SAN", "Spain"): ("SAN", "USD"),
    ("BARC", "United Kingdom"): ("BCS", "USD"),
    ("BBVA", "Spain"): ("BBVA", "USD"),
    ("BNP", "France"): ("BNP.PA", "EUR"),
    ("BP.", "United Kingdom"): ("BP", "USD"),
    ("BP", "United Kingdom"): ("BP", "USD"),
    ("BATS", "United Kingdom"): ("BTI", "USD"),
    ("CFR", "Switzerland"): ("CFR.SW", "CHF"),
    ("DTE", "Germany"): ("DTE.DE", "EUR"),
    ("ENEL", "Italy"): ("ENEL.MI", "EUR"),
    ("EL", "France"): ("EL.PA", "EUR"),
    ("GSK", "United Kingdom"): ("GSK", "USD"),
    ("RMS", "France"): ("RMS.PA", "EUR"),
    ("HSBA", "United Kingdom"): ("HSBC", "USD"),
    ("IBE", "Spain"): ("IBE.MC", "EUR"),
    ("INGA", "Netherlands"): ("ING", "USD"),
    ("ISP", "Italy"): ("ISP.MI", "EUR"),
    ("OR", "France"): ("OR.PA", "EUR"),
    ("LSEG", "United Kingdom"): ("LSEG.L", "GBP"),
    ("MC", "France"): ("MC.PA", "EUR"),
    ("MUV2", "Germany"): ("MUV2.DE", "EUR"),
    ("NG.", "United Kingdom"): ("NGG", "USD"),
    ("NG", "United Kingdom"): ("NGG", "USD"),
    ("NESN", "Switzerland"): ("NESN.SW", "CHF"),
    ("NOVN", "Switzerland"): ("NVS", "USD"),
    ("NOVO B", "Denmark"): ("NVO", "USD"),
    ("REL", "United Kingdom"): ("RELX", "USD"),
    ("RHM", "Germany"): ("RHM.DE", "EUR"),
    ("RIO", "United Kingdom"): ("RIO", "USD"),
    ("ROP", "Switzerland"): ("RHHBY", "USD"),
    ("RR.", "United Kingdom"): ("RR.L", "GBP"),
    ("RR", "United Kingdom"): ("RR.L", "GBP"),
    ("SAF", "France"): ("SAF.PA", "EUR"),
    ("SAN", "France"): ("SNY", "USD"),
    ("SAP", "Germany"): ("SAP", "USD"),
    ("SU", "France"): ("SU.PA", "EUR"),
    ("SHEL", "United Kingdom"): ("SHEL", "USD"),
    ("SIE", "Germany"): ("SIE.DE", "EUR"),
    ("ENR", "Germany"): ("ENR.DE", "EUR"),
    ("TTE", "France"): ("TTE", "USD"),
    ("UBSG", "Switzerland"): ("UBS", "USD"),
    ("UCG", "Italy"): ("UCG.MI", "EUR"),
    ("ULVR", "United Kingdom"): ("UL", "USD"),
    ("DG", "France"): ("DG.PA", "EUR"),
    ("ZURN", "Switzerland"): ("ZURN.SW", "CHF"),
}

SUFFIX = {
    "Germany": ".DE",
    "France": ".PA",
    "Netherlands": ".AS",
    "Belgium": ".BR",
    "United Kingdom": ".L",
    "Switzerland": ".SW",
    "Italy": ".MI",
    "Spain": ".MC",
    "Denmark": ".CO",
    "Finland": ".HE",
    "Sweden": ".ST",
    "Norway": ".OL",
    "Portugal": ".LS",
    "Austria": ".VI",
    "Ireland": ".IR",
}

CURRENCY = {".DE": "EUR", ".PA": "EUR", ".AS": "EUR", ".BR": "EUR", ".MI": "EUR", ".MC": "EUR", ".HE": "EUR", ".VI": "EUR", ".IR": "EUR", ".L": "GBP", ".SW": "CHF", ".CO": "DKK", ".ST": "SEK", ".OL": "NOK", ".LS": "EUR"}

# fragment in the Wikipedia name -> GPW ticker, display name, sector, extra Yahoo candidates
WIG = [
    ("pko", "PKO", "PKO BP", "Financials", ["PKO.WA"]),
    ("orlen", "PKN", "PKN Orlen", "Energy", ["PKN.WA"]),
    ("pekao", "PEO", "Pekao", "Financials", ["PEO.WA"]),
    ("kghm", "KGH", "KGHM", "Basic Materials", ["KGH.WA"]),
    ("pzu", "PZU", "PZU", "Financials", ["PZU.WA"]),
    ("lpp", "LPP", "LPP", "Consumer Cyclical", ["LPP.WA"]),
    ("erste", "SPL", "Erste Bank Polska", "Financials", ["SPL.WA", "EBP.WA"]),
    ("santander", "SPL", "Erste Bank Polska", "Financials", ["SPL.WA", "EBP.WA"]),
    ("allegro", "ALE", "Allegro", "Consumer Cyclical", ["ALE.WA"]),
    ("cd projekt", "CDR", "CD Projekt", "Communication Services", ["CDR.WA"]),
    ("dino", "DNP", "Dino", "Consumer Defensive", ["DNP.WA"]),
    ("mbank", "MBK", "mBank", "Financials", ["MBK.WA"]),
    ("zabka", "ZAB", "Żabka", "Consumer Defensive", ["ZAB.WA", "ZABKA.WA"]),
    ("alior", "ALR", "Alior Bank", "Financials", ["ALR.WA"]),
    ("kety", "KTY", "Grupa Kęty", "Basic Materials", ["KTY.WA"]),
    ("tauron", "TPE", "Tauron", "Utilities", ["TPE.WA"]),
    ("pge", "PGE", "PGE", "Utilities", ["PGE.WA"]),
    ("budimex", "BDX", "Budimex", "Industrials", ["BDX.WA"]),
    ("kruk", "KRU", "Kruk", "Financials", ["KRU.WA"]),
    ("pepco", "PCO", "Pepco", "Consumer Cyclical", ["PCO.WA"]),
    ("modivo", "CCC", "Modivo", "Consumer Cyclical", ["CCC.WA", "MDV.WA"]),
    ("ccc", "CCC", "Modivo", "Consumer Cyclical", ["CCC.WA"]),
    ("xtb", "XTB", "XTB", "Financials", ["XTB.WA"]),
]


def sector_of(raw: str, table: dict[str, str]) -> str:
    key = re.sub(r"\s+", " ", raw.strip().lower())
    if key not in table:
        raise SystemExit(f"Unknown sector: {raw}")
    return table[key]


def wiki(url: str) -> str:
    res = SESSION.get(url, timeout=40)
    res.raise_for_status()
    return res.text


def clean_symbol(raw: str) -> str:
    text = re.sub(r"\[[^\]]*\]", "", raw).strip().upper()
    text = text.replace(" ", "")
    if re.fullmatch(r"[A-Z]+\.[A-Z]", text):
        return text.replace(".", "-")
    return text


def sp500() -> list[dict]:
    tables = pd.read_html(StringIO(wiki("https://en.wikipedia.org/wiki/List_of_S%26P_500_companies")))
    frame = next(t for t in tables if "Symbol" in t.columns and "GICS Sector" in t.columns)
    rows = []
    seen = set()
    for _, rec in frame.iterrows():
        symbol = clean_symbol(str(rec["Symbol"]))
        if not symbol or symbol in seen or symbol in {"NAN"}:
            continue
        seen.add(symbol)
        rows.append(
            {
                "symbol": symbol,
                "name": re.sub(r"\s+", " ", str(rec["Security"]).strip()),
                "region": "USA",
                "sector": sector_of(str(rec["GICS Sector"]), GICS),
                "currency": "USD",
                "source": "S&P 500",
                "_yf": symbol,
                "_stooq": None,
            }
        )
    if len(rows) < 490:
        raise SystemExit(f"S&P 500 list is short: {len(rows)}")
    return rows


def eu50(taken: set[str]) -> list[dict]:
    html = wiki("https://en.wikipedia.org/wiki/STOXX_Europe_50")
    tables = pd.read_html(StringIO(html))
    frame = None
    for table in tables:
        cols = {str(c).strip().lower() for c in table.columns}
        if "ticker" in cols and "country" in cols and len(table) >= 40:
            frame = table
            break
    if frame is None:
        raise SystemExit("STOXX Europe 50 table was not found")
    frame.columns = [str(c).strip() for c in frame.columns]
    rows = []
    for _, rec in frame.iterrows():
        company = re.sub(r"\s+", " ", str(rec["Company"]).strip())
        ticker = re.sub(r"\s+", " ", str(rec["Ticker"]).strip()).upper()
        country = str(rec["Country"]).strip()
        supersector = str(rec.get("Supersector", "")).strip()
        mapped = EU_SYMBOL.get((ticker, country))
        if mapped:
            symbol, currency = mapped
        else:
            local = ticker.replace(" ", "-").rstrip(".")
            suffix = SUFFIX.get(country, "")
            symbol = f"{local}{suffix}" if suffix else local
            currency = CURRENCY.get(suffix, "EUR")
        if symbol.upper() in taken:
            local = ticker.replace(" ", "-").rstrip(".")
            suffix = SUFFIX.get(country, "")
            symbol = f"{local}{suffix}" if suffix else f"{local}.EU"
            currency = CURRENCY.get(suffix, currency)
        rows.append(
            {
                "symbol": symbol,
                "name": company,
                "region": "EU",
                "sector": sector_of(supersector, SUPERSECTOR),
                "currency": currency,
                "source": "STOXX 50",
                "_yf": symbol,
                "_stooq": None,
            }
        )
    if len(rows) < 45:
        raise SystemExit(f"STOXX 50 list is short: {len(rows)}")
    return rows


def fold(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"\([^)]*\)", " ", text)
    text = re.sub(r"\[[^\]]*\]", " ", text)
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def wig20() -> list[dict]:
    html = wiki("https://en.wikipedia.org/wiki/WIG20")
    start = html.find('id="Composition"')
    end = html.find('id="Investing_in_WIG20"')
    block = html[start : end if end > start else start + 40000]
    names = []
    for item in re.findall(r"<li[^>]*>(.*?)</li>", block, flags=re.S):
        text = re.sub(r"<[^>]+>", "", item)
        text = re.sub(r"\s+", " ", text).strip()
        if text:
            names.append(text)
    if len(names) < 15:
        names = [row[2] for row in WIG if row[1] != "XTB"]
    rows = []
    seen = set()
    for name in names:
        folded = fold(name)
        hit = next((row for row in WIG if row[0] in folded), None)
        if not hit or hit[1] in seen:
            print(f"WIG20 name not mapped, skipped: {name}")
            continue
        seen.add(hit[1])
        rows.append(
            {
                "symbol": hit[1],
                "name": re.sub(r"\s+", " ", re.sub(r"\[[^\]]*\]", "", name)).strip(),
                "region": "PL",
                "sector": hit[3],
                "currency": "PLN",
                "source": "GPW",
                "_yf": hit[4][0],
                "_yf_alts": hit[4],
                "_stooq": hit[1].lower(),
            }
        )
    if "XTB" not in seen:
        xtb = next(row for row in WIG if row[1] == "XTB")
        rows.append(
            {
                "symbol": "XTB",
                "name": "XTB",
                "region": "PL",
                "sector": "Financials",
                "currency": "PLN",
                "source": "GPW",
                "_yf": "XTB.WA",
                "_yf_alts": ["XTB.WA"],
                "_stooq": "xtb",
            }
        )
    if len(rows) < 20:
        raise SystemExit(f"WIG20 list is short: {len(rows)}")
    return rows


def bar_time(ts: pd.Timestamp) -> int:
    day = ts.date()
    return int(datetime(day.year, day.month, day.day, tzinfo=timezone.utc).timestamp())


def frame_to_payload(symbol: str, currency: str, frame: pd.DataFrame) -> dict | None:
    if frame is None or frame.empty:
        return None
    cols = {str(c).lower(): c for c in frame.columns}
    need = ("open", "high", "low", "close")
    if any(n not in cols for n in need):
        return None
    t, o, h, l, c, v = [], [], [], [], [], []
    for ts, rec in frame.iterrows():
        try:
            stamp = bar_time(pd.Timestamp(ts))
        except (TypeError, ValueError):
            continue
        op, hi, lo, cl = (rec[cols[n]] for n in need)
        if any(pd.isna(x) for x in (op, hi, lo, cl)):
            continue
        op, hi, lo, cl = (round(float(x), 4) for x in (op, hi, lo, cl))
        if min(op, hi, lo, cl) <= 0 or hi < lo:
            continue
        vol = rec[cols["volume"]] if "volume" in cols else 0
        vol = 0 if pd.isna(vol) else max(0, int(float(vol)))
        t.append(stamp)
        o.append(op)
        h.append(hi)
        l.append(lo)
        c.append(cl)
        v.append(vol)
    if len(t) < 20:
        return None
    order = sorted(range(len(t)), key=lambda i: t[i])
    seen = set()
    nt, no, nh, nl, nc, nv = [], [], [], [], [], []
    for i in order:
        if t[i] in seen:
            continue
        seen.add(t[i])
        nt.append(t[i])
        no.append(o[i])
        nh.append(h[i])
        nl.append(l[i])
        nc.append(c[i])
        nv.append(v[i])
    return {"symbol": symbol, "currency": currency, "t": nt, "o": no, "h": nh, "l": nl, "c": nc, "v": nv}


def download_yahoo(symbols: list[str]) -> dict[str, pd.DataFrame]:
    out: dict[str, pd.DataFrame] = {}
    for start in range(0, len(symbols), 40):
        chunk = symbols[start : start + 40]
        try:
            df = yf.download(
                chunk,
                period="max",
                interval="1d",
                auto_adjust=False,
                actions=False,
                group_by="ticker",
                threads=True,
                progress=False,
            )
        except Exception as exc:  # noqa: BLE001
            print(f"yfinance batch failed ({chunk[0]}…): {exc}")
            continue
        if df is None or df.empty:
            continue
        if isinstance(df.columns, pd.MultiIndex):
            level = 0 if set(map(str, df.columns.get_level_values(0))) & set(chunk) else 1
            have = df.columns.get_level_values(level).unique()
            for ticker in have:
                sub = df.xs(ticker, axis=1, level=level).dropna(how="all")
                out[str(ticker)] = sub
        elif len(chunk) == 1:
            out[chunk[0]] = df.dropna(how="all")
        time.sleep(0.4)
    return out


def stooq_frame(symbol: str) -> pd.DataFrame | None:
    for host in ("https://stooq.com", "https://stooq.pl"):
        url = f"{host}/q/d/l/?s={symbol}.pl&i=d"
        try:
            res = SESSION.get(url, timeout=30)
        except requests.RequestException:
            continue
        text = res.text
        if res.status_code != 200 or "<html" in text[:200].lower() or "Date" not in text[:40]:
            continue
        frame = pd.read_csv(StringIO(text))
        frame = frame.rename(columns={c: str(c).strip().lower() for c in frame.columns})
        if "date" not in frame.columns:
            continue
        frame["date"] = pd.to_datetime(frame["date"], errors="coerce", utc=True)
        frame = frame.dropna(subset=["date"]).set_index("date")
        return frame
    return None


def write_payload(payload: dict) -> None:
    path = OUT_DIR / f"{payload['symbol']}.json"
    path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")


def trim_to(limit: int) -> tuple[int, int]:
    files = list(OUT_DIR.glob("*.json"))
    total = sum(p.stat().st_size for p in files)
    years = 40
    while total > limit and years > 4:
        years -= 1
        cutoff = int(datetime.now(timezone.utc).timestamp()) - years * 365 * 86400
        for path in files:
            data = json.loads(path.read_text(encoding="utf-8"))
            keep = [i for i, stamp in enumerate(data["t"]) if stamp >= cutoff]
            if not keep or keep[0] == 0:
                continue
            start = keep[0]
            for key in ("t", "o", "h", "l", "c", "v"):
                data[key] = data[key][start:]
            path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
        total = sum(p.stat().st_size for p in files)
    return years, total


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--years", type=int, default=0, help="Keep this many years (0 = as long as the download, then cap the directory)")
    parser.add_argument("--max-bytes", type=int, default=36_000_000)
    args = parser.parse_args()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    usa = sp500()
    taken = {row["symbol"].upper() for row in usa}
    europe = eu50(taken)
    taken.update(row["symbol"].upper() for row in europe)
    poland = []
    for row in wig20():
        # BDX is already Becton Dickinson in the S&P list. Keep the GPW name on the .WA ticker.
        if row["symbol"].upper() in taken:
            row["symbol"] = f"{row['symbol']}.WA"
            row["_yf"] = row["symbol"]
            row["_yf_alts"] = [row["symbol"]]
        if row["symbol"].upper() in taken:
            print(f"skip duplicate symbol {row['symbol']}")
            continue
        taken.add(row["symbol"].upper())
        poland.append(row)
    print(f"lists: USA {len(usa)}  EU {len(europe)}  PL {len(poland)}")

    yahoo_rows = usa + europe
    frames = download_yahoo([row["_yf"] for row in yahoo_rows])
    kept = []
    for row in yahoo_rows:
        payload = frame_to_payload(row["symbol"], row["currency"], frames.get(row["_yf"]))
        if not payload:
            print(f"no Yahoo history: {row['symbol']}")
            continue
        write_payload(payload)
        kept.append(row)

    for row in poland:
        time.sleep(1.5)
        frame = stooq_frame(row["_stooq"])
        source = "stooq"
        if frame is None:
            source = "yfinance"
            for candidate in row.get("_yf_alts") or [row["_yf"]]:
                alt = download_yahoo([candidate])
                frame = alt.get(candidate)
                if frame is not None and not frame.empty:
                    row["_yf"] = candidate
                    break
        payload = frame_to_payload(row["symbol"], row["currency"], frame) if frame is not None else None
        if not payload:
            print(f"no GPW history: {row['symbol']}")
            continue
        write_payload(payload)
        kept.append(row)
        print(f"PL {row['symbol']} via {source} ({len(payload['t'])} bars)")

    if args.years > 0:
        cutoff = int(datetime.now(timezone.utc).timestamp()) - args.years * 365 * 86400
        for path in OUT_DIR.glob("*.json"):
            data = json.loads(path.read_text(encoding="utf-8"))
            keep = [i for i, stamp in enumerate(data["t"]) if stamp >= cutoff]
            if not keep:
                continue
            start = keep[0]
            for key in ("t", "o", "h", "l", "c", "v"):
                data[key] = data[key][start:]
            path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
        span, total = args.years, sum(p.stat().st_size for p in OUT_DIR.glob("*.json"))
    else:
        span, total = trim_to(args.max_bytes)

    symbols = []
    have = {p.stem.upper() for p in OUT_DIR.glob("*.json")}
    for row in kept:
        if row["symbol"].upper() not in have:
            continue
        symbols.append({k: row[k] for k in ("symbol", "name", "region", "sector", "currency", "source")})
    symbols.sort(key=lambda r: ({"USA": 0, "EU": 1, "PL": 2}[r["region"]], r["symbol"]))
    INDEX_PATH.write_text(
        json.dumps({"updated": datetime.now(timezone.utc).date().isoformat(), "symbols": symbols}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"wrote {len(symbols)} symbols, about {span} years, {total / 1_000_000:.1f} MB")


if __name__ == "__main__":
    main()
