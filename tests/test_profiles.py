"""Exercise FC11 profiles through zigpy resolution and the actual ZHA entity factory."""

from dataclasses import replace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from zha.quirks import DEVICE_REGISTRY, QUIRK_REGISTRY_ENTRY_ATTR, DeviceMatch
from zigpy.zcl import ClusterType, foundation
from zigpy.zcl.clusters.general import KeepAlive
from zigpy.zcl.clusters.measurement import OccupancySensing
from zigpy.zcl.foundation import Status, WriteAttributesStatusRecord
import zhaquirks
from zhaquirks.builder.discovery import discover_quirks_v2_entities

from custom_components.sonoff_toolkit.quirks import (
    register_entries,
    unregister_entries,
)
from custom_components.sonoff_toolkit.quirks.metering import S60
from custom_components.sonoff_toolkit.quirks.sensors import (
    COOLKIT,
    FC11,
    SENSOR_ENTRIES,
)
from custom_components.sonoff_toolkit.quirks.switches import (
    DUAL,
    SWITCH_ENTRIES,
    UPSTREAM,
)

SERVER = ClusterType.Server
MODELS = {
    e.device_match.applies_to[0].model for e in (*SENSOR_ENTRIES, *SWITCH_ENTRIES)
} | set(UPSTREAM)


@pytest.fixture
def resolve(zigpy_device_from_v2_quirk):
    """Use the full frozen upstream registry, including both S60 branches."""
    zhaquirks.setup()

    def create(model, *, build="1.4.0", firmware=None, manufacturer="SONOFF"):
        clusters = {1: {FC11: SERVER, 6: SERVER}}
        if model == "MG1_5RZ":
            clusters = {1: {OccupancySensing.cluster_id: SERVER}}
        if model in DUAL or model.startswith("ZBM5-2") or model.startswith("ZBM5-3"):
            clusters[2] = {FC11: SERVER, 6: SERVER}
        if model.startswith("ZBM5-3"):
            clusters[3] = {6: SERVER}
        return zigpy_device_from_v2_quirk(
            manufacturer, model, clusters, firmware, build=build
        )

    return create


def _entry(device):
    return getattr(device, QUIRK_REGISTRY_ENTRY_ATTR)


def _entities(device):
    factory = _entry(device).zha_device_factory
    zha_device = factory(device, MagicMock())
    return list(discover_quirks_v2_entities(zha_device))


@pytest.mark.parametrize("model", sorted(MODELS))
async def test_actual_entity_factory(resolve, model):
    raw = resolve(model)
    entry = _entry(raw)
    assert entry.source.module.startswith("custom_components.sonoff_toolkit.")
    declared = entry.zha_device_factory.quirk_definition.entity_metadata
    entities = _entities(raw)
    assert len(entities) == len(declared) > 0
    assert len({(e.PLATFORM, e.unique_id) for e in entities}) == len(entities)
    for meta in declared:
        if meta.cluster_id == FC11 and hasattr(meta, "attribute_name"):
            cluster = raw.endpoints[meta.endpoint_id].in_clusters[FC11]
            assert meta.attribute_name in cluster.attributes_by_name


@pytest.mark.parametrize("model", ["SNZB-04PR2", "SNZT-04P"])
async def test_tamper_is_not_door_state(resolve, model):
    raw = resolve(model)
    cluster = raw.endpoints[1].in_clusters[FC11]
    assert cluster.attributes[0x2000].manufacturer_code == COOLKIT
    (entity,) = _entities(raw)
    for value in (0, 1, 0):
        cluster.update_attribute(0x2000, value)
        assert entity.is_on == bool(value)


@pytest.mark.parametrize("model", ["SNZB-02B", "SNZT-02B", "SNZB-02P", "SNZB-02M"])
async def test_signed_offsets_read_and_write(resolve, model):
    raw = resolve(model)
    cluster = raw.endpoints[1].in_clusters[FC11]
    entities = _entities(raw)
    attrs = {0x2003: 50, 0x2004: 50}
    if model == "SNZB-02M":
        attrs[0x2007] = 200
    assert set(cluster.attributes) == attrs.keys()
    for attr, maximum in attrs.items():
        definition = cluster.attributes[attr]
        assert definition.manufacturer_code is None
        entity = next(e for e in entities if e.translation_key == definition.name)
        assert (entity.native_min_value, entity.native_max_value) == (-maximum, maximum)
        cluster.update_attribute(attr, -1250)
        assert entity.native_value == -12.5
        with patch.object(
            cluster,
            "write_attributes",
            AsyncMock(
                return_value=([WriteAttributesStatusRecord(status=Status.SUCCESS)],)
            ),
        ) as write:
            await entity.async_set_native_value(-0.3)
            assert write.call_args.args[0] == {definition.name: -30}


