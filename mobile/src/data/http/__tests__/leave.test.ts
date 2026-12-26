import { httpLeave } from '../../repositories/http/leave';
import { http } from '../client';

jest.mock('../client', () => ({ ...jest.requireActual('../client'), http: { get: jest.fn(), post: jest.fn(), patch: jest.fn() } }));
jest.mock('../upload', () => ({ uploadFile: jest.fn() }));

const draft = { typeId: 'annual', start: '2030-01-07', end: '2030-01-08', reason: '' };

it('turns the server warning objects into the codes the screen reads', async () => {
  jest.mocked(http.post).mockResolvedValue({
    days: 2,
    remainingAfter: -1,
    warnings: [{ code: 'EXCEEDS_BALANCE', detail: '1 day(s) over' }, { code: 'SHORT_NOTICE' }, { code: 'DOCUMENT_REQUIRED' }, { code: 'OVERLAPS_LEAVE' }],
    reviewer: null,
  });
  const preview = await httpLeave.preview(draft);
  expect(preview.warnings).toEqual(['exceeds_balance', 'short_notice', 'attachment_required', 'overlaps_leave']);
});

it('tells the server which request is being edited', async () => {
  jest.mocked(http.post).mockResolvedValue({ days: 1, remainingAfter: 1, warnings: [] });
  await httpLeave.preview(draft, 'lv-1');
  expect(http.post).toHaveBeenLastCalledWith('/me/leave/requests/preview', expect.objectContaining({ query: { requestId: 'lv-1' } }));
});
