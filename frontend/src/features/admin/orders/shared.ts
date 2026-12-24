import type { AdminOrderTimeRange } from '@/api/admin/orders';
import type { Order } from '@/api/types';

// 时间范围下拉选项：默认全部时间，四档按 createdAt 与上海自然日窗口筛选
export const TIME_RANGE_OPTIONS: Array<{
  value: AdminOrderTimeRange;
  label: string;
}> = [
  { value: 'all', label: '全部时间' },
  { value: 'week', label: '近一周' },
  { value: 'last15days', label: '近15天' },
  { value: 'month', label: '近一个月' },
  { value: 'olderThanMonth', label: '一个月以上' },
];

// 订单状态下拉选项：all 表示不限制
export const STATUS_OPTIONS: Array<{
  value: Order['status'] | 'all';
  label: string;
}> = [
  { value: 'all', label: '全部状态' },
  { value: 'pending', label: '待支付' },
  { value: 'paid', label: '已支付' },
  { value: 'refunded', label: '已退款' },
  { value: 'cancelled', label: '已取消' },
];

// 购买方式文案映射
export const ACTIVITY_TYPE_LABEL: Record<string, string> = {
  normal: '普通购买',
  groupon: '拼团',
  flash_sale: '秒杀',
};
