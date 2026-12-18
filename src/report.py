"""Read-only endpoints for the frozen test snapshot."""
import json
import os
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlsplit

from src.throttle import limited

import psycopg
from psycopg.rows import dict_row


class Report(BaseHTTPRequestHandler):
    def send_json(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        if status == 200 and self.kind != "health":
            self.send_header("Cache-Control", "public, max-age=0, s-maxage=600")
        else:
            self.send_header("Cache-Control", "no-store")
        if status == 429:
            self.send_header("Retry-After", "60")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if limited(self):
            return self.send_json(429, {"error": "Too many requests. Retry in one minute."})
        try:
            query = parse_qs(urlsplit(self.path).query, keep_blank_values=True, max_num_fields=4)
            page = int(query.get("page", ["1"])[0])
            day = query.get("day", ["2022-09-09"])[0]
            sizes = {"2022-09-09": 245204, "2022-09-10": 77417}
            if day not in sizes or not 1 <= page <= (sizes[day] + 9) // 10:
                raise ValueError
        except ValueError:
            return self.send_json(400, {"error": "Invalid day or page"})
        try:
            with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=10,
                                  row_factory=dict_row, prepare_threshold=None) as conn:
                if self.kind == "transactions":
                    rows = conn.execute("""
                        SELECT id, day::text, amount, payment_format, velocity, score, rank,
                               contributions AS shap,
                               json_build_object('Model C', baseline, 'Challenger 7', challenger,
                                                 'Final 12', score) AS scores,
                               json_build_object(
                                  'Amount Paid', amount, 'Payment Format', payment_format,
                                  'outgoing_txn_count_24h', velocity,
                                  'time_since_last_outgoing_txn_minutes', outgoing_gap,
                                  'outgoing_1h', outgoing_1h, 'recipients_24h', recipients,
                                  'incoming_24h', incoming, 'senders_24h', senders,
                                  'count_ratio', count_ratio, 'incoming_gap_min', incoming_gap,
                                  'mean_paid_24h', mean_paid, 'usd_ratio', usd_ratio
                               ) AS features
                        FROM portfolio.test09 LEFT JOIN portfolio.shap09 USING (id)
                        WHERE day=%s AND rank > %s ORDER BY rank LIMIT 10
                    """, (day, (page-1)*10)).fetchall()
                    report = {
                        "data_notice": {
                            "provider": "IBM",
                            "source": "https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml",
                            "license": "CDLA-Sharing-1.0",
                            "license_url": "https://cdla.dev/sharing-1-0/",
                            "changes": "Filtered to two USD test days and added behavioural features, ranks, scores and explanations.",
                        },
                        "transactions": rows, "total": sizes[day],
                    }
                else:
                    report = conn.execute(
                        "SELECT report FROM portfolio.metrics WHERE version='09'"
                    ).fetchone()["report"]
                    if self.kind == "health":
                        report = {"ok": True}
        except (psycopg.Error, KeyError, TypeError) as exc:
            print("Database unavailable", type(exc).__name__)
            return self.send_json(503, {"ok": False, "error": "Report unavailable"})
        self.send_json(200, report)
