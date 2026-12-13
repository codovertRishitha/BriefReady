import path from 'path';
import mammoth from 'mammoth';
import { createWorker } from 'tesseract.js';
// Import lib entry directly to avoid pdf-parse@1.1.1's index.js self-test bug (ENOENT 05-versions-space.pdf)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  buffer: Buffer,
  options?: { pagerender?: (pageData: { getTextContent: () => Promise<{ items: Array<{ str?: string }> }> }) => Promise<string> }
) => Promise<{ text?: string; numpages?: number }>;
import { AppError } from '../utils/errors';

export type SupportedDocumentFormat = 'PDF' | 'DOCX' | 'TXT' | 'IMAGE';

export interface ExtractedDocument {
  text: string;
  format: SupportedDocumentFormat;
  fileName: string;
  pageCount?: number;
  truncated: boolean;
}

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_DOCX_ENTRIES = 250;
export const MAX_DOCX_UNCOMPRESSED_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_DOCX_COMPRESSION_RATIO = 100;
export const MAX_IMAGE_WIDTH = 4096;
export const MAX_IMAGE_HEIGHT = 4096;
export const MAX_IMAGE_PIXELS = 16_000_000; // 16 MP
export const MIN_EXTRACTED_TEXT_LENGTH = 10;
export const MAX_EXTRACTED_TEXT_LENGTH = 15_000;
export const EXTRACTION_TIMEOUT_MS = 15_000;

const ALLOWED_EXTENSIONS = new Map<string, SupportedDocumentFormat>([
  ['.pdf', 'PDF'],
  ['.docx', 'DOCX'],
  ['.txt', 'TXT'],
  ['.png', 'IMAGE'],
  ['.jpg', 'IMAGE'],
  ['.jpeg', 'IMAGE'],
  ['.webp', 'IMAGE'],
]);

const ALLOWED_MIMES: Record<SupportedDocumentFormat, Set<string>> = {
  PDF: new Set(['application/pdf', 'application/x-pdf', 'application/octet-stream']),
  DOCX: new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip',
    'application/octet-stream',
  ]),
  TXT: new Set(['text/plain', 'application/octet-stream']),
  IMAGE: new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'application/octet-stream']),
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
      'Unsupported file format. Only PDF, DOCX, TXT, PNG, JPEG, and WEBP files are supported.',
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
  } else if (format === 'IMAGE') {
    inspectImageHeaderAndLimits(buffer, ext);
  }

  return format;
}

export function detectImageSubtype(buffer: Buffer): 'PNG' | 'JPEG' | 'WEBP' | null {
  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'PNG';
  }
  if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'JPEG';
  }
  if (
    buffer.length >= 16 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'WEBP';
  }
  return null;
}

export function inspectImageHeaderAndLimits(
  buffer: Buffer,
  ext?: string
): { subtype: 'PNG' | 'JPEG' | 'WEBP'; width: number; height: number } {
  const subtype = detectImageSubtype(buffer);
  if (!subtype) {
    throw new AppError(
      'Invalid image file signature. Only valid PNG, JPEG, and WEBP images are supported.',
      400,
      'INVALID_FILE_SIGNATURE'
    );
  }

  if (ext) {
    const normalizedExt = ext.toLowerCase();
    const matchesExt =
      (subtype === 'PNG' && normalizedExt === '.png') ||
      (subtype === 'JPEG' && (normalizedExt === '.jpg' || normalizedExt === '.jpeg')) ||
      (subtype === 'WEBP' && normalizedExt === '.webp');
    if (!matchesExt) {
      throw new AppError(
        `Image content (${subtype}) does not match file extension (${normalizedExt}).`,
        400,
        'INVALID_FILE_SIGNATURE'
      );
    }
  }

  let width = 0;
  let height = 0;

  if (subtype === 'PNG') {
    const chunkType = buffer.subarray(12, 16).toString('ascii');
    if (chunkType !== 'IHDR' || buffer.length < 24) {
      throw new AppError('Corrupted PNG header.', 422, 'INVALID_IMAGE');
    }
    width = buffer.readUInt32BE(16);
    height = buffer.readUInt32BE(20);
  } else if (subtype === 'JPEG') {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xd8 || marker === 0xd9) {
        offset += 2;
        continue;
      }
      const segLength = buffer.readUInt16BE(offset + 2);
      if (segLength < 2) break;
      if (marker >= 0xc0 && marker <= 0xc3) {
        height = buffer.readUInt16BE(offset + 5);
        width = buffer.readUInt16BE(offset + 7);
        break;
      }
      offset += 2 + segLength;
    }
  } else if (subtype === 'WEBP') {
    const chunkType = buffer.subarray(12, 16).toString('ascii');
    if (chunkType === 'VP8X' && buffer.length >= 30) {
      width = 1 + buffer.readUIntLE(24, 3);
      height = 1 + buffer.readUIntLE(27, 3);
    } else if (chunkType === 'VP8L' && buffer.length >= 25) {
      const b0 = buffer[21];
      const b1 = buffer[22];
      const b2 = buffer[23];
      const b3 = buffer[24];
      width = 1 + (((b1 & 0x3f) << 8) | b0);
      height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    } else if (chunkType === 'VP8 ' && buffer.length >= 30) {
      width = buffer.readUInt16LE(26) & 0x3fff;
      height = buffer.readUInt16LE(28) & 0x3fff;
    }
  }

  if (width < 1 || height < 1) {
    throw new AppError(
      `Could not determine valid dimensions for ${subtype} image.`,
      422,
      'INVALID_IMAGE'
    );
  }

  if (
    width > MAX_IMAGE_WIDTH ||
    height > MAX_IMAGE_HEIGHT ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    throw new AppError(
      `Image dimensions (${width}x${height}) exceed safety limits (max ${MAX_IMAGE_WIDTH}x${MAX_IMAGE_HEIGHT}, ${Math.round(MAX_IMAGE_PIXELS / 1_000_000)} MP).`,
      422,
      'IMAGE_DIMENSIONS_EXCEEDED'
    );
  }

  return { subtype, width, height };
}

