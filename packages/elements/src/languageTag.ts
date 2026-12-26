// A site names its language the way its own settings do, often with a region: ar-EG, ar-SA, fr_CA. The
// modules ship one copy per language, so a tag the modules do not speak as written is read as its language:
// ar-EG enables the Arabic copy and its right to left layout. Chinese ships two copies: a tag that names
// Taiwan or the traditional script, zh-TW or zh-Hant, reads as zh-TW, and every other Chinese tag as zh,
// the simplified copy.

export function spokenLanguage<T extends string>(tag: string, spoken: Record<T, unknown>): T | undefined {
  const own = (name: string): name is T => Object.hasOwn(spoken, name);
  if (own(tag)) {
    return tag;
  }
  const traditional = tag.trim().replace(/^zh[-_](tw|hant)([-_].*)?$/i, 'zh-TW');
  if (own(traditional)) {
    return traditional;
  }
  const language = tag.trim().split(/[-_]/, 1)[0].toLowerCase();
  return own(language) ? language : undefined;
}
