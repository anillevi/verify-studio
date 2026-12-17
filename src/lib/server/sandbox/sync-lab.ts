/**
 * Verify Sync practice: the practice tenant plays "Prod", and a bundled Dev
 * snapshot file is the source. Both come from the same mappers as a live
 * capture, so the file format is exactly what a real export produces.
 */
import { appToVerifyRecord } from "@/lib/server/sandbox/applications";
import { apiClientToVerifyRecord } from "@/lib/server/sandbox/api-clients";
import type { SandboxApiClient, SandboxApp, SandboxState } from "@/lib/server/sandbox/state";
import { toSnapshotApp, toSnapshotClient } from "@/lib/server/sync/capture";
import { SNAPSHOT_FORMAT, SNAPSHOT_SCHEMA_VERSION, type VerifySnapshot } from "@/lib/sync/types";
import { DEMO_DIRECTORY_ATTRIBUTES } from "@/lib/server/demo-crypto";

export const DEV_HOST = "https://dev.acme-portal.example";
export const PROD_HOST = "https://portal.acme.example";

/** In Dev and missing from Prod: should be created. */
export const ORDERS_APP: SandboxApp = {
  id: "app-sync-orders",
  name: "Orders Portal",
  description: "Customer order tracking",
  templateId: "1",
  protocol: "oidc",
  applicationState: true,
  clientId: "orders-dev-client",
  redirectUris: [`${DEV_HOST}/orders/callback`],
  grantTypes: ["authorization_code", "refresh_token"],
  requirePkce: true,
  accessTokenExpiry: 3600,
  entitlementType: "assigned_only",
  signAssertion: true,
  signResponse: false,
};

/** In both; Dev's copy turned on ROPC for a test script, which must not reach Prod. */
export const INVOICE_APP: SandboxApp = {
  id: "app-sync-invoice",
  name: "Invoice Viewer",
  description: "Read-only invoices",
  templateId: "1",
  protocol: "oidc",
  applicationState: true,
  clientId: "invoice-client",
  redirectUris: [`${PROD_HOST}/invoices/callback`],
  grantTypes: ["authorization_code"],
  requirePkce: true,
  accessTokenExpiry: 3600,
  entitlementType: "assigned_only",
  signAssertion: true,
  signResponse: false,
};

/** In both; Dev added a reporting entitlement the pipeline needs. */
export const REPORT_CLIENT: SandboxApiClient = {
  id: "apic-sync-report",
  clientName: "Nightly Report Job",
  description: "Exports sign-in reports",
  enabled: true,
  entitlements: ["readUsers"],
  ipFilters: ["10.20.0.0/16"],
  ipFilterOp: "allow",
};

const clone = <T,>(v: T): T => structuredClone(v);

/** Prod (the practice tenant) for the promotion-drift scenario. */
export function seedPromotionProd(s: SandboxState) {
  s.apps.push(clone(INVOICE_APP));
  s.apiClients.push(clone(REPORT_CLIENT));
}

/** Prod with a hotfix someone made in the console: a new redirect URI not in the Dev file. */
export function seedHotfixProd(s: SandboxState) {
  seedPromotionProd(s);
  const inv = s.apps.find((a) => a.id === INVOICE_APP.id)!;
  inv.redirectUris = [...(inv.redirectUris ?? []), `${PROD_HOST}/invoices/callback-v2`];
}

/** The Dev snapshot file shipped with the lab (what `Export snapshot` on Dev would produce). */
export function devSnapshot(prod: SandboxState): VerifySnapshot {
  const devApps: SandboxApp[] = [
    ...prod.apps.filter((a) => a.id !== INVOICE_APP.id && a.id !== ORDERS_APP.id).map(clone),
    { ...clone(INVOICE_APP), redirectUris: [`${DEV_HOST}/invoices/callback`], grantTypes: ["authorization_code", "password"] },
    clone(ORDERS_APP),
  ];
  const devClients: SandboxApiClient[] = [
    ...prod.apiClients.filter((c) => c.id !== REPORT_CLIENT.id).map(clone),
    { ...clone(REPORT_CLIENT), entitlements: ["readUsers", "readReports"] },
  ];
  const map = <T, V>(xs: T[], name: (x: T) => string, val: (x: T) => V) => Object.fromEntries(xs.map((x) => [name(x), val(x)]));
  return {
    format: SNAPSHOT_FORMAT,
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    meta: { capturedAt: "2026-12-01T09:00:00.000Z", label: "Acme Dev", environment: "Dev", tenantUrl: "https://acme-dev.verify.ibm.com" },
    status: {
      applications: { ok: true, count: devApps.length },
      apiClients: { ok: true, count: devClients.length },
      accessPolicies: { ok: true, count: prod.policies.length },
      attributes: { ok: true, count: DEMO_DIRECTORY_ATTRIBUTES.length },
    },
    applications: map(devApps, (a) => a.name, (a) => toSnapshotApp(appToVerifyRecord(a))),
    apiClients: map(devClients, (c) => c.clientName, (c) => toSnapshotClient(apiClientToVerifyRecord(c))),
    accessPolicies: map(prod.policies, (p) => p.name, (p) => ({ description: p.description ?? "", predefined: Boolean(p.predefined) })),
    attributes: map(DEMO_DIRECTORY_ATTRIBUTES, (a) => a.name, (a) => ({ scimName: a.scimName ?? "", dataType: a.dataType ?? "string" })),
  };
}
