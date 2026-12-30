# 飞书应用配置清单

这一步必须由当前企业的飞书管理员或应用管理员完成。仓库无法替企业账号创建 App ID 和 App Secret，也不会要求把 App Secret 发到聊天中。

## 创建企业自建应用

1. 打开飞书开放平台开发者后台
2. 创建企业自建应用
3. 记录“凭证与基础信息”中的 App ID 和 App Secret
4. 在应用可用范围中加入催拍人和联调负责人

## 配置 OAuth 登录

在应用安全设置中加入完整重定向地址：

```text
http://localhost:18888/oauth/callback
```

在权限管理中申请用户身份读取权限：

```text
auth:user.id:read
```

程序会使用 OAuth 授权码流程、PKCE 和 state 校验。授权成功后自动取得当前用户的 Open ID、姓名和租户标识。

## 配置机器人消息

根据飞书后台的权限名称申请以下能力：

- 机器人发送消息
- 机器人在指定群聊中发消息，机器人需要先加入负责人群
- 群聊消息中按 `open_id` @ 已授权负责人
- 接收 `im.message.receive_v1` 事件
- 卡片交互回调 `card.action.trigger`

事件订阅使用程序的长连接模式，不需要把本机端口暴露到公网。

## 本地首次启动

终端 A 保持数据源运行：

```cmd
cd /d "D:\my_project\业务支持中心催发项目\Automated-Payment-Reminder-System"
npm run source:local
```

终端 B 首次配置并启动：

```cmd
cd /d "D:\my_project\业务支持中心催发项目\Automated-Payment-Reminder-System"
npm run live:local
```

填写 App ID、App Secret。Tenant Key 可以留空，OAuth 登录成功后会自动保存。数据源填写：

```text
http://127.0.0.1:18765/source
```

负责人群聊 ID 可以先留空。启动后在“接入与运行”页面填写 `chat_id`，或者在 `live:local` 启动脚本中输入。群聊 ID 只作为发送目标保存，不代表业务授权。负责人是否可以查看区域数据仍以风控看台中的飞书 `open_id` 为准。

首次启动成功后关闭工作台，后续直接执行：

```cmd
npm start
```

进入“安全风控看台”，点击“飞书授权登录”。授权成功后，选择区域并保存授权。

## 真实验收

- 授权用户 Open ID 自动填入授权表单
- 区域 A 负责人只能查询区域 A
- 未授权账号收到无权限结果
- 停用授权后旧卡片不能继续读取数据
- 卡片点击不会访问内网地址
- 群聊只收到通用提醒和 @，不出现区域名称、门店、点位和数量
- 每位负责人收到一条私聊查看卡片，点击后只返回本人授权区域
- 审核批次只发送一次
