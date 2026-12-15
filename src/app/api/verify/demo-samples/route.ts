import { NextResponse } from "next/server";
import {
  buildDemoSamlResponseXml,
  mintDemoOidcTokens,
} from "@/lib/server/demo-crypto";

export const dynamic = "force-dynamic";

export async function GET() {
  const validOidc = await mintDemoOidcTokens({
    scopes: ["openid", "profile", "email"],
    expired: false,
    accessTokenFormat: "jwt",
  });
  const expiredOidc = await mintDemoOidcTokens({
    scopes: ["openid", "profile", "email"],
    expired: true,
    accessTokenFormat: "opaque",
  });
  const samlXml = buildDemoSamlResponseXml({ expired: false });
  const samlBase64 = Buffer.from(samlXml, "utf8").toString("base64");

  return NextResponse.json({
    validIdToken: validOidc.idToken,
    validJwtAccessToken: validOidc.accessToken,
    expiredIdToken: expiredOidc.idToken,
    opaqueAccessToken: expiredOidc.accessToken,
    samlXml,
    samlBase64,
  });
}
