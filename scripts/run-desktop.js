'use strict';

/**
 * 开发模式启动 Electron。
 * 某些终端会继承 ELECTRON_RUN_AS_NODE=1，导致 Electron 退化成 Node，
 * 这里显式清掉再启动。
 */

const { spawn } = require('child_process');
const path = require('path');
const electronPath = require('electron');

const env = Object.assign({}, process.env);
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronPath, [path.join(__dirname, '..')], {
  stdio: 'inherit',
  env: env
});

child.on('exit', function (code) {
  process.exit(code === null ? 0 : code);
});
