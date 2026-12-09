export const PACKAGE_VERSION = "5.0.0";
export const DEFAULT_FERATERRA_API_URL = "https://feraterra.app";
export const REMOTE_FERATERRA_MCP_URL = "https://mcp.feraterra.app/mcp";

export function strictBool(val, defaultVal = false) {
  if (val === undefined || val === null) return Boolean(defaultVal);
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  const s = String(val).trim().toLowerCase();
  if (!s) return Boolean(defaultVal);
  if (s === "true" || s === "1" || s === "yes" || s === "on") return true;
  if (s === "false" || s === "0" || s === "no" || s === "off") return false;
  throw new TypeError(`Invalid boolean literal: ${val}`);
}

export function usdToTicks(usdValue, tickSize = 0.01) {
  const num = Number(usdValue);
  const tick = Number(tickSize);
  if (!Number.isFinite(num) || !Number.isFinite(tick) || tick <= 0) {
    throw new RangeError("usdValue and tickSize must be positive finite numbers");
  }
  return Math.round(num / tick);
}

export function ticksToUsd(ticks, tickSize = 0.01) {
  const t = Number(ticks);
  const tick = Number(tickSize);
  if (!Number.isFinite(t) || !Number.isFinite(tick) || tick <= 0) {
    throw new RangeError("ticks and tickSize must be finite numbers with tickSize > 0");
  }
  return Number((t * tick).toFixed(8));
}

export function validateEndpointUrl(rawUrl) {
  const parsed = new URL(String(rawUrl));
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Unsupported endpoint protocol: ${parsed.protocol}`);
  }
  const isLocal =
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "localhost" ||
    parsed.hostname === "::1";
  if (parsed.protocol === "http:" && !isLocal) {
    throw new Error("Plain HTTP is restricted to localhost / 127.0.0.1 endpoints");
  }
  return parsed.toString().replace(/\/$/, "");
}

export class FeraTerraClient {
  constructor(options = {}) {
    this.baseUrl = validateEndpointUrl(options.baseUrl || process.env.FERATERRA_API_URL || DEFAULT_FERATERRA_API_URL);
    this.mcpUrl = validateEndpointUrl(options.mcpUrl || process.env.FERATERRA_MCP_URL || REMOTE_FERATERRA_MCP_URL);
    this.licenseKey = String(options.licenseKey || process.env.FERATERRA_LICENSE_KEY || "").trim();
    this.timeoutMs = Number(options.timeoutMs || 30_000);
    this.fetchImpl = options.fetch || globalThis.fetch;
  }

  _headers(extra = {}) {
    const h = {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "User-Agent": `feraterra-mcp/${PACKAGE_VERSION}`,
      ...extra,
    };
    if (this.licenseKey) {
      h["Authorization"] = `Bearer ${this.licenseKey}`;
    }
    return h;
  }

  async _requestJson(url, init = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const resp = await this.fetchImpl(url, { ...init, signal: controller.signal });
      const text = await resp.text();
      const data = text ? JSON.parse(text) : {};
      if (!resp.ok) {
        const msg = (data && data.error) || `HTTP ${resp.status}`;
        const err = new Error(msg);
        err.status = resp.status;
        err.payload = data;
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async scanMarkets(params = {}) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this._requestJson(`${this.baseUrl}/api/scan${suffix}`, {
      method: "GET",
      headers: this._headers(),
    });
  }

  async auditWallet(wallet, options = {}) {
    return this._requestJson(`${this.baseUrl}/api/audit/wallet`, {
      method: "POST",
      headers: this._headers(),
      body: JSON.stringify({
        wallet,
        venue: options.venue || "auto",
        max_fills: options.maxFills ?? 250,
        ...(this.licenseKey ? { license_key: this.licenseKey } : {}),
      }),
    });
  }

  async simulateCopyTrade(wallet, options = {}) {
    return this._requestJson(`${this.baseUrl}/api/audit/copy`, {
      method: "POST",
      headers: this._headers(),
      body: JSON.stringify({
        wallet,
        venue: options.venue || "auto",
        clip_usd: options.clipUsd ?? 500,
        reaction_delay_ms: options.reactionDelayMs ?? 2000,
        max_fills: options.maxFills ?? 50,
        ...(this.licenseKey ? { license_key: this.licenseKey } : {}),
      }),
    });
  }

  async callMcpTool(name, args = {}) {
    const rpc = await this._requestJson(this.mcpUrl, {
      method: "POST",
      headers: this._headers(),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    });
    if (rpc.error) {
      throw new Error(rpc.error.message || JSON.stringify(rpc.error));
    }
    return rpc.result;
  }
}

export default FeraTerraClient;
