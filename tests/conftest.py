"""Construct a zigpy device and resolve the same rules used by the integration."""

from unittest.mock import MagicMock

import pytest
from zha.quirks import DEVICE_REGISTRY
from zigpy.application import ControllerApplication
from zigpy.device import Device
from zigpy.types import EUI64, NWK
from zigpy.zcl import ClusterType
from zigpy.zcl.clusters.general import Basic, Ota
from zigpy.zdo.types import NodeDescriptor

from custom_components.sonoff_toolkit.quirks import register_entries


@pytest.fixture
def zigpy_device_from_v2_quirk():
    def create(manufacturer, model, cluster_ids, firmware_version=None, *, build=None):
        app = MagicMock(spec=ControllerApplication)
        app.devices = {}
        app._dblistener = None
        raw = Device(app, EUI64.convert("00:11:22:33:44:55:66:77"), NWK(0x1234))
        raw.manufacturer, raw.model = manufacturer, model
        raw.node_desc = NodeDescriptor(manufacturer_code=1234)
        for endpoint_id, clusters in cluster_ids.items():
            endpoint = raw.add_endpoint(endpoint_id)
            endpoint.add_input_cluster(Basic.cluster_id)
            for cluster_id, side in clusters.items():
                if side == ClusterType.Server:
                    endpoint.add_input_cluster(cluster_id)
                else:
                    endpoint.add_output_cluster(cluster_id)
        if build is not None:
            raw.endpoints[1].basic.update_attribute(Basic.AttributeDefs.sw_build_id.id, build)
        if firmware_version is not None:
            ota = raw.endpoints[1].add_output_cluster(Ota.cluster_id)
            ota.update_attribute(Ota.AttributeDefs.current_file_version.id, firmware_version)
        with DEVICE_REGISTRY.preserve_state():
            register_entries()
            return DEVICE_REGISTRY.resolve(raw)

    return create
