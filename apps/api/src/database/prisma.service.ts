import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@feedbacktrace/database';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService) {
    const connectionString = config.getOrThrow<string>('DATABASE_URL');
    const adapter = new PrismaPg({ connectionString });
    super({ adapter });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    const rows = await this.$queryRaw<Array<{ databaseName: string }>>`SELECT current_database() AS "databaseName"`;
    this.logger.log('Connected to PostgreSQL database "' + (rows[0]?.databaseName ?? 'unknown') + '".');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
