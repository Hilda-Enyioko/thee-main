import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { SupportService } from './support.service';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import { ResolveSupportDto, SupportQueryDto } from './dto/portal.dto';
import { StaffPrincipal } from '../auth/auth.types';

const STAFF = {
  kind: 'staff',
  roles: ['SUPER_ADMIN', 'ADMIN', 'SUPPORT'],
} as const;

@Controller('staff/support')
export class StaffSupportController {
  constructor(private readonly support: SupportService) {}

  @Access(STAFF)
  @Get()
  list(@Query() q: SupportQueryDto) {
    return this.support.list({ status: q.status ?? 'OPEN' }, q);
  }

  @Access(STAFF)
  @Patch(':id')
  resolve(
    @CurrentPrincipal() a: StaffPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() d: ResolveSupportDto,
  ) {
    return this.support.resolve(a, id, d.response);
  }
}
