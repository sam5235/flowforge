import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import type { ContentTypeDto, ContentTypeSummaryDto } from '@flowforge/types';
import {
  CurrentWorkspace,
  RequireCapability,
  WorkspaceGuard,
  type WorkspaceContext,
} from '../workspaces/workspace.guard.js';
import { CreateContentTypeDto, UpdateContentTypeDto } from './content-types.dto.js';
import { ContentTypesService } from './content-types.service.js';

// Addressed by id, not API ID, because the API ID can change while a type
// has no entries.
@Controller('workspaces/:workspaceSlug/content-types')
@UseGuards(WorkspaceGuard)
export class ContentTypesController {
  constructor(private readonly contentTypes: ContentTypesService) {}

  @Get()
  @RequireCapability('model.view')
  list(@CurrentWorkspace() workspace: WorkspaceContext): Promise<ContentTypeSummaryDto[]> {
    return this.contentTypes.list(workspace.id);
  }

  @Get(':id')
  @RequireCapability('model.view')
  get(@CurrentWorkspace() workspace: WorkspaceContext, @Param('id') id: string): Promise<ContentTypeDto> {
    return this.contentTypes.get(workspace.id, id);
  }

  @Post()
  @RequireCapability('model.manage')
  create(
    @CurrentWorkspace() workspace: WorkspaceContext,
    @Body() dto: CreateContentTypeDto,
  ): Promise<ContentTypeDto> {
    return this.contentTypes.create(workspace.id, dto);
  }

  @Patch(':id')
  @RequireCapability('model.manage')
  update(
    @CurrentWorkspace() workspace: WorkspaceContext,
    @Param('id') id: string,
    @Body() dto: UpdateContentTypeDto,
  ): Promise<ContentTypeDto> {
    return this.contentTypes.update(workspace.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireCapability('model.manage')
  remove(@CurrentWorkspace() workspace: WorkspaceContext, @Param('id') id: string): Promise<void> {
    return this.contentTypes.remove(workspace.id, id);
  }
}
