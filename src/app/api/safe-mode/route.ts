import { NextResponse } from "next/server";
import { getTenantWithSecret } from "@/lib/server/tenant-store";
import {
  DEFAULT_UNLOCK_MINUTES,
  getSafeModeStatus,
  lockTenantWrites,
  unlockTenantWrites,
} from "@/lib/server/safe-mode";

export const dynamic = "force-dynamic";

/** GET /api/safe-mode?tenantId=… → current server-side Safe Mode status. */
export async function GET(req: Request) {
  const tenantId = new URL(req.url).searchParams.get("tenantId");
  if (!tenantId) {
    return NextResponse.json(
      { messageId: "MISSING_TENANT", messageDescription: "tenantId is required." },
      { status: 400 }
    );
  }
  if (tenantId === "__demo__") {
    return NextResponse.json({ tenantId, readOnly: false, demo: true });
  }
  return NextResponse.json(getSafeModeStatus(tenantId));
}

/**
 * POST /api/safe-mode
 *   { tenantId, action: "unlock", reason, minutes? }  → time-boxed write unlock (1–60 min)
 *   { tenantId, action: "unlock", reason, minutes: "always" } → writable until locked again
 *   { tenantId, action: "lock" }                      → re-arm read-only
 */
export async function POST(req: Request) {
  let body: { tenantId?: string; action?: string; reason?: string; minutes?: number | "always" };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { messageId: "INVALID_JSON", messageDescription: "Body must be JSON." },
      { status: 400 }
    );
  }
  const tenantId = body.tenantId?.trim();
  if (!tenantId || tenantId === "__demo__") {
    return NextResponse.json(
      { messageId: "MISSING_TENANT", messageDescription: "A saved live tenantId is required." },
      { status: 400 }
    );
  }
  if (!(await getTenantWithSecret(tenantId))) {
    return NextResponse.json(
      { messageId: "TENANT_NOT_FOUND", messageDescription: `Saved tenant '${tenantId}' was not found.` },
      { status: 404 }
    );
  }

  if (body.action === "lock") {
    return NextResponse.json(lockTenantWrites(tenantId));
  }
  if (body.action === "unlock") {
    try {
      return NextResponse.json(
        unlockTenantWrites(tenantId, body.reason ?? "", body.minutes ?? DEFAULT_UNLOCK_MINUTES)
      );
    } catch (err) {
      const e = err as { status?: number; messageId?: string; messageDescription?: string };
      return NextResponse.json(e, { status: e.status ?? 400 });
    }
  }
  return NextResponse.json(
    { messageId: "INVALID_ACTION", messageDescription: 'action must be "lock" or "unlock".' },
    { status: 400 }
  );
}
