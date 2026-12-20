import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './app';

type Form = { title: string; description: string; status: string; priority: string; assignee: string; version: number };

describe('conditional-409: version checked inside the UPDATE', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const save = (id: number, body: object) => http().put(`/records/${id}?strategy=conditional-409`).send(body);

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

  it('saves a fresh form and bumps the version', async () => {
    const ana = await openTicket(1);
    const res = await save(1, { ...ana, assignee: 'Ana' }).expect(200);

    expect(res.body).toMatchObject({ assignee: 'Ana', version: 2 });
    expect(res.headers.etag).toBe('"2"');
  });

  it('refuses a stale save with 409 and the current ticket, and keeps the first change', async () => {
    const ana = await openTicket(1);
    const ben = await openTicket(1);
    await save(1, { ...ana, assignee: 'Ana' }).expect(200);

    const res = await save(1, { ...ben, priority: 'urgent' }).expect(409);

    expect(res.body.current).toMatchObject({ id: 1, assignee: 'Ana', priority: 'high', version: 2 });
    expect(res.body.message).toContain('version 2');
    const stored = await openTicket(1);
    expect(stored).toMatchObject({ assignee: 'Ana', priority: 'high', version: 2 });
  });

  it('accepts the save again once the client uses the current version', async () => {
    const ana = await openTicket(1);
    const ben = await openTicket(1);
    await save(1, { ...ana, assignee: 'Ana' }).expect(200);
    const conflict = await save(1, { ...ben, priority: 'urgent' }).expect(409);

    // Ben reapplies his change on top of the current ticket.
    const res = await save(1, { ...conflict.body.current, id: undefined, priority: 'urgent' }).expect(200);

    expect(res.body).toMatchObject({ assignee: 'Ana', priority: 'urgent', version: 3 });
  });

  it('lets exactly one of two concurrent saves from the same version through', async () => {
    const ana = await openTicket(1);
    const ben = await openTicket(1);

    const results = await Promise.all([
      save(1, { ...ana, assignee: 'Ana' }),
      save(1, { ...ben, priority: 'urgent' }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await openTicket(1)).version).toBe(2);
  });

  it('returns 404, not 409, for a ticket that was deleted', async () => {
    const ana = await openTicket(2);
    await app.get(DataSource).query('DELETE FROM tickets WHERE id = 2');

    await save(2, { ...ana, assignee: 'Ana' }).expect(404);
  });

  it('needs the version in the body', async () => {
    const res = await save(1, { assignee: 'Ana' }).expect(400);
    expect(res.body.message).toContain('version');
  });

  it('runs on a Read Committed connection', async () => {
    const [row] = await app.get(DataSource).query('SHOW transaction_isolation');
    expect(row.transaction_isolation).toBe('read committed');
  });
});
