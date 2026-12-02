import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from './ui/Button';

interface ErrorBoundaryProps {
  children: ReactNode;
  scopeTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Erro inesperado de renderização.',
    };
  }

  public override componentDidCatch(_error: Error, _errorInfo: ErrorInfo): void {
    // Erros fatais já são contidos na fronteira React sem expor dados sensíveis no console
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-[260px] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-[#B91C1C]/35 bg-[var(--bg-surface)] p-5 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-[#B91C1C]">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="text-sm font-semibold">
                {this.props.scopeTitle ?? 'Falha inesperada na interface'}
              </h3>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Esta tela encontrou um erro inesperado, mas seus dados no banco criptografado permanecem íntegros e protegidos.
            </p>
            <div className="rounded bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-mono text-[var(--text-secondary)] break-words">
              {this.state.errorMessage}
            </div>
            <div className="flex gap-2 pt-1">
              <Button size="sm" onClick={this.handleReset}>
                <RotateCw className="h-3.5 w-3.5" />
                Tentar Novamente
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
