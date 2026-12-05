import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { get, run } from '../db/index.js';
import { newId, newReference } from '../lib/ids.js';
import { badRequest, notFound } from '../lib/errors.js';
import { parse, normalisePhone, trimmed } from '../lib/validate.js';
import { enforceRate } from '../lib/ratelimit.js';
import { assertImage, MEDIA_LIMITS } from '../lib/images.js';
import { savePrivate } from '../lib/storage.js';
import { extensionFor } from '../lib/storage.js';
import { recordAudit } from '../lib/audit.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MEDIA_LIMITS.maxBytes, files: 1, fields: 30 }
});

const measurementsSchema = z
  .object({
    chestCm: z.coerce.number().min(30).max(200).optional(),
    shoulderCm: z.coerce.number().min(20).max(90).optional(),
    sleeveCm: z.coerce.number().min(30).max(100).optional(),
    waistCm: z.coerce.number().min(40).max(200).optional(),
    lengthCm: z.coerce.number().min(30).max(160).optional()
  })
  .optional();

const bespokeSchema = z.object({
  fullName: z.preprocess(trimmed, z.string().min(2, 'Enter your name.').max(120)),
  phone: z.preprocess(trimmed, z.string().min(7, 'Enter a contact number.').max(30)),
  email: z.preprocess(trimmed, z.string().email('Enter a valid email or leave it empty.').max(200).optional().or(z.literal(''))),
  productType: z.preprocess(trimmed, z.string().min(2, 'Choose the type of piece.').max(80)),
  size: z.preprocess(trimmed, z.string().max(40).optional()),
  colour: z.preprocess(trimmed, z.string().max(80).optional()),
  leather: z.preprocess(trimmed, z.string().max(80).optional()),
  measurements: z.preprocess(trimmed, z.string().max(2000).optional()),
  instructions: z.preprocess(trimmed, z.string().min(10, 'Describe the design you have in mind.').max(3000)),
  budgetNote: z.preprocess(trimmed, z.string().max(200).optional()),
  consent: z.literal(true)
});

router.post('/bespoke', upload.single('designImage'), (req, res) => {
  enforceRate(`bespoke:${req.clientIp}`, 5, 86400, 'Too many bespoke requests from this connection today.');
  const raw = { ...req.body, consent: req.body.consent === 'true' };
  const body = parse(bespokeSchema, raw, 'bespoke request');

  let measurements: z.infer<typeof measurementsSchema> = undefined;
  if (body.measurements) {
    try {
      measurements = measurementsSchema.parse(JSON.parse(body.measurements));
    } catch {
      throw badRequest('Measurements must be numbers in centimetres.');
    }
  }

  let referenceImageKey: string | null = null;
  if (req.file) {
    const info = assertImage(req.file.buffer, MEDIA_LIMITS);
    referenceImageKey = savePrivate('bespoke', req.file.buffer, extensionFor(info.mime));
  }

  const id = newId();
  const reference = newReference('BSP');
  const now = new Date().toISOString();
  run(
    `INSERT INTO bespoke_orders (
      id, reference, user_id, full_name, phone, email, product_type, size, colour, leather,
      measurements, instructions, reference_image_key, budget_note, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?)`,
    [
      id,
      reference,
      req.user?.id ?? null,
      body.fullName,
      normalisePhone(body.phone),
      body.email || null,
      body.productType,
      body.size ?? null,
      body.colour ?? null,
      body.leather ?? null,
      JSON.stringify(measurements ?? {}),
      body.instructions,
      referenceImageKey,
      body.budgetNote ?? null,
      now,
      now
    ]
  );

  recordAudit(req, 'bespoke.requested', 'bespoke_order', id, { reference });
  res.status(201).json({
    request: { id, reference, status: 'requested' },
    message:
      'Your request is with the atelier. We will review it and reply on WhatsApp with next steps and a quotation.'
  });
});

const trackSchema = z.object({
  reference: z.preprocess(trimmed, z.string().min(4).max(40)),
  phone: z.preprocess(trimmed, z.string().min(7).max(30))
});

router.get('/bespoke/track', (req, res) => {
  enforceRate(`bespoke-track:${req.clientIp}`, 30, 900, 'Too many lookups. Wait a little and try again.');
  const query = parse(trackSchema, req.query, 'reference');
  const row = get<{
    reference: string;
    product_type: string;
    status: string;
    quote_pkr: number | null;
    quote_notes: string | null;
    admin_notes: string | null;
    created_at: string;
    updated_at: string;
  }>(
    `SELECT reference, product_type, status, quote_pkr, quote_notes, admin_notes, created_at, updated_at
     FROM bespoke_orders WHERE reference = ? AND phone = ?`,
    [query.reference.toUpperCase(), normalisePhone(query.phone)]
  );
  if (!row) throw notFound('No bespoke request matches that reference and phone.');
  res.json({
    request: {
      reference: row.reference,
      productType: row.product_type,
      status: row.status,
      quotePkr: row.quote_pkr,
      quoteNotes: row.quote_notes,
      atelierNote: row.admin_notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    }
  });
});

export default router;
