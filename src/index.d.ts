export declare const PACKAGE_VERSION: string;
export declare const DEFAULT_FERATERRA_API_URL: string;
export declare const REMOTE_FERATERRA_MCP_URL: string;

export declare function strictBool(val: unknown, defaultVal?: boolean): boolean;
export declare function usdToTicks(usdValue: number | string, tickSize?: number): number;
export declare function ticksToUsd(ticks: number | string, tickSize?: number): number;
export declare function validateEndpointUrl(rawUrl: string): string;

export interface FeraTerraClientOptions {
  baseUrl?: string;
  mcpUrl?: string;
  licenseKey?: string;
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

export declare class FeraTerraClient {
  baseUrl: string;
  mcpUrl: string;
  licenseKey: string;
  timeoutMs: number;
  constructor(options?: FeraTerraClientOptions);
  scanMarkets(params?: Record<string, string | number | boolean>): Promise<Record<string, unknown>>;
  auditWallet(wallet: string, options?: { venue?: string; maxFills?: number }): Promise<Record<string, unknown>>;
  simulateCopyTrade(
    wallet: string,
    options?: { venue?: string; clipUsd?: number; reactionDelayMs?: number; maxFills?: number }
  ): Promise<Record<string, unknown>>;
  callMcpTool(name: string, args?: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export default FeraTerraClient;
