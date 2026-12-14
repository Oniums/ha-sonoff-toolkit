# ZHA Quirks Lab

A personal Home Assistant Marketplace experiment by Oniums. It includes ZHA device handlers and dashboard cards for the **SNZB-06P24 presence sensor** and **SNZB-09P SenseGuard Indoor Siren**. This repository is independently maintained. ZHA continues to own the device and its entities.

## 安装试用

1. 使用 Home Assistant **2026.12.2 或更新版本**，先配置好 ZHA。首版针对 2026.12.2 的 ZHA 依赖测试。
2. [在 Marketplace 打开 ZHA Quirks Lab](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Oniums&repository=zha-quirks-lab&category=integration)，确认添加自定义仓库，然后安装。也可以从设置 → Marketplace → 通过链接添加，输入本仓库地址并选择 Integration。
3. [启用 ZHA Quirks Lab](https://my.home-assistant.io/redirect/config_flow_start/?domain=zha_quirks_lab)，阅读提示并确认。新设备按 ZHA 的常规流程配对，已有设备请直接打开原来的设备页。
4. 重启后刷新浏览器，打开侧边栏的 **ZHA Quirks Lab**。也可以在设备页检查对应型号的实体。首次对存量设备应用规则时，集成可能重载一次 ZHA，期间同一协调器下的设备会短暂不可用。

每次发布都通过同一个集成更新。安装更新后按 HA 提示重启。仓库通过链接分发。

## 自动显示设备 · v0.4.0

在 Marketplace 更新后，按提示重启 Home Assistant，再刷新浏览器。打开侧边栏 **ZHA Quirks Lab**，每台已启用的 SNZB-06P24 和 SNZB-09P 都有自己的卡片。继续用 ZHA 配对，新设备会自动出现在这里。没有设备时会显示配对提示。

想放进已有仪表盘，可在可编辑的视图里选 **编辑 → 添加卡片**，搜索 **ZHA Quirks Lab**，添加一次 **ZHA Quirks Lab · 自动设备 / Auto devices**。只想放某一台时，仍可按型号搜索单张卡片。自动列表会包含全部支持的设备，和单张卡片放在一起会重复显示。

![一台人体存在传感器和两台报警器，使用模拟设备展示自动化和绑定](docs/devices.png)

- **同型号怎么分辨**　卡片显示自定义名称、区域和 Zigbee IEEE 地址末 6 位。尾号相同会自动加长，鼠标停在标识上可查看完整地址。卡片保存的是 HA 设备 ID，改名或换区域不会切到另一台。
- **删除或退网**　HA 移除设备或 ZHA 确认退网时，自动列表会移除对应卡片。手动添加的卡片会隐藏，编辑时仍可重新选设备。设备重新加入后会回到自动列表。若 HA 分配了新的设备 ID，原来的单张卡片需要重新选一次。
- **断电或失联**　卡片会保留。长按退网但协调器没收到离网通知时，也会保留，直到收到通知或在 HA 删除。临时离线不影响仪表盘布局。

### 在卡片上配置联动

管理员打开卡片底部的 **自动化**，选择触发实体、状态变化、执行实体和动作，核对后点 **预览自动化 → 保存并启用**。规则由 Home Assistant 执行，关闭页面后仍然有效。点相关自动化的名字可进入 HA 编辑器，添加条件、停用或删除规则。删除卡片不会删除已有自动化。

- 用 06P24 开灯，选择人体存在传感器、有人、玄关灯、打开。需要无人时关灯，可再建一条无人时关闭的规则。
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
3. 首页显示报警状态、电量、供电方式和防拆状态。点击「启动报警」后需再次确认，正在报警时点「停止报警」即可停止。
4. 展开「报警设置」可以分别开启声光、选择设备支持的音色和音量。填写时长后点击「应用」。

卡片直接使用 ZHA 实体，跟随设备和实体改名。缺失的状态显示为「—」，对应控件在实体禁用或不可用时无法操作。可以在「设置 → 设备与服务 → 实体」中筛选这台设备并启用所需实体。卡片随集成自动加载，无需另加仪表盘资源。

## SNZB-09P

The quirk maps the alarm switch to the device's FC11 start and stop commands. It exposes sound, light, volume, duration, external power and tamper status. Devices with firmware below 1.1.9 or an unknown version get 10 base sound presets. Firmware 1.1.9 and later gets five additional chimes.

The quirk suppresses the default IAS WD and IAS Zone entities on endpoint 1. Automations calling the old siren entity may need to target the new switch and use switch actions. Preserve any existing automation configuration before changing its target.

An already registered model-specific SNZB-09P handler takes precedence at lab setup. If you previously installed a local copy of this quirk, check its source before comparing results. To roll back, remove the lab integration and its Marketplace files, then restart Home Assistant to restore devices using the remaining ZHA rules.

## 新卡片的结构约束

- 在 `www/dashboard.js` 导入型号模块，用 `shared.js` 的 `register` 注册唯一型号、卡片类型和显示文案。注册后，单卡选择器、侧边栏和自动设备卡共用同一套型号匹配规则。
- 继承 `DeviceCard`，提供静态 `layout` 中的设备插图 `art`、状态读数 `metrics`、型号操作区 `body` 和局部样式 `css`。公共模板固定显示型号与名称、区域与唯一标识、状态、读数、操作区、自动化和设备绑定。设备名称和实体值通过 `textContent` 填入。
- 在 `renderDevice(active)` 中更新控件。实体必须属于选定的 `device_id`，不得按名称或位置猜测。预览、失联、设备移除及操作中断时禁止发出新指令，断开连接时取消倒计时并清理监听。
- 在 `tests/devices-card.cjs` 中加入相应的模拟设备，检查结构、同型号区分、退网恢复和命令目标。型号特有操作另写浏览器测试。

## Verification and provenance

The automated tests exercise device matching, firmware-dependent presets, alarm commands and reports, battery behavior, registration ownership and the decision to reload ZHA. Marketplace installation on a live HA system, entity migration and radio behavior of this package still need hardware testing.

The SNZB-06P24 handler and tests adapt [zigpy/zha-device-handlers PR 4907](https://github.com/zigpy/zha-device-handlers/pull/4907) at [8a32f52](https://github.com/Oniums/zha-device-handlers/commit/8a32f52c39d11fb9085051da4ea0484387baa002). The lab correlates start and result frames to the current session, exposes zone reports separately from enable switches and bundles a dashboard card. The tests exercise the ZHA entities with simulated Zigbee traffic and the cards in Chromium with a simulated Home Assistant registry.

The SNZB-09P handler and device tests come from [zigpy/zha-device-handlers PR 5136](https://github.com/zigpy/zha-device-handlers/pull/5136), commit [957545d](https://github.com/Oniums/zha-device-handlers/commit/957545d5c31c8b7604839555260addc3eeed4cec). The packaging adaptation builds the entries in an isolated registry so enabling and disabling the integration controls their lifetime. The original project and this distribution use the [Apache License 2.0](LICENSE).

Run the tests in a virtual environment with Python 3.12 or later:

```sh
python -m pip install -r requirements-test.txt
python -m pytest -q
```


To exercise both cards, use Node.js 22 with Playwright Core and Chrome installed. Set `CHROME_BIN` to the Chrome executable if it is outside the standard installation path.

```sh
node --test tests/*-card.cjs
```
