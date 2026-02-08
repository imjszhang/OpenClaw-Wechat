# OpenClaw 企业微信插件 (个人微信可对话)

> 让你的 OpenClaw AI 助手接入企业微信，通过自建应用实现智能对话。
> 接入企业微信后，可在个人微信进行对话（菜单：我的企业—微信插件，使用个人微信扫码）

## 功能特性

### 核心功能
- [x] 支持个人微信对话
- [x] 接收企业微信消息（文本、图片、语音、视频、文件、链接）
- [x] 自动调用 AI 代理处理消息
- [x] 将 AI 回复发送回企业微信用户
- [x] 消息签名验证和 AES 加密解密
- [x] Webhook URL 验证（企业微信回调配置）
- [x] access_token 自动缓存和刷新（支持多账户）

### 媒体功能
- [x] 图片消息接收和 AI 识别（Vision 能力）
- [x] 图片消息发送
- [x] 语音消息转文字（需开启企业微信语音识别）
- [x] 视频消息接收
- [x] 文件消息接收

### 用户体验
- [x] 命令系统（/help、/status、/clear）
- [x] Markdown 格式自动转换
- [x] 长消息自动分段（2048 字节限制）
- [x] API 限流保护

### 高级功能
- [x] 多账户支持
- [x] 群聊支持
- [x] Token 并发安全
- [x] Cloudflare Tunnel 自动部署（内置）

## 前置要求

1. **OpenClaw** 已安装并可正常运行（`openclaw doctor` 通过）
2. **企业微信管理后台**已创建自建应用，并获取以下凭证：
   - 企业 ID（Corp ID）
   - 应用 AgentId
   - 应用 Secret
   - 回调 Token
   - 回调 EncodingAESKey
3. **公网回调地址**可达（企业微信回调需要公网 URL）

## 安装

OpenClaw 的插件加载按以下优先级发现：

1. **配置路径** — `plugins.load.paths`（方式 1）
2. **Workspace 扩展** — `<workspace>/.openclaw/extensions/`
3. **全局扩展** — `~/.openclaw/extensions/`（方式 3 安装后的位置）
4. **内置扩展** — `<openclaw>/extensions/*`（方式 2）

### 方式一：本地路径加载（开发推荐）

直接从项目目录加载插件，无需复制或安装。适合开发调试。

1. 克隆本仓库：

```bash
git clone https://github.com/imjszhang/openclaw-wechat.git
cd openclaw-wechat
npm install
```

2. 在 OpenClaw 配置文件 `~/.openclaw/openclaw.json` 中添加插件路径：

```json
{
  "plugins": {
    "enabled": true,
    "load": {
      "paths": [
        "/path/to/openclaw-wechat"
      ]
    },
    "entries": {
      "wecom": {
        "enabled": true,
        "config": {}
      }
    }
  }
}
```

> **说明**：请将路径替换为你的实际项目路径（Windows 使用反斜杠或正斜杠均可，如 `D:\\github\\my\\openclaw-wechat` 或 `D:/github/my/openclaw-wechat`）。

3. 重启 Gateway：

```bash
openclaw gateway restart
```

### 方式二：集成到 extensions 目录（贡献上游）

将插件作为内置扩展放入 openclaw 仓库，适合提交 PR 到上游。

1. 复制插件到 extensions 目录：

```bash
cp -r ~/.openclaw/workspace/projects/OpenClaw-Wechat <openclaw-repo>/extensions/wecom
```

2. 安装依赖：

```bash
cd <openclaw-repo>
pnpm install
```

3. 重启 Gateway：

```bash
openclaw gateway restart
```

### 方式三：npm 包安装（生产推荐）

将插件发布为 npm 包后，用户通过 CLI 一键安装。

```bash
openclaw plugins install @openclaw/wecom
```

插件会被安装到 `~/.openclaw/extensions/` 目录下并自动被发现。

## 配置

### 第一步：创建企业微信自建应用

