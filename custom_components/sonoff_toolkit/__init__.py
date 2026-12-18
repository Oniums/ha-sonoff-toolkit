"""Toolkit for SONOFF config-entry lifecycle."""


async def async_setup_entry(hass, entry):
    """Register the rules and refresh an already restored device if necessary."""
    from homeassistant.components.zha.helpers import get_zha_gateway
    from homeassistant.config_entries import ConfigEntryState
    from homeassistant.helpers.importlib import async_import_module
    from homeassistant.helpers.start import async_at_started

    quirks = await async_import_module(hass, f"{__name__}.quirks")
    entries = quirks.register_entries()
    entry.async_on_unload(lambda: quirks.unregister_entries(entries))
    inching = await async_import_module(hass, f"{__name__}.inching")
    inching.register_inching(hass, entry, entries)
    active = True

    def deactivate() -> None:
        """Ignore startup jobs already queued when the entry unloads."""
        nonlocal active
        active = False

    entry.async_on_unload(deactivate)

    async def refresh_restored_devices(hass) -> None:
        """A queued startup job can outlive the entry that scheduled it."""
        if not active:
            return
        for zha_entry in hass.config_entries.async_entries("zha"):
            if zha_entry.state is not ConfigEntryState.LOADED:
                continue
            gateway = get_zha_gateway(hass)
            if quirks.needs_reload(gateway.application_controller.devices.values(), entries):
                await hass.config_entries.async_reload(zha_entry.entry_id)
                return

    if "frontend" in hass.config.components:
        dashboard = await async_import_module(hass, f"{__name__}.dashboard")
        await dashboard.async_register_card(hass, entry)

    if entries:
        entry.async_on_unload(async_at_started(hass, refresh_restored_devices))
    return True


async def async_unload_entry(hass, entry):
    """Home Assistant runs the entry cleanup callbacks after successful unload."""
    return True
