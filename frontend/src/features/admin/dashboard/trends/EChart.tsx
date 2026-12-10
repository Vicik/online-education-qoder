import { useEffect, useRef } from 'react';
import { BarChart, LineChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import type { ECharts } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import type { TrendChartOption } from './options';

// 按需注册：折线、柱状、网格、提示、图例与 Canvas 渲染器
echarts.use([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CanvasRenderer,
]);

// 图表容器属性
interface EChartProps {
  option: TrendChartOption;
  height: number;
  ariaLabel: string;
}

// 通用 ECharts 容器：初始化、配置更新、尺寸自适应与销毁
export default function EChart({ option, height, ariaLabel }: EChartProps) {
  // 图表挂载节点
  const containerRef = useRef<HTMLDivElement>(null);
  // 图表实例
  const chartRef = useRef<ECharts | null>(null);

  useEffect(() => {
    // 挂载节点不存在时不初始化
    const container = containerRef.current;
    if (!container) return;
    // 初始化图表实例
    const chart = echarts.init(container);
    chartRef.current = chart;
    // 容器尺寸变化时重绘
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(container);
    // 窗口尺寸兜底：内嵌/隐藏视图等场景 ResizeObserver 可能不派发回调
    const handleWindowResize = () => chart.resize();
    window.addEventListener('resize', handleWindowResize);
    return () => {
      // 卸载时释放监听与实例
      window.removeEventListener('resize', handleWindowResize);
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    // 配置变化时整体替换，避免旧系列残留
    chartRef.current?.setOption(option, true);
  }, [option]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel}
      style={{ width: '100%', height }}
    />
  );
}
