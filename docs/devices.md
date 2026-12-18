# 设备目录 · Device catalog

[安装](../readme-zh.md#首次安装) · [接入与排查](guide.md#接入方式) · [How to use](../README.md#installation)

在 HA 侧栏打开 **Toolkit for SONOFF**，按型号、设备名或地址搜索。要在自己的仪表盘里放一台设备，新增型号和所有 Zigbee2MQTT 设备都选 **SONOFF · 设备实体 / Device entities**。对于已有[专用卡片](../readme-zh.md#专用卡片)的 ZHA 设备，直接搜索型号。

Open **Toolkit for SONOFF** in the sidebar. For a single device, search for **Device entities** in the dashboard card picker. For one of the [11 dedicated cards](../README.md#dedicated-cards) on ZHA, search by model instead.

## 目录范围 · Coverage

共 16 类、79 个识别条目。下表列的是可匹配的型号，包含地区版和兼容项。能否配对由 ZHA 或 Zigbee2MQTT 决定，控件取决于 HA 提供的实体。型号匹配和界面通过自动化测试，尚未逐款完成实机验证。

There are 79 registry matches across 16 categories. Regional variants count separately. A match does not guarantee pairing or feature parity. Automated tests cover discovery and rendering. Hardware verification is still needed for individual devices.

<!-- device-catalog:start -->

| 类别 / Category | ZHA 专用卡 / Dedicated ZHA card (11) | ZHA 通用卡 / Generic ZHA card (68) |
| --- | --- | --- |
| 无线按键 / Buttons | `SNZB-01P` · `SNZB-01M` | `SNZB-01` · `SNZB-01-KF` |
| 门窗 / Contacts | `SNZB-04P` · `SNZB-04PR2` · `SNZT-04P` | `SNZB-04` |
| 人体移动 / Motion | `SNZB-03P` · `SNZB-03PR2` · `SNZT-03P` | `SNZB-03` |
| 人体存在 / Presence | `SNZB-06P` · `SNZB-06P24` | `MG1_5RZ` |
| 报警器 / Sirens | `SNZB-09P` | — |
| 温湿度 / Temperature & humidity | — | `SNZB-02` · `SNZB-02B` · `SNZB-02D` · `SNZB-02DR2` · `SNZB-02LD` · `SNZB-02M` · `SNZB-02P` · `SNZB-02UL` · `SNZB-02WD` · `SNZT-02B` · `TH03-z` |
| 土壤监测 / Soil sensors | — | `SS-Z2N` |
| 水浸 / Water leaks | — | `SNZB-05` · `SNZB-05P` |
| 开关与继电器 / Switches & relays | — | `BASICZBR3` · `ZBMINI` · `ZBMINI-L` · `ZBMINIL2` · `ZBMINIR2` · `MINI-ZBD` · `MINI-ZB1GS` · `MINI-ZB1GSP` · `MINI-ZB2GS` · `MINI-ZB2GS-L` · `ZBM5-1C-120` · `ZBM5-2C-120` · `ZBM5-3C-120` · `ZBM5-1C-80/86` · `ZBM5-2C-80/86` · `ZBM5-3C-80/86` |
| 智能插座 / Smart plugs | — | `S26R2ZB` · `S31ZB` · `S40ZBTPB` · `S60ZBTPF` · `S60ZBTPG` · `S61SZBTPB` · `SA-028/SA-029` · `Z111PL0H-1JX` · `ZBMicro` · `BASIC-ZB1GSP` |
| 电力监测 / Power meters | — | `MINI-ZB1GP` |
| 调光 / Dimmers | — | `MINI-ZBDIM` |
| 窗帘与卷帘 / Covers | — | `ZBCurtain` · `MINI-ZBRBS` |
| 温控 / Climate | — | `TRVZB` · `TRV-ZBT` · `TRV-ZBL` · `TP-WGZBA` |
| 水阀 / Water valves | — | `SWV` · `SWV-ZFE` · `SWV-ZFU` · `SWV-ZF2` · `SWV-ZNE` · `SWV-ZNU` |
| Zigbee 路由器 / Zigbee routers | — | `NSPanelP-Router` · `Dongle-PMG24` · `Dongle-M` · `Dongle-LMG21` · `Dongle-PP10` · `Dongle-MP10` · `ZBDongle-E` · `ZBDongle-P` · `CAM-Router` |

<!-- device-catalog:end -->

- 77 个型号取自 Zigbee2MQTT 的 SONOFF 定义，含 69 个主型号和 8 个品牌变体。另收录 eWeLink 的 `SNZB-05` 和 ZHA 的自定义固件标识 `Sonoff / TH03-z`。后两项单独计数，不代表 SONOFF 新增了两款商品。
- `TH03-z` 只匹配 ZHA，保留通用矢量图。其余 78 项都有[本地产品图](../custom_components/sonoff_toolkit/www/devices/NOTICE.md)。路由器只匹配路由固件对应的设备记录。通用 `ti.router` 不足以确认是 ZBDongle-P。
- 简称要结合厂商识别，例如 eWeLink 的 `DS01` 对应 SNZB-04。同名的 zbeacon 设备不会出现。HA 只提供通用描述且没有型号时，卡片不会猜测设备。
- The 77 SONOFF catalog entries include 69 primary models and eight variants. The two additional matches are eWeLink SNZB-05 and the custom ZHA firmware identity Sonoff TH03-z. The latter is ZHA-only and uses a generic icon. Router entries require a recognizable device identity.

## 功能边界 · Controls

| 接入方式 / Source | 可用功能 / What to expect |
| --- | --- |
| ZHA | 11 款有专用卡，只有 SNZB-06P24、SNZB-09P 随附 Quirk。其他型号使用 HA 已有实体。管理员可打开 ZHA 设备管理。 / 11 dedicated cards, with bundled quirks only for SNZB-06P24 and SNZB-09P. Other models use existing HA entities. Administrators can open ZHA device management. |
| Zigbee2MQTT | 使用 HA MQTT 自动发现，按设备显示各通道。绑定、集群读写和退网请在 Z2M 操作。 / HA MQTT discovery is required. Use Z2M for binding, clusters and removal. |
| Matter | 仍限 SNZT-03P、SNZT-04P。 / Only SNZT-03P and SNZT-04P. |

开关、插座、调光器的主开关可以在卡片上直接操作。点击其他实体打开 HA 原生面板。阀门、窗帘、温控器支持哪些操作，以面板为准。事件型按键在 Z2M 只提供触发器时可能没有状态实体。01M、01P 的按键配置、06P24 的空间学习和 09P 专用报警操作仍需 ZHA。

Use the switches for primary relay, plug and dimmer outputs. Select an entity for its native HA dialog, including covers, valves and thermostats. Some Z2M remotes only expose triggers. Dedicated gesture setup, spatial learning and the siren interface require ZHA.

## 核对依据 · Sources

- [Zigbee2MQTT SONOFF definitions](https://github.com/Koenkk/zigbee-herdsman-converters/blob/b4e2767fa047773d9bbc071c21c955e92777c8c5/src/devices/sonoff.ts) · [ZBDongle-P](https://github.com/Koenkk/zigbee-herdsman-converters/blob/b4e2767fa047773d9bbc071c21c955e92777c8c5/src/devices/custom_devices_diy.ts) · [eWeLink](https://github.com/Koenkk/zigbee-herdsman-converters/blob/b4e2767fa047773d9bbc071c21c955e92777c8c5/src/devices/ewelink.ts)
- [ZHA device handlers](https://github.com/zigpy/zha-device-handlers/tree/0365b800f36201230e610abf53bb5c6340f48d26/zhaquirks/sonoff) · [ZHA custom Telink firmware](https://github.com/zigpy/zha-device-handlers/blob/0365b800f36201230e610abf53bb5c6340f48d26/zhaquirks/custom/telink.py) · [Zigbee2MQTT discovery](https://www.zigbee2mqtt.io/guide/usage/integrations/home_assistant.html)
- [Model and alias map](../custom_components/sonoff_toolkit/www/catalog.js) · [Browser coverage](../tests/catalog-card.cjs)
