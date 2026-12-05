'use strict';

/**
 * 责任结构诊断器 · Electron 桌面主进程
 * 加载同一套 index.html，提供原生窗口、菜单、单实例与外部链接处理。
 */

const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

const APP_NAME = '责任结构诊断器';
const APP_ROOT = path.join(__dirname, '..');
const SMOKE_MODE = process.argv.includes('--smoke');

let mainWindow = null;

function runInPage(code) {
  if (!mainWindow) return;
  mainWindow.webContents.executeJavaScript(code).catch(function () { /* 页面未就绪时忽略 */ });
}

function buildMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        {
          label: '导入 JSON…',
          accelerator: 'CmdOrCtrl+O',
          click: function () { runInPage('document.getElementById("file-import").click()'); }
        },
        {
          label: '导出全部…',
          accelerator: 'CmdOrCtrl+S',
          click: function () { runInPage('document.querySelector(\'[data-action="export-all"]\').click()'); }
        },
        { type: 'separator' },
        { role: 'quit', label: '退出' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '重新加载' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于',
          click: function () {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: '关于',
              message: APP_NAME,
              detail: '版本 ' + app.getVersion() +
                '\n\n领域无关的责任结构建模与确定性诊断。\n数据仅保存在本机，不上传。'
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    title: APP_NAME,
    backgroundColor: '#f4f6fb',
    show: false,
    icon: path.join(APP_ROOT, 'assets', 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  mainWindow.loadFile(path.join(APP_ROOT, 'index.html'));

  mainWindow.once('ready-to-show', function () {
    mainWindow.show();
    if (SMOKE_MODE) {
      setTimeout(async function () {
        try {
          const image = await mainWindow.webContents.capturePage();
          const out = path.join(app.getPath('temp'), 'resp-graph-desktop-smoke.png');
          fs.writeFileSync(out, image.toPNG());
          console.log('SMOKE_SCREENSHOT=' + out);
        } catch (e) {
          console.error('SMOKE_FAILED=' + (e && e.message));
        }
        app.quit();
      }, 2600);
    }
  });

  // 页面里的外部链接交给系统浏览器
  mainWindow.webContents.setWindowOpenHandler(function (details) {
    if (/^https?:/i.test(details.url)) shell.openExternal(details.url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', function (event, url) {
    if (url.indexOf('file://') !== 0) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.on('closed', function () { mainWindow = null; });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', function () {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(function () {
    app.setName(APP_NAME);
    buildMenu();
    createWindow();
    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
  });
}
