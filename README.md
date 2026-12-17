# Toolkit for SONOFF

> **非官方集成** · 本项目由 Oniums 独立维护，采用 [Apache 2.0](LICENSE) 许可证开源。维护者不代表 SONOFF，文中的品牌和型号仅用于说明设备兼容性。

[在 Marketplace 安装](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=ha-sonoff-toolkit&category=integration) · [启用集成](https://my.home-assistant.io/redirect/config_flow_start/?domain=sonoff_toolkit) · [使用指南](docs/guide.md) · [English](#english-quick-start)

在 Home Assistant 里配对设备后，**Toolkit for SONOFF** 会在侧栏自动显示设备卡片。点选色块就能调整检测区间，展开报警设置就能选音色、调音量。

目前支持 **11 款 SONOFF 设备**，提供 **5 个自动化蓝图**。

<p align="center">
  <img src="docs/snzb06p24-controls.png" alt="SNZB-06P24 的七段检测区间、灵敏度和空间学习入口" width="320" align="top">
  <img src="docs/snzb09p-controls.png" alt="SNZB-09P 的音色、音量、报警时长和声光开关" width="320" align="top">
</p>

*实机截图隐藏了设备标识和实时状态。使用时，卡片还会显示设备尾号、固件和可用读数。*

## 首次安装

请先在 **Home Assistant 2026.12.2 或更新版本** 中配置 **Zigbee Home Automation（ZHA）**。

1. [打开 Marketplace 安装页](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=ha-sonoff-toolkit&category=integration)，确认仓库和社区集成提示，点击 **安装**。
2. 按提示重启 HA，再[启用 Toolkit for SONOFF](https://my.home-assistant.io/redirect/config_flow_start/?domain=sonoff_toolkit)。首次应用适配脚本时，ZHA 可能重载，同一协调器下的设备会短暂不可用。
3. 刷新浏览器，打开侧栏的 **Toolkit for SONOFF**。已配对的设备无需重新添加，也不用复制文件、修改 YAML 或手动添加 JavaScript 资源。

如果安装链接打不开，在 **设置 → Marketplace → 从链接添加** 粘贴 `https://github.com/Oniums/ha-sonoff-toolkit`，类型选 **集成（Integration）**。如出现 **Connect GitHub**，按页面提示授权。

**从 ZHA Quirks Lab 切换**　v0.7.0 起，集成标识改为 `sonoff_toolkit`。请先按[切换步骤](docs/guide.md#从旧版切换)移除旧集成，再安装新版。保留 ZHA 和已配对的设备。

**后续更新**　在 Marketplace 安装新版集成，按提示重启 HA 并刷新浏览器。仅修改 GitHub 上的脚本不会改变已安装的版本。

## 支持哪些设备

| 型号 | 在卡片上可以做什么 |
| --- | --- |
| SNZB-01P、SNZB-01M | 查看最近一次按键动作和时间，为不同按键和手势设置联动。 |
| SNZB-03P、SNZB-03PR2、SNZT-03P | 查看移动状态和变化时间，按设备能力查看光照、调整无人延时。 |
| SNZB-04P、SNZB-04PR2、SNZT-04P | 查看门窗开合、变化时间和防拆状态，设置未关提醒。 |
| SNZB-06P | 查看有人或无人、光照状态，调整无人延时。 |
| SNZB-06P24 | 设置七段检测区间、无人延时、灵敏度和照度偏移，启动空间学习。 |
| SNZB-09P | 启停报警，选择音色、音量和时长，分别控制报警声和报警灯。 |

只有 **SNZB-06P24** 和 **SNZB-09P** 随集成提供专用 Quirk。其他卡片使用 HA 已有的实体和触发器，可用控件取决于设备和实体的启用状态。SNZT-03P、SNZT-04P 也能识别部分通过 Matter 接入的设备，[查看识别条件](docs/guide.md#接入方式)。

## 把卡片放到自己的仪表盘

打开可编辑的仪表盘，选择 **编辑 → 添加卡片 → 按卡片**。

- **全部设备**　搜索 `Toolkit for SONOFF`，添加 **Toolkit for SONOFF · 自动设备 / Auto devices**。以后新配对的支持型号也会自动出现。
- **只放一台**　搜索完整型号，例如 `SNZB-09P`，按名称、区域和地址尾号选中设备，再点 **保存**。有多台同型号设备时，每台可以单独放置。

搜索结果只有「手动」时，先确认集成已启用，再强制刷新浏览器。设备已出现但控件不可用时，先到 **设置 → 设备与服务 → 实体** 检查对应实体是否已启用。

## 从卡片设置联动

管理员打开卡片底部的 **推荐场景**，就能使用按键场景、感应照明、门窗未关提醒、声光提醒和低电量提醒。每张卡片只显示适用的场景。

例如，打开门窗传感器的 **推荐场景 → 门窗未关提醒**，把「持续打开」设为 `300` 秒，点 **预览场景 → 保存并启用**。门窗连续打开 5 分钟后，HA 通知中心就会收到提醒。

需要自己选触发条件和动作时，点 **自动化**。要让两台兼容的 Zigbee 设备直接联动，点 **设备绑定**。

[查看全部 5 个蓝图和设备绑定说明](docs/guide.md#推荐场景) · [设置空间学习](docs/guide.md#空间学习) · [设置报警器](docs/guide.md#声光报警器)

## 查看信号或读取 Zigbee 属性

管理员点卡片右上角的 **⋮**，可查看 RSSI、LQI、活动记录和网络拓扑。要读取 SNZB-06P24 的型号，打开 **集群 → 端点 1 → Basic（0x0000，in）→ model（0x0005）→ 读取属性**。无需为这个属性创建实体。

[设备管理与维护](docs/guide.md#设备管理) · [常见问题和回退](docs/guide.md#常见问题) · [开发、测试与来源](docs/development.md)

## English quick start

> **Unofficial integration** · Oniums maintains this project independently under the [Apache 2.0 license](LICENSE) and does not speak for SONOFF. Brand and model names identify compatible devices.

Toolkit for SONOFF supports 11 SONOFF device models in Home Assistant. It includes five automation blueprints and custom ZHA quirks for the SNZB-06P24 and SNZB-09P.

**Moving from ZHA Quirks Lab** · Starting with v0.7.0, the domain is `sonoff_toolkit`. Back up your configuration, remove the old integration and its files in Marketplace, then restart HA before installing the new integration. Keep ZHA and your paired devices. Re-add manual cards and review automations that reference old blueprints.

1. Set up **ZHA** on **Home Assistant 2026.12.2 or later**. [Install from Marketplace](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=ha-sonoff-toolkit&category=integration), restart if prompted, then [enable the integration](https://my.home-assistant.io/redirect/config_flow_start/?domain=sonoff_toolkit).
2. Refresh your browser and open **Toolkit for SONOFF** in the sidebar. Already paired devices appear automatically. ZHA may briefly reload when applying a quirk for the first time.
3. To use another dashboard, choose **Edit → Add card**. Search for `Toolkit for SONOFF` for the automatic list or a model such as `SNZB-06P24` for a single device.

If a control is missing, check the device’s enabled entities. For an existing SNZB-09P automation, check whether you need to replace the previous `siren` action with the new alarm `switch`. Install future updates through Marketplace and refresh after restarting.
