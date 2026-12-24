import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { sessionMiddleware } from '../../src/auth/session.middleware';
import { loadConfig } from '../../src/config/configuration';
import { toShanghaiISO } from '../../src/common/utils/time.util';
import { TrimmingValidationPipe } from '../../src/common/validation/trimming-validation.pipe';
import { RedisService } from '../../src/redis/redis.service';
import { DEMO_ADMIN } from '../../prisma/seed-data';

describe('工作台统计（CI 集成，基于种子）', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    const config = loadConfig();
    const redis = app.get(RedisService);
    // 与 main.ts 一致：路由注册前挂载会话中间件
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

    prisma = new PrismaClient();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  // 管理员登录，返回保持会话的 agent
  const adminAgent = async () => {
    // 保持 Cookie 的请求代理
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email: DEMO_ADMIN.email, password: DEMO_ADMIN.password })
      .expect(200);
    return agent;
  };

  it('管理员获取九项统计且均为非负整数', async () => {
    const agent = await adminAgent();

    const res = await agent.get('/api/v1/admin/dashboard/stats').expect(200);
    // 统计字段：与 openapi DashboardStats 一致
    const stats = res.body.data;
    expect(Object.keys(stats).sort()).toEqual(
      [
        'courseCount',
        'ongoingFlashSaleCount',
        'ongoingGrouponCount',
        'orderCount',
        'paidOrderCount',
        'publishedCourseCount',
        'refundedOrderCount',
        'revenueCents',
        'userCount',
      ].sort(),
    );
    for (const value of Object.values(stats)) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value as number).toBeGreaterThanOrEqual(0);
    }

    // 与数据库直接计数一致（用户仅普通角色、课程已发布数、今日已支付）
    expect(stats.userCount).toBe(
      await prisma.user.count({ where: { role: 'user' } }),
    );
    expect(stats.publishedCourseCount).toBe(
      await prisma.course.count({ where: { status: 'published' } }),
    );
    // 今日上海日界
    const today = toShanghaiISO(new Date()).slice(0, 10);
    const todayStart = new Date(`${today}T00:00:00+08:00`);
    const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    const todayPaidWhere = {
      status: 'paid' as const,
      paidAt: { gte: todayStart, lt: tomorrowStart },
    };
    expect(stats.paidOrderCount).toBe(
      await prisma.order.count({ where: todayPaidWhere }),
    );
    const todayRevenue = await prisma.order.aggregate({
      _sum: { paidCents: true },
      where: todayPaidWhere,
    });
    expect(stats.revenueCents).toBe(todayRevenue._sum.paidCents ?? 0);
    expect(stats.refundedOrderCount).toBe(
      await prisma.order.count({
        where: {
          status: 'refunded',
          payment: { refundedAt: { gte: todayStart, lt: tomorrowStart } },
        },
      }),
    );
  });

  it('管理员获取不含今日的近 15 天趋势且末日数据与数据库一致', async () => {
    const agent = await adminAgent();

    const res = await agent.get('/api/v1/admin/dashboard/trends').expect(200);
    // 15 个连续自然日，末项为上海昨天（不含今日）
    const days = res.body.data.days;
    expect(days).toHaveLength(15);
    for (let i = 1; i < days.length; i += 1) {
      const prev = new Date(`${days[i - 1].date}T00:00:00Z`).getTime();
      const curr = new Date(`${days[i].date}T00:00:00Z`).getTime();
      expect(curr - prev).toBe(24 * 60 * 60 * 1000);
    }
    const yesterday = toShanghaiISO(
      new Date(Date.now() - 24 * 60 * 60 * 1000),
    ).slice(0, 10);
    expect(days[14].date).toBe(yesterday);
    // 字段均为非负整数
    for (const day of days) {
      expect(day.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const key of [
        'newUsers',
        'paidOrderCount',
        'paidAmountCents',
      ] as const) {
        expect(Number.isInteger(day[key])).toBe(true);
        expect(day[key]).toBeGreaterThanOrEqual(0);
      }
    }
    // 末日口径与数据库直查一致（上海日界，按支付时间归日）
    const start = new Date(`${yesterday}T00:00:00+08:00`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    expect(days[14].newUsers).toBe(
      await prisma.user.count({
        where: { role: 'user', createdAt: { gte: start, lt: end } },
      }),
    );
    expect(days[14].paidOrderCount).toBe(
      await prisma.order.count({
        where: { status: 'paid', paidAt: { gte: start, lt: end } },
      }),
    );
    const revenue = await prisma.order.aggregate({
      _sum: { paidCents: true },
      where: { status: 'paid', paidAt: { gte: start, lt: end } },
    });
    expect(days[14].paidAmountCents).toBe(revenue._sum.paidCents ?? 0);
  });

  it('普通用户访问 403（code=2002）', async () => {
    // 唯一邮箱：避免演示账号数据漂移影响
    const email = `dashboard-${Date.now()}@test.com`;
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email,
        password: 'abc12345',
        confirmPassword: 'abc12345',
        nickname: '工作台测试',
      })
      .expect(201);

    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/auth/login')
      .send({ email, password: 'abc12345' })
      .expect(200);

    const res = await agent.get('/api/v1/admin/dashboard/stats').expect(403);
    expect(res.body.code).toBe(2002);

    const trendsRes = await agent
      .get('/api/v1/admin/dashboard/trends')
      .expect(403);
    expect(trendsRes.body.code).toBe(2002);
  });
});
