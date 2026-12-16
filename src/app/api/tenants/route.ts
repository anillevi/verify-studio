import { NextResponse } from "next/server";
import { createTenant, listPublicTenants } from "@/lib/server/tenant-store";
import type { EnvironmentTag, TenantFormInput } from "@/lib/types";

export const dynamic = "force-dynamic";

const VALID_ENVS: EnvironmentTag[] = ["Dev", "Stage", "Prod"];

export async function GET() {
  try {
    const tenants = await listPublicTenants();
    return NextResponse.json({ tenants });
  } catch (err) {
    return NextResponse.json(
      {
        messageId: "STORE_ERROR",
        messageDescription:
          err instanceof Error ? err.message : "Unable to read local tenant store",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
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
    if (!body.clientSecret?.trim()) {
      return NextResponse.json(
        {
          messageId: "INVALID_INPUT",
          messageDescription: "API Client Secret is required when creating a new tenant.",
        },
        { status: 400 }
      );
    }

    const environment: EnvironmentTag = VALID_ENVS.includes(body.environment as EnvironmentTag)
      ? (body.environment as EnvironmentTag)
      : "Dev";

    const tenant = await createTenant({
      label: body.label,
      environment,
      tenantUrl: body.tenantUrl,
      clientId: body.clientId,
      clientSecret: body.clientSecret,
    });

    return NextResponse.json({ tenant }, { status: 201 });
  } catch (err) {
    const urlErr = err as { messageId?: string; messageDescription?: string };
    if (urlErr?.messageId === "TENANT_URL_NOT_ALLOWED") {
      return NextResponse.json(urlErr, { status: 400 });
    }
    return NextResponse.json(
      {
        messageId: "STORE_WRITE_ERROR",
        messageDescription:
          err instanceof Error ? err.message : "Failed to save encrypted tenant profile",
      },
      { status: 500 }
    );
  }
}