async function extractImageText(buffer: Buffer): Promise<string> {
  const langPath = path.resolve(
    __dirname,
    '../../node_modules/@tesseract.js-data/eng/4.0.0'
  );
  const worker = await createWorker('eng', 1, {
    langPath,
    gzip: true,
    cacheMethod: 'none',
    logger: () => {},
  });
  try {
    const result = await worker.recognize(buffer);
    const text = normalizeExtractedText(result?.data?.text || '');
    if (!text) {
      throw new AppError(
        'No readable text could be extracted from this image.',
        422,
        'IMAGE_NO_EXTRACTABLE_TEXT'
      );
    }
    return text;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      'Could not extract text from the uploaded image. The file may be corrupted or unreadable.',
      422,
      'INVALID_IMAGE'
    );
  } finally {
    await worker.terminate();
  }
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
    // Pass a standalone Uint8Array copy so pdf.js v1.10.100 never reads from Node's shared Buffer pool or Vitest Buffer shims.
    const parsed = await pdfParse(new Uint8Array(buffer) as unknown as Buffer, {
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

export function inspectDocxArchiveLimits(buffer: Buffer): void {
  // Locate End of Central Directory (PK\x05\x06) from the tail of the buffer
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new AppError(
      'Could not parse DOCX document. The archive may be corrupted or malformed.',
      422,
      'DOCX_PARSE_ERROR'
    );
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries > MAX_DOCX_ENTRIES) {
    throw new AppError(
      'DOCX archive contains too many entries.',
      422,
      'DOCX_ARCHIVE_LIMIT_EXCEEDED'
    );
  }

  let cursor = cdOffset;
  let totalUncompressed = 0;
  let totalCompressed = 0;
  let hasDocumentXml = false;

  for (let i = 0; i < totalEntries; i += 1) {
    if (
      cursor + 46 > buffer.length ||
      buffer.readUInt32LE(cursor) !== 0x02014b50
    ) {
      throw new AppError(
        'Could not parse DOCX document. Invalid archive directory.',
        422,
        'DOCX_PARSE_ERROR'
      );
    }

    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);

    if (cursor + 46 + nameLen > buffer.length) {
      throw new AppError(
        'Could not parse DOCX document. Truncated archive entry.',
        422,
        'DOCX_PARSE_ERROR'
      );
    }

    const entryName = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8');
    if (entryName === 'word/document.xml') {
      hasDocumentXml = true;
    }

    totalCompressed += compressedSize;
    totalUncompressed += uncompressedSize;

    if (totalUncompressed > MAX_DOCX_UNCOMPRESSED_BYTES) {
      throw new AppError(
        'DOCX decompressed content exceeds safe limits.',
        422,
        'DOCX_ARCHIVE_LIMIT_EXCEEDED'
      );
    }

    cursor += 46 + nameLen + extraLen + commentLen;
  }

  if (
    totalCompressed > 1024 &&
    totalUncompressed / totalCompressed > MAX_DOCX_COMPRESSION_RATIO
  ) {
    throw new AppError(
      'DOCX archive compression ratio exceeds safe limits.',
      422,
      'DOCX_ARCHIVE_LIMIT_EXCEEDED'
    );
  }

  if (!hasDocumentXml) {
    throw new AppError(
      'Invalid DOCX archive: missing word/document.xml.',
      422,
      'DOCX_PARSE_ERROR'
    );
  }
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  inspectDocxArchiveLimits(buffer);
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
  } else if (format === 'IMAGE') {
    text = await withTimeout(
      extractImageText(file.buffer),
      EXTRACTION_TIMEOUT_MS,
      'Image OCR extraction timed out.'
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
