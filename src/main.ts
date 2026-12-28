import { NestFactory } from '@nestjs/core';
import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import helmet from 'helmet';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(
    helmet({
      crossOriginResourcePolicy: false,
      contentSecurityPolicy: false,
      crossOriginOpenerPolicy: false,
    }),
  );

  app.enableCors({
    origin: '*',
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: '*',
  });

  app.setGlobalPrefix('api', {
    exclude: [
      { path: 'privacidad', method: RequestMethod.GET },
      { path: 'privacy', method: RequestMethod.GET },
      { path: 'eliminar-cuenta', method: RequestMethod.GET },
      { path: 'delete-account', method: RequestMethod.GET },
      { path: 'terminos', method: RequestMethod.GET },
      { path: 'soporte', method: RequestMethod.GET },
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = process.env.PORT || 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`🚀 IgoBack Backend running on port ${port}`);
}
bootstrap();
