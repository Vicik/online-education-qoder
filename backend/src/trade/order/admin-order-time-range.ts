import { toShanghaiISO } from '../../common/utils/time.util';
import { AdminOrderTimeRange } from '../dto/admin-order-query.dto';

// 管理端订单时间窗口：UTC 瞬时起止（start 含、end 不含）
export interface AdminOrderWindow {
  // 窗口起点（含）；olderThanMonth 时为「早于」的边界
  start?: Date;
  // 窗口上界（不含）；olderThanMonth 不设置
  end?: Date;
}

// 按上海日期字符串偏移指定自然日，返回 YYYY-MM-DD
function shiftDate(date: string, deltaDays: number): string {
  // 拆解年月日，避免依赖本地时区
  const [year, month, day] = date.split('-').map(Number);
  // 以 UTC 日历做日期加减，规避夏令时影响
  return new Date(Date.UTC(year, month - 1, day + deltaDays))
    .toISOString()
    .slice(0, 10);
}

// 计算管理端订单查询的上海自然日窗口，统一用于 createdAt 比较
export function resolveAdminOrderWindow(
  now: Date, // 当前时刻
  range: AdminOrderTimeRange | undefined, // 时间范围枚举
): AdminOrderWindow {
  // 不传或全部时间：不设边界
  if (!range || range === AdminOrderTimeRange.ALL) {
    return {};
  }
  // 上海时区今天（YYYY-MM-DD）
  const today = toShanghaiISO(now).slice(0, 10);
  // 近 30 个自然日窗口首日：近一个月与一个月以上共用，保证两档互斥连续
  const monthFirstDay = shiftDate(today, -29);
  // 一个月以上：仅查早于近 30 天窗口起点的历史订单
  if (range === AdminOrderTimeRange.OLDER_THAN_MONTH) {
    return { start: new Date(`${monthFirstDay}T00:00:00+08:00`) };
  }
  // 各滚动窗口首日相对今天的偏移天数
  const offsetDays =
    range === AdminOrderTimeRange.WEEK
      ? -6
      : range === AdminOrderTimeRange.LAST_15_DAYS
        ? -14
        : -29;
  // 窗口首日与后一日（开区间上界，避免漏掉当日订单）
  const firstDay = shiftDate(today, offsetDays);
  const nextDay = shiftDate(today, 1);
  // 上海日界对应的 UTC 瞬时
  return {
    start: new Date(`${firstDay}T00:00:00+08:00`),
    end: new Date(`${nextDay}T00:00:00+08:00`),
  };
}
