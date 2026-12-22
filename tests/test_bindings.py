"""Exercise the real Zigpy binding structures without a radio."""

import asyncio
import inspect
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, call, patch

import pytest

pytest.importorskip("homeassistant")
from homeassistant.exceptions import Unauthorized
from zigpy import types as t
from zigpy.device import ZigbeeDevice
from zigpy.exceptions import DeliveryError, ParsingError
from zigpy.types import EUI64
from zigpy.zdo.types import Binding, MultiAddress, Status, ZDOCmd

from custom_components.sonoff_toolkit import bindings


SOURCE = EUI64.convert("00:11:22:33:44:55:66:01")
TARGET = EUI64.convert("00:11:22:33:44:55:66:02")
OK = Status.SUCCESS


def record(group=False):
    target = (
        MultiAddress(addrmode=1, nwk=42)
        if group
        else MultiAddress(addrmode=3, ieee=TARGET, endpoint=2)
    )
    row = Binding(
        SrcAddress=SOURCE,
        SrcEndpoint=1,
        ClusterId=0xFC11 if group else 6,
        DstAddress=target,
    )
    parsed, remaining = Binding.deserialize(row.serialize())
    assert not remaining
    return parsed


def device(*responses):
    request = AsyncMock(side_effect=responses)
    return SimpleNamespace(
        ieee=SOURCE,
        available=True,
        on_network=True,
        is_active_coordinator=False,
        device=SimpleNamespace(zdo=SimpleNamespace(Mgmt_Bind_req=request)),
    )


async def test_page_offsets_endpoint_group_and_duplicates():
    source = device([OK, 3, 0, [record(), record()]], [OK, 3, 2, [record(True)]])
    result = await bindings.read_table(source.device)
    assert (
        result[0]
        == result[1]
        == {
            "source": str(SOURCE),
            "source_ep": 1,
            "cluster": 6,
            "label": "On/Off",
            "target": str(TARGET),
            "target_ep": 2,
        }
    )
    assert result[2]["group"] == 42 and result[2]["cluster"] == 0xFC11
    assert "target" not in result[2]
    assert source.device.zdo.Mgmt_Bind_req.await_args_list == [
        call(i, timeout=bindings.PAGE_TIMEOUT, retries=0) for i in (0, 2)
    ]


async def test_one_source_retries_delivery_through_zigpy_without_scanning():
    """Only the controller transport is synthetic. Zigpy routes the actual ZDO reply."""
    app = Mock()
    app._packet_priority_var.get.return_value = t.PacketPriority.NORMAL
    source = device()
    source.device = ZigbeeDevice(app, SOURCE, 0x1234)
    attempts = []

    async def deliver(**kw):
        assert kw["device"] is source.device and kw["cluster"] == ZDOCmd.Mgmt_Bind_req
        assert kw["data"] == bytes([kw["sequence"], 0])
        attempts.append(kw["force_route_discovery"])
        if not kw["force_route_discovery"]:
            raise DeliveryError("no acknowledgement")
        data = bytes([kw["sequence"], 0, 1, 0, 1]) + record().serialize()
        source.device.packet_received(t.ZigbeePacket(
            profile_id=0, cluster_id=ZDOCmd.Mgmt_Bind_rsp, src_ep=0, dst_ep=0,
            data=t.SerializableBytes(data),
        ))

    app.request = deliver
    store = bindings.BindingTables()
    result = await store.refresh(source)
    assert attempts == [False, True]
    assert result["rows"][0]["target"] == str(TARGET)
    attempts.clear()
    assert await store.refresh(source, batch=True) == {**result, "error": "delivery"}
    assert attempts == [False]


