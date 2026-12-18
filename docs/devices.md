# 设备目录 · Device catalog

[安装](../readme-zh.md#首次安装) · [接入与排查](guide.md#接入方式) · [How to use](../README.md#installation)

在 HA 侧栏打开 **Toolkit for SONOFF**，按型号、设备名或地址搜索。要在仪表盘上添加单台设备，搜索 **设备实体 / Device entities**。对于已有[专用卡片](../readme-zh.md#专用卡片)的 ZHA 设备，直接搜索型号。

Open **Toolkit for SONOFF** in the sidebar. For a single device, search for **Device entities** in the dashboard card picker. For one of the [11 dedicated cards](../README.md#dedicated-cards) on ZHA, search by model instead.

## 目录范围 · Coverage

下表对应默认的 **仅 SONOFF** 范围。查看目录外的设备，请选择 **全部 Zigbee** 或 **其他品牌**。这些[通用卡](guide.md#跨品牌设备)按 HA 暴露的能力显示，不计入目录数量。

This table covers the default **SONOFF only** view. Choose **All Zigbee** or **Other brands** for devices outside the catalog. Their cards use the capabilities exposed by HA and do not count towards the catalog total.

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

## ZHA profiles

**79 个目录条目中，18 个型号有独立规则，14 个型号可扩展 ZHA 原有规则。** 其余 47 个条目沿用 HA 已有实体。下表按型号列出增量功能，不能据此推断已经与 Z2M 完全一致。SNZT 型号仅指 Zigbee 模式。新增功能已做离线测试，尚未逐款实测。

**18 standalone profiles and 14 upstream extensions** cover a subset of the 79 catalog entries. The other 47 use existing HA entities. SNZT profiles apply only in Zigbee mode. These additions have automated coverage and still need hardware verification.

| 型号 / Models | ZHA 新增功能 / Added features | 方式 / Handler |
| --- | --- | --- |
| SNZB-09P · SNZB-06P24 | 声光报警、空间学习 / Siren and spatial learning respectively | 独立 / Standalone |
| SNZB-04PR2 · SNZT-04P | 防拆，与门磁开合分开 / Separate tamper state | 独立 / Standalone |
| SNZB-03PR2 · SNZT-03P | 照度补偿 ±1000 lx / Illuminance offset | 独立 / Standalone |
| SNZB-02P · SNZB-02B · SNZT-02B · SNZB-02M | 温湿度校准，02M 另有气压校准 / Temperature and humidity offsets, plus pressure offset on 02M | 独立 / Standalone |
| MG1_5RZ | 有人、无人延时及灵敏度 / Detection delay, clear delay and sensitivity | 独立 / Standalone |
| ZBMicro | 射频增强、点动 / Turbo mode and inching | 独立 / Standalone |
| MINI-ZB1GS · MINI-ZB1GSP | 指示灯、增强、外接模式、解耦、上电延时、按键事件、过热、点动 / LED, turbo, external input, detach, delay, actions, overheating and inching | 独立 / Standalone |
| MINI-ZB1GP · MINI-ZB1GSP | 实时电参量、双向电量和异常状态，GSP 另有频率、运行时长 / Electrical readings, import, export and faults. GSP also reports frequency and runtime | 独立 / Standalone |
| MINI-ZBDIM | 亮度上下限、速率、过渡时间、校准反馈、电参量、上电延时和点动 / Brightness limits, speed, transition, calibration feedback, measurements, delay and inching | 独立 / Standalone |
| BASIC-ZB1GSP · S61SZBTPB | 日月用电、电参量、指示灯、点动、控制保护及独立限值。BASIC 从 1.3.0 起增加反向电量 / Period energy, measurements, LED, inching and opt-in limits. BASIC adds export from 1.3.0 | 独立 / Standalone |
| ZBMINIL2 · MINI-ZBRBS | 前者从 1.0.19 起支持外接模式，后者从 1.2.0 起支持单开关 / External input from 1.0.19 and single-switch mode from 1.2.0 respectively | 扩展 / Extension |
| ZBM5-1C、2C、3C 的 120 和 80/86 版 / All six ZBM5 variants | 网络指示灯，保留原分路和按键 / Network LED alongside existing channels and buttons | 扩展 / Extension |
| ZBMINIR2 · MINI-ZBD | 上电延时、点动。仅 R2 从 1.1.0 起增加多种外接动作 / Power-on delay and inching. Extended input actions on R2 from 1.1.0 only | 扩展 / Extension |
| MINI-ZB2GS · MINI-ZB2GS-L | 分路上电延时，分别从 1.1.2 和 1.0.5 起增加外接动作。仅非 L 版有点动 / Per-channel delay, extended actions from 1.1.2 and 1.0.5 respectively. Inching on the non-L version only | 扩展 / Extension |
| S60ZBTPF · S60ZBTPG | 今日、昨日、本月电量，控制保护、点动 / Daily and monthly energy, control protection and inching | 扩展 / Extension |

MINI-ZB1GSP 跨两行，只计一个型号。扩展仅在 `zha 2.5.2` 和 `zha-quirks 2.5.1` 同时匹配时生效。存在其他同型号规则或无法确认依赖版本时，保留原有适配。若 Basic 软件版本不可用，需最低版本的功能暂不显示。[配置与排查](guide.md#点动设置) · [测试依据](development.md#zha-profile-validation)

MINI-ZB1GSP appears twice and counts once. Extensions require both `zha 2.5.2` and `zha-quirks 2.5.1`. Other exact matches take precedence. Firmware-gated features require a known Basic software build. To configure inching, expand **Inching** on a supported ZHA card as an administrator, select the channel, final state and delay, check **Enable inching**, then confirm. Leave it unchecked to disable. This command has no readback.

- 77 个型号取自 Zigbee2MQTT 的 SONOFF 定义，含 69 个主型号和 8 个品牌变体。另收录 eWeLink 的 `SNZB-05` 和 ZHA 的自定义固件标识 `Sonoff / TH03-z`。后两项单独计数，不代表 SONOFF 新增了两款商品。
- `TH03-z` 只匹配 ZHA，保留通用矢量图。其余 78 项都有[本地产品图](../custom_components/sonoff_toolkit/www/devices/NOTICE.md)。路由器只匹配路由固件对应的设备记录。通用 `ti.router` 不足以确认是 ZBDongle-P。
- 简称需要结合厂商识别。例如 eWeLink 的 `DS01` 对应 SNZB-04。同名的 zbeacon 设备在跨品牌视图中使用通用卡，不套用 SNZB-04 的图片或设置。
- The 77 SONOFF catalog entries include 69 primary models and eight variants. The two additional matches are eWeLink SNZB-05 and the custom ZHA firmware identity Sonoff TH03-z. The latter is ZHA-only and uses a generic icon. Router entries require a recognizable device identity.

## 功能边界 · Controls

| 接入方式 / Source | 可用功能 / What to expect |
| --- | --- |
| ZHA | 11 款专用卡，32 个型号有适配规则或扩展。管理员可打开设备管理。 / 11 dedicated cards and 32 models with conditional handlers or extensions. Administrators can open device management. |
| Zigbee2MQTT | 使用 HA MQTT 自动发现，按设备显示各通道。绑定、集群读写和退网请在 Z2M 操作。 / HA MQTT discovery is required. Use Z2M for binding, clusters and removal. |
| Matter | 仍限 SNZT-03P、SNZT-04P。 / Only SNZT-03P and SNZT-04P. |

开关、插座、调光器的主开关可以在卡片上直接操作。点击其他实体打开 HA 原生面板。阀门、窗帘、温控器支持哪些操作，以面板为准。事件型按键在 Z2M 只提供触发器时可能没有状态实体。01M、01P 的按键配置、06P24 的空间学习和 09P 专用报警操作仍需 ZHA。

Use the switches for primary relay, plug and dimmer outputs. Select an entity for its native HA dialog, including covers, valves and thermostats. Some Z2M remotes only expose triggers. Dedicated gesture setup, spatial learning and the siren interface require ZHA.

## 核对依据 · Sources

- [Zigbee2MQTT SONOFF definitions](https://github.com/Koenkk/zigbee-herdsman-converters/blob/b4e2767fa047773d9bbc071c21c955e92777c8c5/src/devices/sonoff.ts) · [ZBDongle-P](https://github.com/Koenkk/zigbee-herdsman-converters/blob/b4e2767fa047773d9bbc071c21c955e92777c8c5/src/devices/custom_devices_diy.ts) · [eWeLink](https://github.com/Koenkk/zigbee-herdsman-converters/blob/b4e2767fa047773d9bbc071c21c955e92777c8c5/src/devices/ewelink.ts)
- [ZHA device handlers](https://github.com/zigpy/zha-device-handlers/tree/0365b800f36201230e610abf53bb5c6340f48d26/zhaquirks/sonoff) · [ZHA custom Telink firmware](https://github.com/zigpy/zha-device-handlers/blob/0365b800f36201230e610abf53bb5c6340f48d26/zhaquirks/custom/telink.py) · [Zigbee2MQTT discovery](https://www.zigbee2mqtt.io/guide/usage/integrations/home_assistant.html)
- [Model and alias map](../custom_components/sonoff_toolkit/www/catalog.js) · [Browser coverage](../tests/catalog-card.cjs)
