import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  calculateJwkThumbprint,
  exportJWK,
  generateKeyPair,
  jwtVerify,
  SignJWT,
} from "jose";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      htm?: string;
      htu?: string;
      accessToken?: string;
      nonce?: string;
      alg?: "ES256" | "RS256";
    };

    const htm = (body.htm || "POST").toUpperCase();
    const htu = (body.htu || "https://demo.verify.ibm.com/v1.0/endpoint/default/token").split(
      "?"
    )[0];
    const alg = body.alg === "RS256" ? "RS256" : "ES256";

    const { privateKey, publicKey } = await generateKeyPair(alg, {
      extractable: true,
    });
    const publicJwk = await exportJWK(publicKey);
    const jkt = await calculateJwkThumbprint(publicJwk, "sha256");

    const jti = crypto.randomUUID();
    const iat = Math.floor(Date.now() / 1000);

    const payload: Record<string, unknown> = {
      jti,
      htm,
      htu,
      iat,
    };

    if (body.accessToken && body.accessToken.trim()) {
      const ath = crypto
        .createHash("sha256")
        .update(body.accessToken.trim())
        .digest("base64url");
      payload.ath = ath;
    }

    if (body.nonce && body.nonce.trim()) {
      payload.nonce = body.nonce.trim();
    }

    const dpopJwt = await new SignJWT(payload)
      .setProtectedHeader({
        typ: "dpop+jwt",
        alg,
        jwk: publicJwk,
      })
      .sign(privateKey);

    // Self-verify signature immediately to prove cryptographic validity
    const verified = await jwtVerify(dpopJwt, publicKey, {
      typ: "dpop+jwt",
      algorithms: [alg],
    });

    return NextResponse.json({
      dpopProof: dpopJwt,
      alg,
      jkt,
      publicJwk,
      header: verified.protectedHeader,
      payload: verified.payload,
      verified: true,
    });
  } catch (err) {
    return NextResponse.json(
      {
        messageDescription:
          err instanceof Error ? err.message : "Failed to generate DPoP proof JWT.",
      },
      { status: 500 }
    );
  }
}