@pytest.mark.parametrize("model", ["SNZB-03PR2", "SNZT-03P"])
async def test_pir_offset_bounds_and_zero(resolve, model):
    raw = resolve(model)
    (entity,) = _entities(raw)
    assert (entity.native_min_value, entity.native_max_value) == (-1000, 1000)
    for value in (-1000, 0, 1000):
        raw.endpoints[1].in_clusters[FC11].update_attribute(0x2018, value)
        assert entity.native_value == value


def test_manufacturer_cluster_and_model_isolation(resolve, zigpy_device_from_v2_quirk):
    for model in MODELS:
        assert not hasattr(
            resolve(model, manufacturer="Other"), QUIRK_REGISTRY_ENTRY_ATTR
        )
    for clusters in ({1: {}}, {1: {FC11: ClusterType.Client}}):
        raw = zigpy_device_from_v2_quirk("SONOFF", "SNZB-02P", clusters)
        assert not hasattr(raw, QUIRK_REGISTRY_ENTRY_ATTR)


def test_other_handler_blocks_only_its_model(resolve):
    with DEVICE_REGISTRY.preserve_state():
        original = next(
            entry
            for entry in DEVICE_REGISTRY
            if isinstance(entry.device_match, DeviceMatch)
            and ("SONOFF", "ZBMINIR2") in entry.device_match.applies_to
        )
        rival = replace(
            original,
            device_match=replace(
                original.device_match,
                applies_to=original.device_match.applies_to[:1],
            ),
            source=None,
        )
        DEVICE_REGISTRY.register(rival)
        before = tuple(DEVICE_REGISTRY)
        owned = register_entries()
        assert _entry(resolve("ZBMINIR2")) is rival
        assert _entry(resolve("MINI-ZBD")) in owned
        assert not register_entries()
        unregister_entries(owned)
        assert tuple(DEVICE_REGISTRY) == before


@pytest.mark.parametrize("firmware", [None, 0x2002, 0x2003])
def test_preserve_s60_firmware_fixes(resolve, firmware):
    raw = resolve(S60[0], firmware=firmware)
    assert (raw.endpoints[1].on_off.__class__.__name__ == "SonoffS60OnOff") == (
        firmware is None or firmware < 0x2003
    )
    assert "energy_today" in raw.endpoints[1].in_clusters[FC11].attributes_by_name
    assert _entry(raw).zha_device_factory.quirk_definition.disabled_default_entities


def test_firmware_guards_and_upstream_keepalive(resolve):
    for build in (None, "bad", "1.0.18", "1.0.19"):
        raw = resolve("ZBMINIL2", build=build)
        assert KeepAlive.cluster_id in raw.endpoints[1].out_clusters
        assert (
            "external_trigger_mode"
            in raw.endpoints[1].in_clusters[FC11].attributes_by_name
        ) == (build == "1.0.19")
    for build in (None, "1.2.9", "1.3.0"):
        raw = resolve("BASIC-ZB1GSP", build=build)
        assert (
            "total_output_energy"
            in raw.endpoints[1].in_clusters[FC11].attributes_by_name
        ) == (build == "1.3.0")


