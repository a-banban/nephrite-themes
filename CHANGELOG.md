# Changelog

本项目遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)。

## 1.0.0

- 活动标签页改为底部强调色下划线（对齐 IDEA 的选中标签视觉），非活动标签不再有顶部线
- 首个稳定版本

## 0.0.1

首个版本。

- 新增 `Nephrite Night` 深色主题
- 新增 `Nephrite Day` 浅色主题
- 新增零依赖打包脚本 `scripts/package-vsix.mjs`
- 新增主题自检脚本 `scripts/verify-extension.mjs`
- 新增图标生成脚本 `scripts/make-icon.mjs`
- 文档拆分：`README.md` 面向使用者（随扩展打包，显示在扩展详情页），开发说明移入仓库内的 `DEVELOPMENT.md`
