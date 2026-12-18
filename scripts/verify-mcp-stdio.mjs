#!/usr/bin/env node
/**
 * Zero-dependency stdio-to-HTTP MCP bridge for Verify Studio.
 * Connects stdio MCP clients (Claude Desktop, Cursor, VS Code, Antigravity)
 * to Verify Studio's local read-only MCP endpoint at http://localhost:10100/api/mcp.
 *
 * MCP 2025-11-25: credentials come from the environment (stdio servers don't use the
 * OAuth flow), the negotiated protocol version is sent as MCP-Protocol-Version on every
 * request after initialize, and logs go to stderr only (stdout carries JSON-RPC).
 */
import readline from "node:readline";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Local API token: required by Verify Studio's API guard for non-browser clients.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
function readLocalToken() {
  if (process.env.VERIFY_STUDIO_API_TOKEN) return process.env.VERIFY_STUDIO_API_TOKEN.trim();
  const candidates = [
    process.env.VERIFY_STUDIO_TOKEN_FILE,
    path.join(process.cwd(), ".verify-workbench", "api-token"),
    path.join(__dirname, "..", ".verify-workbench", "api-token"),
  ].filter(Boolean);
  for (const file of candidates) {
    try {
      const t = fs.readFileSync(file, "utf8").trim();
      if (t) return t;
    } catch {}
  }
  return "";
}
const API_TOKEN = readLocalToken();
if (!API_TOKEN) process.stderr.write("verify-studio-mcp: no local API token found; calls will be refused (401).\n");
let protocolVersion = "";

const MCP_ENDPOINT =
  process.env.VERIFY_STUDIO_MCP_URL || "http://127.0.0.1:10100/api/mcp";

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Invalid JSON received on stdio" },
      }) + "\n"
    );
    return;
  }

  try {
    const res = await fetch(MCP_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "User-Agent": "verify-studio-mcp-stdio",
        ...(protocolVersion && msg.method !== "initialize" ? { "MCP-Protocol-Version": protocolVersion } : {}),
        ...(API_TOKEN ? { "x-verify-studio-token": API_TOKEN } : {}),
      },
      body: JSON.stringify(msg),
    });

    // Notifications (202 No Content) expect no response on stdio
    if (res.status === 202 || res.status === 204) return;

    const text = await res.text();
    if (msg.method === "initialize") {
      try {
        protocolVersion = JSON.parse(text)?.result?.protocolVersion ?? "";
      } catch {}
    }
    if (text.trim()) {
      process.stdout.write(text.trim() + "\n");
    }
  } catch (err) {
    if (msg.id !== undefined) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: msg.id,
          error: {
            code: -32000,
            message: `Verify Studio MCP bridge could not reach ${MCP_ENDPOINT}. Ensure Verify Studio is running on port 10100. (${err instanceof Error ? err.message : String(err)})`,
          },
        }) + "\n"
      );
    }
  }
});
