import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrendChartOption } from '@/features/admin/dashboard/trends/options';

// ECharts 实例方法桩：必须在 vi.mock 工厂前创建，避免提升后的 TDZ 错误
const { resize, dispose, init } = vi.hoisted(() => {
  const resizeMock = vi.fn();
  const disposeMock = vi.fn();
  const initMock = vi.fn(() => ({
    resize: resizeMock,
    dispose: disposeMock,
    setOption: vi.fn(),
  }));
  return { resize: resizeMock, dispose: disposeMock, init: initMock };
});

vi.mock('echarts/core', () => ({ init, use: vi.fn() }));
vi.mock('echarts/charts', () => ({ BarChart: {}, LineChart: {} }));
vi.mock('echarts/components', () => ({
  GridComponent: {},
  LegendComponent: {},
  TooltipComponent: {},
}));
vi.mock('echarts/renderers', () => ({ CanvasRenderer: {} }));

import EChart from '@/features/admin/dashboard/trends/EChart';

describe('EChart 尺寸自适应', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // jsdom 没有 ResizeObserver，用空实现保证组件可挂载
    class ResizeObserverStub {
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  });

  it('浏览器窗口尺寸变化时触发图表 resize，卸载后不再响应', () => {
    const { unmount } = render(
      <EChart option={{} as TrendChartOption} height={320} ariaLabel="测试图表" />,
    );
    expect(init).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event('resize'));
    expect(resize).toHaveBeenCalledTimes(1);

    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);

    // 卸载后监听已移除，不再触发 resize
    window.dispatchEvent(new Event('resize'));
    expect(resize).toHaveBeenCalledTimes(1);
  });
});
