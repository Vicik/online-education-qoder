import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import dayjs from 'dayjs';
import { http, HttpResponse } from 'msw';
import DashboardPage from '@/features/admin/dashboard/DashboardPage';
import { server } from '../msw/server';
import { renderWithProviders } from '../utils/render';

// 图表层用轻量占位替换：jsdom 无布局与 canvas，图表配置由 options 单测覆盖
vi.mock('@/features/admin/dashboard/trends/EChart', () => ({
  default: (props: { option: unknown; ariaLabel: string }) => (
    <div
      role="img"
      aria-label={props.ariaLabel}
      data-option={JSON.stringify(props.option)}
    />
  ),
}));

// 成功信封
function envelope<T>(data: T) {
  return { code: 0, message: 'ok', data, requestId: 'r-dashboard' };
}

// 统计样例：九项齐全，收入以分存储
const STATS = {
  userCount: 11,
  courseCount: 22,
  publishedCourseCount: 33,
  orderCount: 44,
  paidOrderCount: 55,
  revenueCents: 12345,
  refundedOrderCount: 88,
  ongoingGrouponCount: 66,
  ongoingFlashSaleCount: 77,
};

// 趋势样例：不含今日的 15 天连续数据，覆盖折线与双轴柱状图
const TRENDS = {
  days: Array.from({ length: 15 }, (_, index) => ({
    date: dayjs('2026-11-25').add(index, 'day').format('YYYY-MM-DD'),
    newUsers: index,
    paidOrderCount: index % 3,
    paidAmountCents: index * 100,
  })),
};

// 已启用优惠券统计桩：启用态模板分页总数
function mockEnabledCoupons() {
  server.use(
    http.get(/\/api\/v1\/admin\/coupons$/, () =>
      HttpResponse.json(
        envelope({ items: [], total: 9, page: 1, pageSize: 1 }),
      ),
    ),
  );
}

// 趋势请求桩：默认成功
function mockTrends() {
  server.use(
    http.get(/\/api\/v1\/admin\/dashboard\/trends$/, () =>
      HttpResponse.json(envelope(TRENDS)),
    ),
  );
}

