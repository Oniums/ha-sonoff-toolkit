"""Provide FC11 settings and tamper reports for SONOFF Zigbee sensors."""

from zha.quirks import DeviceRegistry, QuirkRegistryEntry
from zigpy.device import Device
import zigpy.types as t
from zigpy.zcl.foundation import BaseAttributeDefs, ZCLAttributeDef
from zhaquirks.builder import (
    BinarySensorDeviceClass,
    EntityType,
    NumberDeviceClass,
    QuirkBuilder,
    ReportingConfig,
)
from zhaquirks.clusters import CustomCluster

FC11 = 0xFC11
COOLKIT = 0x1286


def has_fc11(device: Device) -> bool:
    """Only enable private entities on endpoints advertising the input cluster."""
    return 1 in device.endpoints and FC11 in device.endpoints[1].in_clusters


class ContactCluster(CustomCluster):
    """The two contact sensors report tamper separately from door state."""

    cluster_id = FC11

    class AttributeDefs(BaseAttributeDefs):
        """Unlike the calibration attributes, tamper uses a manufacturer header."""

        tamper = ZCLAttributeDef(
            id=0x2000, type=t.uint8_t, access="rp", manufacturer_code=COOLKIT
        )


class MotionCluster(CustomCluster):
    """PIR illuminance compensation, in signed whole lux."""

    cluster_id = FC11

    class AttributeDefs(BaseAttributeDefs):
        """The detection interval remains on the standard occupancy cluster."""

        illumination_offset = ZCLAttributeDef(
            id=0x2018, type=t.int16s, access="rw", manufacturer_code=None
        )


class EnvironmentCluster(CustomCluster):
    """Device-side temperature and humidity offsets in hundredths."""

    cluster_id = FC11

    class AttributeDefs(BaseAttributeDefs):
        """Signed offsets, without a manufacturer-specific frame header."""

        temperature_offset = ZCLAttributeDef(
            id=0x2003, type=t.int16s, access="rw", manufacturer_code=None
        )
        humidity_offset = ZCLAttributeDef(
            id=0x2004, type=t.int16s, access="rw", manufacturer_code=None
        )


class BarometerCluster(EnvironmentCluster):
    """Only the 02M adds pressure calibration to the shared settings."""

    class AttributeDefs(EnvironmentCluster.AttributeDefs):
        """Pressure compensation in hundredths of a hectopascal."""

        pressure_offset = ZCLAttributeDef(
            id=0x2007, type=t.int16s, access="rw", manufacturer_code=None
        )


def _sensor(model: str) -> QuirkRegistryEntry:
    # Compile per model so one upstream addition never disables a sibling.
    builder = QuirkBuilder("SONOFF", model, registry=DeviceRegistry()).filter(has_fc11)
    if model in ("SNZB-04PR2", "SNZT-04P"):
        builder.replaces(ContactCluster).binary_sensor(
            "tamper",
            FC11,
            device_class=BinarySensorDeviceClass.TAMPER,
            entity_type=EntityType.DIAGNOSTIC,
            reporting_config=ReportingConfig(
                min_interval=0, max_interval=900, reportable_change=1
            ),
            fallback_name="Tamper",
        )
    elif model in ("SNZB-03PR2", "SNZT-03P"):
        builder.replaces(MotionCluster).number(
            "illumination_offset",
            FC11,
            min_value=-1000,
            max_value=1000,
            step=1,
            mode="box",
            unit="lx",
            device_class=NumberDeviceClass.ILLUMINANCE,
            translation_key="illumination_offset",
            fallback_name="Illuminance offset",
        )
    else:
        barometer = model == "SNZB-02M"
        builder.replaces(BarometerCluster if barometer else EnvironmentCluster)
        settings = [
            (
                "temperature_offset",
                "Temperature offset",
                "°C",
                NumberDeviceClass.TEMPERATURE_DELTA,
                50,
            ),
            ("humidity_offset", "Humidity offset", "%", NumberDeviceClass.HUMIDITY, 50),
        ]
        if barometer:
            # The converter's actual numeric bounds are ±200, despite its ±400 prose.
            settings.append(
                (
                    "pressure_offset",
                    "Pressure offset",
                    "hPa",
                    NumberDeviceClass.PRESSURE,
                    200,
                )
            )
        for key, label, unit, device_class, limit in settings:
            builder.number(
                key,
                FC11,
                min_value=-limit,
                max_value=limit,
                step=0.1,
                multiplier=0.01,
                mode="box",
                device_class=device_class,
                unit=unit,
                translation_key=key,
                fallback_name=label,
            )
    return builder.add_to_registry()


SENSOR_ENTRIES = tuple(
    _sensor(model)
    for model in (
        "SNZB-04PR2",
        "SNZT-04P",
        "SNZB-03PR2",
        "SNZT-03P",
        "SNZB-02P",
        "SNZB-02B",
        "SNZT-02B",
        "SNZB-02M",
    )
)
