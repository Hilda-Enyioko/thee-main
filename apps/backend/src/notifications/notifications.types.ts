import type { PrincipalKind } from '../auth/auth.types';
type Link = {
  to: string;
  name: string;
  kind: PrincipalKind;
  token: string;
  expiresAt: string;
};
export interface NotificationPayloads {
  'auth.invite': Link;
  'auth.password-reset': Link;
  'mail.send': {
    to: string;
    subject: string;
    text: string;
    attachment?: { publicId: string; format: string; filename: string };
  };
}
export type NotificationName = keyof NotificationPayloads;
