import { PrismaService } from '../prisma/prisma.service';
import { DashboardService } from './dashboard.service';

// 构造统计服务与 Prisma 桩
function setup() {
  const prisma = {
    user: { count: jest.fn() },
    course: { count: jest.fn() },
    order: { count: jest.fn(), aggregate: jest.fn() },
    grouponActivity: { count: jest.fn() },
    flashSaleActivity: { count: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  // 数组形式的 $transaction：按顺序执行并返回结果
  prisma.$transaction.mockImplementation(
    async (operations: Array<Promise<unknown>>) => Promise.all(operations),
  );
  const service = new DashboardService(prisma as unknown as PrismaService);
  return { prisma, service };
}

describe('DashboardService.stats', () => {
  it('按口径聚合统计，已支付/收入/退款仅统计今日实时数据', async () => {
    const { prisma, service } = setup();
    prisma.user.count.mockResolvedValue(12);
    prisma.course.count.mockResolvedValueOnce(5).mockResolvedValueOnce(3);
    prisma.order.count
      .mockResolvedValueOnce(9)
      .mockResolvedValueOnce(4)
      .mockResolvedValueOnce(2);
    prisma.order.aggregate.mockResolvedValue({
      _sum: { paidCents: 12345 },
    });
    prisma.grouponActivity.count.mockResolvedValue(2);
    prisma.flashSaleActivity.count.mockResolvedValue(1);

    await expect(
      service.stats(new Date('2026-12-10T02:00:00Z')),
    ).resolves.toEqual({
      userCount: 12,
      courseCount: 5,
      publishedCourseCount: 3,
      orderCount: 9,
      paidOrderCount: 4,
      revenueCents: 12345,
      refundedOrderCount: 2,
      ongoingGrouponCount: 2,
      ongoingFlashSaleCount: 1,
    });

    // 用户仅统计普通角色
    expect(prisma.user.count).toHaveBeenCalledWith({
      where: { role: 'user' },
    });
    // 课程总数与已发布数
    expect(prisma.course.count).toHaveBeenNthCalledWith(1);
    expect(prisma.course.count).toHaveBeenNthCalledWith(2, {
      where: { status: 'published' },
    });
    // 今日上海日界：12-10 00:00+08 至 12-11 00:00+08
    const todayWhere = {
      status: 'paid',
      paidAt: {
        gte: new Date('2026-12-09T16:00:00.000Z'),
        lt: new Date('2026-12-10T16:00:00.000Z'),
      },
    };
    // 订单总数与今日已支付数
    expect(prisma.order.count).toHaveBeenNthCalledWith(1);
    expect(prisma.order.count).toHaveBeenNthCalledWith(2, {
      where: todayWhere,
    });
    // 今日收入为今日已支付订单实付额之和
    expect(prisma.order.aggregate).toHaveBeenCalledWith({
      _sum: { paidCents: true },
      where: todayWhere,
    });
    // 今日退款订单按支付台账退款时间归入上海今日
    expect(prisma.order.count).toHaveBeenNthCalledWith(3, {
      where: {
        status: 'refunded',
        payment: {
          refundedAt: {
            gte: new Date('2026-12-09T16:00:00.000Z'),
            lt: new Date('2026-12-10T16:00:00.000Z'),
          },
        },
      },
    });
    // 进行中活动：状态 ongoing 且未过期
    expect(prisma.grouponActivity.count).toHaveBeenCalledWith({
      where: { status: 'ongoing', endAt: { gt: expect.any(Date) } },
    });
    expect(prisma.flashSaleActivity.count).toHaveBeenCalledWith({
      where: { status: 'ongoing', endAt: { gt: expect.any(Date) } },
    });
  });

  it('空表时收入为 0 而非 null', async () => {
    const { prisma, service } = setup();
    prisma.user.count.mockResolvedValue(0);
    prisma.course.count.mockResolvedValue(0);
    prisma.order.count.mockResolvedValue(0);
    prisma.order.aggregate.mockResolvedValue({ _sum: { paidCents: null } });
    prisma.grouponActivity.count.mockResolvedValue(0);
    prisma.flashSaleActivity.count.mockResolvedValue(0);

    await expect(service.stats()).resolves.toMatchObject({
      revenueCents: 0,
    });
  });
});

describe('DashboardService.trends', () => {
  it('返回上海时区不含今日的连续 15 天并补齐缺失日期', async () => {
    const { prisma, service } = setup();
    prisma.$queryRaw
      .mockResolvedValueOnce([
        { date: '2026-12-09', newUsers: 2 },
        { date: '2026-11-26', newUsers: 1 },
      ])
      .mockResolvedValueOnce([
        { date: '2026-12-09', paidOrderCount: 3, paidAmountCents: 12345 },
      ]);

    const result = await service.trends(new Date('2026-12-10T02:00:00Z'));

    expect(result.days).toHaveLength(15);
    expect(result.days[0]).toEqual({
      date: '2026-11-25',
      newUsers: 0,
      paidOrderCount: 0,
      paidAmountCents: 0,
    });
    expect(result.days[1]).toMatchObject({ date: '2026-11-26', newUsers: 1 });
    expect(result.days[14]).toEqual({
      date: '2026-12-09',
      newUsers: 2,
      paidOrderCount: 3,
      paidAmountCents: 12345,
    });

    // 上海日界转 UTC：窗口为 11-25 00:00 至 12-10 00:00（不含今日）
    const calls = prisma.$queryRaw.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][1]).toEqual(new Date('2026-11-24T16:00:00.000Z'));
    expect(calls[0][2]).toEqual(new Date('2026-12-09T16:00:00.000Z'));
    expect(calls[1][1]).toEqual(new Date('2026-11-24T16:00:00.000Z'));
    expect(calls[1][2]).toEqual(new Date('2026-12-09T16:00:00.000Z'));

    // 订单按支付日归集：后续取消/退款保留、当日取消/退款剔除
    const orderSql = (calls[1][0] as unknown as string[]).join('');
    expect(orderSql).toContain('"paidAt"');
    expect(orderSql).toContain("status = 'paid'");
    expect(orderSql).toContain('"updatedAt"');
  });

  it('跨月跨年窗口日期连续且不含今日', async () => {
    const { prisma, service } = setup();
    prisma.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const result = await service.trends(new Date('2026-01-05T00:30:00Z'));

    expect(result.days).toHaveLength(15);
    expect(result.days[0].date).toBe('2025-12-21');
    expect(result.days[14].date).toBe('2026-01-04');
    expect(new Set(result.days.map((day) => day.date)).size).toBe(15);
  });

  it('UTC 16:00 后按上海时间进入新的一天', async () => {
    const { prisma, service } = setup();
    prisma.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const result = await service.trends(new Date('2026-12-10T16:00:00Z'));

    expect(result.days[0].date).toBe('2026-11-26');
    expect(result.days[14].date).toBe('2026-12-10');
  });
});
