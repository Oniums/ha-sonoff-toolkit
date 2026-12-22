"""Read Zigbee binding tables on demand without modifying device bindings."""

import asyncio
from dataclasses import dataclass, field
from time import time
from typing import Any

from homeassistant.components import websocket_api
from homeassistant.components.zha.helpers import IEEE_SCHEMA, get_zha_gateway
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
import probatio
from zigpy.exceptions import DeliveryError, ParsingError, ZigbeeException
from zigpy.zcl import Cluster
from zigpy.zdo.types import Binding, Status

from .const import DOMAIN

BINDINGS = f"{DOMAIN}/bindings"
PAGE_TIMEOUT = 5
TABLE_TIMEOUT = 18
GROUP_ADDRESS = 1
DEVICE_ADDRESS = 3


class TableError(Exception):
    """An incomplete table must never replace a complete reading."""


def _binding(item: Binding) -> dict[str, Any]:
    """Keep both endpoints and the source from the actual ZDO record."""
    target = item.DstAddress
    cluster_id = int(item.ClusterId)
    cluster = Cluster._registry.get(cluster_id)
    row = {
        "source": str(item.SrcAddress),
        "source_ep": int(item.SrcEndpoint),
        "cluster": cluster_id,
        "label": cluster.name if cluster else None,
    }
    if target.addrmode == GROUP_ADDRESS:
        row["group"] = int(target.nwk)
    elif target.addrmode == DEVICE_ADDRESS:
        row.update(target=str(target.ieee), target_ep=int(target.endpoint))
    else:
        raise TableError("invalid")
    return row


async def read_table(device: Any, *, retries: int = 0) -> list[dict[str, Any]]:
    """Read all pages for one source within TABLE_TIMEOUT seconds.

    Each response must advance the requested offset in a stable 8-bit table.
    Preserve duplicates for review. Cancellation or an incomplete response
    discards the whole attempt, never a previously complete result. Zigpy can
    rediscover the route on a retry without extending the total time budget.
    """
    rows = []
    total = None
    async with asyncio.timeout(TABLE_TIMEOUT):
        while total is None or len(rows) < total:
            response = await device.zdo.Mgmt_Bind_req(
                len(rows), timeout=PAGE_TIMEOUT, retries=retries
            )
            if not response or response[0] != Status.SUCCESS:
                if response and response[0] == Status.NOT_SUPPORTED:
                    raise TableError("unsupported")
                if response and response[0] == Status.TIMEOUT:
                    raise TableError("timeout")
                raise TableError("rejected")
            if len(response) != 4:
                raise TableError("invalid")
            _, size, offset, page = response
            if (
                not isinstance(size, int)
                or not 0 <= size <= 255
                or (total is not None and size != total)
                or offset != len(rows)
                or page is None
                or offset + len(page) > size
                or (not page and offset < size)
            ):
                raise TableError("incomplete")
            total = size
            rows.extend(_binding(item) for item in page)
    return rows


@dataclass
class BindingTables:
    """Keep snapshots in RAM for the current setup and physical device only."""

    snapshots: dict[str, tuple[Any, dict]] = field(default_factory=dict)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    _reading: str | None = None

    def forget(self, ieee: Any) -> None:
        """Invalidate this source even if ZHA reuses the object on rejoin."""
        key = str(ieee)
        self.snapshots.pop(key, None)
        if self._reading == key:
            self._reading = None

    def current(self, gateway: Any) -> dict[str, dict]:
        """Evict removed and rejoined devices, including after a gateway reload."""
        live = {str(key): value for key, value in gateway.devices.items()}
        for key, (owner, _) in list(self.snapshots.items()):
            if live.get(key) is not owner or not owner.on_network:
                del self.snapshots[key]
        return {key: snapshot for key, (_, snapshot) in self.snapshots.items()}

    async def refresh(self, source: Any, *, batch: bool = False) -> dict:
        """Retain complete tables on failure. Limit retries to individual reads."""
        key = str(source.ieee)
        owner, previous = self.snapshots.get(key, (None, {}))
        result = dict(previous) if owner is source else {}
        if self.lock.locked():
            return {**result, "error": "busy"}
        async with self.lock:
            self._reading = key
            try:
                if not source.available or not source.on_network:
                    raise TableError("offline")
                rows = await read_table(source.device, retries=0 if batch else 1)
                result = {"rows": rows, "time": int(time())}
            except TableError as err:
                result["error"] = str(err)
            except TimeoutError:
                result["error"] = "timeout"
            except DeliveryError:
                result["error"] = "delivery"
            except ParsingError:
                result["error"] = "invalid"
            except (ZigbeeException, ValueError, TypeError, AttributeError, OSError):
                result["error"] = "failed"
            finally:
                departed = self._reading != key or not source.on_network
                self._reading = None
            if departed:
                self.forget(source.ieee)
                return {"error": "offline"}
            self.snapshots[key] = (source, result)
            return result


@websocket_api.require_admin
@websocket_api.websocket_command(
    {
        probatio.Required("type"): BINDINGS,
        probatio.Optional("ieee"): IEEE_SCHEMA,
        probatio.Optional("batch"): bool,
    }
)
@websocket_api.async_response
async def websocket_bindings(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]
) -> None:
    """Return cached snapshots, or explicitly read one non-coordinator device."""
    store = hass.data.get(BINDINGS)
    try:
        if store is None:
            raise ValueError
        gateway = get_zha_gateway(hass)
        if "ieee" not in msg:
            connection.send_result(msg["id"], store.current(gateway))
            return
        source = gateway.get_device(msg["ieee"])
        if source is None or source.is_active_coordinator:
            raise ValueError
        result = await store.refresh(source, batch=msg.get("batch", False))
        if (
            hass.data.get(BINDINGS) is not store
            or get_zha_gateway(hass) is not gateway
            or gateway.get_device(msg["ieee"]) is not source
        ):
            raise ValueError
    except (ValueError, KeyError, HomeAssistantError, RuntimeError):
        connection.send_error(msg["id"], "unavailable", "ZHA device unavailable")
        return
    connection.send_result(msg["id"], result)
