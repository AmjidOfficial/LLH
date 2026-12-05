import { Router } from 'express';
import multer from 'multer';
import { all } from '../../db/index.js';
import { env } from '../../env.js';
import { badRequest } from '../../lib/errors.js';
import { requirePermission } from '../../lib/guards.js';
import { assertImage, MEDIA_LIMITS } from '../../lib/images.js';
import { enforceRate } from '../../lib/ratelimit.js';
import {
  assistantProvider,
  ATELIER_ONLY_FIELDS,
  SUGGESTION_FIELDS,
  type AssistantContext
} from '../../assistant/provider.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MEDIA_LIMITS.maxBytes, files: 1, fields: 4 }
});

function buildContext(): AssistantContext {
  const categories = all<{ id: string; name: string; slug: string; gender: string }>(
    'SELECT id, name, slug, gender FROM categories ORDER BY sort, name'
  );
  const colours = all<{ colour: string }>(
    "SELECT DISTINCT colour FROM products WHERE colour IS NOT NULL AND colour != '' ORDER BY colour LIMIT 30"
  ).map((row) => row.colour);
  const leatherTypes = all<{ leather_type: string }>(
    "SELECT DISTINCT leather_type FROM products WHERE leather_type IS NOT NULL AND leather_type != '' ORDER BY leather_type LIMIT 30"
  ).map((row) => row.leather_type);
  const titles = all<{ title: string }>('SELECT title FROM products ORDER BY updated_at DESC LIMIT 40').map(
    (row) => row.title
  );
  return { categories, colours, leatherTypes, titles };
}

function publicContext(context: AssistantContext) {
  return {
    categories: context.categories.map((cat) => ({ id: cat.id, name: cat.name, slug: cat.slug, gender: cat.gender })),
    colours: context.colours,
    leatherTypes: context.leatherTypes
  };
}

router.get('/assistant/config', (_req, res) => {
  const provider = assistantProvider();
  res.json({
    available: provider.available(),
    provider: provider.name,
    reason: provider.unavailableReason(),
    requestsPerHour: env.ASSISTANT_REQUESTS_PER_HOUR,
    fields: SUGGESTION_FIELDS,
    atelierOnly: ATELIER_ONLY_FIELDS,
    context: publicContext(buildContext())
  });
});

router.post('/assistant/product-suggestions', requirePermission('catalog:write'), upload.single('photo'), async (req, res) => {
  if (!req.user) throw badRequest('Sign in to continue.');
  if (!req.file || req.file.size === 0) {
    throw badRequest('Choose a photograph for the assistant to read.');
  }
  const image = assertImage(req.file.buffer, MEDIA_LIMITS);

  const context = buildContext();
  const provider = assistantProvider();
  if (!provider.available()) {
    res.json({
      status: 'unavailable',
      provider: provider.name,
      reason: provider.unavailableReason(),
      fields: SUGGESTION_FIELDS,
      atelierOnly: ATELIER_ONLY_FIELDS,
      context: publicContext(context)
    });
    return;
  }

  enforceRate(
    `assistant:${req.user.id}`,
    env.ASSISTANT_REQUESTS_PER_HOUR,
    3600,
    'The photo assistant has hit its hourly limit. Fill the form by hand or try again later.'
  );

  const outcome = await provider.suggest({ image: req.file.buffer, mime: image.mime, context });
  res.json({
    status: 'ok',
    provider: outcome.provider,
    image: { width: image.width, height: image.height, mime: image.mime },
    suggestions: outcome.suggestions,
    notes: outcome.notes,
    fields: SUGGESTION_FIELDS,
    atelierOnly: ATELIER_ONLY_FIELDS,
    context: publicContext(context)
  });
});

export default router;
