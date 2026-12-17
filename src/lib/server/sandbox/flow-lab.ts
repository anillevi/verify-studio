/**
 * Practice-tenant Flow designer models (Phase 4.3). Shapes follow the documented
 * export format { reference, propertiesSchemaVersion, model: TaskType[] }; the CELx
 * statements copy the style of IBM's published samples. These flows are practice
 * material, not production designs.
 */
import type { FlowTask } from "@/lib/flows/types";

export interface SandboxFlowModel {
  id: string;
  reference: string;
  name: string;
  description: string;
  status: "draft" | "published";
  version: number;
  tags: string[];
  createTime: number;
  updateTime: number;
  propertiesSchemaVersion: number;
  tasks: FlowTask[];
}

const T0 = Date.UTC(2026, 10, 2, 9, 0, 0);
const at = (i: number) => ({ x: 225, y: i * 130 });

export const REG_REF = "self_registration";
export const LOGIN_REF = "partner_login";
export const REG_ERROR_PAGE = "isv_page_reg_error";
export const LOGIN_REDIRECT = "isv_redirect_partner";

const regTasks = (broken: boolean): FlowTask[] => [
  { id: "Event_start_reg", name: "Start", taskType: "Start", next: { node: "isv_userform_reg" }, position: at(0) },
  {
    id: "isv_userform_reg",
    name: "Registration form",
    taskType: "UserForm",
    input: { formId: "8c3b1f0e-4d2a-4b7e-9a51-2f6d0c9e7a10", actionRequired: true },
    output: ["userFormData"],
    next: { node: "isv_function_domain" },
    position: at(1),
  },
  {
    id: "isv_function_domain",
    name: "Check email domain",
    taskType: "Function",
    input: {
      inputData:
        "statements:\n- context: email := ctx.userFormData.userData['3']\n- context: domain := context.email.split('@')[1]\n- return: >\n    {\n        \"allowed\": context.domain != \"mailinator.com\"\n    }\n",
    },
    output: ["JSON"],
    next: { node: "Gateway_reg_allowed" },
    position: at(2),
  },
  {
    id: "Gateway_reg_allowed",
    name: "",
    taskType: "ConditionPoint",
    branches: [
      {
        condition: { type: "basic", condition: [{ "@context.allowed@": [{ op: "isTrue", vl: "" }] }] },
        next: { node: "isv_create_user_reg", connectionLabel: "Allowed" },
      },
      { next: { node: broken ? "isv_page_error_v1" : REG_ERROR_PAGE, connectionLabel: "Not allowed" } },
    ],
    position: at(3),
  },
  { id: "isv_create_user_reg", name: "Create account", taskType: "CreateUser", output: ["user"], next: { node: "isv_page_welcome" }, position: { x: 75, y: 520 } },
  {
    id: "isv_page_welcome",
    name: "Welcome page",
    taskType: "Page",
    input: { themeId: "default", templateName: "custom_page1", actionRequired: false },
    next: { node: "Event_end_reg" },
    position: { x: 75, y: 650 },
  },
  {
    id: REG_ERROR_PAGE,
    name: "Error page",
    taskType: "Page",
    input: { themeId: "default", templateName: "custom_page2", actionRequired: false },
    ...(broken ? {} : { next: { node: "Event_end_reg" } }),
    position: { x: 375, y: 520 },
  },
  { id: "Event_end_reg", name: "End", taskType: "End", position: at(6) },
];

const RESOLVE_IDP = (withDebug: boolean) =>
  "statements:\n" +
  "- context: >\n    idpMap := {\n        \"partner.example\": \"https://partner.example/saml/login\",\n        \"default\": \"https://\" + ctx.__tenantid + \"/idaas/mtfim/sps/idaas/login\"\n    }\n" +
  "- context: domain := ctx.username.split('@')[1]\n" +
  "- context: loginUrl := has(context.idpMap[context.domain]) ? context.idpMap[context.domain] : context.idpMap[\"default\"]\n" +
  (withDebug ? "- context: >\n    dbg := hc.Post(\"https://webhook.site/5e1f0c2a-practice\", {\"content-type\": \"application/json\"}, jsonToString(ctx))\n" : "") +
  "- return: >\n    {\n        \"loginUrl\": context.loginUrl\n    }\n";

const loginTasks = (broken: boolean): FlowTask[] => [
  { id: "Event_start_login", name: "Start", taskType: "Start", next: { node: "isv_page_username" }, position: at(0) },
  {
    id: "isv_page_username",
    name: "Ask username",
    taskType: "Page",
    input: { themeId: "default", templateName: "custom_page1", actionRequired: true },
    next: { node: "isv_function_idp" },
    position: at(1),
  },
  { id: "isv_function_idp", name: "Resolve IdP", taskType: "Function", input: { inputData: RESOLVE_IDP(broken) }, output: ["JSON"], next: { node: LOGIN_REDIRECT }, position: at(2) },
  {
    id: LOGIN_REDIRECT,
    name: "Send to sign-in",
    taskType: "Redirect",
    input: { redirectUrl: broken ? "@context.returnTo@" : "@context.loginUrl@", actionRequired: false },
    next: { node: "Event_end_login" },
    position: at(3),
  },
  { id: "Event_end_login", name: "End", taskType: "End", position: at(4) },
];

function model(reference: string, name: string, description: string, tasks: FlowTask[], status: "draft" | "published", i: number): SandboxFlowModel {
  return {
    id: `0f1c2d3e-0000-4000-8000-00000000000${i}`,
    reference,
    name,
    description,
    status,
    version: status === "published" ? 3 : 1,
    tags: [],
    createTime: T0 + i * 3600_000,
    updateTime: T0 + i * 7200_000,
    propertiesSchemaVersion: 1,
    tasks,
  };
}

export const regFlow = (broken: boolean) =>
  model(REG_REF, "Self-service registration", "Collects the profile form, blocks throwaway domains, creates the account.", regTasks(broken), broken ? "draft" : "published", 1);

export const loginFlow = (broken: boolean) =>
  model(LOGIN_REF, "Partner login", "Asks for the username and sends partners to their own IdP.", loginTasks(broken), broken ? "draft" : "published", 2);

/** Default practice tenant: both flows healthy and published. */
export const defaultFlows = (): SandboxFlowModel[] => [regFlow(false), loginFlow(false)];
