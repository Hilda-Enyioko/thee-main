import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { CustomersModule } from '../customers/customers.module';
import { QuotesService } from './quotes.service';
import { QuotesController } from './quotes.controller';
import { AccessModule } from '../access/access.module';
import { ProductsModule } from '../products/products.module';

@Module({
  imports: [
    ApiKeysModule,
    CustomersModule,
    AccessModule,
    ProductsModule,
  ],
  providers: [QuotesService],
  controllers: [QuotesController],
  exports: [QuotesService]
})
export class QuotesModule {}
