#!/usr/bin/env node
/**
 * 打包后安装到本机 VS Code，用于在主窗口验证已安装版本的效果。
 * 用法: node scripts/install-vsix.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const vsix = join(ROOT, 'dist', `${pkg.name}-${pkg.version}.vsix`);

if (!existsSync(vsix)) {
  console.error(`找不到 ${vsix}，先执行 npm run package`);
  process.exit(1);
}

console.log(`安装 ${pkg.publisher}.${pkg.name}@${pkg.version}`);
execSync(`code --install-extension "${vsix.replace(/\\/g, '/')}" --force`, { stdio: 'inherit' });
console.log('已安装。在 VS Code 里执行 Developer: Reload Window 生效。');