@pytest.mark.parametrize(
    ("last", "error"),
    [
        ([OK, 2, 1, []], "incomplete"),
        ([OK, 2, 0, [record()]], "incomplete"),
        ([OK, 3, 1, [record()]], "incomplete"),
        ([OK, 2, 1, [record(), record()]], "incomplete"),
        ([OK, 2], "invalid"),
        ([Status.NOT_SUPPORTED], "unsupported"),
        ([Status.NOT_PERMITTED], "rejected"),
        ([Status.TIMEOUT], "timeout"),
        (DeliveryError("no acknowledgement"), "delivery"),
        (ParsingError(), "invalid"),
        (TimeoutError(), "timeout"),
        (OSError(), "failed"),
    ],
)
async def test_keep_complete_table_after_failed_retry(last, error):
    store = bindings.BindingTables()
    source = device(
        [OK, 1, 0, [record()]], [OK, 2, 0, [record(True)]], last, [OK, 0, 0, []]
    )
    first = await store.refresh(source)
    assert len(first["rows"]) == 1
    assert await store.refresh(source) == {**first, "error": error}
    assert (await store.refresh(source))["rows"] == []


async def test_offline_busy_cancel_and_rejoin():
    store = bindings.BindingTables()
    source = device(asyncio.CancelledError(), [OK, 0, 0, []])
    gateway = SimpleNamespace(devices={SOURCE: source})
    async with store.lock:
        assert await store.refresh(source) == {"error": "busy"}
    source.on_network = False
    assert await store.refresh(source) == {"error": "offline"}
    source.device.zdo.Mgmt_Bind_req.assert_not_called()
    source.on_network = True
    with pytest.raises(asyncio.CancelledError):
        await store.refresh(source)
    result = await store.refresh(source)
    assert store.current(gateway) == {str(SOURCE): result}
    gateway.devices[SOURCE] = device([OK, 0, 0, []])
    assert store.current(gateway) == {}
    await store.refresh(gateway.devices[SOURCE])
    gateway.devices.clear()
    assert store.current(gateway) == {}


async def test_departure_during_read_discards_old_and_late_tables():
    """A new network membership must never inherit a previous source table."""
    store = bindings.BindingTables()
    source = device([OK, 1, 0, [record()]])
    gateway = SimpleNamespace(devices={SOURCE: source})
    original = await store.refresh(source)
    source.available = False
    assert await store.refresh(source) == {**original, "error": "offline"}
    source.available = True

    async def leave_and_rejoin(_device, *, retries):
        assert retries == 1
        store.forget(source.ieee)
        assert not store.current(gateway)
        return original["rows"]

    with patch.object(bindings, "read_table", leave_and_rejoin):
        assert await store.refresh(source) == {"error": "offline"}
    assert not store.current(gateway)


async def test_admin_cache_only_and_stale_gateway():
    store = bindings.BindingTables()
    source = device([OK, 0, 0, []])
    gateway = SimpleNamespace(
        devices={SOURCE: source},
        get_device=lambda ieee: source if ieee == SOURCE else None,
    )
    hass = SimpleNamespace(data={bindings.BINDINGS: store})
    command = bindings.websocket_bindings
    cache = command._ws_schema({"id": 1, "type": bindings.BINDINGS})
    read = command._ws_schema({"id": 2, "type": bindings.BINDINGS, "ieee": str(SOURCE)})
    batch = command._ws_schema({**read, "ieee": str(SOURCE), "batch": True})
    conn = Mock()
    conn.user.is_admin = False
    for msg in (cache, read, batch):
        with pytest.raises(Unauthorized):
            command(hass, conn, msg)
    conn.user.is_admin = True
    handler = inspect.unwrap(command)
    with patch.object(bindings, "get_zha_gateway", return_value=gateway) as get_gateway:
        await handler(hass, conn, cache)
        conn.send_result.assert_called_once_with(1, {})
        source.is_active_coordinator = True
        await handler(hass, conn, read)
        conn.send_error.assert_called_once()
        source.device.zdo.Mgmt_Bind_req.assert_not_called()
        source.is_active_coordinator = False
        get_gateway.side_effect = [gateway, Mock()]
        await handler(hass, conn, read)
        source.device.zdo.Mgmt_Bind_req.assert_awaited_once()
        hass.data.clear()
        await handler(hass, conn, cache)
        assert conn.send_error.call_count == 3 and conn.send_result.call_count == 1
