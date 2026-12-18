"""Replay disposal and re-registration in a temporary HA, with synthetic radio and devices."""

import asyncio
import json
import logging
import sys
from datetime import timedelta
from functools import partial
from pathlib import Path
from tempfile import TemporaryDirectory
from types import MappingProxyType, SimpleNamespace
from unittest.mock import AsyncMock, Mock

from homeassistant import bootstrap, loader
from homeassistant import config_entries as ce
from homeassistant.components import search
from homeassistant.components.zha import services
from homeassistant.components.zha.helpers import (
    SIGNAL_REMOVE_ENTITIES,
    EntityReference,
    ZHAGatewayProxy,
    get_zha_data,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import DeviceInfo, Entity
from homeassistant.helpers.entity_platform import EntityPlatform
from homeassistant.setup import async_setup_component
from zha.application.gateway import Gateway
from zha.application.helpers import CoordinatorConfiguration, ZHAConfiguration, ZHAData
from zigpy.application import ControllerApplication
from zigpy.types import EUI64

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from custom_components.sonoff_toolkit.bindings import BindingTables  # noqa: E402
from custom_components.sonoff_toolkit.membership import CHANNEL, async_track_departures  # noqa: E402

IEEE = EUI64.convert("01:02:03:04:05:06:07:08")
IDS = {("zha", str(IEEE))}


class TestRadio:
    """Keep zigpy's actual removal and async leave code, simulating only its I/O."""

    remove = ControllerApplication.remove
    _remove_device = ControllerApplication._remove_device

    def __init__(self, gateway):
        self.gateway = gateway
        self.device_stores = Mock()
        self.devices = {}

    def listener_event(self, name, obj):
        """Forward zigpy removal events through the active ZHA gateway."""
        getattr(self.gateway, name)(obj)

    def create_task(self, task, label):
        """Expose the pending leave so the test controls its completion."""
        self.pending = asyncio.create_task(task)


class Enabled(Entity):
    """Use the real HA entity lifecycle and ZHA's removal signal and barrier."""

    _attr_should_poll = False
    _attr_unique_id = "sample_live"
    _attr_name = "Test"
    _attr_state = "ok"
    _attr_device_info = DeviceInfo(identifiers=IDS, name="Test")

    async def async_added_to_hass(self):
        """Participate in the same removal barrier as a live ZHA sensor."""
        self.done = self.hass.loop.create_future()
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass,
                f"{SIGNAL_REMOVE_ENTITIES}_{IEEE}",
                partial(self.async_remove, force_remove=True),
            )
        )
        self.async_on_remove(lambda: self.done.set_result(True))


def entry(hass, domain):
    """Register synthetic ownership without launching the physical integration."""
    result = ce.ConfigEntry(
        domain=domain,
        data={},
        options={},
        source="user",
        title="Test",
        unique_id=domain,
        version=1,
        minor_version=1,
        discovery_keys=MappingProxyType({}),
        subentries_data=None,
    )
    hass.config_entries._entries[result.entry_id] = result
    result._async_set_state(hass, ce.ConfigEntryState.LOADED, None)
    return result


