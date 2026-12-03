import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { env } from '../../config/env';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AvatarService } from './avatar.service';
import { JwtStrategy } from './jwt.strategy';

@Module({
  imports: [
    PassportModule,
    JwtModule.register({
      secret: env.jwtSecret,
      signOptions: { expiresIn: env.jwtExpiresIn as any },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AvatarService, JwtStrategy],
  exports: [AuthService, AvatarService],
})
export class AuthModule {}
