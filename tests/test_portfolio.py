"""Read-only smoke tests. Run python3 tests/test_portfolio.py https://your-app.vercel.app"""

import argparse
import json
import math
import re
import unittest
from html.parser import HTMLParser
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


# Never include a potentially sensitive response in assertion output.
LEAK = re.compile(
    r"postgres(?:ql)?://|\b(?:DATABASE_URL|NEON_API_KEY|VERCEL_TOKEN)\b"
    r"|-----BEGIN [A-Z ]*PRIVATE KEY-----|Traceback \(most recent call last\)",
    re.I,
)


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = set()

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag)


class Portfolio(unittest.TestCase):
    base = None

    @classmethod
    def setUpClass(cls):
        if not cls.base:
            raise unittest.SkipTest("Run tests/test_portfolio.py with the application URL")

    def fetch(self, path, payload=None, *, html=False, invalid=False):
        request = Request(self.base + path)
        if payload is not None:
            request.data = json.dumps(payload).encode()
            request.add_header("Content-Type", "application/json")
        try:
            response = urlopen(request, timeout=45)
        except HTTPError as error:
            response = error
        with response:
            body = response.read().decode("utf-8", errors="replace")
            self.assertFalse(LEAK.search(body), f"Possible secret or traceback at {path}")
            if invalid:
                self.assertIn(response.status, (400, 422), path)
                return
            self.assertEqual(response.status, 200, path)
            if html:
                self.assertEqual(response.headers.get_content_type(), "text/html")
                return body
            self.assertEqual(response.headers.get_content_type(), "application/json", path)
            data = json.loads(body)
            self.assertTrue(isinstance(data, dict), path)
            return data

    def number(self, value, *, maximum=math.inf):
        self.assertTrue(type(value) in (int, float) and math.isfinite(value))
        self.assertTrue(0 <= value <= maximum)

    def test_home(self):
        page = Page()
        page.feed(self.fetch("/", html=True))
        self.assertTrue({"title", "body", "form", "table"} <= page.tags, page.tags)

    def test_health(self):
        self.assertIs(self.fetch("/api/health")["ok"], True)

    def test_notebook_metrics(self):
        metrics = self.fetch("/api/metrics")
        self.assertEqual(metrics["validation_count"], 180251)
        self.assertEqual(metrics["captured_239"], 30)
        for key, expected in (("roc_auc", 0.959444), ("average_precision", 0.056219)):
            self.number(metrics[key], maximum=1)
            self.assertAlmostEqual(metrics[key], expected, places=4)
        formats = metrics["payment_formats"]
        self.assertTrue(isinstance(formats, list) and formats)
        self.assertTrue(all(isinstance(f, str) and f.strip() for f in formats))

    def test_transactions_and_inference(self):
        formats = self.fetch("/api/metrics")["payment_formats"]
        seen = set()
        previous = 1
        rank = 0
        for page in (1, 2):
            data = self.fetch(f"/api/transactions?page={page}")
            self.assertEqual(data["total"], 180251)
            rows = data["transactions"]
            self.assertTrue(isinstance(rows, list) and rows)
            for row in rows:
                rank += 1
                self.assertEqual(row["rank"], rank)
                self.assertIsNotNone(row["id"])
                self.assertNotIn(row["id"], seen)
                seen.add(row["id"])
                self.number(row["amount"])
                self.assertIs(type(row["velocity"]), int)
                self.number(row["velocity"])
                self.assertIn(row["payment_format"], formats)
                self.number(row["score"], maximum=previous)
                previous = row["score"]
            # Sample both ends of each page without scoring every transaction.
            for index in sorted({0, len(rows) - 1}):
                row = rows[index]
                features = {k: row[k] for k in ("amount", "payment_format", "velocity")}
                score = self.fetch("/api/predict", features)["score"]
                self.number(score, maximum=1)
                self.assertAlmostEqual(score, row["score"], delta=1e-6, msg=f"Rank {row['rank']}")

    def test_invalid_predictions(self):
        valid = {"amount": 100, "payment_format": self.fetch("/api/metrics")["payment_formats"][0],
                 "velocity": 2}
        self.number(self.fetch("/api/predict", valid)["score"], maximum=1)
        for change in ({"amount": -1}, {"amount": True}, {"amount": None},
                       {"velocity": -1}, {"velocity": 1.5}, {"velocity": False},
                       {"payment_format": "INVALID_FORMAT"}):
            with self.subTest(change=change):
                self.fetch("/api/predict", {**valid, **change}, invalid=True)
        self.fetch("/api/predict", {}, invalid=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="Application origin without credentials")
    args = parser.parse_args()
    origin = urlsplit(args.url)
    if (origin.scheme not in ("http", "https") or not origin.hostname or origin.username is not None
            or origin.path not in ("", "/") or origin.query or origin.fragment):
        parser.error("Provide only an HTTP(S) origin, e.g. http://localhost:3000")
    Portfolio.base = args.url.rstrip("/")
    unittest.main(argv=[__file__], verbosity=2)
