import { Hono } from 'hono';
import { accessSubject, isLocalDevRequest } from './auth';
import { ApiError, type AppEnv } from './common';
import { recurring } from './recurring';
import { runDue, taipeiDate } from './monthly';
import { tags } from './tags';
import { banks } from './banks';
import { entries } from './entries';
import { settings } from './settings';
import { authorizationRoutes } from './mcp-oauth';

export function createApp(resolveSubject: typeof accessSubject = accessSubject) {
  const app = new Hono<AppEnv>();
  app.route('/', authorizationRoutes(resolveSubject));

  app.use('/api/v1/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(c.req.method)) {
      const origin = c.req.header('Origin');
      const localOrigin = isLocalDevRequest(c.req.raw, c.env) ? c.env.LOCAL_DEV_ORIGIN : undefined;
      const localhostOrigin = localOrigin?.replace('://127.0.0.1:', '://localhost:');
      if (!origin || (origin !== new URL(c.req.url).origin
        && origin !== localOrigin && origin !== localhostOrigin)) {
        throw new ApiError(400, 'INVALID_INPUT', '來源網域不正確');
      }
    }
    const subject = await resolveSubject(c.req.raw, c.env);
    if (c.req.method === 'GET' && c.req.path === '/api/v1/entries') {
      c.set('accessSubject', subject);
      await next();
      return;
    }
    const account = await c.env.DB.prepare('SELECT id FROM accounts WHERE access_subject = ?')
      .bind(subject).first<{ id: string }>();
    if (!account) throw new ApiError(403, 'ACCOUNT_NOT_LINKED', '帳本尚未綁定');
    c.set('accountId', account.id);
    await next();
  });

  app.get('/api/v1/me', (c) => c.json({ account: { id: c.get('accountId') } }));
  app.route('/api/v1', tags);
  app.route('/api/v1', entries);
  app.route('/api/v1', banks);
  app.route('/api/v1', settings);
  app.route('/api/v1', recurring);

  app.notFound((c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ error: { code: 'NOT_FOUND', message: '資料不存在' } }, 404);
  });
  app.onError((err, c) => {
    c.header('Cache-Control', 'no-store');
    if (err instanceof ApiError) {
      return c.json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } }, err.status);
    }
    console.error('Unexpected API error');
    return c.json({ error: { code: 'INTERNAL_ERROR', message: '伺服器發生錯誤' } }, 500);
  });

  return app;
}

const app = createApp();
export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: AppEnv['Bindings']) {
    const date = taipeiDate(controller.scheduledTime);
    await runDue(env.DB, date);
    await env.DB.prepare(`INSERT INTO recurring_job_status(id, scheduled_at_ms, completed_at_ms)
      VALUES(1, ?, ?) ON CONFLICT(id) DO UPDATE SET
        scheduled_at_ms=excluded.scheduled_at_ms, completed_at_ms=excluded.completed_at_ms
      WHERE excluded.scheduled_at_ms>recurring_job_status.scheduled_at_ms`)
      .bind(controller.scheduledTime, Date.now()).run();
  },
};
