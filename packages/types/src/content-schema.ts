// The field schema stored on a content type, and the rules that check it and
// the entries written against it. The API and the web app share this file:
// the API enforces it, the generated editor uses it to validate while typing.
// See "Field schema format" in docs/decisions.md.

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

export const CONTENT_SCHEMA_VERSION = 1;

export const FIELD_TYPES = [
  'shortText',
  'longText',
  'richText',
  'slug',
  'number',
  'money',
  'date',
  'boolean',
  'select',
  'multiSelect',
  'media',
  'reference',
  'seo',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
  shortText: 'Short text',
  longText: 'Long text',
  richText: 'Rich text',
  slug: 'Slug',
  number: 'Number',
  money: 'Money',
  date: 'Date',
  boolean: 'Yes or no',
  select: 'Select',
  multiSelect: 'Multi-select',
  media: 'Media',
  reference: 'Reference',
  seo: 'SEO',
};

export const MEDIA_KINDS = ['image', 'video', 'audio', 'document'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export interface SelectChoice {
  // Stored in entries. Can't change once entries use it.
  value: string;
  label: string;
}

interface FieldBase<T extends FieldType> {
  type: T;
  // The key of this field's value in an entry. Starts with a lowercase letter,
  // then letters and digits. Can't change once the type has entries.
  apiId: string;
  label: string;
  required: boolean;
  helpText?: string;
}

export interface ShortTextField extends FieldBase<'shortText'> {
  minLength?: number;
  maxLength?: number; // at most SHORT_TEXT_MAX
}
export interface LongTextField extends FieldBase<'longText'> {
  minLength?: number;
  maxLength?: number; // at most LONG_TEXT_MAX
}
export type RichTextField = FieldBase<'richText'>;
export interface SlugField extends FieldBase<'slug'> {
  // A shortText field the editor fills the slug from until it is edited.
  sourceField?: string;
}
export interface NumberField extends FieldBase<'number'> {
  integer?: boolean;
  min?: number;
  max?: number;
}
export interface MoneyField extends FieldBase<'money'> {
  // ISO 4217 code, such as "EUR".
  currency: string;
}
export interface DateField extends FieldBase<'date'> {
  // Without time the value is "2026-12-08"; with time it is an ISO timestamp.
  includeTime?: boolean;
}
export type BooleanField = FieldBase<'boolean'>;
export interface SelectField extends FieldBase<'select'> {
  choices: SelectChoice[];
}
export interface MultiSelectField extends FieldBase<'multiSelect'> {
  choices: SelectChoice[];
  minItems?: number;
  maxItems?: number;
}
export interface MediaField extends FieldBase<'media'> {
  multiple?: boolean;
  // Omitted or empty: any kind.
  accept?: MediaKind[];
  minItems?: number;
  maxItems?: number;
}
export interface ReferenceField extends FieldBase<'reference'> {
  multiple?: boolean;
  // API IDs of the content types that may be chosen. Omitted or empty: any.
  contentTypes?: string[];
  minItems?: number;
  maxItems?: number;
}
// A fixed group: title, description, social image and a no-index switch.
// Required means the title and the description are filled in.
export type SeoField = FieldBase<'seo'>;

export type FieldDefinition =
  | ShortTextField
  | LongTextField
  | RichTextField
  | SlugField
  | NumberField
  | MoneyField
  | DateField
  | BooleanField
  | SelectField
  | MultiSelectField
  | MediaField
  | ReferenceField
  | SeoField;

// Stored as JSON on the content type. Field order is the array order, which is
// the order of the generated editor.
export interface ContentTypeSchema {
  version: typeof CONTENT_SCHEMA_VERSION;
  // apiId of the shortText field used as the entry's title in lists and
  // headers. Null when the type has none; entries then show "Untitled".
  titleField: string | null;
  fields: FieldDefinition[];
}

// ---------------------------------------------------------------------------
// Entry values
// ---------------------------------------------------------------------------

// Tiptap's document JSON, as RichTextEditor in packages/ui produces it.
export interface RichTextNode {
  type: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: RichTextNode[];
}
export interface RichTextDocument extends RichTextNode {
  type: 'doc';
}

export interface MoneyValue {
  // In the currency's minor unit (cents), so sums are exact.
  amount: number;
  currency: string;
}

export interface SeoValue {
  title?: string;
  description?: string;
  image?: string | null; // media asset ID
  noIndex?: boolean;
}

// The JSON value each field type stores in an entry. A missing key or null
// means empty.
export interface FieldValueMap {
  shortText: string;
  longText: string;
  richText: RichTextDocument;
  slug: string;
  number: number;
  money: MoneyValue;
  date: string;
  boolean: boolean;
  select: string;
  multiSelect: string[];
  media: string | string[]; // media asset IDs; an array when `multiple`
  reference: string | string[]; // entry IDs; an array when `multiple`
  seo: SeoValue;
}

export type EntryValues = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

export const SCHEMA_LIMITS = {
  fields: 100,
  apiId: 64,
  label: 80,
  helpText: 300,
  choices: 100,
  choiceValue: 100,
} as const;

export const SHORT_TEXT_MAX = 255;
export const LONG_TEXT_MAX = 50_000;
export const SLUG_MAX = 200;
export const SEO_LIMITS = {
  title: 120,
  description: 320,
  // What search engines usually show; the editor counts against these.
  recommendedTitle: 60,
  recommendedDescription: 155,
} as const;

// Keys the delivery API puts beside field values, so no field may use them.
export const RESERVED_API_IDS = [
  'id',
  'type',
  'status',
  'sys',
  'createdAt',
  'updatedAt',
  'publishedAt',
] as const;

const API_ID = /^[a-z][a-zA-Z0-9]*$/;

// Whether a string can be used as an API ID, for a field or a content type.
export function isApiId(value: string): boolean {
  return API_ID.test(value) && value.length <= SCHEMA_LIMITS.apiId;
}
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CURRENCY = /^[A-Z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

// ---------------------------------------------------------------------------
// Starting points
// ---------------------------------------------------------------------------

// "Title, slug, body": one of the two ways a new content type can start.
export function starterSchema(): ContentTypeSchema {
  return {
    version: CONTENT_SCHEMA_VERSION,
    titleField: 'title',
    fields: [
      { type: 'shortText', apiId: 'title', label: 'Title', required: true },
      { type: 'slug', apiId: 'slug', label: 'Slug', required: true, sourceField: 'title' },
      { type: 'richText', apiId: 'body', label: 'Body', required: false },
    ],
  };
}

export function emptySchema(): ContentTypeSchema {
  return { version: CONTENT_SCHEMA_VERSION, titleField: null, fields: [] };
}

// "Blog post" → "blogPost". Returns "" when nothing usable is left.
export function toApiId(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  const joined = words
    .map((word, i) =>
      i === 0 ? word.toLowerCase() : word[0].toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join('');
  return joined.replace(/^[0-9]+/, '').slice(0, SCHEMA_LIMITS.apiId);
}

// ---------------------------------------------------------------------------
// Checking a schema
// ---------------------------------------------------------------------------

export interface SchemaIssue {
  // Where the problem is, e.g. ["fields", "2", "choices"].
  path: string[];
  message: string;
}

type OptionKind = 'boolean' | 'count' | 'number' | 'string' | 'apiIds' | 'choices' | 'mediaKinds';

const BASE_OPTIONS: Record<string, OptionKind> = {
  type: 'string',
  apiId: 'string',
  label: 'string',
  required: 'boolean',
  helpText: 'string',
};

const TYPE_OPTIONS: Record<FieldType, Record<string, OptionKind>> = {
  shortText: { minLength: 'count', maxLength: 'count' },
  longText: { minLength: 'count', maxLength: 'count' },
  richText: {},
  slug: { sourceField: 'string' },
  number: { integer: 'boolean', min: 'number', max: 'number' },
  money: { currency: 'string' },
  date: { includeTime: 'boolean' },
  boolean: {},
  select: { choices: 'choices' },
  multiSelect: { choices: 'choices', minItems: 'count', maxItems: 'count' },
  media: { multiple: 'boolean', accept: 'mediaKinds', minItems: 'count', maxItems: 'count' },
  reference: { multiple: 'boolean', contentTypes: 'apiIds', minItems: 'count', maxItems: 'count' },
  seo: {},
};

// Checks a schema sent by a client. An empty result means `input` is a valid
// ContentTypeSchema. It does not check that referenced content types exist;
// the API does that.
export function validateContentTypeSchema(input: unknown): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const add = (path: string[], message: string) => issues.push({ path, message });

  if (!isRecord(input)) return [{ path: [], message: 'The schema must be an object.' }];
  for (const key of Object.keys(input)) {
    if (!['version', 'titleField', 'fields'].includes(key)) add([key], 'Unknown property.');
  }
  if (input.version !== CONTENT_SCHEMA_VERSION) {
    add(['version'], `Version must be ${CONTENT_SCHEMA_VERSION}.`);
  }
  if (!Array.isArray(input.fields)) {
    add(['fields'], 'Fields must be a list.');
    return issues;
  }
  if (input.fields.length > SCHEMA_LIMITS.fields) {
    add(['fields'], `A content type can have at most ${SCHEMA_LIMITS.fields} fields.`);
  }

  const byApiId = new Map<string, Record<string, unknown>>();
  input.fields.forEach((field: unknown, index) => {
    const at = ['fields', String(index)];
    if (!isRecord(field)) return add(at, 'Each field must be an object.');
    if (!FIELD_TYPES.includes(field.type as FieldType)) {
      return add([...at, 'type'], 'Unknown field type.');
    }
    const type = field.type as FieldType;
    const allowed = { ...BASE_OPTIONS, ...TYPE_OPTIONS[type] };
    for (const [key, value] of Object.entries(field)) {
      const kind = allowed[key];
      if (!kind) add([...at, key], `Unknown property for a ${FIELD_TYPE_LABELS[type]} field.`);
      else if (value !== undefined) checkOption([...at, key], kind, value, add);
    }

    const apiId = field.apiId;
    if (typeof apiId === 'string') {
      if (!isApiId(apiId)) {
        add(
          [...at, 'apiId'],
          `Use letters and digits, starting with a lowercase letter, up to ${SCHEMA_LIMITS.apiId} characters.`,
        );
      } else if ((RESERVED_API_IDS as readonly string[]).includes(apiId)) {
        add([...at, 'apiId'], `"${apiId}" is reserved.`);
      } else if (byApiId.has(apiId)) {
        add([...at, 'apiId'], `Another field already uses "${apiId}".`);
      } else {
        byApiId.set(apiId, field);
      }
    } else {
      add([...at, 'apiId'], 'Required.');
    }
    if (typeof field.label !== 'string' || !field.label.trim()) {
      add([...at, 'label'], 'Required.');
    } else if (field.label.length > SCHEMA_LIMITS.label) {
      add([...at, 'label'], `Use ${SCHEMA_LIMITS.label} characters or fewer.`);
    }
    if (typeof field.required !== 'boolean') add([...at, 'required'], 'Required.');
    if (typeof field.helpText === 'string' && field.helpText.length > SCHEMA_LIMITS.helpText) {
      add([...at, 'helpText'], `Use ${SCHEMA_LIMITS.helpText} characters or fewer.`);
    }

    checkRange(at, field, 'minLength', 'maxLength', add);
    checkRange(at, field, 'min', 'max', add);
    checkRange(at, field, 'minItems', 'maxItems', add);
    if (type === 'shortText' && num(field.maxLength) > SHORT_TEXT_MAX) {
      add([...at, 'maxLength'], `Short text can hold at most ${SHORT_TEXT_MAX} characters.`);
    }
    if (type === 'longText' && num(field.maxLength) > LONG_TEXT_MAX) {
      add([...at, 'maxLength'], `Long text can hold at most ${LONG_TEXT_MAX} characters.`);
    }
    if ((type === 'select' || type === 'multiSelect') && !Array.isArray(field.choices)) {
      add([...at, 'choices'], 'Add at least one choice.');
    }
    if (type === 'money' && field.currency === undefined) {
      add([...at, 'currency'], 'Required.');
    }
    if (type === 'money' && typeof field.currency === 'string' && !CURRENCY.test(field.currency)) {
      add([...at, 'currency'], 'Use a three-letter currency code, such as EUR.');
    }
    if ((type === 'media' || type === 'reference') && field.multiple !== true) {
      for (const key of ['minItems', 'maxItems']) {
        if (field[key] !== undefined) add([...at, key], 'Only for fields that allow several.');
      }
    }
  });

  // Rules across fields.
  const fields = input.fields as unknown[];
  const countOf = (type: FieldType) => fields.filter((f) => isRecord(f) && f.type === type).length;
  if (countOf('slug') > 1) add(['fields'], 'A content type can have only one slug field.');
  if (countOf('seo') > 1) add(['fields'], 'A content type can have only one SEO field.');

  fields.forEach((field, index) => {
    if (!isRecord(field) || field.type !== 'slug' || field.sourceField === undefined) return;
    const source = byApiId.get(String(field.sourceField));
    if (!source || source.type !== 'shortText') {
      add(['fields', String(index), 'sourceField'], 'Must be a short text field of this type.');
    }
  });

  if (input.titleField !== null) {
    const title = typeof input.titleField === 'string' ? byApiId.get(input.titleField) : undefined;
    if (!title || title.type !== 'shortText') {
      add(['titleField'], 'Must be a short text field of this type, or null.');
    }
  }
  return issues;
}

function checkOption(
  path: string[],
  kind: OptionKind,
  value: unknown,
  add: (path: string[], message: string) => void,
) {
  switch (kind) {
    case 'boolean':
      if (typeof value !== 'boolean') add(path, 'Must be true or false.');
      return;
    case 'count':
      if (!Number.isSafeInteger(value) || (value as number) < 0) {
        add(path, 'Must be a whole number, 0 or more.');
      }
      return;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) add(path, 'Must be a number.');
      return;
    case 'string':
      if (typeof value !== 'string') add(path, 'Must be text.');
      return;
    case 'apiIds':
      if (!Array.isArray(value) || value.some((v) => typeof v !== 'string' || !API_ID.test(v))) {
        add(path, 'Must be a list of content type API IDs.');
      }
      return;
    case 'mediaKinds':
      if (!Array.isArray(value) || value.some((v) => !MEDIA_KINDS.includes(v as MediaKind))) {
        add(path, `Must be a list of: ${MEDIA_KINDS.join(', ')}.`);
      }
      return;
    case 'choices': {
      if (!Array.isArray(value)) return add(path, 'Must be a list.');
      if (value.length === 0) return add(path, 'Add at least one choice.');
      if (value.length > SCHEMA_LIMITS.choices) {
        return add(path, `At most ${SCHEMA_LIMITS.choices} choices.`);
      }
      const seen = new Set<string>();
      value.forEach((choice: unknown, i) => {
        const at = [...path, String(i)];
        if (
          !isRecord(choice) ||
          Object.keys(choice).some((k) => k !== 'value' && k !== 'label') ||
          typeof choice.value !== 'string' ||
          typeof choice.label !== 'string'
        ) {
          return add(at, 'Each choice needs a value and a label, and nothing else.');
        }
        if (!choice.value.trim() || choice.value.length > SCHEMA_LIMITS.choiceValue) {
          add([...at, 'value'], `Use 1 to ${SCHEMA_LIMITS.choiceValue} characters.`);
        }
        if (!choice.label.trim()) add([...at, 'label'], 'Required.');
        if (seen.has(choice.value)) add([...at, 'value'], 'Each choice needs its own value.');
        seen.add(choice.value);
      });
      return;
    }
  }
}

function checkRange(
  at: string[],
  field: Record<string, unknown>,
  minKey: string,
  maxKey: string,
  add: (path: string[], message: string) => void,
) {
  const min = field[minKey];
  const max = field[maxKey];
  if (typeof min === 'number' && typeof max === 'number' && min > max) {
    add([...at, minKey], `Can't be more than ${maxKey}.`);
  }
}

// ---------------------------------------------------------------------------
// Checking entry values
// ---------------------------------------------------------------------------

// A "shape" issue means the value is not the JSON its field stores; the API
// refuses to save it, even as a draft. A "rule" issue means the value breaks a
// rule of the field (required, length, a choice that was removed); a draft
// still saves, but publishing is blocked.
export type EntryIssueKind = 'shape' | 'rule';

export interface EntryIssue {
  // The field's apiId, then any key inside the value, e.g. ["seo", "title"].
  path: string[];
  kind: EntryIssueKind;
  message: string;
}

export function canSaveDraft(issues: EntryIssue[]): boolean {
  return issues.every((issue) => issue.kind === 'rule');
}

export function canPublish(issues: EntryIssue[]): boolean {
  return issues.length === 0;
}

// Checks an entry's values against its type's schema. Values of fields that no
// longer exist are reported as shape issues, so the API drops or refuses them.
export function validateEntryValues(schema: ContentTypeSchema, values: unknown): EntryIssue[] {
  if (!isRecord(values)) return [{ path: [], kind: 'shape', message: 'Values must be an object.' }];
  const issues: EntryIssue[] = [];
  const known = new Set(schema.fields.map((f) => f.apiId));
  for (const key of Object.keys(values)) {
    if (!known.has(key)) issues.push({ path: [key], kind: 'shape', message: 'No such field.' });
  }
  for (const field of schema.fields) {
    issues.push(...validateFieldValue(field, values[field.apiId]));
  }
  return issues;
}

// Checks one field's value. The editor calls this while a person types.
export function validateFieldValue(field: FieldDefinition, value: unknown): EntryIssue[] {
  const issues: EntryIssue[] = [];
  const shape = (message: string, path: string[] = []) =>
    issues.push({ path: [field.apiId, ...path], kind: 'shape', message });
  const rule = (message: string, path: string[] = []) =>
    issues.push({ path: [field.apiId, ...path], kind: 'rule', message });

  if (isEmptyValue(field, value)) {
    if (value !== undefined && value !== null) checkShape(field, value, shape);
    if (field.required && !issues.length) rule('Required.');
    return issues;
  }
  checkShape(field, value, shape);
  if (issues.length) return issues;

  switch (field.type) {
    case 'shortText':
    case 'longText': {
      const text = value as string;
      const max = field.maxLength ?? (field.type === 'shortText' ? SHORT_TEXT_MAX : LONG_TEXT_MAX);
      if (field.minLength !== undefined && text.length < field.minLength) {
        rule(`Use at least ${field.minLength} characters.`);
      }
      if (text.length > max) rule(`Use ${max} characters or fewer.`);
      break;
    }
    case 'slug': {
      const slug = value as string;
      if (!SLUG.test(slug)) rule('Use lowercase letters, digits and single hyphens.');
      if (slug.length > SLUG_MAX) rule(`Use ${SLUG_MAX} characters or fewer.`);
      break;
    }
    case 'number': {
      const n = value as number;
      if (field.integer && !Number.isInteger(n)) rule('Use a whole number.');
      if (field.min !== undefined && n < field.min) rule(`Use ${field.min} or more.`);
      if (field.max !== undefined && n > field.max) rule(`Use ${field.max} or less.`);
      break;
    }
    case 'money': {
      const money = value as MoneyValue;
      if (money.currency !== field.currency) {
        rule(`Use ${field.currency}.`, ['currency']);
      }
      break;
    }
    case 'date':
      if (field.includeTime ? !isDateTime(value as string) : !isDate(value as string)) {
        rule(field.includeTime ? 'Use a date and time.' : 'Use a date.');
      }
      break;
    case 'select':
      if (!field.choices.some((c) => c.value === value)) rule('Pick one of the choices.');
      break;
    case 'multiSelect': {
      const picked = value as string[];
      picked.forEach((v, i) => {
        if (!field.choices.some((c) => c.value === v)) {
          rule('Pick one of the choices.', [String(i)]);
        }
      });
      checkList(picked, field.minItems, field.maxItems, rule);
      break;
    }
    case 'media':
    case 'reference':
      if (field.multiple) checkList(value as string[], field.minItems, field.maxItems, rule);
      break;
    case 'seo': {
      const seo = value as SeoValue;
      if (field.required && !seo.title?.trim()) rule('Required.', ['title']);
      if (field.required && !seo.description?.trim()) rule('Required.', ['description']);
      if ((seo.title?.length ?? 0) > SEO_LIMITS.title) {
        rule(`Use ${SEO_LIMITS.title} characters or fewer.`, ['title']);
      }
      if ((seo.description?.length ?? 0) > SEO_LIMITS.description) {
        rule(`Use ${SEO_LIMITS.description} characters or fewer.`, ['description']);
      }
      break;
    }
  }
  return issues;
}

function checkShape(
  field: FieldDefinition,
  value: unknown,
  shape: (message: string, path?: string[]) => void,
) {
  switch (field.type) {
    case 'shortText':
    case 'longText':
    case 'slug':
    case 'date':
    case 'select':
      if (typeof value !== 'string') shape('Must be text.');
      return;
    case 'richText':
      if (!isRichTextDocument(value)) shape('Must be a rich-text document.');
      return;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) shape('Must be a number.');
      return;
    case 'money':
      if (
        !isRecord(value) ||
        Object.keys(value).some((k) => k !== 'amount' && k !== 'currency') ||
        !Number.isSafeInteger(value.amount) ||
        typeof value.currency !== 'string'
      ) {
        shape('Must be an amount in minor units and a currency.');
      }
      return;
    case 'boolean':
      if (typeof value !== 'boolean') shape('Must be true or false.');
      return;
    case 'multiSelect':
      if (!isStringArray(value)) shape('Must be a list of text.');
      return;
    case 'media':
    case 'reference':
      if (field.multiple ? !isStringArray(value) : typeof value !== 'string') {
        shape(field.multiple ? 'Must be a list of IDs.' : 'Must be an ID.');
      }
      return;
    case 'seo': {
      if (!isRecord(value)) return shape('Must be an object.');
      for (const [key, v] of Object.entries(value)) {
        const ok =
          key === 'title' || key === 'description'
            ? typeof v === 'string'
            : key === 'image'
              ? v === null || typeof v === 'string'
              : key === 'noIndex'
                ? typeof v === 'boolean'
                : false;
        if (!ok) shape(Object.hasOwn(SEO_KEYS, key) ? 'Wrong type.' : 'Unknown property.', [key]);
      }
      return;
    }
  }
}