1. 登录 [企业微信管理后台](https://work.weixin.qq.com/)
2. 进入 **应用管理** → **自建** → **创建应用**
3. 填写应用名称、Logo、可见范围等信息
4. 创建完成后，记录以下信息：
   - **AgentId**：应用的 AgentId
   - **Secret**：应用的 Secret

### 第二步：获取企业信息

在 **我的企业** → **企业信息** 页面底部找到 **企业ID**。

### 第三步：配置接收消息

1. 进入应用设置 → **功能** → **接收消息** → **设置API接收**
2. 填写：
   - **URL**: `https://你的域名:端口/wecom/callback`（如果使用 Cloudflare Tunnel 自动部署，URL 会在启动后显示）
   - **Token**: 自定义或自动生成
   - **EncodingAESKey**: 自定义或自动生成
3. 先不要保存！需要先启动 OpenClaw 服务并配置好回调 URL

### 第四步：配置企业可信 IP

企业微信要求调用 API（如发送消息）的服务器 IP 必须在应用的可信 IP 列表中，否则会返回错误码 `60020`（`not allow to access from your ip`）。

> **注意**：这里需要填写的是**运行 OpenClaw 的服务器的公网出口 IP**，不是你个人设备的 IP。收消息走的是 Cloudflare Tunnel / Webhook 推送（不受此限制），但发消息时服务器需要主动调用企业微信 API，企业微信会校验来源 IP。

**获取服务器公网 IP：**

```bash
curl -s https://ifconfig.me
# 或
curl -s https://api.ipify.org
```

**设置步骤：**

1. 进入应用设置页面
2. 找到 **企业可信IP** 配置项
3. 将服务器的公网出口 IP 添加进去
4. 保存

### 第五步：配置 OpenClaw

在 `~/.openclaw/openclaw.json` 中配置渠道：

```json
{
  "plugins": {
    "enabled": true,
    "load": {
      "paths": ["<插件路径>"]
    },
    "entries": {
      "wecom": {
        "enabled": true,
        "config": {}
      }
    }
  },
  "channels": {
    "wecom": {
      "corpId": "${WECOM_CORP_ID}",
      "corpSecret": "${WECOM_CORP_SECRET}",
      "agentId": "${WECOM_AGENT_ID}",
      "callbackToken": "${WECOM_CALLBACK_TOKEN}",
      "callbackAesKey": "${WECOM_CALLBACK_AES_KEY}",
      "webhookPath": "/wecom/callback"
    }
  }
}
```

> **说明**：`channels.wecom` 中的值使用 `${ENV_VAR}` 语法引用环境变量，也可以直接填写明文值。

**配置环境变量**（推荐）：

在 `~/.openclaw/.env` 中添加企业微信凭证：

```env
WECOM_CORP_ID=你的企业ID
WECOM_AGENT_ID=你的应用AgentId
WECOM_CORP_SECRET=你的应用Secret
WECOM_CALLBACK_TOKEN=你的回调Token
WECOM_CALLBACK_AES_KEY=你的回调AESKey
```

#### 多账户配置

支持配置多个企业微信账户：

```json
{
  "channels": {
    "wecom": {
      "corpId": "默认账户企业ID",
      "corpSecret": "默认账户Secret",
      "agentId": 1000001,
      "callbackToken": "默认账户Token",
      "callbackAesKey": "默认账户AESKey",
      "accounts": {
        "sales": {
          "corpId": "销售账户企业ID",
          "corpSecret": "销售账户Secret",
          "agentId": 1000002,
          "callbackToken": "销售账户Token",
          "callbackAesKey": "销售账户AESKey"
        }
      }
    }
  }
}
```

### 第六步：配置公网访问

企业微信需要能够访问你的回调 URL。推荐使用插件内置的 **Cloudflare Tunnel 自动部署**功能。

#### 方案 A：Cloudflare Tunnel 自动部署（推荐）

插件内置了 Cloudflare Tunnel 自动化集成，只需在配置中填写 Cloudflare 凭证，插件启动时会自动完成以下操作：

1. 通过 Cloudflare API 创建/复用隧道
2. 配置 ingress 规则（仅暴露 `/wecom/callback` 路径，其他路径返回 403）
3. 创建/更新 DNS CNAME 记录
4. 启动 `cloudflared` 子进程
5. 健康检查确认隧道就绪

**前置条件：**

1. **安装 cloudflared**
   - Windows: `winget install Cloudflare.cloudflared`
   - macOS: `brew install cloudflared`
   - Linux: `apt install cloudflared` 或从 [官方下载页](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) 获取

2. **创建 Cloudflare API Token**
   - 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)
   - 点击右上角头像 → **My Profile** → **API Tokens**
   - 点击 **Create Token** → **Create Custom Token**
   - 配置权限：
     - Account → Cloudflare Tunnel → Edit
     - Zone → DNS → Edit
   - 配置账户和域名范围后创建 Token（**请立即复制保存**）

