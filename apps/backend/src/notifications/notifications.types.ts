import type { PrincipalKind } from '../auth/auth.types';
type Link = {
    to: string;
    name: string;
    kind: PrincipalKind;
    token: string;
    expiresAt: string;
};
export interface NotificationPayloads { 'auth.invite': Link; 'auth.password-reset': Link }
export type NotificationName = keyof NotificationPayloads;