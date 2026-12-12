import { z } from 'zod';

export type JsonSchemaNode = {
  type?: string | string[];
  properties?: Record<string, JsonSchemaNode>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchemaNode;
  enum?: Array<string | number | boolean>;
  anyOf?: JsonSchemaNode[];
  description?: string;
};

/**
 * Wraps a JSON Schema node to also allow `null` while remaining compatible with
 * ASI:One / OpenAI strict JSON Schema (where every property must be in `required`).
 */
function makeNullable(node: JsonSchemaNode): JsonSchemaNode {
  if (node.anyOf) {
    const hasNull = node.anyOf.some((n) => n.type === 'null');
    return hasNull ? node : { ...node, anyOf: [...node.anyOf, { type: 'null' }] };
  }
  if (typeof node.type === 'string') {
    if (node.type === 'null') return node;
    if (node.type === 'object' || node.type === 'array' || node.enum) {
      return { anyOf: [node, { type: 'null' }] };
    }
    return { ...node, type: [node.type, 'null'] };
  }
  if (Array.isArray(node.type)) {
    return node.type.includes('null') ? node : { ...node, type: [...node.type, 'null'] };
  }
  return { anyOf: [node, { type: 'null' }] };
}

function convertInner(schema: z.ZodTypeAny): { node: JsonSchemaNode; nullable: boolean } {
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable) {
    const inner = convertInner(schema.unwrap());
    return { node: makeNullable(inner.node), nullable: true };
  }

  if (schema instanceof z.ZodDefault || schema instanceof z.ZodCatch) {
    const inner = convertInner(schema._def.innerType);
    return { node: makeNullable(inner.node), nullable: true };
  }

  if (schema instanceof z.ZodEffects) {
    return convertInner(schema._def.schema);
  }

  if (schema instanceof z.ZodPipeline) {
    // For `.transform(...).pipe(z.enum(...))`, emit the target output schema.
    return convertInner(schema._def.out);
  }

  if (schema instanceof z.ZodString) {
    return { node: { type: 'string' }, nullable: false };
  }

  if (schema instanceof z.ZodNumber) {
    return { node: { type: schema.isInt ? 'integer' : 'number' }, nullable: false };
  }

  if (schema instanceof z.ZodBoolean) {
    return { node: { type: 'boolean' }, nullable: false };
  }

  if (schema instanceof z.ZodEnum) {
    return { node: { type: 'string', enum: [...schema.options] }, nullable: false };
  }

  if (schema instanceof z.ZodLiteral) {
    const val = schema.value;
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      return { node: { type: typeof val, enum: [val] }, nullable: false };
    }
    throw new Error(`Unsupported ZodLiteral value type: ${typeof val}`);
  }

  if (schema instanceof z.ZodArray) {
    const item = convertInner(schema.element);
    return { node: { type: 'array', items: item.node }, nullable: false };
  }

  if (schema instanceof z.ZodObject) {
    const shape = schema.shape as Record<string, z.ZodTypeAny>;
    const properties: Record<string, JsonSchemaNode> = {};
    const required: string[] = [];

    for (const [key, propSchema] of Object.entries(shape)) {
      const converted = convertInner(propSchema);
      properties[key] = converted.node;
      required.push(key);
    }

    return {
      node: {
        type: 'object',
        properties,
        required,
        additionalProperties: false,
      },
      nullable: false,
    };
  }

  throw new Error(
    `Unsupported Zod schema type for ASI:One strict JSON Schema conversion: ${schema.constructor.name}`
  );
}

/**
 * Converts a Zod schema into an ASI:One strict JSON Schema object
 * (`additionalProperties: false`, all keys in `required`, optional/nullish keys nullable).
 * Preserves the original Zod schema untouched for post-parse validation.
 */
export function zodToAsiStrictJsonSchema(schema: z.ZodTypeAny): JsonSchemaNode {
  const { node } = convertInner(schema);
  if (node.type !== 'object') {
    throw new Error('Top-level ASI:One strict JSON Schema must be an object.');
  }
  return node;
}
