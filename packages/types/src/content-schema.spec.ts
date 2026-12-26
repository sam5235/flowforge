import { describe, expect, it } from 'vitest';
import {
  canPublish,
  canSaveDraft,
  type ContentTypeSchema,
  emptySchema,
  type FieldDefinition,
  isApiId,
  SCHEMA_LIMITS,
  starterSchema,
  toApiId,
  validateContentTypeSchema,
  validateEntryValues,
  validateFieldValue,
} from './content-schema.js';

const schema = (fields: FieldDefinition[], titleField: string | null = null): ContentTypeSchema => ({
  version: 1,
  titleField,
  fields,
});

const paths = (issues: { path: string[] }[]) => issues.map((i) => i.path.join('.'));

describe('validateContentTypeSchema', () => {
  it('accepts the two starting points', () => {
    expect(validateContentTypeSchema(starterSchema())).toEqual([]);
    expect(validateContentTypeSchema(emptySchema())).toEqual([]);
  });

  it('accepts every field type with its options', () => {
    const all = schema(
      [
        { type: 'shortText', apiId: 'name', label: 'Name', required: true, maxLength: 80 },
        { type: 'longText', apiId: 'summary', label: 'Summary', required: false, minLength: 10 },
        { type: 'richText', apiId: 'body', label: 'Body', required: false },
        { type: 'slug', apiId: 'slug', label: 'Slug', required: true, sourceField: 'name' },
        { type: 'number', apiId: 'stock', label: 'Stock', required: false, integer: true, min: 0 },
        { type: 'money', apiId: 'price', label: 'Price', required: true, currency: 'EUR' },
        { type: 'date', apiId: 'opens', label: 'Opens', required: false, includeTime: true },
        { type: 'boolean', apiId: 'vegan', label: 'Vegan', required: false },
        {
          type: 'select',
          apiId: 'size',
          label: 'Size',
          required: false,
          choices: [
            { value: 's', label: 'Small' },
            { value: 'l', label: 'Large' },
          ],
        },
        {
          type: 'multiSelect',
          apiId: 'tags',
          label: 'Tags',
          required: false,
          choices: [{ value: 'new', label: 'New' }],
          maxItems: 3,
        },
        { type: 'media', apiId: 'gallery', label: 'Gallery', required: false, multiple: true, accept: ['image'] },
        { type: 'reference', apiId: 'related', label: 'Related', required: false, contentTypes: ['product'] },
        { type: 'seo', apiId: 'seo', label: 'SEO', required: false },
      ],
      'name',
    );
    expect(validateContentTypeSchema(all)).toEqual([]);
  });

  it('rejects input that is not a schema', () => {
    expect(paths(validateContentTypeSchema(null))).toEqual(['']);
    expect(paths(validateContentTypeSchema({ version: 2, titleField: null, fields: [], extra: 1 }))).toEqual([
      'extra',
      'version',
    ]);
  });

  it('checks apiIds: format, reserved names and duplicates', () => {
    const issues = validateContentTypeSchema(
      schema([
        { type: 'shortText', apiId: 'Title', label: 'A', required: false },
        { type: 'shortText', apiId: 'status', label: 'B', required: false },
        { type: 'shortText', apiId: 'name', label: 'C', required: false },
        { type: 'shortText', apiId: 'name', label: 'D', required: false },
      ]),
    );
    expect(paths(issues)).toEqual(['fields.0.apiId', 'fields.1.apiId', 'fields.3.apiId']);
  });

  it('rejects options that do not belong to the field type', () => {
    const issues = validateContentTypeSchema({
      version: 1,
      titleField: null,
      fields: [{ type: 'boolean', apiId: 'on', label: 'On', required: false, maxLength: 3 }],
    });
    expect(paths(issues)).toEqual(['fields.0.maxLength']);
  });

  it('checks per-type options', () => {
    const issues = validateContentTypeSchema({
      version: 1,
      titleField: null,
      fields: [
        { type: 'shortText', apiId: 'a', label: 'A', required: false, minLength: 5, maxLength: 2 },
        { type: 'shortText', apiId: 'b', label: 'B', required: false, maxLength: 1000 },
        { type: 'money', apiId: 'c', label: 'C', required: false, currency: 'euro' },
        { type: 'money', apiId: 'd', label: 'D', required: false },
        {
          type: 'select',
          apiId: 'e',
          label: 'E',
          required: false,
          choices: [
            { value: 'x', label: 'X' },
            { value: 'x', label: 'Y' },
          ],
        },
        { type: 'multiSelect', apiId: 'f', label: 'F', required: false, choices: [] },
        { type: 'reference', apiId: 'g', label: 'G', required: false, maxItems: 2 },
      ],
    });
    expect(paths(issues)).toEqual([
      'fields.0.minLength',
      'fields.1.maxLength',
      'fields.2.currency',
      'fields.3.currency',
      'fields.4.choices.1.value',
      'fields.5.choices',
      'fields.6.maxItems',
    ]);
  });

  it('allows one slug and one SEO field', () => {
    const issues = validateContentTypeSchema(
      schema([
        { type: 'slug', apiId: 'a', label: 'A', required: false },
        { type: 'slug', apiId: 'b', label: 'B', required: false },
        { type: 'seo', apiId: 'c', label: 'C', required: false },
        { type: 'seo', apiId: 'd', label: 'D', required: false },
      ]),
    );
    expect(issues.map((i) => i.message)).toEqual([
      'A content type can have only one slug field.',
      'A content type can have only one SEO field.',
    ]);
  });

  it('requires the title and slug source to be short text fields of the type', () => {
    const issues = validateContentTypeSchema(
      schema(
        [
          { type: 'richText', apiId: 'body', label: 'Body', required: false },
          { type: 'slug', apiId: 'slug', label: 'Slug', required: false, sourceField: 'body' },
        ],
        'missing',
      ),
    );
    expect(paths(issues)).toEqual(['fields.1.sourceField', 'titleField']);
  });
});

