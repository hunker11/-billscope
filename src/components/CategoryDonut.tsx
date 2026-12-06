import { formatMoney } from '../lib/analyze';
import type { CategoryStat } from '../lib/types';

interface Props {
  data: CategoryStat[];
  selected?: string;
  onSelect?: (category: string | undefined) => void;
}

/** 分类占比：环形图 + 明细列表 */
export function CategoryDonut({ data, selected, onSelect }: Props) {
  if (data.length === 0) {
    return <p className="py-12 text-center text-sm text-slate-400">暂无支出数据</p>;
  }

  const size = 180;
  const stroke = 26;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  // 每段的起始偏移由前面所有段的占比累加得出。
  // 用纯计算而不是在 map 里修改外部变量，避免 React Compiler 的不可变性告警。
  const segments = data.map((d, i) => {
    const length = d.share * circumference;
    const offset = data.slice(0, i).reduce((s, prev) => s + prev.share, 0) * circumference;
    return {
      ...d,
      dashArray: `${Math.max(length - 1.5, 0)} ${circumference}`,
      dashOffset: -offset,
    };
  });

  const current = data.find((d) => d.category === selected) ?? data[0];

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row">
      <div className="relative shrink-0">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#f1f5f9"
            strokeWidth={stroke}
          />
          {segments.map((seg) => (
            <circle
              key={seg.category}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={seg.hex}
              strokeWidth={selected === seg.category ? stroke + 4 : stroke}
              strokeDasharray={seg.dashArray}
              strokeDashoffset={seg.dashOffset}
              className={onSelect ? 'cursor-pointer transition-all' : 'transition-all'}
              onClick={() => onSelect?.(selected === seg.category ? undefined : seg.category)}
            >
              <title>
                {seg.label}：{formatMoney(seg.amount)}（{(seg.share * 100).toFixed(1)}%）
              </title>
            </circle>
          ))}
        </svg>
        {current && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xs text-slate-400">{current.label}</span>
            <span className="mt-0.5 text-lg font-semibold text-slate-900">
              {(current.share * 100).toFixed(1)}%
            </span>
          </div>
        )}
      </div>

      <ul className="w-full min-w-0 flex-1 space-y-1.5">
        {data.map((d) => {
          const isSelected = selected === d.category;
          return (
            <li key={d.category}>
              <button
                type="button"
                onClick={() => onSelect?.(isSelected ? undefined : d.category)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition ${
                  isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                }`}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.hex }} />
                <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{d.label}</span>
                <span className="shrink-0 text-xs text-slate-400">{d.count} 笔</span>
                <span className="shrink-0 text-sm font-medium tabular-nums text-slate-900">
                  {formatMoney(d.amount)}
                </span>
                <span className="w-12 shrink-0 text-right text-xs tabular-nums text-slate-400">
                  {(d.share * 100).toFixed(1)}%
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
