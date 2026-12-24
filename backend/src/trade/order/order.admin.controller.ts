import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { AdminOrderQuery } from '../dto/admin-order-query.dto';
import { OrderService } from './order.service';

// 管理端订单控制器：全部订单查询与详情（客服/审计），仅 admin 可访问
@Controller('admin/orders')
@Roles('admin')
export class OrderAdminController {
  // 构造函数：注入订单服务
  constructor(private readonly orders: OrderService) {}

  // 全部订单分页查询（联查课程与用户信息，支持筛选）
  @Get()
  list(@Query() query: AdminOrderQuery) {
    return this.orders.listAllOrders(query);
  }

  // 订单详情（管理端，不受用户端归属校验限制）
  @Get(':id')
  detail(@Param('id', ParseIntPipe) orderId: number) {
    return this.orders.getAdminOrderById(orderId);
  }
}
