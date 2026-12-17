# Toolkit for SONOFF

> **非官方集成** · 本项目由 Oniums 独立维护，代码采用 [Apache 2.0](LICENSE) 许可证，[设备图片](custom_components/sonoff_toolkit/www/devices/NOTICE.md) 来自 Zigbee2MQTT，随集成离线提供。维护者不代表 SONOFF，文中的品牌和型号仅用于说明设备兼容性。

[在 Marketplace 安装](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=ha-sonoff-toolkit&category=integration) · [启用集成](https://my.home-assistant.io/redirect/config_flow_start/?domain=sonoff_toolkit) · [使用指南](docs/guide.md) · [English](#english-quick-start)

在 Home Assistant 里配对设备后，**Toolkit for SONOFF** 会在侧栏自动显示设备卡片。点选色块就能调整检测区间，展开报警设置就能选音色、调音量。

[设备目录](docs/devices.md)覆盖 **16 类设备**，包含 77 个 SONOFF 型号及变体、2 个兼容项。原有 **11 款专用卡片**和 **5 个自动化蓝图**继续可用。设备多时，可以按房间、类型和电量筛选，把常用的几台加到收藏。

从 0.8.0 起，还可以[修改已保存的按键动作](docs/guide.md#按键配置)、[排查自动化](docs/guide.md#排查自动化)、[查看信号趋势和固件、迁移设备设置](docs/guide.md#设备管理)。下面的安装链接指向已发布版本，功能以安装的版本为准。

<p align="center">
  <img src="docs/snzb06p24-controls.png" alt="SNZB-06P24 的七段检测区间、灵敏度和空间学习入口" width="320" align="top">
  <img src="docs/snzb09p-controls.png" alt="SNZB-09P 的音色、音量、报警时长和声光开关" width="320" align="top">
</p>

*实机截图隐藏了设备标识和实时状态。使用时，卡片还会显示设备尾号、固件和可用读数。*

## 首次安装

请先把设备接入 **Home Assistant 2026.12.2 或更新版本**。支持 ZHA 和开启了 [HA 自动发现](https://www.zigbee2mqtt.io/guide/usage/integrations/home_assistant.html)的 Zigbee2MQTT。已在 Z2M 配对的设备不用改接 ZHA。

1. [打开 Marketplace 安装页](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=ha-sonoff-toolkit&category=integration)，确认仓库和社区集成提示，点击 **安装**。
2. 按提示重启 HA，再[启用 Toolkit for SONOFF](https://my.home-assistant.io/redirect/config_flow_start/?domain=sonoff_toolkit)。首次应用适配脚本时，ZHA 可能重载，同一协调器下的设备会短暂不可用。
3. 刷新浏览器，打开侧栏的 **Toolkit for SONOFF**。已配对的设备无需重新添加，也不用复制文件、修改 YAML 或手动添加 JavaScript 资源。

如果安装链接打不开，在 **设置 → Marketplace → 从链接添加** 粘贴 `https://github.com/Oniums/ha-sonoff-toolkit`，类型选 **集成（Integration）**。如出现 **Connect GitHub**，按页面提示授权。

**从 ZHA Quirks Lab 切换**　v0.7.0 起，集成标识改为 `sonoff_toolkit`。请先按[切换步骤](docs/guide.md#从旧版切换)移除旧集成，再安装新版。保留 ZHA 和已配对的设备。

**后续更新**　在 Marketplace 安装新版集成，按提示重启 HA 并刷新浏览器。仅修改 GitHub 上的脚本不会改变已安装的版本。

## 支持哪些设备

[完整型号表](docs/devices.md)还包括温湿度计、开关、插座、调光器、窗帘、水阀、暖气阀、路由器等。新增型号和 Zigbee2MQTT 设备使用通用实体卡。点实体打开 HA 原生面板，开关、插座和调光器的主开关可直接操作。具体功能取决于 HA 已启用的实体。

下表列的是 11 款专用卡片及其接入方式。相同型号通过 Z2M 接入时显示通用实体卡。

| 型号 / Model | 接入 / Transport | 卡片功能 / Controls and readings | [回归测试 / Tests](docs/development.md#running-the-tests) |
| --- | --- | --- | --- |
| SNZB-01P | ZHA | 最近动作、时间、手势配置与复制 / Last press, time and gesture mapping with copy | [按键](tests/scenes-card.cjs) |
| SNZB-01M | ZHA | 四键分辨、最近动作、最多 16 项联动 / Last press and up to 16 gesture assignments | [四键](tests/scenes-card.cjs) |
| SNZB-03P | ZHA | 移动、光照状态、无人延时 / Motion, light state and clear delay | [移动与延时](tests/scenes-card.cjs) |
| SNZB-03PR2 | ZHA | 移动、变化时间、联动 / Motion, timestamp and scenes | [移动](tests/scenes-card.cjs) |
| SNZT-03P | ZHA / Matter | 移动、变化时间、联动 / Motion, timestamp and scenes | [接入与照明](tests/scenes-card.cjs) |
| SNZB-04P | ZHA | 门窗开合、变化时间、未关提醒 / Contact history and left-open alert | [门窗](tests/scenes-card.cjs) |
| SNZB-04PR2 | ZHA | 门窗开合、变化时间、声光联动 / Contact history and siren alert | [声光场景](tests/scenes-card.cjs) |
| SNZT-04P | ZHA / Matter | 门窗开合、变化时间、未关提醒 / Contact history and left-open alert | [接入与提醒](tests/scenes-card.cjs) |
| SNZB-06P | ZHA | 人体存在、光照状态、无人延时 / Presence, light state and clear delay | [存在与延时](tests/scenes-card.cjs) |
| SNZB-06P24 | ZHA | 七段检测、延时、灵敏度、照度偏移、空间学习 / Seven zones, delay, sensitivity, illuminance offset and learning | [卡片](tests/snzb06p24-card.cjs) · [Quirk](tests/test_sonoff_snzb06p24.py) |
| SNZB-09P | ZHA | 启停报警、音色、音量、时长、声光开关 / Siren, tone, volume, duration, sound and light | [卡片](tests/snzb09p-card.cjs) · [Quirk](tests/test_sonoff_snzb09p.py) |

[专用卡测试](tests/layout-card.cjs)和[通用卡测试](tests/catalog-card.cjs)逐一核对型号、接入方式和单卡选择。电量、防拆等读数取决于 HA 暴露的实体。以上测试使用模拟数据，不能替代对应硬件和固件的实测。

只有 **SNZB-06P24** 和 **SNZB-09P** 随集成提供专用 Quirk。其他卡片使用 HA 已有的实体和触发器，可用控件取决于设备和实体的启用状态。SNZT-03P、SNZT-04P 也能识别部分通过 Matter 接入的设备，[查看识别条件](docs/guide.md#接入方式)。

## 把卡片放到自己的仪表盘

打开可编辑的仪表盘，选择 **编辑 → 添加卡片 → 按卡片**。

- **全部设备**　搜索 `Toolkit for SONOFF`，添加 **Toolkit for SONOFF · 自动设备 / Auto devices**。以后新配对的支持型号也会自动出现。
- **只放一台**　通用卡搜索 `设备实体` 或 `Device entities`，专用卡搜索型号，例如 `SNZB-09P`，按名称、区域和地址尾号选中设备，再点 **保存**。有多台同型号设备时，每台可以单独放置。

搜索结果只有「手动」时，先确认集成已启用，再强制刷新浏览器。设备已出现但控件不可用时，先到 **设置 → 设备与服务 → 实体** 检查对应实体是否已启用。

## 从卡片设置联动

**刚配对无线按键？** 管理员打开卡片底部的 [按键配置](docs/guide.md#按键配置)，给单击、双击、三击和长按分别选目标与动作。01M 可以切换 4 个按键，一次填完最多 16 项。01P 按 ZHA 实际提供的手势显示，通常有单击、双击和长按。留空的手势会跳过，确认后整批保存为一条自动化。

其他设备打开 **推荐场景**，按型号使用感应照明、门窗未关提醒、声光提醒和低电量提醒。

例如，打开门窗传感器的 **推荐场景 → 门窗未关提醒**，把「持续打开」设为 `300` 秒，点 **预览场景 → 保存并启用**。门窗连续打开 5 分钟后，HA 通知中心就会收到提醒。

需要自己选触发条件和动作时，点 **自动化**。要让两台兼容的 Zigbee 设备直接联动，点 **设备绑定**。

[查看全部 5 个蓝图和设备绑定说明](docs/guide.md#推荐场景) · [设置空间学习](docs/guide.md#空间学习) · [设置报警器](docs/guide.md#声光报警器)

## 查看信号或读取 Zigbee 属性

管理员点卡片右上角的 **⋮**，可查看 RSSI、LQI、活动记录和网络拓扑。要读取 SNZB-06P24 的型号，打开 **集群 → 端点 1 → Basic（0x0000，in）→ model（0x0005）→ 读取属性**。无需为这个属性创建实体。

[设备管理与维护](docs/guide.md#设备管理) · [常见问题和回退](docs/guide.md#常见问题) · [开发、测试与来源](docs/development.md)

## English quick start

> **Unofficial integration** · Oniums maintains this project independently under the [Apache 2.0 license](LICENSE) and does not speak for SONOFF. The bundled [device images](custom_components/sonoff_toolkit/www/devices/NOTICE.md) come from Zigbee2MQTT under a separate license. Brand and model names identify compatible devices.

The [device catalog](docs/devices.md) lists 77 SONOFF models and variants plus two additional matches. Toolkit for SONOFF provides dedicated cards for 11 models and native HA entity controls for other devices. It includes five automation blueprints and custom ZHA quirks for the SNZB-06P24 and SNZB-09P.

**Moving from ZHA Quirks Lab** · Starting with v0.7.0, the domain is `sonoff_toolkit`. Back up your configuration, remove the old integration and its files in Marketplace, then restart HA before installing the new integration. Keep ZHA and your paired devices. Re-add manual cards and review automations that reference old blueprints.

1. Set up **ZHA** or **Zigbee2MQTT with HA MQTT discovery** on **Home Assistant 2026.12.2 or later**. [Install from Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=ha-sonoff-toolkit&category=integration), restart if prompted, then [enable the integration](https://my.home-assistant.io/redirect/config_flow_start/?domain=sonoff_toolkit).
2. Refresh your browser and open **Toolkit for SONOFF** in the sidebar. Already paired devices appear automatically. ZHA may briefly reload when applying a quirk for the first time.
3. To use another dashboard, choose **Edit → Add card**. Search for `Toolkit for SONOFF` for the automatic list or `Device entities` for one device. Search by model for a dedicated ZHA card.

If a control is missing, check the device’s enabled entities. For an existing SNZB-09P automation, check whether you need to replace the previous `siren` action with the new alarm `switch`. Install future updates through Marketplace and refresh after restarting.

**Compatibility** · See the [model and test table](#支持哪些设备). SNZT-03P and SNZT-04P may also appear over Matter if HA exposes a matching product name or model. Zigbee2MQTT uses entity cards, including for models with dedicated ZHA cards. Pairing and available features depend on the source integration. Battery, tamper, light and delay controls depend on the entities available. Existing manufacturer/model quirks take precedence, independently for each model.

**Installation issues** · In **Settings → Marketplace → Add from link**, paste `https://github.com/Oniums/ha-sonoff-toolkit`, choose **Integration** and follow GitHub authorization if prompted. The remote catalog preview may lack an icon before installation. After setup, restart HA and hard-refresh the browser if the picker shows only **Manual**. Check the device model, transport and enabled entities before pairing again.

**Daily use** · Identify similar devices by name, area and suffix. Offline devices remain listed. A confirmed departure or deletion hides the card. If the device returns with a new HA ID, select it again on manual cards. Keep people outside the detection area during space learning and wait for the sensor’s result. A countdown alone cannot confirm success.

**Button setup** · Administrators can open **Buttons** on a paired 01M or 01P. Choose a target and action for each gesture. Switch between the four 01M buttons without losing selections. The 01M supports up to 16 assignments. The 01P normally offers single, double and long presses. Only gestures reported by ZHA can be assigned. Choose **Review buttons → Save and enable** to save the filled rows as one automation. Blank rows are skipped. In 0.8.0, open Buttons to edit a recognized Toolkit rule in place or copy blank rows from the same model. Clearing the last assignment offers to delete that rule. **Test** sends a real action after confirmation. Edit custom rules in HA.

**Administrators** · Open **Scenes** for sensor lighting, left-open alerts, siren alerts and low-battery notifications. Review the target before saving. Without an arming helper the siren can sound on every matching transition. If saving is interrupted, check **Settings → Automations & scenes** before retrying. Use **Automation** for custom rules, **Binding** for compatible ZHA pairs, and **⋮** for management. Read back written values. A submitted request does not confirm a device response. Matter devices have no Zigbee tools.

**Management in 0.8.0** · Search by model, area or IEEE and pin favorites in this browser. Open **Automation → Execution traces** to review recent runs. Under **⋮**, **Health** uses ZHA snapshots and Recorder history. **Backup** can transfer supported settings between two devices of the same model and transport. Review the differences and recheck automation references manually. **Firmware** only reads HA update entities and version changes. It never installs firmware.

**Languages** · English and Simplified Chinese, with a Spanish preview for setup and common controls. Untranslated labels fall back to English. The [offline compatibility guide](docs/development.md#compatibility-guide) can be built from the table above.

**Rollback** · Back up HA before an update. For a failed upgrade, restore the pre-update backup, restart and refresh. To uninstall, disable affected automations first, remove the Toolkit entry and its Marketplace files, restart and check entity references. Removing a card does not stop automations or remove imported blueprints.

[Report a problem or contribute / 反馈与贡献](CONTRIBUTING.md) · [Testing and sources / 测试与来源](docs/development.md)
