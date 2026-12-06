import type { AssemblyLine, SampleDocument } from '../types/omnisnap';
import sampleReceiptUrl from '../assets/images/sample_receipt_invoice_1796563029426.jpg';
import sampleChatUrl from '../assets/images/sample_chat_screenshot_1796563029402.jpg';
import sampleWhiteboardUrl from '../assets/images/sample_whiteboard_notes_1796563029666.jpg';
import sampleCardUrl from '../assets/images/sample_business_card_1796563030377.jpg';

export interface AssemblyLineMeta {
  id: AssemblyLine;
  label: string;
  shortLabel: string;
  roleDefault: string;
  acceptedInputs: string;
  extractedFocus: string;
  generatedPayloads: string;
  badgeClass: string;
  dotClass: string;
  accentHex: string;
}

export const ASSEMBLY_LINES: Record<AssemblyLine, AssemblyLineMeta> = {
  FINANCE_EXPENSE: {
    id: 'FINANCE_EXPENSE',
    label: 'FINANCE_EXPENSE',
    shortLabel: 'Finance & Expense',
    roleDefault: 'Finance',
    acceptedInputs: 'Receipts, bills, tax invoices',
    extractedFocus: 'Vendor, date, tax, total amount & currency',
    generatedPayloads: 'CSV Bookkeeping Export & Approval Email Draft',
    badgeClass:
      'bg-[#10B981]/12 text-[#10B981] border border-[#10B981]/30',
    dotClass: 'bg-[#10B981]',
    accentHex: '#10B981',
  },
  COMMS_FOLLOWUP: {
    id: 'COMMS_FOLLOWUP',
    label: 'COMMS_FOLLOWUP',
    shortLabel: 'Comms & Follow-Up',
    roleDefault: 'Operations',
    acceptedInputs: 'Emails, Slack/WhatsApp chats, messages',
    extractedFocus: 'Commitments, people, deadlines',
    generatedPayloads: 'Calendar Event (.ics) & Follow-Up Email Draft',
    badgeClass:
      'bg-[#F59E0B]/12 text-[#F59E0B] border border-[#F59E0B]/30',
    dotClass: 'bg-[#F59E0B]',
    accentHex: '#F59E0B',
  },
  PROJECT_MILESTONE: {
    id: 'PROJECT_MILESTONE',
    label: 'PROJECT_MILESTONE',
    shortLabel: 'Project Milestone',
    roleDefault: 'Project Manager',
    acceptedInputs: 'Whiteboards, slides, handwritten notes',
    extractedFocus: 'Structured tasks & priority levels',
    generatedPayloads: 'CSV Project Tracker & Task Checklist Copy',
    badgeClass:
      'bg-[#6366F1]/12 text-[#6366F1] border border-[#6366F1]/30',
    dotClass: 'bg-[#6366F1]',
    accentHex: '#6366F1',
  },
  CONTACT_NETWORKING: {
    id: 'CONTACT_NETWORKING',
    label: 'CONTACT_NETWORKING',
    shortLabel: 'Contact & Networking',
    roleDefault: 'Sales & Partnerships',
    acceptedInputs: 'Business cards, event badges',
    extractedFocus: 'Name, role, company, email, phone',
    generatedPayloads: 'Intro Email Draft & Follow-Up Calendar Event',
    badgeClass:
      'bg-[#EC4899]/12 text-[#EC4899] border border-[#EC4899]/30',
    dotClass: 'bg-[#EC4899]',
    accentHex: '#EC4899',
  },
};

export const ASSEMBLY_LINE_ORDER: AssemblyLine[] = [
  'FINANCE_EXPENSE',
  'COMMS_FOLLOWUP',
  'PROJECT_MILESTONE',
  'CONTACT_NETWORKING',
];

export const SAMPLE_DOCUMENTS: SampleDocument[] = [
  {
    id: 'sample-receipt',
    label: 'Verdant Bistro Receipt',
    presetButtonLabel: 'Receipt',
    categoryLabel: 'Receipt · Finance',
    assemblyLine: 'FINANCE_EXPENSE',
    imageUrl: sampleReceiptUrl,
    fileName: 'verdant-roastery-receipt.jpg',
  },
  {
    id: 'sample-chat',
    label: 'North Star Audit Chat',
    presetButtonLabel: 'Client Chat',
    categoryLabel: 'Chat Thread · Comms',
    assemblyLine: 'COMMS_FOLLOWUP',
    imageUrl: sampleChatUrl,
    fileName: 'northstar-chat-thread.jpg',
  },
  {
    id: 'sample-whiteboard',
    label: 'Q1 Launch Whiteboard',
    presetButtonLabel: 'Whiteboard',
    categoryLabel: 'Whiteboard · Projects',
    assemblyLine: 'PROJECT_MILESTONE',
    imageUrl: sampleWhiteboardUrl,
    fileName: 'q1-launch-whiteboard.jpg',
  },
  {
    id: 'sample-card',
    label: 'Elena Vance Card',
    presetButtonLabel: 'Business Card',
    categoryLabel: 'Business Card · Contacts',
    assemblyLine: 'CONTACT_NETWORKING',
    imageUrl: sampleCardUrl,
    fileName: 'elena-vance-card.jpg',
  },
];
