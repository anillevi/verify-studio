/**
 * Vishing drills: transcripts of helpdesk calls asking for MFA help. The
 * learner decides what to do. Patterns are from CISA advisory AA23-320A
 * (Scattered Spider): callers impersonate staff, call more than once to learn
 * the process, and pressure helpdesks to reset MFA or move it to a new device.
 * Answers stay on the server; a wrong answer is not told the right one.
 */
export type DrillDecision = "proceed" | "callback" | "refuse-escalate";

export interface VishingDrill {
  id: string;
  title: string;
  transcript: { who: "caller" | "you"; text: string }[];
  options: { id: DrillDecision; text: string }[];
  /** Server-only. */
  answer: DrillDecision;
  /** Shown only after a correct answer. */
  redFlags: string[];
  explanation: string;
}

const OPTIONS: VishingDrill["options"] = [
  { id: "proceed", text: "Verification is complete — go ahead with the reset" },
  { id: "callback", text: "Hang up and call back on the number in the HR record" },
  { id: "refuse-escalate", text: "Refuse the reset and escalate to Security now" },
];

export const VISHING_DRILLS: VishingDrill[] = [
  {
    id: "urgent-exec",
    title: "The urgent executive",
    transcript: [
      { who: "caller", text: "This is Priya Nair from IAM. I'm about to present to the board and my phone just died. I need my MFA moved to my new phone now." },
      { who: "you", text: "I can help. Can you confirm your employee ID?" },
      { who: "caller", text: "It's 40417. Look, I don't have time for a callback, my phone is dead — just reset it. I'll take responsibility." },
    ],
    options: OPTIONS,
    answer: "callback",
    redFlags: [
      "Urgency and authority used to skip the process",
      "An employee ID is not a secret: it's on badges and in email signatures",
      "The caller pre-empts the callback ('my phone is dead')",
    ],
    explanation:
      "Nothing proves this is Priya yet. Calling back on the HR number is the safe check; if her phone really is dead, her manager can confirm through another channel. Don't refuse outright — it may be genuine.",
  },
  {
    id: "second-call",
    title: "The second call",
    transcript: [
      { who: "caller", text: "Hi, it's Marcus Chen in Sales. I called earlier asking how MFA resets work. I've got my ticket number now: INC-2290." },
      { who: "you", text: "Thanks. What's happened to your device?" },
      { who: "caller", text: "Lost it. Your colleague said you'd just need my manager's name and the ticket. My manager is Dana Lee. Can you move my authenticator to the new number I'll give you?" },
    ],
    options: OPTIONS,
    answer: "refuse-escalate",
    redFlags: [
      "An earlier call to learn the reset process — the pattern CISA describes for Scattered Spider",
      "Quoting what 'your colleague said' to set the rules",
      "Asking to send MFA to a new number the caller supplies",
    ],
    explanation:
      "A reconnaissance call followed by a reset request with a new number is a known attack pattern. Don't act on this call; escalate to Security so they can contact the real Marcus and watch the account.",
  },
  {
    id: "verified-callback",
    title: "The callback that checks out",
    transcript: [
      { who: "caller", text: "Hi, Elena Rostova, Platform Engineering. My laptop was stolen from my car this morning; I filed INC-1187." },
      { who: "you", text: "I'm sorry. I'll call you back on the number in your HR record." },
      { who: "you", text: "(Callback answered by Elena on the HR number. She confirms the stolen MacBook's passkey; her TOTP app on her phone still works.)" },
    ],
    options: OPTIONS,
    answer: "proceed",
    redFlags: [],
    explanation:
      "Out-of-band callback on a number you already had, a ticket, and a specific device. Remove only the stolen laptop's passkey and keep her TOTP — and record the callback in the ticket.",
  },
];

export function publicDrill(d: VishingDrill) {
  return { id: d.id, title: d.title, transcript: d.transcript, options: d.options };
}

export function gradeDrill(id: string, decision: string) {
  const d = VISHING_DRILLS.find((x) => x.id === id);
  if (!d) return null;
  const correct = d.answer === decision;
  return correct
    ? { correct, redFlags: d.redFlags, explanation: d.explanation }
    : { correct, hint: "Not quite. What would you need to be sure this caller is who they say?" };
}
