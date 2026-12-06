import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw, TriangleAlert } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * 渲染兜底：任一子组件抛错时展示可恢复界面，而不是整页白屏。
 * 账单数据全在内存里，刷新会丢，所以「重试」优先于「刷新」。
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[BillScope] 渲染异常', error, info.componentStack);
  }

  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-4 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <TriangleAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-5 text-xl font-semibold text-slate-900">页面出了点问题</h1>
        <p className="mt-2 text-sm text-slate-500">
          渲染时发生异常，账单数据仍保留在本地内存中。可以先点「重试」，仍不行再刷新页面。
        </p>
        <pre className="mt-4 max-h-32 w-full overflow-auto rounded-xl bg-slate-50 p-3 text-left text-xs text-slate-500">
          {error.message}
        </pre>
        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重试
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            刷新页面
          </button>
        </div>
      </div>
    );
  }
}
