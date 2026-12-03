import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service';
import { NotificationsService } from './notifications.service';
import { SettingsService } from './settings.service';
import { RemindersService } from './reminders.service';

@Global()
@Module({
  providers: [
    AccessService,
    NotificationsService,
    SettingsService,
    RemindersService,
  ],
  exports: [
    AccessService,
    NotificationsService,
    SettingsService,
    RemindersService,
  ],
})
export class SharedModule {}
