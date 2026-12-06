import { ChevronDown, HelpCircle, Landmark, MessageCircle, Wallet, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * 账单导出教程
 *
 * 用户最常见的卡点不是「分析得准不准」，而是「账单到底在哪导出」。
 * 这里把三个平台的路径直接内嵌进页面，省掉去翻 README。
 */

interface Guide {
  platform: string;
  icon: LucideIcon;
  accent: string;
  steps: string[];
  note?: string;
}

const GUIDES: Guide[] = [
  {
    platform: '支付宝',
    icon: Wallet,
    accent: 'text-sky-600',
    steps: [
      '打开支付宝 → 我的 → 账单',
      '点右上角「…」→ 开具交易流水证明',
      '选择时间范围，填邮箱接收',
      '邮件里的压缩包解压后即 CSV',
    ],
    note: '选「用于个人对账」的版本，字段最全',
  },
  {
    platform: '微信支付',
    icon: MessageCircle,
    accent: 'text-emerald-600',
    steps: [
      '微信 → 我 → 服务 → 钱包 → 账单',
      '右上角「常见问题」→ 下载账单',
      '选「用于个人对账」，填邮箱',
      '邮件附件解压后即 CSV',
    ],
    note: '压缩包有密码，密码在邮件正文里',
  },
  {
    platform: '银行卡',
    icon: Landmark,
    accent: 'text-indigo-600',
    steps: [
      '登录手机银行或网银',
      '找「交易明细」或「流水查询」',
      '选择时间段，导出 CSV',
      '只能导 Excel 的话，另存为 CSV',
    ],
    note: '不同银行菜单名不一样，搜「流水」通常能找到',
  },
];

const PITFALLS = [
  '要的是 CSV（.csv），Excel 的 .xlsx 不支持，需先另存为 CSV',
  '时间范围建议至少 3 个月，订阅识别需要足够长的周期',
  '一个文件对应一个账户，多个平台可以一起导入合并分析',
];

/** 教程正文：三列平台步骤 + 常见坑 */
export function ExportGuideContent() {
  return (
    <div>
      <div className="grid gap-4 sm:grid-cols-3">
        {GUIDES.map((guide) => {
          const Icon = guide.icon;
          return (
            <div key={guide.platform} className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
              <div className="flex items-center gap-2">
                <Icon className={`h-4 w-4 ${guide.accent}`} />
                <h3 className="text-sm font-medium text-slate-800">{guide.platform}</h3>
              </div>
              <ol className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-600">
                {guide.steps.map((step, i) => (
                  <li key={i} className="flex gap-1.5">
                    <span className="shrink-0 tabular-nums text-slate-400">{i + 1}.</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              {guide.note && <p className="mt-2 text-[11px] leading-relaxed text-amber-700">{guide.note}</p>}
            </div>
          );
        })}
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 px-4 py-3">
        <p className="text-xs font-medium text-slate-700">三个常见坑</p>
        <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-slate-500">
          {PITFALLS.map((p, i) => (
            <li key={i}>· {p}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** 首页折叠面板 */
export function ExportGuide() {
  return (
    <details className="group mx-auto mt-6 max-w-3xl px-4">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
              <HelpCircle className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">不知道怎么导出账单？</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                支付宝 / 微信 / 银行 App 的导出路径，点开看步骤
              </p>
            </div>
          </div>
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180" />
        </summary>
        <div className="border-t border-slate-100 px-5 py-4">
          <ExportGuideContent />
        </div>
      </div>
    </details>
  );
}

/** 顶栏问号打开的弹窗版本，导入数据后也能随时查 */
export function ExportGuideDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="my-8 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="如何导出账单"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">如何导出账单</h2>
            <p className="mt-0.5 text-xs text-slate-400">导出的文件应包含「时间」和「金额」两列</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="px-5 py-4">
          <ExportGuideContent />
        </div>
      </div>
    </div>
  );
}
