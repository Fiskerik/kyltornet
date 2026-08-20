#!/usr/bin/env python3
"""Generate the lightweight municipality boundary layer used by the map.

The input is SCB's CC0 "Digitala gränser" municipality shapefile in
SWEREF 99 TM (EPSG:3006).  The generated GeoJSON is WGS 84 (EPSG:4326) and
contains the municipalities currently included in Kyltornet's monitoring area.

Dependencies (kept out of the application runtime):
    pip install pyshp pyproj shapely

Run from the repository root:
    python scripts/generate-stockholm-boundaries.py

The SCB download is intentionally pinned to the current published filename;
pass --source-url when SCB publishes a newer file.
"""

from __future__ import annotations

import argparse
import json
import shutil
import tempfile
import urllib.request
import zipfile
from pathlib import Path
from typing import Any

import shapefile  # type: ignore[import-not-found]
from pyproj import Transformer  # type: ignore[import-not-found]
from shapely.geometry import mapping, shape  # type: ignore[import-not-found]
from shapely.ops import transform  # type: ignore[import-not-found]


SCB_SOURCE_URL = (
    "https://www.scb.se/contentassets/3443fea3fa6640f7a57ea15d9a372d33/"
    "shape_svenska_260225.zip"
)
DEFAULT_OUTPUT = Path("apps/web/public/stockholm-municipalities.geojson")

# The IDs match MONITORED_MUNICIPALITIES in packages/core/src/types.ts.
# Codes are SCB's current four-digit municipality codes.
MUNICIPALITIES: dict[str, tuple[str, str]] = {
    "0114": ("upplands-vasby", "Upplands Väsby"),
    "0115": ("vallentuna", "Vallentuna"),
    "0117": ("osteraker", "Österåker"),
    "0120": ("varmdo", "Värmdö"),
    "0123": ("jarfalla", "Järfälla"),
    "0125": ("ekero", "Ekerö"),
    "0126": ("huddinge", "Huddinge"),
    "0127": ("botkyrka", "Botkyrka"),
    "0128": ("salem", "Salem"),
    "0136": ("haninge", "Haninge"),
    "0138": ("tyreso", "Tyresö"),
    "0139": ("upplands-bro", "Upplands-Bro"),
    "0140": ("nykvarn", "Nykvarn"),
    "0160": ("taby", "Täby"),
    "0162": ("danderyd", "Danderyd"),
    "0163": ("sollentuna", "Sollentuna"),
    "0180": ("stockholm", "Stockholms stad"),
    "0181": ("sodertalje", "Södertälje"),
    "0182": ("nacka", "Nacka"),
    "0183": ("sundbyberg", "Sundbyberg"),
    "0184": ("solna", "Solna"),
    "0186": ("lidingo", "Lidingö"),
    "0187": ("vaxholm", "Vaxholm"),
    "0188": ("norrtalje", "Norrtälje"),
    "0191": ("sigtuna", "Sigtuna"),
    "0192": ("nynashamn", "Nynäshamn"),
    "0380": ("uppsala", "Uppsala"),
    "0484": ("eskilstuna", "Eskilstuna"),
    "0581": ("norrkoping", "Norrköping"),
    "1980": ("vasteras", "Västerås"),
    "2180": ("gavle", "Gävle"),
}

# A stable, reasonably colour-blind-friendly palette for the boundary lines.
COLORS = [
    "#1d4ed8",
    "#0f766e",
    "#7c3aed",
    "#c2410c",
    "#be123c",
    "#0369a1",
    "#a16207",
    "#047857",
    "#9333ea",
    "#b91c1c",
    "#4338ca",
    "#0e7490",
    "#15803d",
    "#b45309",
    "#9f1239",
    "#2563eb",
    "#a21caf",
    "#166534",
    "#ea580c",
    "#4f46e5",
    "#0d9488",
    "#6d28d9",
    "#0284c7",
    "#ca8a04",
    "#e11d48",
    "#059669",
    "#7f1d1d",
    "#115e59",
    "#4c1d95",
    "#854d0e",
    "#1e3a8a",
]
COLORS_BY_ID = {
    municipality_id: COLORS[index]
    for index, municipality_id in enumerate(item[0] for item in MUNICIPALITIES.values())
}


