import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@feedbacktrace/database';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly expectedDatabaseName: string;

  constructor(config: ConfigService) {
    const connectionString = config.getOrThrow<string>('DATABASE_URL');
    const expectedDatabaseName = config.getOrThrow<string>('DATABASE_TARGET_NAME').trim();
    if (!expectedDatabaseName) throw new Error('DATABASE_TARGET_NAME must name the database this deployment is allowed to use.');
    const adapter = new PrismaPg({ connectionString });
    super({ adapter });
    this.expectedDatabaseName = expectedDatabaseName;
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    const rows = await this.$queryRaw<Array<{ databaseName: string }>>`SELECT current_database() AS "databaseName"`;
    const actualDatabaseName = rows[0]?.databaseName;
    if (actualDatabaseName !== this.expectedDatabaseName) {
      await this.$disconnect();
      throw new Error('Database target mismatch: expected "' + this.expectedDatabaseName + '" but DATABASE_URL connected to "' + (actualDatabaseName ?? 'unknown') + '". Update DATABASE_URL before starting FeedbackTrace.');
    }
    this.logger.log('Connected to the configured PostgreSQL database "' + this.expectedDatabaseName + '".');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
