import { buildOrderTrendOption, buildUserTrendOption } from '@/features/admin/dashboard/trends/options';
import type { DashboardTrendPoint } from '@/api/types';

const DAYS: DashboardTrendPoint[] = [
  {
    date: '2026-11-26',
    newUsers: 2,
    paidOrderCount: 1,
    paidAmountCents: 12345,
  },
  {
    date: '2026-11-27',
    newUsers: 0,
    paidOrderCount: 0,
    paidAmountCents: 0,
  },
  {
    date: '2026-11-28',
    newUsers: 5,
    paidOrderCount: 3,
    paidAmountCents: 99900,
  },
];

const COLORS = { primary: '#1677ff', success: '#52c41a' };

describe('buildUserTrendOption', () => {
  it('日期转 MM-DD，折线展示每日新增用户', () => {
    const option = buildUserTrendOption(DAYS, COLORS);

    expect(option).toMatchObject({
      color: [COLORS.primary],
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: ['11-26', '11-27', '11-28'],
      },
      yAxis: { type: 'value', minInterval: 1 },
      series: [
        {
          name: '新增用户',
          type: 'line',
          data: [2, 0, 5],
        },
      ],
    });

    const tooltip = option.tooltip as {
      valueFormatter?: (value: unknown) => string;
    };
    expect(tooltip.valueFormatter?.(2)).toBe('2 人');
  });
});

describe('buildOrderTrendOption', () => {
  it('双轴柱状图展示已支付订单数与实付金额（分）', () => {
    const option = buildOrderTrendOption(DAYS, COLORS);

    expect(option).toMatchObject({
      color: [COLORS.primary, COLORS.success],
      legend: { data: ['已支付订单', '实付金额（元）'] },
      xAxis: { type: 'category', data: ['11-26', '11-27', '11-28'] },
      yAxis: [
        { type: 'value', name: '笔', minInterval: 1 },
        { type: 'value', name: '元' },
      ],
      series: [
        {
          name: '已支付订单',
          type: 'bar',
          yAxisIndex: 0,
          data: [1, 0, 3],
        },
        {
          name: '实付金额（元）',
          type: 'bar',
          yAxisIndex: 1,
          data: [12345, 0, 99900],
        },
      ],
    });

    const series = option.series as Array<{
      tooltip?: { valueFormatter?: (value: unknown) => string };
    }>;
    expect(series[0].tooltip?.valueFormatter?.(1)).toBe('1 笔');
    expect(series[1].tooltip?.valueFormatter?.(12345)).toBe('¥123.45');

    const amountAxis = (
      option.yAxis as Array<{
        axisLabel?: { formatter?: (value: unknown) => string };
      }>
    )[1];
    expect(amountAxis.axisLabel?.formatter?.(12345)).toBe('123.45');
  });
});
