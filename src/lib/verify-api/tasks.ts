/**
 * Admin tasks expressed as the Verify API calls they need. The permission-gap
 * checker and least-privilege builder work from these, so every entitlement
 * shown to a learner traces back to a documented endpoint.
 */
import type { VerifyApiId } from "./manifest";

export interface ApiTask {
  id: string;
  label: string;
  /** Who usually needs this (shown as a hint). */
  who: string;
  endpoints: VerifyApiId[];
}

export const API_TASKS: ApiTask[] = [
  {
    id: "helpdesk-unlock",
    label: "Look up and unlock users",
    who: "Helpdesk bot / MFA Rescue",
    endpoints: ["scimUsers", "scimUserPatch"],
  },
  {
    id: "directory-read",
    label: "Browse users and groups (read-only)",
    who: "Directory Console, reporting",
    endpoints: ["scimUsers", "scimGroups"],
  },
  {
    id: "app-onboarding",
    label: "Create and delete applications",
    who: "App Wizard, CI/CD pipelines",
    endpoints: ["applicationCreate", "applicationDelete"],
  },
  {
    id: "policy-read",
    label: "Read access policies",
    who: "Posture Auditor, Verify Sync",
    endpoints: ["accessPoliciesList"],
  },
  {
    id: "api-client-audit",
    label: "Audit API clients (read-only)",
    who: "Posture Auditor",
    endpoints: ["apiClientsList"],
  },
  {
    id: "attribute-functions-read",
    label: "Read attribute functions",
    who: "Attribute function playground",
    endpoints: ["attributeFunctionsList"],
  },
];

export function getApiTask(id: string): ApiTask | undefined {
  return API_TASKS.find((t) => t.id === id);
}

export function endpointsForTasks(taskIds: string[]): VerifyApiId[] {
  return [...new Set(taskIds.flatMap((id) => getApiTask(id)?.endpoints ?? []))];
}
