"""Read-only smoke tests. Run python3 tests/test_portfolio.py https://your-app.vercel.app"""

import argparse
import json
import math
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


# Never include a potentially sensitive response in assertion output.
LEAK = re.compile(
    r"postgres(?:ql)?://|\b(?:DATABASE_URL|NEON_API_KEY|VERCEL_TOKEN)\b"
    r"|-----BEGIN [A-Z ]*PRIVATE KEY-----|Traceback \(most recent call last\)",
    re.I,
)


# Independent references from the raw USD rows and Notebook 09, not the API.
TOTALS = {"2022-09-09": 245204, "2022-09-10": 77417}
FIELDS = ("ap", "roc_auc", "hits239", "hits500", "hits1803")
EXPECTED = {
    "Final 12": [(0.18308, 0.96438, 55, 70, 95), (0.34917, 0.97450, 75, 88, 108)],
    "Challenger 7": [(0.15829, 0.96056, 48, 63, 77), (0.30196, 0.97282, 71, 86, 112)],
    "Model C": [(0.05115, 0.95926, 28, 41, 66), (0.09192, 0.96691, 39, 64, 103)],
}
MANIFEST = Path(__file__).resolve().parents[1] / "results/frozen_09/manifest.json"
MODEL = json.loads(MANIFEST.read_text())["models"]["Final 12"]
FEATURES = {*MODEL["numeric"], "Payment Format"}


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
            request.data = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
            request.add_header("Content-Type", "application/json")
        try:
            response = urlopen(request, timeout=45)
        except HTTPError as error:
            response = error
        with response:
            body = response.read().decode("utf-8", errors="replace")
            self.assertFalse(LEAK.search(body) or LEAK.search(str(response.headers)), f"Possible secret or traceback at {path}")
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
        self.assertEqual(metrics["validation_count"], sum(TOTALS.values()))
        self.assertEqual(metrics["positives"], 368)
        self.assertCountEqual(metrics["payment_formats"], MODEL["formats"])
        self.assertEqual(set(metrics["importance"]), FEATURES)
        for value in metrics["importance"].values():
            self.number(value)
        self.assertGreater(sum(metrics["importance"].values()), 0)

        models = metrics["models"]
        days = metrics["daily"]
        self.assertCountEqual([m["name"] for m in models], list(EXPECTED))
        self.assertCountEqual([(m["day"], m["name"]) for m in days],
                              [(d, n) for d in TOTALS for n in EXPECTED])
        for model in models:
            name = model["name"]
            daily = sorted((m for m in days if m["name"] == name), key=lambda m: m["day"])
            for i, key in enumerate(FIELDS):
                with self.subTest(model=name, metric=key):
                    for row, expected in zip(daily, EXPECTED[name]):
                        if i < 2:
                            self.number(row[key], maximum=1)
                            self.assertAlmostEqual(row[key], expected[i], delta=1e-5)
                        else:
                            self.assertEqual(row[key], expected[i])
                    total = sum(row[key] for row in daily)
                    if i < 2:
                        self.number(model[key], maximum=1)
                        self.assertAlmostEqual(model[key], total / 2, delta=1e-5)
                    else:
                        self.assertEqual(model[key], total)

    def check_scores(self, record):
        scores = record["scores"]
        self.assertEqual(set(scores), set(EXPECTED))
        for value in scores.values():
            self.number(value, maximum=1)
        self.assertAlmostEqual(scores["Final 12"], record["score"], delta=1e-6)

    def explain(self, features):
        result = self.fetch("/api/predict", features)
        self.number(result["score"], maximum=1)
        self.check_scores(result)
        self.assertEqual(set(result["shap"]), FEATURES)
        terms = [result["bias"], *result["shap"].values()]
        for term in terms:
            self.assertTrue(type(term) in (int, float) and math.isfinite(term))
        # TreeSHAP contributions add in log-odds, not probability space.
        reconstructed = 1 / (1 + math.exp(-math.fsum(terms)))
        self.assertAlmostEqual(reconstructed, result["score"], delta=1e-5)
        return result

    def test_simulated_explanations(self):
        original = self.fetch("/api/transactions?page=1")["transactions"][0]["features"]
        changed = {**original, "Amount Paid": 100, "Payment Format": "Cash"}
        before, after = self.explain(original), self.explain(changed)
        self.assertAlmostEqual(before["bias"], after["bias"], delta=1e-6)
        self.assertNotEqual(before["shap"], after["shap"])
        self.assertNotAlmostEqual(before["score"], after["score"], delta=1e-6)

    def test_incoming_recency_only_affects_final(self):
        first = self.fetch("/api/transactions?day=2022-09-09&page=1")["transactions"][0]
        # Independent native XGBoost scores from the frozen Notebook 09 snapshot.
        for name, score in {"Final 12": 0.9943508, "Challenger 7": 0.9544379, "Model C": 0.04123655}.items():
            self.assertAlmostEqual(first["scores"][name], score, delta=1e-6, msg=name)
        original = first["features"]
        before = self.explain(original)["scores"]
        after = self.explain({**original, "incoming_gap_min": 1})["scores"]
        for name in ("Challenger 7", "Model C"):
            self.assertEqual(before[name], after[name], name)
        self.assertNotAlmostEqual(before["Final 12"], after["Final 12"], delta=1e-6)

    def check_queue(self, day, total):
        seen = set()
        previous = 1
        for page in (1, 2, 24, math.ceil(total / 10)):
            # Page 24 includes both the last explained and first unexplained rows.
            data = self.fetch(f"/api/transactions?day={day}&page={page}")
            self.assertEqual(data["total"], total)
            rows = data["transactions"]
            offset = (page - 1) * 10
            self.assertEqual(len(rows), min(10, total - offset))
            for rank, row in enumerate(rows, offset + 1):
                self.assertEqual(row["day"], day)
                self.assertEqual(row["rank"], rank)
                self.assertIsNotNone(row["id"])
                self.assertNotIn(row["id"], seen)
                seen.add(row["id"])
                self.number(row["score"], maximum=previous)
                self.check_scores(row)
                previous = row["score"]
                features = row["features"]
                self.assertEqual(set(features), FEATURES)
                for key in MODEL["numeric"]:
                    if features[key] is not None:
                        self.number(features[key])
                self.assertEqual(features["Amount Paid"], row["amount"])
                self.assertEqual(features["outgoing_txn_count_24h"], row["velocity"])
                self.assertEqual(features["Payment Format"], row["payment_format"])
                self.assertIn(row["payment_format"], MODEL["formats"])
                if rank <= 239:
                    self.assertEqual(set(row["shap"]), FEATURES)
                    for value in row["shap"].values():
                        self.assertTrue(type(value) in (int, float) and math.isfinite(value))
                else:
                    self.assertIsNone(row["shap"])
                if rank in (1, 239, 240, total):
                    result = self.explain(features)
                    for name in EXPECTED:
                        self.assertAlmostEqual(result["scores"][name], row["scores"][name],
                                               delta=1e-6, msg=f"{name} rank {rank}")
                    if row["shap"] is not None:
                        for key, expected in row["shap"].items():
                            self.assertAlmostEqual(result["shap"][key], expected, delta=1e-4, msg=key)

    def test_transactions_and_inference(self):
        for day, total in TOTALS.items():
            with self.subTest(day=day):
                self.check_queue(day, total)

    def test_invalid_predictions(self):
        first = self.fetch("/api/transactions?page=1")["transactions"][0]
        self.assertEqual(first["day"], "2022-09-09")
        valid = first["features"]
        self.number(self.fetch("/api/predict", valid)["score"], maximum=1)
        for change in ({"Amount Paid": -1}, {"Amount Paid": True},
                       {"outgoing_txn_count_24h": -1}, {"outgoing_txn_count_24h": 1.5},
                       {"outgoing_txn_count_24h": False}, {"Payment Format": "INVALID_FORMAT"},
                       {"outgoing_1h": valid["outgoing_txn_count_24h"] + 1},
                       {"senders_24h": valid["incoming_24h"] + 1},
                       {"unexpected": 1}):
            with self.subTest(change=change):
                self.fetch("/api/predict", {**valid, **change}, invalid=True)
        for malformed in ({}, [], b"{", b"null"):
            with self.subTest(malformed=malformed):
                self.fetch("/api/predict", malformed, invalid=True)

    def test_invalid_filters(self):
        for query in ("day=2022-09-11", "page=0", "page=abc"):
            with self.subTest(query=query):
                self.fetch("/api/transactions?" + query, invalid=True)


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
