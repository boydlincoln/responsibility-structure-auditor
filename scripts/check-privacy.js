'use strict';

/**
 * 上传前隐私扫描（零依赖）。
 *
 * 用法：
 *   node scripts/check-privacy.js           扫描当前目录
 *   node scripts/check-privacy.js <dir>     扫描指定目录
 *   node scripts/check-privacy.js . --strict  有命中时以退出码 1 结束
 *
 * 只输出脱敏后的位置，不打印完整敏感值。
 */

const fs = require('fs');
const path = require('path');

const target = process.argv[2] && process.argv[2] !== '--strict' ? process.argv[2] : '.';
const strict = process.argv.includes('--strict');
const root = path.resolve(target);

const SKIP_DIRS = new Set([
  '.git', 'node_modules', 'dist', 'release', 'build', 'out',
  '__pycache__', '.venv', 'venv', '.idea', '.vscode', '.next', 'coverage'
]);

const SKIP_FILES = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock']);

const TEXT_EXT = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.vue', '.py', '.go', '.rs', '.java', '.cs',
  '.json', '.md', '.txt', '.yml', '.yaml', '.ini', '.cfg', '.conf', '.toml', '.properties',
  '.html', '.css', '.scss', '.sql', '.bat', '.cmd', '.vbs', '.ps1', '.sh', '.xml', '.csv',
  '.env', '.example', '.sample'
]);

const PATTERNS = [
  ['email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
  ['phone', /(?:\+?86[- ]?)?1[3-9]\d{9}/g],
  ['idcard', /[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]/g],
  ['private-key', /-----BEGIN (?:RSA |OPENSSH |EC |PGP )?PRIVATE KEY-----/g],
  ['token', /(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,})/g],
  ['password', /(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token)\s*[=:]\s*["']?[^\s"',;]{4,}/gi],
  ['intranet-ip', /\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/g],
  ['address', /[\u4e00-\u9fa5]{2,}(?:省|自治区)[\u4e00-\u9fa5]{2,}市|[\u4e00-\u9fa5]{2,}市[\u4e00-\u9fa5]{2,}(?:区|县)|[\u4e00-\u9fa5]{2,}(?:街道|小区|大厦|号院)/g],
  ['company', /[\u4e00-\u9fa5]{2,}(?:有限公司|有限责任公司|集团|银行|支行|事务所)/g]
];

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    let stat;
    try { stat = fs.statSync(full); } catch (e) { continue; }
    if (stat.isDirectory()) walk(full, out);
    else out.push(full);
  }
}

function mask(kind, value) {
  if (kind === 'email') return value.replace(/^(.{2}).*(@.*)$/, '$1***$2');
  if (kind === 'phone') return value.slice(0, 3) + '****' + value.slice(-4);
  if (kind === 'idcard') return value.slice(0, 6) + '********' + value.slice(-4);
  if (kind === 'token' || kind === 'private-key') return value.slice(0, 6) + '***';
  if (kind === 'password') return '[value hidden]';
  if (kind === 'company') return value.slice(0, 2) + '***';
  if (kind === 'address') return value.slice(0, 4) + '…';
  return value;
}

const files = [];
walk(root, files);

const hits = [];
const seen = new Set();

files.forEach(function (full) {
  const base = path.basename(full);
  if (SKIP_FILES.has(base)) return;
  const ext = path.extname(full).toLowerCase();
  if (!TEXT_EXT.has(ext) && base.indexOf('.env') !== 0) return;

  let text;
  try {
    const buf = fs.readFileSync(full);
    if (buf.includes(0)) return;
    if (buf.length > 2 * 1024 * 1024) return;
    text = buf.toString('utf8');
  } catch (e) { return; }

  const rel = path.relative(root, full).replace(/\\/g, '/');
  text.split(/\r?\n/).forEach(function (line, index) {
    PATTERNS.forEach(function (pair) {
      const kind = pair[0];
      const re = new RegExp(pair[1].source, pair[1].flags);
      let m;
      while ((m = re.exec(line)) !== null) {
        // 变量引用、表单读取、环境变量不是硬编码凭据
        const looksLikeCode = kind === 'password' &&
          /String\(|C\.trim\(|document\.getElementById|form\.|req\.|process\.env|os\.environ|typeof /.test(line);
        if (!looksLikeCode) {
          const key = kind + '|' + rel + '|' + (index + 1) + '|' + m[0];
          if (!seen.has(key)) {
            seen.add(key);
            hits.push({ kind: kind, file: rel, line: index + 1, masked: mask(kind, m[0]) });
          }
        }
        if (re.lastIndex === m.index) re.lastIndex++;
      }
    });
  });
});

const counts = {};
hits.forEach(function (h) { counts[h.kind] = (counts[h.kind] || 0) + 1; });

console.log('扫描目录：' + root);
console.log('文件数量：' + files.length);
console.log('命中数量：' + hits.length);
console.log('按类型：' + JSON.stringify(counts));
console.log('--- 命中（脱敏，最多 60 条）---');
hits.slice(0, 60).forEach(function (h) {
  console.log(h.kind + ' | ' + h.file + ':' + h.line + ' | ' + h.masked);
});
if (hits.length > 60) {
  console.log('... 其余 ' + (hits.length - 60) + ' 条省略');
}

if (hits.length === 0) {
  console.log('未发现常见隐私模式。仍建议人工检查截图与业务数据。');
} else {
  console.log('');
  console.log('提示：address/company 可能是业务示例或误报，需要人工判断；');
  console.log('email/phone/idcard/token/private-key 命中必须在上传前处理。');
}

if (strict && hits.length > 0) process.exit(1);
