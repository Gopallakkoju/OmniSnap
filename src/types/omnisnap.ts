export type AssemblyLine =
  | 'FINANCE_EXPENSE'
  | 'COMMS_FOLLOWUP'
  | 'PROJECT_MILESTONE'
  | 'CONTACT_NETWORKING';

export type ActionType =
  | 'CALENDAR_EVENT'
  | 'EMAIL_DRAFT'
  | 'CSV_EXPORT'
  | 'NOTION_TASK';

export interface OmniSnapAction {
  button_label: string;
  action_type: ActionType;
  title_or_subject: string;
  details_or_body: string;
  recipient_or_vendor?: string;
  date_or_deadline?: string;
  amount?: string;
}

export interface OmniSnapResult {
  detected_type: string;
  assembly_line: AssemblyLine;
  summary_title: string;
  assigned_role: string;
  extracted_items: string[];
  actions: OmniSnapAction[];
}

export interface ImageMetadata {
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  width?: number;
  height?: number;
}

export interface SnapRecord {
  id: string;
  createdAt: string;
  latencyMs: number;
  dataUrl: string;
  metadata: ImageMetadata;
  result: OmniSnapResult;
  firedIndexes: number[];
}

export interface SampleDocument {
  id: string;
  label: string;
  presetButtonLabel: string;
  categoryLabel: string;
  assemblyLine: AssemblyLine;
  imageUrl: string;
  fileName: string;
}
