import { BadRequestException } from '@nestjs/common';
import type { ProductType } from '../generated/prisma/client';
import type { AssetDto } from './dto/policy.dto';

export type AssetIdentifier = 'IMEI' | 'SERIAL';

/** Phones need an IMEI. Other gadgets use a serial number, but an IMEI is also accepted. */
export const requiredIdentifier = (deviceCategory?: string): AssetIdentifier =>
  deviceCategory === 'PHONE' ? 'IMEI' : 'SERIAL';

const validImei = (imei: string): boolean =>
  [...imei].reduce((sum, ch, i) => {
    const d = Number(ch) * (i % 2 === 0 ? 1 : 2);
    return sum + (d > 9 ? d - 9 : d);
  }, 0) %
    10 ===
  0;

export function parseAsset(type: ProductType, risk: unknown, a: AssetDto) {
  const details = { make: a.make, model: a.model };
  if (type === 'MOTOR') {
    if (!a.chassisNumber || !a.registrationNumber) {
      throw new BadRequestException(
        'chassisNumber and registrationNumber are required',
      );
    }
    const chassisNumber = a.chassisNumber.toUpperCase();
    const registrationNumber = a.registrationNumber
      .toUpperCase()
      .replace(/[ -]/g, '');
    return {
      assetKey: `VIN:${chassisNumber}`,
      details: { ...details, chassisNumber, registrationNumber },
    };
  }
  const { deviceCategory } = risk as { deviceCategory?: string };
  if (a.imei) {
    if (!validImei(a.imei))
      throw new BadRequestException('That IMEI is not valid');
    return {
      assetKey: `IMEI:${a.imei}`,
      details: { ...details, imei: a.imei },
    };
  }
  if (requiredIdentifier(deviceCategory) === 'IMEI')
    throw new BadRequestException('imei is required for phones');
  if (!a.serialNumber)
    throw new BadRequestException('serialNumber or imei is required');
  const serialNumber = a.serialNumber.toUpperCase();
  return {
    assetKey: `SN:${a.make.toUpperCase()}:${serialNumber}`,
    details: { ...details, serialNumber },
  };
}
