# Bounded fixed-window rate limiter per visitor network, mirroring examples/nextjs/lib/rateLimit.mjs.
# Counts live in process memory (fine for one process); multi-worker deployments should use a shared store.

from __future__ import annotations

import ipaddress
import math
import threading
import time
from collections import OrderedDict

DEFAULT_LIMIT = 60
DEFAULT_WINDOW_SECONDS = 60.0
DEFAULT_MAX_ADDRESSES = 10_000


def network_of(address: str) -> str:
    """Normalize IPv4 (including IPv4-mapped IPv6) as host, and IPv6 as its /64 prefix."""
    cleaned = (address or "").strip()
    if not cleaned:
        return "unknown"
    try:
        parsed = ipaddress.ip_address(cleaned)
    except ValueError:
        return cleaned
    if isinstance(parsed, ipaddress.IPv6Address):
        if parsed.ipv4_mapped is not None:
            return str(parsed.ipv4_mapped)
        network = ipaddress.IPv6Network(f"{parsed}/64", strict=False)
        return str(network.network_address)
    return str(parsed)


class RateLimiter:
    """Thread-safe bounded fixed-window limiter keyed by normalized visitor network."""

    def __init__(
        self,
        limit: int = DEFAULT_LIMIT,
        window_seconds: float = DEFAULT_WINDOW_SECONDS,
        max_addresses: int = DEFAULT_MAX_ADDRESSES,
    ) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self.max_addresses = max_addresses
        self._lock = threading.Lock()
        self._windows: OrderedDict[str, list[float | int]] = OrderedDict()

    def _drop_ended(self, now: float) -> None:
        while self._windows:
            oldest_key = next(iter(self._windows))
            start = float(self._windows[oldest_key][0])
            if now - start < self.window_seconds:
                return
            self._windows.popitem(last=False)

    def _seconds_left(self, start: float, now: float) -> int:
        return max(1, math.ceil(start + self.window_seconds - now))

    def take(self, address: str, now: float | None = None) -> tuple[bool, int]:
        """Count one request from address and return (allowed, retry_after_seconds)."""
        current = time.monotonic() if now is None else now
        network = network_of(address)
        with self._lock:
            self._drop_ended(current)
            entry = self._windows.get(network)
            if entry is not None:
                entry[1] = int(entry[1]) + 1
                allowed = int(entry[1]) <= self.limit
                return allowed, (0 if allowed else self._seconds_left(float(entry[0]), current))
            if len(self._windows) >= self.max_addresses:
                oldest_start = float(next(iter(self._windows.values()))[0])
                return False, self._seconds_left(oldest_start, current)
            self._windows[network] = [current, 1]
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._windows.clear()
