import { useState } from 'react';
import { Check, Copy, Play } from 'lucide-react';
import { AGENT_SPECS, ARCHITECTURE_LAYERS } from '../core/blueprintData';
import type { AgentId } from '../core/types';

interface BlueprintArchitectureViewProps {
  onTestAgentInSwarm: (agentId: AgentId) => void;
}

export function BlueprintArchitectureView({
  onTestAgentInSwarm,
}: BlueprintArchitectureViewProps) {
  const [selectedAgentId, setSelectedAgentId] = useState<AgentId>('supervisor');
  const [copied, setCopied] = useState(false);

  const selectedAgent =
    AGENT_SPECS.find((a) => a.id === selectedAgentId) ?? AGENT_SPECS[0];

  async function handleCopyPrompt() {
    try {
      await navigator.clipboard.writeText(selectedAgent.systemPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored silently
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 pb-4 dark:border-slate-800">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            4-Layer Autonomous Multi-Agent Blueprint
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Centralized Supervisor pattern delegating tasks across 8 domain-specific AI agents over a Shared Cognitive Bus and IAM-scoped Data Layer.
          </p>
        </div>

        <div className="mt-5 space-y-3">
          {ARCHITECTURE_LAYERS.map((layer) => (
            <div
              key={layer.id}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950"
            >
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <div>
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {layer.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {layer.subtitle}
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  Layer 0{layer.id}
                </span>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                {layer.responsibility}
              </p>

              {layer.id === 2 ? (
                <div className="mt-3 space-y-2.5">
                  {(() => {
                    const supervisor = AGENT_SPECS[0];
                    const supActive = supervisor.id === selectedAgentId;
                    return (
                      <button
                        type="button"
                        onClick={() => setSelectedAgentId(supervisor.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                          supActive
                            ? 'border-sky-600 bg-sky-600 text-white'
                            : 'border-slate-200 bg-white text-slate-800 hover:border-sky-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-600'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold">{supervisor.name}</div>
                          <div
                            className={`text-[11px] ${
                              supActive
                                ? 'text-sky-100'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Centralized multi-agent coordinator · Intent parser · IAM router
                          </div>
                        </div>
                        <span
                          className={`font-mono text-xs shrink-0 ${
                            supActive
                              ? 'text-sky-100'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {supervisor.code}
                        </span>
                      </button>
                    );
                  })()}
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {AGENT_SPECS.slice(1).map((agent) => {
                      const active = agent.id === selectedAgentId;
                      return (
                        <button
                          key={agent.id}
                          type="button"
                          onClick={() => setSelectedAgentId(agent.id)}
                          className={`rounded-lg border p-2.5 text-left transition-colors ${
                            active
                              ? 'border-sky-600 bg-sky-600 text-white'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-sky-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-sky-600'
                          }`}
                        >
                          <div
                            className={`font-mono text-[11px] ${
                              active
                                ? 'text-sky-100'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {agent.code}
                          </div>
                          <div className="mt-0.5 text-xs font-semibold leading-snug">
                            {agent.shortName}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div
                  className={`mt-3 grid gap-2 sm:grid-cols-2 ${
                    layer.components.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
                  }`}
                >
                  {layer.components.map((comp) => (
                    <div
                      key={comp}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {comp}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Agent Roster &amp; IAM Scope
          </h3>
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {AGENT_SPECS.map((agent) => {
              const active = agent.id === selectedAgentId;
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => setSelectedAgentId(agent.id)}
                  className={`flex w-full items-center justify-between gap-2 py-2.5 text-left transition-colors ${
                    active
                      ? 'font-semibold text-sky-700 dark:text-sky-400'
                      : 'text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="truncate text-xs">{agent.name}</span>
                  <span className="font-mono text-[11px] text-slate-400 shrink-0 dark:text-slate-500">
                    {agent.code}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <div className="font-mono text-xs text-sky-700 dark:text-sky-400">
                {selectedAgent.code}
              </div>
              <h3 className="mt-0.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {selectedAgent.name}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Allowed Entry Portals: {selectedAgent.allowedRoles.join(', ')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPrompt}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copied ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy Prompt</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onTestAgentInSwarm(selectedAgent.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Test in Swarm</span>
              </button>
            </div>
          </div>

          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Core Capabilities
              </h4>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                {selectedAgent.capabilities.map((cap) => (
                  <li key={cap}>· {cap}</li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Assigned Deterministic Tools
              </h4>
              <ul className="mt-2 space-y-1.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                {selectedAgent.tools.map((tool) => (
                  <li key={tool}>· {tool}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Production System Prompt Specification
            </h4>
            <pre className="mt-2 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {selectedAgent.systemPrompt}
            </pre>
          </div>
        </div>
      </section>
    </div>
  );
}
