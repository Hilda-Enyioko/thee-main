import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CustomersService } from './customers.service';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import { ApiStdErrors } from '../common/swagger/api-error';
import { DistributorPrincipal } from '../auth/auth.types';
import {
  CustomerListQueryDto,
  CustomerPageDto,
  CustomerViewDto,
  UpsertCustomerDto,
} from './dto/customer.dto';

const READ = { kind: 'distributor', apiScope: 'customers:read' } as const;
const WRITE = { kind: 'distributor', apiScope: 'customers:write' } as const;

@ApiTags('Distributor portal')
@Controller('distributors/customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Access(WRITE)
  @Put()
  @ApiStdErrors(400, 409)
  upsert(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Body() dto: UpsertCustomerDto,
  ): Promise<CustomerViewDto> {
    return this.customers.upsert(p, dto);
  }

  @Access(READ)
  @Get()
  list(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Query() q: CustomerListQueryDto,
  ): Promise<CustomerPageDto> {
    return this.customers.list(p, q);
  }

  @Access(READ)
  @Get(':id')
  @ApiStdErrors(404)
  get(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomerViewDto> {
    return this.customers.get(p, id);
  }
}
