import { describe, expect, it } from "vitest";
import { readZip } from "@/lib/themes/zip";
import { LIVE_BROKEN_DEPT, themeRegistration } from "@/lib/server/learning/live-items-l4";
import { runAttributeFunction } from "@/lib/attrfn/run";
import { STYLE_PAGE } from "@/lib/server/sandbox/themes";

describe("L4 live labs", () => {
  it("builds the documented theme registration: configuration JSON and a templates/ zip", async () => {
    const { body, contentType } = themeRegistration("vs-learn-x", STYLE_PAGE, "a { color: #000 }");
    const boundary = contentType.split("boundary=")[1];
    const text = new TextDecoder("latin1").decode(body);
    expect(text).toContain(`--${boundary}\r\nContent-Disposition: form-data; name="configuration"\r\n\r\n{"name":"vs-learn-x"`);
    expect(text).toContain('name="files"; filename="theme.zip"');
    expect(text.endsWith(`--${boundary}--\r\n`)).toBe(true);
    const start = text.indexOf("PK\u0003\u0004");
    const zip = body.slice(start, body.length - `\r\n--${boundary}--\r\n`.length);
    const entries = await readZip(zip);
    expect(entries.map((e) => e.path)).toEqual([`templates/${STYLE_PAGE}`]);
  });

  it("plants a department function the tenant accepts but computes wrongly", () => {
    const user = { "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User": { department: "IAM & Zero Trust" } };
    const r = runAttributeFunction({ expression: LIVE_BROKEN_DEPT, datatype: "string", user, currentValue: "" });
    expect(r).toMatchObject({ ok: true, value: "IAM_&_ZERO_TRUST" });
  });
});
