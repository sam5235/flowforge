import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  emptySchema,
  isApiId,
  SCHEMA_LIMITS,
  starterSchema,
  toApiId,
  type ContentTypeDto,
  type ContentTypeSchema,
  type ContentTypeSummaryDto,
} from '@flowforge/types';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateContentTypeDto, UpdateContentTypeDto } from './content-types.dto.js';

const withEntryCount = { _count: { select: { entries: true } } } as const;
type ContentTypeRow = Prisma.ContentTypeGetPayload<{ include: typeof withEntryCount }>;

@Injectable()
export class ContentTypesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(workspaceId: string): Promise<ContentTypeSummaryDto[]> {
    const rows = await this.prisma.contentType.findMany({
      where: { workspaceId },
      include: withEntryCount,
      orderBy: { name: 'asc' },
    });
    return rows.map(toSummary);
  }

  async get(workspaceId: string, id: string): Promise<ContentTypeDto> {
    return toDto(await this.find(workspaceId, id));
  }

  async create(workspaceId: string, dto: CreateContentTypeDto): Promise<ContentTypeDto> {
    const apiId = checkedApiId(dto.apiId ?? toApiId(dto.name), dto.apiId === undefined);
    const schema = dto.start === 'starter' ? starterSchema() : emptySchema();
    try {
      const row = await this.prisma.contentType.create({
        data: {
          workspaceId,
          name: dto.name,
          apiId,
          description: dto.description ?? '',
          schema: schema as unknown as Prisma.InputJsonObject,
        },
        include: withEntryCount,
      });
      return toDto(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw apiIdTaken(apiId);
      throw error;
    }
  }

  async update(workspaceId: string, id: string, dto: UpdateContentTypeDto): Promise<ContentTypeDto> {
    const current = await this.find(workspaceId, id);
    const apiIdChanges = dto.apiId !== undefined && dto.apiId !== current.apiId;
    if (apiIdChanges) {
      checkedApiId(dto.apiId!, false);
      if (current._count.entries > 0) throw apiIdFixed();
    }
    try {
      // The entry condition makes the API ID check hold even if an entry is
      // created between the read above and this write.
      const { count } = await this.prisma.contentType.updateMany({
        where: { id, workspaceId, ...(apiIdChanges ? { entries: { none: {} } } : {}) },
        data: {
          name: dto.name,
          description: dto.description,
          apiId: apiIdChanges ? dto.apiId : undefined,
        },
      });
      if (count === 0) throw apiIdFixed();
    } catch (error) {
      if (isUniqueViolation(error)) throw apiIdTaken(dto.apiId!);
      throw error;
    }
    return this.get(workspaceId, id);
  }

  async remove(workspaceId: string, id: string): Promise<void> {
    const current = await this.find(workspaceId, id);
    if (current.builtIn) {
      throw new ConflictException('Built-in content types can be extended but not deleted.');
    }
    const entries = current._count.entries;
    if (entries > 0) throw hasEntries(entries);
    try {
      await this.prisma.contentType.delete({ where: { id } });
    } catch (error) {
      // An entry was created after the count: the foreign key refuses.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw hasEntries(1);
      }
      throw error;
    }
  }

  private async find(workspaceId: string, id: string): Promise<ContentTypeRow> {
    const row = await this.prisma.contentType.findFirst({
      where: { id, workspaceId },
      include: withEntryCount,
    });
    if (!row) throw new NotFoundException('That content type does not exist.');
    return row;
  }
}

function checkedApiId(apiId: string, generated: boolean): string {
  if (isApiId(apiId)) return apiId;
  if (generated && apiId === '') {
    throw new BadRequestException('The name has no letters to make an API ID from. Choose an API ID.');
  }
  throw new BadRequestException(
    `An API ID starts with a lower-case letter and has only letters and digits, up to ${SCHEMA_LIMITS.apiId} characters.`,
  );
}

const apiIdTaken = (apiId: string) =>
  new ConflictException(`Another content type already uses the API ID "${apiId}".`);

const apiIdFixed = () =>
  new ConflictException("The API ID can't change once the content type has entries.");

const hasEntries = (count: number) =>
  new ConflictException(
    `This content type has ${count === 1 ? 'an entry' : `${count} entries`}. Delete ${count === 1 ? 'it' : 'them'} first.`,
  );

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function toSummary(row: ContentTypeRow): ContentTypeSummaryDto {
  const schema = row.schema as unknown as ContentTypeSchema;
  return {
    id: row.id,
    name: row.name,
    apiId: row.apiId,
    description: row.description,
    builtIn: row.builtIn,
    fieldCount: schema.fields.length,
    entryCount: row._count.entries,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toDto(row: ContentTypeRow): ContentTypeDto {
  return {
    ...toSummary(row),
    schema: row.schema as unknown as ContentTypeSchema,
    createdAt: row.createdAt.toISOString(),
  };
}
