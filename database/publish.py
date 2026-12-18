"""One-time atomic migration after database/schema.sql and database.prepare.prepare(test)."""
import json
import os
from pathlib import Path

import psycopg
from psycopg.types.json import Jsonb

out = Path("results/release")
metrics = json.loads((out / "metrics.json").read_text())
with psycopg.connect(os.environ["ADMIN_DATABASE_URL"], connect_timeout=15) as conn:
    conn.execute(Path("database/release.sql").read_text())
    for name, table in [("2022-09-09", "test09"), ("2022-09-10", "test09"), ("shap", "shap09")]:
        with (out / (name + ".csv")).open("rb") as handle:
            with conn.cursor().copy(f"COPY portfolio.{table} FROM STDIN WITH (FORMAT CSV)") as stream:
                while block := handle.read(262144):
                    stream.write(block)
    summary = conn.execute("""
        SELECT day::text, count(*), max(rank), count(contributions),
               count(*) FILTER (WHERE (rank<=239) <> (contributions IS NOT NULL)
                                OR score > previous)
        FROM (SELECT *, lag(score) OVER (PARTITION BY day ORDER BY rank) AS previous
              FROM portfolio.test09 LEFT JOIN portfolio.shap09 USING(id)) q
        GROUP BY day ORDER BY day""").fetchall()
    print(summary)
    if summary != [("2022-09-09",245204,245204,239,0), ("2022-09-10",77417,77417,239,0)]:
        raise ValueError("Unexpected release count or ranking")
    conn.execute("INSERT INTO portfolio.metrics VALUES ('09', %s)", (Jsonb(metrics),))