async def exercise(directory: str, *, leave_first: bool) -> None:
    """Inspect HA and ZHA before leave, after leave, after remove and on rejoin."""
    hass = HomeAssistant(directory)
    hass.config.skip_pip = True
    loader.async_setup(hass)
    hass.config_entries = ce.ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    await bootstrap.async_load_base_functionality(hass)
    z = entry(hass, "zha")
    kit = entry(hass, "sonoff_toolkit")
    other = entry(hass, "template")
    device_reg, entities = dr.async_get(hass), er.async_get(hass)
    gateway = Gateway(
        ZHAData(
            config=ZHAConfiguration(
                coordinator_configuration=CoordinatorConfiguration(path="simulation")
            )
        )
    )
    radio = gateway.application_controller = TestRadio(gateway)
    proxy = ZHAGatewayProxy(hass, z, gateway)
    get_zha_data(hass).gateway_proxy = proxy
    services.async_setup_services(hass)

    def make():
        return device_reg.async_get_or_create(
            config_entry_id=z.entry_id, identifiers=IDS, name="Sample"
        )

    dev = make()
    sub = device_reg.async_get_or_create_child(
        parent_device_id=dev.id,
        config_entry_id=z.entry_id,
        identifiers={("zha", f"{IEEE}-1")},
        name="child",
    )

    def record(uid, owner=z, device=dev, disabled=None):
        return entities.async_get_or_create(
            "sensor",
            owner.domain,
            uid,
            config_entry=owner,
            device_id=device.id,
            disabled_by=disabled,
        )

    off = record("disabled", disabled=er.RegistryEntryDisabler.USER)
    ch = record("sample_child", device=sub)
    foreign = record("external", owner=other)
    ep = EntityPlatform(
        hass=hass,
        logger=logging.getLogger("sample"),
        domain="sensor",
        platform_name="zha",
        platform=None,
        scan_interval=timedelta(seconds=30),
        entity_namespace=None,
    )
    ep.config_entry = z
    live = Enabled()
    await ep.async_add_entities([live])
    live_id = live.entity_id
    await hass.async_block_till_done()
    assert hass.states.get(live_id) and entities.async_get(live_id).device_id == dev.id
    raw = Mock(ieee=IEEE, nwk=10, node_desc=None)
    # Block the simulated leave until the registry has finished processing.
    wait = asyncio.Event()

    async def no_ack(**kwargs):
        await wait.wait()
        raise TimeoutError

    raw.zdo.leave = no_ack
    radio.devices[IEEE] = raw
    info = SimpleNamespace(ieee=IEEE)
    device = SimpleNamespace(
        ieee=IEEE,
        extended_device_info=info,
        is_active_coordinator=False,
        device=raw,
        on_remove=AsyncMock(),
        on_network=True,
        status=None,
        last_seen=None,
        platform_entities={},
    )
    gateway._devices[IEEE] = device
    proxy.device_proxies[IEEE] = SimpleNamespace(
        device_id=dev.id,
        zha_device_info=None,
        async_cleanup_handles=Mock(),
        device=device,
    )
    proxy.ha_entity_refs[IEEE].append(EntityReference(live_id, None, live.done))
    tables = BindingTables()
    tables.snapshots[str(IEEE)] = (device, {"rows": []})
    await async_track_departures(hass, kit, on_leave=tables.forget)

    barrier = hass.loop.create_future()
    proxy.ha_entity_refs[IEEE].append(EntityReference("sensor.pending", None, barrier))
    fired = []

    @callback
    def capture(call):
        """Record actions from a pre-existing rule without real service effects."""
        fired.append(call.service)

    hass.services.async_register("fixture", "record", capture)
    config = {
        "id": "stale_ref",
        "alias": "Reference rule",
        "triggers": [
            {"trigger": "state", "entity_id": live_id, "from": "ok", "to": "changed"}
        ],
        "actions": [{"action": "fixture.record"}],
        "mode": "single",
    }
    assert await async_setup_component(hass, "automation", {"automation": [config]})
    await hass.async_start()
    await hass.async_block_till_done()
    rule = "automation.reference_rule"
    assert hass.states.is_state(rule, "on")
    # Check the same serializers and related search used by the dashboard.
    assert json.loads(sub.json_repr)["parent_device_id"] == dev.id
    assert json.loads(off.partial_json_repr)["disabled_by"] == "user"
    related = search.Searcher(
        hass, search.get_entity_sources(hass), include_disabled_entities=True
    ).async_search(search.ItemType.DEVICE, dev.id)
    assert rule in related["automation"]
    assert {live_id, off.entity_id, ch.entity_id} <= related["entity"]
    registrations = []

    @callback
    def track_registration(event):
        """Verify the event sequence used when the dashboard misses the gap."""
        if event.data["device_id"] == dev.id and event.data["action"] != "update":
            registrations.append(event.data["action"])

    stop = hass.bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, track_registration)
    if leave_first:
        gateway.device_left(raw)
        await hass.async_block_till_done()
        assert dev.id in hass.data[CHANNEL]
        assert not tables.snapshots
        assert device_reg.async_get(dev.id) and entities.async_get(live_id)
        assert IEEE in gateway.devices
    await hass.services.async_call("zha", "remove", {"ieee": str(IEEE)}, blocking=True)
    # An outstanding removal callback keeps the device and disabled entity
    # registered after the service has already returned.
    async with asyncio.timeout(3):
        await live.done
    assert IEEE not in gateway.devices
    assert not tables.current(gateway)
    assert device_reg.async_get(dev.id) and entities.async_get(off.entity_id)
    barrier.set_result(True)
    await hass.async_block_till_done()
    assert device_reg.async_get(dev.id) is None
    assert device_reg.async_get(sub.id) is None
    assert dev.id not in hass.data[CHANNEL]
    assert all(
        entities.async_get(key) is None
        for key in [live_id, off.entity_id, ch.entity_id]
    )
    assert hass.states.get(live_id) is None
    assert entities.async_get(foreign.entity_id).device_id is None
    assert IEEE in radio.devices
    wait.set()
    await radio.pending
    assert IEEE not in radio.devices
    assert hass.states.is_state(rule, "on") and not fired
    dev2 = make()
    again = record("disabled", device=dev2)
    assert dev2.id == dev.id and again.entity_id == off.entity_id
    assert again.disabled_by == er.RegistryEntryDisabler.USER
    second = Enabled()
    await ep.async_add_entities([second])
    await hass.async_block_till_done()
    stop()
    assert registrations == ["remove", "create"], registrations
    assert dev2.created_at == dev.created_at
    assert second.entity_id == live_id and not fired
    second._attr_state = "changed"
    second.async_write_ha_state()
    await hass.async_block_till_done()
    assert fired == ["record"]
    await kit._async_process_on_unload(hass)
    await z._async_process_on_unload(hass)
    await hass.async_block_till_done()
    await hass.async_stop(force=True)


if __name__ == "__main__":
    for leave_first in (False, True):
        with TemporaryDirectory() as directory:
            asyncio.run(exercise(directory, leave_first=leave_first))
        print(
            "Registry cleanup, simulated leave timeout, rejoin and retained automation OK",
            "after departure" if leave_first else "direct",
        )
