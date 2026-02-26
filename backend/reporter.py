"""
reporter.py — Generate summary statistics for a stope run.
"""


def generate_summary(stopes: list[dict]) -> dict:
    """Return aggregate metrics for all economic stopes in this run."""
    if not stopes:
        return {
            "total_stopes":     0,
            "total_tonnes":     0.0,
            "total_volume_m3":  0.0,
            "total_gold_grams": 0.0,
            "total_gold_oz":    0.0,
            "avg_grade_gt":     0.0,
            "max_grade_gt":     0.0,
            "cutoff_grade_used": None,
        }

    total_tonnes     = sum(s["tonnes"]     for s in stopes)
    total_gold_grams = sum(s["gold_grams"] for s in stopes)
    total_gold_oz    = sum(s["gold_oz"]    for s in stopes)
    total_volume     = sum(s["volume"]     for s in stopes)

    # Tonnes-weighted average grade across all stopes
    if total_tonnes > 0:
        avg_grade = total_gold_grams / total_tonnes
    else:
        avg_grade = 0.0

    max_grade = max(s["avg_grade"] for s in stopes)

    return {
        "total_stopes":      len(stopes),
        "total_tonnes":      round(total_tonnes,     0),
        "total_volume_m3":   round(total_volume,     0),
        "total_gold_grams":  round(total_gold_grams, 0),
        "total_gold_oz":     round(total_gold_oz,    2),
        "avg_grade_gt":      round(avg_grade,        4),
        "max_grade_gt":      round(max_grade,        4),
        "cutoff_grade_used": stopes[0]["cutoff_used"] if stopes else None,
    }
