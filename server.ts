import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const SYSTEM_INSTRUCTION = `You are OmniSnap, the Universal Work-to-Task Factory.
Your job is to inspect any uploaded image (screenshot, photo, receipt, chat message, whiteboard, slide, or business card), classify what it is, and route it to the right assembly line with ready-to-fire task payloads.

Follow these 4 routing rules strictly:
1. FINANCE_EXPENSE (Receipts, bills, invoices):
   - Extract vendor name, date, tax, and total amount with currency.
   - Generate a CSV_EXPORT action for bookkeeping and an EMAIL_DRAFT action to request expense approval.
2. COMMS_FOLLOWUP (Emails, WhatsApp/Slack chats, messages):
   - Extract key commitments, action items, and deadlines.
   - Generate a CALENDAR_EVENT action for the deadline/meeting and an EMAIL_DRAFT reply confirming the next steps.
3. PROJECT_MILESTONE (Whiteboards, slides, handwritten meeting notes):
   - Break down the notes into concrete tasks and priorities.
   - Generate a NOTION_TASK action and a CSV_EXPORT action for project tracking.
4. CONTACT_NETWORKING (Business cards, event badges):
   - Extract full name, job title, company, email, and phone number.
   - Generate an EMAIL_DRAFT follow-up introduction and a CALENDAR_EVENT action for a coffee chat/intro call.

Always extract real text and numbers visible in the image. Never invent fake details if they are missing—use "TBD" or leave optional fields empty.`;

const OMNISNAP_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    detected_type: {
      type: Type.STRING,
      description: 'What the image shows, e.g., Receipt, WhatsApp Chat, Whiteboard, Business Card',
    },
    assembly_line: {
      type: Type.STRING,
      enum: [
        'FINANCE_EXPENSE',
        'COMMS_FOLLOWUP',
        'PROJECT_MILESTONE',
        'CONTACT_NETWORKING',
      ],
    },
    summary_title: {
      type: Type.STRING,
      description: 'Short 4 to 6 word action title',
    },
    assigned_role: {
      type: Type.STRING,
      description: 'Who handles this, e.g., Finance, Project Manager, Sales',
    },
    extracted_items: {
      type: Type.ARRAY,
      items: {
        type: Type.STRING,
      },
      description: 'Key facts, amounts, dates, or tasks extracted from the image',
    },
    actions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          button_label: {
            type: Type.STRING,
            description: 'Action button text, e.g., Send Draft Reply, Add to Calendar, Export CSV',
          },
          action_type: {
            type: Type.STRING,
            enum: [
              'CALENDAR_EVENT',
              'EMAIL_DRAFT',
              'CSV_EXPORT',
              'NOTION_TASK',
            ],
          },
          title_or_subject: {
            type: Type.STRING,
          },
          details_or_body: {
            type: Type.STRING,
          },
          recipient_or_vendor: {
            type: Type.STRING,
          },
          date_or_deadline: {
            type: Type.STRING,
          },
          amount: {
            type: Type.STRING,
          },
        },
        required: [
          'button_label',
          'action_type',
          'title_or_subject',
          'details_or_body',
        ],
      },
    },
  },
  required: [
    'detected_type',
    'assembly_line',
    'summary_title',
    'assigned_role',
    'extracted_items',
    'actions',
  ],
};

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractErrorDetails(err: unknown): { status: number; message: string } {
  const fallbackStatus =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  const rawMessage =
    err instanceof Error
      ? err.message
      : 'Unexpected server error while analyzing image.';

  // Unwrap nested JSON error message from SDK if present
  try {
    const parsed = JSON.parse(rawMessage) as {
      error?: { code?: number; message?: string };
    };
    if (parsed?.error?.message) {
      return {
        status:
          typeof parsed.error.code === 'number'
            ? parsed.error.code
            : fallbackStatus,
        message: parsed.error.message,
      };
    }
  } catch {
    // Plain string message
  }

  return {
    status: fallbackStatus,
    message: rawMessage,
  };
}

