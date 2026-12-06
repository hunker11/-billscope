import { formatCompact } from '../lib/analyze';
import type { MonthlyPoint } from '../lib/types';

interface Props {
  data: MonthlyPoint[];
  /** 高亮某个月 */
  highlight?: string;
  onSelect?: (month: string | undefined) => void;
}

/**
 * 月度现金流图：收入与支出并排柱状
 * 纯 SVG 自绘，零依赖，体积可控；净结余见 tooltip 与下方统计卡
 */
export function MonthlyChart({ data, highlight, onSelect }: Props) {
  if (data.length === 0) {
    return <p className="py-12 text-center text-sm text-slate-400">暂无数据</p>;
  }

  const width = 760;
  const height = 260;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 34;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const max = Math.max(...data.map((d) => Math.max(d.income, d.expense)), 1);
  // 取整到好看的刻度
  const niceMax = niceCeil(max);

  const slot = plotW / data.length;
  const barW = Math.min(22, slot * 0.3);
  const gap = 3;

  const yScale = (v: number) => padTop + plotH - (v / niceMax) * plotH;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * niceMax);

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full min-w-[560px]"
        role="img"
        aria-label="月度收支趋势图"
      >
        {/* 网格线与 Y 轴刻度 */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={yScale(t)}
              y2={yScale(t)}
              stroke="#e2e8f0"
              strokeDasharray={t === 0 ? undefined : '3 3'}
            />
            <text x={padLeft - 8} y={yScale(t) + 4} textAnchor="end" className="fill-slate-400 text-[10px]">
              {t === 0 ? '0' : formatCompact(t)}
            </text>
          </g>
        ))}

        {data.map((d, i) => {
          const cx = padLeft + slot * i + slot / 2;
          const isSelected = highlight === d.month;
          const dimmed = highlight !== undefined && !isSelected;
          const label = `${d.month}，收入 ${formatCompact(d.income)}，支出 ${formatCompact(d.expense)}，结余 ${formatCompact(d.net)}`;

          const toggle = () => onSelect?.(isSelected ? undefined : d.month);

          return (
            <g
              key={d.month}
              className={onSelect ? 'cursor-pointer focus:outline-none' : undefined}
              opacity={dimmed ? 0.35 : 1}
              onClick={toggle}
              // 键盘可达：Enter / 空格 等同点击
              {...(onSelect
                ? {
                    role: 'button',
                    tabIndex: 0,
                    'aria-pressed': isSelected,
                    'aria-label': label,
                    onKeyDown: (e: React.KeyboardEvent<SVGGElement>) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggle();
                      }
                    },
                  }
                : {})}
            >
              {/* 收入柱 */}
              <rect
                x={cx - barW - gap / 2}
                y={yScale(d.income)}
                width={barW}
                height={Math.max(0, padTop + plotH - yScale(d.income))}
                rx={3}
                fill="#10b981"
              />
              {/* 支出柱 */}
              <rect
                x={cx + gap / 2}
                y={yScale(d.expense)}
                width={barW}
                height={Math.max(0, padTop + plotH - yScale(d.expense))}
                rx={3}
                fill="#f43f5e"
              />
              {/* 月份标签 */}
              <text x={cx} y={height - 14} textAnchor="middle" className="fill-slate-500 text-[10px]">
                {d.month.slice(2)}
              </text>
              {/* 选中指示 */}
              {isSelected && (
                <line
                  x1={cx - slot / 2 + 4}
                  x2={cx + slot / 2 - 4}
                  y1={height - 6}
                  y2={height - 6}
                  stroke="#0f172a"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              )}
              <title>
                {d.month}｜收入 {formatCompact(d.income)}｜支出 {formatCompact(d.expense)}｜结余{' '}
                {formatCompact(d.net)}
              </title>
            </g>
          );
        })}
      </svg>

      <div className="mt-2 flex items-center justify-center gap-5 text-xs text-slate-500">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
          收入
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
          支出
        </span>
        {onSelect && <span className="text-slate-400">点击柱状图可筛选该月明细</span>}
      </div>
    </div>
  );
}

/** 把最大值向上取整到 1/2/5 × 10^n */
function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const exp = Math.floor(Math.log10(value));
  const base = 10 ** exp;
  const fraction = value / base;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * base;
}
