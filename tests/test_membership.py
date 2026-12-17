"""Exercise toolkit departure tracking with the ZHA event dispatcher, without a radio."""

from types import SimpleNamespace

from zha.application.const import ZHA_GW_MSG_DEVICE_JOINED, ZHA_GW_MSG_DEVICE_LEFT
from zha.event import EventBase
from zigpy.util import ListenableMixin
from datetime import UTC, datetime, timedelta

from custom_components.sonoff_toolkit.membership import Departures


class RawDevice(ListenableMixin):
    def __init__(self):
        self._listeners = {}


def test_departure_vs_offline_and_reload():
    gateway = EventBase()
    device = SimpleNamespace(
        ieee="a", on_network=True, available=False, device=RawDevice(), last_seen=None
    )
    gateway.devices = {"a": device}
    changed = []
    tracker = Departures([], lambda: changed.append(set(tracker.ids)))
    resolve = {"a": "registered"}.get
    tracker.attach(gateway, resolve)
    assert not changed
    gateway.emit(ZHA_GW_MSG_DEVICE_LEFT, SimpleNamespace(ieee="other"))
    assert not changed
    gateway.emit(ZHA_GW_MSG_DEVICE_LEFT, device)
    gateway.emit(ZHA_GW_MSG_DEVICE_LEFT, device)
    assert changed == [{"registered"}]
    replacement = EventBase()
    replacement.devices = gateway.devices
    tracker.attach(replacement, resolve)
    join = SimpleNamespace(device_info=device)
    gateway.emit(ZHA_GW_MSG_DEVICE_JOINED, join)
    assert set(tracker.ids) == {"registered"}
    replacement.emit(ZHA_GW_MSG_DEVICE_JOINED, join)
    assert not tracker.ids
    tracker.detach()
    replacement.emit(ZHA_GW_MSG_DEVICE_LEFT, device)
    assert changed == [{"registered"}, set()]


def test_saved_and_preexisting_departures():
    tracker = Departures({"previous": 1}, lambda: None)
    gateway = EventBase()
    gateway.devices = {
        "a": SimpleNamespace(
            ieee="a", on_network=False, device=RawDevice(), last_seen=None
        )
    }
    tracker.attach(gateway, {"a": "existing"}.get)
    assert set(tracker.ids) == {"previous", "existing"}
    tracker.update("previous", False)
    assert set(tracker.ids) == {"existing"}
    tracker.detach()


def test_rejoin_with_unchanged_network_address():
    raw = RawDevice()
    device = SimpleNamespace(ieee="a", on_network=True, device=raw, last_seen=None)
    gateway = EventBase()
    gateway.devices = {"a": device}
    tracker = Departures({}, lambda: None)
    tracker.attach(gateway, {"a": "registered"}.get)
    gateway.emit(ZHA_GW_MSG_DEVICE_LEFT, device)
    past = datetime.now(UTC) - timedelta(days=1)
    raw.listener_event("device_last_seen_updated", past)
    assert "registered" in tracker.ids
    tracker.detach()
    assert not raw._listeners
    tracker.attach(gateway, {"a": "registered"}.get)
    raw.listener_event(
        "device_last_seen_updated", datetime.now(UTC) + timedelta(seconds=1)
    )
    assert not tracker.ids
    assert not raw._listeners
    tracker.detach()
