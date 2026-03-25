"""
dxf_to_csv.py — Extract stope geometry from a DXF file to CSV.

Handles two DXF formats:
  1. External polygon-mesh (POLYLINE) — from third-party mining software
  2. OreVista wireframe (LINE + TEXT)  — from our own exporter

Usage:
  python dxf_to_csv.py <input.dxf> [output.csv]
"""

import sys
import csv
import re
import io
import ezdxf


def dxf_to_csv(dxf_path: str, csv_path: str | None = None) -> str:
    doc = ezdxf.readfile(dxf_path)
    msp = doc.modelspace()
    stopes = []

    # ── Format 1: POLYLINE mesh (external software) ──────────────────────────
    polylines = list(msp.query("POLYLINE"))
    if polylines:
        for i, entity in enumerate(polylines):
            layer = entity.dxf.layer
            # flags=192 are real mesh vertices; flags=128 are face-index entries
            real_verts = [v for v in entity.vertices if v.dxf.flags == 192]
            if not real_verts:
                continue
            xs = [v.dxf.location.x for v in real_verts]
            ys = [v.dxf.location.y for v in real_verts]
            zs = [v.dxf.location.z for v in real_verts]
            x_min, x_max = min(xs), max(xs)
            y_min, y_max = min(ys), max(ys)
            z_min, z_max = min(zs), max(zs)
            stopes.append({
                "stope_id":     f"Stope_{i + 1:04d}",
                "x_min":        round(x_min, 3),
                "x_max":        round(x_max, 3),
                "y_min":        round(y_min, 3),
                "y_max":        round(y_max, 3),
                "z_min":        round(z_min, 3),
                "z_max":        round(z_max, 3),
                "x_centroid":   round((x_min + x_max) / 2, 3),
                "y_centroid":   round((y_min + y_max) / 2, 3),
                "z_centroid":   round((z_min + z_max) / 2, 3),
                "vertex_count": len(real_verts),
                "layer":        layer,
            })

    # ── Format 2: OreVista wireframe (LINE + TEXT) ────────────────────────────
    else:
        text_map: dict[tuple, tuple] = {}
        for entity in msp.query("TEXT"):
            label = entity.dxf.text.strip()
            m = re.match(r"(Stope_\d+)\s+([\d.]+)g/t", label)
            if not m:
                continue
            ins = entity.dxf.insert
            text_map[(round(ins.x, 1), round(ins.y, 1))] = (m.group(1), float(m.group(2)))

        box_coords: dict[tuple, dict] = {}
        for entity in msp.query("LINE"):
            s, e = entity.dxf.start, entity.dxf.end
            layer = entity.dxf.layer
            key = (round(min(s.x, e.x), 0), round(min(s.y, e.y), 0),
                   round(min(s.z, e.z), 0), layer)
            if key not in box_coords:
                box_coords[key] = {"xs": set(), "ys": set(), "zs": set(), "layer": layer}
            bc = box_coords[key]
            bc["xs"].update([round(s.x, 4), round(e.x, 4)])
            bc["ys"].update([round(s.y, 4), round(e.y, 4)])
            bc["zs"].update([round(s.z, 4), round(e.z, 4)])

        for bc in box_coords.values():
            xs, ys, zs = sorted(bc["xs"]), sorted(bc["ys"]), sorted(bc["zs"])
            if len(xs) < 2 or len(ys) < 2 or len(zs) < 2:
                continue
            x_min, x_max = xs[0], xs[-1]
            y_min, y_max = ys[0], ys[-1]
            z_min, z_max = zs[0], zs[-1]
            cx = round((x_min + x_max) / 2, 1)
            cy = round((y_min + y_max) / 2, 1)
            stope_id, avg_grade = text_map.get((cx, cy), (None, None))
            stopes.append({
                "stope_id":     stope_id or f"Stope_{len(stopes)+1:04d}",
                "x_min":        x_min, "x_max": x_max,
                "y_min":        y_min, "y_max": y_max,
                "z_min":        z_min, "z_max": z_max,
                "x_centroid":   cx,
                "y_centroid":   cy,
                "z_centroid":   round((z_min + z_max) / 2, 3),
                "avg_grade_gt": avg_grade,
                "layer":        bc["layer"],
            })
        stopes.sort(key=lambda s: s["stope_id"])

    # ── Write CSV ─────────────────────────────────────────────────────────────
    output = io.StringIO()
    if stopes:
        writer = csv.DictWriter(output, fieldnames=list(stopes[0].keys()))
        writer.writeheader()
        writer.writerows(stopes)

    csv_text = output.getvalue()
    if csv_path:
        with open(csv_path, "w", newline="", encoding="utf-8") as f:
            f.write(csv_text)
        print(f"Wrote {len(stopes)} stopes to {csv_path}")
    else:
        print(csv_text)

    return csv_text


def parse_dxf_stopes(dxf_path: str) -> list[dict]:
    """
    Parse a DXF file and return stope geometry as a list of dicts
    suitable for JSON serialisation and 3D visualisation.
    Each dict has: stope_id, x_min, x_max, y_min, y_max, z_min, z_max,
                   avg_grade (0 if unknown), layer.
    """
    doc = ezdxf.readfile(dxf_path)
    msp = doc.modelspace()
    stopes = []

    polylines = list(msp.query("POLYLINE"))
    if polylines:
        for i, entity in enumerate(polylines):
            real_verts = [v for v in entity.vertices if v.dxf.flags == 192]
            if not real_verts:
                continue
            xs = [v.dxf.location.x for v in real_verts]
            ys = [v.dxf.location.y for v in real_verts]
            zs = [v.dxf.location.z for v in real_verts]
            stopes.append({
                "stope_id":  f"Ref_{i + 1:04d}",
                "x_min": round(min(xs), 3), "x_max": round(max(xs), 3),
                "y_min": round(min(ys), 3), "y_max": round(max(ys), 3),
                "z_min": round(min(zs), 3), "z_max": round(max(zs), 3),
                "vertices": [[round(v.dxf.location.x, 3),
                               round(v.dxf.location.y, 3),
                               round(v.dxf.location.z, 3)] for v in real_verts],
                "avg_grade": 0.0,
                "layer": entity.dxf.layer,
            })
    else:
        # OreVista wireframe format — reuse existing logic
        csv_text = dxf_to_csv(dxf_path)
        import csv as _csv
        for row in _csv.DictReader(io.StringIO(csv_text)):
            stopes.append({
                "stope_id":  row.get("stope_id", ""),
                "x_min": float(row["x_min"]), "x_max": float(row["x_max"]),
                "y_min": float(row["y_min"]), "y_max": float(row["y_max"]),
                "z_min": float(row["z_min"]), "z_max": float(row["z_max"]),
                "avg_grade": float(row.get("avg_grade_gt") or 0),
                "layer": row.get("layer", ""),
            })

    return stopes


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python dxf_to_csv.py <input.dxf> [output.csv]")
        sys.exit(1)
    dxf_to_csv(sys.argv[1], sys.argv[2] if len(sys.argv) >= 3 else None)