const SEO_KEYS = { title: 1, description: 1, image: 1, noIndex: 1 };

// What counts as "not filled in" for the required rule.
export function isEmptyValue(field: FieldDefinition, value: unknown): boolean {
  if (value === undefined || value === null) return true;
  switch (field.type) {
    case 'shortText':
    case 'longText':
    case 'slug':
    case 'date':
    case 'select':
      return typeof value === 'string' && value.trim() === '';
    case 'richText':
      return isRichTextDocument(value) && !hasRichTextContent(value);
    case 'multiSelect':
      return Array.isArray(value) && value.length === 0;
    case 'media':
    case 'reference':
      return field.multiple ? Array.isArray(value) && value.length === 0 : value === '';
    case 'seo':
      return (
        isRecord(value) &&
        !(typeof value.title === 'string' && value.title.trim()) &&
        !(typeof value.description === 'string' && value.description.trim()) &&
        !value.image &&
        value.noIndex === undefined
      );
    default:
      return false;
  }
}

function checkList(
  list: string[],
  minItems: number | undefined,
  maxItems: number | undefined,
  rule: (message: string, path?: string[]) => void,
) {
  if (minItems !== undefined && list.length < minItems) rule(`Choose at least ${minItems}.`);
  if (maxItems !== undefined && list.length > maxItems) rule(`Choose ${maxItems} or fewer.`);
  if (new Set(list).size !== list.length) rule('Each item can be chosen only once.');
}

