---
name: refine-episode-subtitles
description: 用 WWBE（Whisper + LoRA）对远路播客已发布剧集的词级双语 JSON 字幕做高精度词边界精修，自动本地备份并同名覆盖 OSS 字幕对象（不改数据库），支持 dry-run 预览与一键回滚。
---

# 已发布剧集词级字幕精修（WWBE）

针对已发布到远路播客（`https://www.wxkzd.com/episode/<episodeId>`）的存量剧集，用本地开源强对齐模型 **WWBE**（`Scicom-intl/Where-Words-Begin-and-End-Whisper-Large-V3-Turbo-Long`）修复 WhisperX（wav2vec2 CTC）常见的 **~80 ms 句首晚起** 与 **句末停顿拖尾（1–4 秒）** 问题，并**同名覆盖 OSS 上的 `.json` 字幕对象**（不写数据库，立即可见）。

## 适用场景

- 用户发来单条或多条剧集链接 / `episodeId` 要求「精修字幕」「修对齐」「消除句末拖尾 / 句首偏晚」
- 高价值精讲/跟读重点集按需升级词级时间戳
- 误覆盖后需从本地备份回滚原字幕

## 前置依赖

- GPU 环境：`c:\Users\wangx\.conda\envs\whisperx\python.exe`（RTX 4090，离线复用本地 HF 缓存模型，通过 `D:\wxkzd\AI-Podcast-Studio\播客收录控制\scripts\wwbe_refine.py` 执行）
- OSS 覆盖：`d:\yuanlu-workspace\yuanlu` 根目录的 `.env`（`OSS_REGION` / `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET` / `OSS_BUCKET`）与 `node_modules/ali-oss`
- **单 GPU 串行**：同一时刻只跑一个精修进程，不要与批量发布流水线并行争抢显存

## 标准执行命令

统一使用技能内置脚本 [scripts/refine_live_episode.py](scripts/refine_live_episode.py)：

```powershell
# 1. 精修并同名覆盖 OSS（支持传完整 URL 或纯 episodeId，可一次传多个串行执行）
c:\Users\wangx\.conda\envs\whisperx\python.exe -B -s `
  "d:\yuanlu-workspace\yuanlu\.agent\skills\refine-episode-subtitles\scripts\refine_live_episode.py" `
  "https://www.wxkzd.com/episode/<episodeId>"

# 2. 仅本地精修与预览句段变化（不写 OSS）
c:\Users\wangx\.conda\envs\whisperx\python.exe -B -s `
  "d:\yuanlu-workspace\yuanlu\.agent\skills\refine-episode-subtitles\scripts\refine_live_episode.py" `
  "<episodeId>" --dry-run

# 3. 从本地备份一键回滚到 OSS
c:\Users\wangx\.conda\envs\whisperx\python.exe -B -s `
  "d:\yuanlu-workspace\yuanlu\.agent\skills\refine-episode-subtitles\scripts\refine_live_episode.py" `
  "<episodeId>" --rollback
```

## 内部流程与安全护栏

1. **拉取元数据与原始备份**：调 `GET /api/episode/detail?id=<episodeId>` 校验存在 `.json` 双语字幕对象键（`subtitleBilingualFileName`），将音频与原字幕备份到 `D:\wxkzd\AI-Podcast-Studio\播客收录控制\tmp\refine_live\<episodeId>\subtitle_orig.backup.json`（首次备份永久保留，重跑不会覆盖原备份）。
2. **离线 GPU 分段精修**：`HF_HUB_OFFLINE=1` 下调用 `wwbe_refine.py`（分段锚定 `±0.25s` + `align_batch(batch_size=16)`），同步收紧每段 `start`/`end`；异常句段（词数不符、塌缩至窗口尾、中位偏移 >1.5s）自动回退保留该段原时间戳，确保零坏片。
3. **同名覆盖 OSS + 线上回读校验**：通过 `node --env-file=.env` 调用 `ali-oss` 的 `client.put(key, buf, { mime: 'application/json' })` 覆盖原键（**不改数据库**），随后重新请求线上 `subtitleBilingualUrl` 核验 `LIVE_MATCH=True`。

## 汇报规范

完成后向用户简报：

- 剧集标题、时长、句段/词数、精修覆盖率与 `fallback` 数、`>1.5s` 拖尾词前后对比
- 变化最显著的 3–5 个典型句段（原起止 → 精修后起止）
- OSS 对象键覆盖状态、`LIVE_MATCH=True` 核验结果及本地备份路径
