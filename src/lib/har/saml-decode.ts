/**
 * Decode a SAMLRequest/SAMLResponse in the browser (no upload).
 * HTTP-POST binding: base64. HTTP-Redirect binding: raw DEFLATE then base64,
 * usually URL-encoded (SAML 2.0 Bindings §3.4.4.1, §3.5.4).
 */
export interface DecodedSaml {
  xml: string;
  encoding: "base64" | "deflate+base64";
}

function b64ToBytes(s: string): Uint8Array {
  const clean = s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(clean);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function inflateRaw(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).text();
}

export function formatXml(xml: string): string {
  const lines = xml.replace(/>\s*</g, ">\n<").trim().split("\n");
  let indent = 0;
  return lines
    .map((line) => {
      if (/^<\/.+>/.test(line)) indent = Math.max(0, indent - 1);
      const padded = "  ".repeat(indent) + line;
      if (/^<[^!?/][^>]*[^/]>$/.test(line) && !line.includes("</")) indent += 1;
      return padded;
    })
    .join("\n");
}

export async function decodeSamlPayload(raw: string): Promise<DecodedSaml | null> {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let unescaped = trimmed;
  if (trimmed.includes("%")) {
    try {
      unescaped = decodeURIComponent(trimmed);
    } catch {
      return null;
    }
  }
  let bytes: Uint8Array;
  try {
    bytes = b64ToBytes(unescaped);
  } catch {
    return null;
  }
  const asText = new TextDecoder().decode(bytes);
  if (asText.trimStart().startsWith("<")) return { xml: formatXml(asText), encoding: "base64" };
  try {
    const inflated = await inflateRaw(bytes);
    if (inflated.trimStart().startsWith("<")) return { xml: formatXml(inflated), encoding: "deflate+base64" };
  } catch {
    // not deflated
  }
  return null;
}
