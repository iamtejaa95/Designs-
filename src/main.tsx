import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unable to load the portfolio view.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Portfolio render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-svh w-full flex-col items-center justify-center bg-[#09090b] px-6 text-center text-[#f5f3ee]">
          <p className="font-mono text-xs tracking-[0.2em] text-[#f2b705] uppercase">designs</p>
          <h1 className="mt-3 font-display text-2xl font-semibold">Something interrupted rendering</h1>
          <p className="mt-2 max-w-md text-sm text-[#a6a4ab]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 rounded-full border border-white/20 bg-white/10 px-5 py-2 text-xs font-medium tracking-wide text-white transition hover:bg-white/20"
          >
            Reload page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