3. **获取 Account ID 和 Zone ID**
   - Account ID：Dashboard URL 中可见，或选择域名 → 右侧栏 API 区域
   - Zone ID：选择域名 → Overview 页 → 右下方 API 区域

4. **准备域名** — 一个已在 Cloudflare 管理的域名（如 `example.com`）

**配置方法：**

1. 在 `~/.openclaw/.env` 中添加：

```env
# Cloudflare Tunnel
CF_API_TOKEN=你的Cloudflare_API_Token
CF_ACCOUNT_ID=你的Cloudflare_Account_ID
CF_ZONE_ID=你的域名Zone_ID
```

2. 在 `~/.openclaw/openclaw.json` 的 `channels.wecom` 中添加 `tunnel` 配置：

```json
{
  "channels": {
    "wecom": {
      "corpId": "${WECOM_CORP_ID}",
      "corpSecret": "${WECOM_CORP_SECRET}",
      "agentId": "${WECOM_AGENT_ID}",
      "callbackToken": "${WECOM_CALLBACK_TOKEN}",
      "callbackAesKey": "${WECOM_CALLBACK_AES_KEY}",
      "webhookPath": "/wecom/callback",
      "tunnel": {
        "enabled": true,
        "cloudflare": {
          "apiToken": "${CF_API_TOKEN}",
          "accountId": "${CF_ACCOUNT_ID}",
          "zoneId": "${CF_ZONE_ID}",
          "hostname": "wecom.example.com"
        }
      }
    }
  }
}
```

3. 重启 Gateway：

```bash
openclaw gateway restart
```

启动后日志中应显示：

```
wecom: tunnel service registered
wecom-tunnel: cloudflared found (version=2024.x.x, path=cloudflared)
wecom-tunnel: tunnel created (id=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)
wecom-tunnel: configuring ingress (hostname=wecom.example.com, path=^/wecom/callback$, port=18789)
wecom-tunnel: DNS record ready (recordId=...)
wecom-tunnel: cloudflared started (pid=12345)
wecom-tunnel: tunnel ready → https://wecom.example.com/wecom/callback
```

4. 在企业微信后台填写回调 URL：

```
https://wecom.example.com/wecom/callback
```

**安全特性：**

- **路径过滤** — Ingress 规则仅转发 `/wecom/callback`，其他路径返回 HTTP 403
- **API Token 保护** — Token 通过环境变量引用，不明文存储
- **自动恢复** — `cloudflared` 进程崩溃后自动重启
- **资源复用** — 停止时不删除 Cloudflare 上的隧道和 DNS 记录

#### 方案 B：手动配置 Cloudflare Tunnel

如果不使用自动部署，可以手动配置：

```bash
# 安装 cloudflared
brew install cloudflared  # macOS
# 或 winget install Cloudflare.cloudflared  # Windows

# 创建隧道
cloudflared tunnel create openclaw

# 配置隧道路由
cloudflared tunnel route dns openclaw 你的域名

# 启动隧道
cloudflared tunnel run openclaw
```

#### 方案 C：其他公网部署方案

- **直接公网服务器**：适用于有公网 IP 的云服务器
- **反向代理（Nginx/Caddy）**：推荐生产环境，使用 HTTPS
- **内网穿透（ngrok/frp）**：适合开发调试，地址通常临时

### 第七步：启动并验证

1. 重启 OpenClaw Gateway：

```bash
openclaw gateway restart
```

2. 检查插件是否加载：

```bash
openclaw plugins list
```

3. 查看日志确认回调 URL：

```bash
openclaw logs -f | grep wecom
```

4. 回到企业微信管理后台，填写回调 URL 并点击保存
5. 如果验证通过，配置完成！

## 使用

配置完成后，企业微信用户可以直接向应用发送消息：

1. 在企业微信中找到你创建的应用
2. 发送文字、图片或语音消息
3. AI 会自动回复

### 命令系统

| 命令 | 说明 |
|------|------|
| `/help` | 显示帮助信息 |
| `/status` | 查看系统状态（含账户信息和 Cloudflare Tunnel 状态） |
| `/clear` | 清除会话历史 |

### 支持的消息类型

