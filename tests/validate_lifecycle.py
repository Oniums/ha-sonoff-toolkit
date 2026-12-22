"""Exercise entry resources with real HA registries and storage, without radio or HTTP."""

import asyncio
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import MappingProxyType, SimpleNamespace
from unittest.mock import AsyncMock, patch

from homeassistant import bootstrap, config_entries, loader
from homeassistant.components import frontend, websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from zha.application.const import ZHA_GW_MSG_DEVICE_JOINED, ZHA_GW_MSG_DEVICE_LEFT
from zha.quirks import DEVICE_REGISTRY
from zha.event import EventBase

ROOT = Path(os.environ.get("TOOLKIT_ROOT", Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(ROOT))

from custom_components import sonoff_toolkit as toolkit  # noqa: E402
from custom_components.sonoff_toolkit.const import DOMAIN  # noqa: E402
from custom_components.sonoff_toolkit.bindings import BINDINGS, BindingTables  # noqa: E402
from custom_components.sonoff_toolkit.membership import CHANNEL  # noqa: E402


async def exercise(directory: str, *, restart: bool) -> None:
    """Load and unload in the same HA, then repeat with storage from the first run."""
    hass = HomeAssistant(directory)
    hass.config.skip_pip = True
    loader.async_setup(hass)
    hass.config_entries = config_entries.ConfigEntries(hass, {})
    await bootstrap.async_load_base_functionality(hass)
    entry = config_entries.ConfigEntry(
        domain=DOMAIN, data={}, options={}, source="user", title="Toolkit for SONOFF",
        unique_id=DOMAIN, version=1, minor_version=1,
        discovery_keys=MappingProxyType({}), subentries_data=None,
    )
    hass.config.components.add("frontend")
    hass.data[frontend.DATA_EXTRA_MODULE_URL] = set()
    hass.data[frontend.DATA_PANELS] = {}
    hass.http = SimpleNamespace(async_register_static_paths=AsyncMock())
    original = tuple(DEVICE_REGISTRY)
    test_id = "a" * 32
    gateway = EventBase()
    gateway.devices = {}
    # Use a weak-referenceable source, like ZHA's live ZigbeeDevice.
    source = EventBase()
    source.ieee = "cached"
    source.on_network = True
    snapshot = {"rows": [{"cluster": 6}], "time": 1770000000}
    gateway.application_controller = SimpleNamespace(devices={})
    zha = SimpleNamespace(domain="zha", state=config_entries.ConfigEntryState.LOADED,
                          entry_id="fake-zha")
    integration = await loader.async_get_integration(hass, DOMAIN)
    url = f"/{DOMAIN}/{integration.version}/dashboard.js"
    assert integration.has_branding
    try:
        with (
            patch.object(dr.DeviceRegistry, "async_get", return_value=SimpleNamespace(id=test_id)),
            patch.object(dr.DeviceRegistry, "async_get_device_by_identifier",
                         return_value=SimpleNamespace(id=test_id)),
            patch("homeassistant.components.zha.helpers.get_zha_gateway", return_value=gateway),
            patch("homeassistant.helpers.start.async_at_started", return_value=lambda: None) as startup,
            patch.object(config_entries.ConfigEntries, "async_entries", return_value=[]) as entries,
            patch.object(config_entries.ConfigEntries, "async_reload") as reload_zha,
        ):
            # No ZHA entry is a valid state during initial HA configuration.
            assert await toolkit.async_setup_entry(hass, entry)
            command = hass.data[websocket_api.DOMAIN][CHANNEL]
            assert isinstance(hass.data[BINDINGS], BindingTables)
            binding_command = hass.data[websocket_api.DOMAIN][BINDINGS]
            await startup.call_args.args[1](hass)
            reload_zha.assert_not_called()
            assert await toolkit.async_unload_entry(hass, entry)
            await entry._async_process_on_unload(hass)
            entries.return_value = [zha]
            for cycle in range(2):
                assert await toolkit.async_setup_entry(hass, entry)
                assert hass.services.has_service(DOMAIN, "set_inching")
                assert frontend.async_panel_exists(hass, "sonoff-toolkit")
                assert hass.data[frontend.DATA_EXTRA_MODULE_URL] == {url}
                assert hass.http.async_register_static_paths.await_count == 1
                assert hass.data[websocket_api.DOMAIN][CHANNEL] is command
                assert hass.data[websocket_api.DOMAIN][BINDINGS] is binding_command
                tables = hass.data[BINDINGS]
                gateway.devices[source.ieee] = source
                if cycle == 0:
                    assert tables.current(gateway) == {}
                    tables.snapshots[source.ieee] = (source, snapshot)
                else:
                    assert tables.current(gateway) == {source.ieee: snapshot}
                    # A new gateway's device with the same address cannot inherit it.
                    gateway.devices[source.ieee] = EventBase()
                    assert tables.current(gateway) == {}
                gateway.devices.clear()
                assert len(gateway._listeners[ZHA_GW_MSG_DEVICE_LEFT]) == 1
                assert len(gateway._listeners[ZHA_GW_MSG_DEVICE_JOINED]) == 1
                refresh = startup.call_args.args[1]
                await refresh(hass)
                reload_zha.assert_not_called()
                # Simulate a stale restored match once. Actual model matching
                # and upstream ownership are exercised by test_registry.py.
                if cycle == 0:
                    with patch(f"{toolkit.__name__}.quirks.needs_reload", return_value=True):
                        await refresh(hass)
                    reload_zha.assert_awaited_once_with(zha.entry_id)
                    reload_zha.reset_mock()
                if cycle == 0:
                    assert (test_id in hass.data[CHANNEL]) == restart
                    if restart:
                        gateway.emit(ZHA_GW_MSG_DEVICE_JOINED, SimpleNamespace(
                            device_info=SimpleNamespace(ieee="mock")
                        ))
                        assert test_id not in hass.data[CHANNEL]
                    else:
                        # Model a confirmed departure before the delayed save fires.
                        gateway.emit(ZHA_GW_MSG_DEVICE_LEFT, SimpleNamespace(ieee="mock"))
                        assert test_id in hass.data[CHANNEL]
                else:
                    assert (test_id in hass.data[CHANNEL]) != restart, "lost rapid change"
                assert await toolkit.async_unload_entry(hass, entry)
                await entry._async_process_on_unload(hass)
                assert not frontend.async_panel_exists(hass, "sonoff-toolkit")
                assert not hass.data[frontend.DATA_EXTRA_MODULE_URL]
                assert not hass.services.has_service(DOMAIN, "set_inching")
                assert tuple(DEVICE_REGISTRY) == original
                assert CHANNEL not in hass.data
                assert BINDINGS not in hass.data
                assert not any(gateway._listeners.values())
                with patch(f"{toolkit.__name__}.quirks.needs_reload", return_value=True):
                    await refresh(hass)
                reload_zha.assert_not_called()
                gateway.emit(ZHA_GW_MSG_DEVICE_LEFT, SimpleNamespace(ieee="mock"))
            reload_zha.assert_not_called()
    finally:
        await hass.async_stop(force=True)


if __name__ == "__main__":
    with TemporaryDirectory() as directory:
        asyncio.run(exercise(directory, restart=False))
        asyncio.run(exercise(directory, restart=True))
    print("HA setup, reload, teardown, restart and rapid departure persistence OK")
