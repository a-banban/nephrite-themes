#!/usr/bin/env node
/**
 * 零依赖打包器：把当前目录打成标准 .vsix（本质是一个 zip）。
 *
 *   node scripts/package-vsix.mjs          正式包 → dist/<name>-<version>.vsix
 *   node scripts/package-vsix.mjs --dev    调试包 → dist/dev/<name>-dev.vsix（版本号加 -dev）
 *
 * 调试包用预发布版本号（1.0.0-dev），语义上低于正式版 1.0.0，
 * 所以装过调试包后随时可以用正式包覆盖升级，不需要先卸载。
 */
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const isDev = process.argv.includes('--dev');
const outVersion = isDev ? `${pkg.version}-dev` : pkg.version;

/* ================= 收集要打包的文件 ================= */
const IGNORE_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.vscode',
  '.history',
  'scripts',
  '.github',
  '.idea'
]);
// NOTICE / DEVELOPMENT 只留在仓库，不进包：扩展详情页只展示 README，其余文档对使用者无意义
const IGNORE_FILES = new Set([
  '.gitignore',
  '.vscodeignore',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  '.DS_Store',
  'NOTICE.md',
  'DEVELOPMENT.md'
]);

const walk = (dir, acc = []) => {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    const st = statSync(abs);
    // 任何点开头的目录/文件都不是扩展内容（.history 是 VS Code 的本地历史，.idea/.fleet 同理）
    if (name.startsWith('.')) continue;
    if (st.isDirectory()) {
      if (IGNORE_DIRS.has(name)) continue;
      walk(abs, acc);
    } else {
      if (IGNORE_FILES.has(name) || name.endsWith('.vsix')) continue;
      acc.push(abs);
    }
  }
  return acc;
};

const files = walk(ROOT).map((abs) => ({
  abs,
  entry: `extension/${relative(ROOT, abs).split('\\').join('/')}`,
  data: readFileSync(abs)
}));

// 调试包：只改包内 package.json 的 version，源文件保持正式版本号不动
if (isDev) {
  const entry = files.find((f) => f.entry === 'extension/package.json');
  if (!entry) {
    console.error('包内找不到 package.json');
    process.exit(1);
  }
  const manifestJson = JSON.parse(entry.data.toString('utf8'));
  manifestJson.version = outVersion;
  entry.data = Buffer.from(`${JSON.stringify(manifestJson, null, 2)}\n`, 'utf8');
}

/* ================= 生成 vsix 清单文件 ================= */
// zip 内部路径区分大小写，清单里的 Path 必须和实际条目完全一致，因此按小写做一次查表
const entryLookup = new Map(files.map((f) => [f.entry.toLowerCase(), f.entry]));
const resolveEntry = (relPath) => entryLookup.get(`extension/${relPath}`.toLowerCase()) ?? null;

const assetIfExists = (relPath, type) => {
  const entry = resolveEntry(relPath);
  return entry ? `\t\t\t<Asset Type="${type}" Path="${entry}" Addressable="true" />\n` : '';
};

const has = (rel) => resolveEntry(rel) !== null;

const manifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
\t<Metadata>
\t\t<Identity Language="en-US" Id="${pkg.name}" Version="${outVersion}" Publisher="${pkg.publisher}" />
\t\t<DisplayName>${pkg.displayName}</DisplayName>
\t\t<Description xml:space="preserve">${pkg.description}</Description>
\t\t<Tags>${(pkg.keywords ?? []).join(',')}</Tags>
\t\t<Categories>${(pkg.categories ?? []).join(',')}</Categories>
\t\t<GalleryFlags>Public</GalleryFlags>
\t\t<Properties>
\t\t\t<Property Id="Microsoft.VisualStudio.Code.Engine" Value="${pkg.engines.vscode}" />
\t\t\t<Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value="" />
\t\t\t<Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value="" />
\t\t\t<Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="${(pkg.extensionKind ?? ['ui']).join(',')}" />
\t\t\t<Property Id="Microsoft.VisualStudio.Services.GitHubFlavoredMarkdown" Value="true" />
\t\t\t<Property Id="Microsoft.VisualStudio.Services.Content.Pricing" Value="Free" />
\t\t</Properties>
${has('LICENSE.txt') ? `\t\t<License>${resolveEntry('LICENSE.txt')}</License>\n` : ''}\t</Metadata>
\t<Installation>
\t\t<InstallationTarget Id="Microsoft.VisualStudio.Code" />
\t</Installation>
\t<Dependencies />
\t<Assets>
${assetIfExists('package.json', 'Microsoft.VisualStudio.Code.Manifest')}${assetIfExists('readme.md', 'Microsoft.VisualStudio.Services.Content.Details')}${assetIfExists('CHANGELOG.md', 'Microsoft.VisualStudio.Services.Content.Changelog')}${assetIfExists('LICENSE.txt', 'Microsoft.VisualStudio.Services.Content.License')}${assetIfExists('icon.png', 'Microsoft.VisualStudio.Services.Icons.Default')}\t</Assets>
</PackageManifest>
`;

const contentTypes = `<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".md" ContentType="text/markdown"/><Default Extension=".txt" ContentType="text/plain"/><Default Extension=".png" ContentType="image/png"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>
`;

const extra = [
  { entry: 'extension.vsixmanifest', data: Buffer.from(manifest, 'utf8') },
  { entry: '[Content_Types].xml', data: Buffer.from(contentTypes, 'utf8') }
];

/* ================= 最小 ZIP 写入器 ================= */
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

const crc32 = (buf) => {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};

const dosDateTime = (date) => {
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | (date.getSeconds() >> 1);
  const day = (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { time, day };
};

const buildZip = (entries) => {
  const { time, day } = dosDateTime(new Date());
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const { entry, data } of entries) {
    const nameBuf = Buffer.from(entry, 'utf8');
    const compressed = deflateRawSync(data, { level: 9 });
    const useDeflate = compressed.length < data.length;
    const payload = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);            // version needed
    local.writeUInt16LE(0x0800, 6);        // UTF-8 文件名标志
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(day, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralBuf, eocd]);
};

/* ================= 输出 ================= */
const all = [...extra, ...files];
const zip = buildZip(all);

const distDir = join(ROOT, 'dist', ...(isDev ? ['dev'] : []));
mkdirSync(distDir, { recursive: true });
const outPath = join(distDir, isDev ? `${pkg.name}-dev.vsix` : `${pkg.name}-${pkg.version}.vsix`);
writeFileSync(outPath, zip);

console.log(`打包完成: ${relative(ROOT, outPath)}  (${outVersion})`);
console.log(`  条目 ${all.length} 个 | 体积 ${(zip.length / 1024).toFixed(1)} KB`);
if (isDev) {
  console.log('  这是调试包，版本号带 -dev，正式包会正常覆盖升级');
}
console.log('安装: code --install-extension "' + outPath.replace(/\\/g, '/') + '" --force');
