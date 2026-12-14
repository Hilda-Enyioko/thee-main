import { BadRequestException } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { BlockList } from 'node:net';

const blocked = new BlockList();
(
  [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.168.0.0', 16],
  ] as const
).forEach(([net, bits]) => blocked.addSubnet(net, bits, 'ipv4'));
(
  [
    ['::', 128],
    ['::1', 128],
    ['fc00::', 7],
    ['fe80::', 10],
  ] as const
).forEach(([net, bits]) => blocked.addSubnet(net, bits, 'ipv6'));

export async function assertPublicUrl(raw: string): Promise<void> {
  const url = new URL(raw);
  if (url.protocol !== 'https:')
    throw new BadRequestException('The URL must use https');
  const addresses = await lookup(url.hostname, { all: true }).catch(() => []);
  if (
    !addresses.length ||
    addresses.some((a) =>
      blocked.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'),
    )
  ) {
    throw new BadRequestException('The URL must resolve to a public address');
  }
}
