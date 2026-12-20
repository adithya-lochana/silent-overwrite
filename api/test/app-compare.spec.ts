import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './app';

type Form = { title: string; description: string; status: string; priority: string; assignee: string; version: number };

describe('app-compare: version compared in code, then a separate write', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const save = (id: number, body: object) => http().put(`/records/${id}?strategy=app-compare`).send(body);

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    delete process.env.APP_COMPARE_DELAY_MS;
    await app.close();
  });

  beforeEach(async () => {
    delete process.env.APP_COMPARE_DELAY_MS;
    await http().post('/admin/reset').expect(200);
  });

  async function openTicket(id: number): Promise<Form> {
    const { body } = await http().get(`/records/${id}`).expect(200);
    const { title, description, status, priority, assignee, version } = body;
    return { title, description, status, priority, assignee, version };
  }

  it('refuses a stale save that arrives after the other save finished', async () => {
    const ana = await openTicket(1);
    const ben = await openTicket(1);
    await save(1, { ...ana, assignee: 'Ana' }).expect(200);

    const res = await save(1, { ...ben, priority: 'urgent' }).expect(409);

    expect(res.body.current).toMatchObject({ assignee: 'Ana', version: 2 });
    expect(await openTicket(1)).toMatchObject({ assignee: 'Ana', priority: 'high', version: 2 });
  });

  it('loses a change when two saves overlap inside the race window (labelled 200 ms delay)', async () => {
    process.env.APP_COMPARE_DELAY_MS = '200';
    const ana = await openTicket(1);
    const ben = await openTicket(1);

    // Both read version 1 and pass the check before either one writes.
    const [first, second] = await Promise.all([
      save(1, { ...ana, assignee: 'Ana' }),
      save(1, { ...ben, priority: 'urgent' }),
    ]);

    expect([first.status, second.status]).toEqual([200, 200]);
    const stored = await openTicket(1);
    // Both writes ran, so the version went up twice...
    expect(stored.version).toBe(3);
    // ...but the stored ticket holds only one person's change.
    const kept = [stored.assignee === 'Ana', stored.priority === 'urgent'];
    expect(kept.filter(Boolean)).toHaveLength(1);
  });

  it('needs the version in the body', async () => {
    await save(1, { assignee: 'Ana' }).expect(400);
  });

  it('returns 404 for a ticket that does not exist', async () => {
    await save(999, { title: 'x', version: 1 }).expect(404);
  });
});
