import type { BarSeriesOption, LineSeriesOption } from 'echarts/charts';
import type {
  GridComponentOption,
  LegendComponentOption,
  TooltipComponentOption,
} from 'echarts/components';
import type { ComposeOption } from 'echarts/core';
import type { DashboardTrendPoint } from '@/api/types';
import { formatCents } from '@/lib/money';

// 图表配置：仅组合已注册的折线/柱状图与网格、提示、图例组件
export type TrendChartOption = ComposeOption<
  | BarSeriesOption
  | LineSeriesOption
  | GridComponentOption
  | LegendComponentOption
  | TooltipComponentOption
>;

// 图表配色：取管理端主题主色与成功色
export interface TrendChartColors {
  primary: string;
  success: string;
}

// 自然日（YYYY-MM-DD）→ 轴标签 MM-DD
function toAxisLabel(date: string): string {
  return date.slice(5);
}

// 公共网格：为轴标签与图例预留空间
const GRID = {
  left: 8,
  right: 16,
  top: 32,
  bottom: 8,
  containLabel: true,
} as const;

// 折线图：近 15 天新增用户
export function buildUserTrendOption(
  days: DashboardTrendPoint[],
  colors: TrendChartColors,
): TrendChartOption {
  return {
    color: [colors.primary],
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value) => `${value} 人`,
    },
    grid: GRID,
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: days.map((day) => toAxisLabel(day.date)),
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitLine: { lineStyle: { type: 'dashed' } },
    },
    series: [
      {
        name: '新增用户',
        type: 'line',
        symbolSize: 6,
        data: days.map((day) => day.newUsers),
        areaStyle: { opacity: 0.08 },
      },
    ],
  };
}

// 柱状图：近 15 天已支付订单数与实付金额（分）
export function buildOrderTrendOption(
  days: DashboardTrendPoint[],
  colors: TrendChartColors,
): TrendChartOption {
  return {
    color: [colors.primary, colors.success],
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { data: ['已支付订单', '实付金额（元）'], top: 0 },
    grid: GRID,
    xAxis: {
      type: 'category',
      data: days.map((day) => toAxisLabel(day.date)),
    },
    yAxis: [
      {
        type: 'value',
        name: '笔',
        minInterval: 1,
        splitLine: { lineStyle: { type: 'dashed' } },
      },
      {
        type: 'value',
        name: '元',
        axisLabel: { formatter: (value) => `${Number(value) / 100}` },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: '已支付订单',
        type: 'bar',
        yAxisIndex: 0,
        barMaxWidth: 18,
        data: days.map((day) => day.paidOrderCount),
        tooltip: { valueFormatter: (value) => `${value} 笔` },
      },
      {
        name: '实付金额（元）',
        type: 'bar',
        yAxisIndex: 1,
        barMaxWidth: 18,
        data: days.map((day) => day.paidAmountCents),
        tooltip: { valueFormatter: (value) => formatCents(Number(value)) },
      },
    ],
  };
}
