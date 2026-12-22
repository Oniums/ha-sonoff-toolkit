# Toolkit for SONOFF 开发与验证

[中文首页](../readme-zh.md) · [English](../README.md) · [使用指南](guide.md) · [卡片源码](../custom_components/sonoff_toolkit/www) · [设备适配](../custom_components/sonoff_toolkit/quirks)

## 集成图标

将[工具箱矢量图](toolkit.svg)按 256 × 256 和 512 × 512 像素导出为透明 PNG，分别保存到 [brand/](../custom_components/sonoff_toolkit/brand/) 下的 `icon.png` 和 `icon@2x.png`。Home Assistant 会从已安装的集成中读取图标。安装前的预览依赖 [Marketplace 图标索引](https://github.com/home-assistant/brands#marketplace-icons)。

## 新卡片的结构约束

下文的 `www/` 指 [`custom_components/sonoff_toolkit/www/`](../custom_components/sonoff_toolkit/www)。

- 优先在 [型号目录](../custom_components/sonoff_toolkit/www/catalog.js) 增加有上游依据的型号及别名，更新[设备清单](devices.md)、图片和校验文件。`entity-card.js` 只使用同设备、同平台实体。厂商专属功能需要单独的测试证据。
- 为专用卡更新 `dedicated`，在 `www/dashboard.js` 导入型号模块，用 `shared.js` 的 `register` 注册唯一型号、卡片类型和显示文案。注册后，单卡选择器、侧边栏和自动设备卡共用同一套型号匹配规则。
- 继承 `DeviceCard`。静态 `layout` 提供设备插图 `art`、型号操作区 `body` 和局部样式 `css`。公共模板负责卡头、区域、唯一标识、状态、读数、管理入口和底部工具。型号样式只作用于本型号的操作区。设备名称和实体值通过 `textContent` 填入。
- 卡头的 `.device-meta` 将设备标识和收藏按钮排在同一行。房间名过长时允许文字换行，星标保持在文字右侧。检查收藏前后的卡头高度，并确认手动添加的单卡没有预留星标位置。
- `www/readings.js` 统一管理固件、电量、供电、光照和防拆的顺序、图标、中英文标签、单位与缺失值。固件始终保留。十六进制版本按 `0x00001004` 格式显示，保留原有的点分版本和厂商版本字符串。只使用同一设备、同一接入平台的已启用实体。缺少实体时仍需保留的读数通过 `layout.readings` 声明。禁止使用旧的 `layout.metrics` 自行拼接读数。
- 人体存在状态通过 `setPresence` 统一显示。只有用户打开管理入口后才查询设备。推荐场景按型号提供，绑定入口按接入方式显示。
- 在 `renderDevice(active)` 中更新控件。实体必须属于选定的 `device_id`，不得按名称或位置猜测。预览、失联、设备移除及操作中断时禁止发出新指令，断开连接时取消倒计时并清理监听。
- 在 `tests/layout-card.cjs` 增加型号示例，检查中英文、单列和多列、展开后的高度变化、长名称和固件缺失。用 `tests/devices-card.cjs` 或 `tests/scenes-card.cjs` 检查同型号区分、退网恢复和命令目标。型号特有操作另写浏览器测试。

## 跨品牌设备

1. [identity.js](../custom_components/sonoff_toolkit/www/identity.js) 分开判断来源和目录匹配。只有 `catalogId` 命中才可使用目录图片、专用场景和型号逻辑。Zigbee2MQTT 识别物理设备的发现标识，实体必须同时匹配 HA 设备 ID 和平台。
2. [zigbee.js](../custom_components/sonoff_toolkit/www/zigbee.js) 按应用端点的 Profile ID、Device ID 和簇方向分类。基线是 CSA Device Type Library 23-02016 Rev. 2 表 3 的 55 个类型，另有 zigpy 的 Mini Split、13 个 ZLL 类型。Green Power 代理端点不生成独立卡。新增类型时同步 [浏览器用例](../tests/zigbee-card.cjs)。
3. 管理员选择跨品牌范围或单卡时共享 HA 的 `zha/devices` 缓存快照。先核对设备 ID 和 IEEE，缺失或读取失败时按可见实体显示。打开设备管理后才能主动读取属性或绑定表。Z2M 只用 HA 的实体和触发器。
4. [controls.js](../custom_components/sonoff_toolkit/www/controls.js) 从实体能力生成控件并在提交时重新校验。不要从端点类型拼接服务，也不要为未知状态填入默认值。显式区分开关输出与控制器、调光与开关灯、窗帘与车库门。测试使用合成的 HA 数据，不能替代实机验收。

### 跨品牌设备图片

[图片加载器](../custom_components/sonoff_toolkit/www/device-image.js) 只负责显示。目录内型号沿用随包图片。用户开启在线图片后，其他品牌才按需加载本地索引。Zigbee2MQTT 使用 [HA 发现消息](https://github.com/Koenkk/zigbee2mqtt/blob/master/lib/extension/homeassistant.ts) 中的厂商和 `model_id`，ZHA 使用厂商与上报型号，也识别明确的商品型号。键冲突、需要更多指纹字段或缺少原图时保留图标。匹配结果不得作为功能、权限或型号适配的依据。

[生成脚本](../scripts/build-picture-index.cjs) 从 [Zigbee2MQTT 设备定义](https://github.com/Koenkk/zigbee-herdsman-converters) 提取型号、别名和指纹，按[上游命名规则](https://github.com/Koenkk/zigbee2mqtt.io/blob/96a293d11d1f276c54a7b744d57635f6fd877011/docgen/utils.ts) 核对固定版本的图片清单。索引带有数据源的 MIT 许可。图片由用户浏览器直接向 GitHub 请求，许可证见[图库说明](../custom_components/sonoff_toolkit/www/devices/NOTICE.md)。

在仓库根目录运行以下命令重建索引。依赖和图片清单保存在临时目录，只有生成的 `www/picture-index.js` 写回集成。更新快照时同步修改生成脚本和清单命令中的版本，并运行卡片测试。

```sh
tmp=$(mktemp -d)
npm install --prefix "$tmp" --no-save --ignore-scripts zigbee-herdsman-converters@26.139.0
gh api 'repos/Koenkk/zigbee2mqtt.io/git/trees/96a293d11d1f276c54a7b744d57635f6fd877011?recursive=1' > "$tmp/tree.json"
NODE_PATH="$tmp/node_modules" node scripts/build-picture-index.cjs "$tmp/tree.json"
```

## Verification and provenance

The automated tests exercise device matching, firmware-dependent presets, alarm commands and reports, battery behavior, registration ownership and the decision to reload ZHA. The README links to screenshots in the user guide showing controls from v0.6.1 connected to real Home Assistant entities. The screenshots omit device identifiers and household state. Verify commands, automation execution, entity migration and radio behavior separately on the intended hardware.

The SNZB-06P24 handler and tests adapt [zigpy/zha-device-handlers PR 4907](https://github.com/zigpy/zha-device-handlers/pull/4907) at [8a32f52](https://github.com/Oniums/zha-device-handlers/commit/8a32f52c39d11fb9085051da4ea0484387baa002). The toolkit correlates start and result frames to the current session, exposes zone reports separately from enable switches and bundles a dashboard card. The tests exercise the ZHA entities with simulated Zigbee traffic and the cards in Chromium with a simulated Home Assistant registry.

The SNZB-09P handler and device tests come from [zigpy/zha-device-handlers PR 5136](https://github.com/zigpy/zha-device-handlers/pull/5136), commit [957545d](https://github.com/Oniums/zha-device-handlers/commit/957545d5c31c8b7604839555260addc3eeed4cec). The packaging adaptation builds the entries in an isolated registry so enabling and disabling the integration controls their lifetime. The original project and this distribution use the [Apache License 2.0](../LICENSE).

## ZHA profile validation

The [SONOFF converter snapshot](https://github.com/Koenkk/zigbee-herdsman-converters/blob/1bd479101c885596a92fd93f813dc59cbccf8585/src/devices/sonoff.ts) is the field reference. The [ZHA registry](https://github.com/zigpy/zha/blob/2.5.2/zha/quirks.py) and [upstream SONOFF handlers](https://github.com/zigpy/zha-device-handlers/tree/2.5.1/zhaquirks/sonoff) define the tested extension boundary. No Z2M runtime is required.

- [Sensors](../custom_components/sonoff_toolkit/quirks/sensors.py) require SONOFF and the FC11 server on endpoint 1. Verify contact tamper and recovery separately from IAS opening, and read offsets back after writing negative, zero and positive values. Confirm how SNZB-02M reports pressure before adding another pressure sensor.
- [Composition](../custom_components/sonoff_toolkit/quirks/augment.py) builds per-model entries from an allowlist of v2 factories. Preserve each upstream filter, cluster behavior, child assignment and trigger. When updating dependencies, run [profile](../tests/test_profiles.py) and [registry](../tests/test_registry.py) tests before widening the version check. Compare S60 before and after 0x2003, ZBM5 child channels, ZBMINIL2 KeepAlive and custom-handler priority. Removing the registration restores the original match for the next ZHA device resolution.
- [Switches](../custom_components/sonoff_toolkit/quirks/switches.py) use live FC11 reports for extra actions. Check client OnOff toggle and FC11 events per channel, including a restart without replay. Verify [inching](../tests/test_inching.py) on an isolated test load in both directions, then disable it. Test for stale selections and unavailable devices. A default response acknowledges the command only.
- [Metering](../custom_components/sonoff_toolkit/quirks/metering.py) distinguishes signed power from positive energy counters. Compare each reading against a reference meter, check import and export, midnight rollover and readings after switch-off. Check for other standard-cluster meters before selecting one for the energy dashboard. Limits are opt-in. Do not test overloads on live appliances.
- Hardware checks remain open. This iteration does not issue calibration or history-clear commands, edit step sequences, or implement compound protection packets. The [catalog](devices.md#zha-profiles) lists per-model scope.

## Running the tests

Run these commands from the repository root in a Python 3.14 virtual environment. For a full run, use the HA requirements below instead of installing the smaller set separately.

```sh
python -m pip install -r requirements-test.txt
python -m pytest -q
```

To exercise all dashboard cards, use Node.js 22 with Playwright Core and Chrome installed. Set `CHROME_BIN` to the Chrome executable if it is outside the standard installation path.

```sh
node --test --test-concurrency=1 tests/*-card.cjs
```

Install [the pinned HA dependencies](../requirements-ha-test.txt) in a clean environment. The checks run locally after installation. They use temporary configuration directories, synthetic device events, mocked HTTP/static registration and in-memory services. They do not contact a coordinator or validate physical effects.

```sh
python -m pip install -r requirements-ha-test.txt
python -m pytest -q
python tests/validate_install.py
python tests/validate_lifecycle.py
python tests/validate_blueprints.py
python tests/validate_buttons.py
python tests/validate_management.py
python tests/validate_removal.py
python tests/validate_package.py
git diff --check
```

### Reading ZHA bindings

The admin-only `sonoff_toolkit/bindings` WebSocket command returns in-memory snapshots without an IEEE argument. With an IEEE it reads that source via `Mgmt_Bind_req`, validates each page and replaces only complete tables. Temporary unavailability preserves the last complete rows and timestamp. A confirmed leave invalidates the source snapshot and any read in flight, even if ZHA reuses the same object on rejoin. Records on other sources remain intact. A coordinator cannot be queried as a source. [Dashboard setup](../custom_components/sonoff_toolkit/dashboard.py) keeps completed readings across Toolkit reloads using weak references to the config entry and ZHA devices. A replacement device or gateway starts with a fresh cache.

The card and sidebar use the same [viewer](../custom_components/sonoff_toolkit/www/bindings.js). Incoming routes are derived from actual source records and currently known ZHA group members. The compatibility query is only for the bind/unbind form. The browser sequences confirmed network reads, skips offline devices and stops scheduling work on close. [Table tests](../tests/test_bindings.py) use Zigpy wire types. [Card tests](../tests/devices-card.cjs) cover direction filters, group members, incomplete coverage, cancellation and administrator access.

The management tab scopes direct binding to pairs involving the current device. ZHA applies the operation to all matching clusters and can acknowledge a request with partial failures. The card checks the source table again and reports whether the pair appears. An individual read allows one zigpy retry per page within the same 18-second deadline. Only **Read network** sets `batch: true` to skip retries. Each request still targets exactly one IEEE.

[Pairing controls](../custom_components/sonoff_toolkit/www/join.js) recheck the node's role and identity before calling `zha.permit` with an explicit IEEE and duration of 180 or 0 seconds. [Pairing progress](../custom_components/sonoff_toolkit/www/pairing-progress.js) compares ZHA registry snapshots by physical address within the same administrator connection. The timer starts from the request time and becomes visible on service success. It estimates the window and issues no radio commands. A registry addition cannot establish which node accepted the join.

### Release checks

The [removal rehearsal](../tests/validate_removal.py) runs real HA registries and the ZHA removal service with a synthetic controller. It holds an entity callback open past the service reply, simulates a missed leave acknowledgement and checks old automation references after rejoining. The corresponding [browser tests](../tests/management-card.cjs) cover changes between preview and confirmation, pending cleanup, failed queries and read-only retries. HA can reuse both the ID and creation time on rejoin. For this case, check the remove/create events and the current ZHA mapping together. A clean registry alone says nothing about a physical reset or peer binding tables.

Keep the published sensor-light source URL at `light-v1.yaml` for HA re-imports. The card saves the revised template under `sonoff_toolkit/light-v2.yaml` in HA to avoid overwriting user-edited copies or silently reusing old logic. The [blueprint checks](../tests/validate_blueprints.py) run the enabled automation with delayed service replies. Preserve the HA command context in the successful light fixture and test unrelated state changes without it.

The [button dispatch check](../tests/validate_buttons.py) also needs Node.js 22. It loads the shipped JavaScript compiler and the pinned ZHA trigger maps, enables both remote automations and checks each action target against synthetic events. The original press blueprint still accepts single-action rules.

- The [support table](../README.md#dedicated-cards) is checked against the live JavaScript registry in [layout-card.cjs](../tests/layout-card.cjs). Its rows link to the model tests. [Generic cards](../tests/catalog-card.cjs) check ZHA and MQTT identity, image decoding, rendering and service targets. All models share the [management](../tests/management-card.cjs) and [identity and lifecycle](../tests/devices-card.cjs) code. Verify on the exact transport and revision before claiming hardware support.
- The install test drives the HA config flow, restarts, disables and removes the entry. The lifecycle test exercises radio listener ownership and storage. Static routes and stateless WebSocket handlers are process-wide. Unload removes the panel, JS URL and radio listeners, clears the active channel and suspends existing browser subscriptions. No Zigbee write is performed by the attribute-check command.
- Check the source archive and a local candidate with `python tests/validate_package.py --version VERSION --output /tmp/toolkit.zip`. The ZIP is a config-directory overlay with `custom_components/sonoff_toolkit/`, license and Marketplace metadata. It is separate from the full GitHub source archive. The validator inspects tracked and non-ignored new files. Review `git status` too, since untracked files are not included in a Git tag. Missing branding must fail the negative control.
- For an upgrade rehearsal use a fresh temporary directory. Extract the previous release's `custom_components/` there and run `python tests/validate_install.py DIRECTORY new`. Replace only the integration with the unpacked candidate. Run the same command with `upgrade`, then `remove` in separate processes. These checks use temporary HA storage and may change that directory. Never point them at a live configuration.
- Before publishing, verify the actual download, connection to GitHub, remote icon preview, post-install icon, update and rollback in a disposable HA installation. Check administrator and regular accounts. For physical alarms and deletion tests use dedicated devices with explicit permission.

Use the HA [config entry lifecycle](https://developers.home-assistant.io/docs/config_entries_index/), [unload guidance](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-entry-unloading/) and [custom card interface](https://developers.home-assistant.io/docs/frontend/custom-ui/custom-card/) as implementation references. The [HACS integration](https://github.com/hacs/integration/blob/main/custom_components/hacs/__init__.py) is a community example. These checks are project conventions, with no claim of HA certification or default catalog listing.

## Compatibility guide

After changing the model registry, run `node scripts/sync-device-tables.mjs --write` to refresh the English and Chinese README tables and the bilingual device catalog. Without `--write`, the [table check](../scripts/sync-device-tables.mjs) reports stale pages without changing them. Update the surrounding counts and dedicated control descriptions when coverage changes.

Keep the English README and its Chinese translation in sync. Marketplace loads the root README for the selected release. Use [Marketplace exclusion markers](https://contributors.home-assistant.io/marketplace/reference/repository-structure/) for GitHub-only sections, including the install link and test table. Package checks compare the links and check the English summary. The site builder joins the tables by model and rejects mismatched connections.

Run `python scripts/build_site.py /tmp/toolkit-site` and open the generated `index.html`. The [builder](../scripts/build_site.py) combines the [HTML template](../site/index.html), [shared model catalog](../custom_components/sonoff_toolkit/www/catalog.js), [English](../README.md#dedicated-cards) and [Chinese](../readme-zh.md#专用卡片) dedicated-card tables, minimum HA version and manifest version. Search and filters work offline. Links to installation, support and the full guide require a network connection. The [browser test](../tests/site-card.cjs) covers both languages and the Matter filter.

Keep `translations/{en,zh-Hans,es}.json` aligned for HA setup. Card strings use `www/locale.js`. English and Chinese are the complete source pairs. Spanish is a preview and falls back to English for missing labels. Do not localize entity IDs, firmware strings or user-entered names. Test a regional language tag and fallback after a live language change.

### Catalog and publication

1. Check public repository metadata, a clear independent-maintainer description, topics, issue tracking, the model table, brand files and the installation link. Suggested topics include `home-assistant`, `sonoff`, `zha` and `zigbee`.
2. Run [Tests](../.github/workflows/tests.yml) and [Marketplace validation](../.github/workflows/validate.yml) on the intended revision. Retain successful HACS and hassfest run links with no ignored checks. The pinned HA test version is the compatibility baseline. Retest against newer HA and ZHA versions before claiming support.
3. Only tag a reviewed revision for publication. A pushed `vMAJOR.MINOR.PATCH` or `vMAJOR.MINOR.PATCHbN` tag runs the [release workflow](../.github/workflows/release.yml). The tag must match the manifest. Both test suites and catalog checks must pass before the workflow attaches the config overlay and checksum to a GitHub release. Beta tags create prereleases. Verify the published source archive independently.
4. For catalog review, use a full release after both validations have passed. Follow the [HA catalog guide](https://contributors.home-assistant.io/marketplace/guides/catalog/) and [validation requirements](https://contributors.home-assistant.io/marketplace/reference/validation/). The owner or a major contributor can submit a separate PR adding `Oniums/ha-sonoff-toolkit` alphabetically to the `integration` list in `hacs/default`. Include the release and validation evidence. No workflow submits a PR.
5. Website deployment is independent. Configure GitHub Pages to use GitHub Actions, then manually dispatch [Publish the compatibility guide](../.github/workflows/pages.yml) from `main`. A regular push does not publish the site.

## 界面回归参考

首页和使用指南中的设备控件截图来自实机。绑定示意图使用 [Toolkit 的拓扑图组件](../custom_components/sonoff_toolkit/www/binding-map.js)排布虚构的开关、灯和群组，以功能图标和端点说明代替产品照片和设备标识。可对照[桌面版](zha-binding-map-zh.png)和[手机版](zha-binding-map-mobile-zh.png)查看选中群组时的变化。

以下图片来自模拟环境，用于比较布局和语言切换。

- [宽屏](layout-wide.png) · [三列](layout.png) · [手机](layout-mobile.png) · [中文全型号](models.png) · [英文全型号](models-en.png)
- [管理入口](entry.png) · [概览](overview.png) · [集群](clusters.png) · [网络](network.png) · [维护](maintenance.png)
- [推荐场景](scenes.png) · [空间学习](snzb06p24.png)
