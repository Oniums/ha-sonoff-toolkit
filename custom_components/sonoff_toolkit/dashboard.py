"""Serve versioned modules and a dedicated, automatically populated device panel."""

from functools import partial
from pathlib import Path
from weakref import WeakKeyDictionary

from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.http import StaticPathConfig
from homeassistant.loader import async_get_integration

from .attribute_validation import CHECK_ATTRIBUTE, check_attribute
from .bindings import BINDINGS, BindingTables, websocket_bindings
from .const import DOMAIN
from .membership import async_track_departures

PANEL = "sonoff-toolkit"

# A Toolkit reload keeps the config entry and live ZHA devices. Weak keys
# release both when either integration is removed or the gateway restarts.
_saved_tables = WeakKeyDictionary()


async def async_register_card(hass, entry):
    """Keep all relative module imports on the same version, including after an upgrade."""
    integration = await async_get_integration(hass, DOMAIN)
    path = f"/{DOMAIN}/{integration.version}"
    if path not in hass.data:
        await hass.http.async_register_static_paths(
            [
                StaticPathConfig(
                    path, str(Path(__file__).parent / "www"), cache_headers=False
                )
            ]
        )
        hass.data[path] = True

    tables = BindingTables()
    for device, snapshot in _saved_tables.pop(entry, {}).items():
        if device.on_network:
            tables.snapshots[str(device.ieee)] = (device, snapshot)
    await async_track_departures(hass, entry, on_leave=tables.forget)
    hass.data[BINDINGS] = tables

    def clear_bindings() -> None:
        """Detach completed readings so late replies cannot update a new setup."""
        if hass.data.get(BINDINGS) is tables:
            _saved_tables[entry] = WeakKeyDictionary(
                {
                    owner: data
                    for owner, data in tables.snapshots.values()
                    if "rows" in data
                }
            )
            del hass.data[BINDINGS]

    entry.async_on_unload(clear_bindings)
    if BINDINGS not in hass.data.get(websocket_api.DOMAIN, {}):
        websocket_api.async_register_command(hass, websocket_bindings)
    if CHECK_ATTRIBUTE not in hass.data.get(websocket_api.DOMAIN, {}):
        websocket_api.async_register_command(hass, check_attribute)
    url = f"{path}/dashboard.js"
    frontend.add_extra_js_url(hass, url)
    entry.async_on_unload(partial(frontend.remove_extra_js_url, hass, url))
    if not frontend.async_panel_exists(hass, PANEL):
        await panel_custom.async_register_panel(
            hass,
            frontend_url_path=PANEL,
            webcomponent_name="sonoff-toolkit-panel",
            sidebar_title="Toolkit for SONOFF",
            sidebar_icon="mdi:zigbee",
            module_url=url,
        )
        entry.async_on_unload(partial(frontend.async_remove_panel, hass, PANEL))
