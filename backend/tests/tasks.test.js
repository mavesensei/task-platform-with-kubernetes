const request = require('supertest');
const { createApp } = require('../src/index');

jest.mock('../src/db', () => ({
  pool: { query: jest.fn() },
  initDb: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/cache', () => ({
  getCachedTasks: jest.fn().mockResolvedValue(null),
  setCachedTasks: jest.fn().mockResolvedValue(undefined),
  invalidateTasksCache: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/metrics', () => ({
  register: {
    contentType: 'text/plain',
    metrics: jest.fn().mockResolvedValue(''),
  },
  taskRequestCounter: { inc: jest.fn() },
}));

const { pool } = require('../src/db');

describe('POST /api/tasks — body validation', () => {
  let app;

  beforeAll(() => {
    app = createApp();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('returns 400 when title is missing', async () => {
    const res = await request(app).post('/api/tasks').send({});
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/title/i);
  });

  it('returns 400 when title is an empty string', async () => {
    const res = await request(app).post('/api/tasks').send({ title: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/title/i);
  });

  it('returns 201 with the new task when title is valid', async () => {
    pool.query.mockResolvedValueOnce({
      rows: [{ id: 1, title: 'Buy milk', completed: false, created_at: new Date().toISOString() }],
    });

    const res = await request(app).post('/api/tasks').send({ title: 'Buy milk' });

    expect(res.status).toBe(201);
    expect(res.body.title).toBe('Buy milk');
    expect(res.body.id).toBe(1);
    expect(res.body.completed).toBe(false);
  });
});
