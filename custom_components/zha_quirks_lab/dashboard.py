"""Serve the dashboard cards bundled with this integration."""

from functools import partial
from pathlib import Path

from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.loader import async_get_integration

from .const import DOMAIN

MODULES = ("snzb09p-card.js", "snzb06p24-card.js")


async def async_register_card(hass, entry):
    """Register the static route once and load the module while the entry is active."""
    integration = await async_get_integration(hass, DOMAIN)
    for filename in MODULES:
        path = f"/{DOMAIN}/{filename}"
        if path not in hass.data:
            module = Path(__file__).parent / "www" / filename
            await hass.http.async_register_static_paths(
                [StaticPathConfig(path, str(module), cache_headers=False)]
            )
            hass.data[path] = True

        url = f"{path}?v={integration.version}"
        frontend.add_extra_js_url(hass, url)
        entry.async_on_unload(partial(frontend.remove_extra_js_url, hass, url))
