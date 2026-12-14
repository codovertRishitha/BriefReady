import zlib from 'zlib';
import { describe, expect, it } from 'vitest';
import {
  detectImageSubtype,
  extractTextFromUploadedDocument,
  inspectImageHeaderAndLimits,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_WIDTH,
} from '../../src/services/documentParserService';
import { buildSyntheticTextPng } from '../helpers/syntheticTextPng';

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(crcInput) >>> 0, 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function buildMinimalPng(width: number, height: number, fillByte = 255): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const rowSize = 1 + width * 3;
  const raw = Buffer.alloc(rowSize * height, fillByte);
  for (let y = 0; y < height; y += 1) {
    raw[y * rowSize] = 0; // filter byte
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildMinimalJpegHeader(width: number, height: number): Buffer {
  // SOI + SOF0 segment declaring dimensions
  const buf = Buffer.alloc(19);
  buf[0] = 0xff;
  buf[1] = 0xd8;
  buf[2] = 0xff;
  buf[3] = 0xc0; // SOF0
  buf.writeUInt16BE(17, 4); // length
  buf[6] = 8; // precision
  buf.writeUInt16BE(height, 7);
  buf.writeUInt16BE(width, 9);
  buf[11] = 3; // components
  return buf;
}

function buildMinimalWebpHeader(width: number, height: number): Buffer {
  // RIFF....WEBP + VP8X chunk
  const buf = Buffer.alloc(30);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(22, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8X', 12, 'ascii');
  buf.writeUInt32LE(10, 16);
  buf.writeUIntLE(width - 1, 24, 3);
  buf.writeUIntLE(height - 1, 27, 3);
  return buf;
}

describe('Image Upload Validation & Offline OCR', () => {
  it('detects PNG, JPEG, and WEBP magic bytes and parses dimensions', () => {
    const png = buildMinimalPng(200, 100);
    expect(detectImageSubtype(png)).toBe('PNG');
    expect(inspectImageHeaderAndLimits(png, '.png')).toEqual({
      subtype: 'PNG',
      width: 200,
      height: 100,
    });

    const jpg = buildMinimalJpegHeader(640, 480);
    expect(detectImageSubtype(jpg)).toBe('JPEG');
    expect(inspectImageHeaderAndLimits(jpg, '.jpg')).toEqual({
      subtype: 'JPEG',
      width: 640,
      height: 480,
    });

    const webp = buildMinimalWebpHeader(800, 600);
    expect(detectImageSubtype(webp)).toBe('WEBP');
    expect(inspectImageHeaderAndLimits(webp, '.webp')).toEqual({
      subtype: 'WEBP',
      width: 800,
      height: 600,
    });
  });

  it('rejects spoofed extensions, invalid signatures, and excessive image dimensions', () => {
    const png = buildMinimalPng(100, 100);
    expect(() => inspectImageHeaderAndLimits(png, '.jpg')).toThrow(/does not match file extension/);
    expect(() => inspectImageHeaderAndLimits(Buffer.from('not-an-image'), '.png')).toThrow(
      /Invalid image file signature/
    );

    const hugePng = buildMinimalPng(MAX_IMAGE_WIDTH + 1, 10);
    expect(() => inspectImageHeaderAndLimits(hugePng, '.png')).toThrow(/exceed safety limits/);

    const hugeJpg = buildMinimalJpegHeader(100, MAX_IMAGE_HEIGHT + 1);
    expect(() => inspectImageHeaderAndLimits(hugeJpg, '.jpeg')).toThrow(/exceed safety limits/);
  });

  it('rejects unsupported image extensions and MIME mismatches in extractTextFromUploadedDocument', async () => {
    await expect(
      extractTextFromUploadedDocument({
        originalname: 'scan.gif',
        mimetype: 'image/gif',
        size: 100,
        buffer: Buffer.from('GIF89a'),
      })
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_FILE_TYPE' });

    await expect(
      extractTextFromUploadedDocument({
        originalname: 'photo.png',
        mimetype: 'application/pdf',
        size: 100,
        buffer: buildMinimalPng(10, 10),
      })
    ).rejects.toMatchObject({ code: 'INVALID_FILE_MIME' });
  });

  it('runs local offline Tesseract OCR on a blank PNG and rejects with IMAGE_NO_EXTRACTABLE_TEXT', async () => {
    const blankPng = buildMinimalPng(120, 60, 255);
    await expect(
      extractTextFromUploadedDocument({
        originalname: 'blank.png',
        mimetype: 'image/png',
        size: blankPng.length,
        buffer: blankPng,
      })
    ).rejects.toMatchObject({
      statusCode: 422,
      code: 'IMAGE_NO_EXTRACTABLE_TEXT',
    });
  }, 30000);

  it('extracts readable English text from a synthetic PNG via offline Tesseract OCR', async () => {
    const textPng = buildSyntheticTextPng('BUILD ONLINE STORE', 4);
    const extracted = await extractTextFromUploadedDocument({
      originalname: 'spec-screenshot.png',
      mimetype: 'image/png',
      size: textPng.length,
      buffer: textPng,
    });

    expect(extracted.format).toBe('IMAGE');
    expect(extracted.fileName).toBe('spec-screenshot.png');
    expect(extracted.text.toUpperCase()).toContain('BUILD');
    expect(extracted.text.toUpperCase()).toContain('STORE');
  }, 30000);
});
