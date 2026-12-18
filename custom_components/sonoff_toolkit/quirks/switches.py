"""ZHA profiles for SONOFF wall switches, relays, dimmers and smart plugs."""

from functools import partial
import re
from typing import Any

from zha.quirks import DeviceRegistry, QuirkRegistryEntry
from zigpy.device import Device
import zigpy.types as t
from zigpy.zcl import AttributeReportedEvent, ClusterType
from zigpy.zcl.clusters.general import Basic, OnOff
from zigpy.zcl.clusters.measurement import OccupancySensing
from zhaquirks.builder import (
    BinarySensorDeviceClass,
    EntityFilter,
    EntityPlatform,
    NumberDeviceClass,
    QuirkBuilder,
)
from zhaquirks.const import (
    COMMAND,
    DOUBLE_PRESS,
    ENDPOINT_ID,
    LONG_PRESS,
    SHORT_PRESS,
    TURN_OFF,
    TURN_ON,
    ZHA_SEND_EVENT,
)

from .augment import Profile
from .metering import METERED, S60, add_faults, add_limits, add_metering
from .sensors import COOLKIT, FC11

DUAL = ("MINI-ZB2GS", "MINI-ZB2GS-L")
UPSTREAM = {
    **{
        f"ZBM5-{gang}C-{size}": "zbm5"
        for gang in (1, 2, 3)
        for size in ("120", "80/86")
    },
    **{model: "s60zbtpf" for model in S60},
    **{model: "mini_zb2gs" for model in DUAL},
    "ZBMINIL2": "zbminil2",
    "ZBMINIR2": "zbminir2",
    "MINI-ZBD": "zbminir2",
    "MINI-ZBRBS": "mini_zbrbs",
}


class ExternalTrigger(t.enum8):
    """Input modes supported by the single-channel GS relays."""

    Edge = 0
    Pulse = 1
    Follow_off = 2
    Follow_on = 130


class NoNeutralTrigger(t.enum8):
    """Only edge and pulse are supported by ZBMINIL2."""

    Edge = 0
    Pulse = 1


class DimmerTrigger(t.enum8):
    """The dimmer has different input codes from the relays."""

    Edge = 0
    Pulse = 1
    Double_pulse = 3
    Triple_pulse = 4


class CalibrationState(t.enum8):
    """Dimmer calibration feedback from attribute 0x001e."""

    Uncalibrated = 0
    Calibrating = 1
    Failed = 2
    Calibrated = 3


class Sensitivity(t.enum8):
    """MG1_5RZ ultrasonic detection threshold."""

    Low = 1
    Medium = 2
    High = 3


# On the R2 and two-channel products a short press uses the OnOff client
# command. Only the single-channel GS devices encode it in attribute 0x0028.
ACTIONS = {
    1: (SHORT_PRESS, "single_click"),
    2: (DOUBLE_PRESS, "double_click"),
    3: (LONG_PRESS, "long_press"),
    4: (TURN_ON, "switch_on"),
    5: (TURN_OFF, "switch_off"),
}
GS = ("MINI-ZB1GS", "MINI-ZB1GSP")
ACTION_MINIMUM = {
    "ZBMINIR2": (1, 1, 0),
    "MINI-ZB2GS": (1, 1, 2),
    "MINI-ZB2GS-L": (1, 0, 5),
}


