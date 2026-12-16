import { NextResponse } from "next/server";
import {
  buildVerifyProxyResponseHeaders,
  isSafeModeBlocked,
  safeModeBlockedPayload,
  verifyApiRequest,
} from "@/lib/server/verify-client";
import { getDemoDirectoryStore } from "@/lib/server/verify-scim";
import type { VerifyApiErrorPayload } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_FACTOR_PATHS = new Set([
  "totp",
  "smsotp",
  "emailotp",
  "fido2",
  "signature",
  "questions",
]);

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      tenantId?: string;
      demoMode?: boolean;
      action: "delete_factor" | "unlock_user";
      userId: string;
      factorId?: string;
      factorType?: string;
    };

    const isDemo = Boolean(body.demoMode) || body.tenantId === "__demo__" || !body.tenantId;

    if (isSafeModeBlocked(body.tenantId, Boolean(isDemo))) {
      return NextResponse.json(safeModeBlockedPayload(), {
        status: 403,
        headers: {
          "x-verify-upstream": `MFA Rescue (${body.action}) [BLOCKED: SAFE MODE]`,
        },
      });
    }

    if (!body.userId) {
      return NextResponse.json(
        { messageId: "MISSING_USER_ID", messageDescription: "userId is required." },
        { status: 400 }
      );
    }

    if (isDemo) {
      const store = getDemoDirectoryStore();
      if (body.action === "unlock_user") {
        const u = store.users.find((x) => x.id === body.userId);
        if (u) {
          u.locked = false;
          u.active = true;
          u.pwdAccountLockedTime = undefined;
        }
        return NextResponse.json({
          ok: true,
          action: "unlock_user",
          message: `Unlocked account for ${u?.displayName ?? body.userId} (Demo Mode).`,
          isDemo: true,
        });
      }

      if (body.action === "delete_factor" && body.factorId) {
        const list = store.factorsByUser[body.userId] ?? [];
        store.factorsByUser[body.userId] = list.filter((f) => f.id !== body.factorId);
        return NextResponse.json({
          ok: true,
          action: "delete_factor",
          factorId: body.factorId,
          message: `Removed authenticator ${body.factorId} (Demo Mode). User will be prompted to re-enroll at next sign-in.`,
          isDemo: true,
        });
      }

      return NextResponse.json(
        { messageId: "INVALID_ACTION", messageDescription: "Unsupported MFA rescue action." },
        { status: 400 }
      );
    }

    const tenantId = body.tenantId!;

    if (body.action === "unlock_user") {
      const patchPayload = {
        schemas: ["urn:ietf:params:scim:api:messages:2.0:PatchOp"],
        Operations: [
          { op: "replace", path: "active", value: true },
          {
            op: "remove",
            path: "urn:ietf:params:scim:schemas:extension:ibm:2.0:User:pwdAccountLockedTime",
          },
        ],
      };

      const { headers } = await verifyApiRequest(
        tenantId,
        `/v2.0/Users/${encodeURIComponent(body.userId)}`,
        {
          method: "PATCH",
          headers: {
            Accept: "application/scim+json",
            "Content-Type": "application/scim+json",
          },
          body: JSON.stringify(patchPayload),
        }
      );

      return NextResponse.json(
        {
          ok: true,
          action: "unlock_user",
          message: "Account unlocked and active status restored in IBM Verify.",
          isDemo: false,
        },
        {
          headers: buildVerifyProxyResponseHeaders(
            `PATCH /v2.0/Users/${body.userId} (Unlock)`,
            headers
          ),
        }
      );
    }

    if (body.action === "delete_factor") {
      const rawType = (body.factorType || "").toLowerCase();
      const factorPath = ALLOWED_FACTOR_PATHS.has(rawType) ? rawType : "totp";
      if (!body.factorId) {
        return NextResponse.json(
          { messageId: "MISSING_FACTOR_ID", messageDescription: "factorId is required." },
          { status: 400 }
        );
      }

      const apiPath = `/v2.0/factors/${factorPath}/${encodeURIComponent(body.factorId)}`;
      const { headers } = await verifyApiRequest(tenantId, apiPath, {
        method: "DELETE",
      });

      return NextResponse.json(
        {
          ok: true,
          action: "delete_factor",
          factorId: body.factorId,
          message: `Removed ${factorPath} authenticator (${body.factorId}).`,
          isDemo: false,
        },
        {
          headers: buildVerifyProxyResponseHeaders(`DELETE ${apiPath}`, headers),
        }
      );
    }

    return NextResponse.json(
      { messageId: "INVALID_ACTION", messageDescription: "Unsupported action." },
      { status: 400 }
    );
  } catch (err) {
    const apiErr = err as VerifyApiErrorPayload;
    return NextResponse.json(
      {
        messageId: apiErr?.messageId ?? "MFA_RESCUE_ERROR",
        messageDescription:
          apiErr?.messageDescription ?? "Failed to execute MFA rescue action in IBM Verify.",
      },
      {
        status: apiErr?.status ?? 502,
        headers: buildVerifyProxyResponseHeaders("MFA Rescue Action", apiErr?.upstreamHeaders),
      }
    );
  }
}
