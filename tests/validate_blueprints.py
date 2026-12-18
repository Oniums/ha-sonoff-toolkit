"""Check the bundled YAML and its expanded automations with Home Assistant Core."""

import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from homeassistant import bootstrap, config_entries, loader
from homeassistant.components.automation.config import (
    AUTOMATION_BLUEPRINT_SCHEMA,
    PLATFORM_SCHEMA,
    async_validate_config_item,
)
from homeassistant.components.automation.helpers import async_get_blueprints
from homeassistant.components.blueprint.models import Blueprint, BlueprintInputs
from homeassistant.core import Context, HomeAssistant, ServiceCall, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.script import Script
from homeassistant.util.yaml import parse_yaml

ROOT = (
    Path(__file__).resolve().parents[1]
    / "custom_components/sonoff_toolkit/www/blueprints"
)

SAMPLES = {
    "light": [
        {"source": "binary_sensor.motion", "lamp": "light.hall"},
        {
            "source": "binary_sensor.motion",
            "lamp": "light.hall",
            "lux": "sensor.lux",
            "threshold": 50,
            "seconds": 20,
        },
    ],
    "open": [{"source": "binary_sensor.door", "seconds": 60}],
    "battery": [{"battery": "sensor.battery", "threshold": 15}],
    "alarm": [
        {"source": "binary_sensor.door", "siren": "switch.siren"},
        {
            "source": "binary_sensor.door",
            "siren": "switch.siren",
            "armed": "input_boolean.away",
        },
    ],
    "press": [
        {
            "presses": [
                {
                    "trigger": "device",
                    "device_id": "a" * 32,
                    "domain": "zha",
                    "type": "remote_button_long_press",
                    "subtype": "button_4",
                }
            ],
            "sequence": [
                {"action": "light.toggle", "target": {"entity_id": "light.hall"}}
            ],
        }
    ],
}


async def validate(hass: HomeAssistant) -> None:
    loader.async_setup(hass)
    hass.config_entries = config_entries.ConfigEntries(hass, {})
    await bootstrap.async_load_base_functionality(hass)
    blueprints = async_get_blueprints(hass)
    assert {p.name for p in ROOT.glob("*.yaml")} == {
        f"{name}-v1.yaml" for name in SAMPLES
    }
    for name, cases in SAMPLES.items():
        file = ROOT / f"{name}-v1.yaml"
        path = f"sonoff_toolkit/{file.name}"
        text = await hass.async_add_executor_job(file.read_text)
        bp = Blueprint(
            parse_yaml(text),
            expected_domain="automation",
            schema=AUTOMATION_BLUEPRINT_SCHEMA,
        )
        assert not bp.validate()
        await blueprints.async_add_blueprint(bp, path)
        for sample in cases:
            assert sample.keys() <= bp.inputs.keys()
            config = {"alias": name, "use_blueprint": {"path": path, "input": sample}}
            inputs = BlueprintInputs(bp, config)
            inputs.validate()
            PLATFORM_SCHEMA(inputs.async_substitute())
            if name != "press":
                result = await async_validate_config_item(hass, "test", config)
                assert result["triggers"] and result["actions"]
                continue
            device = SimpleNamespace(id=sample["presses"][0]["device_id"])
            # Supply the device's available triggers without creating a network.
            triggers = {
                ("remote_button_long_press", "button_4"): {
                    "command": "hold",
                    "endpoint_id": 4,
                }
            }
            with (
                patch.object(dr.DeviceRegistry, "async_get", return_value=device),
                patch.object(
                    dr,
                    "async_get_device_and_config_entry_for_domain",
                    return_value=(device, SimpleNamespace(domain="zha")),
                ),
                patch.object(
                    config_entries.ConfigEntries,
                    "async_wait_component",
                    return_value=True,
                ),
                patch(
                    "homeassistant.components.zha.device_trigger._get_device_trigger_data",
                    return_value=("00:11:22:33:44:55:66:77", triggers),
                ) as lookup,
            ):
                result = await async_validate_config_item(hass, "test", config)
                lookup.assert_called_with(hass, device.id)
                assert result["triggers"] and result["actions"]
        print(f"{name}: {len(cases)} automation(s) validated")


