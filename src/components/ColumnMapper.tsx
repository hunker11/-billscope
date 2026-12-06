import { X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cleanCell } from '../lib/csv';
import { parseAmount, parseDate } from '../lib/parser';
import type { BillField, ParsedTable } from '../lib/types';

/**
 * 列映射面板
 *
 * 自动识别失败时（表头太奇怪、导出格式改版），让用户手动指定哪一列是什么。
 * 下方实时预览前 5 行的解析结果，所见即所得。
 */

const FIELDS: { key: BillField; label: string; required: boolean; hint: string }[] = [
  { key: 'date', label: '交易时间', required: true, hint: '必填' },
  { key: 'amount', label: '金额', required: true, hint: '必填' },
  { key: 'direction', label: '收支方向', required: false, hint: '没有则按金额正负判断' },
  { key: 'merchant', label: '商户 / 对方', required: false, hint: '用于聚合与订阅识别' },
  { key: 'description', label: '商品说明', required: false, hint: '用于分类' },
  { key: 'category', label: '账单分类', required: false, hint: '有则参与分类判断' },
  { key: 'status', label: '交易状态', required: false, hint: '用于过滤失败交易' },
];

interface Props {
  fileName: string;
  table: ParsedTable;
  onApply: (columns: Partial<Record<BillField, number>>) => void;
  onCancel: () => void;
}

export function ColumnMapper({ fileName, table, onApply, onCancel }: Props) {
  const [columns, setColumns] = useState<Partial<Record<BillField, number>>>(table.columns);

  const setColumn = (field: BillField, value: string) => {
    setColumns((prev) => {
      const next = { ...prev };
      if (value === '') next[field] = undefined;
      else next[field] = Number(value);
      return next;
    });
  };

  const preview = useMemo(() => {
    const cell = (row: string[], field: BillField): string => {
      const idx = columns[field];
      return idx === undefined ? '' : cleanCell(row[idx]);
    };

    return table.rows.slice(0, 5).map((row) => {
      const amount = parseAmount(cell(row, 'amount'));
      const date = parseDate(cell(row, 'date'));
      return {
        date: date ? date.slice(0, 10) : '—',
        amount: amount === null ? '—' : amount.toFixed(2),
        merchant: cell(row, 'merchant') || cell(row, 'description') || '—',
      };
    });
  }, [columns, table.rows]);

  const canApply = columns.date !== undefined && columns.amount !== undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="my-8 w-full max-w-3xl rounded-2xl border border-slate-200 bg-white shadow-xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">手动指定列</h2>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              {fileName} · 识别到 {table.headers.length} 列、{table.rows.length} 行数据
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="space-y-5 px-5 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map((field) => (
              <label key={field.key} className="block">
                <span className="flex items-baseline gap-1.5 text-xs font-medium text-slate-700">
                  {field.label}
                  {field.required && <span className="text-rose-500">*</span>}
                  <span className="text-[11px] font-normal text-slate-400">{field.hint}</span>
                </span>
                <select
                  value={columns[field.key] === undefined ? '' : String(columns[field.key])}
                  onChange={(e) => setColumn(field.key, e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none transition focus:border-slate-400"
                  aria-label={field.label}
                >
                  <option value="">不使用</option>
                  {table.headers.map((header, idx) => (
                    <option key={idx} value={idx}>
                      {idx + 1}. {header || '（空列名）'}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-slate-700">解析预览（前 5 行）</p>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[420px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                    <th className="px-3 py-2 font-medium">日期</th>
                    <th className="px-3 py-2 text-right font-medium">金额</th>
                    <th className="px-3 py-2 font-medium">商户</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-xs text-slate-400">
                        没有可预览的数据行
                      </td>
                    </tr>
                  ) : (
                    preview.map((p, i) => (
                      <tr key={i} className={p.date === '—' || p.amount === '—' ? 'bg-amber-50/50' : undefined}>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums text-slate-500">{p.date}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-800">
                          {p.amount === '—' ? '—' : `¥${p.amount}`}
                        </td>
                        <td className="max-w-[240px] truncate px-3 py-2 text-slate-600">{p.merchant}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              标黄的行使「日期」或「金额」解析为空，说明该列可能选错了。
            </p>
          </div>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
          <span className="text-xs text-slate-400">
            {canApply ? '「时间」与「金额」已指定，可以应用' : '请先指定「交易时间」与「金额」'}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-sm text-slate-600 transition hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="button"
              disabled={!canApply}
              onClick={() => onApply(columns)}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              应用并解析
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
