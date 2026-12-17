"""Vercel POST /api/predict. Scores are uncalibrated model outputs."""
import json
from http.server import BaseHTTPRequestHandler

from src.predict import Predictor

MODEL = Predictor.load()


def predict(data):
    if not isinstance(data, dict) or set(data) != {"amount", "payment_format", "velocity"}:
        raise ValueError("Expected amount, payment_format and velocity.")
    amount, fmt, velocity = data["amount"], data["payment_format"], data["velocity"]
    if type(amount) not in (int, float) or not 0 <= amount <= 3.4028234e38:
        raise ValueError("Amount must be a finite nonnegative USD number within float32 range.")
    if type(velocity) is not int or not 0 <= velocity <= 2147483647:
        raise ValueError("Velocity must be a nonnegative 32-bit integer.")
    if fmt not in MODEL.formats:
        raise ValueError("Unknown payment format.")
    return {"score": MODEL.score(amount, fmt, velocity)}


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
