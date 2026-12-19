import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';
import type { NextFunction, Request, Response } from 'express';

import { AppModule } from './app.module';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
  );

  // Global API Prefix
  app.setGlobalPrefix('api/v1');

  // Enable CORS
  const corsOrigin =
    process.env.CORS_ORIGIN?.trim() ||
    'http://localhost:5173';

  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });

  // A 200 KiB photo may occupy about 274 KB as base64. Keep the larger
  // parser limited to employee create/profile requests, not other APIs.
  const employeePhotoJson = json({ limit: '320kb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const create = req.method === 'POST' && /^\/api\/v1\/employees\/?$/.test(req.path);
    const profile = req.method === 'PATCH' && /^\/api\/v1\/employees\/\d+\/profile\/?$/.test(req.path);
    return create || profile ? employeePhotoJson(req, res, next) : next();
  });

  // Global Validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(new PrismaExceptionFilter());

  const port = process.env.PORT ?? 3000;
  const host = process.env.HOST?.trim() || '0.0.0.0';

  await app.listen(port, host);

  console.log(
    `🚀 SISPL Payroll API is running on: http://localhost:${process.env.PORT ?? 3000}/api/v1`,
  );
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
