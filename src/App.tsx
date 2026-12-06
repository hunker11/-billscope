import {
  ArrowRightLeft,
  Download,
  FileText,
  HelpCircle,
  Plus,
  Repeat,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { CategoryDonut } from './components/CategoryDonut';
import { ColumnMapper } from './components/ColumnMapper';
import { ExportGuide, ExportGuideDialog } from './components/ExportGuide';
import { HealthCard } from './components/HealthCard';
import { MerchantBars } from './components/MerchantBars';
import { MonthlyChart } from './components/MonthlyChart';
import { RejectedFilesNotice } from './components/RejectedFilesNotice';
import { SubscriptionList } from './components/SubscriptionList';
import { TransactionTable } from './components/TransactionTable';
import { UploadZone } from './components/UploadZone';
import { analyze, computeMonthOverMonth, formatCompact, formatDate, formatMoney } from './lib/analyze';
import { readFileAsText, splitBySupport } from './lib/csv';
import { download, toCsvExport, toMarkdownReport } from './lib/export';
import { parseBill, toParsedTable } from './lib/parser';
import { SAMPLE_LABEL, generateSampleCsv } from './lib/sample';
import type { BillField, BillSource, CategoryId, ParsedTable } from './lib/types';

const REPO_URL = 'https://github.com/hunker11/-billscope';

/** GitHub 图标：lucide-react v1 已移除品牌图标，这里内联 */
function GithubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2.1c-3.2.7-3.88-1.38-3.88-1.38-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.26 5.68.42.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

const FORMAT_LABEL: Record<string, string> = {
  alipay: '支付宝',
  wechat: '微信支付',
  bank: '银行流水',
  generic: '通用 CSV',
};

export function App() {
  const [sources, setSources] = useState<BillSource[]>([]);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 解析失败的文件：保留原文，供用户手动指定列后重试
  const [pending, setPending] = useState<{ fileName: string; text: string; table: ParsedTable } | null>(
    null,
  );
  const [mapperOpen, setMapperOpen] = useState(false);
  // 导出教程弹窗
  const [guideOpen, setGuideOpen] = useState(false);
  // 因格式不支持被拒绝的文件
  const [rejectedFiles, setRejectedFiles] = useState<File[]>([]);

  // 图表联动筛选
  const [filterMonth, setFilterMonth] = useState<string | undefined>();
  const [filterCategory, setFilterCategory] = useState<string | undefined>();
  const [filterMerchant, setFilterMerchant] = useState<string | undefined>();

  // 手动修正的分类：交易 id → 分类
  const [categoryOverrides, setCategoryOverrides] = useState<Record<string, CategoryId>>({});

  const handleFiles = useCallback(async (files: File[]) => {
    // 拖拽和「添加账单」两条入口都在这里过滤，被拒的文件能拿到具体原因
    const { accepted, rejected } = splitBySupport(files);
    setRejectedFiles(rejected);
    if (accepted.length === 0) return;

    setIsParsing(true);
    setError(null);
    try {
      const parsed: BillSource[] = [];
      let firstFailed: { fileName: string; text: string } | null = null;

      for (const file of accepted) {
        const text = await readFileAsText(file);
        const source = parseBill(text, file.name);
        if (source.transactions.length === 0) {
          // 只对第一个失败文件弹列映射面板，其余保留告警
          if (!firstFailed) firstFailed = { fileName: file.name, text };
          else parsed.push(source);
        } else {
          parsed.push(source);
        }
      }

      if (parsed.length > 0) setSources((prev) => [...prev, ...parsed]);

      if (firstFailed) {
        setPending({ ...firstFailed, table: toParsedTable(firstFailed.text) });
        setMapperOpen(true);
        setError(`「${firstFailed.fileName}」没有解析出有效交易，请手动指定「时间」与「金额」列`);
      } else if (parsed.length === 0) {
        setError('没有从文件中解析出有效交易，请确认这是账单 CSV（含时间与金额列）');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '文件读取失败');
    } finally {
      setIsParsing(false);
    }
  }, []);

  const handleApplyMapping = useCallback(
    (columns: Partial<Record<BillField, number>>) => {
      if (!pending) return;
      const source = parseBill(pending.text, pending.fileName, { columns });
      if (source.transactions.length === 0) {
        // 映射仍不对：留在面板里继续调
        setError('按当前映射仍解析不出交易，请检查「时间」和「金额」是否选对了列');
        return;
      }
      setSources((prev) => [...prev, source]);
      setPending(null);
      setMapperOpen(false);
      setError(null);
    },
    [pending],
  );

  const handleUseSample = useCallback(() => {
    setError(null);
    setPending(null);
    setMapperOpen(false);
    setCategoryOverrides({});
    const csv = generateSampleCsv(6);
    setSources([parseBill(csv, SAMPLE_LABEL)]);
    setFilterMonth(undefined);
    setFilterCategory(undefined);
    setFilterMerchant(undefined);
  }, []);

  const allTransactions = useMemo(
    () =>
      sources.flatMap((s) => s.transactions).map((t) => {
        const override = categoryOverrides[t.id];
        return override ? { ...t, category: override } : t;
      }),
    [sources, categoryOverrides],
  );

  const analysis = useMemo(() => analyze(allTransactions), [allTransactions]);

  /** 最近两个完整自然月的支出环比（当月未过完，不参与比较） */
  const monthOverMonth = useMemo(() => computeMonthOverMonth(analysis.monthly), [analysis.monthly]);

  const hasData = allTransactions.length > 0;

  const warnings = useMemo(() => sources.flatMap((s) => s.warnings), [sources]);

  const removeSource = (id: string) => {
    setSources((prev) => prev.filter((s) => s.id !== id));
  };

  const handleRecategorize = useCallback((id: string, category: CategoryId) => {
    setCategoryOverrides((prev) => ({ ...prev, [id]: category }));
  }, []);

  const clearFilters = () => {
    setFilterMonth(undefined);
    setFilterCategory(undefined);
    setFilterMerchant(undefined);
  };

  const handleExportMarkdown = () => {
    download(`billscope-report-${today()}.md`, toMarkdownReport(analysis), 'text/markdown;charset=utf-8');
  };

  const handleExportCsv = () => {
    download(`billscope-transactions-${today()}.csv`, toCsvExport(analysis), 'text/csv;charset=utf-8');
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {mapperOpen && pending && (
        <ColumnMapper
          fileName={pending.fileName}
          table={pending.table}
          onApply={handleApplyMapping}
          onCancel={() => setMapperOpen(false)}
        />
      )}

      <ExportGuideDialog open={guideOpen} onClose={() => setGuideOpen(false)} />

      {/* 顶栏 */}
      <header className="no-print sticky top-0 z-10 border-b border-slate-200/80 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Wallet className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-semibold text-slate-900">BillScope</span>
              <span className="ml-2 hidden text-xs text-slate-400 sm:inline">账单体检器</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-700 sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              数据仅在本地处理
            </span>
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              aria-label="如何导出账单"
              title="如何导出账单"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              aria-label="GitHub 仓库"
            >
              <GithubIcon className="h-4 w-4" />
            </a>
          </div>
        </div>
      </header>

      <main className="pb-16">
        {error && (
          <div className="mx-auto max-w-3xl px-4 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3">
              <span className="text-sm text-rose-700">{error}</span>
              {pending && !mapperOpen && (
                <button
                  type="button"
                  onClick={() => setMapperOpen(true)}
                  className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-rose-700"
                >
                  手动指定列
                </button>
              )}
            </div>
          </div>
        )}

        {rejectedFiles.length > 0 && (
          <div className="mx-auto max-w-3xl px-4 pt-4">
            <RejectedFilesNotice files={rejectedFiles} onDismiss={() => setRejectedFiles([])} />
          </div>
        )}

        {!hasData ? (
          <div className={error || rejectedFiles.length > 0 ? 'pt-4' : 'pt-16'}>
            <UploadZone
              onFiles={handleFiles}
              onUseSample={handleUseSample}
              isParsing={isParsing}
              hasData={false}
            />
            <ExportGuide />
          </div>
        ) : (
          <div className="mx-auto max-w-6xl space-y-6 px-4 pt-6">
            {/* 数据来源条 */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {sources.map((s) => (
                  <span
                    key={s.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs text-slate-600"
                  >
                    <span className="font-medium text-slate-800">{s.name}</span>
                    <span className="text-slate-400">
                      {FORMAT_LABEL[s.format]} · {s.transactions.length} 笔
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSource(s.id)}
                      className="rounded-full p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                      aria-label={`移除 ${s.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 py-1 text-xs text-slate-500 transition hover:border-slate-400 hover:text-slate-700">
                  <Plus className="h-3 w-3" />
                  添加账单
                  <input
                    type="file"
                    accept=".csv,text/csv,text/plain"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = [...(e.target.files ?? [])];
                      if (files.length > 0) void handleFiles(files);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <FileText className="h-3.5 w-3.5" />
                  导出报告
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  导出明细
                </button>
              </div>
            </div>

            {warnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
                <ul className="space-y-0.5 text-xs text-amber-800">
                  {warnings.map((w, i) => (
                    <li key={i}>· {w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* 健康评分 */}
            <HealthCard health={analysis.health} />

            {/* 关键指标 */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                icon={<TrendingDown className="h-4 w-4 text-rose-600" />}
                label="总支出"
                value={formatCompact(analysis.totalExpense)}
                hint={`月均 ${formatCompact(analysis.avgMonthlyExpense)}`}
              />
              <StatCard
                icon={<TrendingUp className="h-4 w-4 text-emerald-600" />}
                label="总收入"
                value={formatCompact(analysis.totalIncome)}
                hint={`净结余 ${formatCompact(analysis.net)}`}
              />
              <StatCard
                icon={<Repeat className="h-4 w-4 text-violet-600" />}
                label="订阅月成本"
                value={formatCompact(analysis.subscriptionMonthlyCost)}
                hint={`${analysis.subscriptions.filter((s) => s.active).length} 项活跃订阅`}
              />
              <StatCard
                icon={<ArrowRightLeft className="h-4 w-4 text-sky-600" />}
                label="统计区间"
                value={`${analysis.range.days} 天`}
                hint={`${formatDate(analysis.range.start)} ~ ${formatDate(analysis.range.end)}`}
              />
            </div>

            {/* 月度环比：一眼看出「这个月比上个月多花了吗」 */}
            {monthOverMonth && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
                <span className="font-medium text-slate-700">月度环比</span>
                <span>
                  {monthOverMonth.prev.month} 支出{' '}
                  <strong className="font-medium tabular-nums text-slate-700">
                    {formatMoney(monthOverMonth.prev.expense)}
                  </strong>
                </span>
                <span className="text-slate-300">→</span>
                <span>
                  {monthOverMonth.cur.month} 支出{' '}
                  <strong className="font-medium tabular-nums text-slate-700">
                    {formatMoney(monthOverMonth.cur.expense)}
                  </strong>
                </span>
                {monthOverMonth.delta === 0 ? (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-600">持平</span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${
                      monthOverMonth.delta > 0
                        ? 'bg-rose-50 text-rose-600'
                        : 'bg-emerald-50 text-emerald-600'
                    }`}
                  >
                    {monthOverMonth.delta > 0 ? '↑' : '↓'}
                    {Math.abs(monthOverMonth.rate * 100).toFixed(1)}%
                    <span className="font-normal opacity-70">
                      {formatMoney(Math.abs(monthOverMonth.delta))}
                    </span>
                  </span>
                )}
                <span className="text-slate-400">不含当前未过完的月份</span>
              </div>
            )}

            {/* 月度趋势 */}
            <Card title="月度收支趋势" subtitle="点击柱状图可筛选下方明细">
              <MonthlyChart
                data={analysis.monthly}
                highlight={filterMonth}
                onSelect={setFilterMonth}
              />
            </Card>

            {/* 分类 + 商户 */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card title="支出分类占比" subtitle="点击分类可筛选下方明细">
                <CategoryDonut
                  data={analysis.categories}
                  selected={filterCategory}
                  onSelect={setFilterCategory}
                />
              </Card>

              <Card title="花得最多的商户" subtitle="点击商户可筛选下方明细">
                <MerchantBars
                  data={analysis.topMerchants}
                  selected={filterMerchant}
                  onSelect={setFilterMerchant}
                />
              </Card>
            </div>

            {/* 订阅清单 */}
            <Card
              title="重复订阅检测"
              subtitle="按扣款周期与金额稳定性打分，置信度低于 0.8 的建议人工确认"
            >
              <SubscriptionList
                subscriptions={analysis.subscriptions}
                monthlyCost={analysis.subscriptionMonthlyCost}
                selected={filterMerchant}
                onSelect={setFilterMerchant}
              />
            </Card>

            {/* 明细 */}
            <Card title="交易明细" subtitle="支持搜索、分类与方向筛选">
              <TransactionTable
                transactions={analysis.transactions}
                filterMonth={filterMonth}
                filterCategory={filterCategory}
                filterMerchant={filterMerchant}
                onClearFilters={clearFilters}
                onRecategorize={handleRecategorize}
              />
            </Card>

            <div className="no-print pt-2 text-center">
              <button
                type="button"
                onClick={() => {
                  setSources([]);
                  setPending(null);
                  setMapperOpen(false);
                  setError(null);
                  setCategoryOverrides({});
                  clearFilters();
                }}
                className="text-xs text-slate-400 transition hover:text-slate-600"
              >
                清空全部数据，重新开始
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="no-print border-t border-slate-200/80 bg-white py-6">
        <div className="mx-auto max-w-6xl px-4 text-center text-xs text-slate-400">
          BillScope · 所有账单数据仅在你的浏览器中处理，不会上传 ·{' '}
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-slate-300 transition hover:text-slate-600"
          >
            GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        {icon}
        {label}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">
        {value}
      </p>
      <p className="mt-1 truncate text-xs text-slate-400">{hint}</p>
    </div>
  );
}

function Card({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

export default App;
