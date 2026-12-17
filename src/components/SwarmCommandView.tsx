import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { AGENT_SPECS, ROLE_PROFILES } from '../core/blueprintData';
import type { SwarmExecutionResponse, UserRole } from '../core/types';

interface SwarmCommandViewProps {
  activeRole: UserRole;
  promptDraft: string;
  onChangePromptDraft: (val: string) => void;
  history: SwarmExecutionResponse[];
  onExecuteSwarm: (prompt: string) => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function SwarmCommandView({
  activeRole,
  promptDraft,
  onChangePromptDraft,
  history,
  onExecuteSwarm,
  loading,
  error,
}: SwarmCommandViewProps) {
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const roleProfile = ROLE_PROFILES[activeRole];
  const latest = history[0] ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!promptDraft.trim() || loading) return;
    await onExecuteSwarm(promptDraft.trim());
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 dark:border-slate-800 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Supervisor / Orchestrator Command
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Active IAM Caller: {roleProfile.actorName} · {roleProfile.clearanceSummary}
            </p>
          </div>
          <div className="font-mono text-xs text-slate-500 whitespace-nowrap dark:text-slate-400">
            Orchestrator: gemini-4-hydrogen · 8 Specialist Agents
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="swarm-prompt-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Natural-Language Request (multi-domain decomposition &amp; IAM enforcement)
            </label>
            <div className="mt-2 flex flex-col gap-3 sm:flex-row">
              <textarea
                id="swarm-prompt-input"
                rows={3}
                value={promptDraft}
                onChange={(e) => onChangePromptDraft(e.target.value)}
                placeholder="Ask the Supervisor Agent to route across Attendance, Exams, Timetable, Library, Placement, RAG Notes, or Admin Analytics..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-sky-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950"
              />
              <button
                type="submit"
                disabled={loading || !promptDraft.trim()}
                className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-sky-600 px-5 text-sm font-medium text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50 sm:self-end whitespace-nowrap"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Routing Swarm...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Execute Swarm</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Role-Suggested Multi-Agent Scenarios (click to load &amp; test IAM boundaries):
            </p>
            <div className="grid gap-2 md:grid-cols-3">
              {roleProfile.samplePrompts.map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onChangePromptDraft(sample)}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-left text-xs leading-relaxed text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50/50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-sky-700 dark:hover:bg-slate-800/70"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </form>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div>{error}</div>
          </div>
        )}
      </section>

      {latest ? (
        <section className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4 dark:border-slate-800">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Synthesized Portal Response
                </h3>
                <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {latest.executionId} · {latest.modelUsed ?? 'gemini-4-hydrogen'} · Role: {latest.role}
                </span>
              </div>
              <div className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {latest.synthesizedAnswer}
              </div>
            </div>

            {latest.triggeredNotifications.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-5 dark:border-amber-900/60 dark:bg-amber-950/30">
                <h3 className="font-display text-sm font-semibold text-amber-900 dark:text-amber-200">
                  Event-Driven Notifications Dispatched ({latest.triggeredNotifications.length})
                </h3>
                <div className="mt-3 divide-y divide-amber-200/70 dark:divide-amber-900/50">
                  {latest.triggeredNotifications.map((ntf) => (
                    <div key={ntf.id} className="py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-amber-950 dark:text-amber-100">
                        <span>{ntf.title}</span>
                        <span className="font-mono text-amber-800 dark:text-amber-300">
                          {ntf.channels.join(' / ')}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-amber-900 dark:text-amber-200/90">
                        {ntf.message}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Communication Bus &amp; Deterministic Tool Trace
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Routed agents:{' '}
                {latest.routedAgents.length > 0
                  ? latest.routedAgents.join(', ')
                  : 'Direct Supervisor reply'}
              </p>

              <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {latest.toolTraces.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                    No external specialist tools were invoked for this prompt.
                  </p>
                ) : (
                  latest.toolTraces.map((trace) => {
                    const spec = AGENT_SPECS.find((a) => a.id === trace.agentId);
                    const isExpanded = expandedTraceId === trace.id;
                    return (
                      <div key={trace.id} className="py-3.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                              <span>Supervisor</span>
                              <ArrowRight
                                className="h-3 w-3 text-slate-400"
                                aria-hidden="true"
                              />
                              <span>{spec?.shortName ?? trace.agentName}</span>
                            </div>
                            <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                              {trace.toolName} · {trace.durationMs}ms
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            {trace.iamStatus === 'Allowed' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Allowed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
                                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                                IAM Denied
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTraceId(isExpanded ? null : trace.id)
                          }
                          className="mt-2 text-xs font-medium text-sky-700 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300"
                        >
                          {isExpanded
                            ? 'Hide tool payload'
                            : 'Inspect deterministic JSON payload'}
                        </button>

                        {isExpanded && (
                          <pre className="mt-2 max-h-60 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
                            {JSON.stringify(
                              { input: trace.input, output: trace.output },
                              null,
                              2
                            )}
                          </pre>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Ready for Multi-Agent Orchestration
          </h3>
          <p className="mx-auto mt-1.5 max-w-xl text-sm text-slate-600 dark:text-slate-400">
            Select a role scenario above or enter a custom university request. The Supervisor Agent will parse intent, enforce IAM permissions, offload exact math to deterministic engines, and trace every handoff across the Communication Bus.
          </p>
        </section>
      )}

      {history.length > 1 && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent Swarm Executions
          </h3>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {history.slice(1, 5).map((item) => (
              <div
                key={item.executionId}
                className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {item.prompt}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Role: {item.role} · Agents: {item.routedAgents.join(', ') || 'Supervisor'}
                  </div>
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0 dark:text-slate-400">
                  {item.executionId}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
