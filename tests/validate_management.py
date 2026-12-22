"""Validate the dashboard request shapes against installed Home Assistant (offline)."""

from pathlib import Path
import sys
from unittest.mock import Mock, patch

import probatio
from homeassistant.components import search, update
from homeassistant.components.blueprint import websocket_api as blueprint
from homeassistant.components.config import device_registry, entity_registry
from homeassistant.components.history import websocket_api as history
from homeassistant.components.logbook import websocket_api as logbook
from homeassistant.components.trace import websocket_api as trace
from homeassistant.components.zha import websocket_api as zha
from homeassistant.components.zha.services import SERVICE_SCHEMAS
from homeassistant.exceptions import Unauthorized
from zigpy.zcl.clusters.general import Basic

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from custom_components.sonoff_toolkit import attribute_validation as checks  # noqa: E402
from custom_components.sonoff_toolkit import bindings  # noqa: E402


def validate() -> None:
    ieee = "00:11:22:33:44:55:12:00"
    device = {"ieee": ieee}
    cluster = dict(device, endpoint_id=1, cluster_id=0, cluster_type="in")
    attr = dict(cluster, attribute=5)
    all_commands = {
        getattr(f, "_ws_command", None): f
        for m in [
            zha,
            update,
            history,
            trace,
            logbook,
            device_registry,
            entity_registry,
            search,
            blueprint,
            checks,
            bindings,
        ]
        for f in vars(m).values()
        if hasattr(f, "_ws_schema")
    }
    binding = {"source_ieee": ieee, "target_ieee": "00:11:22:33:44:55:12:01"}
    recipe = {"domain": "automation", "path": "sonoff_toolkit/open-v1.yaml"}
    for name, data in {
        "zha/devices/bindable": device,
        "zha/devices/bind": binding,
        "zha/devices/unbind": binding,
        checks.CHECK_ATTRIBUTE: dict(attr, attribute=19, value=2),
        "blueprint/list": {"domain": "automation"},
        "blueprint/save": dict(recipe, yaml="blueprint: {}", allow_override=False,
                               source_url="https://github.com/Oniums/ha-sonoff-toolkit"),
        "blueprint/substitute": dict(recipe, input={"source": "binary_sensor.door"}),
        "history/history_during_period": {
            "entity_ids": ["sensor.rssi"], "start_time": "2026-12-14T05:32:04.100Z",
            "significant_changes_only": False, "include_start_time_state": True,
            "no_attributes": True,
        },
        "update/release_notes": {"entity_id": "update.device", "language": "en"},
        "trace/list": {"domain": "automation", "item_id": "example"},
        "trace/get": {"domain": "automation", "item_id": "example", "run_id": "sample"},
        "zha/device": device,
        "zha/devices": {},
        "zha/groups": {},
        bindings.BINDINGS: device,
        "zha/devices/reconfigure": device,
        "zha/devices/clusters": device,
        "zha/devices/clusters/attributes": cluster,
        "zha/devices/clusters/attributes/value": dict(attr, manufacturer=0x1286),
        "zha/devices/clusters/commands": cluster,
        "logbook/get_events": {
            "device_ids": ["a" * 32],
            "entity_ids": ["binary_sensor.motion"],
            "start_time": "2026-12-14T05:32:04.100Z",
        },
        "config/device_registry/list": {},
        "config/entity_registry/list": {},
        "search/related": {
            "item_type": "device",
            "item_id": "a" * 32,
            "include_disabled_entities": True,
        },
        "config/device_registry/remove": {"device_id": "a" * 32},
    }.items():
        spec = all_commands[name]._ws_schema
        if spec is False:
            assert not data
        else:
            probatio.Schema(spec)(dict(data, id=1, type=name))
        print(name, "OK")
    for key, data in [
        ("permit", dict(device, duration=180)),
        ("permit", dict(device, duration=0)),
        ("ieee_based_service", device),
        (
            "set_zigbee_cluster_attribute",
            dict(attr, attribute=19, value=2, manufacturer=0x1286),
        ),
        (
            "issue_zigbee_cluster_command",
            dict(
                cluster,
                cluster_id=3,
                command=0,
                command_type="server",
                params={"identify_time": 8},
            ),
        ),
    ]:
        SERVICE_SCHEMAS[key](data)
        print(key, "OK")


def validate_preflight() -> None:
    """Real zigpy attribute definitions, no ZHA writes or radio."""
    for number, value, expected in [
        (5, 2, False), (19, -1, False), (19, 256, False), (19, 2, True),
        (19, 0, True), (19, "bad", False), (18, 2, False), (18, 1, True),
        (16, "Hall", True), (16, "A" * 64, False), (16, 2, False),
    ]:
        assert checks.accepts_value(Basic.attributes[number], value) is expected, number
    msg = dict(id=1, type=checks.CHECK_ATTRIBUTE, endpoint_id=1, cluster_id=0,
               cluster_type="in", ieee="00:11:22:33:44:55:12:00", attribute=19, value=2)
    schema = checks.check_attribute._ws_schema
    for key, bad in [("endpoint_id", 0), ("endpoint_id", 241), ("cluster_type", "wrong"),
                     ("attribute", -1), ("cluster_id", 65536), ("value", 2.5)]:
        try:
            schema({**msg, key: bad})
        except probatio.Invalid:
            continue
        raise AssertionError(key)
    hass, conn = Mock(), Mock()
    hass.data = {checks.CHANNEL: {}}
    with patch.object(checks, "get_zha_gateway") as get_gateway:
        device = get_gateway.return_value.get_device.return_value
        cluster = device.async_get_cluster.return_value
        cluster.find_attribute.return_value = Basic.attributes[19]
        cluster.attributes = Basic.attributes
        cluster.is_attribute_unsupported.return_value = False
        conn.user.is_admin = False
        try:
            checks.check_attribute(hass, conn, schema(msg))
        except Unauthorized:
            pass
        else:
            raise AssertionError("non-admin preflight allowed")
        get_gateway.assert_not_called()
        conn.send_result.assert_not_called()
        conn.user.is_admin = True
        checks.check_attribute(hass, conn, schema(msg))
        conn.send_result.assert_called_with(1, {"valid": True})
        device.async_get_cluster.assert_called_once_with(1, 0, "in")
        listing = {k: v for k, v in msg.items() if k not in ("attribute", "value")}
        checks.check_attribute(hass, conn, schema(listing))
        editable = conn.send_result.call_args.args[1]["writable"]
        assert 19 in editable and 5 not in editable
        cluster.is_attribute_unsupported.return_value = True
        checks.check_attribute(hass, conn, schema(msg))
        conn.send_result.assert_called_with(1, {"valid": False})
        cluster.is_attribute_unsupported.return_value = False
        hass.data.clear()
        checks.check_attribute(hass, conn, schema(msg))
        conn.send_result.assert_called_with(1, {"valid": False})
    print("Attribute access, types, bounds, administrator and unload OK")


if __name__ == "__main__":
    validate()
    validate_preflight()