class _InputReports:
    """Deliver live switch reports, never replaying a cached press on startup."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.on_event(AttributeReportedEvent.event_type, self._report)

    def _report(self, event: AttributeReportedEvent) -> None:
        if event.attribute_id != 0x0028 or event.value not in ACTIONS:
            return
        if event.value == 1 and self.endpoint.device.model not in GS:
            return
        self.listener_event(ZHA_SEND_EVENT, ACTIONS[event.value][1], {})


def _firmware(
    device: Device, *, minimum: tuple[int, int, int], newer: bool = True
) -> bool:
    # These Z2M gates use the Basic software build, not a guessed OTA file version.
    basic = device.endpoints[1].in_clusters.get(Basic.cluster_id)
    version = basic.get("sw_build_id") if basic is not None else None
    match = re.fullmatch(r"(\d{1,5})\.(\d{1,5})\.(\d{1,5})", str(version))
    supported = bool(match and tuple(map(int, match.groups())) >= minimum)
    return supported == newer


def _add_actions(p: Profile, ep: int) -> None:
    p.define("detach_action", 0x0028, t.uint8_t, endpoint=ep)
    p.mixins[ep] = _InputReports
    triggers = {
        (trigger, f"button_{ep}"): {COMMAND: name, ENDPOINT_ID: ep}
        for code, (trigger, name) in ACTIONS.items()
        if code != 1 or p.model in GS
    }
    if p.model not in GS:
        triggers[SHORT_PRESS, f"button_{ep}"] = {COMMAND: "toggle", ENDPOINT_ID: ep}
    p.builder.device_automation_triggers(triggers)


def _add_delay(p: Profile, ep: int) -> None:
    p.define("delayed_power_on", 0x0014, t.Bool, endpoint=ep, writable=True)
    p.define("delayed_power_on_time", 0x0015, t.uint16_t, endpoint=ep, writable=True)
    p.builder.switch(
        "delayed_power_on",
        FC11,
        endpoint_id=ep,
        translation_key="delayed_power_on",
        fallback_name="Delayed power-on",
    ).number(
        "delayed_power_on_time",
        FC11,
        endpoint_id=ep,
        min_value=0.5,
        max_value=3599.5,
        step=0.5,
        multiplier=0.5,
        mode="box",
        unit="s",
        device_class=NumberDeviceClass.DURATION,
        translation_key="delayed_power_on_time",
        fallback_name="Power-on delay",
    )


def _trigger_mode(p: Profile, modes: type) -> None:
    p.define("external_trigger_mode", 0x0016, t.uint8_t, writable=True)
    p.builder.enum(
        "external_trigger_mode",
        modes,
        FC11,
        translation_key="external_trigger_mode",
        fallback_name="External trigger mode",
    )


def _dimmer(p: Profile) -> None:
    _trigger_mode(p, DimmerTrigger)
    p.define("calibration_status", 0x001E, t.uint8_t)
    p.define("calibration_progress", 0x0020, t.uint8_t)
    p.define("calibration_level", 0x4006, t.uint8_t)
    p.builder.enum(
        "calibration_status",
        CalibrationState,
        FC11,
        entity_platform=EntityPlatform.SENSOR,
        translation_key="calibration_status",
        fallback_name="Calibration status",
    ).sensor(
        "calibration_progress",
        FC11,
        unit="%",
        suggested_display_precision=0,
        translation_key="calibration_progress",
        fallback_name="Calibration progress",
    ).sensor(
        "calibration_level",
        FC11,
        unit="%",
        suggested_display_precision=0,
        attribute_converter=lambda raw: round(raw * 100 / 255),
        translation_key="calibration_level",
        fallback_name="Calibration brightness",
    )
    for key, attr, label, lower, upper, scale, step, unit in (
        (
            "min_brightness_threshold",
            0x4001,
            "Minimum brightness",
            1,
            99,
            100 / 255,
            1,
            "%",
        ),
        (
            "max_brightness_threshold",
            0x4002,
            "Maximum brightness",
            2,
            100,
            100 / 255,
            1,
            "%",
        ),
        ("transition_time", 0x001F, "Transition time", 0, 5, 0.1, 0.1, "s"),
        ("dimming_light_rate", 0x4003, "Dimming speed", 1, 5, 1, 1, "×"),
    ):
        p.define(key, attr, t.uint32_t if attr == 0x001F else t.uint8_t, writable=True)
        p.builder.number(
            key,
            FC11,
            min_value=lower,
            max_value=upper,
            step=step,
            multiplier=scale,
            unit=unit,
            translation_key=key,
            fallback_name=label,
        )


def extensions_for(model: str) -> tuple[Profile, ...]:
    """Never advertise multi-press triggers on an unknown or older build."""
    if model in ACTION_MINIMUM:
        return profile(model, extended=False), profile(model)
    return (profile(model),)


def profile(model: str, *, export: bool = True, extended: bool = True) -> Profile:
    """Build a fresh declaration for each SKU and upstream firmware variant."""
    p = Profile(model)
    if model in DUAL:
        p.builder.filter(
            lambda d: 2 in d.endpoints and FC11 in d.endpoints[2].in_clusters
        )
    if model in ACTION_MINIMUM:
        p.builder.filter(
            partial(_firmware, minimum=ACTION_MINIMUM[model], newer=extended)
        )
    if model == "BASIC-ZB1GSP":
        p.builder.filter(partial(_firmware, minimum=(1, 3, 0), newer=export))
    if model == "ZBMINIL2":
        p.builder.filter(partial(_firmware, minimum=(1, 0, 19)))
        _trigger_mode(p, NoNeutralTrigger)
    if model == "MINI-ZBRBS":
        p.builder.filter(partial(_firmware, minimum=(1, 2, 0)))
        p.define("single_switch_mode", 0x6038, t.Bool, writable=True)
        p.builder.switch(
            "single_switch_mode",
            FC11,
            translation_key="single_switch_mode",
            fallback_name="Single switch mode",
        )
    if model.startswith("ZBM5-") or model in (*METERED, "MINI-ZB1GS"):
        p.define("network_indicator", 0x0001, t.Bool, writable=True)
        p.builder.switch(
            "network_indicator",
            FC11,
            child_device_id=None,
            translation_key="network_led",
            fallback_name="Network LED",
        )
    if model in (*GS, "MINI-ZB1GP", "ZBMicro"):
        p.define(
            "turbo_mode",
            0x0012,
            t.int16s,
            writable=True,
            manufacturer=COOLKIT if model == "ZBMicro" else None,
        )
        p.builder.switch(
            "turbo_mode",
            FC11,
            off_value=9,
            on_value=20,
            translation_key="turbo_mode",
            fallback_name="Turbo mode",
        )
    if model in (*GS, "MINI-ZB1GP"):
        add_faults(p)
    if model in GS:
        _trigger_mode(p, ExternalTrigger)
        p.define("detach_relay", 0x0019, t.bitmap8, writable=True)
        p.builder.switch(
            "detach_relay",
            FC11,
            translation_key="detach_relay",
            fallback_name="Detach relay",
        )
    if model in ("ZBMINIR2", "MINI-ZBD", "MINI-ZBDIM", *DUAL, *GS):
        for ep in (1, 2) if model in DUAL else (1,):
            _add_delay(p, ep)
            if model in (*DUAL, "ZBMINIR2", "MINI-ZBD"):
                # The standard client command supplies toggle, independently
                # of FC11 actions. A numeric ID preserves an existing cluster.
                p.builder.adds(
                    OnOff.cluster_id, endpoint_id=ep, cluster_type=ClusterType.Client
                ).removes_entity(
                    EntityFilter(
                        endpoint_id=ep,
                        cluster_id=OnOff.cluster_id,
                        device_class=BinarySensorDeviceClass.OPENING,
                    )
                )
            if model in GS or (model in ACTION_MINIMUM and extended):
                _add_actions(p, ep)
            elif model != "MINI-ZBDIM":
                p.builder.device_automation_triggers(
                    {
                        (SHORT_PRESS, f"button_{ep}"): {
                            COMMAND: "toggle",
                            ENDPOINT_ID: ep,
                        }
                    }
                )
    if model == "MINI-ZBDIM":
        _dimmer(p)
    if model in (*METERED, *S60, "MINI-ZBDIM"):
        add_metering(p, export=export)
    if model in (*S60, "S61SZBTPB", "BASIC-ZB1GSP"):
        p.define("outlet_control_protect", 0x7007, t.uint8_t, writable=True)
        p.builder.switch(
            "outlet_control_protect",
            FC11,
            initially_disabled=True,
            translation_key="outlet_control_protect",
            fallback_name="Outlet control protection",
        )
    if model in ("S61SZBTPB", "BASIC-ZB1GSP"):
        add_limits(p)
    return p


def _radar() -> QuirkRegistryEntry:
    cluster = OccupancySensing.cluster_id
    builder = QuirkBuilder("SONOFF", "MG1_5RZ", registry=DeviceRegistry())
    builder.filter(lambda d: 1 in d.endpoints and cluster in d.endpoints[1].in_clusters)
    for key, minimum, label in (
        ("ultrasonic_o_to_u_delay", 60, "Clear delay"),
        ("ultrasonic_u_to_o_delay", 0, "Detection delay"),
    ):
        builder.number(
            key,
            cluster,
            min_value=minimum,
            max_value=65535,
            step=1,
            unit="s",
            mode="box",
            device_class=NumberDeviceClass.DURATION,
            translation_key=key,
            fallback_name=label,
        )
    return builder.enum(
        "ultrasonic_u_to_o_threshold",
        Sensitivity,
        cluster,
        translation_key="occupancy_sensitivity",
        fallback_name="Occupancy sensitivity",
    ).add_to_registry()


SWITCH_ENTRIES = (
    _radar(),
    *(
        profile(model).compile()
        for model in (*METERED, "MINI-ZB1GS", "MINI-ZBDIM", "ZBMicro")
    ),
    profile("BASIC-ZB1GSP", export=False).compile(),
)
