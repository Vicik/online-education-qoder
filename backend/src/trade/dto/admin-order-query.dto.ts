import { OrderStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQuery } from '../../common/dto/page-query.dto';

// 管理端订单时间范围枚举：按下单时间 createdAt 与上海自然日窗口筛选
export enum AdminOrderTimeRange {
  // 全部时间，不限制
  ALL = 'all',
  // 近一周（近 7 个自然日，含今天）
  WEEK = 'week',
  // 近15天（近 15 个自然日，含今天）
  LAST_15_DAYS = 'last15days',
  // 近一个月（近 30 个自然日，含今天）
  MONTH = 'month',
  // 一个月以上（早于近 30 个自然日窗口起点）
  OLDER_THAN_MONTH = 'olderThanMonth',
}

// 管理端订单查询参数：在分页基础上支持课程名、昵称、状态与时间范围
export class AdminOrderQuery extends PageQuery {
  // 课程名称模糊匹配（忽略大小写，首尾空白由全局管道去除）
  @IsOptional()
  @IsString()
  @MaxLength(40)
  courseName?: string;

  // 用户名（昵称）模糊匹配（忽略大小写，首尾空白由全局管道去除）
  @IsOptional()
  @IsString()
  @MaxLength(50)
  username?: string;

  // 订单状态精确匹配
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  // 时间范围，默认全部时间
  @IsOptional()
  @IsEnum(AdminOrderTimeRange)
  timeRange?: AdminOrderTimeRange = AdminOrderTimeRange.ALL;
}