def download_and_find_shapefile(source_url: str, workdir: Path) -> Path:
    """Download SCB's outer zip and locate Kommun_Sweref99TM.shp."""

    archive = workdir / "shape_svenska.zip"
    urllib.request.urlretrieve(source_url, archive)

    extract_root = workdir / "extracted"
    extract_root.mkdir()
    with zipfile.ZipFile(archive) as outer:
        outer.extractall(extract_root)

    # The SCB package contains a zip per layer.  Extract nested archives too.
    for nested in sorted(extract_root.rglob("*.zip")):
        destination = nested.with_suffix("")
        destination.mkdir(exist_ok=True)
        with zipfile.ZipFile(nested) as inner:
            inner.extractall(destination)

    matches = list(extract_root.rglob("Kommun_Sweref99TM.shp"))
    if len(matches) != 1:
        raise RuntimeError(f"Expected one municipality shapefile, found {len(matches)}")
    return matches[0]


def local_shapefile(input_path: Path, workdir: Path) -> Path:
    """Accept either the .shp path or SCB's outer/nested zip for local runs."""

    if input_path.suffix.lower() == ".shp":
        return input_path

    extract_root = workdir / "local-extracted"
    extract_root.mkdir()
    with zipfile.ZipFile(input_path) as outer:
        outer.extractall(extract_root)
    for nested in sorted(extract_root.rglob("*.zip")):
        destination = nested.with_suffix("")
        destination.mkdir(exist_ok=True)
        with zipfile.ZipFile(nested) as inner:
            inner.extractall(destination)
    matches = list(extract_root.rglob("Kommun_Sweref99TM.shp"))
    if len(matches) != 1:
        raise RuntimeError(f"Expected one municipality shapefile, found {len(matches)}")
    return matches[0]


def generate(shapefile_path: Path, output: Path) -> None:
    transformer = Transformer.from_crs("EPSG:3006", "EPSG:4326", always_xy=True)
    # SCB's DBF text is encoded as Latin-1/Windows-1252 rather than UTF-8.
    reader = shapefile.Reader(str(shapefile_path), encoding="latin1")
    found: dict[str, dict[str, Any]] = {}

    for shape_record in reader.iterShapeRecords():
        properties = shape_record.record.as_dict()
        code = str(properties.get("KnKod", "")).zfill(4)
        if code not in MUNICIPALITIES:
            continue
        if code in found:
            raise RuntimeError(f"Duplicate SCB feature for municipality code {code}")

        municipality_id, expected_name = MUNICIPALITIES[code]
        source_name = str(properties.get("KnNamn", ""))
        if source_name != "Stockholm" and source_name != expected_name:
            raise RuntimeError(
                f"Unexpected SCB name for {code}: {source_name!r}; expected {expected_name!r}"
            )

        # SCB's layer is already cartographically simplified.  A 20 m topology-
        # preserving reduction keeps the web payload small without changing the
        # recognizable coast/island outlines.
        geometry = shape(shape_record.shape.__geo_interface__).simplify(
            20, preserve_topology=True
        )
        geometry = transform(transformer.transform, geometry)
        found[code] = {
            "type": "Feature",
            "properties": {
                "id": municipality_id,
                "name": expected_name,
                "code": code,
                "color": COLORS_BY_ID[municipality_id],
            },
            "geometry": mapping(geometry),
        }

    reader.close()

    missing = sorted(set(MUNICIPALITIES) - set(found))
    if missing:
        raise RuntimeError(f"Missing monitored municipalities: {', '.join(missing)}")
    if len(found) != len(MUNICIPALITIES):
        raise RuntimeError(f"Expected {len(MUNICIPALITIES)} municipalities, generated {len(found)}")

    feature_collection = {
        "type": "FeatureCollection",
        "features": [found[code] for code in MUNICIPALITIES],
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(
        json.dumps(feature_collection, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument(
        "--input",
        type=Path,
        help="Local SCB outer zip or Kommun_Sweref99TM.shp (skips download).",
    )
    parser.add_argument("--source-url", default=SCB_SOURCE_URL)
    args = parser.parse_args()

    with tempfile.TemporaryDirectory(prefix="kyltornet-scb-") as temporary:
        workdir = Path(temporary)
        source = local_shapefile(args.input, workdir) if args.input else download_and_find_shapefile(args.source_url, workdir)
        generate(source, args.output)
    print(f"Wrote {args.output} ({len(MUNICIPALITIES)} municipalities, EPSG:4326)")


if __name__ == "__main__":
    main()
