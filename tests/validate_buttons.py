"""Run the actual card compiler and dispatch each supported ZHA button action in HA."""

import asyncio
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch

from homeassistant import bootstrap, config_entries, loader
from homeassistant.components.automation.helpers import async_get_blueprints
from homeassistant.components.automation.config import AUTOMATION_BLUEPRINT_SCHEMA
from homeassistant.components.blueprint.models import Blueprint
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.setup import async_setup_component
from homeassistant.util.yaml import parse_yaml
from zhaquirks.sonoff.button import EWELINK_BUTTON_TRIGGERS
from zhaquirks.sonoff.snzb01m import BUTTONS, TRIGGER_MAP

WWW = Path(__file__).resolve().parents[1] / "custom_components/sonoff_toolkit/www"
PATH = "sonoff_toolkit/press-v1.yaml"
REMOTE = {
    "a" * 32: ("00:11:22:33:44:55:66:01", EWELINK_BUTTON_TRIGGERS),
    "b" * 32: ("00:11:22:33:44:55:66:02", {
        (kind, button): {"command": command, "endpoint_id": ep}
        for ep, button in BUTTONS.items() for command, kind in TRIGGER_MAP.items()
    }),
}


def compile_inputs(device: str, slots: list[dict[str, str]]) -> dict:
    """Exercise the shipped JS, so changes to trigger IDs or branches reach HA."""
    code = """
      import { buttonInputs } from './buttons.js';
      const [device, slots] = JSON.parse(process.argv[1]);
      console.log(JSON.stringify(buttonInputs(device, slots)));
    """
    return json.loads(subprocess.check_output(
        ["node", "--experimental-default-type=module", "--input-type=module", "-e",
         code, json.dumps([device, slots])], cwd=WWW, text=True,
    ))


async def exercise(directory: str) -> None:
    """Enable two complete maps and record service targets for all 19 synthetic events."""
    hass = HomeAssistant(directory)
    hass.config.skip_pip = True
    loader.async_setup(hass)
    hass.config_entries = config_entries.ConfigEntries(hass, {})
    await bootstrap.async_load_base_functionality(hass)
    calls = []

    @callback
    def record(call: ServiceCall) -> None:
        calls.append((call.service, call.data["entity_id"]))

    for action in ("toggle", "turn_on", "turn_off"):
        hass.services.async_register("light", action, record)
    try:
        text = await hass.async_add_executor_job((WWW / "blueprints/press-v1.yaml").read_text)
        bp = Blueprint(parse_yaml(text), expected_domain="automation", schema=AUTOMATION_BLUEPRINT_SCHEMA)
        await async_get_blueprints(hass).async_add_blueprint(bp, PATH)
        rules, events = [], []
        for model, (device, (address, triggers)) in zip(("p", "m"), REMOTE.items(), strict=True):
            slots = []
            for index, ((kind, button), data) in enumerate(triggers.items()):
                target = f"light.test_{model}_{index}"
                action = ("toggle", "turn_on", "turn_off")[index % 3]
                slots.append(dict(type=kind, subtype=button, target=target, action=action))
                events.append((dict(data, device_ieee=address), (action, [target])))
            inputs = await hass.async_add_executor_job(compile_inputs, device, slots)
            assert len(inputs["presses"]) == (3 if model == "p" else 16)
            rules.append({
                "id": "buttons_" + model, "alias": "buttons_" + model,
                "use_blueprint": {"path": PATH, "input": inputs},
            })

        def lookup(_hass: HomeAssistant, device_id: str) -> tuple:
            return REMOTE[device_id]

        def find(_hass: HomeAssistant, device_id: str, domain: str) -> tuple:
            return SimpleNamespace(id=device_id), SimpleNamespace(domain=domain)

        with (
            patch.object(dr.DeviceRegistry, "async_get", side_effect=lambda key, **_: SimpleNamespace(id=key)),
            patch.object(dr, "async_get_device_and_config_entry_for_domain", side_effect=find),
            patch.object(config_entries.ConfigEntries, "async_wait_component", return_value=True),
            patch("homeassistant.components.zha.device_trigger._get_device_trigger_data", side_effect=lookup),
        ):
            assert await async_setup_component(hass, "automation", {"automation": rules})
            await hass.async_start()
            await hass.async_block_till_done()
        for rule in rules:
            assert hass.states.is_state("automation." + rule["id"], "on")
        for bad in ({"command": "triple", "device_ieee": REMOTE["a" * 32][0]},
                    {"command": "hold", "endpoint_id": 5, "device_ieee": REMOTE["b" * 32][0]},
                    {"command": "toggle", "device_ieee": "00:11:22:33:44:55:66:03"}):
            hass.bus.async_fire("zha_event", bad)
        await hass.async_block_till_done()
        assert not calls, calls
        for event, expected in events:
            hass.bus.async_fire("zha_event", event)
            await hass.async_block_till_done()
            assert calls == [expected], (event["command"], expected, calls)
            calls.clear()
        print("01P 3/3, 01M 16/16 actions matched exactly once. Three unrelated events ignored.")
    finally:
        await hass.async_stop(force=True)


if __name__ == "__main__":
    with TemporaryDirectory() as config:
        asyncio.run(exercise(config))
