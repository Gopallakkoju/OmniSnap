import type {
  ImageMetadata,
  OmniSnapAction,
  OmniSnapResult,
  SnapRecord,
} from '../types/omnisnap';

function escapeCsvCell(value: string | undefined): string {
  const safe = (value ?? '').replace(/\r?\n/g, ' ').trim();
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildActionCsvContent(
  result: OmniSnapResult,
  action: OmniSnapAction
): string {
  const headers = [
    'Assembly Line',
    'Detected Type',
    'Summary Title',
    'Assigned Role',
    'Action Type',
    'Title or Subject',
    'Recipient or Vendor',
    'Date or Deadline',
    'Amount',
    'Details',
    'Extracted Items',
  ];

  const row = [
    result.assembly_line,
    result.detected_type,
    result.summary_title,
    result.assigned_role,
    action.action_type,
    action.title_or_subject,
    action.recipient_or_vendor ?? '',
    action.date_or_deadline ?? '',
    action.amount ?? '',
    action.details_or_body,
    result.extracted_items.join(' | '),
  ];

  return [
    headers.map(escapeCsvCell).join(','),
    row.map(escapeCsvCell).join(','),
  ].join('\n');
}

export function buildLedgerCsvContent(records: SnapRecord[]): string {
  const headers = [
    'Timestamp',
    'File Name',
    'Assembly Line',
    'Detected Type',
    'Summary Title',
    'Assigned Role',
    'Latency (ms)',
    'Actions Executed',
    'Total Actions',
    'Extracted Facts',
  ];

  const rows = records.map((rec) =>
    [
      rec.createdAt,
      rec.metadata.fileName,
      rec.result.assembly_line,
      rec.result.detected_type,
      rec.result.summary_title,
      rec.result.assigned_role,
      String(rec.latencyMs),
      String(rec.firedIndexes.length),
      String(rec.result.actions.length),
      rec.result.extracted_items.join(' | '),
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function sumCapturedExpenses(records: SnapRecord[]): number {
  let total = 0;
  for (const rec of records) {
    if (rec.result.assembly_line !== 'FINANCE_EXPENSE') continue;
    let foundAmount = false;
    for (const action of rec.result.actions) {
      if (action.amount) {
        const match = action.amount.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
        if (match) {
          total += Number(match[1]);
          foundAmount = true;
          break;
        }
      }
    }
    if (!foundAmount) {
      for (const item of rec.result.extracted_items) {
        if (/total/i.test(item)) {
          const match = item.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
          if (match) {
            total += Number(match[1]);
            break;
          }
        }
      }
    }
  }
  return total;
}

export function buildHackathonMarkdown(records: SnapRecord[]): string {
  const totalRuns = records.length;
  const totalActions = records.reduce(
    (sum, rec) => sum + rec.result.actions.length,
    0
  );
  const avgLatency =
    totalRuns > 0
      ? Math.round(
          records.reduce((sum, rec) => sum + rec.latencyMs, 0) / totalRuns
        )
      : 0;

  const lines = [
    '# OmniSnap — Universal Work-to-Task Factory',
    '',
    '## Project Overview',
    'OmniSnap eliminates manual data re-entry by transforming any unstructured workplace image—receipts, chat screenshots, whiteboards, or business cards—into classified, editable, ready-to-fire task payloads in seconds.',
    '',
    '## Architecture & Routing Pipeline',
    '1. **Visual Ingestion**: Drag-and-drop upload, clipboard paste (`Ctrl+V`/`Cmd+V`), and live device camera capture with client-side resolution normalization.',
    '2. **Gemini Multimodal Classification**: Server-side `@google/genai` (`gemini-4-hydrogen`) enforces a strict structured JSON schema across 4 assembly lines.',
    '3. **Intent Routing Rules**:',
    '   - `FINANCE_EXPENSE` (Receipts & Invoices): Extracts vendor, date, tax, total & currency -> `CSV_EXPORT` + Expense Approval `EMAIL_DRAFT`.',
    '   - `COMMS_FOLLOWUP` (Emails & Chats): Extracts commitments, people & deadlines -> `CALENDAR_EVENT` (`.ics`) + Reply `EMAIL_DRAFT`.',
    '   - `PROJECT_MILESTONE` (Whiteboards & Notes): Breaks notes into prioritized tasks -> `NOTION_TASK` checklist + `CSV_EXPORT`.',
    '   - `CONTACT_NETWORKING` (Business Cards): Extracts name, role, company, email & phone -> Intro `EMAIL_DRAFT` + Coffee Chat `CALENDAR_EVENT`.',
    '4. **One-Click Execution**: Pre-filled `mailto:` drafts, RFC-5545 `.ics` calendar invites, RFC-4180 `.csv` downloads, and clipboard task checklists.',
    '',
    '## Observed Live Session Telemetry',
    `- **Visuals Processed**: ${totalRuns}`,
    `- **Action Cards Forged**: ${totalActions}`,
    `- **Average Pipeline Latency**: ${avgLatency > 0 ? `${(avgLatency / 1000).toFixed(2)}s` : 'Run a preset to measure'}`,
  ];

  if (records.length > 0) {
    lines.push('', '## Verified Demo Runs');
    for (const rec of records.slice(0, 10)) {
      lines.push(
        `- **${rec.result.summary_title}** (\`${rec.result.assembly_line}\` · ${rec.result.detected_type} · ${rec.latencyMs}ms) — ${rec.result.actions.length} payloads forged`
      );
    }
  }

  return lines.join('\n');
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slugifyFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'omnisnap-export'
  );
}

function parseBestEffortEventDate(dateStr?: string): Date {
  if (dateStr && dateStr.trim().toUpperCase() !== 'TBD') {
    const direct = new Date(dateStr);
    if (!Number.isNaN(direct.getTime())) {
      if (direct.getHours() === 0 && direct.getMinutes() === 0) {
        direct.setHours(9, 0, 0, 0);
      }
      return direct;
    }

    const monthDayMatch = dateStr.match(
      /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})/i
    );
    if (monthDayMatch) {
      const year = new Date().getFullYear();
      const candidate = new Date(
        `${monthDayMatch[1]} ${monthDayMatch[2]}, ${year} 09:00:00`
      );
      if (!Number.isNaN(candidate.getTime())) {
        const timeMatch = dateStr.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
        if (timeMatch) {
          let hour = Number(timeMatch[1]);
          const minute = Number(timeMatch[2]);
          const meridiem = timeMatch[3]?.toLowerCase();
          if (meridiem === 'pm' && hour < 12) hour += 12;
          if (meridiem === 'am' && hour === 12) hour = 0;
          candidate.setHours(hour, minute, 0, 0);
        }
        return candidate;
      }
    }
  }

  const fallback = new Date();
  fallback.setDate(fallback.getDate() + 1);
  fallback.setHours(9, 0, 0, 0);
  return fallback;
}

function formatIcsDateUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    'T' +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    'Z'
  );
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function buildIcsContent(
  action: OmniSnapAction,
  summaryTitle: string
): string {
  const start = parseBestEffortEventDate(action.date_or_deadline);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  const now = new Date();
  const uid = `omnisnap-${now.getTime()}@omnisnap.local`;

  const descriptionLines = [
    action.details_or_body,
    action.recipient_or_vendor ? `With / Vendor: ${action.recipient_or_vendor}` : '',
    action.date_or_deadline
      ? `Original deadline: ${action.date_or_deadline}`
      : '',
    `Source: ${summaryTitle}`,
  ]
    .filter(Boolean)
    .join('\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OmniSnap//Work-to-Task Factory//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatIcsDateUtc(now)}`,
    `DTSTART:${formatIcsDateUtc(start)}`,
    `DTEND:${formatIcsDateUtc(end)}`,
    `SUMMARY:${escapeIcsText(action.title_or_subject)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

export function buildMailtoHref(action: OmniSnapAction): string {
  const candidate = (action.recipient_or_vendor ?? '').trim();
  const emailMatch = candidate.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
  );
  const to = emailMatch ? emailMatch[0] : '';

  const params = new URLSearchParams({
    subject: action.title_or_subject,
    body: action.details_or_body,
  });

  return `mailto:${encodeURIComponent(to)}?${params.toString().replace(/\+/g, '%20')}`;
}

export function buildFormattedTasksText(
  result: OmniSnapResult,
  action?: OmniSnapAction
): string {
  const lines = [
    `${action?.title_or_subject || result.summary_title}`,
    `Assembly Line: ${result.assembly_line} | Assigned: ${result.assigned_role}`,
  ];

  if (action?.date_or_deadline) {
    lines.push(`Deadline: ${action.date_or_deadline}`);
  }
  if (action?.recipient_or_vendor) {
    lines.push(`Owner / Contact: ${action.recipient_or_vendor}`);
  }

  if (action?.details_or_body) {
    lines.push('', action.details_or_body);
  }

  if (result.extracted_items.length > 0) {
    lines.push('', 'Tasks & Extracted Facts:');
    for (const item of result.extracted_items) {
      lines.push(`- [ ] ${item}`);
    }
  }

  return lines.join('\n');
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to encode image data.'));
      }
    };
    reader.onerror = () =>
      reject(new Error('Unable to read the selected image file.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image dimensions.'));
    img.src = src;
  });
}

export interface EncodedImagePayload {
  dataUrl: string;
  base64: string;
  mimeType: string;
  metadata: ImageMetadata;
}

export async function fileToDataUrl(file: File): Promise<EncodedImagePayload> {
  const rawDataUrl = await readBlobAsDataUrl(file);
  const rawMime = file.type || 'image/jpeg';

  const maxBytes = 1.6 * 1024 * 1024;
  const maxDimension = 1600;

  try {
    const img = await loadImageElement(rawDataUrl);
    const width = img.naturalWidth;
    const height = img.naturalHeight;

    const needsResize =
      width > maxDimension || height > maxDimension || file.size > maxBytes;

    if (
      !needsResize &&
      ['image/jpeg', 'image/png', 'image/webp'].includes(rawMime)
    ) {
      return {
        dataUrl: rawDataUrl,
        base64: rawDataUrl.split(',')[1] ?? '',
        mimeType: rawMime,
        metadata: {
          fileName: file.name || 'image.jpg',
          fileSizeBytes: file.size,
          mimeType: rawMime,
          width,
          height,
        },
      };
    }

    const scale = Math.min(1, maxDimension / Math.max(width || 1, height || 1));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
      const outputMime = 'image/jpeg';
      const compressedDataUrl = canvas.toDataURL(outputMime, 0.9);
      const base64 = compressedDataUrl.split(',')[1] ?? '';
      return {
        dataUrl: compressedDataUrl,
        base64,
        mimeType: outputMime,
        metadata: {
          fileName: file.name || 'image.jpg',
          fileSizeBytes: Math.round((base64.length * 3) / 4),
          mimeType: outputMime,
          width: targetWidth,
          height: targetHeight,
        },
      };
    }
  } catch {
    // Fall back to raw data URL if canvas decode fails
  }

  return {
    dataUrl: rawDataUrl,
    base64: rawDataUrl.split(',')[1] ?? '',
    mimeType: rawMime,
    metadata: {
      fileName: file.name || 'image.jpg',
      fileSizeBytes: file.size,
      mimeType: rawMime,
    },
  };
}

export async function imageUrlToDataUrl(
  url: string,
  fileName = 'sample.jpg'
): Promise<EncodedImagePayload> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load sample image (${response.status}).`);
  }
  const blob = await response.blob();
  if (!blob.type.startsWith('image/')) {
    throw new Error(
      `Sample asset returned unexpected content type (${blob.type || 'unknown'}).`
    );
  }
  const file = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
  return fileToDataUrl(file);
}
