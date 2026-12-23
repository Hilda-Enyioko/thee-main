import type { Prisma } from '../generated/prisma/client';

export const buildSearchText = (parts: (string | null | undefined)[]): string =>
  parts.filter(Boolean).join('\n').toLowerCase();

export function searchWhere(raw: string): Prisma.PolicyWhereInput {
  const term = raw.trim().toLowerCase();
  // second form lets "LND 123-AB" match the stored "LND123AB"
  const terms = [...new Set([term, term.replace(/[ -]/g, '')])].filter(
    (t) => t.length >= 3,
  );
  return { OR: terms.map((t) => ({ searchText: { contains: t } })) };
}
