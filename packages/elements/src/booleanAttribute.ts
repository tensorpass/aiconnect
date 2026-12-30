// Reads an attribute that turns something on, such as `open` or `hide-launcher`. React 18 and Vue 3 write a boolean
// bound to an attribute of a custom element as text, and Astro and Svelte do too, so `false` reads as off, as no
// attribute does. The attribute alone, or with any other value, reads as on. The loader reads it too, within its
// 10 KB, so this module imports nothing and an absent attribute reads as `false`.

export const isOn = (element: Element, name: string): boolean =>
  (element.getAttribute(name) ?? 'false').trim() !== 'false';
