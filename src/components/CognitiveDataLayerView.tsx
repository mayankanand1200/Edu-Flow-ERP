import { useState } from 'react';
import { Bell, Database, Search, Shield } from 'lucide-react';
import { queryRagKnowledgeBase } from '../core/engines';
import type { InstitutionalSnapshot, UserRole } from '../core/types';

interface CognitiveDataLayerViewProps {
  activeRole: UserRole;
  data: InstitutionalSnapshot;
}

export function CognitiveDataLayerView({
  activeRole,
  data,
}: CognitiveDataLayerViewProps) {
  const [vectorQuery, setVectorQuery] = useState('');
  const scopedDocs = queryRagKnowledgeBase(vectorQuery, data.ragDocuments, activeRole);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Bell
                className="h-4 w-4 text-slate-600 dark:text-slate-400"
                aria-hidden="true"
              />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Event-Driven Notification Engine
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0 dark:text-slate-400">
              {data.notifications.length} Events
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Centralized Tool &amp; API Gateway dispatch across SMS, Email, and Push channels.
          </p>
          <div className="mt-4 max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {data.notifications.map((ntf) => (
              <div key={ntf.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {ntf.title}
                  </span>
                  <span
                    className={`font-medium whitespace-nowrap shrink-0 ${
                      ntf.severity === 'critical'
                        ? 'text-red-700 dark:text-red-400'
                        : ntf.severity === 'warning'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-sky-700 dark:text-sky-400'
                    }`}
                  >
                    {ntf.channels.join(' / ')}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {ntf.message}
                </p>
                <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums dark:text-slate-500">
                  {ntf.sourceAgent} · {ntf.recipientId} ·{' '}
                  {ntf.timestamp.slice(0, 19).replace('T', ' ')}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Database
                className="h-4 w-4 text-slate-600 dark:text-slate-400"
                aria-hidden="true"
              />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Vector DB &amp; Role-Scoped RAG Store
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0 dark:text-slate-400">
              Scope: {activeRole}
            </span>
          </div>
          <div className="mt-4">
            <label htmlFor="vector-rag-input" className="sr-only">
              Filter Vector DB documents
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                id="vector-rag-input"
                type="text"
                value={vectorQuery}
                onChange={(e) => setVectorQuery(e.target.value)}
                placeholder="Query indexed syllabi, research, or policies..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-950"
              />
            </div>
          </div>
          <div className="mt-4 max-h-72 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {scopedDocs.map((doc) => (
              <div key={doc.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {doc.title}
                  </span>
                  <span className="font-mono text-slate-500 whitespace-nowrap shrink-0 dark:text-slate-400">
                    {doc.docType}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {doc.content}
                </p>
                <div className="mt-1 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  Roles: {doc.allowedRoles.join(', ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Shield
              className="h-4 w-4 text-slate-600 dark:text-slate-400"
              aria-hidden="true"
            />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Secure Auth &amp; IAM Audit Trail
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {data.auditLogs.length} Logged Events
          </span>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-3">Timestamp</th>
                <th className="py-2 px-3">Role / Actor</th>
                <th className="py-2 px-3">Agent</th>
                <th className="py-2 px-3">Action</th>
                <th className="py-2 px-3">Outcome</th>
                <th className="py-2 pl-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.auditLogs.map((log) => (
                <tr key={log.id} className="h-10">
                  <td className="py-2 pr-3 font-mono text-slate-500 tabular-nums whitespace-nowrap dark:text-slate-400">
                    {log.timestamp.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-800 whitespace-nowrap dark:text-slate-200">
                    {log.actorRole} · {log.actorId}
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-700 whitespace-nowrap dark:text-slate-300">
                    {log.agentId}
                  </td>
                  <td className="py-2 px-3 font-mono text-slate-800 whitespace-nowrap dark:text-slate-200">
                    {log.action}
                  </td>
                  <td className="py-2 px-3 font-medium whitespace-nowrap">
                    {log.outcome === 'Allowed' ? (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Allowed
                      </span>
                    ) : (
                      <span className="text-red-700 dark:text-red-400">Denied</span>
                    )}
                  </td>
                  <td className="py-2 pl-3 text-slate-600 dark:text-slate-400">
                    {log.details}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
