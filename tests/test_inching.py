"""Verify exact wire frames, permissions and rejection paths with no radio."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

pytest.importorskip("homeassistant")

from homeassistant.exceptions import (
    HomeAssistantError,
    ServiceValidationError,
    Unauthorized,
)
import probatio
from zha.quirks import QUIRK_REGISTRY_ENTRY_ATTR
import zhaquirks
from zigpy.zcl import ClusterType
from zigpy.zcl.foundation import Status, ZCLHeader

from custom_components.sonoff_toolkit import inching
from custom_components.sonoff_toolkit.quirks.sensors import COOLKIT, FC11

OPTIONS = dict(device_id="a" * 32, channel=1, enabled=True, mode="off", seconds=1.5)


@pytest.mark.parametrize(
    "field,value",
    [
        ("seconds", 0),
        ("seconds", True),
        ("seconds", 1.25),
        ("seconds", 3600),
        ("seconds", float("inf")),
        ("seconds", float("nan")),
        ("seconds", "1.5"),
        ("enabled", 0),
        ("enabled", "False"),
        ("mode", "toggle"),
        ("channel", True),
        ("channel", 3),
        ("device_id", "anything"),
        ("extra", 1),
    ],
)
def test_invalid_action_fields(field, value):
    with pytest.raises(probatio.Invalid):
        inching.SCHEMA({**OPTIONS, field: value})


@pytest.fixture
def relay(zigpy_device_from_v2_quirk):
    zhaquirks.setup()

    def make(model):
        endpoints = {1: {FC11: ClusterType.Server, 6: ClusterType.Server}}
        if model == "MINI-ZB2GS":
            endpoints[2] = endpoints[1]
        raw = zigpy_device_from_v2_quirk("SONOFF", model, endpoints)
        return SimpleNamespace(available=True, device=raw), (
            getattr(raw, QUIRK_REGISTRY_ENTRY_ATTR),
        )

    return make


@pytest.mark.parametrize("model", sorted(inching.MODELS))
async def test_command_frames(relay, model):
    device, owned = relay(model)
    response = SimpleNamespace(command_id=1, status=Status.SUCCESS)
    for channel in (1, 2) if model == "MINI-ZB2GS" else (1,):
        endpoint = device.device.endpoints[channel]
        with patch.object(
            endpoint, "request", AsyncMock(return_value=response)
        ) as request:
            await inching._send(
                device, owned, channel=channel, enabled=True, mode="off", seconds=1.5
            )
        request.assert_awaited_once()
        args = request.call_args.kwargs
        header, data = ZCLHeader.deserialize(args["data"])
        assert args["cluster"] == FC11 and args["retries"] == 0
        assert header.manufacturer == COOLKIT and header.command_id == 1
        assert data == bytes.fromhex(
            "0117078080000300000012" if channel == 1 else "0117078080010300000013"
        )


def test_time_mode_and_checksum():
    from functools import reduce
    from operator import xor

    for time in (0.5, 128, 3599.5):
        frame = inching._packet(enabled=False, mode="on", channel=1, seconds=time)
        assert len(frame) == 11 and frame[4] == 1 and reduce(xor, frame) == 0
        assert int.from_bytes(frame[6:8], "little") == time * 2


async def test_rejections_and_timeout(relay):
    device, owned = relay("ZBMINIR2")
    options = {k: v for k, v in OPTIONS.items() if k != "device_id"}
    endpoint = device.device.endpoints[1]
    with patch.object(endpoint, "request", AsyncMock()) as request:
        with pytest.raises(ServiceValidationError):
            await inching._send(device, (), **options)
        with pytest.raises(ServiceValidationError):
            await inching._send(device, owned, **{**options, "channel": 2})
        device.available = False
        with pytest.raises(ServiceValidationError):
            await inching._send(device, owned, **options)
        device.available = True
        request.assert_not_called()
        for result in (
            None,
            SimpleNamespace(status=Status.FAILURE, command_id=1),
            TimeoutError(),
        ):
            request.side_effect = [result]
            with pytest.raises(HomeAssistantError):
                await inching._send(device, owned, **options)


async def test_admin_service_target_and_departures(relay):
    from homeassistant.core import Context, ServiceCall
    from homeassistant.helpers import service

    device, owned = relay("ZBMicro")
    hass = MagicMock(data={})
    entry = MagicMock()
    hass.auth.async_get_user = AsyncMock(return_value=SimpleNamespace(is_admin=False))
    inching.register_inching(hass, entry, owned)
    registered = hass.services.async_register.call_args.args[2]
    assert registered.func is service._async_admin_handler
    call = ServiceCall(
        hass, "sonoff_toolkit", "set_inching", OPTIONS, context=Context(user_id="guest")
    )
    with pytest.raises(Unauthorized):
        await registered(call)
    handler = registered.args[1].target
    record = SimpleNamespace(
        identifiers={("zha", str(device.device.ieee))}, disabled_by=None
    )
    with (
        patch.object(inching.dr, "async_get") as registry,
        patch.object(inching, "get_zha_gateway") as gateway,
        patch.object(inching, "_send", AsyncMock()) as send,
    ):
        registry.return_value.async_get.return_value = record
        gateway.return_value.get_device.return_value = device
        hass.data[inching.CHANNEL] = {OPTIONS["device_id"]: 42}
        with pytest.raises(ServiceValidationError):
            await handler(call)
        hass.data.clear()
        record.identifiers.add(("zha", "bad"))
        record.disabled_by = "user"
        with pytest.raises(ServiceValidationError):
            await handler(call)
        record.disabled_by = None
        send.assert_not_called()
        await handler(call)
        gateway.return_value.get_device.assert_called_once_with(device.device.ieee)
        send.assert_awaited_once_with(
            device, owned, channel=1, enabled=True, mode="off", seconds=1.5
        )


def test_ha_action_description_and_card_models():
    """Check the form against Home Assistant's real action schema and the UI list."""
    import json
    from pathlib import Path
    import re
    from homeassistant.helpers.service import _SERVICES_SCHEMA
    import yaml

    root = Path(inching.__file__).parent
    services = _SERVICES_SCHEMA(yaml.safe_load((root / "services.yaml").read_text()))
    assert set(services["set_inching"]["fields"]) == set(OPTIONS)
    script = (root / "www/inching.js").read_text()
    models = script.split("new Set([", 1)[1].split("])", 1)[0]
    assert set(json.loads(re.sub(r",\s*$", "", "[" + models) + "]")) == inching.MODELS
