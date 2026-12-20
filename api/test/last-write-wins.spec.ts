import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from './app';

/** The form each person holds: the whole ticket as it was when they opened it. */
type Form = { title: string; description: string; status: string; priority: string; assignee: string; version: number };

describe('strategy selection and last-write-wins', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await http().post('/admin/reset').expect(200);
  });

  async function openTicket(id: number): Promise<Form> {
    const { body } = await http().get(`/records/${id}`).expect(200);
    const { title, description, status, priority, assignee, version } = body;
    return { title, description, status, priority, assignee, version };
  }

  it('lists the available strategies', async () => {
    const { body } = await http().get('/strategies').expect(200);

    expect(body.map((s: { name: string }) => s.name)).toContain('last-write-wins');
    for (const s of body) expect(typeof s.description).toBe('string');
  });

  it('the second save silently erases the first person\'s change', async () => {
    // Ana and Ben both open ticket 1 at version 1.
    const ana = await openTicket(1);
    const ben = await openTicket(1);
    expect(ana.version).toBe(1);

    // Ana assigns the ticket to herself and saves.
    const first = await http()
      .put('/records/1?strategy=last-write-wins')
      .send({ ...ana, assignee: 'Ana' })
      .expect(200);
    expect(first.body).toMatchObject({ assignee: 'Ana', version: 2 });

    // Ben, still holding version 1, raises the priority and saves.
    const second = await http()
      .put('/records/1?strategy=last-write-wins')
      .send({ ...ben, priority: 'urgent' })
      .expect(200);
    expect(second.body).toMatchObject({ priority: 'urgent', version: 3 });

    // Both saves returned 200, and Ana's assignment is gone.
    const stored = await openTicket(1);
    expect(stored.priority).toBe('urgent');
    expect(stored.assignee).toBe('');
  });

  it('returns the new version as the ETag', async () => {
    const ana = await openTicket(1);
    const res = await http()
      .put('/records/1?strategy=last-write-wins')
      .send({ ...ana, status: 'closed' })
      .expect(200);

    expect(res.headers.etag).toBe('"2"');
  });

  it('returns 404 for a ticket that does not exist', async () => {
    await http().put('/records/999?strategy=last-write-wins').send({ title: 'x' }).expect(404);
  });

  it('rejects an unknown or missing strategy with 400', async () => {
    const unknown = await http().put('/records/1?strategy=hope').send({ title: 'x' }).expect(400);
    expect(unknown.body.message).toContain('unknown strategy');

    await http().put('/records/1').send({ title: 'x' }).expect(400);
  });

  it('rejects bodies it cannot save with 400', async () => {
    await http().put('/records/1?strategy=last-write-wins').send({ version: 1 }).expect(400);
    await http().put('/records/1?strategy=last-write-wins').send({ title: 5 }).expect(400);
    await http().put('/records/1?strategy=last-write-wins').send({ title: 'x', id: 7 }).expect(400);
    await http().put('/records/1?strategy=last-write-wins').send({ title: 'x', version: 'one' }).expect(400);
  });
});
