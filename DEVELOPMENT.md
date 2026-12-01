# 开发文档

面向维护者。给使用者的简介在 `README.md`，那份会随扩展打包、显示在扩展详情页。

项目：`nephrite-themes`，一套翡翠青绿配色的 VS Code 颜色主题，深色与浅色各一套，纯主题扩展（无运行时代码）。

- `Nephrite Night` — 深色，`#11111B` 底 + `#32E6B9` 翡翠强调色
- `Nephrite Day` — 浅色，`#FFFFFF` 底 + `#08C898` 翡翠强调色

## 目录结构

```text
nephrite-themes/
├── package.json              # 扩展清单，contributes.themes 在此声明
├── icon.png                  # 128x128 图标（脚本生成）
├── themes/
│   ├── nephrite-night.json          # 深色入口：声明 name + 工作台配色
│   ├── nephrite-night-syntax.json   # 深色语法高亮 tokenColors
│   ├── nephrite-night-base.json     # 深色基础配色（VS Code 默认暗色微调）
│   ├── nephrite-day.json            # 浅色入口
│   ├── nephrite-day-syntax.json     # 浅色语法高亮
│   └── nephrite-day-base.json       # 浅色基础配色
├── scripts/
│   ├── verify-extension.mjs  # 打包前自检（颜色值、include 链、清单一致性）
│   ├── package-vsix.mjs      # 零依赖打包成 .vsix
│   └── make-icon.mjs         # 生成 icon.png
└── .vscode/                  # F5 调试配置
```

### 为什么要分三层

VS Code 的主题支持 `include` 继承，同一层级里后写的键覆盖先写的。本项目刻意拆成三层，让改动范围最小：

| 层 | 文件 | 改动频率 | 放什么 |
|---|---|---|---|
| 入口 | `nephrite-*.json` | 中 | 主题 `name`、工作台各区域的最终颜色 |
| 语法 | `nephrite-*-syntax.json` | 中 | `tokenColors`，代码里的关键字、字符串、函数名颜色 |
| 基础 | `nephrite-*-base.json` | 低 | 从 VS Code 默认主题继承来的兜底配色，保证没覆盖到的角落不突兀 |

继承链：`入口 → syntax → base`。合并后同一主题大约有 160+ 个颜色键。

## 开发

第一次：

```bash
cd nephrite-themes
npm run verify      # 自检
npm run icon        # 生成 icon.png（改配色后重跑）
```

### 改配色时不要打包安装

打包 + 安装 + 重启是一条十几秒的链路，只在**最终验收**时走一次。日常调色用下面两条之一，都在 2 秒内：

**A. F5 开发宿主窗口**

按 `F5`，VS Code 会开一个加载了本仓库的新窗口。`.vscode/settings.json` 已把 `workbench.colorTheme` 固定为 `Nephrite Night`，新窗口自动就是你的主题，不用手选。

之后改 JSON → 在该窗口执行 `Developer: Reload Window`（或 `Ctrl+R`）→ 生效。改多少次都不用重新 F5，也不会在 `~/.vscode/extensions` 里生成副本。

**B. 只用主窗口 : 切主题触发重读**

已经装过一版的话，主窗口里 `Ctrl+K Ctrl+T` 可以**实时预览**主题（方向键上下移动即切换预览，不确认）。改完 JSON 后切到别的主题再切回来，比 Reload Window 更快且不丢窗口状态。

预览快捷键记住：`Ctrl+K Ctrl+T` 打开列表 → 上下键预览 → `Enter` 确认 → `Esc` 取消。

### 什么情况才必须重新打包安装

| 改动 | 需要重打包？ |
|---|---|
| `themes/*.json` 配色、语法 | 否，F5 或切主题即可 |
| `package.json` 的 description / displayName / icon | 是，且要 bump 版本号 |
| 新增/删除主题（`contributes.themes`） | 是，扩展清单变了 |
| 脚本、README | 否（README 只在发布时需要进包） |

已发布到 Market 后，`description`、`README`、`icon` 这三项连本地重装都不算数——扩展详情页顶部读的是市场元数据，必须 `vsce publish` 才会变。

## 调试

### 三条循环，按耗时从短到长选

| 循环 | 怎么做 | 生效耗时 | 适合调什么 |
|---|---|---|---|
| 实时覆盖 | 在 `settings.json` 写 `workbench.colorCustomizations` / `editor.tokenColorCustomizations` | 保存即生效 | 试色、找正确的键名 |
| 开发宿主 | `F5` 起窗口一次，之后只 `Reload Window` | 1 秒 | 验证整份主题，不产生安装副本 |
| 安装副本 | `npm run dev`（= 打包 + 安装）→ `Reload Window` | 5 秒 | 验证最终交付形态 |

`F5` 窗口读的是源码目录，改 JSON 后 `Reload Window` 就能重读，不会生成 `~/.vscode/extensions` 里的副本。`npm run dev` 装的是 `dist/` 里的 vsix，会覆盖已安装版本，用来确认打包没漏文件。

### 实时覆盖：最快的试色方式

不用改主题文件，在用户 `settings.json` 里临时覆盖，命中后把值抄回主题 JSON：

```json
{
  "workbench.colorCustomizations": {
    "[Nephrite Night]": {
      "editor.background": "#141422",
      "activityBar.foreground": "#4AF0C6"
    }
  },
  "editor.tokenColorCustomizations": {
    "[Nephrite Night]": {
      "comments": "#6B7A8F",
      "strings": "#A8E6CF",
      "textMateRules": [
        { "scope": "entity.name.function", "settings": { "foreground": "#7FE7C4" } }
      ]
    }
  }
}
```

