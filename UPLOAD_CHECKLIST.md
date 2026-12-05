# 上传前检查清单（隐私与安全）

> 适用：本仓库以及任何要推到公开 GitHub 的项目。每次 `git push` 前逐项过一遍。

## 0. 一句话原则

**只上传源码和必要文档；提交身份用 noreply；示例数据必须虚构；密钥永不入库。**

---

## 1. 提交身份：不要暴露真实姓名和邮箱

```powershell
git config user.name  "your-handle"
git config user.email "<你的 GitHub noreply 地址>"
```

- 昵称用英文或代号，不要用真实姓名、手机号、公司名；
- 邮箱用 GitHub 的 noreply 地址（GitHub → Settings → Emails 里可以看到完整格式，通常带数字 ID）；
- 检查历史里是否还有旧身份：

```powershell
git log --format="%an <%ae>" | Sort-Object -Unique
```

如果出现真实邮箱，按第 6 节重写历史，不要只改最新一次提交。

---

## 2. 绝对不能提交的内容

| 类型 | 例子 | 处理 |
|---|---|---|
| 依赖与构建产物 | `node_modules/`、`dist/`、`release/`、`build/` | 写进 `.gitignore` |
| 密钥与凭据 | `.env`、`*.pem`、`*.key`、`id_rsa`、云厂商 AK/SK | 永不入库，用 `.env.example` 占位 |
| 真实业务数据 | 客户名单、合同、台账、报价、发票、数据库 | 用虚构示例替代 |
| 个人信息 | 真实姓名、手机号、身份证、家庭住址、邮箱 | 打码或替换为示例 |
| 内部信息 | 内网 IP、服务器地址、内部系统截图 | 删除或改成 `192.0.2.x` 之类保留地址 |
| 日志与导出 | `*.log`、导出 CSV、临时文件 | 加进 `.gitignore` |

---

## 3. 上传前 60 秒检查

```powershell
# 1) 看将要提交什么、有没有大文件
git status --short
git ls-files | ForEach-Object { if ((Get-Item $_).Length -gt 10MB) { $_ } }

# 2) 看历史里的作者邮箱
git log --format="%an <%ae>" | Sort-Object -Unique

# 3) 跑隐私扫描（本仓库自带）
node scripts/check-privacy.js .
node scripts/check-privacy.js . --strict   # 有命中时返回非 0，适合放进 CI

# 4) 查明显的密钥特征
git grep -n -E "ghp_|github_pat_|-----BEGIN .*PRIVATE KEY-----|AKIA[0-9A-Z]{16}"

# 5) 查不该存在的配置文件
git ls-files | Select-String -Pattern "\.env$|\.pem$|\.key$|\.pfx$|\.p12$"
```

`check-privacy.js` 会扫描：邮箱、手机号、身份证、私钥、Token、密码赋值、内网 IP、中文地址、公司名。输出是脱敏的，只显示位置和掩码。

---

## 4. 示例数据规范

示例文件里的每个字段都当作公开内容来写：

- 公司名：用「甲公司 / 乙公司 / 丙公司」，或明显虚构的名称；
- 统一社会信用代码：用占位，例如 `91310000MA1K3XXXX1`，不要填真实 18 位代码；
- 地址：用「某地」，不要写真实门牌；
- 人名：用「张三 / 李四」或角色名（采购负责人、财务）；
- 电话、邮箱：用 `138****0000`、`example[at]example[dot]com`；
- 金额、日期：可以真实结构，但不要对应真实合同编号。

---

## 5. 截图与文档

- 截图前先切到虚构示例任务；
- 打码头像、邮箱、手机号、地址、公司名；
- 不要截到浏览器标签、书签栏、通知、账号菜单；
- 文档里的修订记录、作者属性（Word 的“作者/最后修改者”）也要检查。

---

## 6. 已经泄露了怎么办

1. **先止损**：立即到对应平台撤销 Token / 删除密钥 / 改密码；
2. **从历史移除**（只删最新提交不够，旧提交仍可访问）：

```powershell
# 推荐 git-filter-repo（需单独安装）
git filter-repo --path path/to/secret.env --invert-paths

# 或 BFG
java -jar bfg.jar --delete-files secret.env
git reflog expire --expire=now --all
git gc --prune=now --aggressive
```

3. **强制推送**：

```powershell
git push --force-with-lease origin main
```

4. **清理引用**：删除旧分支、旧 tag、fork、Release 附件；
5. 如果密钥已经暴露，重写历史也不能替代“撤销密钥”。

---

## 7. 本仓库的具体约定

- `.gitignore` 已排除 `node_modules/`、`dist/`、`release/`；
- 提交身份统一为 `boyd <你的 noreply 地址>`；
- 桌面版通过 GitHub Release 发布，不进入 git；
- 内置示例任务中的人名、公司名均为虚构；
- 上传前运行 `node scripts/check-privacy.js . --strict`。

---

## 8. 勾选

- [ ] `git status` 里没有 `.env`、数据库、日志、构建产物
- [ ] `git log` 里没有真实邮箱或真实姓名
- [ ] `check-privacy.js` 没有 email / phone / idcard / token / private-key 命中
- [ ] 示例数据里的公司、地址、人名都是虚构的
- [ ] 截图已打码或使用虚构数据
- [ ] 没有把 Token、私钥、密码写进代码或文档
- [ ] 大文件走 Release，不进 git
