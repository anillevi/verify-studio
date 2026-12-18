import { NextResponse } from "next/server";
import { deleteTenant, updateTenant } from "@/lib/server/tenant-store";
import { clearCachedToken } from "@/lib/server/verify-client";
import { lockTenantWrites } from "@/lib/server/safe-mode";
import type { EnvironmentTag, TenantFormInput } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_ENVS: EnvironmentTag[] = ["Dev", "Stage", "Prod"];

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await req.json()) as Partial<TenantFormInput>;

    if (!body.label?.trim() || !body.tenantUrl?.trim() || !body.clientId?.trim()) {
      return NextResponse.json(
        {
          messageId: "INVALID_INPUT",
          messageDescription: "Label, Tenant Base URL, and API Client ID are required.",
        },
        { status: 400 }
      );
    }

    const environment: EnvironmentTag = VALID_ENVS.includes(body.environment as EnvironmentTag)
      ? (body.environment as EnvironmentTag)
      : "Dev";

    const updated = await updateTenant(id, {
      label: body.label,
      environment,
      tenantUrl: body.tenantUrl,
      clientId: body.clientId,
      clientSecret: body.clientSecret,
    });

    if (!updated) {
      return NextResponse.json(
        { messageId: "NOT_FOUND", messageDescription: "Tenant profile not found." },
        { status: 404 }
      );
    }

    clearCachedToken(id);
    return NextResponse.json({ tenant: updated });
  } catch (err) {
    const urlErr = err as { messageId?: string; messageDescription?: string };
    if (urlErr?.messageId === "TENANT_URL_NOT_ALLOWED") {
      return NextResponse.json(urlErr, { status: 400 });
    }
    return NextResponse.json(
      {
        messageId: "STORE_WRITE_ERROR",
        messageDescription: err instanceof Error ? err.message : "Failed to update tenant",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const deleted = await deleteTenant(id);
    clearCachedToken(id);
    if (deleted) lockTenantWrites(id);

    if (!deleted) {
      return NextResponse.json(
        { messageId: "NOT_FOUND", messageDescription: "Tenant profile not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        messageId: "STORE_DELETE_ERROR",
        messageDescription: err instanceof Error ? err.message : "Failed to delete tenant",
      },
      { status: 500 }
    );
  }
}
