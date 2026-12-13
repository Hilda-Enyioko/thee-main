import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { QuotesService } from './quotes.service';
import { Access, CurrentPrincipal } from '../auth/auth.decorators';
import { ApiStdErrors } from '../common/swagger/api-error';
import { DistributorPrincipal } from '../auth/auth.types';
import {
  CreateQuoteDto,
  QuoteViewDto,
  SellableProductDto,
} from './dto/quote.dto';

const READ = { kind: 'distributor', apiScope: 'quotes:read' } as const;
const WRITE = { kind: 'distributor', apiScope: 'quotes:write' } as const;

@ApiTags('Distributor portal')
@Controller('distributors')
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Access({ kind: 'distributor', apiScope: 'catalogue:read' })
  @Get('products/:id')
  @ApiStdErrors(404)
  product(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SellableProductDto> {
    return this.quotes.sellable(p, id);
  }

  @Access(WRITE)
  @Post('quotes')
  @ApiStdErrors(400, 404, 409)
  create(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Body() dto: CreateQuoteDto,
  ): Promise<QuoteViewDto> {
    return this.quotes.create(p, dto);
  }

  @Access(READ)
  @Get('quotes/:id')
  @ApiStdErrors(404)
  get(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<QuoteViewDto> {
    return this.quotes.get(p, id);
  }
}
