import { formatMoney } from '../lib/analyze';
import type { MerchantStat } from '../lib/types';

interface Props {
  data: MerchantStat[];
  onSelect?: (merchant: string | undefined) => void;
  selected?: string;
}

/** Top 商户横向条形图 */
export function MerchantBars({ data, onSelect, selected }: Props) {
  if (data.length === 0) {
    return <p className="py-12 text-center text-sm text-slate-400">暂无数据</p>;
  }

  const max = Math.max(...data.map((d) => d.amount), 1);

  return (
    <ul className="space-y-2.5">
      {data.map((d) => {
        const pct = (d.amount / max) * 100;
        const isSelected = selected === d.merchant;
        return (
          <li key={d.merchant}>
            <button
              type="button"
              onClick={() => onSelect?.(isSelected ? undefined : d.merchant)}
              className={`group block w-full rounded-lg px-2 py-1.5 text-left transition ${
                isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
              }`}
            >
              <div className="mb-1 flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-sm text-slate-700">{d.merchant}</span>
                <span className="shrink-0 text-sm font-medium tabular-nums text-slate-900">
                  {formatMoney(d.amount)}
                  <span className="ml-1.5 text-xs font-normal text-slate-400">{d.count} 笔</span>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-slate-800 transition-all duration-500 group-hover:bg-slate-600"
                  style={{ width: `${Math.max(pct, 2)}%` }}
                />
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
