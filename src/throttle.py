"""Best-effort protection per warm Python process. No shared state across instances."""
import os
from collections import OrderedDict
from ipaddress import ip_address
from threading import Lock
from time import monotonic

_windows = OrderedDict()
_lock = Lock()


def limited(request):
    address = request.client_address[0]
    if os.getenv("VERCEL") == "1":
        address = request.headers.get("x-vercel-forwarded-for") or address
    try:
        key = hash(ip_address(address))
    except ValueError:
        key = None
    with _lock:
        now = monotonic()
        start, count = _windows.get(key, (now, 0))
        if now - start >= 60:
            start, count = now, 0
        if count >= 60:
            return True
        _windows[key] = start, count + 1
        _windows.move_to_end(key)
        if len(_windows) > 4096:
            _windows.popitem(last=False)
        return False
