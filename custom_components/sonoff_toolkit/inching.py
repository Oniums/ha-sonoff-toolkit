"""Admin action for SONOFF's write-only inching command on supported ZHA relays."""

from functools import reduce
from operator import xor
import re
from typing import Any

from homeassistant.components.zha.helpers import get_zha_gateway
from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.service import async_register_admin_service
import probatio as vol
from zha.quirks import QUIRK_REGISTRY_ENTRY_ATTR
import zigpy.types as t
from zigpy.exceptions import ZigbeeException
from zigpy.zcl.foundation import Status

from .const import DOMAIN
from .membership import CHANNEL
from .quirks.sensors import COOLKIT, FC11

ACTION = "set_inching"
MODELS = frozenset(
    {
        "S60ZBTPF",
        "S60ZBTPG",
        "S61SZBTPB",
        "BASIC-ZB1GSP",
        "ZBMicro",
        "ZBMINIR2",
        "MINI-ZBD",
        "MINI-ZB2GS",
        "MINI-ZB1GS",
        "MINI-ZB1GSP",
        "MINI-ZBDIM",
    }
)


class ProtocolData(t.Struct):
    """FC11 command 1 carries raw bytes with its own embedded length."""

    data: t.Bytes


def _seconds(value: Any) -> float:
    # Use the common range. Larger advertised values on a few models would
    # overflow the two-byte half-second field.
    if type(value) not in (float, int) or not (0.5 <= value <= 3599.5) or value % 0.5:
        raise vol.Invalid("Use 0.5 to 3599.5 seconds in half-second steps")
    return float(value)


def _channel(value: Any) -> int:
    if type(value) not in (float, int) or value not in (1, 2):
        raise vol.Invalid("Select channel 1 or 2")
    return int(value)


SCHEMA = vol.Schema(
    {
        vol.Required("device_id"): vol.All(str, vol.Match(r"^[0-9a-f]{32}$")),
        vol.Required("enabled"): bool,
        vol.Required("mode"): vol.In(("on", "off")),
        vol.Required("seconds"): _seconds,
        vol.Optional("channel", default=1): _channel,
    }
)


def _packet(*, enabled: bool, mode: str, seconds: float, channel: int) -> bytes:
    """Encode the validated fields and XOR checksum of the entire inner frame."""
    flags = (0x80 if enabled else 0) | int(mode == "on")
    data = bytes([1, 0x17, 7, 0x80, flags, channel - 1])
    data += int(seconds * 2).to_bytes(2, "little") + bytes(2)
    return data + bytes([reduce(xor, data)])


async def _send(device: Any, entries: tuple, *, channel: int, **options: Any) -> None:
    """Limit commands to the live, owned profile and its physical output."""
    if device is None or not device.available:
        raise ServiceValidationError("The ZHA device is unavailable")
    raw = device.device
    rule = getattr(raw, QUIRK_REGISTRY_ENTRY_ATTR, None)
    if (
        raw.manufacturer != "SONOFF"
        or raw.model not in MODELS
        or not any(rule is owned for owned in entries)
        or (channel != 1 and raw.model != "MINI-ZB2GS")
        or channel not in raw.endpoints
        or FC11 not in raw.endpoints[channel].in_clusters
    ):
        raise ServiceValidationError(
            "Inching is unavailable for this device or channel"
        )
    cluster = raw.endpoints[channel].in_clusters[FC11]
    try:
        response = await cluster.request(
            False,
            1,
            ProtocolData,
            _packet(channel=channel, **options),
            manufacturer=COOLKIT,
            expect_reply=True,
            retries=0,
        )
    except (ZigbeeException, TimeoutError) as err:
        raise HomeAssistantError(
            "No Zigbee confirmation. Check the device before retrying."
        ) from err
    if (
        getattr(response, "status", None) != Status.SUCCESS
        or getattr(response, "command_id", None) != 1
    ):
        raise HomeAssistantError("The device did not confirm the inching command")


def register_inching(hass: HomeAssistant, entry: Any, entries: tuple) -> None:
    """Resolve one HA registry ID per call, never a name or a user-supplied endpoint."""

    async def handle(call: ServiceCall) -> None:
        fields = dict(call.data)
        device_id = fields.pop("device_id")
        record = dr.async_get(hass).async_get(device_id)
        if (
            not record
            or record.disabled_by is not None
            or device_id in hass.data.get(CHANNEL, {})
        ):
            raise ServiceValidationError("Select an active ZHA device")
        addresses = [
            name
            for domain, name in record.identifiers
            if domain == "zha"
            and re.fullmatch(r"(?:[0-9a-fA-F]{2}:){7}[0-9a-fA-F]{2}", name)
        ]
        if len(addresses) != 1:
            raise ServiceValidationError("Select one physical ZHA device")
        try:
            device = get_zha_gateway(hass).get_device(t.EUI64.convert(addresses[0]))
        except (KeyError, ValueError) as err:
            raise HomeAssistantError("ZHA is not ready") from err
        await _send(device, entries, **fields)

    async_register_admin_service(hass, DOMAIN, ACTION, handle, schema=SCHEMA)
    entry.async_on_unload(lambda: hass.services.async_remove(DOMAIN, ACTION))
