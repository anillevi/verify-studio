/**
 * Learning path: attribute functions (Verify's CEL-based expression language). Phase 5.1.
 * Checks: src/lib/server/learning/attrfn-checks.ts. Every behaviour taught here was
 * observed on a live tenant's preview (src/lib/attrfn/__fixtures__/live-preview.json).
 */
import type { LearningPath } from "@/lib/learning/content-types";

const REF = "https://docs.verify.ibm.com/verify/reference";
const IBM_AF = "https://www.ibm.com/docs/en/security-verify?topic=identities-attribute-rule-functions";
const CEL = "https://github.com/google/cel-spec/blob/master/doc/langdef.md";

export const ATTRFN_101: LearningPath = {
  id: "attribute-functions",
  title: "Attribute functions",
  audience: "Admins who map claims for SSO apps or compute custom attributes",
  summary:
    "Write the one-line expressions Verify uses to compute attributes: read the user's SCIM record, build claim values, survive missing data, and know which datatype the tenant will store.",
  status: "available",
  items: [
    {
      id: "m-first-expression",
      kind: "mission",
      title: "Your first attribute function",
      minutes: 6,
      scenario: "healthy",
      why: "Every custom claim in an SSO app is an attribute, and many are computed. You need to read the user record the way the tenant does.",
      steps: [
        { text: "Open the Attribute Function Playground and pick Elena as the test user.", href: "/attribute-functions" },
        { text: "Run user.name.givenName + \" \" + user.name.familyName on the tenant." },
        { text: "Try user.emails[0].value, then user.emails.filter(e, e.type == \"work\")[0].value." },
        { text: "Switch the datatype to integer and run user.emails.size(). Then switch back to string and run it again." },
      ],
      checks: [{ id: "attrfn-previewed", label: "You ran an expression on the practice tenant" }],
      hints: {
        nudge: "The user is SCIM: name is an object, emails is a list.",
        pointer: "Lists are 0-based. Enterprise fields such as department sit under the enterprise extension key.",
        solution: "user.name.givenName + \" \" + user.name.familyName. A string attribute stores size() as \"1.0\": use string(...) or an integer datatype.",
      },
      adminConsolePath: "Directory → Attributes → Add attribute → Advanced → Custom rule",
      takeaway: "user is the SCIM record. The datatype you pick decides how the result is stored, not just how it looks.",
      sources: [
        { label: "IBM: Attribute functions", url: IBM_AF },
        { label: "Verify API: Preview an attribute", url: `${REF}/preview` },
      ],
    },
    {
      id: "lab-attrfn-claim",
      kind: "lab",
      title: "Lab: the HR portal gets no department",
      minutes: 10,
      scenario: "attrfn-claim-mapping",
      ticket:
        "INC-5531 · Since Tuesday the HR portal says 'department unknown' for everyone. The 'dept' claim comes from the department_code attribute. It should be the department in upper case with anything that isn't a letter replaced by _ (e.g. IAM & Zero Trust → IAM_ZERO_TRUST).",
      why: "A function that fails doesn't stop sign-in: the claim is just missing. The preview error tells you exactly where it broke.",
      steps: [
        { text: "Open 'department_code' in the playground and run it for Priya.", href: "/attribute-functions" },
        { text: "Read the error. Which part of the expression does the caret point at?" },
        { text: "Rewrite it using only functions Verify lists, run it for every user, and save it to the attribute." },
      ],
      checks: [
        { id: "attrfn-dept-codes", label: "Every user gets the right code" },
        { id: "attrfn-dept-not-hardcoded", label: "The code is computed from the department, not listed by hand" },
        { id: "attrfn-dept-pure", label: "It only reads the user's own data" },
        { id: "attrfn-dept-saved", label: "The fixed function was saved to the attribute" },
      ],
      hints: {
        nudge: "Is replace() one of Verify's string functions?",
        pointer: "The tenant reports 'undeclared reference to replace'. Verify's regex replacement is matchAndReplaceAll(regex, replacement).",
        solution: "user[\"urn:ietf:params:scim:schemas:extension:enterprise:2.0:User\"].department.toUpper().matchAndReplaceAll(\"[^A-Z]+\", \"_\")",
      },
      adminConsolePath: "Directory → Attributes → department_code → Custom rule → Test",
      takeaway: "Verify's language is CEL plus IBM's extensions, not JavaScript. Check a function is in IBM's list before you use it.",
      sources: [
        { label: "IBM: Attribute functions (string functions)", url: IBM_AF },
        { label: "Verify API: Update an attribute", url: `${REF}/updateattribute` },
      ],
    },
    {
      id: "lab-attrfn-missing",
      kind: "lab",
      title: "Lab: roles fail for a new hire",
      minutes: 10,
      scenario: "attrfn-missing-values",
      ticket:
        "INC-5560 · Sam Okafor starts Monday and can't get into the CRM: 'no roles'. Other people are fine. The CRM reads app_roles: APP_ group names, without APP_, in lower case.",
      why: "A field that isn't set isn't there at all, so reading it fails. Most claim bugs only show up for the users who are missing something.",
      steps: [
        { text: "Run 'app_roles' for Marcus, then for Sam.", href: "/attribute-functions" },
        { text: "Compare the two SCIM records. What does Sam not have?" },
        { text: "Guard the expression so Sam gets an empty list, check everyone still gets the right roles, and save." },
      ],
      checks: [
        { id: "attrfn-roles-new-hire", label: "Sam (no groups) gets an empty list" },
        { id: "attrfn-roles-everyone", label: "Everyone else still gets the right roles" },
        { id: "attrfn-roles-pure", label: "It only reads the user's own data" },
        { id: "attrfn-roles-saved", label: "The fixed function was saved to the attribute" },
      ],
      hints: {
        nudge: "The error says 'no such key: groups'.",
        pointer: "has(user.groups) is true only when the field is set. Use a ternary: cond ? a : b.",
        solution: "has(user.groups) ? user.groups.filter(...).map(...) : []",
      },
      adminConsolePath: "Directory → Attributes → app_roles → Custom rule → Test with a user who has no groups",
      takeaway: "Test with the user who has the least data. Guard optional fields with has().",
      sources: [
        { label: "IBM: Attribute functions (has, filter, map)", url: IBM_AF },
        { label: "CEL language definition (macros)", url: CEL },
      ],
    },
    {
      id: "quiz-attrfn",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice on how the tenant evaluates and stores attribute functions.",
      passMark: 4,
      sources: [
        { label: "IBM: Attribute functions", url: IBM_AF },
        { label: "Verify API: Preview an attribute", url: `${REF}/preview` },
      ],
      questions: [
        {
          id: "q-af-datatype",
          prompt: "user.emails.size() runs in an attribute whose datatype is string. What is stored for a user with 2 emails?",
          options: [
            { id: "a", text: "\"2.0\"" },
            { id: "b", text: "\"2\"" },
            { id: "c", text: "Nothing: it's an error" },
            { id: "d", text: "2 as a number" },
          ],
          correct: "a",
          explanation: "Observed on a live tenant: a number stored in a string attribute is converted as a Java double, so you get \"2.0\". Use string(...) in the expression or an integer datatype.",
          conceptId: "attrfn_datatype",
        },
        {
          id: "q-af-missing",
          prompt: "A user has no groups. What does user.groups.size() do?",
          options: [
            { id: "a", text: "Fails with 'no such key: groups'" },
            { id: "b", text: "Returns 0" },
            { id: "c", text: "Returns null, so the claim is empty" },
            { id: "d", text: "Returns an empty string" },
          ],
          correct: "a",
          explanation: "A SCIM field that isn't set is absent, and selecting it is an error (CSIBE2754E). Guard it: has(user.groups) ? user.groups.size() : 0.",
          conceptId: "attrfn_has",
        },
        {
          id: "q-af-language",
          prompt: "Which of these works in a Verify attribute function?",
          options: [
            { id: "a", text: "\"a b\".matchAndReplaceAll(\" \", \"_\")" },
            { id: "b", text: "\"a b\".replace(\" \", \"_\")" },
            { id: "c", text: "\"a b\".replaceAll(\" \", \"_\")" },
            { id: "d", text: "\"a b\".split(\" \").join(\"_\")" },
          ],
          correct: "a",
          explanation: "Verify uses CEL with IBM's extensions. replace, replaceAll and join aren't in IBM's function list and the tenant reports 'undeclared reference'.",
          conceptId: "attrfn_language",
        },
        {
          id: "q-af-equality",
          prompt: "What does 1 == 1.0 give?",
          options: [
            { id: "a", text: "An error: no == between int and double" },
            { id: "b", text: "true" },
            { id: "c", text: "false" },
            { id: "d", text: "\"1\"" },
          ],
          correct: "a",
          explanation: "CEL doesn't mix int and double. The tenant reports 'found no matching overload for _==_'. Convert one side: double(1) == 1.0.",
          conceptId: "attrfn_types",
        },
        {
          id: "q-af-preview",
          prompt: "What does the attribute preview (POST /v1.0/attributequery/preview) change on the tenant?",
          options: [
            { id: "a", text: "Nothing: it computes the value for a user and returns it" },
            { id: "b", text: "It saves the attribute as a draft" },
            { id: "c", text: "It updates the user's stored value" },
            { id: "d", text: "It publishes the attribute to all apps" },
          ],
          correct: "a",
          explanation: "The preview stores nothing. Verify Studio still only sends pure expressions to a live tenant, because a function that calls an HTTP endpoint or updates a user would run for real.",
          conceptId: "attrfn_preview",
        },
      ],
    },
  ],
};
