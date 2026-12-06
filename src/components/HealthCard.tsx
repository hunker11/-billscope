import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type { HealthFinding, HealthReport } from '../lib/types';

interface Props {
  health: HealthReport;
}

const LEVEL_STYLE: Record<
  HealthFinding['level'],
  { icon: typeof Info; color: string; bg: string }
> = {
  good: { icon: CheckCircle2, color: 'text-emerald-600', bg: 'bg-emerald-50' },
  info: { icon: Info, color: 'text-sky-600', bg: 'bg-sky-50' },
  warn: { icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50' },
  risk: { icon: ShieldAlert, color: 'text-rose-600', bg: 'bg-rose-50' },
};

const GRADE_STYLE: Record<HealthReport['grade'], string> = {
  A: 'text-emerald-600 border-emerald-200 bg-emerald-50',
  B: 'text-sky-600 border-sky-200 bg-sky-50',
  C: 'text-amber-600 border-amber-200 bg-amber-50',
  D: 'text-rose-600 border-rose-200 bg-rose-50',
};

/** 健康评分 + 体检结论 */
export function HealthCard({ health }: Props) {
  const circumference = 2 * Math.PI * 52;
  const progress = (health.score / 100) * circumference;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
        {/* 评分环 */}
        <div className="flex items-center gap-5">
          <div className="relative h-32 w-32 shrink-0">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
              <circle cx="60" cy="60" r="52" fill="none" stroke="#f1f5f9" strokeWidth="10" />
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke="currentColor"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${progress} ${circumference}`}
                className={
                  health.score >= 85
                    ? 'text-emerald-500'
                    : health.score >= 70
                      ? 'text-sky-500'
                      : health.score >= 55
                        ? 'text-amber-500'
                        : 'text-rose-500'
                }
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-3xl font-bold tabular-nums text-slate-900">{health.score}</span>
              <span className="text-[11px] text-slate-400">健康分</span>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border text-sm font-bold ${GRADE_STYLE[health.grade]}`}
              >
                {health.grade}
              </span>
              <h2 className="text-lg font-semibold text-slate-900">账单体检结论</h2>
            </div>
            <p className="mt-1.5 max-w-xs text-sm text-slate-500">
              从结余率、订阅负担、重复扣款、支出结构、月度波动五个维度综合评估。
            </p>
          </div>
        </div>

        {/* 结论列表 */}
        <ul className="flex-1 space-y-2 lg:border-l lg:border-slate-100 lg:pl-6">
          {health.findings.map((f, i) => {
            const style = LEVEL_STYLE[f.level];
            const Icon = style.icon;
            return (
              <li key={i} className="flex items-start gap-2.5">
                <span className={`mt-0.5 shrink-0 rounded-md p-1 ${style.bg}`}>
                  <Icon className={`h-3.5 w-3.5 ${style.color}`} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800">{f.title}</p>
                  <p className="text-xs leading-relaxed text-slate-500">{f.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
