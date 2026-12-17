# Toolkit for SONOFF 开发与验证

[返回首页](../README.md) · [使用指南](guide.md) · [卡片源码](../custom_components/sonoff_toolkit/www) · [设备适配](../custom_components/sonoff_toolkit/quirks)

## 集成图标

将[工具箱矢量图](toolkit.svg)按 256 × 256 和 512 × 512 像素导出为透明 PNG，分别保存到 [brand/](../custom_components/sonoff_toolkit/brand/) 下的 `icon.png` 和 `icon@2x.png`。Home Assistant 会从已安装的集成中读取图标。安装前的预览依赖 [Marketplace 图标索引](https://github.com/home-assistant/brands#marketplace-icons)。

## 新卡片的结构约束

下文的 `www/` 指 [`custom_components/sonoff_toolkit/www/`](../custom_components/sonoff_toolkit/www)。

- 在 `www/dashboard.js` 导入型号模块，用 `shared.js` 的 `register` 注册唯一型号、卡片类型和显示文案。注册后，单卡选择器、侧边栏和自动设备卡共用同一套型号匹配规则。
- 继承 `DeviceCard`。静态 `layout` 提供设备插图 `art`、型号操作区 `body` 和局部样式 `css`。公共模板负责卡头、区域、唯一标识、状态、读数、管理入口和底部工具。型号样式只作用于本型号的操作区。设备名称和实体值通过 `textContent` 填入。
- `www/readings.js` 统一管理固件、电量、供电、光照和防拆的顺序、图标、中英文标签、单位与缺失值。固件始终保留。十六进制版本按 `0x00001004` 格式显示，保留原有的点分版本和厂商版本字符串。只使用同一设备、同一接入平台的已启用实体。缺少实体时仍需保留的读数通过 `layout.readings` 声明。禁止使用旧的 `layout.metrics` 自行拼接读数。
- 人体存在状态通过 `setPresence` 统一显示。只有用户打开管理入口后才查询设备。推荐场景按型号提供，绑定入口按接入方式显示。
- 在 `renderDevice(active)` 中更新控件。实体必须属于选定的 `device_id`，不得按名称或位置猜测。预览、失联、设备移除及操作中断时禁止发出新指令，断开连接时取消倒计时并清理监听。
- 在 `tests/layout-card.cjs` 增加型号示例，检查中英文、单列和多列、展开后的高度变化、长名称和固件缺失。用 `tests/devices-card.cjs` 或 `tests/scenes-card.cjs` 检查同型号区分、退网恢复和命令目标。型号特有操作另写浏览器测试。

## Verification and provenance

The automated tests exercise device matching, firmware-dependent presets, alarm commands and reports, battery behavior, registration ownership and the decision to reload ZHA. The README and user guide show controls from v0.6.1 connected to real Home Assistant entities. The screenshots omit device identifiers and household state. Verify commands, automation execution, entity migration and radio behavior separately on the intended hardware.

The SNZB-06P24 handler and tests adapt [zigpy/zha-device-handlers PR 4907](https://github.com/zigpy/zha-device-handlers/pull/4907) at [8a32f52](https://github.com/Oniums/zha-device-handlers/commit/8a32f52c39d11fb9085051da4ea0484387baa002). The toolkit correlates start and result frames to the current session, exposes zone reports separately from enable switches and bundles a dashboard card. The tests exercise the ZHA entities with simulated Zigbee traffic and the cards in Chromium with a simulated Home Assistant registry.

The SNZB-09P handler and device tests come from [zigpy/zha-device-handlers PR 5136](https://github.com/zigpy/zha-device-handlers/pull/5136), commit [957545d](https://github.com/Oniums/zha-device-handlers/commit/957545d5c31c8b7604839555260addc3eeed4cec). The packaging adaptation builds the entries in an isolated registry so enabling and disabling the integration controls their lifetime. The original project and this distribution use the [Apache License 2.0](../LICENSE).

## Running the tests

Run these commands from the repository root in a Python 3.12 or newer virtual environment.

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

## 界面回归参考

以下图片来自模拟环境，用于比较布局和语言切换。首页和使用指南使用实机界面。

- [宽屏](layout-wide.png) · [三列](layout.png) · [手机](layout-mobile.png) · [中文全型号](models.png) · [英文全型号](models-en.png)
- [管理入口](entry.png) · [概览](overview.png) · [集群](clusters.png) · [网络](network.png) · [维护](maintenance.png)
- [推荐场景](scenes.png) · [空间学习](snzb06p24.png)
