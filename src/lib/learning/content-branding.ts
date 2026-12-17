/**
 * Learning path: branding and themes (Phase 5.2). Checks:
 * src/lib/server/learning/theme-checks.ts. API facts are from IBM's Verify API
 * reference ("Customization - Themes") and the branding guides; the package
 * structure was read from a live tenant's master theme (src/lib/themes/master-index.json).
 */
import type { LearningPath } from "@/lib/learning/content-types";

const REF = "https://docs.verify.ibm.com/verify/reference";
const GUIDE = "https://docs.verify.ibm.com/verify/docs";
const THEMES = { label: "IBM: Managing themes", url: `${GUIDE}/branding-and-customization-managing-themes` };
const CSS = { label: "IBM: Stylesheet override", url: `${GUIDE}/branding-and-customization-stylesheet-override` };
const WCAG = { label: "WCAG 2.2 SC 1.4.3 Contrast (Minimum)", url: "https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html" };

export const BRANDING_101: LearningPath = {
  id: "branding-themes",
  title: "Branding and themes",
  audience: "Admins who brand the sign-in pages for an app or the whole tenant",
  summary:
    "How a Verify theme is put together, how to change one file safely, how to test a theme before users see it, and how to keep sign-in pages readable and secure.",
  status: "available",
  items: [
    {
      id: "m-theme-anatomy",
      kind: "mission",
      title: "Take a theme apart",
      minutes: 6,
      scenario: "healthy",
      why: "There's no theme editor in the admin console: themes are zip packages you change through the API. Knowing the layout tells you which file to touch.",
      steps: [
        { text: "Open Theme Studio, pick the default theme and download it with 'Only customised files' off.", href: "/themes" },
        { text: "Open the package in the Linter tab. Find the login page under authentication/login/…/default/." },
        { text: "Find page_style.css under common/page_components/default/. That's the file IBM's guide says to edit for CSS." },
        { text: "Notice the placeholders such as @ACTION@ and labels such as $LOGIN_BUTTON$: the tenant fills them in." },
      ],
      checks: [],
      hints: {
        nudge: "Every path starts with templates/.",
        pointer: "The last folder is the locale: default, fr, pt_BR… Labels live in common/labels/{locale}/template_labels.properties.",
        solution: "templates/common/page_components/default/page_style.css overrides the styles in stateless.css.",
      },
      adminConsolePath: "Applications → (app) → General → Theme (assigning only; there's no theme editor in the console)",
      takeaway: "A theme is a zip of templates/. Change the smallest file that does the job, usually page_style.css.",
      sources: [THEMES, CSS, { label: "Verify API: Download a theme", url: `${REF}/downloadthemetemplates` }],
    },
    {
      id: "lab-theme-contrast",
      kind: "lab",
      title: "Lab: partners can't read the Sign in button",
      minutes: 8,
      scenario: "theme-contrast",
      ticket:
        "INC-6120 · Partners using the Partner Portal apps say the Sign in button is 'washed out'. Marketing chose the sky-blue brand colour. Keep the button branded, but make it readable.",
      why: "Accessibility checks on the login page are often audited, and the sign-in button is the one control every user needs.",
      steps: [
        { text: "Open the Partner Portal theme's page_style.css in Theme Studio.", href: "/themes" },
        { text: "Read the contrast finding. What ratio does WCAG AA need for button text?" },
        { text: "Change the colours, check the preview and save the file." },
      ],
      checks: [
        { id: "theme-contrast-passes", label: "No text in page_style.css is below 4.5:1" },
        { id: "theme-contrast-kept-brand", label: "The branded button rule is still there" },
        { id: "theme-contrast-saved", label: "page_style.css was saved on the Partner Portal theme" },
      ],
      hints: {
        nudge: "White text needs a dark enough background.",
        pointer: "#7fb3ff with white is 2.1:1. Darker blues such as #0f62fe pass.",
        solution: ".login-main button { background-color: #0f62fe; color: #ffffff; } is 4.96:1.",
      },
      adminConsolePath: "No console editor: PUT /v1.0/branding/themes/{themeId}/common/page_components/default/page_style.css",
      takeaway: "Check contrast before you upload: a theme file is live for everyone the moment it's saved.",
      sources: [WCAG, CSS, { label: "Verify API: Update a theme file", url: `${REF}/updatethemetemplate` }],
    },
    {
      id: "lab-theme-login",
      kind: "lab",
      title: "Lab: sign-in broke after a widget was added",
      minutes: 10,
      scenario: "theme-broken-login",
      ticket:
        "INC-6133 · Since someone added the ChatAssist widget to the login page, the Sign in button does nothing and wrong passwords show no error. Fix it without losing the service-desk line the team added.",
      why: "Login pages depend on IBM's scripts and placeholders, and any script on them can read passwords. Small edits here break sign-in for everyone.",
      steps: [
        { text: "Open the default theme's login page in Theme Studio.", href: "/themes" },
        { text: "Read the findings. Which are about security, and which stop sign-in working?" },
        { text: "Compare with IBM's master page (Compare with master) and put back only what's missing." },
        { text: "Save the login page." },
      ],
      checks: [
        { id: "theme-login-no-third-party", label: "No script from another site on the login page" },
        { id: "theme-login-works", label: "IBM's placeholders and scripts are back" },
        { id: "theme-login-not-reset", label: "The team's service-desk line is still there" },
        { id: "theme-login-saved", label: "The login page was saved on the default theme" },
      ],
      hints: {
        nudge: "Three things are wrong. One was added and two were removed.",
        pointer: "Compare with master shows @ERROR_MESSAGE@ and basicldapuser_login.js are missing.",
        solution: "Remove the ChatAssist script, restore <meta name=\"errorMessage\" content=\"@ERROR_MESSAGE@\"> and the basicldapuser_login.js script tag, and keep the login-help paragraph.",
      },
      adminConsolePath: "Test without assigning: https://{tenant}/idaas/mtfim/sps/idaas/login?runtime=true&themeId={id}",
      takeaway: "Change login pages by diffing against IBM's master copy, and never load third-party code where passwords are typed.",
      sources: [THEMES, { label: "OWASP: XSS prevention", url: "https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html" }],
    },
    {
      id: "quiz-branding",
      kind: "quiz",
      title: "Check your understanding",
      minutes: 4,
      why: "Retrieval practice on the branding lifecycle.",
      passMark: 4,
      sources: [THEMES, CSS],
      questions: [
        {
          id: "q-br-test",
          prompt: "You uploaded a new theme. How do you see it before any app uses it?",
          options: [
            { id: "a", text: "Open /idaas/mtfim/sps/idaas/login?runtime=true&themeId={id}" },
            { id: "b", text: "Make it the tenant default for an hour" },
            { id: "c", text: "Use the admin console's theme preview" },
            { id: "d", text: "Download it again with customized_only=true" },
          ],
          correct: "a",
          explanation: "IBM's guide: the login URL with runtime=true&themeId=… renders that theme. The console has no theme editor or preview.",
          conceptId: "verify_theme_lifecycle",
        },
        {
          id: "q-br-master",
          prompt: "You broke the default theme and want IBM's original files back. Which theme ID do you download?",
          options: [
            { id: "a", text: "master" },
            { id: "b", text: "default" },
            { id: "c", text: "original" },
            { id: "d", text: "There's no way back: themes have no history" },
          ],
          correct: "a",
          explanation: "IBM: 'You can specify master as the theme ID to download the original theme package.' Deleting one customised file also restores IBM's version of that file.",
          conceptId: "verify_theme_zip",
        },
        {
          id: "q-br-delete",
          prompt: "DELETE /v1.0/branding/themes/{id} fails with 405. Why?",
          options: [
            { id: "a", text: "An application still uses the theme" },
            { id: "b", text: "Themes can only be deleted in the console" },
            { id: "c", text: "The theme has customised files" },
            { id: "d", text: "The API client lacks readTemplates" },
          ],
          correct: "a",
          explanation: "IBM: 'a theme cannot be deleted if it is referenced in one or more application definitions' (405). Move the apps to another theme first.",
          conceptId: "verify_theme_lifecycle",
        },
        {
          id: "q-br-contrast",
          prompt: "What contrast does WCAG AA need for normal-size button text?",
          options: [
            { id: "a", text: "4.5:1" },
            { id: "b", text: "3:1" },
            { id: "c", text: "7:1" },
            { id: "d", text: "2:1" },
          ],
          correct: "a",
          explanation: "SC 1.4.3: 4.5:1 for normal text, 3:1 for large text (about 18.66 px bold or 24 px), 7:1 for AAA.",
          conceptId: "wcag_contrast_aa",
        },
        {
          id: "q-br-script",
          prompt: "Why is a CDN script on the login page a critical finding?",
          options: [
            { id: "a", text: "It runs with full access to the page, including the password field" },
            { id: "b", text: "Verify refuses to render pages with outside scripts" },
            { id: "c", text: "It slows the page down" },
            { id: "d", text: "Themes can only contain HTML and CSS" },
          ],
          correct: "a",
          explanation: "Any script on the page can read what's typed. If the CDN or vendor is compromised, so is every sign-in. Serve it from the tenant or pin it with integrity.",
          conceptId: "verify_theme_zip",
        },
      ],
    },
  ],
};
