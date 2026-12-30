import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import AdminOrdersPage from '@/features/admin/orders/AdminOrdersPage';
import { server } from '../msw/server';
import { renderWithProviders } from '../utils/render';

function envelope<T>(data: T) {
  return { code: 0, message: 'ok', data, requestId: 'r-admin-orders' };
}

const order = {
  id: 10,
  orderNo: 'ZX-DEMO-0001',
  courseId: 1,
  courseName: 'TypeScript 系统入门',
  activityType: 'normal',
  activityId: null,
  originalCents: 19900,
  currentCents: 9900,
  discountCents: 0,
  paidCents: 9900,
  couponClaimId: null,
  status: 'paid',
  paidAt: '2026-12-20T02:00:00.000Z',
  createdAt: '2026-12-20T01:00:00.000Z',
  user: {
    id: 2,
    email: 'user@example.com',
    nickname: '学员小明',
  },
};

function renderPage() {
  return renderWithProviders(
    [{ path: '/admin/orders', element: <AdminOrdersPage /> }],
    '/admin/orders',
  );
}

describe('AdminOrdersPage', () => {
  it('默认查询全部订单并展示课程名、用户名与下单时间，用户列不展示邮箱', async () => {
    let requestedUrl = '';
    server.use(
      http.get(/\/api\/v1\/admin\/orders$/, ({ request }) => {
        requestedUrl = request.url;
        return HttpResponse.json(
          envelope({ items: [order], total: 1, page: 1, pageSize: 20 }),
        );
      }),
    );

    renderPage();

    expect(await screen.findByText('ZX-DEMO-0001')).toBeInTheDocument();
    expect(screen.getByText('TypeScript 系统入门')).toBeInTheDocument();
    expect(screen.getByText('学员小明')).toBeInTheDocument();
    expect(screen.queryByText('user@example.com')).not.toBeInTheDocument();
    expect(requestedUrl).toContain('page=1');
    expect(requestedUrl).toContain('pageSize=20');
    expect(requestedUrl).not.toContain('timeRange');
  });

  it('查询按钮提交全部筛选条件并回到第 1 页；重置清空条件', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const urls: string[] = [];
    server.use(
      http.get(/\/api\/v1\/admin\/orders$/, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json(
          envelope({ items: [order], total: 1, page: 1, pageSize: 20 }),
        );
      }),
    );

    renderPage();
    await screen.findByText('ZX-DEMO-0001');

    await user.type(screen.getByLabelText('课程名称'), 'TypeScript');
    await user.type(screen.getByLabelText('用户名'), '小明');
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '订单状态' }));
    await user.click(await screen.findByTitle('已支付'));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: '时间范围' }));
    await user.click(await screen.findByTitle('近一周'));
    // antd 会在两个汉字按钮中间插入空格，用正则匹配
    await user.click(screen.getByRole('button', { name: /查\s*询/ }));

    await waitFor(() => {
      const applied = urls[urls.length - 1];
      expect(applied).toContain('courseName=TypeScript');
      expect(applied).toContain('username=');
      expect(applied).toContain('status=paid');
      expect(applied).toContain('timeRange=week');
      expect(applied).toContain('page=1');
    });

    await user.click(screen.getByRole('button', { name: /重\s*置/ }));
    await waitFor(() => {
      const reset = urls[urls.length - 1];
      expect(reset).not.toContain('courseName');
      expect(reset).not.toContain('username');
      expect(reset).not.toContain('status');
      expect(reset).not.toContain('timeRange');
    });
  });

  it('点击订单号拉取管理员详情接口并展示业务字段', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    let detailCalled = false;
    server.use(
      http.get(/\/api\/v1\/admin\/orders$/, () =>
        HttpResponse.json(
          envelope({ items: [order], total: 1, page: 1, pageSize: 20 }),
        ),
      ),
      http.get(/\/api\/v1\/admin\/orders\/10$/, () => {
        detailCalled = true;
        return HttpResponse.json(envelope(order));
      }),
    );

    renderPage();
    // 等待列表渲染后点击订单号，打开详情弹窗
    const orderNoButton = await screen.findByRole(
      'button',
      { name: 'ZX-DEMO-0001' },
      { timeout: 5000 },
    );
    await user.click(orderNoButton);

    await waitFor(() => expect(detailCalled).toBe(true));
    // 弹窗内查找字段，避免与列表表头同名文本冲突
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('订单详情')).toBeInTheDocument();
    expect(within(dialog).getByText('课程原价')).toBeInTheDocument();
    expect(within(dialog).getByText('支付时间')).toBeInTheDocument();
  });
});
