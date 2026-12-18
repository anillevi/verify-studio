import { NextResponse, type NextRequest } from "next/server";
import { API_TOKEN_HEADER, evaluateApiRequest } from "@/lib/server/request-guard";
import { getLocalApiToken } from "@/lib/server/local-api-token";

/**
 * Guards every /api/* route: loopback Host only, same-origin browser calls,
 * JSON bodies for writes, and a local token for non-browser clients.
 * Next 16 "proxy" (formerly middleware); it always runs on the Node.js runtime, which
 * the token file read needs.
 */
export function proxy(req: NextRequest) {
  const result = evaluateApiRequest({
    method: req.method,
    pathname: req.nextUrl.pathname,
    host: req.headers.get("host"),
    origin: req.headers.get("origin"),
    secFetchSite: req.headers.get("sec-fetch-site"),
    contentType: req.headers.get("content-type"),
    contentLength: req.headers.get("content-length"),
    token: req.headers.get(API_TOKEN_HEADER),
    expectedToken: getLocalApiToken(),
  });

  if (!result.ok) {
    return NextResponse.json(
      { status: result.status, messageId: result.messageId, messageDescription: result.reason },
      { status: result.status, headers: { "x-verify-studio-guard": "rejected" } }
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
