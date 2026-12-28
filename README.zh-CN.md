# Checkrift

**13 个任务标红，有几个失败在 `Run tests` 这一步？**

Checkrift 对比两次 GitHub Actions 运行，帮你查出哪些失败是新增的、哪些上次就有，以及哪些任务根本没有这一步。浏览器和命令行都能离线用。

[中文演示](https://aerocrafter.github.io/Checkrift/#zh) · [下载离线单文件](https://github.com/AeroCrafter/Checkrift/releases/latest/download/checkrift.html) · [English](README.md)

打开[打包失败示例](https://aerocrafter.github.io/Checkrift/#packaging-zh)。构建矩阵里有 13 个任务标红。查看 `Run tests`，能看到 **14 个通过、3 个任务缺少这一步、0 个失败**。点「缺少步骤」就能找出这 3 个任务。再点 `Create tarball`，就能看到两次运行都在打包时失败的 13 个任务。

[查看示例报告](examples/packaging.md) · [命令行速查（英文纯文本）](docs/llms.txt)

[![Checkrift 筛选出缺少测试步骤的三个任务](media/checkrift-zh.png)](https://aerocrafter.github.io/Checkrift/#packaging-zh)

## 导入自己的工作流

1. 选同一工作流的两次运行。建议用目标分支上环境和构建矩阵相近的一次运行作为基准。
2. 从运行网址取出数字 ID，用已有的 GitHub CLI 导出 UTF-8 JSON。将下方的仓库名和两个 ID 换成实际值。
3. 在[网页](https://aerocrafter.github.io/Checkrift/#zh)里点「导入运行」，拖入文件或粘贴 JSON。只想查一次运行时，基准可以留空。

```sh
repo=OWNER/REPO
fields=databaseId,number,attempt,workflowDatabaseId,workflowName,url,jobs
gh run view BASE_ID --repo "$repo" --json "$fields" > base.json
gh run view CURRENT_ID --repo "$repo" --json "$fields" > current.json
```

点击失败步骤筛选任务，展开任务可以对比步骤状态和耗时。「导出报告」会生成适合放进 PR 的英文 Markdown。统计始终覆盖当前运行的全部任务，明细会省略普通通过项。分享前请检查任务名、步骤名和链接。

### 离线使用

下载 [checkrift.html](https://github.com/AeroCrafter/Checkrift/releases/latest/download/checkrift.html)，用现代浏览器直接打开。也可从源码打开 `docs/index.html`。两种方式都无需启动服务器或安装依赖。

页面在浏览器内处理文件，不上传输入，不保存历史，不收集使用统计。在线演示从 GitHub Pages 加载静态资源，点击外部任务链接时会访问 GitHub。处理敏感数据时可以断网使用单文件版。

## 命令行

需要 Node.js 20 或更新版本，无 npm 依赖。只有 `--repo` 会调用已有的 [GitHub CLI](https://cli.github.com/manual/gh_run_view) 读取工作流元数据，不拉取原始日志，也不发评论。

```sh
git clone https://github.com/AeroCrafter/Checkrift.git
cd Checkrift
node cli.cjs --demo --step "Run tests"
```

```sh
# 读取本地文件，生成 Markdown 报告
node cli.cjs base.json current.json --step "Run tests" --markdown > report.md

# 从标准输入读取一次运行，输出完整 JSON
node cli.cjs - --json < current.json

# 使用现有 gh 读取两次运行
node cli.cjs --repo OWNER/REPO BASE_ID CURRENT_ID --step "Run tests"

# 也支持合并后的 REST 分页结果
gh api --paginate --slurp repos/OWNER/REPO/actions/runs/CURRENT_ID/jobs > current.json
```

默认输出文本摘要。退出码 0 表示报告生成成功，工作流本身仍可能失败。输入或读取出错时返回 2。JSON 会包含整理后的输入数据，请注意保密。

## 判断规则

| 结果 | 判断依据 |
| --- | --- |
| 新增失败 | 同名且唯一的任务基准通过，当前失败或超时。 |
| 重复失败 | 两次都失败，结论相同，按顺序列出的失败步骤名也相同且均无重名。 |
| 失败变化 | 两次都失败，结论或失败步骤序列有变化。 |
| 已恢复 | 原来失败的任务这次通过。跳过和取消会单独显示。 |
| 待核对或重名 | 缺少足够证据、出现重名，或两次提供的运行器标签不同。 |
| 新增或移除 | 任务名只出现在一侧。新增且失败的任务单独标记。 |

- 任务名须完全相同，区分大小写。仓库和工作流标识可用时会核对。不同运行或重试次数混在同一份输入中，或 REST 分页总数不符时会报错。识别出两份文件来自同一次运行且尝试编号相同时，会标记为待核对。
- Markdown 的步骤统计会为通过以外的每种结果列出最多 8 个任务名。使用 `--json --step "Run tests"` 时，`step.indices.missing` 给出所有缺少该步骤的任务在 `rows` 中的位置，从 0 开始计数。
- 按导出顺序中的第一个失败步骤分组。步骤同名无法证明根因相同，归因仍需查看日志。
- 步骤统计按任务计数，区分明确跳过、找不到同名步骤及同名步骤出现多次。步骤通过无法证明具体测试用例的覆盖情况。
- 仅包含 `jobs` 的导出文件也能使用，可核对的身份信息较少。每份输入上限为 32 MiB、10,000 个任务、100,000 个步骤。可用时附上 GitHub.com 链接。

## 本地验证

```sh
node --test
node scripts/bundle.cjs
cd dist
shasum -a 256 -c SHA256SUMS
```

[参与开发](CONTRIBUTING.md) · [MIT 许可证](LICENSE)