@pytest.mark.parametrize(
    "model,minimum",
    [
        ("ZBMINIR2", "1.1.0"),
        ("MINI-ZB2GS", "1.1.2"),
        ("MINI-ZB2GS-L", "1.0.5"),
        ("MINI-ZBD", None),
        ("MINI-ZB1GS", "1.0.0"),
        ("MINI-ZB1GSP", "1.0.0"),
    ],
)
def test_live_actions_do_not_replay_on_cache_updates(resolve, model, minimum):
    from zha.zigbee.endpoint import Endpoint
    from zigpy.profiles.zha import PROFILE_ID

    for build in (None, minimum):
        raw = resolve(model, build=build)
        triggers = _entry(
            raw
        ).zha_device_factory.quirk_definition.device_automation_triggers
        supported = build or model in ("MINI-ZB1GS", "MINI-ZB1GSP")
        for ep in (1, 2) if model in DUAL else (1,):
            endpoint = raw.endpoints[ep]
            endpoint.profile_id = PROFILE_ID
            device = MagicMock()
            zha_ep = Endpoint.new(endpoint, device)
            cluster = endpoint.in_clusters[FC11]
            commands = {
                t["command"] for t in triggers.values() if t["endpoint_id"] == ep
            }
            if not supported:
                assert commands == {"toggle"}
                assert 0x28 not in cluster.attributes
                continue
            assert "double_click" in commands
            cluster.update_attribute(0x28, 2)
            device.emit_zha_event.assert_not_called()
            for code in (2, 2, 0xFF):
                # Global report, no default response, uint8, attribute 0x0028.
                header, args = cluster.deserialize(
                    bytes([0x18, 1, 0x0A, 0x28, 0, 0x20, code])
                )
                cluster.handle_cluster_general_request(header, args)
            assert device.emit_zha_event.call_count == 2
            data = device.emit_zha_event.call_args.args[0]
            assert (data["command"], data["endpoint_id"], data["cluster_id"]) == (
                "double_click",
                ep,
                FC11,
            )
            zha_ep.on_remove()


@pytest.mark.parametrize(
    "model", ["MINI-ZB1GSP", "MINI-ZB1GP", "BASIC-ZB1GSP", "S61SZBTPB"]
)
def test_metering_units_and_relay_state(resolve, model):
    raw = resolve(model)
    ep = raw.endpoints[1]
    cluster = ep.in_clusters[FC11]
    meters = {e.translation_key: e for e in _entities(raw)}
    power = 5625 if model == "S61SZBTPB" else -5625
    for attr, value in (
        (0x7004, 21),
        (0x7005, 220500),
        (0x7006, power & 0xFFFFFFFF),
        (0x7009, 1234),
    ):
        cluster.update_attribute(attr, value)
    assert meters["energy_today"].native_value == 1.234
    assert meters["active_power"].native_value == power / 1000
    assert meters["ac_current"].native_value == 0.021
    ep.on_off.update_attribute(0, False)
    if model in ("BASIC-ZB1GSP", "S61SZBTPB"):
        assert meters["ac_current"].native_value == 0
        cluster.update_attribute(0x7004, 22)
        assert meters["ac_current"].native_value == 0
        assert meters["active_power"].native_value == (
            0 if model == "S61SZBTPB" else -5.625
        )
        assert meters["ac_voltage"].native_value == 220.5
        assert meters["energy_today"].native_value == 1.234
        ep.on_off.update_attribute(0, True)
        cluster.update_attribute(0x7004, 22)
        assert meters["ac_current"].native_value == 0.022
    else:
        assert meters["ac_current"].native_value == 0.021


def test_guarded_extension_skips_unverified_versions(resolve, monkeypatch):
    from custom_components.sonoff_toolkit.quirks import augment

    monkeypatch.setattr(augment, "COMPATIBLE", False)
    raw = resolve("ZBMINIR2")
    assert _entry(raw).source.module == "zhaquirks.sonoff.zbminir2"
    assert 0x14 not in raw.endpoints[1].in_clusters[FC11].attributes
    assert (
        "temperature_offset"
        in resolve("SNZB-02P").endpoints[1].in_clusters[FC11].attributes_by_name
    )


@pytest.mark.parametrize(
    "model",
    ["ZBMINIR2", "MINI-ZBD", *DUAL, *("MINI-ZB1GS", "MINI-ZB1GSP"), "MINI-ZBDIM"],
)
async def test_delay_units_and_per_channel_writes(resolve, model):
    raw = resolve(model)
    entities = _entities(raw)
    delays = [e for e in entities if e.translation_key == "delayed_power_on_time"]
    assert len(delays) == (2 if model in DUAL else 1)
    for ep, entity in enumerate(delays, 1):
        if model in (*DUAL, "MINI-ZBD", "ZBMINIR2"):
            assert 6 in raw.endpoints[ep].out_clusters
            assert _entry(
                raw
            ).zha_device_factory.quirk_definition.disabled_default_entities
        cluster = raw.endpoints[ep].in_clusters[FC11]
        cluster.update_attribute(0x15, 3)
        assert entity.native_value == 1.5
        success = ([WriteAttributesStatusRecord(status=Status.SUCCESS)],)
        with patch.object(
            cluster, "write_attributes", AsyncMock(return_value=success)
        ) as write:
            await entity.async_set_native_value(3599.5)
            assert write.call_args.args[0] == {"delayed_power_on_time": 7199}


