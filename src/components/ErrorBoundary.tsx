import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred in the archive.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Archive ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let displayMessage = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed?.error) {
          displayMessage = `${parsed.operationType || 'Operation'} error on ${parsed.path || 'archive'}: ${parsed.error}`;
        }
      } catch {
        // Not JSON
      }

      return (
        <div className="min-h-screen bg-[#08090B] text-[#E5E5E5] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#15171B] border border-[#9B8050]/30 p-8 rounded-md">
            <p className="text-xs font-mono text-[#B32632] uppercase tracking-widest mb-2">
              Archive Recovery
            </p>
            <h2 className="text-3xl font-editorial text-[#D8C7A3] mb-3">
              Unable to load this record
            </h2>
            <p className="text-sm text-[#E5E5E5]/80 leading-relaxed mb-6 break-words">
              {displayMessage}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm font-medium bg-[#8B0000] hover:bg-[#B32632] text-[#E5E5E5] rounded transition-colors cursor-pointer"
            >
              Reload Archive
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
