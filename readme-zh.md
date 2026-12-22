# Toolkit for SONOFF

[English](README.md) · [ZHA 绑定拓扑图](#zha-绑定拓扑图) · [全部支持设备](#支持的设备) · [接入说明](docs/devices.md) · [反馈问题](https://github.com/Oniums/ha-sonoff-toolkit/issues)

在 Home Assistant 侧栏集中查看 SONOFF 设备，按房间或电量筛选，把常用设备置顶，打开卡片就能调整设置。用 **5 个自动化蓝图**就能设置门窗未关提醒等常用联动。

**本项目是 Oniums 独立维护的社区集成，与 SONOFF 官方无隶属关系。** 需要 Home Assistant **2026.12.2 或更高版本**。

## 支持范围

目录共 **79 个条目**，覆盖 **16 类设备**，收录 **77 个 SONOFF 型号及变体**和 **2 个额外兼容项**。收录表示 Toolkit 能识别该设备。能否配对、有哪些控件，取决于接入方式、固件和已启用的实体。

- **ZHA** 有 11 款专用卡片，包括 SNZB-06P24 和 SNZB-09P。Toolkit 为 [32 个型号提供适配规则或增量扩展](docs/devices.md#zha-profiles)。能用哪些功能取决于设备签名、固件和 ZHA 版本。
- **Zigbee2MQTT（Z2M）** 接入的所有型号都用通用实体卡，包括在 ZHA 下有专用卡的型号。在 Z2M 开启 [Home Assistant 自动发现](https://www.zigbee2mqtt.io/guide/usage/integrations/home_assistant.html)即可，无需重新配对。
- **Matter** 接入的 **SNZT-03P** 和 **SNZT-04P** 也有专用卡。Home Assistant 需要提供能识别的型号，或同时提供厂商和产品名称。

**ZHA 和 Z2M 分别适配设备。** 例如，MINI-ZB2GS 通过 ZHA 接入时，Toolkit 可以为两路分别增加上电延时。管理员还可以在卡片上[配置点动](docs/guide.md#点动设置)。这些改动不会影响 MQTT 或 Matter 设备。

## 首次安装

1. 通过选定的集成配对设备，在 **设置 → 设备与服务** 确认能看到设备。
2. [打开 Marketplace 安装页](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=ha-sonoff-toolkit&category=integration)，阅读社区集成提示，点 **安装**。如果出现 GitHub 授权提示，按页面指引操作。

如果链接打不开，在 **设置 → Marketplace → 从链接添加** 粘贴 `https://github.com/Oniums/ha-sonoff-toolkit`，类型选 **集成（Integration）**，然后安装。

## 启用和更新

按提示重启 Home Assistant，再[启用 Toolkit for SONOFF](https://my.home-assistant.io/redirect/config_flow_start/?domain=sonoff_toolkit)。首次应用 Quirk 时，ZHA 可能短暂重载。刷新浏览器，打开侧栏的 **Toolkit for SONOFF**，匹配的设备会自动出现。无需复制文件、修改 YAML 或手动添加 JavaScript 资源。

要把卡片放到自己的仪表盘，选择 **编辑 → 添加卡片 → 按卡片**。搜索 **自动设备** 可添加自动更新的设备列表，搜索 **设备实体** 可添加一台设备的通用卡，搜索型号可添加专用卡。

**更新前**先备份 Home Assistant，在 Marketplace 安装新版，重启后刷新浏览器。已使用 Toolkit 的用户可以保留已配对的设备和现有卡片。

[完整操作说明](#专用卡片) · [排查与恢复](#排查与恢复)

## 其他品牌的 Zigbee 设备

在侧栏打开 **Toolkit for SONOFF → 设备范围**，选择 **全部 Zigbee** 或 **其他品牌**。默认的 **仅 SONOFF** 保留原有目录和已支持的 Matter 设备。侧栏按浏览器和 HA 账号记住选择，每张 **自动设备** 卡可单独设置范围。

勾选 **加载其他品牌的设备图片** 后，Toolkit 在本地核对厂商和型号，匹配成功才由浏览器从 [GitHub 上的 Zigbee2MQTT 图库](https://github.com/Koenkk/zigbee2mqtt.io/tree/96a293d11d1f276c54a7b744d57635f6fd877011/public/images/devices) 加载图片。GitHub 可见访问 IP 和请求的图片型号。此选项默认关闭。型号无法确认或加载失败时，卡片保留设备类型图标。

同一台设备的实体放在一张卡里。调光灯可显示亮度滑杆，百叶窗可调开合度，多路插座可分路控制并查看功耗。管理员可以在通用卡上直接操作，其他用户点实体名称进入 HA 原生详情。

通用卡支持 ZHA 实机和 HA 通过 Zigbee2MQTT 自动发现的设备。可用功能取决于 HA 已暴露的实体，厂商私有功能仍需单独适配。[原有 79 项目录](docs/devices.md)单独维护。[查看使用说明](docs/guide.md#跨品牌设备)

## ZHA 绑定拓扑图

用管理员账号打开侧栏的 **Toolkit for SONOFF → Zigbee 绑定总览 → 拓扑图**，就能看到哪个开关控制哪些灯。列表和拓扑图默认显示上次读到的全部绑定，包括指向协调器的记录。查看拓扑图不会修改绑定。

![ZHA 绑定示例。玄关开关直绑走廊灯，调光器通过客厅灯组控制落地灯和阅读灯。](docs/zha-binding-map-zh.png)

蓝色箭头表示玄关开关直绑走廊灯。调光器只有一条绿色箭头，指向客厅灯组。两条虚线标出组内的落地灯和阅读灯。[查看手机上选中灯组的效果](docs/zha-binding-map-mobile-zh.png)。

- **从开关查灯**　在开关卡片点 **设备绑定 → 读取本机**，筛选 **本机发出**，切到 **拓扑图**。点设备或连线可查看端点和簇，切回 **列表** 会保留筛选条件。
- **从灯反查开关**　绑定表保存在开关上。打开 **Zigbee 绑定总览 → 各设备读取状态**，单独读取要查的开关。不确定是哪个开关时，再点 **读取全网**。电池供电的开关请先唤醒。回到灯的卡片选 **设备绑定 → 指向本机** 查看结果。
- **绑定或解绑**　在任一设备卡片点 **⋮ → 绑定**，可切换 **拓扑图** 和 **列表**。在直绑记录下点 **管理这对设备**，或选一个兼容设备。确认后，ZHA 会对两台设备间所有匹配的簇执行操作，Toolkit 随后重读控制设备的绑定表。

刷新页面或重载 Toolkit 后，仍可查看每台设备上次读到的完整绑定表。读取失败时会保留上次结果和时间。ZHA 重启或设备退网重加后，需重新读取。

要添加设备，打开 **Toolkit for SONOFF → ZHA 设备入网**，选择协调器或路由器，点 **允许入网 180 秒**。倒计时显示预计剩余时间，**本次新增** 列出这段时间内整个 ZHA 网络新登记的设备。要提前结束，在同一节点点 **停止允许入网**。路由器卡片的 **⋮ → 维护** 也能查看进度和操作。

## 支持的设备

按型号查找通过 **ZHA** 接入时可用的卡片。通用卡展示 Home Assistant 已有的实体。收录型号表示可以识别，具体能否配对、硬件功能是否正常仍需实机验证。

<!-- device-catalog:start -->

| 类别 | ZHA 专用卡 (11) | ZHA 通用卡 (68) |
| --- | --- | --- |
| 无线按键 | `SNZB-01P` · `SNZB-01M` | `SNZB-01` · `SNZB-01-KF` |
| 门窗 | `SNZB-04P` · `SNZB-04PR2` · `SNZT-04P` | `SNZB-04` |
| 人体移动 | `SNZB-03P` · `SNZB-03PR2` · `SNZT-03P` | `SNZB-03` |
| 人体存在 | `SNZB-06P` · `SNZB-06P24` | `MG1_5RZ` |
| 报警器 | `SNZB-09P` | — |
| 温湿度 | — | `SNZB-02` · `SNZB-02B` · `SNZB-02D` · `SNZB-02DR2` · `SNZB-02LD` · `SNZB-02M` · `SNZB-02P` · `SNZB-02UL` · `SNZB-02WD` · `SNZT-02B` · `TH03-z` |
| 土壤监测 | — | `SS-Z2N` |
| 水浸 | — | `SNZB-05` · `SNZB-05P` |
| 开关与继电器 | — | `BASICZBR3` · `ZBMINI` · `ZBMINI-L` · `ZBMINIL2` · `ZBMINIR2` · `MINI-ZBD` · `MINI-ZB1GS` · `MINI-ZB1GSP` · `MINI-ZB2GS` · `MINI-ZB2GS-L` · `ZBM5-1C-120` · `ZBM5-2C-120` · `ZBM5-3C-120` · `ZBM5-1C-80/86` · `ZBM5-2C-80/86` · `ZBM5-3C-80/86` |
| 智能插座 | — | `S26R2ZB` · `S31ZB` · `S40ZBTPB` · `S60ZBTPF` · `S60ZBTPG` · `S61SZBTPB` · `SA-028/SA-029` · `Z111PL0H-1JX` · `ZBMicro` · `BASIC-ZB1GSP` |
| 电力监测 | — | `MINI-ZB1GP` |
| 调光 | — | `MINI-ZBDIM` |
| 窗帘与卷帘 | — | `ZBCurtain` · `MINI-ZBRBS` |
| 温控 | — | `TRVZB` · `TRV-ZBT` · `TRV-ZBL` · `TP-WGZBA` |
| 水阀 | — | `SWV` · `SWV-ZFE` · `SWV-ZFU` · `SWV-ZF2` · `SWV-ZNE` · `SWV-ZNU` |
| Zigbee 路由器 | — | `NSPanelP-Router` · `Dongle-PMG24` · `Dongle-M` · `Dongle-LMG21` · `Dongle-PP10` · `Dongle-MP10` · `ZBDongle-E` · `ZBDongle-P` · `CAM-Router` |

<!-- device-catalog:end -->

**Zigbee2MQTT** 可匹配其中 78 个条目，均使用通用卡。目录里的两个额外兼容项是 eWeLink 的 SNZB-05 和仅在 ZHA 下匹配的自定义固件标识 Sonoff TH03-z。**Matter** 仅支持 SNZT-03P 和 SNZT-04P。详见[识别条件与资料来源](docs/devices.md)。

## 专用卡片

下表列出了每款专用卡支持的接入方式。其余已识别的设备使用通用卡。点实体名称可打开 Home Assistant 原生控制面板。继电器、插座和调光器的各路开关可直接操作。

| 型号 | 接入方式 | 控件和读数 | [测试](docs/development.md#running-the-tests) |
| --- | --- | --- | --- |
| SNZB-01P | ZHA | 最近动作、时间、手势配置 | [按键](tests/scenes-card.cjs) |
| SNZB-01M | ZHA | 四键分别显示最近动作，最多 16 项手势配置 | [四键](tests/scenes-card.cjs) |
| SNZB-03P | ZHA | 移动、光照状态、无人延时 | [移动与延时](tests/scenes-card.cjs) |
| SNZB-03PR2 | ZHA | 移动、变化时间、联动、照度补偿（ZHA） | [移动](tests/scenes-card.cjs) · [Quirk](tests/test_profiles.py) |
| SNZT-03P | ZHA / Matter | 移动、变化时间、联动、照度补偿（ZHA） | [照明](tests/scenes-card.cjs) · [Quirk](tests/test_profiles.py) |
| SNZB-04P | ZHA | 门窗开合、变化时间、未关提醒 | [门窗](tests/scenes-card.cjs) |
| SNZB-04PR2 | ZHA | 门窗开合、变化时间、声光提醒、防拆（ZHA） | [声光提醒](tests/scenes-card.cjs) · [Quirk](tests/test_profiles.py) |
| SNZT-04P | ZHA / Matter | 门窗开合、变化时间、未关提醒、防拆（ZHA） | [提醒](tests/scenes-card.cjs) · [Quirk](tests/test_profiles.py) |
| SNZB-06P | ZHA | 人体存在、光照状态、无人延时 | [存在与延时](tests/scenes-card.cjs) |
| SNZB-06P24 | ZHA | 七段检测、延时、灵敏度、照度偏移、空间学习 | [卡片](tests/snzb06p24-card.cjs) · [Quirk](tests/test_sonoff_snzb06p24.py) |
| SNZB-09P | ZHA | 启停报警、音色、音量、时长、声光开关 | [卡片](tests/snzb09p-card.cjs) · [Quirk](tests/test_sonoff_snzb09p.py) |

查看[人体存在传感器](docs/snzb06p24-controls.png)和[声光报警器](docs/snzb09p-controls.png)的实机截图。截图使用中文界面，已隐藏设备标识和实时读数。

使用**空间学习**时，让可能造成误报的电器保持运行，人离开感应范围后，等待传感器返回学习结果。使用**声光报警器**前请检查已有自动化。随集成提供的 Quirk 用 `switch` 控制报警，原来指向 `siren` 的动作可能需要修改。

## 自动化和按键

管理员可以使用 **5 个蓝图**，分别用于按键动作、感应照明、门窗未关提醒、声光提醒和低电量提醒。

**感应照明**只会自动关闭能确认由本轮规则打开的灯。HA 无法确认开灯来源时，灯会保持开启。手动关灯再开、传感器或灯具失联都会取消本轮延时关灯。新规则使用 `sonoff_toolkit/light-v2.yaml`，旧规则继续使用原来导入的副本。要切换到新版，请先停用旧规则，再从**推荐场景**重建一次。

- 在 SNZB-01M 的**按键配置**里，可以分别给四个按键设置单击、双击、三击和长按动作。SNZB-01P 通常提供单击、双击和长按。只有 ZHA 提供的手势可以配置。点 **预览按键配置 → 保存并启用**，填好的动作会保存为一条自动化。可以编辑已识别的 Toolkit 规则，或从另一台同型号设备复制动作，只填空白项。
- 在门窗传感器上选择 **推荐场景 → 门窗未关提醒**，把持续打开时间设为 300 秒，预览后保存。门连续打开 5 分钟，Home Assistant 就会发出提醒。
- 点 **自动化** 创建自定义规则、查看执行轨迹。两台兼容的 ZHA 设备可以通过 **设备绑定** 直接联动。保存超时时，先到 **设置 → 自动化与场景** 检查是否已保存，再决定是否重试。

**点「测试」并确认后会执行真实动作。** 声光提醒未设置布防助手时，每次符合条件的状态变化都可能触发报警。请先核对目标、音量和时长。

## 设备管理

ZHA 把多路开关拆成子设备时，各路输出会集中显示在主设备卡片上。每一路只控制自己对应的 HA 实体。

**维护 → 删除设备**会列出关联实体、子设备和 HA 找到的自动化。确认前如果设备或关联项有变化，需要重新核对清单。发出删除请求后，Toolkit 分别核对 ZHA 和 HA 注册表。**重新检查**只读取记录。HA 清理完成后，实物是否复位仍需单独确认。自动化会保留，重新配对后可能再次生效。单独删除仪表盘卡片不会让设备退网。

管理员点卡片右上角的 **⋮**。ZHA 设备可以查看活动、RSSI、LQI、网络拓扑和信号趋势。要直接读取 SNZB-06P24 的型号，选择 **集群 → 端点 1 → Basic（0x0000，in）→ model（0x0005）→ 读取属性**。写入属性后请回读，确认设备已应用。

**备份**可以比较和迁移同型号、同接入方式设备的受支持设置。自动化目标需要单独核对。**固件**只显示版本和更新信息。Zigbee2MQTT 设备的绑定、集群管理和退网请在 Z2M 操作。Matter 设备没有 Zigbee 工具。

## 排查与恢复

- **找不到卡片或控件**　如果只看到「手动」，确认已启用 Toolkit，再强制刷新浏览器。到 **设置 → 设备与服务** 检查型号、接入方式和已启用的实体。Toolkit 只在验证过的版本上扩展指定的上游规则，其他已有适配保持原样。详见[兼容条件](docs/devices.md#zha-profiles)。
- **多台同型号设备**　按名称、区域和地址尾号区分。离线时保留卡片，确认退网或删除后隐藏。如果重新加入后 Home Assistant 分配了新设备 ID，手动添加的单卡需要重新选择设备。
- **从 ZHA Quirks Lab 切换**　先备份，移除旧集成及其 Marketplace 安装文件，保留 ZHA 和已配对设备，重启后安装 Toolkit。重建旧卡片，核对蓝图引用，详见[切换指南](docs/guide.md)。
- **回退或卸载**　回退时恢复更新前的备份。卸载前先停用相关自动化，移除 Toolkit 集成和 Marketplace 安装文件，重启并检查实体引用。仅删除卡片会保留自动化和已导入的蓝图。

## 文档和许可

界面支持英文和简体中文，西班牙语为预览版，缺少翻译时回退到英文。[专用卡测试](tests/layout-card.cjs)和[通用卡测试](tests/catalog-card.cjs)使用模拟设备。具体硬件和固件组合仍需实机验证。

Oniums 以 [Apache 2.0](LICENSE) 许可发布代码。随包提供的[设备图片](custom_components/sonoff_toolkit/www/devices/NOTICE.md)来自 Zigbee2MQTT，采用 GPL v3 许可。品牌名称仅用于说明产品兼容性。

[使用指南](docs/guide.md) · [贡献指南](CONTRIBUTING.md) · [开发与测试](docs/development.md) · [离线兼容性查询](docs/development.md#compatibility-guide)
