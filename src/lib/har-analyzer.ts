/** Back-compat barrel: the HAR analyzer now lives in src/lib/har/. */
export * from "@/lib/har/types";
export { analyzeHarDocument } from "@/lib/har/analyze";
export { compareHarAgainstLiveApp } from "@/lib/har/live-diff";
export { buildHopSanitizedCurl, buildIncidentBriefMarkdown } from "@/lib/har/brief";
export { redactHar, findResidualSecrets } from "@/lib/har/redact";
