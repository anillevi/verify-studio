/**
 * The function catalogue: every function IBM documents for attribute functions
 * (IBM Docs "Attribute functions", topic identities-attribute-rule-functions,
 * last updated 2026-11-24), with signatures for the checker, an effect class for
 * the preview gate, and IBM's own example. "observed" notes come from running
 * the example on a live tenant through POST /v1.0/attributequery/preview.
 */
export type T = "string" | "int" | "uint" | "double" | "bool" | "bytes" | "list" | "map" | "timestamp" | "duration" | "type" | "null" | "dyn";

/**
 * pure: computes from its inputs. read: reads tenant data about users or the session.
 * network: calls an external URL from the tenant. state: writes the session or tenant cache.
 * secret: reads a stored secret. write: changes a user. sign: mints a token with a tenant key.
 */
export type Effect = "pure" | "read" | "network" | "state" | "secret" | "write" | "sign";

export interface Sig {
  /** Receiver type for member calls (`x.f()`); absent for global calls. */
  recv?: T;
  args: T[];
  ret: T;
}

export interface FnDoc {
  name: string;
  /** Namespace for `hc.Get(...)`-style calls. */
  ns?: "hc" | "session" | "cache" | "secrets" | "risk" | "app" | "oauth" | "jwt";
  group: "String" | "List" | "Map" | "Hash" | "Encoding" | "Time" | "Conversion" | "User" | "Identity source" | "HTTP" | "Session & cache" | "Security" | "Debug" | "Context";
  sigs: Sig[];
  effect: Effect;
  summary: string;
  example?: string;
  result?: string;
  /** Behaviour seen on a live tenant that differs from, or adds to, IBM's text. */
  observed?: string;
}

const s = (args: T[], ret: T, recv?: T): Sig => ({ args, ret, ...(recv ? { recv } : {}) });
const str = (name: string, args: T[], ret: T, summary: string, example: string, result: string, observed?: string): FnDoc => ({
  name, group: "String", sigs: [s(args, ret, "string")], effect: "pure", summary, example, result, ...(observed ? { observed } : {}),
});
const ts = (name: string, summary: string, result: string): FnDoc => ({
  name, group: "Time", sigs: [s([], "int", "timestamp")], effect: "pure", summary, example: `timestamp('2021-08-17T08:24:58Z').${name}()`, result,
});

