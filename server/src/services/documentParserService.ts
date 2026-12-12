import path from 'path';
import mammoth from 'mammoth';
// Import lib entry directly to avoid pdf-parse@1.1.1's index.js self-test bug (ENOENT 05-versions-space.pdf)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  buffer: Buffer,
  options?: { pagerender?: (pageData: { getTextContent: () => Promise<{ items: Array<{ str?: string }> }> }) => Promise<string> }
) => Promise<{ text?: string; numpages?: number }>;
import { AppError } from '../utils/errors';

export type SupportedDocumentFormat = 'PDF' | 'DOCX' | 'TXT';

export interface ExtractedDocument {
  text: string;
  format: SupportedDocumentFormat;
  fileName: string;
  pageCount?: number;
  truncated: boolean;
}

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MIN_EXTRACTED_TEXT_LENGTH = 10;
export const MAX_EXTRACTED_TEXT_LENGTH = 15_000;
export const EXTRACTION_TIMEOUT_MS = 15_000;

const ALLOWED_EXTENSIONS = new Map<string, SupportedDocumentFormat>([
  ['.pdf', 'PDF'],
  ['.docx', 'DOCX'],
  ['.txt', 'TXT'],
]);

const ALLOWED_MIMES: Record<SupportedDocumentFormat, Set<string>> = {
  PDF: new Set(['application/pdf', 'application/x-pdf', 'application/octet-stream']),
  DOCX: new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/octet-stream',
  ]),
  TXT: new Set(['text/plain', 'application/octet-stream']),
};

export function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName || 'document');
  // Strip control characters and keep a clean, bounded display name
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\x00-\x1F\x7F<>:"/\\|?*]+/g, '_').trim();
  return (cleaned || 'document').slice(0, 180);
}

export function detectDocumentFormat(
  originalName: string,
  mimeType: string,
  buffer: Buffer
): SupportedDocumentFormat {
  const ext = path.extname(originalName || '').toLowerCase();
  const format = ALLOWED_EXTENSIONS.get(ext);
  if (!format) {
    throw new AppError(
      'Unsupported file format. Only PDF, DOCX, and TXT documents are supported.',
      400,
      'UNSUPPORTED_FILE_TYPE'
    );
  }

  const normalizedMime = (mimeType || '').toLowerCase().split(';')[0].trim();
  if (normalizedMime && !ALLOWED_MIMES[format].has(normalizedMime)) {
    throw new AppError(
      `File MIME type (${normalizedMime}) does not match ${format} format.`,
      400,
      'INVALID_FILE_MIME'
    );
  }

  if (format === 'PDF') {
    const header = buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      throw new AppError(
        'Invalid PDF file signature. The uploaded file does not appear to be a valid PDF.',
        400,
        'INVALID_FILE_SIGNATURE'
      );
    }
  } else if (format === 'DOCX') {
    const isZipHeader =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;
    if (!isZipHeader) {
      throw new AppError(
        'Invalid DOCX file signature. Only modern .docx archives are supported.',
        400,
        'INVALID_FILE_SIGNATURE'
      );
    }
  } else if (format === 'TXT') {
    if (buffer.includes(0x00)) {
      throw new AppError(
        'Binary content detected in TXT upload. Please upload a plain UTF-8 text file.',
        400,
        'INVALID_TEXT_FILE'
      );
    }
  }

  return format;
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new AppError(message, 408, 'DOCUMENT_EXTRACTION_TIMEOUT'));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function extractPdfText(buffer: Buffer): Promise<{ text: string; pageCount: number }> {
  let pageNum = 0;
  try {
    const parsed = await pdfParse(buffer, {
      pagerender: async (pageData: { getTextContent: () => Promise<{ items: Array<{ str?: string }> }> }) => {
        pageNum += 1;
        const textContent = await pageData.getTextContent();
        const pageText = textContent.items
          .map((item) => item.str || '')
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        return pageText ? `--- Page ${pageNum} ---\n${pageText}` : '';
      },
    });
    const text = normalizeExtractedText(parsed.text || '');
    if (!text) {
      throw new AppError(
        'No extractable text found in PDF. Scanned or image-only PDFs requiring OCR are not currently supported.',
        422,
        'PDF_NO_EXTRACTABLE_TEXT'
      );
    }
    return { text, pageCount: parsed.numpages || pageNum || 1 };
  } catch (err) {
    if (err instanceof AppError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    if (/password|encrypted/i.test(msg)) {
      throw new AppError(
        'This PDF is password-protected or encrypted. Please upload an unlocked PDF.',
        422,
        'PDF_ENCRYPTED'
      );
    }
    throw new AppError(
      'Could not parse PDF document. The file may be corrupted or malformed.',
      422,
      'PDF_PARSE_ERROR'
    );
  }
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  try {
    const result = await mammoth.extractRawText({ buffer });
    const text = normalizeExtractedText(result.value || '');
    if (!text) {
      throw new AppError(
        'No extractable text found in DOCX document.',
        422,
        'EMPTY_DOCUMENT'
      );
    }
    return text;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      'Could not parse DOCX document. The archive may be corrupted or malformed.',
      422,
      'DOCX_PARSE_ERROR'
    );
  }
}

