import React, {useMemo, useState} from 'react';
import {CreditCard, Eye, Search, Trash2} from 'lucide-react';
import {useAppState} from '../stores/AppStateContext';

export const SessionHistoryPage: React.FC = () => {
  const {
    sessionHistory,
    sessionRecords,
    setActiveRecord,
    setRoute,
    clearSession,
  } = useAppState();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'extracted' | 'verified' | 'card-generated'>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sessionHistory.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.sourceFileName.toLowerCase().includes(q) ||
        item.farmerNamePreview.toLowerCase().includes(q) ||
        item.enrollmentNumber.toLowerCase().includes(q) ||
        item.farmerId.toLowerCase().includes(q)
      );
    });
  }, [sessionHistory, query, statusFilter]);

  const handleOpen = (recordId: string, target: 'review' | 'card-preview') => {
    const rec = sessionRecords[recordId];
    if (!rec) return;
    setActiveRecord(rec);
    setRoute(target);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Session History
          </h1>
          <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
            Active farmer records are kept strictly in browser memory for this session and are never
            written to disk or cloud databases.
          </p>
        </div>

        {sessionHistory.length > 0 && (
          <button
            type="button"
            onClick={() => void clearSession()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-stone-900 dark:text-red-300 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Current Session</span>
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-stone-400"
            aria-hidden="true"
          />
          <input
            type="search"
            aria-label="Filter session records"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search filename, name, or enrollment no..."
            className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <div className="inline-flex rounded-lg bg-stone-100 dark:bg-stone-800 p-0.5 self-start">
          {(
            [
              ['all', 'All'],
              ['extracted', 'Awaiting Review'],
              ['verified', 'Verified'],
              ['card-generated', 'Exported'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                statusFilter === val
                  ? 'bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center">
          <p className="text-sm font-medium text-stone-700 dark:text-stone-300">
            {sessionHistory.length === 0
              ? 'No session records in memory.'
              : 'No session records match your current filter.'}
          </p>
          <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
            {sessionHistory.length === 0
              ? 'Process an AgriStack PDF or enter a farmer record to see it listed here until you reload or clear the session.'
              : 'Try clearing your search text or selecting All statuses.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 text-stone-500 dark:text-stone-400">
              <tr>
                <th className="px-4 py-3">Time</th>
                <th className="px-4 py-3">Source File</th>
                <th className="px-4 py-3">Farmer Name</th>
                <th className="px-4 py-3">Enrollment / Farmer ID</th>
                <th className="px-4 py-3 text-right">Land Rows</th>
                <th className="px-4 py-3 text-right">Exports</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Open</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
              {filtered.map((item) => (
                <tr key={item.id} className="hover:bg-stone-50/70 dark:hover:bg-stone-800/40">
                  <td className="px-4 py-3 font-mono tabular-nums text-stone-500">
                    {new Date(item.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td className="px-4 py-3 font-medium text-stone-900 dark:text-stone-100">
                    <div className="truncate max-w-[180px]">{item.sourceFileName}</div>
                    <div className="font-mono text-[11px] text-stone-500">
                      {item.pageCount} pg
                    </div>
                  </td>
                  <td className="px-4 py-3 text-stone-800 dark:text-stone-200">
                    {item.farmerNamePreview}
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-stone-600 dark:text-stone-400">
                    <div>ENR: {item.enrollmentNumber || '—'}</div>
                    <div>FID: {item.farmerId || 'Not present'}</div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {item.landRecordCount}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {item.cardsGeneratedCount}
                  </td>
                  <td className="px-4 py-3 text-stone-700 dark:text-stone-300">
                    {item.status === 'card-generated'
                      ? 'Card generated'
                      : item.status === 'verified'
                        ? 'Verified'
                        : 'Awaiting review'}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => handleOpen(item.recordId, 'review')}
                      className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline dark:text-emerald-400"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Review</span>
                    </button>
                    {item.status !== 'extracted' && (
                      <button
                        type="button"
                        onClick={() => handleOpen(item.recordId, 'card-preview')}
                        className="inline-flex items-center gap-1 font-medium text-stone-700 hover:underline dark:text-stone-300"
                      >
                        <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Card</span>
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