export const FUNCTIONS: FnDoc[] = [
  str("contains", ["string"], "bool", "True if the fragment is in the string.", '"helloworld".contains("hello")', "true"),
  str("startsWith", ["string"], "bool", "True if the string starts with the fragment.", '"hello".startsWith("he")', "true"),
  str("endsWith", ["string"], "bool", "True if the string ends with the fragment.", '"hello world".endsWith("old")', "false"),
  str("matches", ["string"], "bool", "True if the regular expression (RE2) matches anywhere in the string.", '"foo".matches("k.*")', "false"),
  str("toUpper", [], "string", "Uppercase.", '"hello".toUpper()', "HELLO"),
  str("toLower", [], "string", "Lowercase.", '"HEllO".toLower()', "hello"),
  str("base64Encode", [], "string", "Base64 with padding.", '"hello".base64Encode()', "aGVsbG8="),
  str("base64Decode", [], "string", "Decodes Base64.", '"aGVsbG8=".base64Decode()', "hello"),
  str("base64URLEncode", [], "string", "Base64URL.", '"hello_world!".base64URLEncode()', "aGVsbG9fd29ybGQh", 'No padding: "hello".base64URLEncode() is "aGVsbG8".'),
  str("base64URLDecode", [], "string", "Decodes Base64URL.", '"aGVsbG9fd29ybGQh".base64URLDecode()', "hello_world!"),
  str("size", [], "int", "Number of characters.", '"hello".size()', "5", 'Counts characters, not bytes: "é".size() is 1.'),
  str("substring", ["int", "int"], "string", "Characters from begin (included) to end (excluded).", '"hello".substring(1,4)', "ell", "Both indexes are required: substring(2) is a check error."),
  str("split", ["string"], "list", "Splits on the delimiter.", '"hello".split("e")', '["h","llo"]', 'split("") splits into characters.'),
  str("replaceAll", ["string", "string"], "string", "Replaces every occurrence.", '"hello".replaceAll("l","p")', "heppo", "There is no replace(): use replaceAll()."),
  str("matchAndReplaceAll", ["string", "string"], "string", "Replaces every regular-expression match.", '"some12#$text".matchAndReplaceAll("[^a-zA-Z]+", "-")', "some-text"),
  str("indexOf", ["string"], "int", "Index of the first occurrence, or -1.", '"hello".indexOf("l")', "2"),
  str("lastIndexOf", ["string"], "int", "Index of the last occurrence, or -1.", '"hello".lastIndexOf("l")', "3"),
  { name: "size", group: "List", sigs: [s([], "int", "list"), s([], "int", "map"), s(["dyn"], "int")], effect: "pure", summary: "Number of items (lists, maps) or characters.", example: '["hello", "world"].size()', result: "2" },
  { name: "flatten", group: "List", sigs: [s([], "list", "list")], effect: "pure", summary: "Turns a list of lists into one list (one level).", example: '[[1,2],["a","b","c"]].flatten()', result: '[1,2,"a","b","c"]' },
  { name: "stringToJson", group: "Map", sigs: [s(["string"], "dyn")], effect: "pure", summary: "Parses a JSON string into a map or list.", example: 'stringToJson("{\\"hello\\":\\"world\\"}")', result: '{"hello": "world"}' },
  { name: "jsonToString", group: "Map", sigs: [s(["dyn"], "string")], effect: "pure", summary: "Serialises a map or list as JSON.", example: 'jsonToString({"hello":"world"})', result: '{"hello":"world"}' },
  { name: "joinStrings", group: "List", sigs: [s(["list", "string"], "string")], effect: "pure", summary: "Joins strings with a separator.", example: "joinStrings(['hello','world','helios'], ' + ')", result: "hello + world + helios" },
  { name: "jsonToFormURLEncoded", group: "Map", sigs: [s(["map", "bool"], "string")], effect: "pure", summary: "Turns a map into form data; URL-encodes it when the flag is true.", example: "jsonToFormURLEncoded({'hello':'world', 'key1':'value 1'}, true)", result: "hello=world&key1=value+1" },
  { name: "put", group: "Map", sigs: [s(["string", "dyn"], "map", "map")], effect: "pure", summary: "A copy of the map with the key set.", example: '{"hello": "world"}.put("key1", "value1")', result: '{"hello": "world", "key1": "value1"}' },
  { name: "putAll", group: "Map", sigs: [s(["map"], "map", "map")], effect: "pure", summary: "A copy of the map with every entry of the other map set.", example: '{"hello": "world"}.putAll({"key1": "value1"})', result: '{"hello": "world", "key1": "value1"}' },
  { name: "remove", group: "Map", sigs: [s(["string"], "map", "map")], effect: "pure", summary: "A copy of the map without the key.", example: '{"hello": "world", "key1": "value1"}.remove("key1")', result: '{"hello": "world"}' },
  { name: "removeAll", group: "Map", sigs: [s(["list"], "map", "map")], effect: "pure", summary: "A copy of the map without the listed keys.", example: '{"hello": "world", "test": true}.removeAll(["test"])', result: '{"hello": "world"}' },
  { name: "has", group: "Map", sigs: [s(["map", "string"], "bool")], effect: "pure", summary: "has(m, \"a.b\") checks a key that contains dots. has(m.f) (one argument) checks a field.", example: 'has({ "email.address": "abc@email.com"}, "email.address")', result: "true" },
  { name: "sha256", group: "Hash", sigs: [s(["string"], "string")], effect: "pure", summary: "SHA-256 as lowercase hex.", example: "sha256('hello')", result: "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824" },
  { name: "sha512", group: "Hash", sigs: [s(["string"], "string")], effect: "pure", summary: "SHA-512 as lowercase hex.", example: "sha512('hello')", result: "9b71d224bd62f378…" },
  { name: "hmacSha1", group: "Hash", sigs: [s(["string", "string"], "string")], effect: "pure", summary: "HMAC-SHA1 of the value with the key, as hex.", example: 'hmacSha1("hello","key")', result: "b34ceac4516ff23a143e61d79d0fa7a4fbe5f266" },
  { name: "base64ToHex", group: "Encoding", sigs: [s(["string"], "string")], effect: "pure", summary: "Base64 to hex.", example: "base64ToHex('Gis8Tw==')", result: "1a2b3c4f" },
  { name: "hexToBase64", group: "Encoding", sigs: [s(["string"], "string")], effect: "pure", summary: "Hex to Base64.", example: "hexToBase64('1a2b3c4f')", result: "Gis8Tw==" },
  { name: "base64URLEncodedToHex", group: "Encoding", sigs: [s(["string"], "string")], effect: "pure", summary: "Base64URL to hex.", example: "base64URLEncodedToHex('Gis8TV5v')", result: "1a2b3c4d5e6f" },
  { name: "hexToBase64URLEncoded", group: "Encoding", sigs: [s(["string"], "string")], effect: "pure", summary: "Hex to Base64URL.", example: "hexToBase64URLEncoded('1a2b3c4d5e6f')", result: "Gis8TV5v" },
  { name: "encodeURI", group: "Encoding", sigs: [s(["string"], "string")], effect: "pure", summary: "Percent-encodes a URI, keeping its reserved characters.", example: "encodeURI('test.html?name=Jürgen&car=audi')", result: "test.html?name=J%C3%BCrgen&car=audi" },
  { name: "decodeURI", group: "Encoding", sigs: [s(["string"], "string")], effect: "pure", summary: "Reverses encodeURI.", example: "decodeURI('test.html?name=J%C3%BCrgen&car=audi')", result: "test.html?name=Jürgen&car=audi", observed: "IBM's table shows an encoded result here; the tenant returns the decoded text." },
  { name: "encodeURIComponent", group: "Encoding", sigs: [s(["string"], "string")], effect: "pure", summary: "Percent-encodes one URI component.", example: 'encodeURIComponent("a b&c")', result: "a%20b%26c" },
  { name: "decodeURIComponent", group: "Encoding", sigs: [s(["string"], "string")], effect: "pure", summary: "Reverses encodeURIComponent.", example: "decodeURIComponent('test.html%3Fname%3DJ%C3%BCrgen%26car%3Daudi')", result: "test.html?name=Jürgen&car=audi", observed: "Global only: \"x\".decodeURIComponent() is a check error." },
  { name: "genUUID", group: "Encoding", sigs: [s([], "string")], effect: "pure", summary: "A random RFC 4122 UUID.", example: "genUUID()" },
  { name: "timestamp", group: "Time", sigs: [s(["string"], "timestamp"), s(["int"], "timestamp")], effect: "pure", summary: "An RFC 3339 string, or seconds since the epoch, as a timestamp.", example: "timestamp(1629188698)", result: "2021-08-17T08:24:58Z" },
  { name: "duration", group: "Time", sigs: [s(["string"], "duration")], effect: "pure", summary: "A duration such as \"3600s\", \"90m\" or \"1m100ms\".", example: "timestamp('2021-08-17T08:24:58Z') + duration('3600s')", result: "2021-08-17T09:24:58Z" },
  { name: "formatTime", group: "Time", sigs: [s(["timestamp", "string"], "string")], effect: "pure", summary: "Formats with a Go layout built from the reference time Mon Jan 2 15:04:05 MST 2006.", example: "formatTime(timestamp('2021-08-17T08:24:58Z'), '2006-01-02')", result: "2021-08-17", observed: "'Jan' gives 'Aug' (IBM's table shows 'August')." },
  ts("getDate", "Day of the month, starting at 1.", "17"),
  ts("getDayOfMonth", "Day of the month, starting at 0.", "16"),
  ts("getDayOfWeek", "Day of the week, Sunday is 0.", "2"),
  ts("getDayOfYear", "Day of the year, starting at 0.", "228"),
  ts("getMonth", "Month, January is 0.", "7"),
  ts("getFullYear", "Year.", "2021"),
  ts("getHours", "Hours (UTC).", "8"),
  ts("getMinutes", "Minutes.", "24"),
  ts("getSeconds", "Seconds.", "58"),
  ts("getMilliseconds", "Milliseconds.", "0"),
  { name: "int", group: "Conversion", sigs: ["string", "double", "uint", "timestamp", "int"].map((a) => s([a as T], "int")), effect: "pure", summary: "To an integer. Doubles are truncated; timestamps become epoch seconds.", example: 'int("123")', result: "123" },
  { name: "uint", group: "Conversion", sigs: ["string", "double", "int", "uint"].map((a) => s([a as T], "uint")), effect: "pure", summary: "To an unsigned integer.", example: "uint(3.14)", result: "3" },
  { name: "double", group: "Conversion", sigs: ["string", "int", "uint", "double"].map((a) => s([a as T], "double")), effect: "pure", summary: "To a double.", example: 'double("3.14")', result: "3.14" },
  { name: "string", group: "Conversion", sigs: ["bool", "int", "uint", "double", "bytes", "timestamp", "duration", "string"].map((a) => s([a as T], "string")), effect: "pure", summary: "To a string. Durations become seconds with an s suffix.", example: "string(duration('1m100ms'))", result: "60.1s" },
  { name: "bool", group: "Conversion", sigs: [s(["string"], "bool"), s(["bool"], "bool")], effect: "pure", summary: "\"true\", \"True\", \"TRUE\" (and false forms) to a boolean. Anything else is an error.", example: 'bool("FALSE")', result: "false" },
  { name: "bytes", group: "Conversion", sigs: [s(["string"], "bytes"), s(["bytes"], "bytes")], effect: "pure", summary: "A string as bytes. A bytes value stored in a string attribute is Base64.", example: 'bytes("Hello")', result: "SGVsbG8=", observed: "IBM's table shows aGVsbG8= (that is \"hello\"); the tenant returns SGVsbG8=." },
  { name: "type", group: "Conversion", sigs: [s(["dyn"], "type")], effect: "pure", summary: "The CEL type: int, double, string, bool, list, map...", example: 'type("hello")', result: "string" },
  { name: "dyn", group: "Conversion", sigs: [s(["dyn"], "dyn")], effect: "pure", summary: "Turns off the type check for a value (standard CEL).", example: "dyn(1) == 1.0", result: "true" },
  { name: "getCustomValues", group: "User", sigs: [s(["string"], "list", "map")], effect: "pure", summary: "All values of a custom attribute; an empty list if it isn't set.", example: 'user.getCustomValues("car")', result: '["Ford Mustang Mach-E","Maruti Suzuki 800"]' },
  { name: "getCustomValue", group: "User", sigs: [s(["string"], "string", "map")], effect: "pure", summary: "The first value of a custom attribute, or \"\".", example: 'user.getCustomValue("hobbies")', result: "Reading" },
  { name: "getManager", group: "User", sigs: [s([], "map", "map")], effect: "read", summary: "The manager's SCIM user, or {} when none is set.", example: "user.getManager().name.formatted", result: "Jacob Jones", observed: "With no manager on a preview user the tenant fails: 'Unable to retrieve the manager.'" },
  { name: "getRoles", group: "User", sigs: [s([], "map", "map")], effect: "read", summary: "The user's entitlements.", example: "user.getRoles().resources[0].name", result: "Basic access" },
  { name: "getFIDO2Registrations", group: "User", sigs: [s([], "map", "map"), s(["string"], "map", "map")], effect: "read", summary: "The user's FIDO2 registrations, optionally filtered.", example: 'user.getFIDO2Registrations("enabled=true").fido2[0].enabled', result: "true" },
  { name: "getFIDO2RegistrationByID", group: "User", sigs: [s(["string"], "map", "map")], effect: "read", summary: "One FIDO2 registration of the user.", example: 'user.getFIDO2RegistrationByID("e8bf…").fido2[0].id' },
  { name: "getDynamicGroups", group: "User", sigs: [s([], "map", "map")], effect: "read", summary: "The user's dynamic groups.", example: "user.getDynamicGroups().resources[0].name", result: "Security department manager" },
  { name: "findUsers", group: "User", sigs: [s(["string"], "list"), s(["string", "list"], "list"), s(["string", "list", "int"], "list")], effect: "read", summary: "Users matching a SCIM filter.", example: "findUsers('emails ew \"@jke.com\"')" },
  { name: "findUser", group: "User", sigs: [s(["string"], "map"), s(["string", "list"], "map")], effect: "read", summary: "One user matching a SCIM filter.", example: "findUser('emails eq \"jessica@jke.com\"')" },
  { name: "getUser", group: "User", sigs: [s(["string"], "map")], effect: "read", summary: "A user by id.", example: 'getUser("504K8664N6")' },
  { name: "createUser", group: "User", sigs: [s(["map"], "map"), s(["map", "map"], "map")], effect: "write", summary: "Creates a user.", example: "createUser({...})" },
  { name: "updateUser", group: "User", sigs: [s(["string", "map"], "map"), s(["string", "map", "map"], "map")], effect: "write", summary: "Updates a user.", example: "updateUser(uid, {...})" },
  { name: "getValue", group: "Identity source", sigs: [s(["string"], "string", "map")], effect: "pure", summary: "idsuser or requestContext: the first value, or \"\".", example: "idsuser.getValue('userRoles')", result: "marketing" },
  { name: "getValues", group: "Identity source", sigs: [s(["string"], "list", "map")], effect: "pure", summary: "idsuser or requestContext: all values, or no value when missing.", example: "idsuser.getValues('userRoles')", result: '["marketing","helpdesk"]', observed: "A missing key makes the attribute 'No value was found' (CSIBE2742E)." },
  ...(["Get", "GetAsString", "GetAsJson", "Delete"] as const).map((n): FnDoc => ({ name: n, ns: "hc", group: "HTTP", sigs: [s(["string", "map"], n === "GetAsString" ? "string" : "dyn")], effect: "network", summary: n === "GetAsJson" ? "GET, parsed as JSON. Cached for 60 s by default." : n === "GetAsString" ? "GET, as a string. Cached for 60 s by default." : `${n === "Get" ? "GET" : "DELETE"}: statusCode, responseHeaders, responseBody.`, example: `hc.${n}("https://api.jke.com/resources", {"Authorization": "Some token"})` })),
  ...(["Post", "Put", "Patch"] as const).map((n): FnDoc => ({ name: n, ns: "hc", group: "HTTP", sigs: [s(["string", "map", "string"], "dyn")], effect: "network", summary: `${n.toUpperCase()} with a string body: statusCode, responseHeaders, responseBody.`, example: `hc.${n}("https://api.jke.com/resources", {"Authorization": "Some token"}, "{\\"key\\":\\"value\\"}")` })),
  { name: "Opts", ns: "hc", group: "HTTP", sigs: [s(["map"], "dyn")], effect: "network", summary: "Client options: insecure, certLabel, tlsMinVersion, followRedirects, cache, cacheExpiry, mtls, mtlsCert.", example: 'hc.Opts({"cache":true, "cacheExpiry":"1200"}).GetAsString(...)' },
  { name: "GetBearerToken", ns: "oauth", group: "HTTP", sigs: [s(["string", "string", "string"], "string")], effect: "network", summary: "client_credentials token from a token endpoint.", example: 'oauth.GetBearerToken("https://api.jke.com/token", "id", "secret")' },
  ...(["session", "cache"] as const).flatMap((ns) => [
    { name: "Set", ns, group: "Session & cache", sigs: [s(["string", "dyn", "string"], "map")], effect: "state", summary: `Stores a value ${ns === "session" ? "for this user session" : "in the tenant cache"} (key ≤ 16 characters).`, example: `${ns}.Set("computedID", "user1@web.com", "1200")` } as FnDoc,
    ...(["Get", "Exists", "Delete", "GetAndDelete"] as const).map((n): FnDoc => ({ name: n, ns, group: "Session & cache", sigs: [s(["string"], "map")], effect: "state", summary: `${n} by key; returns {"result": {...}}.`, example: `${ns}.${n}("computedID")` })),
  ]),
  { name: "get", ns: "secrets", group: "Security", sigs: [s(["string"], "string"), s(["string", "string"], "string")], effect: "secret", summary: "A stored secret, by name (default group) or group and name.", example: 'secrets.get("apiKeys", "testKey")' },
  { name: "sign", ns: "jwt", group: "Security", sigs: [s(["map", "map"], "string")], effect: "sign", summary: "A JWT signed with a tenant certificate.", example: "jwt.sign({'key1': 'value1'}, {'alg':'RS256','kid':'cert1'})" },
  { name: "getAdaptiveSessionLevel", ns: "risk", group: "Context", sigs: [s([], "string")], effect: "read", summary: "The session's adaptive risk level.", example: "risk.getAdaptiveSessionLevel()", result: "LOW" },
  { name: "getAdaptiveSessionData", ns: "risk", group: "Context", sigs: [s([], "dyn")], effect: "read", summary: "Adaptive risk data for the session.", example: "risk.getAdaptiveSessionData()" },
  { name: "getSupportingData", ns: "app", group: "Context", sigs: [s([], "dyn")], effect: "read", summary: "The application's supporting data (provisioning).", example: "app.getSupportingData()" },
  { name: "debug", group: "Debug", sigs: [s(["dyn", "string"], "dyn"), s(["dyn", "string", "dyn"], "dyn")], effect: "pure", summary: "Returns the value and writes the log string ($value is replaced) to the trace log.", example: 'debug("jessica@jke.com".split("@")[1], "The email domain is $value")', result: "jke.com" },
];

export const MACROS = ["has", "all", "exists", "exists_one", "map", "filter"] as const;
export const NAMESPACES = new Set(["hc", "session", "cache", "secrets", "risk", "app", "oauth", "jwt"]);
/** Variables a function can read. `now` is the current time. */
export const VARIABLES: Record<string, string> = {
  user: "The user in Cloud Directory, as SCIM.",
  idsuser: "The identity source credential: every value is a list of strings.",
  requestContext: "The incoming HTTP request (headers, devicePlatform...), each value a list of strings.",
  ctx: "The attribute's own context: ctx.currentValue is its value before the function ran.",
  now: "The current time.",
};

export function lookup(name: string, ns?: string): FnDoc[] {
  return FUNCTIONS.filter((f) => f.name === name && (f.ns ?? "") === (ns ?? ""));
}
export function memberNamed(name: string): FnDoc[] {
  return FUNCTIONS.filter((f) => f.name === name && !f.ns);
}
