import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { Ticket } from '../src/records/ticket.entity';
import { createTestApp } from './app';

type Form = { title: string; description: string; status: string; priority: string; assignee: string; version: number };

describe('orm-version-column: TypeORM save() with @VersionColumn', () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  const save = (id: number, body: object) => http().put(`/records/${id}?strategy=orm-version-column`).send(body);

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

  it('bumps the version on every save but accepts a stale one and overwrites', async () => {
    const ana = await openTicket(1);
    const ben = await openTicket(1);

    const first = await save(1, { ...ana, assignee: 'Ana' }).expect(200);
    expect(first.body.version).toBe(2);

    // Ben still sends version 1.
    const second = await save(1, { ...ben, priority: 'urgent' }).expect(200);
    expect(second.body.version).toBe(3);

    const stored = await openTicket(1);
    expect(stored).toMatchObject({ priority: 'urgent', assignee: '', version: 3 });
  });

  it('sends an UPDATE whose WHERE has the id but not the version', async () => {
    const statements: string[] = [];
    const dataSource = app.get(DataSource);
    const original = dataSource.driver.createQueryRunner.bind(dataSource.driver);
    const spy = jest.spyOn(dataSource.driver, 'createQueryRunner').mockImplementation((mode) => {
      const runner = original(mode);
      const query = runner.query.bind(runner);
      runner.query = ((sql: string, ...rest: unknown[]) => {
        statements.push(sql);
        return (query as (...args: unknown[]) => unknown)(sql, ...rest);
      }) as typeof runner.query;
      return runner;
    });

    try {
      const ana = await openTicket(1);
      await save(1, { ...ana, assignee: 'Ana' }).expect(200);
    } finally {
      spy.mockRestore();
    }

    const update = statements.find((sql) => /^UPDATE "tickets"/.test(sql));
    expect(update).toBeDefined();
    const where = update!.slice(update!.indexOf('WHERE'), update!.indexOf('RETURNING'));
    expect(where).toContain('"id"');
    expect(where).not.toContain('"version"');
    expect(update).toMatch(/"version" = "version" \+ 1/);
  });

  it('writes an old version back if code copies the client\'s version onto the entity', async () => {
    const tickets = app.get(DataSource).getRepository(Ticket);
    const ana = await openTicket(1);
    await save(1, { ...ana, assignee: 'Ana' }).expect(200); // now at version 2

    // The tempting "fix": put the version Ben read onto the loaded entity.
    const loaded = await tickets.findOneByOrFail({ id: 1 });
    Object.assign(loaded, { priority: 'urgent', version: 1 });
    await tickets.save(loaded);

    // Not refused: saved, and the version went backwards from 2 to 1.
    const stored = await tickets.findOneByOrFail({ id: 1 });
    expect(stored).toMatchObject({ assignee: 'Ana', priority: 'urgent', version: 1 });
  });

  it('returns 404 for a ticket that does not exist', async () => {
    await save(999, { title: 'x', version: 1 }).expect(404);
  });
});
