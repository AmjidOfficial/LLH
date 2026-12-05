import { Router } from 'express';
import { z } from 'zod';
import { get, run } from '../db/index.js';
import { newId } from '../lib/ids.js';
import { badRequest } from '../lib/errors.js';
import { parse, trimmed } from '../lib/validate.js';
import { enforceRate } from '../lib/ratelimit.js';

const router = Router();

const reviewSchema = z.object({
  productId: z.string().uuid().optional(),
  rating: z.coerce.number().int().min(1, 'Choose a star rating.').max(5),
  title: z.preprocess(trimmed, z.string().max(120).optional()),
  body: z.preprocess(trimmed, z.string().min(20, 'Tell us at least a sentence about the piece.').max(2000)),
  authorName: z.preprocess(trimmed, z.string().min(2, 'Enter the name to show with your review.').max(80).optional()),
  consent: z.literal(true)
});

router.post('/reviews', (req, res) => {
  enforceRate(`review:${req.clientIp}`, 5, 86400, 'Too many reviews submitted from this connection today.');
  const body = parse(reviewSchema, req.body, 'review');

  let authorName = body.authorName ?? null;
  if (req.user) {
    authorName = req.user.fullName;
  }
  if (!authorName) throw badRequest('Enter the name to show with your review.');

  let productId: string | null = null;
  if (body.productId) {
    const product = get<{ id: string; title: string }>('SELECT id, title FROM products WHERE id = ?', [body.productId]);
    if (!product) throw badRequest('That piece is not in the catalogue.');
    productId = product.id;
  }

  const id = newId();
  run(
    `INSERT INTO reviews (id, product_id, user_id, author_name, rating, title, body, status, context, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'product', ?)`,
    [id, productId, req.user?.id ?? null, authorName, body.rating, body.title ?? null, body.body, new Date().toISOString()]
  );

  res.status(201).json({
    review: { id, status: 'pending' },
    message: 'Thank you — your review is waiting for atelier moderation and will appear once approved.'
  });
});

export default router;
