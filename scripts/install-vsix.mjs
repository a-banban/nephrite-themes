#!/usr/bin/env node
/**
 * 安装 dist 里的 vsix 到本机 VS Code。
 *
 *   node scripts/install-vsix.mjs          安装正式包 dist/<name>-<version>.vsix
 *   node scripts/install-vsix.mjs --dev    安装调试包 dist/dev/<name>-dev.vsix
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const isDev = process.argv.includes('--dev');

const vsix = isDev
  ? join(ROOT, 'dist', 'dev', `${pkg.name}-dev.vsix`)
  : join(ROOT, 'dist', `${pkg.name}-${pkg.version}.vsix`);

if (!existsSync(vsix)) {
  console.error(`找不到 ${relative(ROOT, vsix)}`);
  console.error(isDev ? '先执行 npm run pack:dev' : '先执行 npm run package');
  process.exit(1);
}

const label = isDev ? `${pkg.version}-dev（调试包）` : pkg.version;
console.log(`安装 ${pkg.publisher}.${pkg.name}@${label}`);

execSync(`code --install-extension "${vsix.replace(/\\/g, '/')}" --force`, { stdio: 'inherit' });

console.log('已安装。切换一次主题（Ctrl+K Ctrl+T）或执行 Developer: Reload Window 生效。');
