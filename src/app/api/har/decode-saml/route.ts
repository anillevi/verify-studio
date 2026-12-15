import zlib from "zlib";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function formatXml(xml: string): string {
  try {
    const cleaned = xml.replace(/>\s*</g, ">\n<").trim();
    const lines = cleaned.split("\n");
    let indent = 0;
    return lines
      .map((line) => {
        if (/^<\/.+>/.test(line)) indent = Math.max(0, indent - 1);
        const padded = "  ".repeat(indent) + line;
        if (/^<[^!?/][^>]*[^/]>$/.test(line) && !line.includes("</")) {
          indent += 1;
        }
        return padded;
      })
      .join("\n");
  } catch {
    return xml;
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { payload?: string };
    const raw = (body.payload ?? "").trim();
    if (!raw) {
      return NextResponse.json({ messageDescription: "Empty SAML payload" }, { status: 400 });
    }

    const unescaped = raw.includes("%") ? decodeURIComponent(raw) : raw;
    const buf = Buffer.from(unescaped.replace(/\s+/g, ""), "base64");
    const utf8 = buf.toString("utf8");

    if (utf8.includes("<")) {
      return NextResponse.json({ xml: formatXml(utf8), encoding: "base64" });
    }

    const inflated = zlib.inflateRawSync(buf).toString("utf8");
    if (inflated.includes("<")) {
      return NextResponse.json({ xml: formatXml(inflated), encoding: "deflate+base64" });
    }

    return NextResponse.json(
      { messageDescription: "Could not decode SAML XML payload" },
      { status: 422 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        messageDescription:
          err instanceof Error ? err.message : "Failed to inflate/decode SAML XML",
      },
      { status: 422 }
    );
  }
}
