"""Compose narrowly scoped FC11 additions with the installed ZHA v2 handler."""

from collections.abc import Callable, Iterable
from dataclasses import replace
from importlib.metadata import PackageNotFoundError, version
import logging

import attrs
from zha.quirks import DeviceMatch, DeviceRegistry, QuirkRegistryEntry
from zigpy.zcl import ClusterType
from zigpy.zcl.foundation import BaseAttributeDefs, ZCLAttributeDef
from zhaquirks.builder import QuirkBuilder
from zhaquirks.clusters import CustomCluster

from .sensors import FC11, has_fc11

_LOGGER = logging.getLogger(__name__)
# A change in upstream transforms or metadata needs a fresh compatibility test.
try:
    COMPATIBLE = (version("zha"), version("zha-quirks")) == ("2.5.2", "2.5.1")
    if COMPATIBLE:
        # These internals are needed only to extend a reviewed upstream entry.
        from zhaquirks.builder.builder import (
            ReplaceCluster,
            SetDeviceAutomationTriggers,
        )
        from zhaquirks.builder.device import QuirkV2Factory
except (ImportError, PackageNotFoundError):
    COMPATIBLE = False


class Profile:
    """Collect only the extra endpoint attributes and entities for one model."""

    def __init__(self, model: str) -> None:
        self.model = model
        self.builder = QuirkBuilder("SONOFF", model, registry=DeviceRegistry())
        self.builder.filter(has_fc11)
        self.attributes: dict[int, dict[str, ZCLAttributeDef]] = {}
        self.mixins: dict[int, type] = {}

    def define(
        self,
        name: str,
        attr_id: int,
        wire_type: type,
        *,
        endpoint: int = 1,
        writable: bool = False,
        manufacturer: int | None = None,
    ) -> None:
        """Add a typed FC11 attribute, rejecting conflicting wire definitions."""
        fields = self.attributes.setdefault(endpoint, {})
        if name in fields or any(a.id == attr_id for a in fields.values()):
            raise ValueError(f"Duplicate FC11 attribute {name}")
        fields[name] = ZCLAttributeDef(
            id=attr_id,
            type=wire_type,
            access="rw" if writable else "rp",
            manufacturer_code=manufacturer,
        )

    def _cluster(self, endpoint: int, base: type) -> type:
        # Extend the actual upstream class instead of replacing its side effects
        # or re-declaring its known attributes. Do not mutate global ZCL classes.
        fields = self.attributes[endpoint]
        definitions = getattr(base, "AttributeDefs", BaseAttributeDefs)
        if any(
            hasattr(definitions, key) or a.id in base.attributes
            for key, a in fields.items()
        ):
            raise ValueError("Upstream already defines a requested FC11 attribute")
        defs = type("AttributeDefs", (definitions,), fields.copy())
        mixin = self.mixins.get(endpoint)
        return type(
            "Toolkit_"
            + self.model.replace("-", "_").replace("/", "_")
            + f"_{endpoint}",
            (mixin, base) if mixin else (base,),
            {"cluster_id": FC11, "AttributeDefs": defs, "__module__": __name__},
        )

    def compile(self, original: QuirkRegistryEntry | None = None) -> QuirkRegistryEntry:
        """Return an isolated entry, preserving the upstream factory and match filters."""
        pending = set(self.attributes)
        operations = []
        if original:
            if not COMPATIBLE:
                raise ValueError("Unsupported ZHA extension version")
            for op in original.zigpy_transforms:
                if (
                    isinstance(op, ReplaceCluster)
                    and op.cluster_type == ClusterType.Server
                    and op.cluster.cluster_id == FC11
                    and op.endpoint_id in pending
                ):
                    op = replace(op, cluster=self._cluster(op.endpoint_id, op.cluster))
                    pending.remove(op.endpoint_id)
                operations.append(op)
        for ep in sorted(pending):
            self.builder.replaces(self._cluster(ep, CustomCluster), endpoint_id=ep)
        extra = self.builder.add_to_registry()
        if original is None:
            return extra

        factory = original.zha_device_factory
        if not isinstance(factory, QuirkV2Factory):
            raise ValueError("Unrecognized upstream factory")
        old = factory.quirk_definition
        new = extra.zha_device_factory.quirk_definition
        if (
            old.device_automation_triggers.keys()
            & new.device_automation_triggers.keys()
        ):
            raise ValueError("Trigger already provided upstream")
        combined = attrs.evolve(
            old,
            entity_metadata=old.entity_metadata + new.entity_metadata,
            disabled_default_entities=old.disabled_default_entities
            + new.disabled_default_entities,
            device_automation_triggers={
                **old.device_automation_triggers,
                **new.device_automation_triggers,
            },
        )
        # The first transform of both entries clones the raw device. Only clone
        # once and stamp the complete set of triggers for HA's early cache.
        for op in extra.zigpy_transforms[1:]:
            if isinstance(op, SetDeviceAutomationTriggers):
                op = replace(op, triggers=combined.device_automation_triggers)
            operations.append(op)
        return replace(
            extra,
            device_match=replace(
                original.device_match,
                applies_to=extra.device_match.applies_to,
                filters=original.device_match.filters + extra.device_match.filters,
            ),
            zigpy_transforms=tuple(operations),
            zha_device_factory=replace(factory, quirk_definition=combined),
        )


def extensions(
    entries: Iterable[QuirkRegistryEntry],
    providers: dict[str, str],
    build: Callable[[str], Iterable[Profile]],
) -> tuple[QuirkRegistryEntry, ...]:
    """Add reversible entries only for known providers with no competing handler.

    Independent model matches keep aliases and all firmware branches intact.
    Incompatible versions, private overrides and unexpected shapes keep priority.
    """
    if not COMPATIBLE:
        return ()
    existing = [
        entry for entry in entries if isinstance(entry.device_match, DeviceMatch)
    ]
    result = []
    for model, module in providers.items():
        matches = [
            entry
            for entry in existing
            if ("SONOFF", model) in entry.device_match.applies_to
        ]
        if not matches or not all(
            entry.source and entry.source.module == "zhaquirks.sonoff." + module
            for entry in matches
        ):
            continue
        try:
            # DeviceRegistry.register prepends. Rebuild the complete group before
            # handing it to the caller so no partially composed firmware set wins.
            variants = [
                extra.compile(entry)
                for entry in reversed(matches)
                for extra in build(model)
            ]
        except (AttributeError, TypeError, ValueError):
            _LOGGER.warning("Keeping existing ZHA handler for %s", model, exc_info=True)
            continue
        result.extend(variants)
    return tuple(result)
