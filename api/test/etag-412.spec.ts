import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './app';

const WEB = 'http://localhost:5173';

describe('etag-412: ETag and If-Match', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const save = (id: number, body: object, ifMatch?: string) => {
    const req = http().put(`/records/${id}?strategy=etag-412`);
    if (ifMatch !== undefined) req.set('If-Match', ifMatch);
    return req.send(body);
  };

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await http().post('/admin/reset').expect(200);
  });

  async function open(id: number) {
    const res = await http().get(`/records/${id}`).expect(200);
    const { title, description, status, priority, assignee } = res.body;
    return { form: { title, description, status, priority, assignee }, etag: res.headers.etag as string };
  }

  it('saves when If-Match matches, and returns the new ETag', async () => {
    const ana = await open(1);
    expect(ana.etag).toBe('"1"');

    const res = await save(1, { ...ana.form, assignee: 'Ana' }, ana.etag).expect(200);

    expect(res.body).toMatchObject({ assignee: 'Ana', version: 2 });
    expect(res.headers.etag).toBe('"2"');
  });

  it('refuses a stale If-Match with 412 and the current ticket', async () => {
    const ana = await open(1);
    const ben = await open(1);
    await save(1, { ...ana.form, assignee: 'Ana' }, ana.etag).expect(200);

    const res = await save(1, { ...ben.form, priority: 'urgent' }, ben.etag).expect(412);

    expect(res.body.current).toMatchObject({ assignee: 'Ana', priority: 'high', version: 2 });
    expect((await open(1)).form).toMatchObject({ assignee: 'Ana', priority: 'high' });
  });

  it('requires If-Match: 428 without it', async () => {
    const ana = await open(1);
    const res = await save(1, { ...ana.form, assignee: 'Ana' }).expect(428);

    expect(res.body.message).toContain('If-Match');
    expect((await open(1)).form.assignee).toBe('');
  });

  it('does not accept a weak ETag as a match, even with the current value', async () => {
    const ana = await open(1);
    await save(1, { ...ana.form, assignee: 'Ana' }, 'W/"1"').expect(412);
  });

  it('ignores a version in the body: only If-Match counts', async () => {
    const ana = await open(1);
    await save(1, { ...ana.form, assignee: 'Ana' }, ana.etag).expect(200);

    // Body claims the current version, header carries the stale ETag.
    await save(1, { ...ana.form, priority: 'urgent', version: 2 }, '"1"').expect(412);
  });

  it('rejects an If-Match it cannot read with 400', async () => {
    await save(1, { title: 'x' }, 'abc').expect(400);
    await save(1, { title: 'x' }, '"1", "2"').expect(400);
  });

  it('returns 404 for a ticket that was deleted', async () => {
    const ana = await open(2);
    await app.get(DataSource).query('DELETE FROM tickets WHERE id = 2');
    await save(2, { ...ana.form, assignee: 'Ana' }, ana.etag).expect(404);
  });

  describe('CORS for the web app on another origin', () => {
    it('allows If-Match in the preflight', async () => {
      const res = await http()
        .options('/records/1?strategy=etag-412')
        .set('Origin', WEB)
        .set('Access-Control-Request-Method', 'PUT')
        .set('Access-Control-Request-Headers', 'content-type,if-match')
        .expect(204);

      expect(res.headers['access-control-allow-origin']).toBe(WEB);
      expect(res.headers['access-control-allow-headers'].toLowerCase()).toContain('if-match');
      expect(res.headers['access-control-allow-methods']).toContain('PUT');
    });

    it('exposes ETag to browser code', async () => {
      const res = await http().get('/records/1').set('Origin', WEB).expect(200);

      expect(res.headers['access-control-allow-origin']).toBe(WEB);
      expect(res.headers['access-control-expose-headers']).toContain('ETag');
    });

    it('names only the web origin, so browsers block other origins', async () => {
      const res = await http().get('/records/1').set('Origin', 'http://other.example').expect(200);
      expect(res.headers['access-control-allow-origin']).toBe(WEB);
    });
  });
});
