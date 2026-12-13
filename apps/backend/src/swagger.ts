import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupSwagger(app: INestApplication): void {
  const doc = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('TheeInsurance API')
      .setDescription('MVP1: Motor and Gadget')
      .setVersion('1.0')
      .addBearerAuth()
      .addApiKey({ type: 'apiKey', in: 'header', name: 'x-api-key' }, 'api-key')
      .addTag('Auth')
      .addTag('Provider portal')
      .addTag('Distributor portal')
      .addTag('Staff portal')
      .addTag('Health')
      .build(),
    // stable, readable method names in the generated client
    {
      operationIdFactory: (controller, method) =>
        `${controller.replace(/Controller$/, '')}_${method}`,
    },
  );
  SwaggerModule.setup('docs', app, doc);
}
