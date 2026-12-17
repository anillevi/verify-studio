import { describe, expect, it } from "vitest";
import zlib from "node:zlib";
import { decodeSamlPayload } from "@/lib/har/saml-decode";

const XML = '<samlp:AuthnRequest ID="_1" Version="2.0"><saml:Issuer>sp</saml:Issuer></samlp:AuthnRequest>';

describe("decodeSamlPayload (in-browser, no upload)", () => {
  it("decodes HTTP-POST binding (base64)", async () => {
    const r = await decodeSamlPayload(Buffer.from(XML).toString("base64"));
    expect(r?.encoding).toBe("base64");
    expect(r?.xml).toContain("<saml:Issuer>sp</saml:Issuer>");
  });
  it("decodes HTTP-Redirect binding (deflate + base64 + URL-encoding)", async () => {
    const enc = encodeURIComponent(zlib.deflateRawSync(Buffer.from(XML)).toString("base64"));
    const r = await decodeSamlPayload(enc);
    expect(r?.encoding).toBe("deflate+base64");
    expect(r?.xml).toContain("AuthnRequest");
  });
  it("returns null for junk", async () => {
    expect(await decodeSamlPayload("")).toBeNull();
    expect(await decodeSamlPayload("not base64 !!!")).toBeNull();
    expect(await decodeSamlPayload(Buffer.from("hello").toString("base64"))).toBeNull();
  });
});
