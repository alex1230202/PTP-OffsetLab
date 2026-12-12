"""Independent, standard-library cross-check of the exported numerical evidence."""

from pathlib import Path
from statistics import median, quantiles, mean
from math import isclose
import csv

root = Path(__file__).resolve().parents[1] / "results"


def read(file):
    with (root / file).open() as f:
        return list(csv.DictReader(f))


def near(x, y):
    assert isclose(float(x), float(y), abs_tol=1e-6), (x, y)


runs = read("runs.csv")
checks = read("summary.csv")
assert len(runs) == 1400 and len(checks) == 28
for s in checks:
    group = [
        x for x in runs if (x["scenario"], x["method"]) == (s["scenario"], s["method"])
    ]
    assert len(group) == 50 and {int(x["seed"]) for x in group} == set(range(101, 151))
    for field in ["bias", "observed", "raw", "p95", "recovery", "lost", "rejected"]:
        v = [float(x[field]) for x in group if x[field]]
        if field == "recovery":
            near(len(v), s["recovered"])
        if v:
            near(median(v), s[field])
        else:
            assert not s[field]
        if field == "p95":
            dec = quantiles(v, n=10, method="inclusive")
            near(dec[0], s["p95_q10"])
            near(dec[-1], s["p95_q90"])
rows = read("timestamps.csv")
assert len(rows) == 480
previous = 0
for i, row in enumerate(rows):
    near(row["t"], i / 2)
    rate = float(row["drift"]) + previous
    if int(row["mask"]):
        assert not row["raw"] and not row["t2"]
        near(row["trim"], previous)
    else:
        a, b, c, d = [float(row[k]) for k in ("t1", "t2", "t3", "t4")]
        forward, backward = float(row["f"]), float(row["b"])
        near(row["raw"], ((b - a) + (c - d)) / 2)
        near(
            row["raw"],
            float(row["truth"])
            + rate * (forward + 150) / 1e6
            + (forward - backward) / 2,
        )
        near(row["rtt"], b - a + d - c)
    previous = float(row["trim"])
    if i < 479:
        near(
            rows[i + 1]["truth"],
            float(row["truth"])
            + rate * 0.010
            + (float(row["drift"]) + previous) * 0.490,
        )
x = next(
    x
    for x in runs
    if x["seed"] == "101" and x["method"] == "PI" and x["scenario"] == "calibrated"
)
truth = [float(x["truth"]) for x in rows[-120:]]
near(mean(truth), x["bias"])
near(quantiles(list(map(abs, truth)), n=100, method="inclusive")[94], x["p95"])
print("PASS: 480 epochs, 1400 runs, 28 groups")
