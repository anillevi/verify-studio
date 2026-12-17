/**
 * Learning path: identity orchestration basics with Flow Linter. Phase 4.3.
 * Checks: src/lib/server/learning/flow-checks.ts.
 */
import type { LearningPath } from "@/lib/learning/content-types";

const REF = "https://docs.verify.ibm.com/verify/reference";
const GUIDES = "https://docs.verify.ibm.com/verify/docs";
const OWASP_REDIRECT = "https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html";

export const FLOWS_101: LearningPath = {
  id: "orchestration-basics",
  title: "Identity orchestration basics",
  audience: "Admins who will review or own Flow designer flows",
  summary:
    "Read a Flow designer model as a graph of tasks, find what stops it publishing, and spot the security mistakes that a working flow can still hide: open redirects, secrets and debug calls left in.",
  status: "available",
  items: [
    {
      id: "m-read-a-flow",
      kind: "mission",
      title: "Read a flow as a graph",
      minutes: 6,
      scenario: "healthy",
      why: "Before you can review a flow you need to see its path: where it starts, where it waits for the user, and where each decision goes.",
      steps: [
        { text: "Open Flow Linter and pick 'Partner login' from the practice tenant.", href: "/flows" },
        { text: "Follow the path from Start. Which task waits for the user, and which one runs on the server?" },
        { text: "Click 'Resolve IdP' and read its statements. Find where loginUrl is set." },
        { text: "Open 'Self-service registration' too and find its default (no-condition) branch." },
      ],
      checks: [
        { id: "flow-login-linted", label: "You opened 'Partner login'" },
        { id: "flow-reg-linted", label: "You opened 'Self-service registration'" },
      ],
      hints: {
        nudge: "Which tasks pause for the user? Look for 'Action required'.",
        pointer: "A Page with actionRequired: true waits for the form; a Function runs CELx statements on the server.",
        solution: "Select each flow in the list. The graph and findings load from GET /v1.0/config/models/{reference}.",
      },
      adminConsolePath: "User experience → Flow designer",
      takeaway: "A flow is a list of tasks joined by next and branches. Reading it in order is the first review step.",
      sources: [
        { label: "Verify API: Get details of a model", url: `${REF}/get_v1-0-config-models-reference` },
        { label: "IBM: Orchestration guides", url: `${GUIDES}/flow-designer` },
      ],
    },
    {
      id: "lab-flow-publish",
      kind: "lab",
      title: "Lab: the flow won't publish",
      minutes: 10,
      scenario: "flow-publish-blocked",
      ticket:
        "CHG-207 · 'Self-service registration' was edited yesterday to add a domain check. Now Publish fails and new users still see the old flow. Fix and publish it today.",
      why: "The tenant validates a model before publishing it. Knowing what it checks lets you fix the model rather than start again.",
      steps: [
        { text: "Open 'Self-service registration' in Flow Linter and read the publish blockers.", href: "/flows" },
        { text: "Find where the 'Not allowed' branch goes and what happens after the Error page." },
        { text: "Fix the model in the editor and publish it to the practice tenant." },
      ],
      checks: [
        { id: "flow-reg-error-path", label: "'Not allowed' leads to the Error page, which then ends the flow" },
        { id: "flow-reg-nothing-deleted", label: "No task the flow needs was deleted to make it publish" },
        { id: "flow-reg-published", label: "The flow is published" },
      ],
      hints: {
        nudge: "Two blockers. Which task id does the branch point at, and does that task exist?",
        pointer: "The branch goes to isv_page_error_v1, which isn't in the model. The real Error page is isv_page_reg_error, and it has no next.",
        solution: "Point the 'Not allowed' branch at isv_page_reg_error and give that page next → Event_end_reg. Publish.",
      },
      adminConsolePath: "User experience → Flow designer → Self-service registration → Publish",
      takeaway: "A draft can be broken; publish can't. Every non-End task needs a next task, and every connection must point at a task that exists.",
      sources: [
        { label: "Verify API: Add a model (disconnected nodes fail publish)", url: `${REF}/post_v1-0-config-models` },
        { label: "Verify API: Publish a model", url: `${REF}/post_v1-0-config-models-reference-publish` },
      ],
    },
    {
      id: "lab-flow-redirect",
      kind: "lab",
      title: "Lab: security review before go-live",
      minutes: 12,
      scenario: "flow-open-redirect",
      ticket:
        "SEC-318 · Review the 'Partner login' draft before it goes live. The developer says it 'works fine in testing'. It must still send partner.example users to their IdP.",
      why: "A flow can publish and run and still be unsafe. Reviewers look for what an attacker can control and where data goes.",
      steps: [
        { text: "Open 'Partner login' in Flow Linter and read the security findings.", href: "/flows" },
        { text: "Who sets returnTo? Compare it with loginUrl." },
        { text: "Fix the model so it routes to the computed URL and sends data nowhere else, then publish." },
      ],
      checks: [
        { id: "flow-login-no-open-redirect", label: "The Redirect no longer uses a value only the request sets" },
        { id: "flow-login-no-inspection", label: "Nothing is posted to a request-inspection service" },
        { id: "flow-login-still-routes", label: "Partners still reach their IdP" },
        { id: "flow-login-published", label: "The reviewed flow is published" },
      ],
      hints: {
        nudge: "Which context values does a Function set, and which come straight from the browser?",
        pointer: "returnTo is never assigned by a Function, so whoever builds the link chooses it. The dbg line posts the whole context to webhook.site.",
        solution: "Set the Redirect to @context.loginUrl@ and delete the dbg := hc.Post(…webhook.site…) line. Publish.",
      },
      adminConsolePath: "User experience → Flow designer → Partner login",
      takeaway: "Redirect only to URLs your flow computed from an allow list, and remove debug calls. Use the trace view for debugging.",
      sources: [
        { label: "OWASP: Unvalidated redirects and forwards", url: OWASP_REDIRECT },
        { label: "IBM: Trace flows in Flow designer", url: `${GUIDES}/flow-designer-trace-flows-in-flow-designer` },
        { label: "IBM: Login with username (submitted parameters go into the context)", url: `${GUIDES}/flow-designer-login-with-username` },
      ],
    },
    {
      id: "quiz-flows",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice for reading and reviewing flows.",
      passMark: 4,
      sources: [
        { label: "Verify API: Get details of a model", url: `${REF}/get_v1-0-config-models-reference` },
        { label: "Verify API: Add a model", url: `${REF}/post_v1-0-config-models` },
      ],
      questions: [
        {
          id: "q-flow-default",
          prompt: "A ConditionPoint branch has no condition. What does it do?",
          options: [
            { id: "a", text: "It's the default path, taken when no other branch matches" },
            { id: "b", text: "It's ignored until you add a condition" },
            { id: "c", text: "It's always taken first" },
            { id: "d", text: "It stops the flow with an error" },
          ],
          correct: "a",
          explanation: "IBM: 'If no condition is specified on a branch, that branch acts as the default path.' Give each decision one, usually to an error page.",
          conceptId: "flow_condition_point",
        },
        {
          id: "q-flow-draft",
          prompt: "A task has no next task. When does the tenant complain?",
          options: [
            { id: "a", text: "When you publish: drafts may have disconnected tasks" },
            { id: "b", text: "When you save the draft" },
            { id: "c", text: "Only when a user reaches that task" },
            { id: "d", text: "Never; it ends the flow" },
          ],
          correct: "a",
          explanation: "The model API allows disconnected tasks in a draft, 'but while publishing, the disconnected nodes cause validation errors'. showErrors=true lists them early.",
          conceptId: "flow_publish_validation",
        },
        {
          id: "q-flow-context",
          prompt: "A Page's form posts a field called returnTo. Where does it end up?",
          options: [
            { id: "a", text: "In the flow context, as @context.returnTo@, set by whoever sent the request" },
            { id: "b", text: "Nowhere; pages can't set values" },
            { id: "c", text: "In the user's profile" },
            { id: "d", text: "In a signed token the browser can't change" },
          ],
          correct: "a",
          explanation: "IBM: submitted parameters are stored in the flow context. That's useful, and it means the value is attacker-controlled until a Function checks it.",
          conceptId: "flow_context",
        },
        {
          id: "q-flow-redirect",
          prompt: "What is the safe way to choose where a Redirect task sends the user?",
          options: [
            { id: "a", text: "Compute the URL in a Function from a fixed map of allowed destinations" },
            { id: "b", text: "Use the URL the browser sent, if it starts with https://" },
            { id: "c", text: "Use the Referer header" },
            { id: "d", text: "Let the user type it on a Page" },
          ],
          correct: "a",
          explanation: "An allow list stops open redirects. 'Starts with https://' still lets an attacker send users to their own HTTPS site.",
          conceptId: "flow_open_redirect",
        },
        {
          id: "q-flow-debug",
          prompt: "How should you debug a Function task in a published flow?",
          options: [
            { id: "a", text: "Add debug statements and run the flow with a time-bound trace URL" },
            { id: "b", text: "Post the context to webhook.site and read it there" },
            { id: "c", text: "Return the whole context to the browser" },
            { id: "d", text: "Turn off TLS so you can read the traffic" },
          ],
          correct: "a",
          explanation: "The trace view shows debug output for runs started from a trace URL (valid up to 8 hours). Inspection sites keep a copy of whatever you send them.",
          conceptId: "flow_trace",
        },
      ],
    },
  ],
};
