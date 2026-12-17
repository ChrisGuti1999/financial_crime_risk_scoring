"""Read-only endpoints for the fixed validation run."""
import json
import os
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlsplit

import psycopg
from psycopg.rows import dict_row


class Report(BaseHTTPRequestHandler):
    def send_json(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        if status == 200 and self.kind != "health":
            self.send_header("Cache-Control", "public, max-age=60, s-maxage=3600")
        else:
            self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        try:
            query = parse_qs(urlsplit(self.path).query, keep_blank_values=True, max_num_fields=4)
            page = int(query.get("page", ["1"])[0])
            if not 1 <= page <= 18026:
                raise ValueError
        except ValueError:
            return self.send_json(400, {"error": "Invalid page"})
        try:
            with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=10,
                                  row_factory=dict_row, prepare_threshold=None) as conn:
                report = conn.execute(
                    "SELECT report FROM portfolio.metrics WHERE version='04'"
                ).fetchone()["report"]
                if self.kind == "transactions":
                    rows = conn.execute("""
                        SELECT id, amount, payment_format, velocity, score, rank
                        FROM portfolio.validation WHERE rank > %s ORDER BY rank LIMIT 10
                    """, ((page-1)*10,)).fetchall()
                    report = {"transactions": rows, "total": report["validation_count"]}
                elif self.kind == "health":
                    report = {"ok": True}
        except (psycopg.Error, KeyError, TypeError) as exc:
            print("Database unavailable", type(exc).__name__)
            return self.send_json(503, {"ok": False, "error": "Report unavailable"})
        self.send_json(200, report)
