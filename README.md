<p align="center"><img src="docs/logo.png" width="120" alt="logo" /></p>

# 开源小系统 06 · 虚拟打印工坊（直播互动打印机）

> 观众点赞 / 评论 / 送礼 → 排队 → 3D 打印机逐层「打印」出带头像昵称的徽章 → 机械臂取件 → 传送带展示。
> 礼物分 5 档特效（运镜、徽章材质、图标雨、五彩灯、暗场聚光、烟花、感谢横幅），还有点赞能量、限时挑战、连击外观、里程碑纪念款、礼物榜、暖场。
> 纯网页 Three.js 渲染，零依赖 Node 服务，直播软件「窗口采集」即可推流。

- 🔗 在线演示：https://xiaozhuangping-cpu.github.io/oss-06-live-print/ （自动模拟观众互动；右侧面板可以手动送礼）
- 📱 直播竖屏画面：https://xiaozhuangping-cpu.github.io/oss-06-live-print/?live=1 （电脑横屏加 `&layout=pc`）
- 🤖 代码由 **Claude Opus 5.5**（Anthropic，模型 ID `claude-opus-5-5`）在 Claude Code 中生成，见 [关于代码](#-关于代码)
- 🧩 不想看文档？跳到 [一键 AI 部署提示词](#-一键-ai-部署提示词)

<img src="docs/screenshot.jpg" width="360" alt="直播竖屏画面" />

## 快速开始

```bash
git clone https://github.com/xiaozhuangping-cpu/oss-06-live-print.git
cd oss-06-live-print
node server.js        # 零依赖，Node 18+；打开 http://localhost:5178
npm test              # 排队调度、挑战、暖场、事件接口的单测
```

- `http://localhost:5178/` ：左边画面 + 右边事件模拟器（调试用）。
- `http://localhost:5178/?live=1` ：直播输出画面（无模拟器），直播伴侣 / OBS 里窗口采集或网页来源，竖屏建议 1080×1920。
- `http://localhost:5178/control.html` ：本地控制台。
- 双击 `打开直播画面.command`（Windows：`.bat`）用无地址栏窗口打开直播画面。

## 接入真实互动

开源版**不包含**任何解析直播平台网页 / 私有协议的代码。支持两种接入方式：

### 1. 通用事件接口（推荐，最简单）

任何能拿到互动的工具（你自己的弹幕程序、直播助手软件、机器人）把事件 POST 过来即可：

```bash
curl -X POST http://localhost:5178/event -H 'Content-Type: application/json' \
  -d '{"giftId":"xiaoxinxin","user":{"id":"u1","name":"路过的猫","avatar":"https://…/a.jpg"},"count":3}'
```

- 可以一次传数组。`giftId` 见 `public/gifts.js`（`like`、`enter`、`comment666`、`commentStyle`、`follow`、`share`、`xiaoxinxin`、`renqipiao`、`bangbangtang`、`xianhua`、`coin5`、`coin100` …）。
- 设了 `.env` 的 `ADMIN_KEY` 后需要带请求头 `x-admin-key`，防止别人塞假事件。

### 2. 抖音开放平台 · 直播玩法（官方）

`douyin/` 里实现了官方数据推送的验签、字段映射、去重和直播会话接口。在开放平台申请直播玩法并开通数据能力后，把 AppID / Secret 填进 `.env`，推送回调地址指向 `https://你的域名/douyin/callback`。本地联调可用 `node scripts/mock-push.js` 模拟带签名的推送。

## 玩法一览

| 玩法 | 说明 | 改哪里 |
|---|---|---|
| 礼物分档 | 5 档特效，付费按档位插队，同一礼物连击合并升档 | `public/gifts.js` |
| 排队调度 | 免费互动去重 + 冷却，每 3 个付费保底 1 个免费，打印时长随队伍长度自适应 | `public/queue.js`（有单测） |
| 点赞能量 | 攒满 500 → 五彩灯 + 小熊欢呼 + 全场助力纪念牌 | `gifts.js` 的 `energy` |
| 评论换款 | 评论含「金色 / 粉色 / 蓝色 / 猫耳 / 皇冠」换徽章款式 | `gifts.js` 的 `COMMENT_STYLES` |
| 限时挑战 | 60 秒点赞 N 下 / N 人评论 666 / 90 秒 N 份礼物，目标按热度自动定 | `public/challenge.js` |
| 连击外观 | 3 连翅膀、10 连光环、30 连金色、66 连彩虹流光 | `gifts.js` 的 `COMBO_LOOKS` |
| 里程碑纪念款 | 当天第 100 / 520 / 666 / 1000… 张打成限定款 | `gifts.js` 的 `MILESTONES` |
| 礼物榜 | 左下领奖台，按当天送礼积分排前三 | `public/podium.js` |
| 暖场 | 20 秒没互动：机械臂巡检、LED 播报实时数据、镜头巡游 | `public/warmup.js` |
| 昼夜 | 18:00–6:00 自动夜景 + 月光 + 夜晚配乐；`?time=day/night` 强制 | `public/scene-art.js` |
| 背景音乐 | WebAudio 实时合成的原创小循环，无版权素材 | `public/bgm.js` |

常用网址参数：`?live=1` 直播输出、`&layout=pc` 横屏、`&safe=8` 四边留白、`?fps=60`、`?perf=1` 显示帧率、`?bgm=0` 关音乐、`?preset=0` 关开场预置、`?challenge=0` 关自动挑战、`?demo` 模拟观众。

## 语音播报（可选）

画面会尝试加载 `public/assets/voice/` 下的语音片段（礼物道谢、挑战开始 / 成功等）。仓库**不附带音频文件**，需要的话自己生成：

```bash
python3 -m venv .venv-tts && .venv-tts/bin/pip install edge-tts
.venv-tts/bin/python scripts/gen_voice.py
```

注意 edge-tts 借用 Edge 浏览器朗读接口，商用授权不明确；正式商用请换有授权的 TTS（文件名和 `manifest.json` 格式不变即可）。

## 服务器部署

`Dockerfile` + `docker-compose.yml`（Caddy 自动 HTTPS），或 `deploy/` 里的 nginx / systemd 方案；`scripts/deploy.sh` 一键部署、`scripts/check.sh` 自检。

## 性能要点

- 双显卡电脑要让 Chrome 用独显（`powerPreference: 'high-performance'`）。
- 灯的数量运行中不变，启动第 3 帧预热所有着色器，播出中不再编译。
- 玻璃倒影隔帧更新，直播输出限 30 帧。
- `?perf=1` 看帧率；控制台 `__live.renderer.info` 看绘制次数和着色器数。

## 合规提醒

- 不预置假的送礼 / 榜单数据；「暖场观众」只做免费款、不上榜，仍可能被平台视为虚假互动，`warmup.js` 里可以关掉。
- 请遵守直播平台的规则；无人直播可能被限流。

## 🤖 关于代码

Logo 由 Google Gemini 生成。

本项目的全部代码（3D 场景、排队调度、特效、服务端、测试、README）由 **Anthropic 的 Claude Opus 5.5**（模型 ID：`claude-opus-5-5`）在 [Claude Code](https://claude.com/claude-code) 中生成；背景图和小熊、机器人动作图由 AI 出图。作者负责提出需求、确定玩法和美术方向、审核和实测。

## 🧩 一键 AI 部署提示词

````text
你是我的部署助手。请帮我在本机跑起开源项目「虚拟打印工坊」(https://github.com/xiaozhuangping-cpu/oss-06-live-print)，用于抖音 / 视频号等直播的互动画面。
项目说明：零依赖 Node 服务（server.js）+ 浏览器 Three.js 画面（public/），互动事件通过 POST /event 或抖音开放平台官方推送接入。

请按顺序执行，每步完成后告诉我结果：
1. 检查 Node.js 版本（需要 18+），没有就告诉我怎么装。
2. git clone 仓库并进入目录，运行 npm test，确认单测全部通过。
3. 复制 .env.example 为 .env，问我要不要设置 ADMIN_KEY（随机生成一个 24 位的，写进 .env，不要回显）。
4. 后台启动 node server.js，用 curl http://localhost:5178/api/health 确认服务正常。
5. 用 curl 往 /event 发 3 条测试事件（点赞、小心心 ×3、100 抖币），带上 x-admin-key（如果设了），让我打开 http://localhost:5178/ 看打印效果。
6. 告诉我直播输出地址 http://localhost:5178/?live=1（横屏加 &layout=pc），以及在直播伴侣 / OBS 里怎么「窗口采集」或添加「网页来源」（竖屏 1080×1920）。
7. 问我互动从哪里来：如果是我自己的弹幕工具，教我把事件格式转成 {giftId, user:{id,name,avatar}, count} POST 到 /event；如果要用抖音开放平台官方直播玩法，说明需要在开放平台申请的权限和 .env 里要填的字段。

注意：不要编写或引入任何破解直播平台签名、解析平台私有协议、模拟登录或自动操作账号的代码；不要修改业务代码。
````

## 许可证

[MIT](LICENSE)
