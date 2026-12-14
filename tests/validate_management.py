"""Validate the dashboard request shapes against installed Home Assistant (offline)."""

import probatio
from homeassistant.components.config import device_registry
from homeassistant.components.logbook import websocket_api as logbook
from homeassistant.components.zha import websocket_api as zha
from homeassistant.components.zha.services import SERVICE_SCHEMAS


def validate():
    ieee = "00:11:22:33:44:55:12:00"
    device = {"ieee": ieee}
    cluster = dict(device, endpoint_id=1, cluster_id=0, cluster_type="in")
    attr = dict(cluster, attribute=5)
    all_commands = {
        getattr(f, "_ws_command", None): f
        for m in [zha, logbook, device_registry]
        for f in vars(m).values()
        if hasattr(f, "_ws_schema")
    }
    for name, data in {
        "zha/device": device,
        "zha/devices": {},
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
        "config/device_registry/remove": {"device_id": "a" * 32},
    }.items():
        spec = all_commands[name]._ws_schema
        if spec is False:
            assert not data
        else:
            probatio.Schema(spec)(dict(data, id=1, type=name))
        print(name, "OK")
    for key, data in [
        ("permit", dict(device, duration=60)),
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


if __name__ == "__main__":
    validate()
