import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_FERATERRA_API_URL,
  FeraTerraClient,
  PACKAGE_VERSION,
  REMOTE_FERATERRA_MCP_URL,
  strictBool,
  ticksToUsd,
  usdToTicks,
  validateEndpointUrl,
} from "../src/index.mjs";
import { installSkillTargets, runSelfTest } from "../bin/feraterra-mcp.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIN_PATH = path.resolve(__dirname, "..", "bin", "feraterra-mcp.mjs");

test("SDK helpers and runSelfTest pass without errors", () => {
  runSelfTest();
  assert.equal(PACKAGE_VERSION, "5.0.0");
  assert.equal(DEFAULT_FERATERRA_API_URL, "https://feraterra.app");
  assert.equal(REMOTE_FERATERRA_MCP_URL, "https://mcp.feraterra.app/mcp");
  assert.equal(strictBool("1"), true);
  assert.equal(strictBool("off", true), false);
  assert.equal(usdToTicks(0.505, 0.001), 505);
  assert.equal(ticksToUsd(505, 0.001), 0.505);
  assert.equal(validateEndpointUrl("https://mcp.feraterra.app/mcp"), "https://mcp.feraterra.app/mcp");
});

test("installSkillTargets writes Claude, Cursor, and Codex skill files", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ft-skill-"));
  try {
    const written = installSkillTargets(["--claude", "--cursor", "--codex", "--dir", tmp]);
    assert.equal(written.length, 3);
    for (const p of written) {
      assert.ok(fs.existsSync(p));
      const body = fs.readFileSync(p, "utf8");
      assert.ok(body.includes("https://feraterra.app/docs"));
      assert.ok(!body.includes("\u2014"));
      assert.ok(!body.includes("->"));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("stdio bridge forwards JSON-RPC and Authorization Bearer license header", async () => {
  let receivedAuth = "";
  const srv = http.createServer((req, res) => {
    receivedAuth = req.headers["authorization"] || "";
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const msg = JSON.parse(body);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: msg.id,
          result: { protocolVersion: "2025-06-18", serverInfo: { name: "feraterra-mcp", version: "5.0.0" } },
        })
      );
    });
  });
  await new Promise((resolve) => srv.listen(0, "127.0.0.1", resolve));
  const port = srv.address().port;
  try {
    const child = spawn(process.execPath, [BIN_PATH], {
      env: {
        ...process.env,
        FERATERRA_MCP_FORCE_REMOTE: "1",
        FERATERRA_MCP_URL: `http://127.0.0.1:${port}/mcp`,
        FERATERRA_LICENSE_KEY: "ft_live_unit_test_token",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const outPromise = new Promise((resolve, reject) => {
      let out = "";
      child.stdout.on("data", (d) => (out += d.toString("utf8")));
      child.on("error", reject);
      child.on("close", () => resolve(out));
    });
    child.stdin.end(JSON.stringify({ jsonrpc: "2.0", id: 7, method: "initialize", params: {} }) + "\n");
    const rawOut = await outPromise;
    const parsed = JSON.parse(rawOut.trim());
    assert.equal(parsed.id, 7);
    assert.equal(parsed.result.serverInfo.version, "5.0.0");
    assert.equal(receivedAuth, "Bearer ft_live_unit_test_token");
  } finally {
    srv.close();
  }
});

test("FeraTerraClient sends Bearer token and parses JSON responses", async () => {
  let lastUrl = "";
  let lastHeaders = {};
  const client = new FeraTerraClient({
    baseUrl: "https://feraterra.app",
    licenseKey: "ft_live_abc",
    fetch: async (url, init) => {
      lastUrl = url;
      lastHeaders = init.headers;
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ ok: true, opportunities: [] }),
      };
    },
  });
  const res = await client.scanMarkets({ venue: "hyperliquid", top: 5 });
  assert.equal(res.ok, true);
  assert.ok(lastUrl.includes("/api/scan?venue=hyperliquid&top=5"));
  assert.equal(lastHeaders["Authorization"], "Bearer ft_live_abc");
});
