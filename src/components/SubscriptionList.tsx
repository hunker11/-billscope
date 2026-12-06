import { CalendarClock, PauseCircle } from 'lucide-react';
import { formatDate, formatMoney } from '../lib/analyze';
import { cycleLabel } from '../lib/export';
import type { Subscription } from '../lib/types';

interface Props {
  subscriptions: Subscription[];
  monthlyCost: number;
  onSelect?: (merchant: string | undefined) => void;
  selected?: string;
}

/** 订阅清单：这是本工具最有价值的部分 —— 找出「忘了在扣钱」的项目 */
export function SubscriptionList({ subscriptions, monthlyCost, onSelect, selected }: Props) {
  const active = subscriptions.filter((s) => s.active);
  const inactive = subscriptions.filter((s) => !s.active);

  if (subscriptions.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-slate-500">没有发现周期性重复扣款</p>
        <p className="mt-1 text-xs text-slate-400">
          导入包含 3 个月以上数据的账单，订阅识别会更准确
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-xl bg-violet-50/70 px-4 py-3">
        <span className="text-sm text-violet-900">
          发现 <strong className="font-semibold">{active.length}</strong> 项活跃订阅
          {inactive.length > 0 && (
            <span className="text-violet-600/70">，另有 {inactive.length} 项已停止</span>
          )}
        </span>
        <span className="text-sm text-violet-900">
          合计约 <strong className="text-base font-semibold tabular-nums">{formatMoney(monthlyCost)}</strong>
          <span className="text-violet-600/70"> / 月</span>
        </span>
      </div>

      <ul className="divide-y divide-slate-100">
        {[...active, ...inactive].map((sub) => {
          const isSelected = selected === sub.merchant;
          return (
            <li key={sub.merchant}>
              <button
                type="button"
                onClick={() => onSelect?.(isSelected ? undefined : sub.merchant)}
                className={`flex w-full items-center gap-4 px-2 py-3 text-left transition ${
                  isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                } ${sub.active ? '' : 'opacity-55'}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-900">{sub.merchant}</span>
                    {!sub.active && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">
                        <PauseCircle className="h-3 w-3" />
                        已停
                      </span>
                    )}
                    {sub.confidence >= 0.8 && sub.active && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-600">
                        高置信
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="h-3 w-3" />
                      {cycleLabel(sub.cycle)} · 约 {sub.intervalDays} 天
                    </span>
                    <span>共 {sub.count} 笔</span>
                    <span>
                      {formatDate(sub.firstDate)} 起
                      {sub.active && sub.daysSinceLast <= 60 && `，${sub.daysSinceLast} 天前扣过`}
                    </span>
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p className="text-sm font-semibold tabular-nums text-slate-900">
                    {formatMoney(sub.typicalAmount)}
                    <span className="text-xs font-normal text-slate-400">
                      {' '}
                      / {cycleLabel(sub.cycle).replace('每', '')}
                    </span>
                  </p>
                  <p className="text-xs tabular-nums text-slate-400">
                    年化 {formatMoney(sub.annualizedCost, 0)}
                  </p>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
