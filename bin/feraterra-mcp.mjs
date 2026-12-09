#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PACKAGE_ROOT = path.resolve(__dirname, "..");

export const SERVER_NAME = "feraterra-mcp";
export const SERVER_VERSION = PACKAGE_VERSION;
export const BUNDLED_SKILL_PATH = path.join(PACKAGE_ROOT, "skills", "feraterra-trading", "SKILL.md");
export const SUPPORTED_MCP_PROTOCOL_VERSIONS = Object.freeze([
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
]);

function detectLocalPythonServer() {
  if (process.env.FERATERRA_MCP_FORCE_REMOTE === "1") {
    return null;
  }
  for (const py of ["python3", "python"]) {
    const probe = spawnSync(py, ["-c", "import feraterra_mcp.server"], {
      stdio: "ignore",
      timeout: 3000,
    });
    if (probe && probe.status === 0) {
      return py;
    }
  }
  return null;
}

export function installSkillTargets(argv) {
  let targetDir = process.cwd();
  let doClaude = false;
  let doCursor = false;
  let doCodex = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--claude") doClaude = true;
    else if (arg === "--cursor") doCursor = true;
    else if (arg === "--codex") doCodex = true;
    else if (arg === "--dir" && argv[i + 1]) {
      targetDir = path.resolve(argv[++i]);
    }
  }
  if (!doClaude && !doCursor && !doCodex) {
    doClaude = true;
    doCursor = true;
    doCodex = true;
  }
  const skillText = fs.readFileSync(BUNDLED_SKILL_PATH, "utf8");
  const written = [];
  if (doClaude) {
    const p = path.join(targetDir, ".claude", "skills", "feraterra-trading", "SKILL.md");
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, skillText, "utf8");
    written.push(p);
  }
  if (doCursor) {
    const p = path.join(targetDir, ".cursor", "rules", "feraterra-trading.mdc");
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, skillText, "utf8");
    written.push(p);
  }
  if (doCodex) {
    const p = path.join(targetDir, ".agents", "skills", "feraterra-trading", "SKILL.md");
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, skillText, "utf8");
    written.push(p);
  }
  return written;
}

export function runSelfTest() {
  assert.equal(PACKAGE_VERSION, "5.0.0");
  assert.equal(strictBool("false", true), false);
  assert.equal(strictBool("true", false), true);
  assert.equal(usdToTicks("70000.25"), 7000025);
  assert.equal(ticksToUsd(7000025), 70000.25);
  assert.equal(validateEndpointUrl("https://feraterra.app/"), DEFAULT_FERATERRA_API_URL);
  assert.equal(validateEndpointUrl("http://127.0.0.1:8085/"), "http://127.0.0.1:8085");
  assert.throws(() => validateEndpointUrl("http://example.com"));
  assert.ok(fs.existsSync(BUNDLED_SKILL_PATH), "Bundled SKILL.md missing");
  const skillBody = fs.readFileSync(BUNDLED_SKILL_PATH, "utf8");
  assert.ok(skillBody.includes("Polymarket") && skillBody.includes("Hyperliquid"));
  const client = new FeraTerraClient({ licenseKey: "ft_live_test" });
  assert.equal(client.baseUrl, DEFAULT_FERATERRA_API_URL);
  assert.equal(client.mcpUrl, REMOTE_FERATERRA_MCP_URL);
}

function writeFramedResponse(objOrText, useContentLength) {
  const payloadStr = typeof objOrText === "string" ? objOrText : JSON.stringify(objOrText);
  if (useContentLength) {
    const buf = Buffer.from(payloadStr, "utf8");
    process.stdout.write(`Content-Length: ${buf.length}\r\n\r\n`);
    process.stdout.write(buf);
  } else {
    process.stdout.write(payloadStr + "\n");
  }
}

function messageExpectsResponse(parsed) {
  if (Array.isArray(parsed)) {
    return (
      parsed.length === 0 ||
      parsed.some(
        (item) => !item || typeof item !== "object" || Object.prototype.hasOwnProperty.call(item, "id")
      )
    );
  }
  return Boolean(parsed && typeof parsed === "object" && Object.prototype.hasOwnProperty.call(parsed, "id"));
}

