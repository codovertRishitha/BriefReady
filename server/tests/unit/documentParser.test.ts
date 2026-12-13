import { describe, expect, it } from 'vitest';
import {
  extractTextFromUploadedDocument,
  MAX_DOCX_UNCOMPRESSED_BYTES,
  MAX_EXTRACTED_TEXT_LENGTH,
  MAX_UPLOAD_SIZE_BYTES,
  sanitizeFileName,
} from '../../src/services/documentParserService';
import { buildSyntheticDocx, buildSyntheticPdf } from '../helpers/syntheticDocuments';

describe('documentParserService', () => {
  it('extracts valid single-page and multi-page PDFs with page markers and ordering', async () => {
    const onePagePdf = buildSyntheticPdf([
      'Build a modern e-commerce store with Stripe checkout.',
    ]);
    const single = await extractTextFromUploadedDocument({
      originalname: 'single-page.pdf',
      mimetype: 'application/pdf',
      size: onePagePdf.length,
      buffer: onePagePdf,
    });
    expect(single.format).toBe('PDF');
    expect(single.pageCount).toBe(1);
    expect(single.text).toContain('--- Page 1 ---');
    expect(single.text).toContain('Build a modern e-commerce store with Stripe checkout.');

    const multiPagePdf = buildSyntheticPdf([
      'Page one: User authentication and login.',
      'Page two: Admin dashboard and analytics.',
    ]);
    const multi = await extractTextFromUploadedDocument({
      originalname: 'multi-page.pdf',
      mimetype: 'application/pdf',
      size: multiPagePdf.length,
      buffer: multiPagePdf,
    });
    expect(multi.format).toBe('PDF');
    expect(multi.pageCount).toBe(2);
    const p1Idx = multi.text.indexOf('--- Page 1 ---');
    const p2Idx = multi.text.indexOf('--- Page 2 ---');
    expect(p1Idx).toBeGreaterThanOrEqual(0);
    expect(p2Idx).toBeGreaterThan(p1Idx);
    expect(multi.text).toContain('Page one: User authentication and login.');
    expect(multi.text).toContain('Page two: Admin dashboard and analytics.');
  });

  it('extracts valid DOCX paragraphs in order with Unicode and rejects oversized archives', async () => {
    const docx = buildSyntheticDocx([
      'First paragraph: Clinic booking portal — café & patient intake.',
      'Second paragraph: Stripe payment integration and email reminders.',
    ]);
    const extracted = await extractTextFromUploadedDocument({
      originalname: 'requirements.docx',
      mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      size: docx.length,
      buffer: docx,
    });
    expect(extracted.format).toBe('DOCX');
    const firstIdx = extracted.text.indexOf('First paragraph:');
    const secondIdx = extracted.text.indexOf('Second paragraph:');
    expect(firstIdx).toBeGreaterThanOrEqual(0);
    expect(secondIdx).toBeGreaterThan(firstIdx);
    expect(extracted.text).toContain('café & patient intake');

    const zipBombDocx = buildSyntheticDocx(['Small text'], {
      declaredUncompressedSize: MAX_DOCX_UNCOMPRESSED_BYTES + 1024,
    });
    await expect(
      extractTextFromUploadedDocument({
        originalname: 'bomb.docx',
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: zipBombDocx.length,
        buffer: zipBombDocx,
      })
    ).rejects.toMatchObject({ statusCode: 422, code: 'DOCX_ARCHIVE_LIMIT_EXCEEDED' });
  });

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
    ).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_FILE_SIGNATURE' });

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
