"""Map SONOFF FC11 electrical reports without replacing standard ZHA metering."""

from functools import partial
from typing import Any

import zigpy.types as t
from zigpy.zcl.clusters.general import OnOff
from zhaquirks.builder import (
    BinarySensorDeviceClass,
    ReportingConfig,
    SensorDeviceClass,
    SensorStateClass,
)
from zhaquirks.clusters import CustomCluster

from .augment import Profile
from .sensors import FC11

S60 = ("S60ZBTPF", "S60ZBTPG")
METERED = ("MINI-ZB1GP", "MINI-ZB1GSP", "BASIC-ZB1GSP", "S61SZBTPB")
# FC11 accumulated energy is in Wh, including reverse flow on bidirectional meters.
ENERGY = {
    "energy_today": (0x7009, "Energy today"),
    "energy_month": (0x700A, "Energy this month"),
    "energy_yesterday": (0x700B, "Energy yesterday"),
    "output_energy_today": (0x7018, "Export today"),
    "output_energy_month": (0x7019, "Export this month"),
    "total_energy": (0x701E, "Total import"),
    "total_output_energy": (0x701F, "Total export"),
}


# BASIC may see reverse power while off. Only S61 clamps both measurements.
STALE_WHEN_OFF = {"BASIC-ZB1GSP": (0x7004,), "S61SZBTPB": (0x7004, 0x7006)}


class MeterOnOff(CustomCluster, OnOff):
    """Reset stale current/power as soon as the relay reports off."""

    def _update_attribute(self, attrid: Any, value: Any) -> None:
        super()._update_attribute(attrid, value)
        if (
            getattr(attrid, "id", attrid) == OnOff.AttributeDefs.on_off.id
            and value == t.Bool.false
        ):
            cluster = self.endpoint.in_clusters.get(FC11)
            if cluster is not None:
                for attr in STALE_WHEN_OFF[self.endpoint.device.model]:
                    cluster.update_attribute(attr, 0)


class _MeterReadings:
    """Ignore stale reports only while the relay is known to be off."""

    def _update_attribute(self, attrid: Any, value: Any) -> None:
        if (
            value is not None
            and getattr(attrid, "id", attrid)
            in STALE_WHEN_OFF[self.endpoint.device.model]
            and self.endpoint.on_off.get("on_off") == t.Bool.false
        ):
            value = 0
        super()._update_attribute(attrid, value)


def _reporting(model: str, attr: int) -> ReportingConfig | None:
    """Some firmware reports autonomously and rejects explicit configuration."""
    if model in (*S60, *STALE_WHEN_OFF) and (
        attr in (0x7009, 0x700A, 0x700B) or (attr == 0x701E and model == "BASIC-ZB1GSP")
    ):
        return ReportingConfig(min_interval=60, max_interval=3600, reportable_change=50)
    if (model in STALE_WHEN_OFF and attr in (0x7004, 0x7006)) or (
        model == "MINI-ZBDIM" and attr == 0x7006
    ):
        return ReportingConfig(
            min_interval=10,
            max_interval=65000,
            reportable_change=2 if attr == 0x7004 else 0,
        )
    return None


def signed_power(raw: int) -> float:
    """Decode two's-complement milliwatts transported as an unsigned integer."""
    return t.int32s.deserialize(t.uint32_t(raw).serialize())[0] / 1000


def _fault(raw: int, *, bit: int) -> bool | None:
    # Only type 7, length 2 is an electrical fault bitmap.
    if raw >> 16 != 0x0702:
        return None
    return bool(raw & bit)


def add_faults(profile: Profile) -> None:
    """Expose the alarm bits defined for this meter or relay, with distinct IDs."""
    profile.define("fault_code", 0x0010, t.uint32_t)
    for bit, key, label in (
        (1, "device_overheated", "Overheating"),
        (2, "metering_communication_error", "Metering communication error"),
        (4, "overload_protection", "Overload"),
    ):
        if (bit == 1 and profile.model == "MINI-ZB1GP") or (
            bit != 1 and profile.model == "MINI-ZB1GS"
        ):
            continue
        profile.builder.binary_sensor(
            "fault_code",
            FC11,
            device_class=BinarySensorDeviceClass.PROBLEM,
            attribute_converter=partial(_fault, bit=bit),
            unique_id_suffix=key,
            translation_key=key,
            fallback_name=label,
        )


