/**
 * Learning path: Directory & SCIM. Phase 3.1 — Directory Console.
 * Checks: src/lib/server/learning/directory-checks.ts (+ viewed-directory in checks.ts).
 */
import type { LearningPath } from "@/lib/learning/content-types";

const DOCS = "https://docs.verify.ibm.com/verify";
const RFC7644 = "https://www.rfc-editor.org/rfc/rfc7644";

export const DIRECTORY_101: LearningPath = {
  id: "directory-scim",
  title: "Directory & SCIM",
  audience: "Admins who look users up and answer audit questions",
  summary:
    "Cloud Directory speaks SCIM 2.0. Learn to read a user record, write the filters auditors ask for, and page through results without missing anyone.",
  status: "available",
  items: [
    {
      id: "lab-scim-filters",
      kind: "lab",
      title: "Lab: answer three audit questions with SCIM filters",
      minutes: 10,
      scenario: "directory-audit",
      ticket:
        "SEC-218 · Before the quarterly access review, Security needs three lists from Cloud Directory: (1) every account whose email is not an @acme-corp.com address; (2) all active users in Enterprise Sales; (3) everyone in the Verify-Admins group.",
      why: "Exporting everyone and filtering in a spreadsheet doesn't scale past a few thousand users, and Verify returns at most 2,500 records per search. A precise SCIM filter answers the question at the source, and the same filter works in scripts.",
      steps: [
        { text: "Open the Directory and switch to the Filter tutor tab.", href: "/directory" },
        { text: "List 1: think about which operator matches the end of a string, and how to say 'not'." },
        {
          text: "List 2: department lives in the enterprise extension. Combine it with active using 'and'. Use only the operators Verify documents.",
        },
        { text: "List 3: on large-group tenants, Verify supports memberOf with the group's id (Verify-Admins is grp-admins on the practice tenant)." },
        { text: "Run each filter, then run the check." },
      ],
      checks: [
        { id: "dir-external-emails", label: "List 1: accounts without an @acme-corp.com email" },
        { id: "dir-sales-active", label: "List 2: active Enterprise Sales users, using documented operators" },
        { id: "dir-admins-group", label: "List 3: members of Verify-Admins" },
      ],
      hints: {
        nudge: "Every condition is attribute, operator, value. Text values go in double quotes. 'not ( … )' negates a whole condition.",
        pointer:
          'List 1 uses ew inside not ( … ). List 2 uses urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department with sw, plus active eq "true" (Verify compares strings, so the value is quoted). List 3 uses memberOf eq "…".',
        solution:
          'not (emails ew "@acme-corp.com") · urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department sw "Enterprise Sales" and active eq "true" · memberOf eq "grp-admins"',
      },
      adminConsolePath: "Directory → Users & groups → search (the console builds simpler filters for you)",
      takeaway:
        "SCIM filters are attribute–operator–value, joined with and/or. Verify documents eq, sw, ew, ge and le; extension attributes need their schema URN; memberOf needs the group id, not its name.",
      sources: [
        { label: "Verify API: Get users (filters, paging, 2,500 limit)", url: `${DOCS}/reference/getusers` },
        { label: "RFC 7644 §3.4.2.2: SCIM filtering", url: `${RFC7644}#section-3.4.2.2` },
      ],
    },
    {
      id: "quiz-scim",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice locks in the SCIM syntax and paging rules.",
      passMark: 4,
      sources: [{ label: "Verify API: Get users", url: `${DOCS}/reference/getusers` }],
      questions: [
        {
          id: "q-syntax",
          prompt: "Which is a valid Verify SCIM filter for users whose userName starts with 'pat'?",
          options: [
            { id: "a", text: 'userName sw "pat"' },
            { id: "b", text: "userName sw pat" },
            { id: "c", text: 'userName = "pat*"' },
            { id: "d", text: 'userName LIKE "pat%"' },
          ],
          correct: "a",
          explanation:
            "Attribute, operator, value, with the value in double quotes. Verify compares strings, so even booleans are quoted (active eq \"true\"). There are no wildcards; sw is 'starts with'.",
        },
        {
          id: "q-paging",
          prompt: "A search returns totalResults 240 with count=100. How do you get users 101–200?",
          options: [
            { id: "a", text: "Repeat the request with startIndex=101&count=100" },
            { id: "b", text: "Repeat it with page=2" },
            { id: "c", text: "Repeat it with startIndex=2" },
            { id: "d", text: "Raise count to 240; paging isn't needed" },
          ],
          correct: "a",
          explanation:
            "SCIM paging is 1-based by item, not by page: startIndex is the position of the first result you want. Raising count works for small sets, but searches stop at 2,500 records.",
        },
        {
          id: "q-limit",
          prompt: "You need a list of all 40,000 users in the tenant. What does Verify's documentation recommend?",
          options: [
            { id: "a", text: "Use User reports: a search returns at most 2,500 records" },
            { id: "b", text: "Page through /v2.0/Users with startIndex until the end" },
            { id: "c", text: "Set count=40000" },
            { id: "d", text: "Filter with userName pr" },
          ],
          correct: "a",
          explanation: "The getusers docs say a search query returns at most 2,500 records; for more, use User reports.",
        },
        {
          id: "q-extension",
          prompt: "How do you filter on the user's department?",
          options: [
            { id: "a", text: 'urn:ietf:params:scim:schemas:extension:enterprise:2.0:User:department eq "Sales"' },
            { id: "b", text: 'department eq "Sales"' },
            { id: "c", text: 'enterprise.department eq "Sales"' },
            { id: "d", text: 'name.department eq "Sales"' },
          ],
          correct: "a",
          explanation: "department is in the enterprise extension schema, so the attribute path starts with that schema's URN (IBM's docs show exactly this example).",
        },
        {
          id: "q-memberof",
          prompt: 'On a large-group tenant, why doesn\'t memberOf eq "Verify-Admins" find the admins?',
          options: [
            { id: "a", text: "memberOf compares the group's id, not its display name" },
            { id: "b", text: "memberOf only works with sw" },
            { id: "c", text: "Group names are case-sensitive" },
            { id: "d", text: "memberOf only works on /v2.0/Groups" },
          ],
          correct: "a",
          explanation: 'Look the group up first (GET /v2.0/Groups?filter=displayName eq "Verify-Admins"), then filter users with memberOf eq "<its id>".',
        },
      ],
    },
  ],
};
