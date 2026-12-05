import { Router } from 'express';
import assistant from './assistant.js';
import catalog from './catalog.js';
import commerce from './commerce.js';
import content from './content.js';
import exportRoutes from './exports.js';
import platform from './platform.js';
import { requireStaff } from '../../lib/guards.js';

const router = Router();
router.use(requireStaff);
router.use(assistant);
router.use(exportRoutes);
router.use(catalog);
router.use(commerce);
router.use(content);
router.use(platform);

export default router;
