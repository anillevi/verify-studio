/** Guide for /identity-sources (Phase 7.2). Merged into MODULE_GUIDES. */
import type { ModuleGuideEntry } from "@/lib/module-guides";

export const IDSOURCES_GUIDE: ModuleGuideEntry = {
  route: "/identity-sources",
  title: "Sign-in & Identity Sources Guide",
  subtitle: "Which doors does your sign-in page have?",
  purpose:
    "Reads your identity sources and their types, builds the end-user and administrator sign-in pages they produce, and reviews them: open social sign-up, secrets the API returns unmasked, and admins with no sign-in that bypasses federation.",
  howToSteps: [
    "Compare the two previews. A source appears when it is enabled and shown to that audience.",
    "Read the review findings and the Fix line under each.",
    "In the table, check realm, JIT and identity linking for each source.",
    "On the practice tenant, toggle the flags and watch the previews change.",
  ],
  verifyApis: ["GET /v2.0/identitysources", "GET /v1.0/identitysourcetypes", "GET /v1.0/config/firstfactorpolicy"],
  requiredEntitlements: ["readIdentitySources (or manageIdentitySources)"],
  tips: [
    {
      title: "Hidden isn't disabled",
      detail: "IBM: enabling a social source \"does not automatically enable this source for all application. You must select this source for the individual applications.\" Hide it from the sign-in page and keep it for the apps that need it.",
    },
    {
      title: "Keep a break-glass admin sign-in",
      detail: "If admins can only sign in through your enterprise IdP, an outage there locks everyone out of the console. Show Cloud Directory to administrators.",
    },
    {
      title: "Secret values stay on the server",
      detail: "Verify Studio never sends property values to the browser. It shows only whether each secret is masked by the API.",
    },
  ],
  links: [
    {
      title: "IBM: Managing identity providers",
      url: "https://www.ibm.com/docs/en/security-verify?topic=authentication-managing-identity-providers",
      source: "IBM Docs",
      summary: "Provider types, realms, JIT, linking and deleting providers.",
    },
    {
      title: "IBM: Managing sign-in options",
      url: "https://www.ibm.com/docs/en/security-verify?topic=security-managing-sign-in-options",
      source: "IBM Docs",
      summary: "Show sources to users or administrators; FIDO2 and QR sign-in.",
    },
    {
      title: "Verify API: retrieve identity source instances",
      url: "https://docs.verify.ibm.com/verify/reference/getinstancesv2",
      source: "IBM Verify API",
      summary: "GET /v2.0/identitysources and the V1 to V2 property changes.",
    },
  ],
};
