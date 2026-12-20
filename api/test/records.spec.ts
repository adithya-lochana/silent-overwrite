import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { seedTickets } from '../src/records/seed';
import { createTestApp } from './app';

describe('records: list, read and reset', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await request(app.getHttpServer()).post('/admin/reset').expect(200);
  });

  it('lists the seeded tickets, each at version 1', async () => {
    const res = await request(app.getHttpServer()).get('/records').expect(200);

    expect(res.body).toHaveLength(seedTickets.length);
    expect(res.body.map((t: { title: string }) => t.title)).toEqual(seedTickets.map((t) => t.title));
    for (const ticket of res.body) expect(ticket.version).toBe(1);
  });

  it('returns one ticket with a strong ETag built from its version', async () => {
    const res = await request(app.getHttpServer()).get('/records/1').expect(200);

    expect(res.body).toMatchObject({ id: 1, title: seedTickets[0].title, version: 1 });
    expect(res.headers.etag).toBe('"1"');
    expect(res.headers.etag.startsWith('W/')).toBe(false);
  });

  it('does not add a body-hash ETag to the list', async () => {
    const res = await request(app.getHttpServer()).get('/records').expect(200);

    expect(res.headers.etag).toBeUndefined();
  });

  it('returns 404 for a ticket that does not exist', async () => {
    await request(app.getHttpServer()).get('/records/999').expect(404);
  });

  it('reset restores the seed after the data changed', async () => {
    const server = app.getHttpServer();
    const dataSource = app.get(DataSource);
    await dataSource.query("UPDATE tickets SET title = 'changed', version = version + 1 WHERE id = 1");
    await dataSource.query('DELETE FROM tickets WHERE id = 2');

    const res = await request(server).post('/admin/reset').expect(200);

    expect(res.body).toHaveLength(seedTickets.length);
    expect(res.body[0]).toMatchObject({ id: 1, title: seedTickets[0].title, version: 1 });
    expect(res.body[1]).toMatchObject({ id: 2, title: seedTickets[1].title, version: 1 });
  });
});
