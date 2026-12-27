// The fields of a tool's JSON result that hold an address the answer guard holds back. The guard reads a field of a
// result as the tools' own only when the whole string is one address that starts with http:// or https://, so an
// answer that copies a field written as www.shop.example, HTTPS://shop.example, an address with a space around it,
// a mailto: link, or an address written inside free text stops. A whole https:// address in the field is the fix,
// and a whole email address needs none.

const ADDRESS_IN_TEXT = /(?:https?:\/\/|ftp:\/\/|www\.|mailto:)[^\s()>"'`*]/i;
const WHOLE_ADDRESS = /^https?:\/\/\S+$/;

// The fields are named the way a site reads them, so shops[2].website names one shop's address.
function fieldsIn(value, at, fields) {
  if (typeof value === 'string') {
    if (ADDRESS_IN_TEXT.test(value) && !WHOLE_ADDRESS.test(value)) {
      fields.push({ at, value });
    }
    return;
  }
  if (typeof value === 'object' && value !== null) {
    const indexed = Array.isArray(value);
    for (const [key, item] of Object.entries(value)) {
      const path = at === '' ? key : indexed ? `${at}[${key}]` : `${at}.${key}`;
      fieldsIn(item, path, fields);
    }
  }
}

// The strings are read from the parsed result, since a lone string or a plain text gives no fields.
export function heldAddresses(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [];
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return [];
  }
  const fields = [];
  fieldsIn(parsed, '', fields);
  return fields;
}
