const client = require('prom-client');

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const taskRequestCounter = new client.Counter({
  name: 'task_api_requests_total',
  help: 'Total number of Task API requests',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

module.exports = { register, taskRequestCounter };
