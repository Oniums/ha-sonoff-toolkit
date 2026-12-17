"""Check attribute values against the active ZHA definition without radio I/O."""

from enum import Enum, Flag
from typing import Any

import probatio
from homeassistant.components import websocket_api
from homeassistant.components.zha.helpers import IEEE_SCHEMA, get_zha_gateway
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from zha.application.helpers import convert_zcl_value
from zigpy.zcl.foundation import ZCLAttributeAccess, ZCLAttributeDef

from .const import DOMAIN
from .membership import CHANNEL

CHECK_ATTRIBUTE = f"{DOMAIN}/check_attribute"


def writable(definition: ZCLAttributeDef) -> bool:
    """Offer the editor only for writable scalar types understood by the card."""
    allowed = ZCLAttributeAccess.Write | ZCLAttributeAccess.Write_Optional
    return bool(definition.access & allowed) and issubclass(definition.type, (str, int))


def accepts_value(definition: ZCLAttributeDef, value: int | str) -> bool:
    """Match ZHA's converter and verify wire encoding before submitting the service."""
    kind = definition.type
    if type(value) not in (int, str) or not writable(definition):
        return False
    if isinstance(value, str):
        if not value.strip() or len(value) > 254 or not issubclass(kind, (str, Enum)):
            return False
    else:
        lower = getattr(kind, "min_value", None)
        upper = getattr(kind, "max_value", None)
        if lower is None or upper is None or not lower <= value <= upper:
            return False
    try:
        converted = convert_zcl_value(value, kind)
        # zigpy can synthesize a member for unknown enum values when decoding reports.
        if issubclass(kind, Enum) and not issubclass(kind, Flag) and converted not in list(kind):
            return False
        converted.serialize()
    except (KeyError, TypeError, ValueError, OverflowError, AttributeError):
        return False
    return True


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): CHECK_ATTRIBUTE,
        probatio.Required("ieee"): IEEE_SCHEMA,
        probatio.Required("endpoint_id"): probatio.All(int, probatio.Range(min=1, max=240)),
        probatio.Required("cluster_id"): probatio.All(int, probatio.Range(min=0, max=65535)),
        probatio.Required("cluster_type"): probatio.In(("in", "out")),
        probatio.Optional("attribute"): probatio.All(int, probatio.Range(min=0, max=65535)),
        probatio.Optional("value"): probatio.Any(str, int),
    }
)
@callback
def check_attribute(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Use the same endpoint, direction and attribute lookup as the ZHA write service."""
    valid = False
    if CHANNEL in hass.data:
        try:
            device = get_zha_gateway(hass).get_device(msg["ieee"])
            cluster = device.async_get_cluster(
                msg["endpoint_id"], msg["cluster_id"], msg["cluster_type"]
            )
            if "attribute" not in msg and "value" not in msg:
                editable = [
                    key for key, attr in cluster.attributes.items()
                    if writable(attr) and not cluster.is_attribute_unsupported(attr)
                ]
                connection.send_result(msg["id"], {"writable": editable})
                return
            attr = cluster.find_attribute(msg["attribute"])
            valid = not cluster.is_attribute_unsupported(attr) and accepts_value(attr, msg["value"])
        except (AttributeError, KeyError, ValueError, TypeError, RuntimeError, HomeAssistantError):
            # The radio or definition can disappear while a confirmation is open.
            valid = False
    connection.send_result(msg["id"], {"valid": valid})