async function handleRawRpcMessage(rawJsonStr, useContentLength, remoteUrl) {
  let parsed = null;
  try {
    parsed = JSON.parse(rawJsonStr);
  } catch {
    writeFramedResponse(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      useContentLength
    );
    return;
  }
  const expectsResp = messageExpectsResponse(parsed);
  try {
    const headers = {
      "Content-Type": "application/json",
      "Accept": "application/json",
      "User-Agent": `${SERVER_NAME}/${SERVER_VERSION}`,
    };
    const licKey = (process.env.FERATERRA_LICENSE_KEY || "").trim();
    if (licKey) {
      headers["Authorization"] = `Bearer ${licKey}`;
    }
    const resp = await fetch(remoteUrl, {
      method: "POST",
      headers,
      body: rawJsonStr,
    });
    if (resp.status === 202 || !expectsResp) {
      return;
    }
    const text = (await resp.text()).trim();
    if (text) {
      try {
        writeFramedResponse(JSON.parse(text), useContentLength);
      } catch {
        writeFramedResponse(text.replace(/\r?\n/g, " "), useContentLength);
      }
    }
  } catch (err) {
    if (expectsResp) {
      const errId =
        parsed && !Array.isArray(parsed) && Object.prototype.hasOwnProperty.call(parsed, "id")
          ? parsed.id
          : null;
      writeFramedResponse(
        {
          jsonrpc: "2.0",
          id: errId,
          error: {
            code: -32603,
            message: `Remote MCP bridge error (${remoteUrl}): ${err && err.message ? err.message : String(err)}`,
          },
        },
        useContentLength
      );
    }
  }
}

export function startStdioBridge() {
  const localPy = detectLocalPythonServer();
  if (localPy) {
    const child = spawn(localPy, ["-m", "feraterra_mcp.server"], {
      stdio: ["pipe", "pipe", "inherit"],
      env: process.env,
    });
    process.stdin.pipe(child.stdin);
    child.stdout.pipe(process.stdout);
    child.on("exit", (code) => process.exit(code ?? 0));
    return;
  }

  const remoteUrl = validateEndpointUrl(process.env.FERATERRA_MCP_URL || REMOTE_FERATERRA_MCP_URL);
  let buf = Buffer.alloc(0);
  let chain = Promise.resolve();

  function drainBuffer() {
    while (buf.length > 0) {
      let startIdx = 0;
      while (
        startIdx < buf.length &&
        (buf[startIdx] === 0x20 || buf[startIdx] === 0x09 || buf[startIdx] === 0x0d || buf[startIdx] === 0x0a)
      ) {
        startIdx++;
      }
      if (startIdx > 0) buf = buf.subarray(startIdx);
      if (buf.length === 0) break;

      const headAscii = buf.subarray(0, Math.min(buf.length, 32)).toString("ascii").toLowerCase();
      if (headAscii.startsWith("content-length:")) {
        let sepIdx = buf.indexOf("\r\n\r\n");
        let sepLen = 4;
        const lfSepIdx = buf.indexOf("\n\n");
        if (lfSepIdx !== -1 && (sepIdx === -1 || lfSepIdx < sepIdx)) {
          sepIdx = lfSepIdx;
          sepLen = 2;
        }
        if (sepIdx === -1) break;
        const headerBlock = buf.subarray(0, sepIdx).toString("ascii");
        const match = /content-length:\s*(\d+)/i.exec(headerBlock);
        if (!match) {
          buf = buf.subarray(sepIdx + sepLen);
          continue;
        }
        const bodyLen = parseInt(match[1], 10);
        if (buf.length < sepIdx + sepLen + bodyLen) break;
        const bodyStr = buf.subarray(sepIdx + sepLen, sepIdx + sepLen + bodyLen).toString("utf8");
        buf = buf.subarray(sepIdx + sepLen + bodyLen);
        chain = chain.then(() => handleRawRpcMessage(bodyStr, true, remoteUrl));
      } else {
        const nlIdx = buf.indexOf(0x0a);
        if (nlIdx === -1) break;
        const lineStr = buf.subarray(0, nlIdx).toString("utf8").trim();
        buf = buf.subarray(nlIdx + 1);
        if (lineStr) {
          chain = chain.then(() => handleRawRpcMessage(lineStr, false, remoteUrl));
        }
      }
    }
  }

  process.stdin.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    drainBuffer();
  });

  process.stdin.on("end", () => {
    const tail = buf.toString("utf8").trim();
    if (tail) {
      chain = chain.then(() => handleRawRpcMessage(tail, false, remoteUrl));
    }
    chain.finally(() => process.exit(0));
  });
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectEntry) {
  const args = process.argv.slice(2);
  if (args.includes("--version") || args.includes("-v")) {
    process.stdout.write(`${SERVER_VERSION}\n`);
    process.exit(0);
  }
  if (args.includes("--self-test")) {
    runSelfTest();
    process.stdout.write(`OK feraterra-mcp v${SERVER_VERSION} self-test passed\n`);
    process.exit(0);
  }
  if (args[0] === "install-skill") {
    const written = installSkillTargets(args.slice(1));
    for (const p of written) {
      process.stdout.write(`Installed skill: ${p}\n`);
    }
    process.exit(0);
  }
  startStdioBridge();
}
