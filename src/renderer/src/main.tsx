import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/globals.css';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Elemento raiz #root não encontrado.');
}

createRoot(rootEl).render(
  <StrictMode>
    <ErrorBoundary scopeTitle="Erro crítico na inicialização do JurisFlow">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