| 类型 | 接收 | 发送 | 说明 |
|------|------|------|------|
| 文本 | ✅ | ✅ | 完全支持，自动分段 |
| 图片 | ✅ | ✅ | 支持 Vision 识别 |
| 语音 | ✅ | ❌ | 需开启企业微信语音识别 |
| 视频 | ✅ | ❌ | 接收保存到临时目录 |
| 文件 | ✅ | ❌ | 接收保存到临时目录 |
| 链接 | ✅ | ❌ | 接收并提取链接信息 |

## 配置项说明

### 最小配置

```json
{
  "plugins": {
    "enabled": true,
    "load": {
      "paths": ["<插件路径>"]
    },
    "entries": {
      "wecom": { "enabled": true }
    }
  },
  "channels": {
    "wecom": {
      "corpId": "ww1234567890",
      "corpSecret": "your-secret",
      "agentId": "1000002",
      "callbackToken": "your-token",
      "callbackAesKey": "your-aes-key"
    }
  }
}
```

### 完整配置（含 Cloudflare Tunnel）

```json
{
  "channels": {
    "wecom": {
      "corpId": "${WECOM_CORP_ID}",
      "corpSecret": "${WECOM_CORP_SECRET}",
      "agentId": "${WECOM_AGENT_ID}",
      "callbackToken": "${WECOM_CALLBACK_TOKEN}",
      "callbackAesKey": "${WECOM_CALLBACK_AES_KEY}",
      "webhookPath": "/wecom/callback",
      "enabled": true,
      "allowFrom": ["UserID1", "UserID2"],
      "tunnel": {
        "enabled": true,
        "cloudflare": {
          "apiToken": "${CF_API_TOKEN}",
          "accountId": "${CF_ACCOUNT_ID}",
          "zoneId": "${CF_ZONE_ID}",
          "hostname": "wecom.example.com"
        }
      },
      "accounts": {
        "second-app": {
          "corpId": "ww0987654321",
          "corpSecret": "another-secret",
          "agentId": "1000003",
          "callbackToken": "another-token",
          "callbackAesKey": "another-aes-key"
        }
      }
    }
  }
}
```

### 配置项说明

| 配置键 (channels.wecom) | 必填 | 说明 |
|--------------------------|------|------|
| `corpId` | 是 | 企业微信企业ID |
| `corpSecret` | 是 | 自建应用的 Secret |
| `agentId` | 是 | 自建应用的 AgentId |
| `callbackToken` | 是 | 回调配置的 Token |
| `callbackAesKey` | 是 | 回调配置的 EncodingAESKey |
| `webhookPath` | 否 | Webhook 路径，默认 `/wecom/callback` |
| `enabled` | 否 | 是否启用，默认 `true` |
| `allowFrom` | 否 | 允许发消息的用户 ID 列表 |
| `tunnel` | 否 | Cloudflare Tunnel 自动部署配置 |
| `accounts` | 否 | 多账户配置 |

### 配置优先级

插件解析配置的优先级（从高到低）：

1. `channels.wecom`（主配置）
2. `channels.wecom.accounts[accountId]`（多账号配置）
3. `env.vars`（OpenClaw 配置中的环境变量）
4. `process.env`（系统环境变量 / `.env` 文件）

## 项目结构

```
OpenClaw-Wechat/
├── index.ts                  # 插件入口
├── openclaw.plugin.json      # 插件清单
├── package.json              # 包配置（含 openclaw 元数据）
├── README.md
├── CHANGELOG.md
├── .env.example
└── src/
    ├── accounts.ts           # 配置解析与多账号管理
    ├── channel.ts            # ChannelPlugin 接口实现
    ├── commands.ts           # 内置命令（/help, /status, /clear）
    ├── config-schema.ts      # Zod 配置校验
    ├── crypto.ts             # 加解密与签名验证
    ├── media.ts              # 媒体上传下载 & access_token 管理
    ├── monitor.ts            # Webhook 回调路由注册与处理
    ├── process.ts            # 入站消息处理与 AI 分发
    ├── rate-limiter.ts       # API 频率限制器
    ├── runtime.ts            # 运行时实例管理
    ├── send.ts               # 出站消息发送
    ├── text.ts               # 文本工具（Markdown 转换、分片）
    ├── types.ts              # TypeScript 类型定义
    └── tunnel/               # Cloudflare Tunnel 自动化
        ├── index.ts          # Tunnel Service 编排（start/stop 生命周期）
        ├── cloudflare-api.ts # Cloudflare REST API 封装
        ├── process.ts        # cloudflared 子进程管理
        ├── state.ts          # 隧道状态持久化
        └── detect.ts         # cloudflared 安装检测
```

