import { request } from '../client';
import type { DashboardStats, DashboardTrends } from '../types';

// 工作台统计：管理员专用
export function getDashboardStats(): Promise<DashboardStats> {
  return request<DashboardStats>({
    url: '/admin/dashboard/stats',
    method: 'GET',
  });
}

// 工作台近 15 天趋势：管理员专用
export function getDashboardTrends(): Promise<DashboardTrends> {
  return request<DashboardTrends>({
    url: '/admin/dashboard/trends',
    method: 'GET',
  });
}
