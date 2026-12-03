import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { EventsService } from '../../infrastructure/events/events.service';

/**
 * Temuan #51: stream SSE per pengguna.
 *
 * FE memakai `fetch` (bukan `EventSource`) supaya header `Authorization`
 * tetap terkirim, sehingga 401 dari guard global sudah sesuai kontrak.
 */
@Controller()
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get('events')
  stream(@CurrentUser() user: AuthUser, @Res() res: Response) {
    this.events.open(user.id, res);
  }
}
