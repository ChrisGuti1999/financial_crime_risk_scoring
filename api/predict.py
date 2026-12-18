"""Vercel POST /api/predict. Scores are uncalibrated model outputs."""
import json
from http.server import BaseHTTPRequestHandler

from src.predict import Predictor, f32

MODEL = Predictor.final()


COUNTS = {"outgoing_txn_count_24h", "outgoing_1h", "recipients_24h", "incoming_24h", "senders_24h"}
OPTIONAL = {"count_ratio", "incoming_gap_min", "time_since_last_outgoing_txn_minutes",
            "mean_paid_24h", "usd_ratio"}


def predict(data):
    if not isinstance(data, dict) or set(data) != set(MODEL.numeric + ["Payment Format"]):
        raise ValueError("Expected the twelve model inputs.")
    fmt = data["Payment Format"]
    if fmt not in MODEL.formats:
        raise ValueError("Unknown payment format.")
    row = []
    for key in MODEL.numeric:
        value = data[key]
        if value is None and key in OPTIONAL:
            row.append(None)
            continue
        if type(value) not in (int, float) or not 0 <= value <= 3.4028234e38:
            raise ValueError(f"Invalid {key}.")
        if key in COUNTS and (value > 2147483647 or int(value) != value):
            raise ValueError("Counts must be non-negative integers.")
        row.append(f32(value))
    row.extend(name == fmt for name in MODEL.formats)
    return {"score": MODEL.evaluate(row)}


class handler(BaseHTTPRequestHandler):
    def reply(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(405, {"error": "Use POST."})

    def do_POST(self):
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "Expected application/json."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if size > 4096:
                return self.reply(413, {"error": "Request exceeds 4096 bytes."})
            if size <= 0:
                raise ValueError
            data = json.loads(self.rfile.read(size).decode("utf-8"))
        except (ValueError, RecursionError):
            return self.reply(400, {"error": "Invalid JSON body."})
        try:
            result = predict(data)
        except ValueError as error:
            return self.reply(400, {"error": str(error)})
        self.reply(200, result)