async def check_reentry(hass: HomeAssistant) -> None:
    """Returning before timeout must restart the entire clear period."""
    moves = []

    @callback
    def handle(call):
        moves.append(call.service)
        hass.states.async_set(
            "light.hall", "on" if call.service == "turn_on" else "off", context=call.context
        )

    for s in ["turn_on", "turn_off"]:
        hass.services.async_register("light", s, handle)

    def sense(state):
        hass.states.async_set("binary_sensor.motion", state)

    hass.states.async_set("light.hall", "off")
    sense("on")
    sample = dict(SAMPLES["light"][0], seconds=1)
    cfg = await async_validate_config_item(
        hass,
        "test",
        {
            "alias": "demo",
            "use_blueprint": {"path": "sonoff_toolkit/light-v1.yaml", "input": sample},
        },
    )
    act = Script(hass, cfg["actions"], "motion light", "automation")
    task = asyncio.create_task(
        act.async_run({"source_id": "binary_sensor.motion"}, context=Context())
    )
    await asyncio.sleep(0.2)
    assert moves == ["turn_on"]
    sense("off")
    await asyncio.sleep(0.45)
    sense("on")
    await asyncio.sleep(0.8)
    assert moves == ["turn_on"]
    sense("off")
    await asyncio.wait_for(task, 3)
    assert moves == ["turn_on", "turn_off"]

    print("Motion, re-entry and delayed switch-off passed")

    # Each interruption must end this run. A stale run must never turn off
    # the next user's light even if both states later look normal again.
    for case in (
        "manual",
        "deleted",
        "unavailable",
        "during_delay",
        "lost_lamp",
        "deleted_during_delay",
        "lamp_during_delay",
    ):
        moves.clear()
        hass.states.async_set("light.hall", "off")
        sense("on")
        job = asyncio.create_task(
            act.async_run({"source_id": "binary_sensor.motion"}, context=Context())
        )
        await asyncio.sleep(0.12)
        if case in (
            "manual",
            "during_delay",
            "deleted_during_delay",
            "lamp_during_delay",
        ):
            sense("off")
            await asyncio.sleep(0.1)
        if case == "manual":
            hass.states.async_set("light.hall", "off")
            hass.states.async_set("light.hall", "on")
        elif case in ("lost_lamp", "lamp_during_delay"):
            hass.states.async_remove("light.hall")
        elif case in ("deleted", "deleted_during_delay"):
            hass.states.async_remove("binary_sensor.motion")
        else:
            sense("unavailable")
        await asyncio.wait_for(job, 1.6)
        assert moves == ["turn_on"], (case, moves)
        sense("off")
    print("Manual override, source removal, outages and missing light passed")


async def check_enabled(hass: HomeAssistant) -> None:
    """Load five actual automations and deliver synthetic HA state and event triggers."""
    from homeassistant.setup import async_setup_component

    calls = []

    @callback
    def record(call: ServiceCall) -> None:
        calls.append((call.domain, call.service, call.data.get("entity_id")))
        if call.domain == "light" and call.service in ("turn_on", "turn_off"):
            hass.states.async_set(
                "light.hall", "on" if call.service == "turn_on" else "off", context=call.context
            )

    for domain, service in [
        ("switch", "turn_on"), ("light", "turn_on"), ("light", "turn_off"),
        ("light", "toggle"), ("persistent_notification", "create"),
    ]:
        hass.services.async_register(domain, service, record)

    state = hass.states.async_set
    state("light.hall", "on")
    state("input_boolean.away", "off")
    state("binary_sensor.door", "off")
    state("binary_sensor.motion", "off")
    state("sensor.battery", "30")
    rules = []
    for name, cases in SAMPLES.items():
        inputs = dict(cases[-1] if name == "alarm" else cases[0])
        if name in ("open", "light"):
            inputs["seconds"] = 1
        rules.append({
            "id": "check_" + name, "alias": name,
            "use_blueprint": {"path": f"sonoff_toolkit/{name}-v1.yaml", "input": inputs},
        })

    device = SimpleNamespace(id=SAMPLES["press"][0]["presses"][0]["device_id"])
    address = "00:11:22:33:44:55:66:77"
    gesture = {"command": "hold", "endpoint_id": 4}
    with (
        patch.object(dr.DeviceRegistry, "async_get", return_value=device),
        patch.object(dr, "async_get_device_and_config_entry_for_domain",
                     return_value=(device, SimpleNamespace(domain="zha"))),
        patch.object(config_entries.ConfigEntries, "async_wait_component", return_value=True),
        patch("homeassistant.components.zha.device_trigger._get_device_trigger_data",
              return_value=(address, {("remote_button_long_press", "button_4"): gesture})),
    ):
        assert await async_setup_component(hass, "automation", {"automation": rules})
        await hass.async_start()
        await hass.async_block_till_done()
    for name in SAMPLES:
        assert hass.states.is_state(f"automation.{name}", "on"), name
    state("binary_sensor.motion", "on")
    state("binary_sensor.door", "on")
    state("sensor.battery", "15")
    hass.bus.async_fire("zha_event", dict(gesture, device_ieee=address, endpoint_id=3))
    await asyncio.sleep(0.25)
    state("binary_sensor.motion", "off")
    state("binary_sensor.door", "off")
    await asyncio.sleep(1.2)
    assert not calls, calls
    print("Enabled all five. Already-lit lamp, early close, disarmed, threshold and wrong button OK")

    hass.bus.async_fire("zha_event", dict(gesture, device_ieee=address))
    await hass.async_block_till_done()
    assert [call[:2] for call in calls] == [("light", "toggle")], calls
    state("sensor.battery", "14")
    await hass.async_block_till_done()
    state("sensor.battery", "12")
    await hass.async_block_till_done()
    assert len(calls) == 2 and calls[-1][:2] == ("persistent_notification", "create"), calls
    state("input_boolean.away", "on")
    state("binary_sensor.door", "on")
    await asyncio.sleep(1.3)
    assert [call[:2] for call in calls[2:]] == [
        ("switch", "turn_on"), ("persistent_notification", "create")
    ], calls
    assert calls[0][2] == ["light.hall"] and calls[2][2] == ["switch.siren"]
    state("light.hall", "off")
    state("binary_sensor.motion", "on")
    await asyncio.sleep(0.25)
    state("binary_sensor.motion", "off")
    await asyncio.sleep(1.35)
    assert calls[4:] == [
        ("light", "turn_on", ["light.hall"]), ("light", "turn_off", ["light.hall"])
    ], calls
    print("Button, battery crossing, armed alarm, delayed notification and lighting OK", calls)


