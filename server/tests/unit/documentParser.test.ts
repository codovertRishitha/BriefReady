import { describe, expect, it } from 'vitest';
import {
  extractTextFromUploadedDocument,
  MAX_EXTRACTED_TEXT_LENGTH,
  MAX_UPLOAD_SIZE_BYTES,
  sanitizeFileName,
} from '../../src/services/documentParserService';

describe('documentParserService', () => {
  it('extracts UTF-8 TXT content and strips BOM', async () => {
    const content = '\uFEFFBuild a modern e-commerce store with Stripe checkout.\r\nInclude an admin panel.';
    const result = await extractTextFromUploadedDocument({
      originalname: 'project-brief.txt',
      mimetype: 'text/plain',
      size: Buffer.byteLength(content, 'utf8'),
      buffer: Buffer.from(content, 'utf8'),
    });

    expect(result.format).toBe('TXT');
    expect(result.fileName).toBe('project-brief.txt');
    expect(result.text.startsWith('Build a modern')).toBe(true);
    expect(result.text).toContain('Include an admin panel.');
  });

  it('sanitizes path traversal attempts in uploaded filenames', () => {
    expect(sanitizeFileName('../../secret/notes.txt')).toBe('notes.txt');
    expect(sanitizeFileName('brief<script>.pdf')).toBe('brief_script_.pdf');
  });

  it('rejects unsupported extensions, empty files, MIME mismatches, and oversized files', async () => {
    await expect(
      extractTextFromUploadedDocument({
        originalname: 'legacy.doc',
        mimetype: 'application/msword',
        size: 100,
        buffer: Buffer.from('some legacy doc bytes'),
      })
    ).rejects.toMatchObject({ statusCode: 400, code: 'UNSUPPORTED_FILE_TYPE' });

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'photo.png',
        mimetype: 'image/png',
        size: 100,
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      })
    ).rejects.toMatchObject({ statusCode: 400, code: 'UNSUPPORTED_FILE_TYPE' });

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'empty.txt',
        mimetype: 'text/plain',
        size: 0,
        buffer: Buffer.alloc(0),
      })
    ).rejects.toMatchObject({ statusCode: 400, code: 'EMPTY_DOCUMENT' });

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'brief.pdf',
        mimetype: 'text/plain',
        size: 20,
        buffer: Buffer.from('%PDF-1.4 fake'),
      })
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_FILE_MIME' });

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'huge.txt',
        mimetype: 'text/plain',
        size: MAX_UPLOAD_SIZE_BYTES + 1,
        buffer: Buffer.from('hello world'),
      })
    ).rejects.toMatchObject({ statusCode: 413, code: 'FILE_TOO_LARGE' });
  });

  it('rejects binary TXT, invalid PDF/DOCX signatures, and corrupted archives', async () => {
    await expect(
      extractTextFromUploadedDocument({
        originalname: 'bin.txt',
        mimetype: 'text/plain',
        size: 10,
        buffer: Buffer.from([0x61, 0x00, 0x62, 0x63]),
      })
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_TEXT_FILE' });

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'spoof.pdf',
        mimetype: 'application/pdf',
        size: 20,
        buffer: Buffer.from('not a pdf file at all'),
      })
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_FILE_SIGNATURE' });

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'spoof.docx',
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: 20,
        buffer: Buffer.from('not a zip archive'),
      })
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_FILE_SIGNATURE' });

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'broken.pdf',
        mimetype: 'application/pdf',
        size: 30,
        buffer: Buffer.from('%PDF-1.7 corrupted payload'),
      })
    ).rejects.toMatchObject({ statusCode: 422 });

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'broken.docx',
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: 30,
        buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0xff, 0x00, 0x00]),
      })
    ).rejects.toMatchObject({ statusCode: 422, code: 'DOCX_PARSE_ERROR' });
  });

  it('rejects extracted text exceeding MAX_EXTRACTED_TEXT_LENGTH', async () => {
    const oversizedText = 'A'.repeat(MAX_EXTRACTED_TEXT_LENGTH + 50);
    await expect(
      extractTextFromUploadedDocument({
        originalname: 'long.txt',
        mimetype: 'text/plain',
        size: Buffer.byteLength(oversizedText),
        buffer: Buffer.from(oversizedText),
      })
    ).rejects.toMatchObject({ statusCode: 422, code: 'EXTRACTED_TEXT_TOO_LARGE' });
  });
});
