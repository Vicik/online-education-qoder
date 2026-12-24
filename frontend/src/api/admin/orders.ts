import { request } from '../client';
import type { AdminOrder, Order, PageResult } from '../types';

// 管理端订单时间范围：全部时间 / 近一周 / 近15天 / 近一个月 / 一个月以上
export type AdminOrderTimeRange =
  | 'all'
  | 'week'
  | 'last15days'
  | 'month'
  | 'olderThanMonth';

// 管理端订单筛选条件：课程名、昵称、状态与时间范围
export interface AdminOrderFilters {
  courseName?: string;
  username?: string;
  status?: Order['status'];
  timeRange?: AdminOrderTimeRange;
}

// 管理端订单列表：支持筛选与分页，按 createdAt 降序
export function listAdminOrders(
  filters: AdminOrderFilters,
  page: number,
  pageSize: number,
): Promise<PageResult<AdminOrder>> {
  return request<PageResult<AdminOrder>>({
    url: '/admin/orders',
    method: 'GET',
    params: {
      page,
      pageSize,
      ...(filters.courseName ? { courseName: filters.courseName } : {}),
      ...(filters.username ? { username: filters.username } : {}),
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.timeRange && filters.timeRange !== 'all'
        ? { timeRange: filters.timeRange }
        : {}),
    },
  });
}

// 管理端订单详情：按 id 查询最新数据
export function getAdminOrder(orderId: number): Promise<AdminOrder> {
  return request<AdminOrder>({
    url: `/admin/orders/${orderId}`,
    method: 'GET',
  });
}
