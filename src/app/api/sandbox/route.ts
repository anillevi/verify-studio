import { NextResponse } from "next/server";
import {
  getSandboxState,
  isSandboxScenarioId,
  loadSandboxScenario,
  SANDBOX_SCENARIOS,
} from "@/lib/server/sandbox/state";

export const dynamic = "force-dynamic";

function summary() {
  const s = getSandboxState();
  return {
    scenarioId: s.scenarioId,
    seed: s.seed,
    loadedAt: s.loadedAt,
    counts: {
      applications: s.apps.length,
      apiClients: s.apiClients.length,
      users: s.directory.users.length,
      groups: s.directory.groups.length,
    },
    actions: s.actions.slice(-20),
  };
}

/** GET /api/sandbox — practice tenant scenarios and current state summary. */
export async function GET() {
  return NextResponse.json({
    scenarios: SANDBOX_SCENARIOS.map(({ id, title, summary }) => ({ id, title, summary })),
    current: summary(),
  });
}

/** POST /api/sandbox {"scenarioId": "...", "seed"?: number} — load (or reset) a scenario. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { scenarioId?: unknown; seed?: unknown };
  if (!isSandboxScenarioId(body.scenarioId)) {
    return NextResponse.json(
      {
        messageId: "UNKNOWN_SCENARIO",
        messageDescription: `Unknown scenario. Valid: ${SANDBOX_SCENARIOS.map((s) => s.id).join(", ")}`,
      },
      { status: 400 }
    );
  }
  const seed = typeof body.seed === "number" && Number.isFinite(body.seed) ? body.seed : undefined;
  loadSandboxScenario(body.scenarioId, seed);
  return NextResponse.json({ ok: true, current: summary() });
}
