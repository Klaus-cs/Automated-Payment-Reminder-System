# 催拍工作台 MVP

方案 A 的 Windows 桌面 MVP。催拍人使用工作台管理数据、区域白名单、排期和审核，区域负责人使用企业飞书机器人查询本人区域。

## 当前交付

- Electron + Vue 3 + TypeScript 桌面工作台
- SQLite 本地授权、快照、批次和审计日志
- 飞书企业自建应用长连接接收单聊与卡片回调
- 飞书 Open ID 白名单及区域隔离
- 本月断档与待补拍统计
- 每日排期、数据四小时有效期检查
- 测试批次、一次审核、逐人发送和防重复记录
- 演示模式默认不连接飞书、不发送真实消息
- Windows NSIS 安装包构建配置

## 本地开发

~~~powershell
npm install
npm test
npm run typecheck
npm run build
npm run smoke
npm run ui-smoke
npm run pack
~~~

`npm run pack` 会在 `release/` 生成 Windows 安装程序。当前没有代码签名证书，安装包启动时会显示系统的未签名提示。

## 演示模式

默认使用脱敏演示数据和四位模拟负责人，不会连接飞书，也不会发送消息。

~~~powershell
npm start
~~~

演示工作台中的“生成今日批次”和“审核通过并发送”只生成 `demo-*` 发送记录。

## 飞书联调模式

仅在公司已批准的测试应用和测试账号上使用。不要把应用密钥提交到仓库。

PowerShell 示例：

~~~powershell
$env:FEISHU_MODE="live"
$env:FEISHU_APP_ID="cli_由管理员提供"
$env:FEISHU_APP_SECRET="由管理员安全注入"
$env:SOURCE_URL="http://内网配置地址/只读数据接口"
$env:SOURCE_AUTH="可选的只读授权值"
npm start
~~~

飞书应用需要由管理员配置机器人能力、最小消息权限、`im.message.receive_v1` 事件、`card.action.trigger` 回调和试点人员可用范围。正式联调时还需要：

1. 确认两名区域负责人的 Open ID。
2. 在风控看台核准一人一区的区域关系。
3. 先使用测试群提示和脱敏数据。
4. 验证未授权、停用、换人和跨区域查询均拒绝。
5. 验证一次审核后每位负责人最多收到一条正式提醒。

## 安全边界

- 应用默认只监听飞书出站长连接，不开放本机 HTTP 服务。
- 原始数据源地址只通过运行环境注入，不能写进公开代码。
- 飞书应用密钥不进入安装包、日志、SQLite 业务表或卡片。
- 发送前重新校验数据时效、授权版本和当日发送记录。
- 发送结果未知时不自动重发。
- 历史飞书消息可能由企业保留，停用只能阻止后续查询，不能保证收回已截图内容。

## 已知 MVP 限制

- 当前界面仅提供每天排期，周次和单日例外暂未接入界面。
- WorkBuddy Skill 只在后续迭代接入，核心流程不依赖模型。
- 真实内网接口字段和飞书企业权限尚未联调。
- SQLite 使用 Electron 目标运行时验证，开发机的 Node.js 测试只覆盖业务规则。
- 当前没有代码签名证书和自动更新服务。
