import { Controller, Get } from '@nestjs/common';
import { Env } from '../config/env';
import { ConfigService } from '@nestjs/config';
import { Public } from '../auth/auth.decorators';
import { CONSENT_VERSION, consentText } from './consent';

@Controller('public/consent-notice')
export class ConsentController {
  constructor(private readonly config: ConfigService<Env, true>) {}

  @Public()
  @Get()
  get() {
    const email = this.config.get('PRIVACY_EMAIL', { infer: true });
    return { version: CONSENT_VERSION, text: consentText(email) };
  }
}
