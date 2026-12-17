/**
 * Claim-mapping recipes and graded exercises for the playground. Every recipe uses
 * only functions from IBM's "Attribute functions" page, and its expected values were
 * checked with the offline engine (201/203 live-tenant conformance) in recipes.test.ts.
 */
import type { AttrDatatype } from "./run";

export interface TestCase {
  /** Which sample user (see SAMPLE_USERS) or a custom user. */
  user: keyof typeof SAMPLE_USERS;
  /** The stored value expected (JSON), or an error code. */
  expect: { value: unknown } | { errorCode: string };
}

export interface Recipe {
  id: string;
  title: string;
  /** What an admin would use it for. */
  useCase: string;
  expression: string;
  datatype: AttrDatatype;
  explain: string;
  cases: TestCase[];
}

export interface Exercise {
  id: string;
  title: string;
  task: string;
  datatype: AttrDatatype;
  starter: string;
  hint: string;
  solution: string;
  cases: TestCase[];
}

const ENT = "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";

/** Small SCIM users for recipes and exercises (no real data). */
export const SAMPLE_USERS = {
  full: {
    id: "u-full",
    userName: "ana.silva@example.com",
    name: { givenName: "Ana", familyName: "Silva", formatted: "Ana Silva" },
    emails: [{ type: "home", value: "ana@home.example" }, { type: "work", value: "Ana.Silva@Example.com" }],
    groups: [{ value: "g1", displayName: "APP_CRM_ADMIN" }, { value: "g2", displayName: "All-Staff" }, { value: "g3", displayName: "APP_HR_USER" }],
    [ENT]: { department: "Customer Success", employeeNumber: "004217" },
  },
  sparse: {
    id: "u-sparse",
    userName: "contractor42",
    name: { givenName: "Lee" },
    [ENT]: {},
  },
} as const;

export const RECIPES: Recipe[] = [
  {
    id: "display-name",
    title: "Full name for a 'name' claim",
    useCase: "An app wants one display name. Fall back to userName when the family name is missing.",
    expression: `has(user.name.familyName) ? user.name.givenName + " " + user.name.familyName : user.userName`,
    datatype: "string",
    explain: "has() checks the field is set before it's read. Without it the sparse user fails with 'no such key'.",
    cases: [
      { user: "full", expect: { value: "Ana Silva" } },
      { user: "sparse", expect: { value: "contractor42" } },
    ],
  },
  {
    id: "work-email",
    title: "Work email, lower case",
    useCase: "Many SaaS apps match on email. Pick the work address, not the first one, and normalise case.",
    expression: `has(user.emails) && user.emails.exists(e, e.type == "work") ? user.emails.filter(e, e.type == "work")[0].value.toLower() : ""`,
    datatype: "string",
    explain: "emails is a list of objects. filter keeps the work ones; [0] takes the first. toLower avoids case mismatches in the app.",
    cases: [
      { user: "full", expect: { value: "ana.silva@example.com" } },
      { user: "sparse", expect: { value: "" } },
    ],
  },
  {
    id: "app-roles",
    title: "App roles from group names",
    useCase: "Send only the groups an app needs, as short role names, to keep tokens small.",
    expression: `has(user.groups) ? user.groups.filter(g, g.displayName.startsWith("APP_CRM_")).map(g, g.displayName.substring(8, g.displayName.size()).toLower()) : []`,
    datatype: "string[]",
    explain: "groups are objects (value, displayName). filter then map, and guard with has() for users with no groups.",
    cases: [
      { user: "full", expect: { value: ["admin"] } },
      { user: "sparse", expect: { value: [] } },
    ],
  },
  {
    id: "dept-code",
    title: "Department as a code",
    useCase: "An HR app wants CUSTOMER_SUCCESS, not 'Customer Success'.",
    expression: `has(user["${ENT}"].department) ? user["${ENT}"].department.toUpper().matchAndReplaceAll("[^A-Z]+", "_") : "UNKNOWN"`,
    datatype: "string",
    explain: "The enterprise extension key has colons, so use user[\"…\"]. matchAndReplaceAll is Verify's regex replace; there is no replace().",
    cases: [
      { user: "full", expect: { value: "CUSTOMER_SUCCESS" } },
      { user: "sparse", expect: { value: "UNKNOWN" } },
    ],
  },
  {
    id: "employee-number",
    title: "Employee number as an integer",
    useCase: "A payroll app wants a number. The directory stores \"004217\".",
    expression: `int(user["${ENT}"].employeeNumber)`,
    datatype: "integer",
    explain: "int() parses the string. The sparse user has no employee number, so it fails: the claim is left out for them.",
    cases: [
      { user: "full", expect: { value: 4217 } },
      { user: "sparse", expect: { errorCode: "CSIBE2754E" } },
    ],
  },
  {
    id: "has-mfa-group",
    title: "Boolean claim from group membership",
    useCase: "Tell an app whether the user is a CRM admin.",
    expression: `has(user.groups) && user.groups.exists(g, g.displayName == "APP_CRM_ADMIN")`,
    datatype: "boolean",
    explain: "&& stops at the first false, so the sparse user gets false instead of an error.",
    cases: [
      { user: "full", expect: { value: true } },
      { user: "sparse", expect: { value: false } },
    ],
  },
];

export const EXERCISES: Exercise[] = [
  {
    id: "ex-initials",
    title: "Initials",
    task: "Return the user's initials in upper case: 'AS' for Ana Silva. Users with no family name get just one letter.",
    datatype: "string",
    starter: `user.name.givenName.substring(0, 1)`,
    hint: "Use has(user.name.familyName) and a ternary. substring(begin, end) excludes end.",
    solution: `(user.name.givenName.substring(0, 1) + (has(user.name.familyName) ? user.name.familyName.substring(0, 1) : "")).toUpper()`,
    cases: [
      { user: "full", expect: { value: "AS" } },
      { user: "sparse", expect: { value: "L" } },
    ],
  },
  {
    id: "ex-group-count",
    title: "Number of APP_ groups",
    task: "Return how many groups start with APP_, as an integer. Users with no groups get 0.",
    datatype: "integer",
    starter: `user.groups.size()`,
    hint: "filter first, then size(). Guard the missing field.",
    solution: `has(user.groups) ? user.groups.filter(g, g.displayName.startsWith("APP_")).size() : 0`,
    cases: [
      { user: "full", expect: { value: 2 } },
      { user: "sparse", expect: { value: 0 } },
    ],
  },
  {
    id: "ex-email-domain",
    title: "Email domain",
    task: "Return the domain of the user's work email in lower case ('example.com'), or \"\" if there is none.",
    datatype: "string",
    starter: `user.emails[0].value`,
    hint: "Pick the work email with filter. Verify has split(): value.split(\"@\") gives a list.",
    solution: `has(user.emails) && user.emails.exists(e, e.type == "work") ? user.emails.filter(e, e.type == "work")[0].value.split("@")[1].toLower() : ""`,
    cases: [
      { user: "full", expect: { value: "example.com" } },
      { user: "sparse", expect: { value: "" } },
    ],
  },
];