## 验证部署

### 1. 检查插件加载

启动 Gateway 后查看日志，应看到类似输出：

```
wecom: config loaded (corpId=ww123456...)
```

如果看到以下警告，说明配置未正确加载：

```
wecom: no configuration found (check channels.wecom in config)
```

### 2. 测试 URL 验证

手动向回调 URL 发送 GET 请求，应返回 echostr：

```bash
curl "http://localhost:3000/wecom/callback?msg_signature=xxx&timestamp=xxx&nonce=xxx&echostr=xxx"
```

### 3. 测试消息收发

在企业微信中向应用发送一条消息，Gateway 日志应显示消息处理记录。

### 4. 测试内置命令

在企业微信中发送：

- `/help` — 显示帮助信息
- `/status` — 显示系统状态（包括 Cloudflare Tunnel 状态）
- `/clear` — 清除当前会话

## 故障排查

### 回调验证失败

1. 检查 URL 是否可公网访问：

```bash
curl https://你的域名/wecom/callback
# 应返回 "wecom webhook ok"
```

2. 检查配置是否正确：
   - `webhookPath` 配置是否与企业微信后台一致（默认 `/wecom/callback`）
   - `callbackToken` 和 `callbackAesKey` 是否与企业微信后台**完全一致**（不能有多余空格）
   - Gateway 是否已启动并监听正确端口

3. 查看 OpenClaw 日志：

```bash
openclaw logs -f | grep wecom
```

4. 如果使用反向代理，确认代理路径转发正确
5. 验证超时：企业微信要求 1 秒内返回，检查网络延迟

### 消息没有回复

1. 检查日志中是否有 `wecom inbound` 记录
2. 确认 AI 模型配置正确
3. 检查是否有错误日志
4. 确认企业可信 IP 已配置（见配置步骤第四步）

### 收到消息但回复失败，报错 errcode 60020

错误 `60020`（`not allow to access from your ip`）表示服务器的公网出口 IP 不在应用的**企业可信 IP** 列表中。

收消息走的是 Webhook 推送（企业微信 → Cloudflare Tunnel → 服务器），不受 IP 限制；但发送回复时，服务器需要主动调用企业微信 API，企业微信会校验来源 IP。

**解决方法：**

1. 在服务器上执行 `curl -s https://ifconfig.me` 获取公网出口 IP
2. 在企业微信管理后台 → 应用设置 → **企业可信IP** 中添加该 IP
3. 无需重启 Gateway，再次发消息即可生效

### access_token 获取失败

1. 确认 `corpId` 和 `corpSecret` 配置正确
2. 检查应用的可见范围是否包含测试用户
3. 确认服务器能访问 `qyapi.weixin.qq.com`

### 企业微信重复推送同一条消息

企业微信在 5 秒内收不到 HTTP 200 响应会重试（最多 3 次）。插件已采用"先 ACK 再处理"策略（收到消息后立即返回 `200 "success"`，然后异步处理），正常情况下不会触发重试。如果仍然重复，检查：

- 网络延迟是否过高
- 反向代理超时设置是否合理（建议 `proxy_read_timeout 10s`）

### Cloudflare Tunnel 相关问题

| 问题 | 排查方法 |
|------|----------|
| `cloudflared not found` | 确认已安装 cloudflared 并在 PATH 中，或在配置中指定 `cloudflaredPath` |
| `Cloudflare API error` | 检查 API Token 权限是否包含 Tunnel:Edit 和 DNS:Edit |
| 隧道无连接 | 查看 cloudflared 日志输出（`cloudflared:` 前缀），检查网络连接 |
| DNS 未生效 | Cloudflare DNS 通常秒级生效，如使用自定义 DNS 可能需要等待 TTL |

### 消息发送超过 2048 字节被截断

这是企业微信的限制。插件已内置自动分片功能，会在段落、换行符、句号等自然断点处分割长消息。

### 如何查看插件详细日志

启动 Gateway 时使用 verbose 模式：

```bash
openclaw gateway --verbose
```

### 配置了环境变量但插件读不到

确认环境变量写在 `~/.openclaw/.env` 文件中（而非系统环境变量或其他 `.env` 文件），且变量名与 `${...}` 引用一致。

## 技术实现

### 消息加解密