describe('validateEntryValues', () => {
  const product = schema(
    [
      { type: 'shortText', apiId: 'name', label: 'Name', required: true, maxLength: 10 },
      { type: 'richText', apiId: 'body', label: 'Body', required: true },
      { type: 'money', apiId: 'price', label: 'Price', required: false, currency: 'EUR' },
      {
        type: 'select',
        apiId: 'size',
        label: 'Size',
        required: false,
        choices: [{ value: 's', label: 'Small' }],
      },
      { type: 'reference', apiId: 'related', label: 'Related', required: false, multiple: true, maxItems: 2 },
      { type: 'seo', apiId: 'seo', label: 'SEO', required: true },
    ],
    'name',
  );

  const valid = {
    name: 'Flat white',
    body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hi' }] }] },
    price: { amount: 350, currency: 'EUR' },
    size: 's',
    related: ['e1', 'e2'],
    seo: { title: 'Flat white', description: 'Our coffee', image: null, noIndex: false },
  };

  it('accepts valid values', () => {
    expect(validateEntryValues(product, valid)).toEqual([]);
  });

  it('treats missing values as rule issues, so a draft still saves', () => {
    const issues = validateEntryValues(product, {});
    expect(paths(issues)).toEqual(['name', 'body', 'seo']);
    expect(canSaveDraft(issues)).toBe(true);
    expect(canPublish(issues)).toBe(false);
  });

  it('treats an empty rich-text document as missing', () => {
    const issues = validateEntryValues(product, {
      ...valid,
      body: { type: 'doc', content: [{ type: 'paragraph' }] },
    });
    expect(issues).toEqual([{ path: ['body'], kind: 'rule', message: 'Required.' }]);
  });

  it('reports wrong JSON types as shape issues, which block a draft save', () => {
    const issues = validateEntryValues(product, {
      ...valid,
      name: 42,
      body: '<p>html</p>',
      price: { amount: 3.5, currency: 'EUR' },
      related: 'e1',
      seo: { title: 'x', canonical: 'y' },
      removed: 'old field',
    });
    expect(paths(issues)).toEqual(['removed', 'name', 'body', 'price', 'related', 'seo.canonical']);
    expect(issues.every((i) => i.kind === 'shape')).toBe(true);
    expect(canSaveDraft(issues)).toBe(false);
  });

  it('reports broken rules on well-shaped values', () => {
    const issues = validateEntryValues(product, {
      ...valid,
      name: 'A very long name',
      price: { amount: 350, currency: 'USD' },
      size: 'xl',
      related: ['e1', 'e1', 'e2'],
      seo: { title: 'x' },
    });
    expect(paths(issues)).toEqual(['name', 'price.currency', 'size', 'related', 'related', 'seo.description']);
    expect(canSaveDraft(issues)).toBe(true);
  });
});