@pytest.mark.parametrize("model", ["S61SZBTPB", "BASIC-ZB1GSP"])
def test_protection_is_opt_in_with_separate_caps(resolve, model):
    raw = resolve(model)
    declared = _entry(raw).zha_device_factory.quirk_definition.entity_metadata
    safety = [
        e
        for e in declared
        if "_limit" in e.translation_key
        or e.translation_key == "outlet_control_protect"
    ]
    assert len(safety) == 7
    assert all(e.initially_disabled for e in safety)
    entities = {e.translation_key: e for e in _entities(raw)}
    assert entities["current_limit"].native_max_value == (
        15 if model == "S61SZBTPB" else 32
    )
    assert entities["power_limit"].native_max_value == (
        3600 if model == "S61SZBTPB" else 7680
    )
    raw.endpoints[1].in_clusters[FC11].update_attribute(0x700D, 12700)
    assert entities["current_limit"].native_value == pytest.approx(12.7)


def test_fault_bits_and_frequency(resolve):
    device = resolve("MINI-ZB1GSP")
    entities = {e.translation_key: e for e in _entities(device)}
    cluster = device.endpoints[1].in_clusters[FC11]
    cluster.update_attribute(0x0010, 0x07020005)
    assert entities["device_overheated"].is_on
    assert entities["overload_protection"].is_on
    assert not entities["metering_communication_error"].is_on
    cluster.update_attribute(0x0010, 0x06020001)
    assert entities["device_overheated"].is_on is None
    cluster.update_attribute(0x7029, 5012)
    assert entities["frequency"].native_value == 50.12
    cluster.update_attribute(0x701C, 7200)
    assert entities["today_runtime"].native_value == 2


def test_wall_switch_retains_upstream_children_and_triggers(resolve):
    raw = resolve("ZBM5-3C-80/86")
    factory = _entry(raw).zha_device_factory.quirk_definition
    assert len(factory.device_automation_triggers) == 3
    assert {
        e.child_device_id
        for e in factory.entity_metadata
        if isinstance(e.child_device_id, str)
    } == {"1", "2", "3"}
    assert (
        len([e for e in factory.entity_metadata if e.translation_key == "network_led"])
        == 1
    )
    assert all(6 in raw.endpoints[ep].out_clusters for ep in (1, 2, 3))


@pytest.mark.parametrize(
    "model,attribute,value,payload,manufacturer",
    [
        ("SNZT-03P", "illumination_offset", -1000, "18202918fc", None),
        ("SNZB-02B", "temperature_offset", -30, "032029e2ff", None),
        ("SNZB-02M", "pressure_offset", 20000, "072029204e", None),
        ("ZBMicro", "turbo_mode", 20, "1200291400", COOLKIT),
        ("MINI-ZB1GS", "turbo_mode", 20, "1200291400", None),
        ("MINI-ZB2GS", "delayed_power_on_time", 3, "1500210300", None),
    ],
)
async def test_wire_types_and_manufacturer_header(
    resolve, model, attribute, value, payload, manufacturer
):
    ep = resolve(model).endpoints[1]
    with patch.object(
        ep,
        "request",
        AsyncMock(return_value=([WriteAttributesStatusRecord(status=Status.SUCCESS)],)),
    ) as request:
        await ep.in_clusters[FC11].write_attributes({attribute: value})
    header, data = foundation.ZCLHeader.deserialize(request.call_args.kwargs["data"])
    assert header.command_id == foundation.GeneralCommand.Write_Attributes
    assert header.manufacturer == manufacturer
    assert data == bytes.fromhex(payload)


def test_coverage_matches_documented_catalog():
    """Catch drift between the shipped recognition list and profile counts."""
    import json
    from pathlib import Path
    from custom_components.sonoff_toolkit.quirks import ENTRIES

    root = Path(__file__).resolve().parents[1]
    catalog = (root / "custom_components/sonoff_toolkit/www/catalog.js").read_text()
    rows = json.loads(catalog.split("export const families = ", 1)[1].split(";", 1)[0])
    recognized = {model for *_, names in rows for model in names.split()}
    standalone = {m.model for entry in ENTRIES for m in entry.device_match.applies_to}
    assert len(standalone) == 18 and len(UPSTREAM) == 14
    assert standalone.isdisjoint(UPSTREAM)
    assert len(MODELS) == 30
    assert standalone | set(UPSTREAM) <= recognized
    assert len(recognized - standalone - set(UPSTREAM)) == 47
