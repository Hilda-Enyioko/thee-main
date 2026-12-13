import { applyDecorators, Type } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiProperty,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';

export type Page<T> = {
  total: number;
  page: number;
  limit: number;
  items: T[];
};

export class ApiErrorDto {
  @ApiProperty({ example: 409 })
  statusCode!: number;

  @ApiProperty({
    oneOf: [
      { type: 'string' },
      {
        type: 'array',
        items: { type: 'string' },
      },
    ],
    example: 'This request was already handled',
  })
  message!: string | string[];
  @ApiProperty({ example: 'Conflict' }) error!: string;
}

const DESC: Record<number, string> = {
  400: 'Validation failed or rule violated',
  401: 'Missing or invalid token',
  403: 'Wrong portal, role or org status',
  404: "Not found (also returned for another tenant's resource)",
  409: 'State conflict',
};

export const ApiStdErrors = (...codes: number[]) =>
  applyDecorators(
    ...codes.map((c) =>
      ApiResponse({
        status: c,
        type: ApiErrorDto,
        description: DESC[c],
      }),
    ),
  );

export const ApiPaginatedOk = <T extends Type<unknown>>(model: T) =>
  applyDecorators(
    ApiExtraModels(model),
    ApiOkResponse({
      schema: {
        type: 'object',
        required: ['total', 'page', 'limit', 'items'],
        properties: {
          total: { type: 'integer' },
          page: { type: 'integer' },
          limit: { type: 'integer' },
          items: { type: 'array', items: { $ref: getSchemaPath(model) } },
        },
      },
    }),
  );
