"""Exercise the normal HA config flow across isolated installations and upgrades."""

import asyncio
from pathlib import Path
from shutil import copytree
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import AsyncMock

from homeassistant import bootstrap, config_entries, loader
from homeassistant.components import frontend
from homeassistant.components.automation.helpers import async_get_blueprints
from homeassistant.components.blueprint.models import Blueprint
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType

DOMAIN = "sonoff_toolkit"


async def install(directory: str, phase: str) -> None:
    """Do not load the coordinator or start HTTP. Keep actual config-entry storage."""
    root = Path(directory)
    if phase not in {"new", "upgrade", "remove"} or (root / "configuration.yaml").exists():
        raise ValueError("Use a disposable directory and new, upgrade or remove")
    if (phase == "new" and (root / ".storage").exists()) or (
        phase != "new" and not (root / "entry-id").is_file()
    ):
        raise ValueError("Expected isolated test storage for this phase")
    hass = HomeAssistant(directory)
    hass.config.skip_pip = True
    loader.async_setup(hass)
    entries = hass.config_entries = config_entries.ConfigEntries(hass, {})
    await entries.async_initialize()
    await bootstrap.async_load_base_functionality(hass)
    hass.config.components.update({"frontend", "zha"})
    hass.data[frontend.DATA_EXTRA_MODULE_URL] = set()
    hass.data[frontend.DATA_PANELS] = {}
    hass.http = SimpleNamespace(async_register_static_paths=AsyncMock())
    try:
        integration = await loader.async_get_integration(hass, DOMAIN)
        assert integration.has_branding
        version = str(integration.version)
        assert Path(integration.file_path).resolve() == Path(directory, "custom_components", DOMAIN).resolve()
        if phase == "new":
            assert not entries.async_entries(DOMAIN)
            form = await entries.flow.async_init(DOMAIN, context={"source": "user"})
            assert form["type"] == FlowResultType.FORM, form
            result = await entries.flow.async_configure(form["flow_id"], {})
            assert result["type"] == FlowResultType.CREATE_ENTRY, result
            entry = result["result"]
            Path(directory, "entry-id").write_text(entry.entry_id)
        else:
            entry, = entries.async_entries(DOMAIN)
            assert entry.entry_id == Path(directory, "entry-id").read_text()
            assert await entries.async_setup(entry.entry_id)
        assert entry.state is config_entries.ConfigEntryState.LOADED, entry.state
        duplicate = await entries.flow.async_init(DOMAIN, context={"source": "user"})
        assert duplicate.get("reason") == "already_configured", duplicate
        assert len(entries.async_entries(DOMAIN)) == 1
        url = f"/{DOMAIN}/{version}/dashboard.js"
        assert hass.data[frontend.DATA_EXTRA_MODULE_URL] == {url}
        saved = Path(directory, "blueprints", "automation", DOMAIN)
        if phase == "new":
            await hass.async_add_executor_job(
                copytree, Path(integration.file_path) / "www" / "blueprints", saved
            )
        blueprints = async_get_blueprints(hass)
        for name in ("alarm", "light", "open", "battery", "press"):
            bp = await blueprints.async_get_blueprint(f"{DOMAIN}/{name}-v1.yaml")
            assert isinstance(bp, Blueprint) and not bp.validate()
        if phase == "remove":
            assert await entries.async_set_disabled_by(entry.entry_id, config_entries.ConfigEntryDisabler.USER)
            assert not hass.data[frontend.DATA_EXTRA_MODULE_URL]
            assert not frontend.async_panel_exists(hass, "sonoff-toolkit")
            assert await entries.async_set_disabled_by(entry.entry_id, None)
            assert await entries.async_reload(entry.entry_id)
            assert hass.data[frontend.DATA_EXTRA_MODULE_URL] == {url}
            assert hass.http.async_register_static_paths.await_count == 1
            result = await entries.async_remove(entry.entry_id)
            assert not result["require_restart"]
            assert not entries.async_entries(DOMAIN)
            assert not hass.data[frontend.DATA_EXTRA_MODULE_URL]
            assert not frontend.async_panel_exists(hass, "sonoff-toolkit")
        print(f"{phase} {version} entry and resource checks OK")
    finally:
        await hass.async_stop(force=True)


if __name__ == "__main__":
    if len(sys.argv) == 3:
        asyncio.run(install(sys.argv[1], sys.argv[2]))
    else:
        with TemporaryDirectory() as config:
            copytree(Path(__file__).resolve().parents[1] / "custom_components",
                     Path(config) / "custom_components")
            for step in ("new", "remove"):
                asyncio.run(install(config, step))
