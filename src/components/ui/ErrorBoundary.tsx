import React from 'react';
import { ToolButton } from './ToolButton';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[PackItUp] Uncaught UI error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen flex items-center justify-center bg-[#121214] text-[#e4e4e7] p-6">
          <div className="w-full max-w-md bg-[#18181b] border border-[#2e2e33] rounded-[2px] p-5 flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <h1 className="text-sm font-semibold text-[#e4e4e7]">
                Something went wrong
              </h1>
              <p className="text-xs text-[#a1a1aa]">
                The workspace hit an unexpected error and stopped rendering this view.
              </p>
            </div>
            <pre className="p-2.5 bg-[#0e0e10] border border-[#2e2e33] rounded-[2px] font-mono-tech text-[11px] text-[#f87171] whitespace-pre-wrap break-words max-h-40 overflow-auto">
              {this.state.message}
            </pre>
            <div className="flex items-center justify-end gap-2">
              <ToolButton
                size="md"
                onClick={() => this.setState({ hasError: false, message: '' })}
              >
                Try Recover
              </ToolButton>
              <ToolButton
                size="md"
                variant="primary"
                onClick={() => window.location.reload()}
              >
                Reload App
              </ToolButton>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
