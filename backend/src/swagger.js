const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Task Platform API',
      version: '1.0.0',
      description: 'Containerized task management platform backend API',
    },
    servers: [
      {
        url: '/api',
        description: 'Base path used by the frontend and ingress',
      },
    ],
    components: {
      schemas: {
        Task: {
          type: 'object',
          properties: {
            id: { type: 'integer', example: 1 },
            title: { type: 'string', example: 'Buy milk' },
            completed: { type: 'boolean', example: false },
            created_at: {
              type: 'string',
              format: 'date-time',
              example: '2026-06-23T18:32:38.332Z',
            },
          },
        },
        Error: {
          type: 'object',
          properties: {
            error: { type: 'string', example: 'title is required and must be a non-empty string' },
          },
        },
      },
    },
  },
  apis: ['./src/routes/*.js', './src/index.js'],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = { swaggerSpec };