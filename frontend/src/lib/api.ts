import type {
  AccuseRequest,
  AccuseResponse,
  AskResponse,
  CaseSessionView,
  ConfrontResponse,
  ConfrontVerdictEvent,
  PublicCaseView,
  RecentCaseSummary,
  TacticalProbesResponse,
} from "../types/api";

async function parseError(resp: Response): Promise<string> {
  try {
    const data = (await resp.json()) as { detail?: string };
    return data.detail || `Request failed (${resp.status})`;
  } catch {
    return `Request failed (${resp.status})`;
  }
}

export async function listRecentCases(): Promise<RecentCaseSummary[]> {
  const resp = await fetch("/cases");
  if (!resp.ok) return [];
  return (await resp.json()) as RecentCaseSummary[];
}

export async function createCase(payload: {
  detective_name?: string | null;
  theme?: string | null;
}): Promise<PublicCaseView> {
  const resp = await fetch("/cases", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp));
  }
  return (await resp.json()) as PublicCaseView;
}

export async function createTutorialCase(payload?: {
  detective_name?: string | null;
}): Promise<PublicCaseView> {
  const resp = await fetch("/cases/tutorial", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {}),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp));
  }
  return (await resp.json()) as PublicCaseView;
}

export async function getCaseSession(caseId: string): Promise<CaseSessionView> {
  const resp = await fetch(`/cases/${caseId}`);
  if (!resp.ok) {
    throw new Error(await parseError(resp));
  }
  return (await resp.json()) as CaseSessionView;
}

export async function getSuspectProbes(
  caseId: string,
  suspectId: string
): Promise<TacticalProbesResponse> {
  const resp = await fetch(`/cases/${caseId}/suspects/${suspectId}/probes`);
  if (!resp.ok) {
    throw new Error(await parseError(resp));
  }
  return (await resp.json()) as TacticalProbesResponse;
}

export async function submitAccusation(
  caseId: string,
  payload: AccuseRequest
): Promise<AccuseResponse> {
  const resp = await fetch(`/cases/${caseId}/accuse`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp));
  }
  return (await resp.json()) as AccuseResponse;
}

export interface StreamHandlers<TComplete> {
  onVerdict?: (verdict: ConfrontVerdictEvent) => void;
  onDelta?: (chunk: string) => void;
  onComplete: (result: TComplete) => void;
  onProbes?: (probes: TacticalProbesResponse) => void;
}

async function streamPost<TComplete>(
  url: string,
  body: unknown,
  handlers: StreamHandlers<TComplete>
): Promise<void> {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    throw new Error(await parseError(resp));
  }
  if (!resp.body) {
    throw new Error("Browser does not support streaming response body.");
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let gotComplete = false;

  const dispatchFrame = (rawFrame: string) => {
    const lines = rawFrame.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (!dataLines.length) return;
    const payloadStr = dataLines.join("\n");
    const parsed = JSON.parse(payloadStr) as Record<string, unknown>;

    if (eventName === "verdict" && handlers.onVerdict) {
      handlers.onVerdict(parsed as unknown as ConfrontVerdictEvent);
    } else if (eventName === "delta" && handlers.onDelta) {
      handlers.onDelta(String(parsed.text || ""));
    } else if (eventName === "complete") {
      gotComplete = true;
      handlers.onComplete(parsed as unknown as TComplete);
    } else if (eventName === "probes" && handlers.onProbes) {
      handlers.onProbes(parsed as unknown as TacticalProbesResponse);
    } else if (eventName === "error") {
      throw new Error(String(parsed.detail || "Streaming request failed."));
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() || "";
      for (const part of parts) {
        if (part.trim()) dispatchFrame(part);
      }
    }
    if (done) break;
  }

  if (buffer.trim()) {
    dispatchFrame(buffer);
  }
  if (!gotComplete) {
    throw new Error("Stream ended before completion.");
  }
}

export function streamAskSuspect(
  caseId: string,
  suspectId: string,
  question: string,
  handlers: StreamHandlers<AskResponse>
): Promise<void> {
  return streamPost<AskResponse>(
    `/cases/${caseId}/suspects/${suspectId}/ask/stream`,
    { question },
    handlers
  );
}

export function streamConfrontSuspect(
  caseId: string,
  suspectId: string,
  pinnedQuote: string,
  evidenceId: string,
  handlers: StreamHandlers<ConfrontResponse>
): Promise<void> {
  return streamPost<ConfrontResponse>(
    `/cases/${caseId}/suspects/${suspectId}/confront/stream`,
    { pinned_quote: pinnedQuote, evidence_id: evidenceId },
    handlers
  );
}
