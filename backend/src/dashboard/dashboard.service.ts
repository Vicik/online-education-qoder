import { Injectable } from '@nestjs/common';
import { toShanghaiISO } from '../common/utils/time.util';
import { PrismaService } from '../prisma/prisma.service';

// 工作台统计响应：与 openapi DashboardStats 一致
export interface DashboardStats {
  userCount: number;
  courseCount: number;
  publishedCourseCount: number;
  orderCount: number;
  paidOrderCount: number;
  revenueCents: number;
  refundedOrderCount: number;
  ongoingGrouponCount: number;
  ongoingFlashSaleCount: number;
}

// 工作台单日趋势：date 为上海自然日
export interface DashboardTrendPoint {
  date: string;
  newUsers: number;
  paidOrderCount: number;
  paidAmountCents: number;
}

// 工作台近 15 个完整自然日（不含今日）趋势响应：日期升序且缺失日补 0
export interface DashboardTrends {
  days: DashboardTrendPoint[];
}

// 用户聚合行：数据库按日分组结果
interface UserTrendRow {
  date: string;
  newUsers: number;
}

// 已支付订单聚合行：数据库按日分组结果
interface OrderTrendRow {
  date: string;
  paidOrderCount: number;
  paidAmountCents: number;
}

// 趋势窗口天数：不含今天，取昨天及之前共 15 个完整自然日
const TREND_DAYS = 15;

// 日期（YYYY-MM-DD）平移天数：按 UTC 日历运算，避免运行环境时区干扰
function shiftDate(date: string, deltaDays: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + deltaDays))
    .toISOString()
    .slice(0, 10);
}

// 工作台统计服务：一次事务内聚合并发八项口径
@Injectable()
export class DashboardService {
  // 构造函数：注入 Prisma
  constructor(private readonly prisma: PrismaService) {}

  // 统计总数、今日已支付/收入/退款；进行中活动要求状态 ongoing 且未过期
  async stats(now: Date = new Date()): Promise<DashboardStats> {
    // 上海时区今天（YYYY-MM-DD）
    const today = toShanghaiISO(now).slice(0, 10);
    // 上海今日与明日日界对应的 UTC 瞬时
    const todayStart = new Date(`${today}T00:00:00+08:00`);
    const tomorrowStart = new Date(`${shiftDate(today, 1)}T00:00:00+08:00`);
    // 同一事务快照内取数，避免口径时间点不一致
    const [
      userCount,
      courseCount,
      publishedCourseCount,
      orderCount,
      paidOrderCount,
      revenue,
      refundedOrderCount,
      ongoingGrouponCount,
      ongoingFlashSaleCount,
    ] = await this.prisma.$transaction([
      // 用户仅统计普通角色（含停用）
      this.prisma.user.count({ where: { role: 'user' } }),
      // 课程总数（全部状态）
      this.prisma.course.count(),
      // 已发布课程
      this.prisma.course.count({ where: { status: 'published' } }),
      // 订单总数（全部状态）
      this.prisma.order.count(),
      // 今日已支付订单：按支付时间归入上海今日，当日取消/退款不计入
      this.prisma.order.count({
        where: {
          status: 'paid',
          paidAt: { gte: todayStart, lt: tomorrowStart },
        },
      }),
      // 今日已支付订单实付额之和
      this.prisma.order.aggregate({
        _sum: { paidCents: true },
        where: {
          status: 'paid',
          paidAt: { gte: todayStart, lt: tomorrowStart },
        },
      }),
      // 今日退款订单：按支付台账的退款时间归入上海今日
      this.prisma.order.count({
        where: {
          status: 'refunded',
          payment: { refundedAt: { gte: todayStart, lt: tomorrowStart } },
        },
      }),
      // 进行中拼团：状态 ongoing 且未过期
      this.prisma.grouponActivity.count({
        where: { status: 'ongoing', endAt: { gt: now } },
      }),
      // 进行中秒杀：状态 ongoing 且未过期
      this.prisma.flashSaleActivity.count({
        where: { status: 'ongoing', endAt: { gt: now } },
      }),
    ]);

    return {
      userCount,
      courseCount,
      publishedCourseCount,
      orderCount,
      paidOrderCount,
      revenueCents: revenue._sum.paidCents ?? 0,
      refundedOrderCount,
      ongoingGrouponCount,
      ongoingFlashSaleCount,
    };
  }

  // 近 15 个完整自然日（不含今日）新增用户与已支付订单趋势：按上海自然日切分并补零
  async trends(now: Date = new Date()): Promise<DashboardTrends> {
    // 上海时区今天（YYYY-MM-DD）
    const today = toShanghaiISO(now).slice(0, 10);
    // 窗口首日（15 天前）与窗口上界（今日 00:00，开区间以排除今日）
    const firstDay = shiftDate(today, -TREND_DAYS);
    // 上海日界对应的 UTC 瞬时
    const start = new Date(`${firstDay}T00:00:00+08:00`);
    const end = new Date(`${today}T00:00:00+08:00`);

    // 同一事务快照内聚合用户与已支付订单，避免两次查询时间点不一致
    const [userRows, orderRows] = await this.prisma.$transaction([
      // 普通用户按上海自然日计数（列存储 UTC 墙钟，显式换算避免依赖会话时区）
      this.prisma.$queryRaw<UserTrendRow[]>`
        SELECT to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS date,
               count(*)::int AS "newUsers"
        FROM users
        WHERE role = 'user'
          AND "createdAt" >= (${start} AT TIME ZONE 'UTC')
          AND "createdAt" < (${end} AT TIME ZONE 'UTC')
        GROUP BY 1`,
      // 已支付订单按支付日计数并汇总实付额（分）：
      // 后续日期取消/退款不回溯修改支付日数据；当日支付又当日取消/退款则剔除
      this.prisma.$queryRaw<OrderTrendRow[]>`
        SELECT to_char("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD') AS date,
               count(*)::int AS "paidOrderCount",
               coalesce(sum("paidCents"), 0)::int AS "paidAmountCents"
        FROM orders
        WHERE "paidAt" IS NOT NULL
          AND "paidAt" >= (${start} AT TIME ZONE 'UTC')
          AND "paidAt" < (${end} AT TIME ZONE 'UTC')
          AND (
            status = 'paid'
            OR to_char("updatedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD')
               > to_char("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD')
          )
        GROUP BY 1`,
    ]);

    // 日期 → 当日新增用户数
    const usersByDate = new Map(
      userRows.map((row) => [row.date, row.newUsers]),
    );
    // 日期 → 当日已支付订单聚合
    const ordersByDate = new Map(orderRows.map((row) => [row.date, row]));

    // 逐日补零，保证 15 项且按日期升序
    const days: DashboardTrendPoint[] = [];
    for (let offset = 0; offset < TREND_DAYS; offset += 1) {
      // 当前遍历的自然日
      const date = shiftDate(firstDay, offset);
      // 当日订单聚合（可能无数据）
      const order = ordersByDate.get(date);
      days.push({
        date,
        newUsers: usersByDate.get(date) ?? 0,
        paidOrderCount: order?.paidOrderCount ?? 0,
        paidAmountCents: order?.paidAmountCents ?? 0,
      });
    }

    return { days };
  }
}
