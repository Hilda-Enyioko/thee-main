import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { ApiKeysService } from "./api-keys.service";
import { Access, CurrentPrincipal } from "../auth/auth.decorators";
import { ApiStdErrors } from "../common/swagger/api-error";
import { DistributorPrincipal } from "../auth/auth.types";
import { ApiKeyViewDto, CreateApiKeyDto, CreatedApiKeyDto } from "./dto/api-key.dto";


const ADMIN = { kind: 'distributor', roles: ['ADMIN'] } as const;

@ApiTags('Distributor portal')
@Controller('distributors/api-keys')
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @Access(ADMIN)
  @Post()
  @ApiStdErrors(400, 409)
  create(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Body() dto: CreateApiKeyDto,
  ): Promise<CreatedApiKeyDto> {
    return this.keys.create(p, dto.mode);
  }

  @Access(ADMIN)
  @Get()
  list(
    @CurrentPrincipal() p: DistributorPrincipal,
  ): Promise<ApiKeyViewDto[]> {
    return this.keys.list(p);
  }

  @Access(ADMIN)
  @Post(':id/revoke')
  @HttpCode(204)
  @ApiStdErrors(404)
  revoke(
    @CurrentPrincipal() p: DistributorPrincipal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.keys.revoke(p, id);
  }
}
