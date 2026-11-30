import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";

export enum OrgKind { Provider = 'provider', Distributor = 'distributor' }

export class SuspendOrgDto {
    @ApiProperty({ example: 'Under regulator review' })
    @IsString() @MinLength(3)
    @MaxLength(500) note!: string;
}

export class ReinstateOrgDto {
    @ApiPropertyOptional()
    @IsOptional()
    @IsString()
    @MaxLength(500)
    note?: string;
}

export class SetAdapterDto {
    @ApiProperty({ example: 'sandbox' })
    @IsString()
    @Matches(/^[a-z0-9][a-z0-9_-]{1,40}$/)
    adapterKey!: string;
}
