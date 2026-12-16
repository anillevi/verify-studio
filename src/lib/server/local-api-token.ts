import crypto from "crypto";
import fs from "fs";
import path from "path";

/**
 * Per-installation local API token used by non-browser clients (MCP stdio
 * bridge, scripts). Stored in .verify-workbench/api-token with 0600 perms.
 * VERIFY_STUDIO_API_TOKEN overrides the file (useful for CI).
 */
const TOKEN_FILE = path.join(process.cwd(), ".verify-workbench", "api-token");

let cached: string | null = null;

export function getLocalApiToken(): string {
  const fromEnv = process.env.VERIFY_STUDIO_API_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  if (cached) return cached;
  try {
    const existing = fs.readFileSync(TOKEN_FILE, "utf8").trim();
    if (existing.length >= 32) {
      cached = existing;
      return existing;
    }
  } catch {
    // create below
  }
  const token = crypto.randomBytes(32).toString("base64url");
  try {
    fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true, mode: 0o700 });
    fs.writeFileSync(TOKEN_FILE, `${token}\n`, { encoding: "utf8", mode: 0o600 });
  } catch {
    // keep in memory for this process
  }
  cached = token;
  return token;
}
