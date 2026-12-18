"""Offline checks for simulation constraints and per-process request limits."""
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from api.predict import HistoryError, validate_history
from src import throttle


class Readiness(unittest.TestCase):
    row = dict(outgoing_txn_count_24h=5, outgoing_1h=1, recipients_24h=2,
               incoming_24h=3, senders_24h=1, count_ratio=1.0,
               time_since_last_outgoing_txn_minutes=60, incoming_gap_min=1440,
               mean_paid_24h=125, usd_ratio=0.5)

    def test_boundaries_and_self_transfers(self):
        validate_history(self.row)
        validate_history(dict(self.row, outgoing_1h=0, time_since_last_outgoing_txn_minutes=61))
        validate_history(dict(self.row, recipients_24h=0, count_ratio=None, usd_ratio=None))

    def test_contradictory_history(self):
        for field, value in [('outgoing_1h', 20), ('recipients_24h', 6), ('senders_24h', 4),
                             ('incoming_gap_min', 1441), ('count_ratio', 0.7),
                             ('count_ratio', None), ('mean_paid_24h', None)]:
            with self.subTest(field=field), self.assertRaises(HistoryError) as error:
                validate_history(dict(self.row, **{field: value}))
            self.assertTrue(error.exception.field)

    @patch.dict(throttle._windows, clear=True)
    @patch.dict('os.environ', VERCEL='1')
    @patch('src.throttle.monotonic')
    def test_limit_and_recovery(self, clock):
        request = SimpleNamespace(client_address=('127.0.0.1', 1),
                                  headers={'x-vercel-forwarded-for': '192.0.2.1'})
        clock.return_value = 0
        for _ in range(60):
            self.assertFalse(throttle.limited(request))
        self.assertTrue(throttle.limited(request))
        request.headers['x-vercel-forwarded-for'] = '192.0.2.2'
        self.assertFalse(throttle.limited(request))
        request.headers['x-vercel-forwarded-for'] = '192.0.2.1'
        clock.return_value = 60
        self.assertFalse(throttle.limited(request))
