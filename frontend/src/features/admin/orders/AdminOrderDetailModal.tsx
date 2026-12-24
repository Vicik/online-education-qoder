import { Alert, Button, Descriptions, Modal, Spin } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { getAdminOrder } from '@/api/admin/orders';
import { queryKeys } from '@/api/query-keys';
import { StatusTag } from '@/components/common/StatusTag';
import { formatShanghai } from '@/lib/datetime';
import { formatCents } from '@/lib/money';
import { ACTIVITY_TYPE_LABEL } from './shared';

// 管理员订单详情弹窗：点击订单号后按需拉取最新订单数据
export function AdminOrderDetailModal({
  orderId,
  onClose,
}: {
  orderId: number | null; // 当前查看的订单 id；null 表示关闭
  onClose: () => void; // 关闭弹窗回调
}) {
  // 详情查询：仅在有订单 id 时发起
  const query = useQuery({
    queryKey: queryKeys.adminOrder(orderId ?? 0),
    queryFn: () => getAdminOrder(orderId!),
    enabled: orderId !== null,
  });

  // 订单详情数据
  const order = query.data;

  return (
    <Modal
      title="订单详情"
      open={orderId !== null}
      onCancel={onClose}
      footer={<Button onClick={onClose}>关闭</Button>}
      width={720}
      destroyOnHidden
    >
      {query.isLoading ? (
        <Spin />
      ) : query.error ? (
        <Alert
          type="error"
          showIcon
          message="订单详情加载失败"
          action={
            <Button size="small" onClick={() => void query.refetch()}>
              重试
            </Button>
          }
        />
      ) : order ? (
        <Descriptions column={2} bordered size="small">
          <Descriptions.Item label="订单号">{order.orderNo}</Descriptions.Item>
          <Descriptions.Item label="订单状态">
            <StatusTag domain="order" status={order.status} />
          </Descriptions.Item>
          <Descriptions.Item label="课程名称">
            {order.courseName}
          </Descriptions.Item>
          <Descriptions.Item label="购买方式">
            {ACTIVITY_TYPE_LABEL[order.activityType] ?? order.activityType}
          </Descriptions.Item>
          <Descriptions.Item label="用户昵称">
            {order.user.nickname}
          </Descriptions.Item>
          <Descriptions.Item label="用户邮箱">
            {order.user.email}
          </Descriptions.Item>
          <Descriptions.Item label="课程原价">
            {formatCents(order.originalCents)}
          </Descriptions.Item>
          <Descriptions.Item label="当前价">
            {formatCents(order.currentCents)}
          </Descriptions.Item>
          <Descriptions.Item label="优惠金额">
            {formatCents(order.discountCents)}
          </Descriptions.Item>
          <Descriptions.Item label="实付金额">
            {formatCents(order.paidCents)}
          </Descriptions.Item>
          <Descriptions.Item label="下单时间">
            {formatShanghai(order.createdAt)}
          </Descriptions.Item>
          <Descriptions.Item label="支付时间">
            {order.paidAt ? formatShanghai(order.paidAt) : '—'}
          </Descriptions.Item>
        </Descriptions>
      ) : null}
    </Modal>
  );
}
