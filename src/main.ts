import './config/load-env';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { extname, join } from 'node:path';
import { AppModule } from './app.module';
import { env } from './config/env';
import { createValidationPipe } from './common/validation';
import { AllExceptionsFilter } from './common/all-exceptions.filter';

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.enableCors({
    origin: env.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useStaticAssets(join(process.cwd(), env.storageLocalDir), {
    prefix: '/uploads/',
    // BUG-15: selain gambar yang dikenal dikirim sebagai lampiran agar tidak
    // pernah dirender sebagai halaman web di domain backend.
    setHeaders: (res, filePath) => {
      const ext = extname(filePath).toLowerCase();
      if (!IMAGE_EXTENSIONS.has(ext)) {
        res.setHeader('Content-Disposition', 'attachment');
      }
    },
  });
  app.enableShutdownHooks();
  await app.listen(env.port, '0.0.0.0');
  console.log(`PINTARA API listening on http://localhost:${env.port}`);
}

void bootstrap();
