import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Analysis } from '../../src/models/Analysis';
import { buildSyntheticDocx, buildSyntheticPdf } from '../helpers/syntheticDocuments';
import { buildSyntheticTextPng } from '../helpers/syntheticTextPng';
import { clearTestDb, connectTestDb, disconnectTestDb } from '../helpers/testDb';

process.env.TEST_GEMINI_MOCK = 'true';

import app from '../../src/app';

describe('Document Upload API (Integration)', () => {
  beforeAll(async () => {
    await connectTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await clearTestDb();
    await disconnectTestDb();
  });

  async function registerAgent(email = 'upload@example.com') {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Upload Tester',
      email,
      password: 'password123',
      confirmPassword: 'password123',
    });
    return agent;
  }

  it('rejects unauthenticated uploads', async () => {
    const res = await request(app)
      .post('/api/analyses/upload')
      .attach('document', Buffer.from('Build a SaaS dashboard with login.'), 'brief.txt');
    expect(res.status).toBe(401);
  });

  it('accepts valid TXT upload, creates analysis with source metadata, and syncs brief', async () => {
    const agent = await registerAgent();
    const content =
      'Build a modern clinic booking portal with appointment login and Stripe checkout.';

    const res = await agent
      .post('/api/analyses/upload')
      .field('projectTitle', 'Uploaded Clinic Portal')
      .attach('document', Buffer.from(content, 'utf8'), {
        filename: 'clinic-brief.txt',
        contentType: 'text/plain',
      });

    expect(res.status).toBe(201);
    expect(res.body.data.analysis.projectTitle).toBe('Uploaded Clinic Portal');
    expect(res.body.data.analysis.inputSourceType).toBe('TXT');
    expect(res.body.data.analysis.inputFileName).toBe('clinic-brief.txt');
    expect(res.body.data.analysis.originalRequest).toContain('clinic booking portal');
    expect(res.body.data.analysis.briefSyncStatus).toBe('SYNCED');
    expect(res.body.data.questions.length).toBeGreaterThan(0);
    expect(res.body.data.scopeItems.length).toBeGreaterThan(0);
  });

  it('accepts valid PDF and DOCX uploads, persists extracted text & verified evidence, and syncs brief', async () => {
    const agent = await registerAgent('pdf-docx@example.com');

    const pdfBuf = buildSyntheticPdf([
      'Build a modern e-commerce website with product pages and Stripe checkout.',
      'Also include an admin panel and email notifications.',
    ]);
    const pdfRes = await agent
      .post('/api/analyses/upload')
      .attach('document', pdfBuf, {
        filename: 'store-spec.pdf',
        contentType: 'application/pdf',
      });

    expect(pdfRes.status).toBe(201);
    expect(pdfRes.body.data.analysis.inputSourceType).toBe('PDF');
    expect(pdfRes.body.data.analysis.inputFileName).toBe('store-spec.pdf');
    expect(pdfRes.body.data.analysis.originalRequest).toContain('--- Page 1 ---');
    expect(pdfRes.body.data.analysis.confirmedRequirements.length).toBeGreaterThan(0);
    expect(pdfRes.body.data.analysis.confirmedRequirements[0].evidenceVerified).toBe(true);
    expect(pdfRes.body.data.analysis.briefSyncStatus).toBe('SYNCED');

    const docxBuf = buildSyntheticDocx([
      'Build a clinic booking portal with patient login.',
      'Include Stripe payment integration and automated email reminders.',
    ]);
    const docxRes = await agent
      .post('/api/analyses/upload')
      .attach('document', docxBuf, {
        filename: 'clinic-spec.docx',
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });

    expect(docxRes.status).toBe(201);
    expect(docxRes.body.data.analysis.inputSourceType).toBe('DOCX');
    expect(docxRes.body.data.analysis.inputFileName).toBe('clinic-spec.docx');
    expect(docxRes.body.data.analysis.originalRequest).toContain('clinic booking portal');
    expect(docxRes.body.data.analysis.confirmedRequirements.length).toBeGreaterThan(0);
    expect(docxRes.body.data.analysis.confirmedRequirements[0].evidenceVerified).toBe(true);
    expect(docxRes.body.data.analysis.briefSyncStatus).toBe('SYNCED');
  });

  it('extracts text from a valid PNG via offline OCR and completes the analysis pipeline', async () => {
    const agent = await registerAgent();
    const pngBuf = buildSyntheticTextPng('BUILD ONLINE STORE', 4);

    const pngRes = await agent
      .post('/api/analyses/upload')
      .attach('document', pngBuf, {
        filename: 'store-wireframe.png',
        contentType: 'image/png',
      });

    expect(pngRes.status).toBe(201);
    expect(pngRes.body.data.analysis.inputSourceType).toBe('IMAGE');
    expect(pngRes.body.data.analysis.inputFileName).toBe('store-wireframe.png');
    expect(String(pngRes.body.data.analysis.originalRequest).toUpperCase()).toContain('STORE');
    expect(pngRes.body.data.analysis.briefSyncStatus).toBe('SYNCED');
  }, 30000);

  it('rejects unsupported extensions and corrupted PDFs without creating partial analysis records', async () => {
    const agent = await registerAgent();

    const unsupported = await agent
      .post('/api/analyses/upload')
      .attach('document', Buffer.from('fake image'), {
        filename: 'screenshot.png',
        contentType: 'image/png',
      });
    expect(unsupported.status).toBe(400);

    const badPdf = await agent
      .post('/api/analyses/upload')
      .attach('document', Buffer.from('%PDF-1.7 corrupted'), {
        filename: 'corrupt.pdf',
        contentType: 'application/pdf',
      });
    expect(badPdf.status).toBe(422);

    const count = await Analysis.countDocuments();
    expect(count).toBe(0);
  });
});
