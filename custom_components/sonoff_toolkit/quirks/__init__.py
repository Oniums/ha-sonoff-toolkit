"""Manage the model-specific entries owned by the toolkit."""

from zha.quirks import DEVICE_REGISTRY, QUIRK_REGISTRY_ENTRY_ATTR, DeviceMatch

from .augment import extensions
from .sensors import SENSOR_ENTRIES
from .snzb06p24 import SONOFF_SNZB06P24
from .snzb09p import SONOFF_SNZB09P, SONOFF_SNZB09P_CHIME
from .switches import SWITCH_ENTRIES, UPSTREAM, extensions_for

ENTRIES = (
    SONOFF_SNZB09P,
    SONOFF_SNZB09P_CHIME,
    SONOFF_SNZB06P24,
    *SENSOR_ENTRIES,
    *SWITCH_ENTRIES,
)


def register_entries(registry=DEVICE_REGISTRY):
    """Keep existing handlers unless a reviewed, reversible extension applies."""
    before = tuple(registry)
    existing = {
        model
        for entry in before
        if isinstance(entry.device_match, DeviceMatch)
        for model in entry.device_match.applies_to
    }
    # Take one snapshot so both firmware variants of the siren stay together.
    owned = tuple(
        entry for entry in ENTRIES if existing.isdisjoint(entry.device_match.applies_to)
    ) + extensions(before, UPSTREAM, extensions_for)
    try:
        for entry in owned:
            registry.register(entry)
    except Exception:
        # HA cannot register our unload callback until this function returns.
        unregister_entries(owned, registry)
        raise
    return owned


def unregister_entries(entries, registry=DEVICE_REGISTRY):
    """Remove only this integration's registrations."""
    for entry in entries:
        if any(current is entry for current in registry):
            registry.remove(entry)


def needs_reload(devices, entries, registry=DEVICE_REGISTRY):
    """Only a target restored with a different entry needs a ZHA reload."""
    models = {model for entry in entries for model in entry.device_match.applies_to}
    for device in devices:
        if (device.manufacturer, device.model) not in models:
            continue
        expected = registry.match_entry(device)
        if any(expected is item for item in entries) and (
            getattr(device, QUIRK_REGISTRY_ENTRY_ATTR, None) is not expected
        ):
            return True
    return False
