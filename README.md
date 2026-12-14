# ZHA Quirks Lab

A personal Home Assistant Marketplace experiment by Oniums. It bundles **11 device cards**, **5 automation blueprints**, and custom ZHA handlers for **SNZB-06P24** and **SNZB-09P**. The cards use the devices, entities and triggers already available in Home Assistant. This project is independently maintained.

## 安装试用

1. 使用 Home Assistant **2026.12.2 或更新版本**，先配置好 ZHA。首版针对 2026.12.2 的 ZHA 依赖测试。
2. [在 Marketplace 打开 ZHA Quirks Lab](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=zha-quirks-lab&category=integration)，确认添加自定义仓库，然后安装。也可以从设置 → Marketplace → 通过链接添加，输入本仓库地址并选择 Integration。
3. [启用 ZHA Quirks Lab](https://my.home-assistant.io/redirect/config_flow_start/?domain=zha_quirks_lab)，阅读提示并确认。新设备按 ZHA 的常规流程配对，已有设备请直接打开原来的设备页。
4. 重启后刷新浏览器，打开侧边栏的 **ZHA Quirks Lab**。也可以在设备页检查对应型号的实体。首次对存量设备应用规则时，集成可能重载一次 ZHA，期间同一协调器下的设备会短暂不可用。

每次发布都通过同一个集成更新。安装更新后按 HA 提示重启。仓库通过链接分发。

## 自动显示设备

在 Marketplace 更新后，按提示重启 Home Assistant，再刷新浏览器。打开侧边栏 **ZHA Quirks Lab**，支持的设备会自动显示，每台设备一张卡片。已经配对的设备无需重新添加。

| 设备 | 型号 | 卡片上可以查看或设置的内容 |
| --- | --- | --- |
| 无线按键 | SNZB-01P、SNZB-01M | 最近一次按键事件、时间、按键联动 |
| 人体移动传感器 | SNZB-03P、SNZB-03PR2、SNZT-03P | 移动状态、变化时间、光照、无人延时 |
| 门窗传感器 | SNZB-04P、SNZB-04PR2、SNZT-04P | 开关状态、变化时间、防拆状态 |
| 人体存在传感器 | SNZB-06P | 有人或无人、光照、无人延时 |
| 人体存在传感器 | SNZB-06P24 | 检测区间、照度、灵敏度和空间学习 |
| 室内报警器 | SNZB-09P | 报警开关、音色、音量、时长和声光设置 |

所有卡片的第一项都是**固件**，图标和格式一致。优先显示 Home Assistant 登记的版本。如果没有记录，就从这台设备的固件更新实体中读取已安装版本。两处都取不到时显示「—」。电量、供电、照度或明暗、防拆等信息按设备能力和已启用的实体显示。

只有 06P24 和 09P 随集成提供专用 Quirk。其他 9 款卡片直接使用 HA 已有的实体和触发器。06P 和 06P24 有各自的卡片。

通过 ZHA 配对的设备按型号识别。SNZT-03P 和 SNZT-04P 也支持识别通过 Matter 接入的设备，前提是 HA 返回匹配的型号或产品名。卡片标注接入方式，Matter 卡片不显示 Zigbee 绑定入口。当前实验集成本身仍依赖 ZHA。

侧边栏和「自动设备」卡片会根据可用宽度排列设备。宽屏可以并排显示四台或更多设备。窗口变窄时，下一张卡片接在较短的卡片下面。展开报警设置或进入空间学习时，列表会随内容重新排布。

![四台模拟设备在宽屏上并排显示](docs/layout-wide.png)

![同样四台设备在三列布局中，01M 接在 01P 下方](docs/layout.png)

其他示例有[手机单列](docs/layout-mobile.png)、[全部 11 款设备](docs/models.png)和[英文界面](docs/models-en.png)，均使用模拟数据。

想放进已有仪表盘，可在可编辑的视图里选 **编辑 → 添加卡片**，搜索 **ZHA Quirks Lab**，添加一次 **ZHA Quirks Lab · 自动设备 / Auto devices**。只想放某一台时，仍可按型号搜索单张卡片。自动列表会包含全部支持的设备，和单张卡片放在一起会重复显示。

- **同型号怎么分辨**　卡片显示自定义名称、区域和标识。ZHA 使用 Zigbee IEEE 地址末 6 位，Matter 使用 HA 设备 ID 末 6 位。尾号相同会自动加长，鼠标停在标识上可查看完整地址。卡片保存的是 HA 设备 ID，改名或换区域不会切到另一台。
- **删除或退网**　HA 移除设备或 ZHA 确认退网时，自动列表会移除对应卡片。手动添加的卡片会隐藏，编辑时仍可重新选设备。设备重新加入后会回到自动列表。若 HA 分配了新的设备 ID，原来的单张卡片需要重新选一次。
- **断电或失联**　卡片会保留。长按退网但协调器没收到离网通知时，也会保留，直到收到通知或在 HA 删除。临时离线不影响仪表盘布局。

## 在卡片里管理设备 · v0.6.0

管理员点击卡片右上角的 **⋮** 即可打开「设备管理」。侧边栏、自动设备卡和手动添加的单卡都用同一个入口。日常控制、空间学习、推荐场景、自动化和设备绑定仍在原位置。预览卡片和非管理员没有管理入口。

![右上角的设备管理入口，使用模拟设备](docs/entry.png)

**读取 Basic 里的型号**　 打开 06P24 的 **⋮ → 集群**，选中端点 1 的 **Basic · 0x0000 · in**，在属性中选择 **model · 0x0005**，点 **读取属性**。也可以搜索属性名、十进制 ID 或十六进制 ID，例如 `alarm_mask`、`19` 或 `0x0013`。读取不要求先创建 HA 实体。休眠设备请先唤醒。

![在卡片内读取 Basic 属性，使用模拟设备](docs/clusters.png)

| 页面 | 能做什么 |
| --- | --- |
| 概览 | 查看型号、固件、供电、IEEE、NWK、RSSI、LQI、上次通信时间、实体及禁用状态。展开「设备签名与 Quirk」可查看 ZHA 的识别结果。 |
| 活动 | 按设备查询最近 1、24 或 72 小时的 HA 活动。需要 HA 有相应的活动记录。 |
| 网络 | 查看协调器、路由器和终端的拓扑图。点节点或选择设备，查看它的邻居、信号和路由表。切换节点只改变浏览视角，写属性、发命令和删除仍针对打开面板的那台设备。 |
| 集群 | 选择端点、集群和方向，查询或写入属性，可选制造商代码。切换到「命令」后选择命令并按提示填写参数。 |
| 维护 | 重新配置 ZHA 设备、通过路由器允许新设备加入 60 秒、下载本设备的 HA 诊断文件或删除设备。 |

![设备管理概览，使用模拟设备](docs/overview.png)
![ZHA 网络拓扑和节点选择，使用模拟数据](docs/network.png)

![设备维护入口，使用模拟设备](docs/maintenance.png)

### 使用前需要了解的几点

- **读写范围**　卡片按 ZHA 已知的集群、属性和命令生成列表。设备可能没有实现其中某项，属性也可能只读。读取会直接请求设备。写入后请再次读取，核对实际值。命令可能立即改变设备状态。
- **信号与网络**　RSSI、LQI 和拓扑来自 ZHA 最近的记录。「刷新」只重新获取记录，不发起全网扫描。连线表示邻居表中的关系，不能用来判断某次通信的实际路径。设备没有上报的数据会显示为「—」或空列表。
- **维护与删除**　写入、发送命令、重新配置及允许加入前会显示设备和参数。删除和重置类命令还要输入设备标识。请检查关联自动化，删除后可能需要重新配对。关闭面板不会取消已经发出的操作。诊断文件只下载到本机，分享前请检查内容。
- **Matter 设备**　通过 Matter 接入的 SNZT-03P 和 SNZT-04P 提供概览、活动和维护。可用操作取决于 HA 对该设备的支持，桥接子设备不提供删除入口。Zigbee 集群、网络和绑定仅出现在 ZHA 设备上。

## 在卡片上使用自动化蓝图

以玄关灯为例，管理员打开 03P 的 **推荐场景 → 感应照明**，选择玄关灯，填入关灯延时，点击 **预览场景**。核对设备尾号、实体和参数后，点 **保存并启用**。想在走廊复用同一套逻辑，打开另一张卡片，换一盏灯和延时时间即可。

| 推荐场景 | 怎么用 |
| --- | --- |
| 按键场景 | 在 01P 或 01M 上选择 ZHA 实际提供的按键和手势，控制灯、开关、风扇，或启动场景、脚本。每种手势可以单独保存。 |
| 感应照明 | 检测到移动、有人或开门时开灯。持续无人或关门满设定时间后关灯，中途再次触发会重新计时。灯原本已开时跳过。可选一个以 lx 为单位的照度传感器和阈值。 |
| 门窗未关提醒 | 门窗连续打开达到设定时间后，向 HA 通知中心发送提醒。 |
| 声光提醒 | 用门窗或人体传感器触发 09P，可选一个布防助手。**未选助手时，每次从关闭变为开启都会启动报警器。** 音量和时长沿用设备设置。 |
| 低电量提醒 | 电量从阈值以上降到阈值以下时，向 HA 通知中心发送提醒。仅在有电量实体时提供。 |

![按键场景、门窗未关提醒和感应照明的参数示例，使用模拟数据](docs/scenes.png)

五个[蓝图文件](custom_components/zha_quirks_lab/www/blueprints)随集成一起安装。第一次确认保存某个场景时，卡片将对应蓝图导入 HA，再创建一条引用它的自动化。之后可在 **设置 → 自动化与场景 → 蓝图** 中复用。卡片不会覆盖同路径的现有文件。导入成功后如果创建规则失败，蓝图仍会保留，可排查原因后重试。

- **预览不会创建规则。** 每次确认都会新建一条自动化。要修改已有规则，打开「自动化」里的关联项，或到 HA 自动化列表编辑。删除卡片不会停用已保存的规则。
- 只有明暗状态的传感器无法提供数值照度，可选择另一台照度传感器，或保留「不限制」。设备自身的无人延时与蓝图里的关灯延时会叠加。
- 如果没有可选动作或实体，先检查 HA 设备页、ZHA 按键触发器和实体启用状态。门窗与低电量提醒使用 HA 通知中心，手机推送需要另行配置。

### 手动配置自动化和绑定

在传感器或报警器卡片上，管理员打开底部的 **自动化**，选择触发实体、状态变化、执行实体和动作，核对后点 **预览自动化 → 保存并启用**。规则由 Home Assistant 执行，关闭页面后仍然有效。点相关自动化的名字可进入 HA 编辑器，添加条件、停用或删除规则。删除卡片不会删除已有自动化。

- 用 06P24 开灯，选择人体存在传感器、有人、玄关灯、打开。需要无人时延时关灯，也可以直接使用「感应照明」蓝图。
- 用门磁触发 09P，在目标报警器卡片选择门磁、打开、这台报警器、打开。**规则生效后，下一次开门会启动报警器。** 需要限定布防时间等条件时，请先在 HA 自动化编辑器里完整配置规则。
- 快捷表单支持二值传感器的开关变化，以及灯、开关、风扇的开关动作。规则要求状态从关变开或从开变关，避免把设备从不可用恢复当成触发。

选择 **设备绑定** 可以配置 Zigbee 设备之间的直接控制。默认从当前设备查询，也可以改选其他 ZHA 控制设备。选择被控设备，再点 **绑定** 或 **解绑** 并确认。列表只显示 ZHA 判断兼容的目标，排除协调器和设备自身。该列表无法反映现有绑定关系。收到请求回执后请实际操作控制设备验证。没有兼容目标时，可以通过自动化联动，例如让 06P24 的有人状态触发 09P。

## SNZB-06P24 空间学习卡片

从 v0.2.0 升级时，在 Marketplace 将 ZHA Quirks Lab 更新至 **v0.3.0 或更新版本**，按提示重启 HA，再刷新浏览器。打开可编辑的仪表盘，选择 **编辑 → 添加卡片**，搜索 **SNZB-06P24**。选择 **SNZB-06P24 · Spatial Learning**，选中这台传感器并保存。只有一台时会自动选中。卡片跟随 HA 界面语言显示中文或英文。

![SNZB-06P24 日常设置与学习过程，使用模拟数据](docs/snzb06p24.png)

### 设置检测范围

顶部显示当前有人或无人、照度和固件版本。点按一个色块即可切换该区间的检测开关，蓝色表示启用，斜纹表示关闭。第一段覆盖 0–1 米，之后每段 0.5 米，最远到 4 米。比如只想屏蔽 3.5–4 米的区域，点最右边一格，确认它变成斜纹即可。

在「检测设置」中点加减号或直接输入数值，点这一行的「应用」才会写入设备。

| 设置 | 卡片可调范围 |
| --- | --- |
| 无人延时 | 15–43199 秒 |
| 灵敏度微调 | −6 到 +6 |
| 照度偏移 | −1000 到 +1000 lx |

### 让传感器学习房间里的干扰

1. 保持可能导致误报的风扇、空调等电器运行，点击「准备学习」。
2. 点击「开始学习」，在 **5 秒**内离开感应范围。倒计时期间可以取消，此时还没有发送指令。请保持页面打开，直到显示等待设备响应。
3. 学习期间保持房间无人。设备返回预计时长后，卡片显示剩余时间和进度，绿色区间表示传感器上报了活动。此时区间开关暂时锁定。没有分区数据时显示「暂无区间数据」。
4. 收到当前这轮的结束通知后，卡片显示「空间学习已结束」。设备的结束通知无法证明干扰已消除，请在电器运行时观察空房状态，再走入和离开感应区，确认检测效果。预计时间归零时仍需等待通知，超时或失败会单独提示。

### 找不到卡片或部分控件不可用

- 先确认实验集成已启用，并在重启后强制刷新仪表盘。卡片会随集成加载，无需手动添加 JavaScript 资源。
- 在 **设置 → 设备与服务 → 实体** 筛选这台设备，检查所需实体是否启用。请使用通过 ZHA 接入的 SNZB-06P24。SNZB-06P 是另一款产品。
- 如果 ZHA 已有该型号的独立适配，实验集成会保留它。现有适配缺少学习按钮、状态或分区上报时，相应功能会受限。09P 和 06P24 各自独立判断。

## 09P 仪表盘控制卡

已安装实验集成的用户，在 Marketplace 更新到 **v0.2.0 或更新版本**，按 HA 提示重启并刷新浏览器。首次安装的用户先完成上面的「启用 ZHA Quirks Lab」。

1. 打开可编辑的仪表盘，进入 **编辑 → 添加卡片**，搜索 **SNZB-09P**。
2. 选择 **SNZB-09P · Siren**，在设备列表里选择报警器并保存。只有一台时会预选，配对多台时按区域和地址尾号区分。
3. 首页显示报警状态、固件、电量、供电方式和防拆状态。点击「启动报警」后需再次确认，正在报警时点「停止报警」即可停止。
4. 展开「报警设置」可以分别开启声光、选择设备支持的音色和音量。填写时长后点击「应用」。

卡片直接使用 ZHA 实体，跟随设备和实体改名。缺失的状态显示为「—」，对应控件在实体禁用或不可用时无法操作。可以在「设置 → 设备与服务 → 实体」中筛选这台设备并启用所需实体。卡片随集成自动加载，无需另加仪表盘资源。

## SNZB-09P

The quirk maps the alarm switch to the device's FC11 start and stop commands. It exposes sound, light, volume, duration, external power and tamper status. Devices with firmware below 1.1.9 or an unknown version get 10 base sound presets. Firmware 1.1.9 and later gets five additional chimes.

The quirk suppresses the default IAS WD and IAS Zone entities on endpoint 1. Automations calling the old siren entity may need to target the new switch and use switch actions. Preserve any existing automation configuration before changing its target.

An already registered model-specific SNZB-09P handler takes precedence at lab setup. If you previously installed a local copy of this quirk, check its source before comparing results. To roll back, remove the lab integration and its Marketplace files, then restart Home Assistant to restore devices using the remaining ZHA rules.

## 新卡片的结构约束

- 在 `www/dashboard.js` 导入型号模块，用 `shared.js` 的 `register` 注册唯一型号、卡片类型和显示文案。注册后，单卡选择器、侧边栏和自动设备卡共用同一套型号匹配规则。
- 继承 `DeviceCard`。静态 `layout` 提供设备插图 `art`、型号操作区 `body` 和局部样式 `css`。公共模板负责卡头、区域、唯一标识、状态、读数、管理入口和底部工具。型号样式只作用于本型号的操作区。设备名称和实体值通过 `textContent` 填入。
- `www/readings.js` 统一管理固件、电量、供电、光照和防拆的顺序、图标、中英文标签、单位与缺失值。固件始终保留。十六进制版本按 `0x00001004` 格式显示，保留原有的点分版本和厂商版本字符串。只使用同一设备、同一接入平台的已启用实体。缺少实体时仍需保留的读数通过 `layout.readings` 声明。禁止使用旧的 `layout.metrics` 自行拼接读数。
- 人体存在状态通过 `setPresence` 统一显示。只有用户打开管理入口后才查询设备。推荐场景按型号提供，绑定入口按接入方式显示。
- 在 `renderDevice(active)` 中更新控件。实体必须属于选定的 `device_id`，不得按名称或位置猜测。预览、失联、设备移除及操作中断时禁止发出新指令，断开连接时取消倒计时并清理监听。
- 在 `tests/layout-card.cjs` 增加型号示例，检查中英文、单列和多列、展开后的高度变化、长名称和固件缺失。用 `tests/devices-card.cjs` 或 `tests/scenes-card.cjs` 检查同型号区分、退网恢复和命令目标。型号特有操作另写浏览器测试。

## Verification and provenance

The automated tests exercise device matching, firmware-dependent presets, alarm commands and reports, battery behavior, registration ownership and the decision to reload ZHA. Marketplace installation on a live HA system, entity migration and radio behavior of this package still need hardware testing.

The SNZB-06P24 handler and tests adapt [zigpy/zha-device-handlers PR 4907](https://github.com/zigpy/zha-device-handlers/pull/4907) at [8a32f52](https://github.com/Oniums/zha-device-handlers/commit/8a32f52c39d11fb9085051da4ea0484387baa002). The lab correlates start and result frames to the current session, exposes zone reports separately from enable switches and bundles a dashboard card. The tests exercise the ZHA entities with simulated Zigbee traffic and the cards in Chromium with a simulated Home Assistant registry.

The SNZB-09P handler and device tests come from [zigpy/zha-device-handlers PR 5136](https://github.com/zigpy/zha-device-handlers/pull/5136), commit [957545d](https://github.com/Oniums/zha-device-handlers/commit/957545d5c31c8b7604839555260addc3eeed4cec). The packaging adaptation builds the entries in an isolated registry so enabling and disabling the integration controls their lifetime. The original project and this distribution use the [Apache License 2.0](LICENSE).

Run the tests in a virtual environment with Python 3.12 or later:

```sh
python -m pip install -r requirements-test.txt
python -m pytest -q
```

To exercise all dashboard cards, use Node.js 22 with Playwright Core and Chrome installed. Set `CHROME_BIN` to the Chrome executable if it is outside the standard installation path.

```sh
node --test tests/*-card.cjs
```

For a separate offline check, use Python 3.14 and the HA Core 2026.12.2 dependencies in a clean virtual environment. This loads each template through HA, simulates the ZHA button registry and runs the light actions with in-memory states and services.

```sh
python -m pip install -r requirements-test.txt homeassistant==2026.12.2 aiousbwatcher==1.1.2 serialx==1.15.1 aiohasupervisor==0.11.0 universal-silabs-flasher==1.3.0 ha-silabs-firmware-client==0.4.0 pygbl==1.2.0
python tests/validate_blueprints.py
python tests/validate_management.py
```
