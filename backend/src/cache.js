const Redis = require('ioredis');

const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  lazyConnect: true,
  enableOfflineQueue: false,
  maxRetriesPerRequest: 1,
});

redis.on('error', (err) => {
  console.error('Redis error:', err.message);
});

const TASKS_KEY = 'tasks:all';
const TTL = 60;

async function getCachedTasks() {
  try {
    const data = await redis.get(TASKS_KEY);
    return data ? JSON.parse(data) : null;
  } catch {
    return null;
  }
}

async function setCachedTasks(tasks) {
  try {
    await redis.setex(TASKS_KEY, TTL, JSON.stringify(tasks));
  } catch {
    // non-fatal
  }
}

async function invalidateTasksCache() {
  try {
    await redis.del(TASKS_KEY);
  } catch {
    // non-fatal
  }
}

module.exports = { redis, getCachedTasks, setCachedTasks, invalidateTasksCache };
