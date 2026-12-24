import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { sessionMiddleware } from '../../src/auth/session.middleware';
import { loadConfig } from '../../src/config/configuration';
import { toShanghaiISO } from '../../src/common/utils/time.util';
import { TrimmingValidationPipe } from '../../src/common/validation/trimming-validation.pipe';
import { RedisService } from '../../src/redis/redis.service';
import { DEMO_ADMIN, DEMO_USER } from '../../prisma/seed-data';

interface AdminOrderItem {
  id: number;
  orderNo: string;
  courseName: string;
  status: string;
  createdAt: string;
  user: { id: number; email: string; nickname: string };
}

describe('管理端订单查询与详情（CI 集成，基于种子）', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    const config = loadConfig();
    const redis = app.get(RedisService);
    app.use(sessionMiddleware(config, () => redis.getClient()));
    app.useGlobalPipes(
      new TrimmingValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const loginAgent = async (email: string, password: string) => {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    return agent;
  };

  it('管理员可分页查询全部订单，按 createdAt 降序且携带用户信息', async () => {
    const agent = await loginAgent(DEMO_ADMIN.email, DEMO_ADMIN.password);
    const res = await agent
      .get('/api/v1/admin/orders?page=1&pageSize=100')
      .expect(200);

    const data = res.body.data;
    expect(data).toMatchObject({ page: 1, pageSize: 100 });
    expect(Array.isArray(data.items)).toBe(true);
    expect(typeof data.total).toBe('number');
    const items = data.items as AdminOrderItem[];
    for (let i = 1; i < items.length; i += 1) {
      expect(Date.parse(items[i - 1].createdAt)).toBeGreaterThanOrEqual(
        Date.parse(items[i].createdAt),
      );
    }
    if (items.length > 0) {
      expect(items[0].user).toEqual(
        expect.objectContaining({
          id: expect.any(Number),
          email: expect.any(String),
          nickname: expect.any(String),
        }),
      );
    }
  });

  it('课程名称模糊匹配、昵称匹配与状态筛选可组合生效', async () => {
    const agent = await loginAgent(DEMO_ADMIN.email, DEMO_ADMIN.password);
    const all = await agent
      .get('/api/v1/admin/orders?page=1&pageSize=100')
      .expect(200);
    const allItems = all.body.data.items as AdminOrderItem[];
    const expected = allItems.filter(
      (item) =>
        item.courseName.includes('TypeScript') &&
        item.user.nickname.includes(DEMO_USER.nickname) &&
        item.status === 'paid',
    );

    const res = await agent
      .get(
        `/api/v1/admin/orders?courseName=TypeScript&username=${encodeURIComponent(DEMO_USER.nickname)}&status=paid&pageSize=100`,
      )
      .expect(200);

    expect(res.body.data.total).toBe(expected.length);
    expect(
      (res.body.data.items as AdminOrderItem[]).map((item) => item.orderNo),
    ).toEqual(expected.map((item) => item.orderNo));
  });

  it('时间范围筛选按 createdAt 与上海自然日窗口生效', async () => {
    const agent = await loginAgent(DEMO_ADMIN.email, DEMO_ADMIN.password);
    const all = await agent
      .get('/api/v1/admin/orders?page=1&pageSize=100')
      .expect(200);
    const allItems = all.body.data.items as AdminOrderItem[];

    const today = toShanghaiISO(new Date()).slice(0, 10);
    const shiftDate = (date: string, delta: number) =>
      new Date(
        Date.UTC(
          Number(date.slice(0, 4)),
          Number(date.slice(5, 7)) - 1,
          Number(date.slice(8, 10)) + delta,
        ),
      )
        .toISOString()
        .slice(0, 10);
    const monthStart = Date.parse(`${shiftDate(today, -29)}T00:00:00+08:00`);
    const weekStart = Date.parse(`${shiftDate(today, -6)}T00:00:00+08:00`);
    const nextDay = Date.parse(`${shiftDate(today, 1)}T00:00:00+08:00`);

    const expectedWeek = allItems.filter(
      (item) =>
        Date.parse(item.createdAt) >= weekStart &&
        Date.parse(item.createdAt) < nextDay,
    );
    const expectedOlder = allItems.filter(
      (item) => Date.parse(item.createdAt) < monthStart,
    );

    const week = await agent
      .get('/api/v1/admin/orders?timeRange=week&pageSize=100')
      .expect(200);
    expect(week.body.data.total).toBe(expectedWeek.length);

    const older = await agent
      .get('/api/v1/admin/orders?timeRange=olderThanMonth&pageSize=100')
      .expect(200);
    expect(older.body.data.total).toBe(expectedOlder.length);
  });

  it('分页返回不重复且 total 与全量一致', async () => {
    const agent = await loginAgent(DEMO_ADMIN.email, DEMO_ADMIN.password);
    const all = await agent
      .get('/api/v1/admin/orders?pageSize=100')
      .expect(200);
    const first = await agent
      .get('/api/v1/admin/orders?page=1&pageSize=1')
      .expect(200);
    const second = await agent
      .get('/api/v1/admin/orders?page=2&pageSize=1')
      .expect(200);

    expect(first.body.data.total).toBe(all.body.data.total);
    expect(second.body.data.total).toBe(all.body.data.total);
    expect(first.body.data.items).toHaveLength(1);
    expect(first.body.data.items[0].id).not.toBe(second.body.data.items[0].id);
  });

  it('管理员订单详情与列表一致；不存在返回 404', async () => {
    const agent = await loginAgent(DEMO_ADMIN.email, DEMO_ADMIN.password);
    const list = await agent
      .get('/api/v1/admin/orders?page=1&pageSize=1')
      .expect(200);
    const first = (list.body.data.items as AdminOrderItem[])[0];

    const detail = await agent
      .get(`/api/v1/admin/orders/${first.id}`)
      .expect(200);
    expect(detail.body.data).toMatchObject({
      id: first.id,
      orderNo: first.orderNo,
      courseName: first.courseName,
      user: first.user,
    });

    await agent.get('/api/v1/admin/orders/999999999').expect(404);
  });

  it('非法筛选参数返回 400；普通用户 403；游客 401', async () => {
    const admin = await loginAgent(DEMO_ADMIN.email, DEMO_ADMIN.password);
    await admin.get('/api/v1/admin/orders?timeRange=invalid').expect(400);

    const user = await loginAgent(DEMO_USER.email, DEMO_USER.password);
    await user.get('/api/v1/admin/orders').expect(403);
    await user.get('/api/v1/admin/orders/1').expect(403);

    await request(app.getHttpServer()).get('/api/v1/admin/orders').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/orders/1')
      .expect(401);
  });
});
