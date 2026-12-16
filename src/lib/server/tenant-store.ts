import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import type {
  TenantFormInput,
  TenantProfilePublic,
  TenantProfileStored,
} from "@/lib/types";
import { assertAllowedTenantUrl } from "@/lib/tenant-url";

const WORKBENCH_DIR = path.join(process.cwd(), ".verify-workbench");
const TENANTS_FILE = path.join(WORKBENCH_DIR, "tenants.json");
const ENV_LOCAL_FILE = path.join(process.cwd(), ".env.local");
const ENV_KEY_NAME = "VERIFY_STUDIO_ENCRYPTION_KEY";

interface EncryptedEnvelope {
  version: 1;
  algorithm: "aes-256-gcm";
  iv: string;
  tag: string;
  ciphertext: string;
}

let cachedKeyBuffer: Buffer | null = null;

async function getOrCreateEncryptionKey(): Promise<Buffer> {
  if (cachedKeyBuffer) return cachedKeyBuffer;

  let hexKey = process.env[ENV_KEY_NAME]?.trim();

  if (!hexKey) {
    // Try reading .env.local directly in case it was written after Next.js booted
    try {
      const envContent = await fs.readFile(ENV_LOCAL_FILE, "utf8");
      const match = envContent.match(
        new RegExp(`^${ENV_KEY_NAME}=([0-9a-fA-F]{64})\\s*$`, "m")
      );
      if (match?.[1]) {
        hexKey = match[1];
      }
    } catch {
      // .env.local does not exist yet
    }
  }

  if (!hexKey) {
    hexKey = crypto.randomBytes(32).toString("hex");
    process.env[ENV_KEY_NAME] = hexKey;
    const line = `\n# Local encryption key for Verify Studio (.verify-workbench/tenants.json)\n${ENV_KEY_NAME}=${hexKey}\n`;
    try {
      await fs.appendFile(ENV_LOCAL_FILE, line, { encoding: "utf8", mode: 0o600 });
    } catch {
      // Fallback: keep key in memory for this session
    }
  }

  // Derive a 32-byte key cleanly whether user provided 64-char hex or an arbitrary passphrase
  if (/^[0-9a-fA-F]{64}$/.test(hexKey)) {
    cachedKeyBuffer = Buffer.from(hexKey, "hex");
  } else {
    cachedKeyBuffer = crypto.createHash("sha256").update(hexKey).digest();
  }
  return cachedKeyBuffer;
}

async function encryptJson(data: TenantProfileStored[]): Promise<EncryptedEnvelope> {
  const key = await getOrCreateEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(data), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    version: 1,
    algorithm: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

async function decryptJson(envelope: EncryptedEnvelope): Promise<TenantProfileStored[]> {
  const key = await getOrCreateEncryptionKey();
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const ciphertext = Buffer.from(envelope.ciphertext, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const parsed = JSON.parse(plaintext.toString("utf8"));
  return Array.isArray(parsed) ? (parsed as TenantProfileStored[]) : [];
}

async function readAllStoredTenants(): Promise<TenantProfileStored[]> {
  try {
    const raw = await fs.readFile(TENANTS_FILE, "utf8");
    const envelope = JSON.parse(raw) as EncryptedEnvelope;
    if (envelope?.version === 1 && envelope.algorithm === "aes-256-gcm") {
      return await decryptJson(envelope);
    }
    return [];
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") return [];
    throw new Error(
      "Failed to decrypt .verify-workbench/tenants.json. Ensure VERIFY_STUDIO_ENCRYPTION_KEY in .env.local matches the key that encrypted it."
    );
  }
}

async function writeAllStoredTenants(tenants: TenantProfileStored[]): Promise<void> {
  await fs.mkdir(WORKBENCH_DIR, { recursive: true, mode: 0o700 });
  const envelope = await encryptJson(tenants);
  await fs.writeFile(TENANTS_FILE, JSON.stringify(envelope, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
}

export function toPublicTenant(stored: TenantProfileStored): TenantProfilePublic {
  return {
    id: stored.id,
    label: stored.label,
    environment: stored.environment,
    tenantUrl: stored.tenantUrl,
    clientId: stored.clientId,
    hasClientSecret: Boolean(stored.clientSecret),
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
  };
}

export async function listPublicTenants(): Promise<TenantProfilePublic[]> {
  const stored = await readAllStoredTenants();
  return stored.map(toPublicTenant);
}

export async function getTenantWithSecret(id: string): Promise<TenantProfileStored | null> {
  const stored = await readAllStoredTenants();
  return stored.find((t) => t.id === id) ?? null;
}

export async function createTenant(input: TenantFormInput): Promise<TenantProfilePublic> {
  const tenants = await readAllStoredTenants();
  const now = new Date().toISOString();
  const record: TenantProfileStored = {
    id: crypto.randomUUID(),
    label: input.label.trim(),
    environment: input.environment,
    tenantUrl: assertAllowedTenantUrl(input.tenantUrl),
    clientId: input.clientId.trim(),
    clientSecret: (input.clientSecret ?? "").trim(),
    hasClientSecret: Boolean(input.clientSecret?.trim()),
    createdAt: now,
    updatedAt: now,
  };
  tenants.push(record);
  await writeAllStoredTenants(tenants);
  return toPublicTenant(record);
}

export async function updateTenant(
  id: string,
  input: TenantFormInput
): Promise<TenantProfilePublic | null> {
  const tenants = await readAllStoredTenants();
  const idx = tenants.findIndex((t) => t.id === id);
  if (idx === -1) return null;

  const existing = tenants[idx];
  const nextSecret =
    input.clientSecret && input.clientSecret.trim().length > 0
      ? input.clientSecret.trim()
      : existing.clientSecret;

  const updated: TenantProfileStored = {
    ...existing,
    label: input.label.trim(),
    environment: input.environment,
    tenantUrl: assertAllowedTenantUrl(input.tenantUrl),
    clientId: input.clientId.trim(),
    clientSecret: nextSecret,
    hasClientSecret: Boolean(nextSecret),
    updatedAt: new Date().toISOString(),
  };

  tenants[idx] = updated;
  await writeAllStoredTenants(tenants);
  return toPublicTenant(updated);
}

export async function deleteTenant(id: string): Promise<boolean> {
  const tenants = await readAllStoredTenants();
  const next = tenants.filter((t) => t.id !== id);
  if (next.length === tenants.length) return false;
  await writeAllStoredTenants(next);
  return true;
}
