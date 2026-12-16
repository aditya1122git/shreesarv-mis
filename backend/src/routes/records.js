import { Router } from 'express';
import { wrap } from '../utils/helpers.js';
import { upload } from '../middleware/upload.js';
import { authorizeRecordModule } from '../middleware/authorization.js';
import { createBulkRecords, getMetricAccountOptions, getRecordSummary, addVideoRevision, exportRecords, listRecords, createRecord, getRecord, updateRecord, archiveRecord, addComment, addMilestone, updateMilestone, uploadAttachment, downloadAttachment, recordPayment, disburseSalary } from '../controllers/recordsController.js';
const router = Router({
  mergeParams: true
});
router.use(authorizeRecordModule);
router.get('/export/:format', wrap(exportRecords));
router.get('/', wrap(listRecords));
router.post('/bulk', wrap(createBulkRecords));
router.post('/', wrap(createRecord));
router.get('/accounts', wrap(getMetricAccountOptions));
router.get('/summary', wrap(getRecordSummary));
router.get('/:id', wrap(getRecord));
router.patch('/:id', wrap(updateRecord));
router.delete('/:id', wrap(archiveRecord));
router.post('/:id/revisions', wrap(addVideoRevision));
router.post('/:id/comments', wrap(addComment));
router.post('/:id/milestones', wrap(addMilestone));
router.patch('/:id/milestones/:milestoneId', wrap(updateMilestone));
router.post('/:id/attachments', upload.single('file'), wrap(uploadAttachment));
router.get('/:id/attachments/:fileId', wrap(downloadAttachment));
router.post('/:id/payments', wrap(recordPayment));
router.post('/:id/disburse', wrap(disburseSalary));
export default router;
