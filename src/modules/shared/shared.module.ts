import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service';
import { NotificationsService } from './notifications.service';
import { SettingsService } from './settings.service';
import { RemindersService } from './reminders.service';
import { CredentialsService } from './credentials.service';
import { OffersService } from './offers.service';
import { BillingService } from './billing.service';
import { HonorService } from './honor.service';

@Global()
@Module({
  providers: [
    AccessService,
    NotificationsService,
    SettingsService,
    RemindersService,
    CredentialsService,
    OffersService,
    BillingService,
    HonorService,
  ],
  exports: [
    AccessService,
    NotificationsService,
    SettingsService,
    RemindersService,
    CredentialsService,
    OffersService,
    BillingService,
    HonorService,
  ],
})
export class SharedModule {}
