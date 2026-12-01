#!/usr/bin/env node
/**
 * 主题扩展自检：在打包前拦住最常见的一类低级错误。
 * 零依赖，直接 node scripts/verify-extension.mjs 运行。
 */
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

const readJson = (abs) => {
  try {
    return JSON.parse(readFileSync(abs, 'utf8'));
  } catch (err) {
    fail(`JSON 解析失败: ${relative(ROOT, abs)} -> ${err.message}`);
    return null;
  }
};

/* ---------- 1. package.json 基础字段 ---------- */
const pkgPath = resolve(ROOT, 'package.json');
if (!existsSync(pkgPath)) {
  console.error('找不到 package.json');
  process.exit(1);
}
const pkg = readJson(pkgPath);

for (const key of ['name', 'displayName', 'description', 'version', 'publisher', 'engines']) {
  if (!pkg?.[key]) fail(`package.json 缺少必填字段: ${key}`);
}
if (pkg?.icon && !existsSync(resolve(ROOT, pkg.icon))) {
  warn(`icon 字段指向的文件不存在: ${pkg.icon}`);
}
if (pkg?.publisher === 'your-publisher-id') {
  warn('publisher 仍是占位值 your-publisher-id，发布前必须改成你的 Marketplace publisher id');
}
if (!/^\d+\.\d+\.\d+/.test(pkg?.version ?? '')) {
  fail(`version 不是合法的 semver: ${pkg?.version}`);
}

/* ---------- 2. contributes.themes 结构 ---------- */
const themes = pkg?.contributes?.themes;
if (!Array.isArray(themes) || themes.length === 0) {
  fail('contributes.themes 必须是非空数组');
}

const ids = new Set();
const labels = new Set();
const HEX = /^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/* ---------- 3. include 链递归校验 ---------- */
const REQUIRED_COLORS = [
  'editor.background',
  'editor.foreground',
  'foreground',
  'sideBar.background',
  'statusBar.background',
  'activityBar.background',
  'tab.activeBackground',
  'terminal.foreground'
];

const loadThemeChain = (absPath, seen = new Set()) => {
  if (!existsSync(absPath)) {
    fail(`主题文件不存在: ${relative(ROOT, absPath)}`);
    return { colors: new Map(), tokenColors: [], files: [] };
  }
  if (seen.has(absPath)) {
    fail(`include 出现循环引用: ${relative(ROOT, absPath)}`);
    return { colors: new Map(), tokenColors: [], files: [] };
  }
  seen.add(absPath);

  const json = readJson(absPath);
  if (!json) return { colors: new Map(), tokenColors: [], files: [] };

  let colors = new Map();
  let tokenColors = [];
  const files = [absPath];

  if (json.include) {
    const parent = resolve(dirname(absPath), json.include);
    const inherited = loadThemeChain(parent, seen);
    colors = inherited.colors;
    tokenColors = inherited.tokenColors;
    files.push(...inherited.files);
  }

  for (const [key, value] of Object.entries(json.colors ?? {})) {
    if (typeof value !== 'string' || !HEX.test(value)) {
      fail(`${relative(ROOT, absPath)} 颜色值非法: ${key} = ${JSON.stringify(value)}`);
      continue;
    }
    colors.set(key, value);
  }
  if (Array.isArray(json.tokenColors)) tokenColors = json.tokenColors;

  return { colors, tokenColors, files };
};

const report = [];

for (const [index, theme] of (themes ?? []).entries()) {
  const tag = `themes[${index}] ${theme?.label ?? '(无 label)'}`;

  if (!theme?.id) fail(`${tag}: 缺少 id`);
  else if (ids.has(theme.id)) fail(`${tag}: id 重复 (${theme.id})`);
  else ids.add(theme.id);

  if (!theme?.label) fail(`${tag}: 缺少 label`);
  else if (labels.has(theme.label)) fail(`${tag}: label 重复 (${theme.label})`);
  else labels.add(theme.label);

  if (!['vs', 'vs-dark', 'hc', 'hc-light', 'hc-black'].includes(theme?.uiTheme)) {
    fail(`${tag}: uiTheme 非法 (${theme?.uiTheme})`);
  }
  if (!theme?.path) {
    fail(`${tag}: 缺少 path`);
    continue;
  }

  const entryAbs = resolve(ROOT, theme.path);
  const { colors, tokenColors, files } = loadThemeChain(entryAbs);

  if (files.length > 0) {
    const entryJson = readJson(entryAbs);
    if (entryJson?.name && entryJson.name !== theme.label) {
      fail(`${tag}: 文件内 name(${entryJson.name}) 与 label(${theme.label}) 不一致`);
    }
  }

  for (const key of REQUIRED_COLORS) {
    if (!colors.has(key)) fail(`${tag}: 继承链合并后仍缺少颜色键 ${key}`);
  }
  // VS Code 对未知颜色键静默忽略，写错不会报错，只会"没效果"。这里拦住最常见的一类拼写错误。
  for (const key of colors.keys()) {
    if (/^tab\..*BorderBottom$/.test(key)) {
      fail(`${tag}: ${key} 不存在，活动标签的底部边框是 tab.activeBorder（底部）、tab.activeBorderTop（顶部）`);
    }
    if (/^tab\..*BorderLeft$/.test(key)) {
      fail(`${tag}: ${key} 不存在，最后一个固定标签的右侧边框是 tab.lastPinnedBorder`);
    }
  }
  if (colors.size < 100) {
    warn(`${tag}: 合并后只有 ${colors.size} 个颜色键，主题覆盖面偏窄`);
  }
  if (tokenColors.length < 10) {
    warn(`${tag}: tokenColors 只有 ${tokenColors.length} 条，语法高亮覆盖偏少`);
  }
  for (const tc of tokenColors) {
    const fg = tc?.settings?.foreground;
    if (fg !== undefined && !HEX.test(fg)) {
      fail(`${tag}: tokenColors 颜色非法 "${tc?.name}" -> ${fg}`);
    }
  }

  report.push({ label: theme.label, colors: colors.size, tokens: tokenColors.length, layers: files.length });
}

/* ---------- 4. 不允许混入的类型 ---------- */
if (pkg?.contributes?.iconThemes) fail('本扩展不提供文件图标主题，contributes.iconThemes 不应存在');
if (pkg?.contributes?.productIconThemes) fail('contributes.productIconThemes 不应存在');
if (pkg?.activationEvents?.length) warn('纯主题扩展不需要 activationEvents');

/* ---------- 5. 输出 ---------- */
console.log('主题清单:');
for (const row of report) {
  console.log(
    `  - ${row.label.padEnd(18)} 颜色 ${String(row.colors).padStart(4)} 个 | 语法 ${String(row.tokens).padStart(3)} 条 | 继承 ${row.layers} 层`
  );
}

if (warnings.length) {
  console.log(`\n警告 ${warnings.length} 条:`);
  for (const w of warnings) console.log(`  ! ${w}`);
}

if (errors.length) {
  console.error(`\n错误 ${errors.length} 条:`);
  for (const e of errors) console.error(`  x ${e}`);
  process.exit(1);
}

console.log('\n校验通过');
