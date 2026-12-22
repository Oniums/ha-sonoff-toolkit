# Toolkit for SONOFF

[Chinese (Simplified)](readme-zh.md) • [ZHA binding map](https://github.com/Oniums/ha-sonoff-toolkit#zha-binding-map) • [All supported devices](https://github.com/Oniums/ha-sonoff-toolkit#supported-devices) • [Connection details](docs/devices.md) • [Report an issue](https://github.com/Oniums/ha-sonoff-toolkit/issues)

Manage SONOFF devices from one Home Assistant sidebar panel. Filter by room or battery level, pin favorites and adjust settings. Use **5 automation blueprints** for tasks such as a reminder when a door stays open.

**Unofficial integration** maintained independently by Oniums. Requires Home Assistant **2026.12.2 or later**.

## What works with your setup

Toolkit recognizes **79 entries** in **16 categories** (77 SONOFF models and variants plus 2 additional matches). Pairing and controls depend on the integration, firmware and enabled entities.

- **ZHA** has 11 dedicated cards, including SNZB-06P24 and SNZB-09P. Toolkit includes [device handlers and extensions for 32 models](docs/devices.md#zha-profiles). Availability depends on the device signature, firmware and ZHA version.
- **Zigbee2MQTT (Z2M)** uses generic entity cards even for models with dedicated ZHA cards. Enable [Home Assistant discovery](https://www.zigbee2mqtt.io/guide/usage/integrations/home_assistant.html) in Z2M. No pairing changes are needed.
- **Matter** supports dedicated cards for **SNZT-03P** and **SNZT-04P** when Home Assistant reports a recognizable model or manufacturer and product name.

**ZHA and Z2M have separate device support.** A ZHA quirk can expose a setting even when the default ZHA integration does not. These additions do not change MQTT or Matter devices.

<!-- ha-marketplace:exclude-start -->

For example, the ZHA handler for MINI-ZB2GS adds a power-on delay per channel. Administrators can also configure inching from the card. The device cannot report the saved inching settings.

## Installation

1. Pair the device through your chosen integration. Check that it appears under **Settings → Devices & services**.
2. [Open Toolkit in Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=ha-sonoff-toolkit&category=integration), review the community notice and choose **Install**. If prompted, connect GitHub.

If the link fails, use **Settings → Marketplace → Add from link**. Paste `https://github.com/Oniums/ha-sonoff-toolkit`, select **Integration** and install.

<!-- ha-marketplace:exclude-end -->

## After installation

Restart Home Assistant if prompted, then [enable Toolkit](https://my.home-assistant.io/redirect/config_flow_start/?domain=sonoff_toolkit). ZHA may briefly reload when a quirk first applies. Refresh your browser and open **Toolkit for SONOFF** in the sidebar. Cards appear automatically, with no manual files, YAML or JavaScript setup.

On your dashboard, choose **Edit → Add card → By card**. Search for **Auto devices** for the live list, **Device entities** for one generic card or the model number for a dedicated card.

**Updates** — Back up Home Assistant, install the update in Marketplace, restart and refresh your browser. Existing Toolkit users can keep their paired devices and cards.

[Full instructions on GitHub](https://github.com/Oniums/ha-sonoff-toolkit#dedicated-cards) • [Troubleshooting](https://github.com/Oniums/ha-sonoff-toolkit#troubleshooting-and-recovery)

## Zigbee devices from other brands

Open **Toolkit for SONOFF → Device scope** and choose **All Zigbee** or **Other brands**. **SONOFF only** keeps the original catalog view, including supported Matter devices. The sidebar saves your choice in this browser for your HA account. Each **Auto devices** dashboard card has its own scope.

Turn on **Load pictures for other brands** to show device photos. This setting is off by default. Toolkit matches the manufacturer and model locally. For a match, your browser loads the picture from [Zigbee2MQTT on GitHub](https://github.com/Koenkk/zigbee2mqtt.io/tree/96a293d11d1f276c54a7b744d57635f6fd877011/public/images/devices). GitHub sees your IP address and the requested model. The device type icon stays visible if the match is uncertain or the image fails to load.

One card groups the device’s enabled HA entities. A dimmable light can show brightness, a blind can show position, and a metered outlet can show each switch and its power readings. Select an entity to open its HA controls. Inline controls on cross-brand cards are for administrators.

This works with physical ZHA devices and Zigbee2MQTT devices discovered by HA. It does not add vendor-specific handlers or expand the 79-entry catalog. Availability depends on the entities the integration exposes.

## ZHA binding map

As an administrator, open **Toolkit for SONOFF → Zigbee bindings → Map** to see which switches control which lights. Both **Map** and **List** show all previously read bindings by default, including those that point to the coordinator. Viewing it leaves bindings unchanged.

![Example ZHA bindings. The hall switch controls the hall light directly. The dimmer controls the floor and desk lamps through the Living room group.](docs/zha-binding-map.png)

The blue arrow shows a direct on/off binding. The green arrow shows a single binding to the Living room group. Dashed lines connect the group to its two lamps. [See the group highlighted on mobile](docs/zha-binding-map-mobile.png).

- **Start from a switch.** On its card, choose **Binding → Read device**, filter by **Outgoing** and open **Map**. Select a device or line to inspect endpoints and clusters. **List** keeps the same filters.
- **Start from a light.** Switches store their own binding tables. Under **Zigbee bindings → Source status**, read just the switch you want to check. Use **Read network** if you don't know which switch controls the light. Wake battery-powered switches first. On the light’s card, select **Binding → Incoming**.
- **Manage a pair.** Open **⋮ → Binding** on either device. Switch between **Map** and **List**, then use **Manage pair** on a direct link or choose a compatible device. **Bind** and **Unbind** apply to all matching clusters. Toolkit reads the source table again after the request.

The last complete table for each source stays in memory across page refreshes and Toolkit reloads. A failed read keeps the previous result and its timestamp. Read again after a ZHA restart or after the source leaves and rejoins.

For pairing, open **Toolkit for SONOFF → ZHA pairing**, select the coordinator or a router and choose **Permit join for 180 s**. The countdown shows the estimated time left. **New devices** lists new ZHA registrations across the network during that window. Select **Stop joining** on the same node to finish early. Routers also show the countdown and controls under **⋮ → Maintain**.

<!-- ha-marketplace:exclude-start -->

## Supported devices

Find your model below to see which card to use with **ZHA**. The generic card shows existing Home Assistant entities. A catalog match alone does not guarantee pairing or hardware verification.

<!-- device-catalog:start -->

| Category | Dedicated ZHA card (11) | Generic ZHA card (68) |
| --- | --- | --- |
| Buttons | `SNZB-01P` · `SNZB-01M` | `SNZB-01` · `SNZB-01-KF` |
| Contacts | `SNZB-04P` · `SNZB-04PR2` · `SNZT-04P` | `SNZB-04` |
| Motion | `SNZB-03P` · `SNZB-03PR2` · `SNZT-03P` | `SNZB-03` |
| Presence | `SNZB-06P` · `SNZB-06P24` | `MG1_5RZ` |
| Sirens | `SNZB-09P` | — |
| Temperature & humidity | — | `SNZB-02` · `SNZB-02B` · `SNZB-02D` · `SNZB-02DR2` · `SNZB-02LD` · `SNZB-02M` · `SNZB-02P` · `SNZB-02UL` · `SNZB-02WD` · `SNZT-02B` · `TH03-z` |
| Soil sensors | — | `SS-Z2N` |
| Water leaks | — | `SNZB-05` · `SNZB-05P` |
| Switches & relays | — | `BASICZBR3` · `ZBMINI` · `ZBMINI-L` · `ZBMINIL2` · `ZBMINIR2` · `MINI-ZBD` · `MINI-ZB1GS` · `MINI-ZB1GSP` · `MINI-ZB2GS` · `MINI-ZB2GS-L` · `ZBM5-1C-120` · `ZBM5-2C-120` · `ZBM5-3C-120` · `ZBM5-1C-80/86` · `ZBM5-2C-80/86` · `ZBM5-3C-80/86` |
| Smart plugs | — | `S26R2ZB` · `S31ZB` · `S40ZBTPB` · `S60ZBTPF` · `S60ZBTPG` · `S61SZBTPB` · `SA-028/SA-029` · `Z111PL0H-1JX` · `ZBMicro` · `BASIC-ZB1GSP` |
| Power meters | — | `MINI-ZB1GP` |
| Dimmers | — | `MINI-ZBDIM` |
| Covers | — | `ZBCurtain` · `MINI-ZBRBS` |
| Climate | — | `TRVZB` · `TRV-ZBT` · `TRV-ZBL` · `TP-WGZBA` |
| Water valves | — | `SWV` · `SWV-ZFE` · `SWV-ZFU` · `SWV-ZF2` · `SWV-ZNE` · `SWV-ZNU` |
| Zigbee routers | — | `NSPanelP-Router` · `Dongle-PMG24` · `Dongle-M` · `Dongle-LMG21` · `Dongle-PP10` · `Dongle-MP10` · `ZBDongle-E` · `ZBDongle-P` · `CAM-Router` |

<!-- device-catalog:end -->

**Zigbee2MQTT** uses the generic card for all 78 matching entries. The two additional catalog matches are eWeLink SNZB-05 and the ZHA-only custom firmware identifier Sonoff TH03-z. **Matter** supports only SNZT-03P and SNZT-04P. See [device identification and sources](docs/devices.md).

## Dedicated cards

The table lists the connections that provide each dedicated card. All other recognized devices use the generic card. Tap an entity to open its Home Assistant controls. You can switch individual relay, plug and dimmer channels directly.

| Model | Connection | Controls and readings | [Tests](docs/development.md#running-the-tests) |
| --- | --- | --- | --- |
| SNZB-01P | ZHA | Last press, time and gesture assignments | [Button](tests/scenes-card.cjs) |
| SNZB-01M | ZHA | Last press by button and up to 16 gesture assignments | [Four buttons](tests/scenes-card.cjs) |
| SNZB-03P | ZHA | Motion, light state and clear delay | [Motion and delay](tests/scenes-card.cjs) |
| SNZB-03PR2 | ZHA | Motion, last change and scenes, illuminance offset (ZHA) | [Motion](tests/scenes-card.cjs) · [Quirk](tests/test_profiles.py) |
| SNZT-03P | ZHA / Matter | Motion, last change and scenes, illuminance offset (ZHA) | [Lighting](tests/scenes-card.cjs) · [Quirk](tests/test_profiles.py) |
| SNZB-04P | ZHA | Contact state, last change and left-open alert | [Contact](tests/scenes-card.cjs) |
| SNZB-04PR2 | ZHA | Contact state, last change and siren alert, tamper (ZHA) | [Siren alert](tests/scenes-card.cjs) · [Quirk](tests/test_profiles.py) |
| SNZT-04P | ZHA / Matter | Contact state, last change and left-open alert, tamper (ZHA) | [Alerts](tests/scenes-card.cjs) · [Quirk](tests/test_profiles.py) |
| SNZB-06P | ZHA | Presence, light state and clear delay | [Presence and delay](tests/scenes-card.cjs) |
| SNZB-06P24 | ZHA | Seven zones, delay, sensitivity, illuminance offset and spatial learning | [Card](tests/snzb06p24-card.cjs) • [Quirk](tests/test_sonoff_snzb06p24.py) |
| SNZB-09P | ZHA | Start and stop, tone, volume, duration, sound and light | [Card](tests/snzb09p-card.cjs) • [Quirk](tests/test_sonoff_snzb09p.py) |

See the [presence sensor](docs/snzb06p24-controls.png) and [siren](docs/snzb09p-controls.png) on real devices. These screenshots use the Chinese interface and omit device identifiers and live readings.

For **spatial learning**, keep appliances that cause false detections running, leave the room and wait for the sensor to report the result. For the **siren**, check existing automations. The bundled quirk uses an alarm `switch`, so actions targeting the old `siren` may need to change.

## Automations and buttons

Administrators can choose from **5 blueprints** for button actions, sensor lighting, left-open alerts, siren alerts and low battery notifications.

**Sensor light** only turns a light off if HA can match the light’s on-state to this rule’s command. If that confirmation is missing, the light stays on. A manual off/on cycle or a sensor or lamp outage cancels the pending shutoff. New rules use `sonoff_toolkit/light-v2.yaml`. Existing rules keep their imported copy. To switch, disable the old rule and recreate it once from **Scenes**.

- Open **Buttons** on the SNZB-01M to assign single, double, triple and long presses for each of four buttons. The SNZB-01P usually offers single, double and long presses. Only gestures reported by ZHA are available. Select **Review buttons → Save and enable** to create one automation for all filled rows. You can edit recognized Toolkit rules or fill empty rows from another device of the same model.
- On a contact sensor, choose **Scenes → Left open**. Set the delay to 300 seconds, review and save. Home Assistant will notify you if the door stays open for five minutes.
- Use **Automation** for custom rules and execution traces, or **Binding** for direct control between compatible ZHA devices. If a save times out, check **Settings → Automations & scenes** before retrying.

**Test runs a real action.** Without an arming helper, a siren alert can sound on every matching transition. Check the target, volume and duration first.

## Device management

ZHA switches with separate channel devices show the outputs together on the parent card. Each control targets its own HA entity.

**Maintain → Remove device** shows linked entities, child devices and automations found by HA. If the device or its links change before confirmation, review the list again. After removal, Toolkit checks ZHA and the HA registries separately. **Check again** only reads the records. HA cleanup cannot confirm a physical factory reset. Automations remain and can run again after re-pairing. Removing a dashboard card leaves the device paired.

Open **⋮** as an administrator. On ZHA, check activity, RSSI, LQI, network topology and signal history. To read a model directly on the SNZB-06P24, choose **Clusters → Endpoint 1 → Basic (0x0000, in) → model (0x0005) → Read attribute**. Read back any value you write to confirm the device applied it.

**Backup** lets you compare and transfer supported settings between devices of the same model and connection type. Check automation targets separately. **Firmware** displays version and update information only. For Zigbee2MQTT, use Z2M for bindings, cluster management and removal. Matter devices have no Zigbee tools.

## Troubleshooting and recovery

- **Missing card or control** — If only **Manual** appears, check that Toolkit is enabled and hard-refresh the browser. Check the model, connection and enabled entities under **Settings → Devices & services**. Toolkit extends selected upstream handlers only on tested versions. It leaves other existing handlers in place. See [compatibility](docs/devices.md#zha-profiles).
- **Multiple devices** — Use the name, area and address suffix to tell devices apart. Offline devices stay listed. A confirmed departure or removal hides the card. Select the device again on manual cards if its Home Assistant ID changes.
- **Migrating from ZHA Quirks Lab** — Back up first. Remove the old entry and its Marketplace files, keep ZHA and paired devices, then restart and install Toolkit. Recreate old cards and check blueprint references. See the [migration guide in Chinese](docs/guide.md).
- **Rollback or uninstall** — Restore the pre-update backup to roll back. To uninstall, disable affected automations, remove the Toolkit entry and its Marketplace files, restart and check entity references. Removing a card leaves automations and imported blueprints in place.

## Documentation and licenses

The interface supports English and Simplified Chinese, with a Spanish preview and English fallback. [Dedicated card tests](tests/layout-card.cjs) and [generic card tests](tests/catalog-card.cjs) use simulated devices. Individual hardware and firmware combinations still need verification.

Oniums distributes the code under [Apache 2.0](LICENSE). The bundled [device pictures](custom_components/sonoff_toolkit/www/devices/NOTICE.md) come from Zigbee2MQTT under GPL v3. This project has no affiliation with SONOFF. Brand names identify compatible products.

[User guide in Chinese](docs/guide.md) • [Contributing](CONTRIBUTING.md) • [Development and tests](docs/development.md) • [Offline compatibility guide](docs/development.md#compatibility-guide)

<!-- ha-marketplace:exclude-end -->
