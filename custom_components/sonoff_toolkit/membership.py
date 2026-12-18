"""Track confirmed network departures separately from ordinary unavailability."""

from time import time

from zha.application.const import ZHA_GW_MSG_DEVICE_JOINED, ZHA_GW_MSG_DEVICE_LEFT

from .const import DOMAIN

CHANNEL = f"{DOMAIN}/departures"


class Departures:
    """Keep HA registry IDs, never addresses or entity names, in the browser feed."""

    def __init__(self, initial, publish, on_leave=None):
        self.ids = dict(initial)
        self.waiting = {}
        self.publish = publish
        self.on_leave = on_leave
        self.gateway = None
        self.unsubs = []

    def update(self, device_id, left, raw=None):
        if not device_id or (device_id in self.ids) == left:
            return
        if left:
            self.ids[device_id] = time()
            self.watch(device_id, raw)
        else:
            del self.ids[device_id]
            if device := self.waiting.pop(device_id, None):
                device.remove_listener(self)
        self.publish()

    def watch(self, device_id, raw):
        if raw is not None and device_id not in self.waiting:
            self.waiting[device_id] = raw
            raw.add_context_listener(self)

    def device_last_seen_updated(self, device, timestamp):
        """A rejoin with the same short address can skip zigpy's device_joined event."""
        if timestamp is None:
            return
        for key, raw in self.waiting.items():
            if device is raw and timestamp.timestamp() > self.ids[key]:
                self.update(key, False)
                return

    def attach(self, gateway, resolve):
        if self.gateway is gateway:
            return
        self.detach()
        self.gateway = gateway

        def departed(event):
            if self.on_leave is not None:
                self.on_leave(event.ieee)
            device = gateway.devices.get(event.ieee)
            self.update(resolve(event.ieee), True, device.device if device else None)

        self.unsubs = [
            gateway.on_event(ZHA_GW_MSG_DEVICE_LEFT, departed),
            gateway.on_event(
                ZHA_GW_MSG_DEVICE_JOINED,
                lambda event: self.update(resolve(event.device_info.ieee), False),
            ),
        ]
        # A restored ZHA device starts with on_network=True even after a leave.
        # Compare actual post-leave traffic, never inferred availability.
        for device in gateway.devices.values():
            key = resolve(device.ieee)
            if getattr(device, "on_network", None) is False:
                self.update(key, True, device.device)
            if key in self.ids:
                if (device.last_seen or 0) > self.ids[key]:
                    self.update(key, False)
                else:
                    self.watch(key, device.device)

    def detach(self):
        for raw in self.waiting.values():
            raw.remove_listener(self)
        self.waiting.clear()
        for remove in self.unsubs:
            remove()
        self.unsubs.clear()
        self.gateway = None


async def async_track_departures(hass, entry, *, on_leave=None):
    """Keep one set of radio listeners across browser sessions and ZHA reloads."""
    from homeassistant.components import websocket_api
    from homeassistant.components.zha.helpers import get_zha_gateway
    from homeassistant.config_entries import (
        SIGNAL_CONFIG_ENTRY_CHANGED,
        ConfigEntryState,
    )
    from homeassistant.core import callback
    from homeassistant.helpers import device_registry as dr
    from homeassistant.helpers.dispatcher import (
        async_dispatcher_connect,
        async_dispatcher_send,
    )
    from homeassistant.helpers.storage import Store

    registry = dr.async_get(hass)
    store = Store(hass, 1, f"{DOMAIN}.departures")
    saved = await store.async_load() or {}

    dirty = False

    @callback
    def publish() -> None:
        """Coalesce bursts, but keep an unload-time barrier for rapid reloads."""
        nonlocal dirty
        dirty = True
        store.async_delay_save(lambda: dict(tracker.ids), 1)
        async_dispatcher_send(hass, CHANNEL)

    tracker = Departures(
        {key: value for key, value in saved.items() if registry.async_get(key)},
        publish,
        on_leave,
    )

    @callback
    def changed(_change, zha_entry):
        if zha_entry.domain != "zha":
            return
        if zha_entry.state is not ConfigEntryState.LOADED:
            tracker.detach()
            return

        def resolve(ieee):
            device = registry.async_get_device_by_identifier(
                ("zha", str(ieee)), zha_entry.entry_id
            )
            return device.id if device else None

        tracker.attach(get_zha_gateway(hass), resolve)

    @callback
    def removed(event):
        if event.data["action"] == "remove":
            tracker.update(event.data["device_id"], False)

    async def flush_departures() -> None:
        """Finish the pending write before a new entry reads the same store."""
        if dirty:
            await store.async_save(dict(tracker.ids))

    entry.async_on_unload(flush_departures)
    entry.async_on_unload(tracker.detach)
    entry.async_on_unload(
        async_dispatcher_connect(hass, SIGNAL_CONFIG_ENTRY_CHANGED, changed)
    )
    entry.async_on_unload(
        hass.bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, removed)
    )
    for zha_entry in hass.config_entries.async_entries("zha"):
        changed(None, zha_entry)

    @websocket_api.websocket_command({"type": CHANNEL})
    @callback
    def subscribe(hass, connection, msg):
        @callback
        def send():
            ids = hass.data.get(CHANNEL)
            connection.send_event(msg["id"], None if ids is None else sorted(ids))

        connection.subscriptions[msg["id"]] = async_dispatcher_connect(
            hass, CHANNEL, send
        )
        connection.send_result(msg["id"])
        send()

    @callback
    def unload():
        hass.data.pop(CHANNEL, None)
        async_dispatcher_send(hass, CHANNEL)

    hass.data[CHANNEL] = tracker.ids
    entry.async_on_unload(unload)
    if CHANNEL not in hass.data.get(websocket_api.DOMAIN, {}):
        websocket_api.async_register_command(hass, subscribe)
    if saved != tracker.ids:
        publish()
    else:
        async_dispatcher_send(hass, CHANNEL)