const RICH_TEXT_MAX_DEPTH = 50;

function isRichTextDocument(value: unknown): value is RichTextDocument {
  return isRecord(value) && value.type === 'doc' && isRichTextNode(value, 0);
}

function isRichTextNode(value: unknown, depth: number): boolean {
  if (depth > RICH_TEXT_MAX_DEPTH || !isRecord(value) || typeof value.type !== 'string') {
    return false;
  }
  if (value.text !== undefined && typeof value.text !== 'string') return false;
  if (value.attrs !== undefined && !isRecord(value.attrs)) return false;
  if (
    value.marks !== undefined &&
    (!Array.isArray(value.marks) ||
      value.marks.some((m) => !isRecord(m) || typeof m.type !== 'string'))
  ) {
    return false;
  }
  if (value.content === undefined) return true;
  return Array.isArray(value.content) && value.content.every((c) => isRichTextNode(c, depth + 1));
}

// Text, or any node other than an empty paragraph or line break (an image, a
// divider), counts as content.
function hasRichTextContent(node: RichTextNode): boolean {
  if (node.type === 'text') return !!node.text?.trim();
  const children = node.content ?? [];
  if (!['doc', 'paragraph', 'hardBreak'].includes(node.type) && children.length === 0) return true;
  return children.some(hasRichTextContent);
}

function isDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isDateTime(value: string): boolean {
  return DATE_TIME.test(value) && isDate(value.slice(0, 10)) && !Number.isNaN(Date.parse(value));
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown): number {
  return typeof value === 'number' ? value : 0;
}