describe('DashboardPage', () => {
  beforeEach(() => {
    mockEnabledCoupons();
  });

  it('展示接口返回的八张统计卡片与两张趋势图，收入分转元', async () => {
    server.use(
      http.get(/\/api\/v1\/admin\/dashboard\/stats$/, () =>
        HttpResponse.json(envelope(STATS)),
      ),
    );
    mockTrends();

    renderWithProviders(
      [{ path: '/admin', element: <DashboardPage /> }],
      '/admin',
    );

    expect(
      await screen.findByRole('heading', { name: '工作台' }),
    ).toBeInTheDocument();

    // 八张卡片标题：今日三项置顶，已启用优惠券位于用户总数之前
    const titles = [
      '今日已支付订单',
      '今日收入（元）',
      '今日退款订单数量',
      '进行中拼团',
      '进行中秒杀',
      '已发布课程',
      '已启用优惠券',
      '用户总数',
    ];
    for (const title of titles) {
      expect(await screen.findByText(title)).toBeInTheDocument();
    }
    const cardTitles = Array.from(
      document.querySelectorAll('.ant-statistic-title'),
    ).map((node) => node.textContent);
    expect(cardTitles).toEqual(titles);
    expect(screen.queryByText('课程总数')).not.toBeInTheDocument();
    expect(screen.queryByText('订单总数')).not.toBeInTheDocument();

    // 非收入项按整数展示（含已启用优惠券总数）
    for (const value of ['9', '11', '33', '55', '66', '77', '88']) {
      expect(await screen.findByText(value)).toBeInTheDocument();
    }
    // 收入由分转元并保留两位小数（antd 将数值拆分为整数与小数两段）
    expect(
      (await screen.findByText('今日收入（元）')).closest('.ant-statistic'),
    ).toHaveTextContent('123.45');
    expect(screen.getByText('¥')).toBeInTheDocument();
    // 加载完成后不再出现占位符
    expect(screen.queryByText('—')).not.toBeInTheDocument();

    // 趋势图表：柱状图在前、折线图在后，配置数据来自接口
    expect(await screen.findByText('近15天新增用户')).toBeInTheDocument();
    expect(
      await screen.findByText('近15天已支付订单量与金额'),
    ).toBeInTheDocument();
    const chartTitles = Array.from(
      document.querySelectorAll('.ant-card-head-title'),
    ).map((node) => node.textContent);
    expect(chartTitles).toEqual([
      '近15天已支付订单量与金额',
      '近15天新增用户',
    ]);

    const userChart = await screen.findByRole('img', {
      name: '近15天新增用户折线图',
    });
    const orderChart = screen.getByRole('img', {
      name: '近15天已支付订单量与金额柱状图',
    });
    const userOption = JSON.parse(
      userChart.getAttribute('data-option') ?? '{}',
    ) as {
      xAxis: { data: string[] };
      series: Array<{ name: string; data: number[] }>;
    };
    expect(userOption.xAxis.data[0]).toBe('11-25');
    expect(userOption.xAxis.data).toHaveLength(15);
    expect(userOption.series[0].name).toBe('新增用户');
    expect(userOption.series[0].data[0]).toBe(0);
    const orderOption = JSON.parse(
      orderChart.getAttribute('data-option') ?? '{}',
    ) as {
      series: Array<{ name: string; data: number[] }>;
    };
    expect(orderOption.series.map((item) => item.name)).toEqual([
      '已支付订单',
      '实付金额（元）',
    ]);
    expect(orderOption.series[1].data[3]).toBe(300);
  });

  it('加载失败展示提示，点击重试后恢复', async () => {
    // 请求次数：首次失败、重试成功
    let requestCount = 0;
    server.use(
      http.get(/\/api\/v1\/admin\/dashboard\/stats$/, () => {
        requestCount += 1;
        return requestCount === 1
          ? HttpResponse.json(
              { code: 5000, message: '服务端错误', requestId: 'r-dashboard' },
              { status: 500 },
            )
          : HttpResponse.json(envelope(STATS));
      }),
    );
    mockTrends();

    renderWithProviders(
      [{ path: '/admin', element: <DashboardPage /> }],
      '/admin',
    );

    expect(
      await screen.findByText('工作台统计加载失败'),
    ).toBeInTheDocument();
    expect(screen.getByText(/服务端错误/)).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: /重\s*试/ }),
    );

    expect(await screen.findByText('11')).toBeInTheDocument();
    expect(
      screen.getByText('今日收入（元）').closest('.ant-statistic'),
    ).toHaveTextContent('123.45');
    await waitFor(() => expect(requestCount).toBe(2));
    expect(screen.queryByText('工作台统计加载失败')).not.toBeInTheDocument();
  });

  it('趋势加载失败展示提示，点击重试后恢复', async () => {
    // 趋势请求次数：首次失败、重试成功
    let trendRequestCount = 0;
    server.use(
      http.get(/\/api\/v1\/admin\/dashboard\/stats$/, () =>
        HttpResponse.json(envelope(STATS)),
      ),
      http.get(/\/api\/v1\/admin\/dashboard\/trends$/, () => {
        trendRequestCount += 1;
        return trendRequestCount === 1
          ? HttpResponse.json(
              { code: 5000, message: '趋势服务端错误', requestId: 'r-dashboard' },
              { status: 500 },
            )
          : HttpResponse.json(envelope(TRENDS));
      }),
    );

    renderWithProviders(
      [{ path: '/admin', element: <DashboardPage /> }],
      '/admin',
    );

    expect(
      await screen.findByText('趋势数据加载失败'),
    ).toBeInTheDocument();
    expect(screen.getByText(/趋势服务端错误/)).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole('button', { name: /重\s*试/ }),
    );

    expect(await screen.findByText('近15天新增用户')).toBeInTheDocument();
    expect(
      await screen.findByRole('img', { name: '近15天新增用户折线图' }),
    ).toBeInTheDocument();
    await waitFor(() => expect(trendRequestCount).toBe(2));
    expect(screen.queryByText('趋势数据加载失败')).not.toBeInTheDocument();
  });
});