- **加密算法**：AES-256-CBC
- **AES Key**：`Base64Decode(EncodingAESKey + "=")` → 32 字节
- **IV 向量**：AES Key 的前 16 字节
- **填充方式**：PKCS#7，填充到 32 字节的倍数
- **签名算法**：`SHA1(sort([token, timestamp, nonce, encrypt]).join(""))`

### 回调 API 协议

企业微信采用 **Webhook 推送模式**：用户在企业微信中发消息时，企业微信服务器主动将加密后的消息 POST 到你预先注册的回调 URL。

**阶段 1：URL 验证（GET）**

在企业微信管理后台保存回调配置时，企业微信会发送一个 GET 请求来验证你的服务器是否就绪：

```
GET /wecom/callback?msg_signature=XXXX&timestamp=1403610513&nonce=nonce&echostr=加密的随机字符串
```

服务器处理流程：
1. **验签** — 将 `token`、`timestamp`、`nonce`、`echostr` 四个值按字典序排序后拼接，做 SHA1 哈希，与 `msg_signature` 比对
2. **解密** — 使用 `EncodingAESKey` 对 `echostr` 做 AES-256-CBC 解密
3. **返回** — 将解密后的明文**原样返回**（HTTP 200 + 明文内容）

**阶段 2：消息接收（POST）**

URL 验证通过后，用户每次在企业微信中向应用发消息，企业微信都会向回调 URL 发送 POST 请求：

```
POST /wecom/callback?msg_signature=XXXX&timestamp=1403610513&nonce=nonce
Content-Type: text/xml

<xml>
   <ToUserName><![CDATA[企业CorpID]]></ToUserName>
   <AgentID><![CDATA[应用AgentId]]></AgentID>
   <Encrypt><![CDATA[加密的消息体]]></Encrypt>
</xml>
```

服务器处理流程：
1. **读取 XML 请求体** — 解析外层 XML，提取 `Encrypt` 字段
2. **验签** — 与 GET 相同，使用 `token`、`timestamp`、`nonce`、`Encrypt` 计算签名并比对
3. **快速应答** — **必须在 5 秒内**返回 HTTP 200（否则企业微信会重试，共 3 次）
4. **解密** — 用 `EncodingAESKey` 解密 `Encrypt` 得到明文 XML
5. **异步处理** — 解析明文中的消息内容，交给 AI Agent 处理

### 其他技术特性

- **异步处理**：消息接收后立即返回 200，异步调用 AI 处理
- **Token 缓存**：access_token 按账户隔离缓存，过期前 1 分钟刷新
- **并发安全**：Promise 锁防止重复刷新 token
- **API 限流**：RateLimiter 控制并发和频率
- **Cloudflare Tunnel 集成**：自动创建隧道、配置 DNS、管理进程生命周期

## 版本历史

查看 [CHANGELOG.md](./CHANGELOG.md) 了解完整版本历史。

## 相关链接

**OpenClaw 文档：**

- [OpenClaw](https://github.com/anthropics/openclaw)
- [部署指南](./docs/channels/wecom-plugin-deployment-guide.md) — 完整的部署和配置说明

**企业微信官方文档：**

- [接收消息与事件 - 概述](https://developer.work.weixin.qq.com/document/10514) — 接收消息 API 入口
- [回调配置（企业内部开发）](https://developer.work.weixin.qq.com/document/path/90930) — 自建应用回调配置指南
- [加解密方案说明](https://developer.work.weixin.qq.com/document/path/90968) — AES 加解密与签名校验技术文档
- [消息格式](https://developer.work.weixin.qq.com/document/path/90239) — 各类消息的 XML 格式定义
- [发送应用消息](https://developer.work.weixin.qq.com/document/path/90236) — 主动推送消息 API
- [上传临时素材](https://developer.work.weixin.qq.com/document/path/90253) — 媒体文件上传 API
- [获取企业微信回调 IP 段](https://developer.work.weixin.qq.com/document/path/92521) — 用于防火墙白名单配置

## 许可证

MIT

## 贡献

欢迎提交 Issue 和 Pull Request！

## 致谢

本项目基于 [dingxiang-me/OpenClaw-Wechat](https://github.com/dingxiang-me/OpenClaw-Wechat) 进行改进和扩展，感谢原项目的贡献！

当前项目地址：[imjszhang/openclaw-wechat](https://github.com/imjszhang/openclaw-wechat)
