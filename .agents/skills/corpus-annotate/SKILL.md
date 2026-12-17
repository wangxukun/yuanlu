---
name: corpus-annotate
description: 给语料切片标 worthyScore/scenarioTag，为微场景重建标题导读标签，落库、补向量并用评测集验收。
---

# 语料批处理标注

脚本位于 [scripts/corpus](../../../scripts/corpus)，产物 .local/annotate/<run>/。新入库后或模型/prompt 迭代时使用；本文区分实际程序行为与人工质量标准。

## 准备

- 核对数据库目标、字幕与 run；annotate 脚本会读数据库，不是纯离线零凭据程序。生产写入使用受控环境，不因运行标注取得额外生产变更授权。
- 既有任务默认 Qwen2.5-14B-Instruct-AWQ，served name qwen25-14b-awq；保留本任务模型选择，不自行换 R1 推理模型。先读 /v1/models 核实正在运行的服务，勿停用户服务或另起一份抢显存。
- .env 使用 VLLM_BASE / VLLM_MODEL（默认 http://127.0.0.1:8000/v1 与 qwen25-14b-awq）；追加变量前确认换行，不打印 API key。
- 确需起服务时在已有 vllm 环境用 `vllm serve /home/xk/models/Qwen2.5-14B-Instruct-AWQ --served-model-name qwen25-14b-awq --port 8000 --max-model-len 8192 --gpu-memory-utilization 0.92`，参数按空闲资源核对，等待就绪。

## 流程

```powershell
npx tsx scripts/corpus/annotate-clips.ts --run=run1 --limit=200
Get-Content .local/annotate/run1/clips.jsonl -TotalCount 20
# 冒烟合格再全量：
npx tsx scripts/corpus/annotate-clips.ts --run=run1
npx tsx scripts/corpus/annotate-scenes.ts --run=run1
npx tsx scripts/corpus/upsert-annotations.ts --run=run1 --dry
npx tsx scripts/corpus/upsert-annotations.ts --run=run1
npx tsx scripts/corpus/embed-scenes.ts --limit=50
# 向量冒烟后去掉 limit；补查英文向量欠账：
npx tsx scripts/corpus/embed-scenes.ts
npx tsx scripts/corpus/embed-corpus.ts
```

冒烟核对旁白低分/自然口语高分、scenario-taxonomy 枚举合法、JSON 可解析；不合格停批量，展示样例定位。模型/prompt/pipelineVersion 或输入内容变化时开新 run；沿用旧 run 只会跳过已完成的 clipid/sceneKey，不会发现文本变化。

## 管线现状（2026-12-17 v3/v4 起生效，勿按旧文档走弯路）

- 枚举 32 key（30 + storytelling/advertising，评审记录见 taxonomy 头注释）。**枚举外失败已根除**：两脚本 `response_format` 均为 vLLM `json_schema` guided decoding，`s`/`scenarioTag` 解码期锁死枚举——勿再为模型「发明话题 key」逐个加词表项或当真欠账排查。
- clips v3：prompt 按实际窗口句数 n 动态生成（v1 硬编码 6 句致尾窗 1-5 句数量校验必拒）。n=6 与 v1 逐字节一致，已完成切片不重标。
- clips 失败集隔离：一窗失败即把 episodeid 追加到 `.local/annotate/<run>/clips-skip-episodes.txt` 并跳过该集剩余窗口（temp=0 失败确定性，防每趟重扫空烧 GPU）。隔离集跳过不代表标注完成；**补标后须删名单文件重新纳入**。续跑如反复失败，先探针看原始输出定性（红线拦截=预期；枚举外=不应再发生，发生说明 schema 未生效）。
- scenes v4：红线只拦自指（由 AI/AI 生成/人工智能助手/播客），AI/人工智能作为题材词放行；prompt 自称「节目」禁「播客」，元环节按交际功能描述（如「节目开场问候与预告」）；4 路并发（`SCENE_CONCURRENCY` 可覆盖）。
- 残余失败两类预期内：红线合规拦截（原文即赞助商口播等）、长度校验波动（重试可自愈）；落库后硬残余清单见 `.local/annotate/<run>/` 对照 `.local/corpus-gap-audit-*.txt`。
- 家宽到 SiliconFlow 若被线路干扰（TLS 握手黑洞），embed 批走 `.local/remote-embed.cjs` ECS 中继（凭据经 SSH 加密通道临时落 ECS 600 权限文件用后即删，幂等同语义），勿为此换 key 或开 VPN。

## 实际落库与断点语义

- 切片滑窗 6、stride 5、4 组并发，失败重试一次并隔离；重叠窗口可能在 JSONL 重复出现 clipid，upsert 会去重。沿用 run 追加缺失记录，不代表重新推理“逐字节幂等”。
- annotate-clips temperature=0；annotate-scenes 当前 temperature=0.2，不能承诺新一轮输出确定性。续跑是读取已完成键而非重新生成一致结果。
- clips 输出 worthyScore/scenarioTag，落库只写 worthyScore/pipelineVersion/modelId（模型取行内或环境配置）；scenarioTag 保留在 JSONL，当前无切片标签列写入。
- scenes 按 sceneKey 更新 title/summaryZh/situationTag，不更换 sceneid。prompt 要求 title≤18 字、summary 30–60 字；代码校验并非严格同一长度范围，人工抽查不可省。
- embed-scenes/embeddingZh 与 embed-corpus/embedding 只补 NULL。身份/文字修订后，已有向量不会自动失效；需安排对应记录重算，不能直接声称覆盖正确。场景身份后补时必须连同 embeddingZh 重算（先按 sceneid 置 NULL 再跑 embed-scenes）。

## 验收

人工金标准 .local/eval/worthiness-500.csv；工具 [scripts/eval/grade-worthiness.ts](../../../scripts/eval/grade-worthiness.ts)。P≥0.85、复标κ≥0.75，记录 R 与缺考；运行时门禁当前 0.4、考卷可比较不同阈值，勿混为单一阈值。失败窗率、场景身份语义、受控标签、动态文案、两路向量水位与检索抽查单独验收。

身份导读必须描述可学习场景，不能用第一句转写冒充；生成内容查红线词。质量未过不放开上线门禁。总量/耗时随数据和环境变化，不沿用旧“过夜已跑完”作为本次结果。
