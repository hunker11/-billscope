# BillScope · 账单体检器

> 导入支付宝 / 微信 / 银行导出的 CSV 账单，自动归类支出、揪出被遗忘的自动续费、生成现金流体检报告。
> **纯前端运行，所有数据只在你自己的浏览器里处理，不上传任何服务器。**

[![CI](https://github.com/hunker11/-billscope/actions/workflows/ci.yml/badge.svg)](https://github.com/hunker11/-billscope/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

在线体验：**https://hunker11.github.io/-billscope/**

---

## 为什么做这个

账单 App 只能告诉你「花了多少」，但不会告诉你：

- 哪些钱是**忘了在扣**的订阅（视频会员、网盘、AI 工具……）
- 哪些是**重复扣款**（同一笔订单扣了两次）
- 你的支出结构**健不健康**

BillScope 把账单 CSV 丢进去，30 秒给出一份体检报告。全程本地计算，账单这种敏感数据不用离开你的设备。

## 核心功能

| 功能 | 说明 |
| --- | --- |
| 多来源账单解析 | 自动识别支付宝 / 微信支付 / 银行流水，支持 GBK 与 UTF-8 编码，可多文件合并 |
| 智能分类 | 基于关键词规则引擎，自动归入餐饮、交通、居住、订阅等 10 个分类 |
| 重复订阅检测 | 按「金额稳定性 + 扣款周期规律」识别自动续费，估算年化成本 |
| 重复扣款告警 | 抓出同商户、同金额、短间隔的疑似误扣 |
| 健康评分 | 从结余率、订阅负担、重复扣款、支出结构、月度波动五个维度打 0-100 分 |
| 图表联动 | 点击柱状图 / 环形图 / 商户条形图，直接筛选下方交易明细 |
| 一键导出 | Markdown 体检报告、CSV 交易明细（Excel 兼容） |

## 快速开始

### 在线使用

直接打开 <https://hunker11.github.io/-billscope/>，点击「先用示例数据试试」即可体验全部功能。

### 本地运行

```bash
git clone https://github.com/hunker11/-billscope.git
cd -billscope
npm install
npm run dev
```

浏览器访问 `http://localhost:5173`。

### 质量检查

一条命令跑完全部检查，覆盖 CI test job 的所有检查项：

```bash
npm run check
```

**前置条件**：只需 `npm install` 装好依赖，不依赖网络或外部服务，也不需要额外配置。

**运行效果**：依次执行类型检查 → ESLint → 全部测试 → 生产构建，全部通过时输出类似：

```text
✓ 类型检查通过（tsc 无输出即通过）
✓ ESLint 0 problems
✓ 111 个测试通过（4 个文件：lib / collect-files / render / app-flow）
✓ 构建完成，产物在 dist/
```

任何一步失败都会立即中断并返回非 0 退出码，报错直接指向失败的那一步，不会继续跑后面的。

**适用场景**：提交前自检、提 PR 前的本地验证、CI 的 test job。只想跑其中某一项时：

```bash
npm run typecheck   # 类型检查
npm run lint        # ESLint
npm test            # 只跑测试（全部 4 个测试文件）
npm run build       # 生产构建
```

### 命令行读取账单

`scripts/read-bill.ts` 可以在本地批量读取账单，自动识别 CSV / Excel，统一输出二维字符串数组，方便自己写脚本二次处理。

```bash
npm run read:bill -- 账单.xlsx              # 单个文件，预览前 3 行
npm run read:bill -- ./exports              # 批量读一个目录（默认不递归）
npm run read:bill -- ./exports --recursive  # 递归读取所有层级子目录
npm run read:bill -- ./exports --json       # 输出 JSON 供其他程序消费
npm run read:bill -- 账单.csv --preview 5   # 指定预览行数
```

- **格式识别**：按文件头魔数判断（ZIP → xlsx、OLE2 → xls、文本 → CSV），扩展名只作辅助。银行导出的「.xls」如果实际是文本，会自动按 CSV 处理并给出提示。
- **编码**：UTF-8 / UTF-16 / GBK 自动判断，与网页端共用同一套解码逻辑。
- **异常处理**：空文件、损坏文件、压缩包、二进制文件逐个报错，不影响同批次其他文件；有失败时退出码为 1。
- **递归保护**：`--recursive` 会自动跳过 `.git` 与 `node_modules`，深度上限 20 层，单次最多 5000 个文件；输出中的路径是相对输入目录的路径，便于区分同名文件。

> Excel 解析依赖 `xlsx`（SheetJS）的 npm 版本，只用于本地脚本，**不会进入网页 bundle**（`npm run build` 产物大小不变）。

### 构建部署

```bash
npm run build     # 产物在 dist/，纯静态文件，可丢到任意静态托管
npm run preview   # 本地预览生产构建
```

仓库已配置 GitHub Actions，推送到 `main` 分支会自动测试并部署到 GitHub Pages。

## 如何导出账单

> 网页内也内置了这份教程：首页上传区下方可展开，顶栏「?」按钮随时可查。

<details>
<summary>支付宝</summary>

1. 打开支付宝 → 我的 → 账单
2. 点击右上角「…」→ 开具交易流水证明 / 账单导出
3. 选择时间范围，邮箱接收 CSV 文件
</details>

<details>
<summary>微信支付</summary>

1. 打开微信 → 我 → 服务 → 钱包 → 账单
2. 右上角「常见问题」→ 下载账单
3. 选择「用于个人对账」→ 邮箱接收 CSV
</details>

<details>
<summary>银行卡</summary>

登录手机银行或网银，在「交易明细 / 流水查询」中选择导出为 CSV 或 Excel（另存为 CSV）。
</details>

## 隐私说明

- 所有文件解析、分类、统计都在浏览器本地完成，**没有后端服务**
- 页面不发起任何数据上传请求，刷新页面数据即销毁
- 可自行审查：仓库无任何网络请求代码（除加载静态资源）

## 算法说明

### 订阅检测

订阅的本质特征是「同一商户 + 金额稳定 + 周期性扣款」。检测流程：

1. 按归一化商户名聚合支出交易
2. 排除房租、还款、水电煤、话费等固定账单（周期稳定但不存在「取消订阅」动作）
3. 金额变异系数 < 0.12（排除每次金额都不同的超市消费）
4. 相邻扣款间隔匹配周 / 月 / 季 / 年周期模板，间隔离散度 < 0.35
5. 超过 1.6 个周期未扣款 → 标记为「已停」

置信度 = 笔数得分 × 0.35 + 金额稳定性 × 0.3 + 间隔规律性 × 0.35

### 健康评分

| 维度 | 权重 | 说明 |
| --- | --- | --- |
| 结余率 | 28 分 | 净结余 / 总收入 |
| 订阅负担 | 15 分 | 订阅月成本 / 月均支出，超过 15% 扣分 |
| 重复扣款 | 15 分 | 每笔扣 3 分，上限 15 分 |
| 支出集中度 | 10 分 | 单一分类占比超 50% 扣分 |
| 月度波动 | 10 分 | 最大偏离 / 月均值，超 60% 扣分 |

## 项目结构

```
billscope/
├── src/
│   ├── lib/
│   │   ├── csv.ts            # CSV 解析 + 编码自动识别
│   │   ├── parser.ts         # 账单格式识别 + 列映射 + 归一化
│   │   ├── categories.ts     # 分类规则引擎
│   │   ├── subscriptions.ts  # 订阅检测 + 重复扣款检测
│   │   ├── analyze.ts        # 统计聚合 + 健康评分
│   │   ├── export.ts         # Markdown / CSV 导出
│   │   └── sample.ts         # 示例账单生成器
│   ├── components/           # 图表与界面组件（纯 SVG 自绘，无图表库）
│   └── App.tsx
├── tests/                    # 111 项测试：lib / 目录收集 / 渲染 / 端到端
└── .github/workflows/        # CI + Pages 自动部署
```

## 技术栈

- **框架**：React 19 + TypeScript 5.9
- **构建**：Vite 8
- **样式**：Tailwind CSS 4
- **图标**：lucide-react
- **测试**：Vitest + Testing Library（111 项测试）
- **零运行时依赖**：无图表库、无状态管理库、无 UI 组件库

## 常见问题

**Q：解析不出交易怎么办？**

A：确认文件是 CSV 格式，且包含「时间」和「金额」列。如果表头名称特殊（比如导出的列名是 `col1/col2` 或英文缩写），页面会自动弹出「手动指定列」面板，手动选一下哪列是时间、哪列是金额即可，面板里带实时预览。

**Q：支持 Excel 文件吗？**

A：不支持，只认 CSV。拖入 .xlsx 时页面会立刻提示，不会静默失败；在 Excel 中「另存为 → CSV UTF-8」即可。

**Q：订阅检测准确吗？**

A：需要至少 2-3 个月的账单数据才能识别出周期规律。数据跨度越长，结果越准。检测结果会给出置信度，低于 0.8 的建议人工确认。

**Q：为什么房租没出现在订阅清单里？**

A：房租、房贷还款、水电煤、话费等属于固定账单而非订阅，不存在「忘记取消」的风险，混进订阅清单只会干扰判断。

## 贡献

欢迎提 Issue 和 PR。提交前请确保一键检查通过，它等价于 CI 的全部检查：

```bash
npm run check
```

## License

[MIT](./LICENSE)
