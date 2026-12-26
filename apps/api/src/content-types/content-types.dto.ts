import { CONTENT_TYPE_STARTS, type ContentTypeStart } from '@flowforge/types';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// The API ID's format is checked by isApiId() in the service, so the rule
// lives only in packages/types.
export class CreateContentTypeDto {
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Give the content type a name.' })
  @MaxLength(60)
  name: string;

  // Generated from the name when left out.
  @IsOptional()
  @Transform(trim)
  @IsString()
  apiId?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;

  @IsIn(CONTENT_TYPE_STARTS, { message: 'Start from "starter" (title, slug, body) or "empty".' })
  start: ContentTypeStart;
}

export class UpdateContentTypeDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Give the content type a name.' })
  @MaxLength(60)
  name?: string;

  // Changes only when sent; renaming never changes it.
  @IsOptional()
  @Transform(trim)
  @IsString()
  apiId?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  description?: string;
}
