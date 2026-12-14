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
from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.script import Script
from homeassistant.util.yaml import parse_yaml

ROOT = (
    Path(__file__).resolve().parents[1]
    / "custom_components/zha_quirks_lab/www/blueprints"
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


async def validate(hass):
    loader.async_setup(hass)
    hass.config_entries = config_entries.ConfigEntries(hass, {})
    await bootstrap.async_load_base_functionality(hass)
    blueprints = async_get_blueprints(hass)
    assert {p.name for p in ROOT.glob("*.yaml")} == {
        f"{name}-v1.yaml" for name in SAMPLES
    }
    for name, cases in SAMPLES.items():
        file = ROOT / f"{name}-v1.yaml"
        path = f"zha_quirks_lab/{file.name}"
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


async def check_reentry(hass):
    """Returning before timeout must restart the entire clear period."""
    moves = []

    @callback
    def handle(call):
        moves.append(call.service)
        hass.states.async_set(
            "light.hall", "on" if call.service == "turn_on" else "off"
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
            "use_blueprint": {"path": "zha_quirks_lab/light-v1.yaml", "input": sample},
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


async def main():
    with TemporaryDirectory() as tmp:
        hass = HomeAssistant(tmp)
        try:
            await validate(hass)
            await check_reentry(hass)
        finally:
            await hass.async_stop(force=True)


if __name__ == "__main__":
    asyncio.run(main())
