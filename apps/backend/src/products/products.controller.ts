import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import type { ProviderPrincipal } from '../auth/auth.types';
import { ApiStdErrors } from '../common/swagger/api-error';
import {
  PlanViewDto,
  ProductViewDto,
  QuoteResponseDto,
} from './dto/product-view.dto';
import {
  CreatePlanDto,
  CreateProductDto,
  QuoteDto,
  SetPlanActiveDto,
  UpdateProductDto,
} from './dto/product.dto';
import { ProductsService } from './products.service';

const ADMIN = { kind: 'provider', roles: ['ADMIN'] } as const;
const ANY = { kind: 'provider' } as const;

@ApiTags('Provider portal')
@Controller('providers/products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Access(ADMIN)
  @Post()
  @ApiStdErrors(400, 403, 409)
  create(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Body() dto: CreateProductDto,
  ): Promise<ProductViewDto> {
    return this.products.create(p, dto);
  }

  @Access(ANY)
  @Get()
  list(@CurrentPrincipal() p: ProviderPrincipal): Promise<ProductViewDto[]> {
    return this.products.list(p);
  }

  @Access(ANY)
  @Get(':id')
  @ApiStdErrors(404)
  get(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductViewDto> {
    return this.products.get(p, id);
  }

  @Access(ADMIN)
  @Patch(':id')
  @ApiStdErrors(400, 403, 404, 409)
  update(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ): Promise<ProductViewDto> {
    return this.products.update(p, id, dto);
  }

  @Access(ADMIN)
  @Post(':id/plans')
  @ApiStdErrors(400, 403, 404, 409)
  createPlan(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePlanDto,
  ): Promise<PlanViewDto> {
    return this.products.createPlan(p, id, dto);
  }

  @Access(ADMIN)
  @Patch(':id/plans/:planId')
  @ApiStdErrors(400, 403, 404, 409)
  setPlanActive(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body() dto: SetPlanActiveDto,
  ): Promise<PlanViewDto> {
    return this.products.setPlanActive(p, id, planId, dto);
  }

  @Access(ANY)
  @Post(':id/plans/:planId/quote')
  @HttpCode(200)
  @ApiStdErrors(400, 404, 409)
  quote(
    @CurrentPrincipal() p: ProviderPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('planId', ParseUUIDPipe) planId: string,
    @Body() dto: QuoteDto,
  ): Promise<QuoteResponseDto> {
    return this.products.quote(p, id, planId, dto);
  }
}
