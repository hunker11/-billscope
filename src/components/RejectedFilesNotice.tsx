import { AlertTriangle, X } from 'lucide-react';
import { rejectReason } from '../lib/csv';

/**
 * 被拒绝文件的即时提示
 *
 * 拖入不支持的格式时，浏览器不会给任何反馈，用户会以为「拖拽没生效」。
 * 这里把「哪个文件、为什么不行、接下来怎么办」一次性说清楚。
 */
export function RejectedFilesNotice({
  files,
  onDismiss,
}: {
  files: File[];
  onDismiss: () => void;
}) {
  if (files.length === 0) return null;

  const hasExcel = files.some((f) => /\.(xlsx|xls|xlsm)$/i.test(f.name));
  const hasArchive = files.some((f) => /\.(zip|rar|7z)$/i.test(f.name));

  const tips: string[] = [];
  if (hasExcel) tips.push('Excel 文件请在 Excel 里「另存为 → CSV UTF-8」，再重新上传');
  if (hasArchive) tips.push('压缩包请先解压，把里面的 CSV 拖进来');
  if (tips.length === 0) tips.push('只支持 CSV（.csv），请从账单平台导出后重试');

  return (
    <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-amber-900">{files.length} 个文件无法上传</p>
          <ul className="mt-1 space-y-0.5 text-xs text-amber-800">
            {files.map((file) => (
              <li key={`${file.name}-${file.size}`} className="truncate">
                <span className="font-medium">{file.name}</span>
                <span className="opacity-80"> —— {rejectReason(file)}</span>
              </li>
            ))}
          </ul>
          <ul className="mt-2 space-y-0.5 text-xs leading-relaxed text-amber-700">
            {tips.map((tip) => (
              <li key={tip}>· {tip}</li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-md p-0.5 text-amber-600 transition hover:bg-amber-100 hover:text-amber-800"
          aria-label="关闭提示"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
