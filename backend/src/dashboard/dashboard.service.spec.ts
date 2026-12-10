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
  it('按口径聚合八项统计', async () => {
    const { prisma, service } = setup();
    prisma.user.count.mockResolvedValue(12);
    prisma.course.count.mockResolvedValueOnce(5).mockResolvedValueOnce(3);
    prisma.order.count.mockResolvedValueOnce(9).mockResolvedValueOnce(4);
    prisma.order.aggregate.mockResolvedValue({
      _sum: { paidCents: 12345 },
    });
    prisma.grouponActivity.count.mockResolvedValue(2);
    prisma.flashSaleActivity.count.mockResolvedValue(1);

    await expect(service.stats()).resolves.toEqual({
      userCount: 12,
      courseCount: 5,
      publishedCourseCount: 3,
      orderCount: 9,
      paidOrderCount: 4,
      revenueCents: 12345,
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
    // 订单总数与已支付数
    expect(prisma.order.count).toHaveBeenNthCalledWith(1);
    expect(prisma.order.count).toHaveBeenNthCalledWith(2, {
      where: { status: 'paid' },
    });
    // 收入为已支付订单实付额之和
    expect(prisma.order.aggregate).toHaveBeenCalledWith({
      _sum: { paidCents: true },
      where: { status: 'paid' },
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
  it('返回上海时区连续 15 天并补齐缺失日期', async () => {
    const { prisma, service } = setup();
    prisma.$queryRaw
      .mockResolvedValueOnce([
        { date: '2026-12-10', newUsers: 2 },
        { date: '2026-11-27', newUsers: 1 },
      ])
      .mockResolvedValueOnce([
        { date: '2026-12-10', paidOrderCount: 3, paidAmountCents: 12345 },
      ]);

    const result = await service.trends(new Date('2026-12-10T02:00:00Z'));

    expect(result.days).toHaveLength(15);
    expect(result.days[0]).toEqual({
      date: '2026-11-26',
      newUsers: 0,
      paidOrderCount: 0,
      paidAmountCents: 0,
    });
    expect(result.days[1]).toMatchObject({ date: '2026-11-27', newUsers: 1 });
    expect(result.days[14]).toEqual({
      date: '2026-12-10',
      newUsers: 2,
      paidOrderCount: 3,
      paidAmountCents: 12345,
    });

    // 上海日界转 UTC：窗口为 11-26 00:00 至 12-11 00:00
    const calls = prisma.$queryRaw.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][1]).toEqual(new Date('2026-11-25T16:00:00.000Z'));
    expect(calls[0][2]).toEqual(new Date('2026-12-10T16:00:00.000Z'));
  });

  it('跨月跨年窗口日期连续', async () => {
    const { prisma, service } = setup();
    prisma.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const result = await service.trends(new Date('2026-01-05T00:30:00Z'));

    expect(result.days).toHaveLength(15);
    expect(result.days[0].date).toBe('2025-12-22');
    expect(result.days[14].date).toBe('2026-01-05');
    expect(new Set(result.days.map((day) => day.date)).size).toBe(15);
  });

  it('UTC 16:00 后按上海时间进入新的一天', async () => {
    const { prisma, service } = setup();
    prisma.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    const result = await service.trends(new Date('2026-12-10T16:00:00Z'));

    expect(result.days[0].date).toBe('2026-11-27');
    expect(result.days[14].date).toBe('2026-12-11');
  });
});
