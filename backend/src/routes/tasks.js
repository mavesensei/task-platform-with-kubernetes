const express = require('express');
const { pool } = require('../db');
const { getCachedTasks, setCachedTasks, invalidateTasksCache } = require('../cache');
const { taskRequestCounter } = require('../metrics');
const router = express.Router();
function track(method, route, status) {
  if (taskRequestCounter) {
    taskRequestCounter.inc({ method, route, status: String(status) });
  }
}

/**
 * @swagger
 * /tasks:
 *   get:
 *     summary: List all tasks
 *     description: Returns all tasks ordered by creation date (newest first). Results are served from a 60s Redis cache when available.
 *     tags: [Tasks]
 *     responses:
 *       200:
 *         description: List of tasks
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 $ref: '#/components/schemas/Task'
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.get('/', async (req, res) => {
  try {
    const cached = await getCachedTasks();
    if (cached) {
      track('GET', '/api/tasks', 200);
      return res.json(cached);
    }
    const result = await pool.query(
      'SELECT id, title, completed, created_at FROM tasks ORDER BY created_at DESC'
    );
    await setCachedTasks(result.rows);
    track('GET', '/api/tasks', 200);
    res.json(result.rows);
  } catch (err) {
    track('GET', '/api/tasks', 500);
    res.status(500).json({ error: err.message });
  }
});

/**
 * @swagger
 * /tasks:
 *   post:
 *     summary: Create a new task
 *     tags: [Tasks]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title]
 *             properties:
 *               title:
 *                 type: string
 *                 example: Buy milk
 *     responses:
 *       201:
 *         description: Task created
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Task'
 *       400:
 *         description: Missing or invalid title
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.post('/', async (req, res) => {
  const { title } = req.body;
  if (!title || typeof title !== 'string' || title.trim() === '') {
    track('POST', '/api/tasks', 400);
    return res.status(400).json({ error: 'title is required and must be a non-empty string' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO tasks (title) VALUES ($1) RETURNING id, title, completed, created_at',
      [title.trim()]
    );
    await invalidateTasksCache();
    track('POST', '/api/tasks', 201);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    track('POST', '/api/tasks', 500);
    res.status(500).json({ error: err.message });
  }
});

/**
 * @swagger
 * /tasks/{id}:
 *   put:
 *     summary: Update a task
 *     description: Partially update a task's title and/or completed status. Omitted fields are left unchanged.
 *     tags: [Tasks]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: Task id
 *     requestBody:
 *       required: false
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title:
 *                 type: string
 *                 example: Buy oat milk
 *               completed:
 *                 type: boolean
 *                 example: true
 *     responses:
 *       200:
 *         description: Task updated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Task'
 *       400:
 *         description: Invalid id
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Task not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.put('/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    track('PUT', '/api/tasks/:id', 400);
    return res.status(400).json({ error: 'id must be an integer' });
  }
  const { title, completed } = req.body;
  try {
    const result = await pool.query(
      `UPDATE tasks
       SET title = COALESCE($1, title),
           completed = COALESCE($2, completed)
       WHERE id = $3
       RETURNING id, title, completed, created_at`,
      [title ?? null, completed ?? null, id]
    );
    if (result.rows.length === 0) {
      track('PUT', '/api/tasks/:id', 404);
      return res.status(404).json({ error: 'task not found' });
    }
    await invalidateTasksCache();
    track('PUT', '/api/tasks/:id', 200);
    res.json(result.rows[0]);
  } catch (err) {
    track('PUT', '/api/tasks/:id', 500);
    res.status(500).json({ error: err.message });
  }
});

/**
 * @swagger
 * /tasks/{id}:
 *   delete:
 *     summary: Delete a task
 *     tags: [Tasks]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: Task id
 *     responses:
 *       204:
 *         description: Task deleted, no content returned
 *       400:
 *         description: Invalid id
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Task not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
router.delete('/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    track('DELETE', '/api/tasks/:id', 400);
    return res.status(400).json({ error: 'id must be an integer' });
  }
  try {
    const result = await pool.query('DELETE FROM tasks WHERE id = $1', [id]);
    if (result.rowCount === 0) {
      track('DELETE', '/api/tasks/:id', 404);
      return res.status(404).json({ error: 'task not found' });
    }
    await invalidateTasksCache();
    track('DELETE', '/api/tasks/:id', 204);
    res.status(204).send();
  } catch (err) {
    track('DELETE', '/api/tasks/:id', 500);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;