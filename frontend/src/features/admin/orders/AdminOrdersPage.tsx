import { Button, Input, Select, Space } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  listAdminOrders,
  type AdminOrderFilters,
  type AdminOrderTimeRange,
} from '@/api/admin/orders';
import { queryKeys } from '@/api/query-keys';
import type { AdminOrder, Order } from '@/api/types';
import { AppTable } from '@/components/common/AppTable';
import { PageHeader } from '@/components/common/PageHeader';
import { StatusTag } from '@/components/common/StatusTag';
import { usePagination } from '@/hooks/usePagination';
import { formatShanghai } from '@/lib/datetime';
import { formatCents } from '@/lib/money';
import { AdminOrderDetailModal } from './AdminOrderDetailModal';
import { ACTIVITY_TYPE_LABEL, STATUS_OPTIONS, TIME_RANGE_OPTIONS } from './shared';
import './orders.css';

// 订单管理默认每页数量
const PAGE_SIZE = 20;

// 管理端订单管理：多条件筛选、分页与详情弹窗
export default function AdminOrdersPage() {
  // 课程名称输入（草稿）
  const [courseName, setCourseName] = useState('');
  // 用户名输入（草稿）
  const [username, setUsername] = useState('');
  // 订单状态选择（草稿）
  const [status, setStatus] = useState<Order['status'] | 'all'>('all');
  // 时间范围选择（草稿）
  const [timeRange, setTimeRange] = useState<AdminOrderTimeRange>('all');
  // 已提交的筛选条件
  const [applied, setApplied] = useState<AdminOrderFilters>({ timeRange: 'all' });
  // 当前详情弹窗的订单 id；null 表示关闭
  const [detailOrderId, setDetailOrderId] = useState<number | null>(null);
  // 订单总数
  const [total, setTotal] = useState(0);
  // 分页状态
  const { page, pageSize, onChange, reset } = usePagination(total, PAGE_SIZE);

  // 查询缓存键：筛选条件与分页共同决定
  const params = `${page}:${pageSize}:${applied.courseName ?? ''}:${applied.username ?? ''}:${applied.status ?? ''}:${applied.timeRange ?? 'all'}`;
  // 订单列表查询
  const query = useQuery({
    queryKey: queryKeys.adminOrders(params),
    queryFn: () => listAdminOrders(applied, page, pageSize),
    placeholderData: (previous) => previous,
  });

  // 同步订单总数给分页组件
  useEffect(() => {
    if (query.data) setTotal(query.data.total);
  }, [query.data]);

  // 提交筛选：重置到第一页
  function applyFilters(event?: FormEvent) {
    event?.preventDefault();
    setApplied({
      courseName: courseName.trim() || undefined,
      username: username.trim() || undefined,
      status: status === 'all' ? undefined : status,
      timeRange,
    });
    reset();
  }

  // 重置筛选：清空全部条件并回到第一页
  function resetFilters() {
    setCourseName('');
    setUsername('');
    setStatus('all');
    setTimeRange('all');
    setApplied({ timeRange: 'all' });
    reset();
  }

  // 表格列定义
  const columns: ColumnsType<AdminOrder> = [
    {
      title: '订单号',
      dataIndex: 'orderNo',
      key: 'orderNo',
      width: 210,
      render: (value: string, record) => (
        <Button
          type="link"
          size="small"
          autoInsertSpace={false}
          onClick={() => setDetailOrderId(record.id)}
        >
          {value}
        </Button>
      ),
    },
    {
      title: '课程名称',
      dataIndex: 'courseName',
      key: 'courseName',
    },
    {
      title: '用户名',
      key: 'user',
      render: (_: unknown, record) => (
        <div>
          <div>{record.user.nickname}</div>
          <div className="orders-subtext">{record.user.email}</div>
        </div>
      ),
    },
    {
      title: '订单状态',
      dataIndex: 'status',
      key: 'status',
      width: 110,
      render: (value: string) => <StatusTag domain="order" status={value} />,
    },
    {
      title: '购买方式',
      dataIndex: 'activityType',
      key: 'activityType',
      width: 110,
      render: (value: string) => ACTIVITY_TYPE_LABEL[value] ?? value,
    },
    {
      title: '金额明细',
      key: 'amount',
      width: 220,
      render: (_: unknown, record) => (
        <div>
          <div className="orders-amount">实付 {formatCents(record.paidCents)}</div>
          <div className="orders-subtext">
            原价 {formatCents(record.originalCents)} · 当前价{' '}
            {formatCents(record.currentCents)} · 优惠{' '}
            {formatCents(record.discountCents)}
          </div>
        </div>
      ),
    },
    {
      title: '下单时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 160,
      render: (value: string) => formatShanghai(value),
    },
    {
      title: '支付时间',
      dataIndex: 'paidAt',
      key: 'paidAt',
      width: 160,
      render: (value: string | null) =>
        value ? formatShanghai(value) : '—',
    },
  ];

  return (
    <div>
      <PageHeader title="订单管理" />
      <form className="orders-filter-bar" onSubmit={(event) => applyFilters(event)}>
        <Input
          aria-label="课程名称"
          placeholder="课程名称（模糊搜索）"
          allowClear
          value={courseName}
          onChange={(event) => setCourseName(event.target.value)}
          style={{ width: 220 }}
        />
        <Input
          aria-label="用户名"
          placeholder="用户名（昵称）"
          allowClear
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          style={{ width: 180 }}
        />
        <Select
          aria-label="订单状态"
          value={status}
          options={STATUS_OPTIONS}
          style={{ width: 130 }}
          onChange={setStatus}
        />
        <Select
          aria-label="时间范围"
          value={timeRange}
          options={TIME_RANGE_OPTIONS}
          style={{ width: 140 }}
          onChange={setTimeRange}
        />
        <Space>
          <Button type="primary" htmlType="submit">
            查询
          </Button>
          <Button onClick={resetFilters}>重置</Button>
        </Space>
      </form>
      <AppTable
        columns={columns}
        dataSource={query.data?.items ?? []}
        rowKey="id"
        total={total}
        page={page}
        pageSize={pageSize}
        loading={query.isLoading}
        error={query.error}
        onRetry={() => void query.refetch()}
        onPageChange={onChange}
        emptyText="暂无符合条件的订单"
      />
      <AdminOrderDetailModal
        orderId={detailOrderId}
        onClose={() => setDetailOrderId(null)}
      />
    </div>
  );
}
