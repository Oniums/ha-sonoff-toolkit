# Contributing to Toolkit for SONOFF

Oniums maintains this unofficial integration independently. It is not affiliated with SONOFF. [Installation and supported devices](README.md) · [Development and tests](docs/development.md) · [Apache 2.0](LICENSE)

## Report a problem

Check [troubleshooting](docs/guide.md#常见问题) and search existing issues first. Provide the exact model and revision, ZHA or Matter, HA Core and Toolkit versions, relevant entity status, steps, expected result and observed result. For layout issues add browser, viewport width, language and theme.

Use invented names in examples. Remove account details, addresses, device and entity identifiers, locations, tokens, keys and household activity. Do not attach an entire diagnostic dump, database, backup or private protocol document. If you accidentally published a credential, revoke it before sharing more information.

## Propose a change

- Reproduce the problem with a failing test. Keep shared behavior in the common card or integration layer. Preserve existing config entries, card types, device selections and blueprint paths.
- Link to public evidence for device-specific behavior. Separate revisions, transports and firmware limits. Label simulated observations and real hardware results separately.
- Follow the [local test instructions](docs/development.md#running-the-tests). Include what ran, what was skipped and how to reverse the change. Check English, Simplified Chinese, the Spanish preview and English fallback, mobile and desktop, light and dark themes, preview and non-admin behavior when changing a card.
- Keep public examples synthetic. Only include original or redistributable assets with provenance. Public product screenshots must be authorized, anonymized and captured on real hardware.

## 中文说明

本项目由 Oniums 独立维护，与 SONOFF 官方无隶属关系。反馈问题时写清型号、硬件修订、接入方式、HA 和集成版本，以及复现步骤、预期和实际结果。只贴与问题有关的脱敏片段，请勿上传完整诊断文件、设备地址、家庭活动、密钥或内部文档。

提交改动时附回归测试和公开依据，区分模拟验证和实机结果。共性问题修改公共实现，保留已保存的卡片和蓝图引用。界面改动需检查中英文、西班牙语试用界面及英文回退、明暗主题、窄屏、预览和普通账号。实机截图须经授权并脱敏。
