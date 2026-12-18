"""Exercise activation, handoff and reload decisions independently of a radio."""

from dataclasses import replace
from types import SimpleNamespace

import pytest
from zha.quirks import DeviceRegistry, QUIRK_REGISTRY_ENTRY_ATTR

from custom_components.sonoff_toolkit.quirks import (
    ENTRIES, needs_reload, register_entries, unregister_entries,
)


def test_partial_setup_releases_only_local_entries(monkeypatch):
    """An error in the second registration must not poison the next setup."""
    registry = DeviceRegistry()
    upstream = replace(ENTRIES[2], source=None)
    registry.register(upstream)
    register = DeviceRegistry.register

    def fail_second(self, entry):
        if entry is ENTRIES[1]:
            raise ValueError("failed variant")
        register(self, entry)

    monkeypatch.setattr(DeviceRegistry, "register", fail_second)
    with pytest.raises(ValueError, match="failed variant"):
        register_entries(registry)
    assert list(registry) == [upstream]


def test_registration_lifecycle():
    registry = DeviceRegistry()
    assert register_entries(registry) == ENTRIES
    assert register_entries(registry) == ()
    unregister_entries(ENTRIES, registry)
    assert list(registry) == []
    assert register_entries(registry) == ENTRIES


def test_preexisting_handler_kept():
    registry = DeviceRegistry()
    other = replace(ENTRIES[0], source=None)
    registry.register(other)
    owned = register_entries(registry)
    assert owned == ENTRIES[2:]
    unregister_entries(owned, registry)
    assert list(registry) == [other]


def test_existing_radar_does_not_disable_siren():
    registry = DeviceRegistry()
    other = replace(ENTRIES[2], source=None)
    registry.register(other)
    owned = register_entries(registry)
    assert owned == ENTRIES[:2] + ENTRIES[3:]
    unregister_entries(owned, registry)
    assert list(registry) == [other]


@pytest.mark.parametrize("model", ["SNZB-09P", "SNZB-06P24"])
def test_reload_only_stale_target(zigpy_device_from_v2_quirk, model):
    registry = DeviceRegistry()
    entries = register_entries(registry)
    device = zigpy_device_from_v2_quirk("SONOFF", model, {1: {}})
    assert not needs_reload([device], entries, registry)
    delattr(device, QUIRK_REGISTRY_ENTRY_ATTR)
    assert needs_reload([device], entries, registry)
    assert not needs_reload([device], (), registry)
    other = SimpleNamespace(manufacturer="SONOFF", model="Other")
    assert not needs_reload([other], entries, registry)


def test_with_full_upstream_registry():
    import zhaquirks
    from zha.quirks import DEVICE_REGISTRY

    # Keep upstream's module import cache and its registry in sync for later tests.
    zhaquirks.setup()
    before = tuple(DEVICE_REGISTRY)
    entries = register_entries()
    try:
        assert entries[:len(ENTRIES)] == ENTRIES
        assert len(entries) == len(ENTRIES) + 19
        assert register_entries() == ()
    finally:
        unregister_entries(entries)
    assert tuple(DEVICE_REGISTRY) == before
