// How the checks read a tool's arguments: one that may be null, as Python's `str | None`, counts as the type it takes.

// Python and zod give these texts no maximum length, so a nullable one is left as the server wrote it.
const FIXED_FORMATS = new Set(['date', 'time', 'date-time', 'duration', 'uuid']);

const formsOf = (schema) => schema.anyOf ?? schema.oneOf ?? [schema];
const typesOf = ({ type }) => [type].flat().filter((each) => each !== 'null');
const isFixed = (form) => form.const !== undefined || FIXED_FORMATS.has(form.format);
const isFreeText = (form) => typesOf(form).includes('string') && !form.enum && !isFixed(form);

export function takesNull(schema) {
  return formsOf(schema).some(({ type }) => [type].flat().includes('null'));
}

// `mixed` marks a text that may also be something else, such as `str | int`: it can carry a hostile value, but a
// healthy one, such as Python's Decimal, has no length to declare.
function readField(key, schema) {
  if (typeof schema.type === 'string') {
    return { key, schema, plain: true, mixed: false };
  }
  const forms = formsOf(schema).filter(({ type }) => type !== 'null');
  const mixed = forms.length !== 1 || typesOf(forms[0]).length !== 1;
  const form = mixed ? forms.find(isFreeText) : forms[0];
  if (!form || isFixed(form)) {
    return { key, schema, plain: false, mixed };
  }
  const type = mixed ? 'string' : typesOf(form)[0];
  return { key, schema: { ...form, ...schema, type }, plain: false, mixed };
}

export function fieldsOf(tool) {
  return Object.entries(tool.inputSchema?.properties ?? {}).map(([key, schema]) => readField(key, schema));
}
