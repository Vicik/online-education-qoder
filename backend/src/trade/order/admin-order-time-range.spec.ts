import { AdminOrderTimeRange } from '../dto/admin-order-query.dto';
import { resolveAdminOrderWindow } from './admin-order-time-range';

// 上海 2026-12-25 00:00（UTC 2026-12-24 16:00）作为固定时钟
const NOW = new Date('2026-12-24T16:00:00Z');

describe('resolveAdminOrderWindow（上海自然日窗口）', () => {
  it('未传或 all 时不设边界', () => {
    expect(resolveAdminOrderWindow(NOW, undefined)).toEqual({});
    expect(resolveAdminOrderWindow(NOW, AdminOrderTimeRange.ALL)).toEqual({});
  });

  it('week 为含今天的 7 个上海自然日', () => {
    expect(resolveAdminOrderWindow(NOW, AdminOrderTimeRange.WEEK)).toEqual({
      start: new Date('2026-12-18T16:00:00Z'),
      end: new Date('2026-12-25T16:00:00Z'),
    });
  });

  it('last15days 为含今天的 15 个上海自然日', () => {
    expect(
      resolveAdminOrderWindow(NOW, AdminOrderTimeRange.LAST_15_DAYS),
    ).toEqual({
      start: new Date('2026-12-10T16:00:00Z'),
      end: new Date('2026-12-25T16:00:00Z'),
    });
  });

  it('month 为含今天的 30 个上海自然日', () => {
    expect(resolveAdminOrderWindow(NOW, AdminOrderTimeRange.MONTH)).toEqual({
      start: new Date('2026-11-25T16:00:00Z'),
      end: new Date('2026-12-25T16:00:00Z'),
    });
  });

  it('olderThanMonth 仅返回早于近 30 天起点的边界，与 month 互斥连续', () => {
    const monthWindow = resolveAdminOrderWindow(NOW, AdminOrderTimeRange.MONTH);
    const olderWindow = resolveAdminOrderWindow(
      NOW,
      AdminOrderTimeRange.OLDER_THAN_MONTH,
    );
    expect(olderWindow).toEqual({ start: monthWindow.start });
    expect(olderWindow.end).toBeUndefined();
  });

  it('跨 2 月的 30 天窗口按上海日界正确回退', () => {
    const marchFirst = new Date('2026-02-28T16:00:00Z');
    expect(
      resolveAdminOrderWindow(marchFirst, AdminOrderTimeRange.MONTH),
    ).toEqual({
      start: new Date('2026-01-30T16:00:00Z'),
      end: new Date('2026-03-01T16:00:00Z'),
    });
  });
});