function isRetryableStatus(status: number, message: string): boolean {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const lower = message.toLowerCase();
  return (
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('temporarily') ||
    lower.includes('timeout') ||
    lower.includes('econnreset')
  );
}

function parseModelJsonResponse(rawText: string) {
  const trimmed = rawText.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(unfenced);
  } catch {
    const firstBrace = unfenced.indexOf('{');
    const lastBrace = unfenced.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(unfenced.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Model response was not valid JSON.');
  }
}

async function callVisionModel(
  ai: GoogleGenAI,
  model: string,
  mimeType: string,
  base64Data: string,
  thinkingLevel: ThinkingLevel
) {
  const response = await ai.models.generateContent({
    model,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64Data,
          },
        },
        {
          text: 'Inspect this image, classify it into one of the four OmniSnap assembly lines, extract all visible facts/numbers/commitments/contacts accurately, and generate the required task payloads.',
        },
      ],
    },
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
      responseSchema: OMNISNAP_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingLevel },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('The model returned an empty response.');
  }

  return parseModelJsonResponse(rawText);
}

async function generateWithRetry(
  ai: GoogleGenAI,
  mimeType: string,
  base64Data: string
) {
  const attempts: Array<{ model: string; thinkingLevel: ThinkingLevel; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 700 },
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 400 },
    { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 1200 },
  ];

  let lastError: unknown;

  for (const step of attempts) {
    if (step.delayMs > 0) {
      await sleep(step.delayMs);
    }
    try {
      return await callVisionModel(
        ai,
        step.model,
        mimeType,
        base64Data,
        step.thinkingLevel
      );
    } catch (err: unknown) {
      lastError = err;
      const { status, message } = extractErrorDetails(err);
      if (!isRetryableStatus(status, message)) {
        throw err;
      }
    }
  }

  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '50mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/analyze', async (req, res) => {
    try {
      const { imageBase64, mimeType } = (req.body ?? {}) as {
        imageBase64?: unknown;
        mimeType?: unknown;
      };

      if (typeof imageBase64 !== 'string' || imageBase64.trim().length === 0) {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const dataUrlMatch = imageBase64.match(
        /^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/s
      );
      const detectedMime = dataUrlMatch ? dataUrlMatch[1].toLowerCase() : null;
      const cleanBase64 = (dataUrlMatch ? dataUrlMatch[2] : imageBase64).replace(
        /\s+/g,
        ''
      );

      const candidateMime =
        typeof mimeType === 'string' && mimeType.trim()
          ? mimeType.toLowerCase()
          : detectedMime || 'image/jpeg';

      if (!ALLOWED_MIME_TYPES.has(candidateMime)) {
        res.status(400).json({
          error: `Unsupported image MIME type "${candidateMime}". Please upload PNG, JPG, WebP, or GIF.`,
        });
        return;
      }

      const normalizedMime =
        candidateMime === 'image/jpg' ? 'image/jpeg' : candidateMime;

      const ai = createGeminiClient();
      if (!ai) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured in server secrets.',
        });
        return;
      }

      const parsed = await generateWithRetry(ai, normalizedMime, cleanBase64);
      res.json(parsed);
    } catch (err: unknown) {
      const { status, message } = extractErrorDetails(err);
      const httpStatus = status >= 400 && status < 600 ? status : 500;
      res.status(httpStatus).json({ error: message });
    }
  });

  // Ensure any unknown /api/* route returns JSON instead of falling through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Ensure body-parser / Express errors on /api/* always return JSON instead of HTML
  app.use(
    (err: unknown, req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api')) {
        const { status, message } = extractErrorDetails(err);
        const httpStatus = status >= 400 && status < 600 ? status : 400;
        res.status(httpStatus).json({ error: message });
        return;
      }
      next(err);
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';

    // Serve a clean HMR-disabled Vite client shim so Vite never opens a detached WebSocket
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay {
  close() {}
}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OmniSnap server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
