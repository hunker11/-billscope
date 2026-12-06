import { FileSpreadsheet, Lock, Sparkles, Upload } from 'lucide-react';
import { useRef, useState } from 'react';

interface Props {
  onFiles: (files: File[]) => void;
  onUseSample: () => void;
  isParsing: boolean;
  hasData: boolean;
}

/** 上传区：拖拽或点击选择 CSV */
export function UploadZone({ onFiles, onUseSample, isParsing, hasData }: Props) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = [...e.dataTransfer.files].filter(
      (f) => f.name.toLowerCase().endsWith('.csv') || f.type.includes('csv') || f.type === 'text/plain',
    );
    if (files.length > 0) onFiles(files);
  };

  const handleSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    if (files.length > 0) onFiles(files);
    e.target.value = '';
  };

  return (
    <section className="mx-auto max-w-3xl px-4">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          给你的账单做个体检
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-base text-slate-500">
          导入支付宝、微信或银行导出的 CSV 账单，自动归类支出、揪出忘了在扣钱的订阅、生成现金流报告。
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`group cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center transition ${
          dragging
            ? 'border-slate-900 bg-slate-100'
            : 'border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50/60'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".csv,text/csv,text/plain"
          multiple
          onChange={handleSelect}
          className="hidden"
        />
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-900 text-white transition group-hover:scale-105">
          {isParsing ? (
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
          ) : (
            <Upload className="h-6 w-6" />
          )}
        </div>
        <p className="text-base font-medium text-slate-800">
          {isParsing ? '正在解析账单…' : '拖拽 CSV 账单到这里，或点击选择文件'}
        </p>
        <p className="mt-1.5 text-sm text-slate-400">
          支持支付宝 / 微信 / 银行导出的 CSV，可一次选择多个文件合并分析
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={onUseSample}
          disabled={isParsing}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4 text-amber-500" />
          {hasData ? '重新加载示例数据' : '先用示例数据试试'}
        </button>
      </div>

      {/* 隐私承诺 —— 这是纯前端工具最重要的卖点 */}
      <div className="mt-8 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/80 bg-white/60 p-4">
          <Lock className="mb-2 h-4 w-4 text-emerald-600" />
          <p className="text-sm font-medium text-slate-800">数据不离开浏览器</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            所有解析与计算都在本地完成，没有后端，不会上传任何服务器。
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white/60 p-4">
          <FileSpreadsheet className="mb-2 h-4 w-4 text-sky-600" />
          <p className="text-sm font-medium text-slate-800">多份账单合并</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            支付宝 + 微信 + 银行卡一起导入，自动去重并统一分类口径。
          </p>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white/60 p-4">
          <Sparkles className="mb-2 h-4 w-4 text-violet-600" />
          <p className="text-sm font-medium text-slate-800">订阅自动识别</p>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            基于金额稳定性与扣款周期规律，找出容易被忽略的自动续费。
          </p>
        </div>
      </div>
    </section>
  );
}
