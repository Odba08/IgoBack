import { Module, Logger } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Client as PgClient } from 'pg';
import { ProductsModule } from './products/products.module';
import { CommonModule } from './common/common.module';
import { FilesModule } from './files/files.module';
import { BusinessModule } from './bussines/bussines.module';
import { CategoriesModule } from './categories/categories.module';
import { MenuCategoryModule } from './menu-category/menu-category.module';
import { OrdersModule } from './orders/orders.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { SettingsModule } from './settings/settings.module';
import { NotificationsModule } from './notifications/notifications.module';
import { WebSocketsModule } from './websockets/websockets.module';
import { BannersModule } from './banners/banners.module';
import { LegalController } from './legal/legal.controller';

import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

@Module({
  imports: [
    ConfigModule.forRoot(),

    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 1000,
        limit: 15, // 15 req/s max
      },
      {
        name: 'long',
        ttl: 60000,
        limit: 300, // 300 req/min max
      },
    ]),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        const logger = new Logger('DatabaseConfig');
        const rawDatabaseUrl = configService.get<string>('DATABASE_URL')?.trim();
        const rawDbSsl = configService.get<string>('DB_SSL')?.trim().toLowerCase();
        const rawPgSslMode = configService.get<string>('PGSSLMODE')?.trim().toLowerCase();

        const extraPoolOptions = {
          keepAlive: true,
          keepAliveInitialDelayMillis: 10000,
          connectionTimeoutMillis: 15000,
          idleTimeoutMillis: 30000,
          max: 10,
        };

        const resolveWorkingSsl = async (
          clientBaseConfig: Record<string, any>,
          preferredSsl: boolean,
          targetLabel: string,
        ): Promise<false | { rejectUnauthorized: boolean }> => {
          const candidates: Array<false | { rejectUnauthorized: boolean }> = preferredSsl
            ? [{ rejectUnauthorized: false }, false]
            : [false, { rejectUnauthorized: false }];

          for (const candidateSsl of candidates) {
            const probe = new PgClient({
              ...clientBaseConfig,
              ssl: candidateSsl,
              connectionTimeoutMillis: 8000,
            });
            try {
              await probe.connect();
              await probe.end().catch(() => {});
              logger.log(
                `✅ PostgreSQL conectado correctamente -> ${targetLabel} (ssl=${Boolean(candidateSsl)})`,
              );
              return candidateSsl;
            } catch (err: any) {
              await probe.end().catch(() => {});
              logger.warn(
                `⚠️ Intento conexión PostgreSQL (${targetLabel}, ssl=${Boolean(candidateSsl)}) falló: ${err?.message || err}`,
              );
            }
          }

          logger.error(
            `❌ No se pudo establecer conexión con PostgreSQL (${targetLabel}). Verifica en Render Dashboard que la base de datos PostgreSQL esté en estado "Available" (no Expired/Suspended) y que DATABASE_URL / DB_HOST sea la actual.`,
          );
          return preferredSsl ? { rejectUnauthorized: false } : false;
        };

        if (rawDatabaseUrl) {
          let sanitizedUrl = rawDatabaseUrl;
          let hostInfo = 'DATABASE_URL';
          let urlDisablesSsl = false;
          let isLocalHost = false;

          try {
            const parsed = new URL(rawDatabaseUrl);
            hostInfo = `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`;
            isLocalHost =
              parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
            const sslModeParam = parsed.searchParams.get('sslmode')?.toLowerCase();
            if (sslModeParam === 'disable') {
              urlDisablesSsl = true;
            }

            // Limpiar sslmode/channel_binding de la URL para que `pg` respete nuestro objeto `ssl` explícito
            parsed.searchParams.delete('channel_binding');
            parsed.searchParams.delete('sslmode');
            sanitizedUrl = parsed.toString();
          } catch {
            // Si la URL no es estándar, conservar rawDatabaseUrl
          }

          const preferredSsl =
            rawDbSsl === 'false' || urlDisablesSsl ? false : !isLocalHost;

          const resolvedSsl = await resolveWorkingSsl(
            { connectionString: sanitizedUrl },
            preferredSsl,
            hostInfo,
          );

          return {
            type: 'postgres' as const,
            url: sanitizedUrl,
            autoLoadEntities: true,
            synchronize: true,
            ssl: resolvedSsl,
            retryAttempts: 5,
            retryDelay: 3000,
            extra: extraPoolOptions,
          };
        }

        const host = (configService.get<string>('DB_HOST') || 'localhost').trim();
        const port = Number(configService.get<string>('DB_PORT') || 5432);
        const database = (configService.get<string>('DB_NAME') || '').trim();
        const username = (configService.get<string>('DB_USERNAME') || '').trim();
        const password = configService.get<string>('DB_PASSWORD');
        const isLocalHost = host === 'localhost' || host === '127.0.0.1';

        const preferredSsl =
          rawDbSsl === 'false' || rawPgSslMode === 'disable'
            ? false
            : rawDbSsl === 'true' ||
              rawPgSslMode === 'require' ||
              rawPgSslMode === 'verify-ca' ||
              rawPgSslMode === 'verify-full' ||
              rawPgSslMode === 'prefer' ||
              !isLocalHost;

        const targetLabel = `${host}:${port}/${database}`;
        const resolvedSsl = await resolveWorkingSsl(
          { host, port, database, user: username, password },
          preferredSsl,
          targetLabel,
        );

        return {
          type: 'postgres' as const,
          host,
          port,
          database,
          username,
          password,
          autoLoadEntities: true,
          synchronize: true,
          ssl: resolvedSsl,
          retryAttempts: 5,
          retryDelay: 3000,
          extra: extraPoolOptions,
        };
      },
    }),

    ProductsModule,
    BusinessModule,
    FilesModule,
    CommonModule,
    CategoriesModule,
    MenuCategoryModule,
    OrdersModule,
    UsersModule,
    AuthModule,
    SettingsModule,
    NotificationsModule,
    WebSocketsModule,
    BannersModule,
  ],
  controllers: [LegalController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
