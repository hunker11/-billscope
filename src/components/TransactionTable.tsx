import { ArrowDownLeft, ArrowUpRight, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CATEGORIES } from '../lib/categories';
import { formatDate, formatMoney } from '../lib/analyze';
import type { Transaction } from '../lib/types';

interface Props {
  transactions: Transaction[];
  /** 外部传入的筛选条件（来自图表点击） */
  filterMonth?: string;
  filterCategory?: string;
  filterMerchant?: string;
  onClearFilters?: () => void;
}

const PAGE_SIZE = 50;

/** 交易明细表：支持搜索、分类筛选、分页 */
export function TransactionTable({
  transactions,
  filterMonth,
  filterCategory,
  filterMerchant,
  onClearFilters,
}: Props) {
  const [keyword, setKeyword] = useState('');
  const [category, setCategory] = useState('all');
  const [direction, setDirection] = useState<'all' | 'expense' | 'income'>('all');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return transactions.filter((t) => {
      if (filterMonth && t.date.slice(0, 7) !== filterMonth) return false;
      if (filterCategory && t.category !== filterCategory) return false;
      if (filterMerchant && t.merchant !== filterMerchant) return false;
      if (category !== 'all' && t.category !== category) return false;
      if (direction !== 'all' && t.direction !== direction) return false;
      if (kw) {
        const hay = `${t.merchant} ${t.description}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [transactions, filterMonth, filterCategory, filterMerchant, category, direction, keyword]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const filteredSum = useMemo(() => {
    const income = filtered.filter((t) => t.direction === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = filtered.filter((t) => t.direction === 'expense').reduce((s, t) => s + t.amount, 0);
    return { income, expense };
  }, [filtered]);

  const hasExternalFilter = Boolean(filterMonth || filterCategory || filterMerchant);

  return (
    <div className="space-y-4">
      {/* 筛选栏 */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => {
              setKeyword(e.target.value);
              setPage(1);
            }}
            placeholder="搜索商户或商品说明"
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none transition focus:border-slate-400"
          />
        </div>

        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-slate-400"
          aria-label="按分类筛选"
        >
          <option value="all">全部分类</option>
          {Object.values(CATEGORIES).map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>

        <select
          value={direction}
          onChange={(e) => {
            setDirection(e.target.value as typeof direction);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-slate-400"
          aria-label="按方向筛选"
        >
          <option value="all">全部方向</option>
          <option value="expense">仅支出</option>
          <option value="income">仅收入</option>
        </select>

        {hasExternalFilter && (
          <button
            type="button"
            onClick={onClearFilters}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white transition hover:bg-slate-700"
          >
            <X className="h-3.5 w-3.5" />
            清除图表筛选
          </button>
        )}
      </div>

      {/* 汇总条 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          共 <strong className="font-medium text-slate-700">{filtered.length}</strong> 笔
          {hasExternalFilter && (
            <span className="ml-1 text-slate-400">
              （{[
                filterMonth && `月份 ${filterMonth}`,
                filterCategory && `分类 ${CATEGORIES[filterCategory as keyof typeof CATEGORIES]?.label}`,
                filterMerchant && `商户 ${filterMerchant}`,
              ]
                .filter(Boolean)
                .join('，')}
              ）
            </span>
          )}
        </span>
        <span className="flex gap-4 tabular-nums">
          <span>
            收入 <strong className="font-medium text-emerald-600">{formatMoney(filteredSum.income)}</strong>
          </span>
          <span>
            支出 <strong className="font-medium text-rose-600">{formatMoney(filteredSum.expense)}</strong>
          </span>
        </span>
      </div>

      {/* 表格 */}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[640px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
              <th className="px-4 py-2.5 font-medium">日期</th>
              <th className="px-4 py-2.5 font-medium">商户</th>
              <th className="px-4 py-2.5 font-medium">说明</th>
              <th className="px-4 py-2.5 font-medium">分类</th>
              <th className="px-4 py-2.5 text-right font-medium">金额</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {pageItems.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-400">
                  没有符合条件的交易
                </td>
              </tr>
            ) : (
              pageItems.map((t) => {
                const meta = CATEGORIES[t.category];
                return (
                  <tr key={t.id} className="transition hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-slate-500">
                      {formatDate(t.date)}
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-2.5 font-medium text-slate-800">
                      {t.merchant}
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-2.5 text-slate-500">
                      {t.description || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: meta.hex }}
                        />
                        {meta.label}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums">
                      <span
                        className={
                          t.direction === 'income'
                            ? 'inline-flex items-center gap-1 text-emerald-600'
                            : 'inline-flex items-center gap-1 text-slate-900'
                        }
                      >
                        {t.direction === 'income' ? (
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5 text-slate-300" />
                        )}
                        {t.direction === 'income' ? '+' : '-'}
                        {formatMoney(t.amount)}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 分页 */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-xs text-slate-400">
            第 {safePage} / {totalPages} 页
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              上一页
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              下一页
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