`workbench.*` 管界面色，`editor.token*` 管语法色。键名写错 VS Code 不会报错，只会静默忽略——所以下面这个命令很重要。

### 定位 UI 颜色键名

`Ctrl+Shift+P` → `Developer: Inspect Editor Tokens and Scopes` 只解决语法高亮。UI 颜色靠猜不准，用官方主题色参考页对照：

- 全部键名与语义：https://code.visualstudio.com/api/references/theme-color
- 实在找不到，用 `Developer: Toggle Developer Tools` 的取色器点界面元素，看它当前渲染的色值，再回主题里全局搜索这个色值，反查是哪条规则给的色。

### 定位语法高亮：必用 Inspect Editor Tokens and Scopes

把光标放到要调的 token 上（比如一个字符串、一个函数名），执行该命令，弹窗里看两块：

- **TextMate scopes**：从最具体到最泛的 scope 栈，例如 `source.ts → meta.function.ts → entity.name.function.ts`
- **foreground / fontStyle**：当前实际生效的值，以及它来自 `tokenColors` 第几条规则

把弹窗里的 scope 复制出来，去 `themes/nephrite-*-syntax.json` 的 `tokenColors[].scope` 里搜。搜不到说明是 base 层或 VS Code 默认值给的色，需要在 syntax 层新增一条规则覆盖。

优先级规则：同一 token 命中多条规则时，**越具体的 scope 越优先**，同具体度则**后写的覆盖先写的**。所以新规则追加到数组末尾最容易生效。

### 常见坑

- 改完没反应：多半是没 `Reload Window`。主题 JSON 在窗口启动时读入并缓存，文件监听不会触发主题重载。
- 只改 `base.json` 无效：`entry` 里同名的键会覆盖 `base`，先确认这个键是不是在 `entry` 里也写了。
- 浅色主题看不清：`editor.foreground` 与 `editor.background` 对比度要 ≥ 4.5:1，改完用取色器核一下。
- 装了多份副本：`code --list-extensions --show-versions | grep nephrite`，多个 publisher 各一份会同时出现在主题选择器里，`code --uninstall-extension <id>` 清掉多余的。
- 颜色值写错不报错只静默失效，所以每次改完跑一次 `npm run verify`。
- 颜色键写错同样不报错。VS Code 只认 `tab.activeBorder`（活动标签**底部**）与 `tab.activeBorderTop`（顶部），**没有** `tab.activeBorderBottom` / `tab.selectedBorderBottom` 这类写法，写了会被静默忽略，表现为「改了但没效果」。

## 打包与安装

两条产物线，互不干扰：

| 命令 | 产物 | 包内版本 | 用途 |
|---|---|---|---|
| `npm run pack:dev` | `dist/dev/nephrite-themes-dev.vsix` | `1.0.1-dev` | 自测，随时覆盖安装 |
| `npm run dev` | 同上 + 自动安装 | `1.0.1-dev` | 自测并立刻装到本机 |
| `npm run build` | `dist/nephrite-themes-1.0.1.vsix` | `1.0.1` | 发布用，`vsce publish` 只认这个 |

调试包的版本号是 `${version}-dev`，只改包内 `package.json`，源文件保持正式版本号。这样做的好处：

- **同一个扩展 id**，主题选择器里不会出现两个 Nephrite
- 预发布号 `1.0.1-dev` 在语义化版本里低于 `1.0.1`，所以调试包装过之后，正式包可以正常覆盖升级，不用先卸载
- 调试包落在 `dist/dev/`，不会和待发布的正式包混在一起

手动安装：

```bash
code --install-extension dist/nephrite-themes-1.0.1.vsix --force
```

也可以在 VS Code 扩展面板右上角 `...` → `Install from VSIX...`。

发布前记得 `npm run build`（含 `verify`），确认 `dist/` 下无 `-dev` 后缀的包才是要上传的那个。

## 改配色

只改三个地方，其余不用碰：

1. **强调色**（侧边栏图标、按钮、链接、活动标签顶部线）：搜索 `32E6B9`（深色）或 `08C898`（浅色）全局替换。
2. **编辑器底色**：`editor.background`、`sideBar.background`、`activityBar.background`、`statusBar.background`、`tab.activeBackground`，五个键一起调才不会出现色块割裂。
3. **语法高亮**：改 `themes/nephrite-*-syntax.json` 里 `tokenColors` 的 `foreground`。

两个硬性约束：

- 颜色值只接受 `#RGB` / `#RGBA` / `#RRGGBB` / `#RRGGBBAA`，写错 `npm run verify` 会直接报错并指出文件名和键名。
- 编辑器前景与背景的对比度要 ≥ 4.5:1，否则长时间看代码会累。深色主题里 `editor.foreground` 别低于 `#B0B0B0`。

## 发布到 Marketplace

1. 把 `package.json` 的 `publisher` 改成你的 publisher id（当前是占位值 `your-publisher-id`）。
2. 在 https://marketplace.visualstudio.com/manage 创建 publisher，拿到 Personal Access Token。
3. 发布：

```bash
npx @vscode/vsce login <publisher-id>
npx @vscode/vsce publish --packagePath dist/nephrite-themes-0.0.1.vsix
```

只给内部用的私有分发可以跳过 Marketplace，直接把 `dist/` 里的 `.vsix` 传给同事安装，或挂到 Gitea / GitHub Release 附件。

## 来源说明

配色方案与文件分层结构参考 `jade-night-themes` 1.0.1（MIT），其资源本身提取自 CodeBuddy 捆绑的 `theme-genie` 主题扩展。详见 `NOTICE.md`。
