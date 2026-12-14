import { Router } from 'express';
import {
  createProjectContact,
  createProjectContactSchema,
  deleteProjectContact,
  listProjectContacts,
  listRecentRecipients,
  recordRecentRecipients,
  recordRecentRecipientsSchema,
  updateProjectContact,
  updateProjectContactSchema,
} from '../controllers/contactsController';
import { requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';

const router = Router();

router.use(requireAuth);

router.get('/contacts/recent', listRecentRecipients);
router.post('/contacts/recent', validateBody(recordRecentRecipientsSchema), recordRecentRecipients);

router.get('/analyses/:id/contacts', listProjectContacts);
router.post(
  '/analyses/:id/contacts',
  validateBody(createProjectContactSchema),
  createProjectContact
);
router.patch(
  '/analyses/:id/contacts/:contactId',
  validateBody(updateProjectContactSchema),
  updateProjectContact
);
router.delete('/analyses/:id/contacts/:contactId', deleteProjectContact);

export default router;
