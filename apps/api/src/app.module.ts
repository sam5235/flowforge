import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { ContentTypesModule } from './content-types/content-types.module.js';
import { HealthController } from './health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { TeamModule } from './team/team.module.js';
import { WorkspacesModule } from './workspaces/workspaces.module.js';

@Module({
  imports: [PrismaModule, AuthModule, WorkspacesModule, TeamModule, ContentTypesModule],
  controllers: [HealthController],
})
export class AppModule {}