async def check_delayed_light(hass: HomeAssistant) -> None:
    """Exercise the enabled rule while the turn-on service is still in flight."""
    lamp = "light.hall"
    motion = "binary_sensor.motion"
    state = hass.states.async_set
    sent = []
    entered = asyncio.Event()
    release = asyncio.Event()

    async def slow_turn_on(call: ServiceCall) -> None:
        """Propagate the command context just as an HA light entity would."""
        sent.append(call.service)
        if scenario not in ("no_feedback", "reentry"):
            state(lamp, "on", context=call.context)
        entered.set()
        await release.wait()
        if scenario == "reentry":
            state(lamp, "on", context=call.context)

    @callback
    def turn_off(call: ServiceCall) -> None:
        sent.append(call.service)
        state(lamp, "off", context=call.context)

    hass.services.async_register("light", "turn_on", slow_turn_on)
    hass.services.async_register("light", "turn_off", turn_off)
    for scenario in (
        "normal",
        "manual",
        "no_feedback",
        "same_context",
        "source_recovered",
        "reentry",
    ):
        sent.clear()
        entered.clear()
        release.clear()
        state(lamp, "off")
        state(motion, "on")
        await asyncio.wait_for(entered.wait(), 2)
        try:
            if scenario in ("manual", "no_feedback"):
                state(lamp, "off")
                state(lamp, "on")
            elif scenario == "same_context":
                previous = hass.states.get(lamp).context
                state(lamp, "off", context=previous)
                state(lamp, "on", context=previous)
            elif scenario == "reentry":
                state(motion, "off")
                state(motion, "on")
            elif scenario == "source_recovered":
                state(motion, "unavailable")
                state(motion, "on")
            await asyncio.sleep(0.1)
        finally:
            release.set()
        await asyncio.sleep(0.1)
        state(motion, "off")
        await asyncio.sleep(1.3)
        automatic = scenario in ("normal", "reentry")
        expected = ["turn_on", "turn_off"] if automatic else ["turn_on"]
        assert sent == expected, (scenario, sent)
        assert hass.states.is_state(lamp, "off" if automatic else "on")
    print(
        "Delayed lighting response, manual takeover, no feedback source outage and re-entry OK"
    )


async def main() -> None:
    with TemporaryDirectory() as tmp:
        hass = HomeAssistant(tmp)
        hass.config.skip_pip = True
        try:
            await validate(hass)
            await check_reentry(hass)
            await check_enabled(hass)
            await check_delayed_light(hass)
        finally:
            await hass.async_stop(force=True)


if __name__ == "__main__":
    asyncio.run(main())
