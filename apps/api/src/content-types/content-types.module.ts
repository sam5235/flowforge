import { Module } from '@nestjs/common';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { ContentTypesController } from './content-types.controller.js';
import { ContentTypesService } from './content-types.service.js';

@Module({
  imports: [WorkspacesModule],
  controllers: [ContentTypesController],
  providers: [ContentTypesService],
})
export class ContentTypesModule {}