function extractTxtText(buffer: Buffer): string {
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const decoded = decoder.decode(buffer);
    const text = normalizeExtractedText(decoded);
    if (!text) {
      throw new AppError('The uploaded TXT file is empty.', 422, 'EMPTY_DOCUMENT');
    }
    return text;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      'TXT file must be valid UTF-8 plain text.',
      400,
      'INVALID_TEXT_ENCODING'
    );
  }
}

/**
 * Validates and safely extracts text from an uploaded PDF, DOCX, or TXT buffer.
 * Never writes files to disk, never logs document content, and rejects unsupported/corrupt inputs.
 */
export async function extractTextFromUploadedDocument(file: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}): Promise<ExtractedDocument> {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new AppError('The uploaded file is empty.', 400, 'EMPTY_DOCUMENT');
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES || file.buffer.length > MAX_UPLOAD_SIZE_BYTES) {
    throw new AppError(
      `File exceeds the maximum allowed size of ${Math.round(MAX_UPLOAD_SIZE_BYTES / (1024 * 1024))} MB.`,
      413,
      'FILE_TOO_LARGE'
    );
  }

  const fileName = sanitizeFileName(file.originalname);
  const format = detectDocumentFormat(fileName, file.mimetype, file.buffer);

  let text = '';
  let pageCount: number | undefined;

  if (format === 'PDF') {
    const res = await withTimeout(
      extractPdfText(file.buffer),
      EXTRACTION_TIMEOUT_MS,
      'PDF extraction timed out.'
    );
    text = res.text;
    pageCount = res.pageCount;
  } else if (format === 'DOCX') {
    text = await withTimeout(
      extractDocxText(file.buffer),
      EXTRACTION_TIMEOUT_MS,
      'DOCX extraction timed out.'
    );
  } else {
    text = extractTxtText(file.buffer);
  }

  if (text.length < MIN_EXTRACTED_TEXT_LENGTH) {
    throw new AppError(
      `Extracted text is too short (minimum ${MIN_EXTRACTED_TEXT_LENGTH} characters).`,
      422,
      'EXTRACTED_TEXT_TOO_SHORT'
    );
  }

  if (text.length > MAX_EXTRACTED_TEXT_LENGTH) {
    throw new AppError(
      `Extracted text exceeds the ${MAX_EXTRACTED_TEXT_LENGTH.toLocaleString()}-character limit. Please upload a shorter document.`,
      422,
      'EXTRACTED_TEXT_TOO_LARGE'
    );
  }

  return {
    text,
    format,
    fileName,
    pageCount,
    truncated: false,
  };
}
