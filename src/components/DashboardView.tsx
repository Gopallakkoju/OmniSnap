import { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  DollarSign,
  Download,
  Loader2,
  Play,
  Search,
  Trash2,
} from 'lucide-react';
import type { AssemblyLine, SnapRecord } from '../types/omnisnap';
import { ASSEMBLY_LINES, ASSEMBLY_LINE_ORDER } from '../lib/assemblyLines';
import {
  buildLedgerCsvContent,
  sumCapturedExpenses,
  triggerFileDownload,
} from '../lib/actionExecutors';

interface DashboardViewProps {
  records: SnapRecord[];
  isBatchRunning: boolean;
  batchProgressText: string | null;
  onRunAllPresets: () => void;
  onOpenRecordInWorkbench: (record: SnapRecord) => void;
  onDeleteRecord: (id: string) => void;
  onGoToWorkbench: () => void;
  onNotify: (message: string) => void;
}

export function DashboardView({
  records,
  isBatchRunning,
  batchProgressText,
  onRunAllPresets,
  onOpenRecordInWorkbench,
  onDeleteRecord,
  onGoToWorkbench,
  onNotify,
}: DashboardViewProps) {
  const [filterLine, setFilterLine] = useState<'ALL' | AssemblyLine>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const stats = useMemo(() => {
    const totalSnaps = records.length;
    const totalActions = records.reduce(
      (sum, rec) => sum + rec.result.actions.length,
      0
    );
    const totalFired = records.reduce(
      (sum, rec) => sum + rec.firedIndexes.length,
      0
    );
    const avgLatencyMs =
      totalSnaps > 0
        ? Math.round(
            records.reduce((sum, rec) => sum + rec.latencyMs, 0) / totalSnaps
          )
        : 0;
    const expenseVolume = sumCapturedExpenses(records);

    const byLine: Record<AssemblyLine, number> = {
      FINANCE_EXPENSE: 0,
      COMMS_FOLLOWUP: 0,
      PROJECT_MILESTONE: 0,
      CONTACT_NETWORKING: 0,
    };
    for (const rec of records) {
      byLine[rec.result.assembly_line] =
        (byLine[rec.result.assembly_line] || 0) + 1;
    }

    return {
      totalSnaps,
      totalActions,
      totalFired,
      avgLatencyMs,
      expenseVolume,
      byLine,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (filterLine !== 'ALL' && rec.result.assembly_line !== filterLine) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        rec.result.summary_title,
        rec.result.detected_type,
        rec.result.assigned_role,
        rec.metadata.fileName,
        ...rec.result.extracted_items,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, filterLine, searchQuery]);

  const handleExportLedger = () => {
    if (filteredRecords.length === 0) return;
    const csv = buildLedgerCsvContent(filteredRecords);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerFileDownload(
      csv,
      `omnisnap-dashboard-ledger-${stamp}.csv`,
      'text/csv;charset=utf-8;'
    );
    onNotify(`Exported ${filteredRecords.length} runs to CSV`);
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#F4F4F6]">
            Operations Dashboard
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Live assembly-line throughput, latency, and executed task payloads
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isBatchRunning}
            onClick={onRunAllPresets}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#6366F1] rounded-lg hover:bg-[#5558E6] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            {isBatchRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{batchProgressText || 'Running Demo Batch...'}</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Run All 4 Presets</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={filteredRecords.length === 0}
            onClick={handleExportLedger}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#F4F4F6] bg-[#111115] border border-[#27272A] rounded-lg hover:border-[#3F3F46] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Export Ledger CSV</span>
          </button>
        </div>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Visuals Inspected</span>
            <Activity className="w-4 h-4 text-[#6366F1]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#F4F4F6]">
            {stats.totalSnaps}
          </div>
          <div className="text-[11px] text-[#A1A1AA]">
            Across {Object.values(stats.byLine).filter((c) => c > 0).length} of 4 assembly lines
          </div>
        </div>

        <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Payloads Executed</span>
            <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#F4F4F6]">
            {stats.totalFired}
            <span className="text-sm font-normal text-[#A1A1AA]">
              {' '}
              / {stats.totalActions}
            </span>
          </div>
          <div className="text-[11px] text-[#A1A1AA]">
            Ready-to-fire cards forged
          </div>
        </div>

        <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Avg Pipeline Latency</span>
            <Clock className="w-4 h-4 text-[#F59E0B]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#F4F4F6]">
            {stats.avgLatencyMs > 0
              ? `${(stats.avgLatencyMs / 1000).toFixed(2)}s`
              : '—'}
          </div>
          <div className="text-[11px] text-[#A1A1AA]">
            End-to-end Gemini Vision routing
          </div>
        </div>

        <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Expense Volume</span>
            <DollarSign className="w-4 h-4 text-[#10B981]" />
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#10B981]">
            ${stats.expenseVolume.toFixed(2)}
          </div>
          <div className="text-[11px] text-[#A1A1AA]">
            Captured from Finance receipts
          </div>
        </div>
      </div>

      {/* Assembly-Line Distribution */}
      <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F4F4F6]">
            Assembly-Line Distribution
          </h2>
          <span className="text-xs font-mono tabular-nums text-[#A1A1AA]">
            {stats.totalSnaps} total runs
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {ASSEMBLY_LINE_ORDER.map((lineId) => {
            const meta = ASSEMBLY_LINES[lineId];
            const count = stats.byLine[lineId];
            const pct =
              stats.totalSnaps > 0
                ? Math.round((count / stats.totalSnaps) * 100)
                : 0;

            return (
              <div
                key={lineId}
                className="rounded-xl border border-[#27272A] bg-[#09090B]/70 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium ${meta.badgeClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                    {meta.id}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[#F4F4F6]">
                    {count} ({pct}%)
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-[#18181D] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: meta.accentHex,
                    }}
                  />
                </div>

                <div className="text-[11px] text-[#A1A1AA] truncate">
                  {meta.generatedPayloads}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Ledger Table or Empty State */}
      {records.length === 0 ? (
        <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-10 text-center space-y-4">
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm font-semibold text-[#F4F4F6]">
              No inspected snaps in this session yet
            </h3>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              Click &ldquo;Run All 4 Presets&rdquo; above to benchmark all four assembly lines live, or upload your own visual in the Factory Workbench.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={isBatchRunning}
              onClick={onRunAllPresets}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#6366F1] rounded-lg hover:bg-[#5558E6] disabled:opacity-60 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run All 4 Presets</span>
            </button>
            <button
              type="button"
              onClick={onGoToWorkbench}
              className="px-4 py-2 text-xs font-medium text-[#F4F4F6] bg-[#18181D] border border-[#27272A] rounded-lg hover:border-[#3F3F46] cursor-pointer"
            >
              Open Workbench
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-[14px] border border-[#27272A] bg-[#111115] overflow-hidden">
          <div className="p-4 border-b border-[#27272A] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#09090B] border border-[#27272A] rounded-lg overflow-x-auto">
              <button
                type="button"
                onClick={() => setFilterLine('ALL')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  filterLine === 'ALL'
                    ? 'bg-[#6366F1] text-white'
                    : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                }`}
              >
                All ({records.length})
              </button>
              {ASSEMBLY_LINE_ORDER.map((lineId) => (
                <button
                  key={lineId}
                  type="button"
                  onClick={() => setFilterLine(lineId)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    filterLine === lineId
                      ? 'bg-[#6366F1] text-white'
                      : 'text-[#A1A1AA] hover:text-[#F4F4F6]'
                  }`}
                >
                  {ASSEMBLY_LINES[lineId].shortLabel} ({stats.byLine[lineId]})
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, role, facts..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#09090B] border border-[#27272A] rounded-lg text-[#F4F4F6] placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none w-56"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#27272A] bg-[#09090B]/60 text-[11px] font-semibold text-[#A1A1AA]">
                  <th className="py-2.5 px-4">Summary Title</th>
                  <th className="py-2.5 px-4">Assembly Line</th>
                  <th className="py-2.5 px-4">Role</th>
                  <th className="py-2.5 px-4 text-right">Latency</th>
                  <th className="py-2.5 px-4 text-right">Executed</th>
                  <th className="py-2.5 px-4 text-right">Time</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A] text-xs">
                {filteredRecords.map((rec) => {
                  const meta = ASSEMBLY_LINES[rec.result.assembly_line];
                  const formattedTime = new Date(
                    rec.createdAt
                  ).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <tr
                      key={rec.id}
                      className="h-11 hover:bg-[#18181D]/60 transition-colors"
                    >
                      <td className="px-4 font-medium text-[#F4F4F6]">
                        <button
                          type="button"
                          onClick={() => onOpenRecordInWorkbench(rec)}
                          className="text-left hover:text-[#6366F1] transition-colors cursor-pointer"
                        >
                          {rec.result.summary_title}
                        </button>
                      </td>
                      <td className="px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium ${meta.badgeClass}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`}
                          />
                          {rec.result.assembly_line}
                        </span>
                      </td>
                      <td className="px-4 text-[#A1A1AA]">
                        {rec.result.assigned_role}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-[#A1A1AA]">
                        {(rec.latencyMs / 1000).toFixed(2)}s
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-[#10B981]">
                        {rec.firedIndexes.length}/{rec.result.actions.length}
                      </td>
                      <td className="px-4 text-right font-mono tabular-nums text-[#A1A1AA] whitespace-nowrap">
                        {formattedTime}
                      </td>
                      <td className="px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenRecordInWorkbench(rec)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#6366F1] hover:text-[#818CF8] cursor-pointer"
                          >
                            <span>Inspect</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteRecord(rec.id)}
                            aria-label={`Delete ${rec.result.summary_title}`}
                            className="p-1 text-[#A1A1AA] hover:text-red-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredRecords.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-xs text-[#A1A1AA]"
                    >
                      No snaps match your current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
