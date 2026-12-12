import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { CustomersModule } from '../customers/customers.module';
import { QuotesService } from './quotes.service';
import { QuotesController } from './quotes.controller';

@Module({
  imports: [
    ApiKeysModule,
    CustomersModule,
  ],
  providers: [QuotesService],
  controllers: [QuotesController],
  exports: [QuotesService]
})
export class QuotesModule {}
