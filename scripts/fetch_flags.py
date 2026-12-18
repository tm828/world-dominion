"""
Download small SVG flags for every Natural Earth admin-0 entity into public/flags/<adm0_a3>.svg.
Falls back to a generated code badge when no flag is available. Run once at build time;
the game itself never calls the network.
"""
from __future__ import annotations

import time
import urllib.request
from pathlib import Path

import shapefile

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "10m_cultural" / "10m_cultural" / "ne_10m_admin_0_countries"
OUT = ROOT / "public" / "flags"
OUT.mkdir(parents=True, exist_ok=True)

MANUAL = {"KOS": "xk"}
PALETTE = ["#1f3a5f", "#3d2c4f", "#1f4a3d", "#4a3423", "#2c3e50", "#4a1f2a", "#33421f", "#3a2f1f"]


def valid_iso2(v) -> str:
    v = str(v or "").strip().upper()
    return v if len(v) == 2 and v.isalpha() else ""


def fallback_svg(a3: str, name: str) -> str:
    bg = PALETTE[sum(ord(c) for c in a3) % len(PALETTE)]
    label = a3[:3].upper()
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40">'
        f'<rect width="60" height="40" fill="{bg}"/>'
        f'<rect x="1.5" y="1.5" width="57" height="37" fill="none" stroke="#d9a441" stroke-opacity=".55" stroke-width="1"/>'
        f'<text x="30" y="26" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="15" font-weight="700" fill="#e9dcc0" letter-spacing="1">{label}</text>'
        "</svg>"
    )


def main():
    r0 = shapefile.Reader(str(SRC))
    ok = 0
    fb = 0
    for sr in r0.iterShapeRecords():
        rec = sr.record.as_dict()
        a3 = str(rec["ADM0_A3"]).strip()
        name = str(rec["ADMIN"])
        iso2 = valid_iso2(rec.get("ISO_A2_EH")) or valid_iso2(rec.get("ISO_A2"))
        iso2 = MANUAL.get(a3, iso2)
        target = OUT / f"{a3.lower()}.svg"
        if target.exists() and target.stat().st_size > 100:
            continue
        data = None
        if iso2:
            try:
                req = urllib.request.Request(
                    f"https://flagcdn.com/{iso2.lower()}.svg",
                    headers={"User-Agent": "world-dominion-build/1.0"},
                )
                with urllib.request.urlopen(req, timeout=15) as resp:
                    if resp.status == 200:
                        raw = resp.read()
                        if b"<svg" in raw[:400]:
                            data = raw.decode("utf-8", "replace")
            except Exception:
                data = None
        if data:
            target.write_text(data, encoding="utf-8")
            ok += 1
        else:
            target.write_text(fallback_svg(a3, name), encoding="utf-8")
            fb += 1
        time.sleep(0.02)
    print(f"[flags] downloaded={ok} fallback={fb} total={ok+fb}")


if __name__ == "__main__":
    main()
