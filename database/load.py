"""Atomic load of the Notebook 04 validation snapshot. Run from the repo root."""
import os
from pathlib import Path
import psycopg
from psycopg.types.json import Jsonb

with psycopg.connect(os.environ["ADMIN_DATABASE_URL"], connect_timeout=15) as db:
    db.execute(Path("database/schema.sql").read_text())
    db.execute("DELETE FROM portfolio.validation")
    with Path("results/validation.csv").open("rb") as f:
        if f.readline().strip() != b"id,amount,payment_format,velocity,score,label,rank":
            raise ValueError("Unexpected export columns")
        with db.cursor().copy("COPY portfolio.validation FROM STDIN WITH (FORMAT CSV)") as copy:
            while chunk := f.read(262144):
                copy.write(chunk)
    count, positives, captured, top, last, formats = db.execute("""
        SELECT count(*), sum(label), sum(label) FILTER (WHERE rank<=239),
               sum(label) FILTER (WHERE rank<=1803), max(rank),
               array_agg(DISTINCT payment_format ORDER BY payment_format)
        FROM portfolio.validation
    """).fetchone()
    if (count, positives, captured, top, last) != (180251,189,30,74,180251):
        raise ValueError("Snapshot does not reproduce Notebook 04")
    # Group tied predictions at the same threshold, as in sklearn.
    auc, ap = db.execute("""
        WITH groups AS (
          SELECT score, sum(label) AS pos, count(*)-sum(label) AS neg
          FROM portfolio.validation GROUP BY score
        ), curve AS (
          SELECT *, sum(pos) OVER w AS tp, sum(neg) OVER w AS fp
          FROM groups WINDOW w AS (ORDER BY score DESC)
        )
        SELECT sum((tp-pos/2.0)*neg)/(max(tp)*max(fp)),
               sum(tp*pos/(tp+fp))/max(tp) FROM curve
    """).fetchone()
    if round(float(auc),4) != 0.9594 or round(float(ap),4) != 0.0562:
        raise ValueError("Unexpected model performance")
    report = dict(roc_auc=float(auc), average_precision=float(ap), captured_239=captured,
                  validation_count=count, payment_formats=formats, positives=positives)
    db.execute("""INSERT INTO portfolio.metrics VALUES ('04',%s)
                  ON CONFLICT (version) DO UPDATE SET report=excluded.report""", (Jsonb(report),))
print(report)
