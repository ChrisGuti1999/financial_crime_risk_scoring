"""Vercel POST /api/predict. Scores are uncalibrated model outputs."""
import json
import math

from src.throttle import limited
from http.server import BaseHTTPRequestHandler

from src.predict import Predictor

MODEL = Predictor.final()
COMPARISONS = {name: Predictor.frozen(name) for name in ("Model C", "Challenger 7")}


COUNTS = {"outgoing_txn_count_24h", "outgoing_1h", "recipients_24h", "incoming_24h", "senders_24h"}
OPTIONAL = {"count_ratio", "incoming_gap_min", "time_since_last_outgoing_txn_minutes",
            "mean_paid_24h", "usd_ratio"}


class HistoryError(ValueError):
    def __init__(self, field, message):
        self.field = field
        super().__init__(message)


def validate_history(data):
    outgoing = data["outgoing_txn_count_24h"]
    hourly = data["outgoing_1h"]
    incoming = data["incoming_24h"]
    recipients = data["recipients_24h"]
    if hourly > outgoing:
        raise HistoryError("outgoing_1h", "Hourly outgoing payments cannot exceed the 24-hour total.")
    if recipients > outgoing:
        raise HistoryError("recipients_24h", "Recipients cannot exceed outgoing payments.")
    if data["senders_24h"] > incoming or (incoming and not data["senders_24h"]):
        raise HistoryError("senders_24h", f"Use 1 to {incoming} senders." if incoming else "Use zero senders without incoming payments.")

    for field, total, label in [("time_since_last_outgoing_txn_minutes", outgoing, "outgoing"),
                                ("incoming_gap_min", incoming, "incoming")]:
        gap = data[field]
        if gap is not None and (gap < 1 or gap != int(gap)):
            raise HistoryError(field, f"Use whole minutes above zero for the last {label} payment.")
        if (gap is not None and gap <= 1440) != bool(total):
            raise HistoryError(field, f"Match the last {label} payment to the 24-hour count (1–1,440 minutes with activity, longer or blank without).")
    if outgoing and (data["time_since_last_outgoing_txn_minutes"] <= 60) != bool(hourly):
        raise HistoryError("outgoing_1h", "Use a positive hourly count only when the last outgoing payment was within 60 minutes.")

    # External outgoing excludes self-payments, so only a range can be inferred.
    ratio = data["count_ratio"]
    if not recipients and ratio is not None:
        raise HistoryError("count_ratio", "Leave the count ratio blank without external recipients.")
    if recipients:
        external = round(incoming / ratio) if ratio and ratio >= incoming / outgoing * 0.999999 else 0
        if not incoming and ratio != 0:
            raise HistoryError("count_ratio", "Use a count ratio of zero without incoming payments.")
        if incoming and not (recipients <= external <= outgoing and math.isclose(ratio, incoming / external, rel_tol=1e-6)):
            raise HistoryError("count_ratio", f"Divide {incoming} incoming payments by the external outgoing count ({recipients} to {outgoing}).")

    mean = data["mean_paid_24h"]
    if not outgoing and mean is not None:
        raise HistoryError("mean_paid_24h", "Leave the USD mean blank without outgoing payments.")
    if data["usd_ratio"] is not None:
        if not recipients or not mean:
            raise HistoryError("usd_ratio", "Leave the USD ratio blank without positive external USD payments.")
        if not incoming and data["usd_ratio"]:
            raise HistoryError("usd_ratio", "Use zero for the USD ratio without incoming payments.")


def predict(data):
    if not isinstance(data, dict) or set(data) != set(MODEL.numeric + ["Payment Format"]):
        raise ValueError("Expected the twelve model inputs.")
    fmt = data["Payment Format"]
    if fmt not in MODEL.formats:
        raise ValueError("Unknown payment format.")
    for key in MODEL.numeric:
        value = data[key]
        if value is None and key in OPTIONAL:
            continue
        if type(value) not in (int, float) or not 0 <= value <= 3.4028234e38:
            raise ValueError(f"Invalid {key}.")
        if key in COUNTS and (value > 2147483647 or int(value) != value):
            raise ValueError("Counts must be non-negative integers.")
    validate_history(data)
    result = MODEL.explain(MODEL.encode(data))
    scores = {name: model.evaluate(model.encode(data)) for name, model in COMPARISONS.items()}
    result["scores"] = {**scores, "Final 12": result["score"]}
    return result


class handler(BaseHTTPRequestHandler):
    def reply(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if status == 429:
            self.send_header("Retry-After", "60")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.reply(405, {"error": "Use POST."})

    def do_POST(self):
        if limited(self):
            return self.reply(429, {"error": "Too many requests. Retry in one minute."})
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
        except HistoryError as error:
            return self.reply(400, {"error": str(error), "field": error.field})
        except ValueError as error:
            return self.reply(400, {"error": str(error)})
        self.reply(200, result)
