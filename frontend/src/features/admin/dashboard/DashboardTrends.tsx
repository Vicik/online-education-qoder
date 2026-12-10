import { Alert, Button, Card, Col, Row, theme } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { getDashboardTrends } from '@/api/admin/dashboard';
import { queryKeys } from '@/api/query-keys';
import EChart from './trends/EChart';
import { buildOrderTrendOption, buildUserTrendOption } from './trends/options';

// 单张图表高度（像素）
const CHART_HEIGHT = 320;

// 工作台趋势区：两张图表各独占一行
export default function DashboardTrends() {
  // antd 主题令牌：图表配色与站内主色/成功色一致
  const { token } = theme.useToken();
  // 趋势查询：与统计卡片独立加载和重试
  const query = useQuery({
    queryKey: queryKeys.dashboardTrends,
    queryFn: getDashboardTrends,
  });
  // 每日趋势数据：未返回时按空数组渲染
  const days = query.data?.days ?? [];
  // 图表配色
  const colors = { primary: token.colorPrimary, success: token.colorSuccess };

  return (
    <div style={{ marginTop: 16 }}>
      {query.isError && (
        <Alert
          type="error"
          showIcon
          message="趋势数据加载失败"
          description={query.error.message}
          style={{ marginBottom: 16 }}
          action={<Button onClick={() => void query.refetch()}>重试</Button>}
        />
      )}
      <Row gutter={[16, 16]}>
        <Col span={24}>
          <Card title="近15天新增用户" loading={query.isLoading}>
            <EChart
              option={buildUserTrendOption(days, colors)}
              height={CHART_HEIGHT}
              ariaLabel="近15天新增用户折线图"
            />
          </Card>
        </Col>
        <Col span={24}>
          <Card title="近15天已支付订单量与金额" loading={query.isLoading}>
            <EChart
              option={buildOrderTrendOption(days, colors)}
              height={CHART_HEIGHT}
              ariaLabel="近15天已支付订单量与金额柱状图"
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
