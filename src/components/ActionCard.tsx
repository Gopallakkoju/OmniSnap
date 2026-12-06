import {
  Calendar,
  Check,
  Copy,
  FileSpreadsheet,
  Mail,
} from 'lucide-react';
import type { ActionType, OmniSnapAction, OmniSnapResult } from '../types/omnisnap';
import {
  buildActionCsvContent,
  buildFormattedTasksText,
  buildIcsContent,
  buildMailtoHref,
  slugifyFilename,
  triggerFileDownload,
} from '../lib/actionExecutors';

interface ActionCardProps {
  action: OmniSnapAction;
  index: number;
  result: OmniSnapResult;
  isFired: boolean;
  onUpdateAction: (index: number, updated: OmniSnapAction) => void;
  onActionExecuted: (index: number, toastText: string) => void;
}

const ACTION_TYPE_CONFIG: Record<
  ActionType,
  {
    typeLabel: string;
    buttonText: string;
  }
> = {
  EMAIL_DRAFT: {
    typeLabel: 'Email Draft',
    buttonText: 'Send Draft Email',
  },
  CALENDAR_EVENT: {
    typeLabel: 'Calendar Invite (.ics)',
    buttonText: 'Add to Google Calendar',
  },
  CSV_EXPORT: {
    typeLabel: 'Structured CSV Export',
    buttonText: 'Export to CSV',
  },
  NOTION_TASK: {
    typeLabel: 'Formatted Task Checklist',
    buttonText: 'Copy Tasks',
  },
};

function ActionTypeIcon({ type }: { type: ActionType }) {
  switch (type) {
    case 'EMAIL_DRAFT':
      return <Mail className="w-4 h-4 text-[#6366F1] shrink-0" />;
    case 'CALENDAR_EVENT':
      return <Calendar className="w-4 h-4 text-[#F59E0B] shrink-0" />;
    case 'CSV_EXPORT':
      return <FileSpreadsheet className="w-4 h-4 text-[#10B981] shrink-0" />;
    case 'NOTION_TASK':
      return <Copy className="w-4 h-4 text-[#6366F1] shrink-0" />;
  }
}

export function ActionCard({
  action,
  index,
  result,
  isFired,
  onUpdateAction,
  onActionExecuted,
}: ActionCardProps) {
  const cfg = ACTION_TYPE_CONFIG[action.action_type];

  const handleFieldChange = (field: keyof OmniSnapAction, value: string) => {
    onUpdateAction(index, {
      ...action,
      [field]: value,
    });
  };

  const handleExecuteButton = async () => {
    const slug = slugifyFilename(action.title_or_subject || result.summary_title);

    if (action.action_type === 'CSV_EXPORT') {
      const csv = buildActionCsvContent(result, action);
      triggerFileDownload(csv, `${slug}.csv`, 'text/csv;charset=utf-8;');
      onActionExecuted(index, `Exported ${slug}.csv`);
      return;
    }

    if (action.action_type === 'CALENDAR_EVENT') {
      const ics = buildIcsContent(action, result.summary_title);
      triggerFileDownload(ics, `${slug}.ics`, 'text/calendar;charset=utf-8;');
      onActionExecuted(index, `Downloaded ${slug}.ics calendar invite`);
      return;
    }

    if (action.action_type === 'NOTION_TASK') {
      const text = buildFormattedTasksText(result, action);
      try {
        await navigator.clipboard.writeText(text);
        onActionExecuted(index, 'Formatted tasks copied to clipboard');
      } catch {
        onActionExecuted(index, 'Unable to access clipboard in this browser');
      }
    }
  };

  return (
    <div className="rounded-[14px] border border-[#27272A] bg-[#111115] p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
            <ActionTypeIcon type={action.action_type} />
            <span className="font-medium text-[#F4F4F6]">{cfg.typeLabel}</span>
            {isFired && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[#10B981] font-medium">
                  <Check className="w-3.5 h-3.5" />
                  Ready / Fired
                </span>
              </>
            )}
          </div>

          <input
            type="text"
            value={action.title_or_subject}
            onChange={(e) => handleFieldChange('title_or_subject', e.target.value)}
            aria-label="Task or subject title"
            className="w-full text-sm font-semibold text-[#F4F4F6] bg-transparent border border-transparent hover:border-[#27272A] focus:border-[#6366F1] focus:bg-[#09090B] rounded-lg px-2 py-1 -mx-2 focus:outline-none transition-colors"
          />
        </div>

        <div className="shrink-0">
          {action.action_type === 'EMAIL_DRAFT' ? (
            <a
              href={buildMailtoHref(action)}
              onClick={() =>
                onActionExecuted(index, 'Opened pre-filled email draft')
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#09090B] bg-[#10B981] rounded-lg hover:bg-[#34D399] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>{cfg.buttonText}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => void handleExecuteButton()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#09090B] bg-[#10B981] rounded-lg hover:bg-[#34D399] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
            >
              {action.action_type === 'CALENDAR_EVENT' && (
                <Calendar className="w-3.5 h-3.5" />
              )}
              {action.action_type === 'CSV_EXPORT' && (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              {action.action_type === 'NOTION_TASK' && (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{cfg.buttonText}</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-medium text-[#A1A1AA] mb-1">
            Recipient / Vendor
          </label>
          <input
            type="text"
            value={action.recipient_or_vendor ?? ''}
            placeholder="TBD"
            onChange={(e) =>
              handleFieldChange('recipient_or_vendor', e.target.value)
            }
            className="w-full text-xs text-[#F4F4F6] bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none transition-colors"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#A1A1AA] mb-1">
            Date / Deadline
          </label>
          <input
            type="text"
            value={action.date_or_deadline ?? ''}
            placeholder="TBD"
            onChange={(e) => handleFieldChange('date_or_deadline', e.target.value)}
            className="w-full text-xs font-mono tabular-nums text-[#F4F4F6] bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none transition-colors"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#A1A1AA] mb-1">
            Amount / Tax / Priority
          </label>
          <input
            type="text"
            value={action.amount ?? ''}
            placeholder="—"
            onChange={(e) => handleFieldChange('amount', e.target.value)}
            className="w-full text-xs font-mono tabular-nums text-[#10B981] bg-[#09090B] border border-[#27272A] rounded-lg px-2.5 py-1.5 placeholder:text-[#52525B] focus:border-[#6366F1] focus:outline-none transition-colors"
          />
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-medium text-[#A1A1AA] mb-1">
          Editable Draft / Details
        </label>
        <textarea
          rows={3}
          value={action.details_or_body}
          onChange={(e) => handleFieldChange('details_or_body', e.target.value)}
          className="w-full text-xs leading-relaxed text-[#F4F4F6] bg-[#09090B] border border-[#27272A] rounded-lg px-3 py-2 focus:border-[#6366F1] focus:outline-none transition-colors resize-y"
        />
      </div>
    </div>
  );
}