def add_metering(profile: Profile, *, export: bool = True) -> None:
    """Register only the counters and instantaneous readings available on this SKU."""
    model = profile.model
    if model in STALE_WHEN_OFF:
        profile.builder.filter(
            lambda device: OnOff.cluster_id in device.endpoints[1].in_clusters
        )
        profile.builder.replaces(MeterOnOff)
        profile.mixins[1] = _MeterReadings
    measurements = [
        ("ac_current", 0x7004, "Current", SensorDeviceClass.CURRENT, "A", 1000),
        ("ac_voltage", 0x7005, "Voltage", SensorDeviceClass.VOLTAGE, "V", 1000),
        ("active_power", 0x7006, "Power", SensorDeviceClass.POWER, "W", 1000),
    ]
    if model in S60:
        # S60 already has upstream electrical entities and a firmware-specific
        # workaround for stale off-state readings. Never replace those clusters.
        measurements = []
    if model == "MINI-ZB1GSP":
        measurements.extend(
            [
                (
                    "frequency",
                    0x7029,
                    "Frequency",
                    SensorDeviceClass.FREQUENCY,
                    "Hz",
                    100,
                ),
                (
                    "today_runtime",
                    0x701C,
                    "Runtime today",
                    SensorDeviceClass.DURATION,
                    "h",
                    3600,
                ),
                (
                    "lifetime",
                    0x701D,
                    "Total runtime",
                    SensorDeviceClass.DURATION,
                    "h",
                    3600,
                ),
            ]
        )
    for key, attr, label, device_class, unit, divisor in measurements:
        profile.define(key, attr, t.uint32_t)
        signed = key == "active_power" and model in (
            "MINI-ZB1GP",
            "MINI-ZB1GSP",
            "BASIC-ZB1GSP",
        )
        profile.builder.sensor(
            key,
            FC11,
            device_class=device_class,
            unit=unit,
            attribute_converter=signed_power if signed else None,
            divisor=1 if signed else divisor,
            suggested_display_precision=3,
            state_class=SensorStateClass.MEASUREMENT,
            reporting_config=_reporting(model, attr),
            translation_key=key,
            fallback_name=label,
        )
    if model == "MINI-ZBDIM":
        return
    counters = ["energy_today", "energy_month"]
    if model in (*S60, "S61SZBTPB", "BASIC-ZB1GSP"):
        counters.append("energy_yesterday")
    if model in ("MINI-ZB1GP", "MINI-ZB1GSP", "BASIC-ZB1GSP"):
        counters.append("total_energy")
        if export:
            counters.extend(
                ["output_energy_today", "output_energy_month", "total_output_energy"]
            )
    for key in counters:
        attr, label = ENERGY[key]
        profile.define(key, attr, t.uint32_t)
        # Period snapshots (especially yesterday) are not lifetime counters.
        profile.builder.sensor(
            key,
            FC11,
            device_class=SensorDeviceClass.ENERGY,
            unit="kWh",
            divisor=1000,
            suggested_display_precision=3,
            reporting_config=_reporting(model, attr),
            state_class=SensorStateClass.TOTAL_INCREASING
            if key.startswith("total_")
            else None,
            translation_key=key,
            fallback_name=label,
        )


def add_limits(profile: Profile) -> None:
    """Expose separate limit registers on S61 and BASIC only, with model-specific caps."""
    basic = profile.model == "BASIC-ZB1GSP"
    for key, attr, label, unit, minimum, maximum, step in (
        ("current", 0x700C, "Current", "A", 0.1, 32 if basic else 15, 0.1),
        ("voltage", 0x700E, "Voltage", "V", 85, 277, 1),
        ("power", 0x7010, "Power", "W", 10, 7680 if basic else 3600, 1),
    ):
        enabled = key + "_limit_enabled"
        limit = key + "_limit"
        profile.define(enabled, attr, t.uint8_t, writable=True)
        profile.define(limit, attr + 1, t.uint32_t, writable=True)
        # Keep protection changes out of quick toggles and require explicit
        # opt-in. Setup never writes limits or silently enables protection.
        profile.builder.switch(
            enabled,
            FC11,
            initially_disabled=True,
            translation_key=enabled,
            fallback_name=label + " limit enabled",
        ).number(
            limit,
            FC11,
            initially_disabled=True,
            min_value=minimum,
            max_value=maximum,
            step=step,
            multiplier=0.001,
            mode="box",
            unit=unit,
            translation_key=limit,
            fallback_name=label + " limit",
        )
