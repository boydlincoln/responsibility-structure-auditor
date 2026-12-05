'use strict';

/**
 * 免安装桌面版打包：
 *   复制 Electron 运行时 → 放入应用文件 → 生成中文 exe、图标、快捷方式脚本。
 * 产物：dist/责任结构诊断器/
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist', '责任结构诊断器');
const ELECTRON_DIST = path.join(ROOT, 'node_modules', 'electron', 'dist');
const pkg = require(path.join(ROOT, 'package.json'));
const EXE_NAME = '责任结构诊断器.exe';

function rm(target) {
  fs.rmSync(target, { recursive: true, force: true });
}

function cp(src, dest) {
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function dirSize(dir) {
  let total = 0;
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += dirSize(full);
    else if (entry.isFile()) total += fs.statSync(full).size;
  });
  return total;
}

async function applyExeMetadata(exePath, icoPath) {
  try {
    const rcedit = require('rcedit');
    await rcedit(exePath, {
      icon: icoPath,
      'file-version': pkg.version,
      'product-version': pkg.version,
      'version-string': {
        FileDescription: '责任结构诊断器',
        ProductName: '责任结构诊断器',
        CompanyName: 'RespGraph'
      }
    });
    console.log('[build:desktop] 已写入 exe 图标与版本信息');
  } catch (e) {
    console.warn('[build:desktop] exe 图标写入失败（不影响运行）：' + e.message);
  }
}

async function main() {
  if (!fs.existsSync(path.join(ELECTRON_DIST, 'electron.exe'))) {
    throw new Error('未找到 Electron 运行时，请先在项目目录运行：npm install');
  }

  console.log('[build:desktop] 清理旧产物…');
  rm(DIST);
  fs.mkdirSync(DIST, { recursive: true });

  console.log('[build:desktop] 复制 Electron 运行时…');
  cp(ELECTRON_DIST, DIST);

  const defaultApp = path.join(DIST, 'resources', 'default_app.asar');
  if (fs.existsSync(defaultApp)) fs.rmSync(defaultApp, { force: true });

  console.log('[build:desktop] 写入应用文件…');
  const appDir = path.join(DIST, 'resources', 'app');
  fs.mkdirSync(appDir, { recursive: true });
  ['index.html', 'assets', 'js', 'samples', 'desktop'].forEach(function (name) {
    cp(path.join(ROOT, name), path.join(appDir, name));
  });
  fs.writeFileSync(path.join(appDir, 'package.json'), JSON.stringify({
    name: 'resp-graph',
    version: pkg.version,
    description: '责任结构诊断器',
    main: 'desktop/main.js',
    author: 'RespGraph'
  }, null, 2), 'utf8');

  console.log('[build:desktop] 生成中文可执行文件…');
  const exePath = path.join(DIST, EXE_NAME);
  fs.renameSync(path.join(DIST, 'electron.exe'), exePath);

  const icoPath = path.join(DIST, 'icon.ico');
  cp(path.join(ROOT, 'assets', 'icon.ico'), icoPath);

  await applyExeMetadata(exePath, icoPath);

  // 纯 ASCII 启动器：清掉可能继承的 ELECTRON_RUN_AS_NODE，避免误进 Node 模式
  const bat = [
    '@echo off',
    'setlocal',
    'set ELECTRON_RUN_AS_NODE=',
    'for %%f in ("%~dp0*.exe") do start "" "%%f"',
    ''
  ].join('\r\n');
  fs.writeFileSync(path.join(DIST, '启动.bat'), bat, 'ascii');

  // 快捷方式脚本：UTF-8 BOM，兼容 Windows PowerShell 5.1
  const ps1Lines = [
    "$ErrorActionPreference = 'Stop'",
    "$root = Split-Path -Parent $MyInvocation.MyCommand.Path",
    "$exe = Join-Path $root '责任结构诊断器.exe'",
    "$ico = Join-Path $root 'icon.ico'",
    "$desktop = [Environment]::GetFolderPath('Desktop')",
    "$lnk = Join-Path $desktop '责任结构诊断器.lnk'",
    "$shell = New-Object -ComObject WScript.Shell",
    "$shortcut = $shell.CreateShortcut($lnk)",
    "$shortcut.TargetPath = $exe",
    "$shortcut.WorkingDirectory = $root",
    "$shortcut.IconLocation = $ico",
    "$shortcut.Description = '责任结构诊断器'",
    "$shortcut.Save()",
    "Write-Host \"已创建桌面快捷方式：$lnk\""
  ];
  fs.writeFileSync(path.join(DIST, '创建桌面快捷方式.ps1'), '\uFEFF' + ps1Lines.join('\r\n') + '\r\n', 'utf8');

  const readmeLines = [
    '责任结构诊断器 v' + pkg.version,
    '',
    '【启动】',
    '双击「责任结构诊断器.exe」；如果异常，改双击「启动.bat」。',
    '',
    '【第一次使用】',
    '首次启动会自动载入 7 个示例任务，直接看「诊断报告」即可。',
    '',
    '【数据】',
    '所有数据保存在本机，不上传。',
    '换电脑时用「导出全部 JSON」备份，再在新机器「导入 JSON」。',
    '',
    '【菜单】',
    '文件 → 导入 / 导出',
    '视图 → 缩放 / 全屏 / 开发者工具',
    '',
    '【桌面快捷方式】',
    '右键「创建桌面快捷方式.ps1」→ 使用 PowerShell 运行。',
    '',
    '【卸载】',
    '直接删除整个文件夹即可，不写注册表、不写系统目录。'
  ];
  fs.writeFileSync(path.join(DIST, '启动说明.txt'), '\uFEFF' + readmeLines.join('\r\n') + '\r\n', 'utf8');

  const mb = (dirSize(DIST) / (1024 * 1024)).toFixed(0);
  console.log('[build:desktop] 完成：' + DIST);
  console.log('[build:desktop] 体积约 ' + mb + ' MB');
  console.log('[build:desktop] 可执行文件：' + EXE_NAME);
}

main().catch(function (e) {
  console.error('[build:desktop] ' + e.message);
  process.exit(1);
});