describe('validateFieldValue', () => {
  it('checks slugs', () => {
    const slug: FieldDefinition = { type: 'slug', apiId: 'slug', label: 'Slug', required: false };
    expect(validateFieldValue(slug, 'flat-white-2')).toEqual([]);
    expect(validateFieldValue(slug, 'Flat White')).toHaveLength(1);
    expect(validateFieldValue(slug, 'a--b')).toHaveLength(1);
  });

  it('checks dates, with and without time', () => {
    const day: FieldDefinition = { type: 'date', apiId: 'd', label: 'D', required: false };
    const at: FieldDefinition = { ...day, includeTime: true };
    expect(validateFieldValue(day, '2026-12-08')).toEqual([]);
    expect(validateFieldValue(day, '2026-02-30')).toHaveLength(1);
    expect(validateFieldValue(day, '2026-12-08T10:00:00Z')).toHaveLength(1);
    expect(validateFieldValue(at, '2026-12-08T10:00:00Z')).toEqual([]);
    expect(validateFieldValue(at, '2026-12-08T10:00+01:00')).toEqual([]);
    expect(validateFieldValue(at, '2026-12-08')).toHaveLength(1);
  });

  it('checks numbers', () => {
    const n: FieldDefinition = { type: 'number', apiId: 'n', label: 'N', required: false, integer: true, min: 0, max: 9 };
    expect(validateFieldValue(n, 4)).toEqual([]);
    expect(validateFieldValue(n, 4.5).map((i) => i.message)).toEqual(['Use a whole number.']);
    expect(validateFieldValue(n, -1).map((i) => i.message)).toEqual(['Use 0 or more.']);
    expect(validateFieldValue(n, Number.NaN).map((i) => i.kind)).toEqual(['shape']);
  });

  it('requires a boolean to be set, but false counts', () => {
    const b: FieldDefinition = { type: 'boolean', apiId: 'b', label: 'B', required: true };
    expect(validateFieldValue(b, false)).toEqual([]);
    expect(validateFieldValue(b, undefined)).toHaveLength(1);
  });

  it('rejects deeply nested rich text', () => {
    let node: Record<string, unknown> = { type: 'text', text: 'x' };
    for (let i = 0; i < 60; i++) node = { type: 'paragraph', content: [node] };
    const r: FieldDefinition = { type: 'richText', apiId: 'r', label: 'R', required: false };
    expect(validateFieldValue(r, { type: 'doc', content: [node] }).map((i) => i.kind)).toEqual(['shape']);
  });
});

describe('toApiId', () => {
  it('turns a name into camelCase', () => {
    expect(toApiId('Blog post')).toBe('blogPost');
    expect(toApiId('  Café menu — 2026 ')).toBe('cafeMenu2026');
    expect(toApiId('3D models')).toBe('dModels');
    expect(toApiId('!!!')).toBe('');
  });
});

describe('isApiId', () => {
  it('accepts camelCase starting with a letter, up to the limit', () => {
    expect(isApiId('blogPost')).toBe(true);
    expect(isApiId('a'.repeat(SCHEMA_LIMITS.apiId))).toBe(true);
  });

  it('refuses anything else', () => {
    for (const value of ['', 'BlogPost', '2posts', 'blog-post', 'blog_post', 'a'.repeat(SCHEMA_LIMITS.apiId + 1)]) {
      expect(isApiId(value)).toBe(false);
    }
  });
});
