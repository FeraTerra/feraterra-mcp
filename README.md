# feraterra-mcp (`@feraterra/mcp`)

Zero-dependency Node.js (`>=20`) Model Context Protocol (MCP) `stdio` and Streamable HTTP server, agent skill installer, and ESM/TypeScript client for **Fera Terra**: the queue-accurate C++23 L3 Price-Time FIFO Shadow-CLOB and execution simulator for **Polymarket** and **Hyperliquid** trading bots.

- **Website & Live C++23 Sandbox:** [https://feraterra.app](https://feraterra.app)
- **Operational Manual & 21-Command CLI Reference:** [https://feraterra.app/docs](https://feraterra.app/docs)
- **Live `0x` Wallet Execution Audit & Whale Copy-Sim:** [https://feraterra.app/audit](https://feraterra.app/audit)
- **Local Python C++23 Engine (`arena-server`):** `pip install -U feraterra`

## 1. Connect in Claude Code, Cursor, or Windsurf

### Direct Streamable HTTP (zero install)
```bash
claude mcp add --transport http feraterra https://mcp.feraterra.app/mcp
```

### Stdio via `npx` (delegates to local C++23 Python engine when installed, or bridges to `https://mcp.feraterra.app/mcp`)
```json
{
  "mcpServers": {
    "feraterra": {
      "command": "npx",
      "args": ["-y", "feraterra-mcp"]
    }
  }
}
```
Set `FERATERRA_LICENSE_KEY="ft_live_..."` in your MCP `env` block to unlock full 2,000-fill `copy-sim` curves, 5-point C++23 `feraterra_tune_wallet` spread sweeps, and 60-book L2 market scans (`$9` One-Time 7-Day Pro Pass at [https://feraterra.app/#pricing](https://feraterra.app/#pricing)).

## 2. Install Agent Skill (`Claude Code`, `Cursor`, `Codex`)

```bash
npx -y feraterra-mcp install-skill --claude --cursor --codex
```

## 3. ESM / TypeScript SDK Usage

```js
import { FeraTerraClient } from "feraterra-mcp";

const client = new FeraTerraClient();
const scan = await client.scanMarkets({ venue: "all", direction: "positive", clip_usd: 5000 });
console.log(scan);
```
