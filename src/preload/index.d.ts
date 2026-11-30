import type { JurisFlowApi } from './index';

declare global {
  interface Window {
    jurisflow: JurisFlowApi;
  }
}

export {};
