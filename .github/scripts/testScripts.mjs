// The npm scripts `test` and `test:coverage` run the same test files. Node reads a coverage flag only before the
// patterns, so the coverage script has to spell the patterns out again. This finds the patterns in a script, so a
// test can fail when the two lists drift apart.

// What the coverage script has to carry before its patterns: the flag that turns coverage on, and what stays out of it.
export const COVERAGE_FLAGS = [
  '--experimental-test-coverage',
  '--test-coverage-exclude="**/dist/**"',
  '--test-coverage-exclude="**/*.test.*"',
  '--test-coverage-exclude="**/*.testing.*"',
];

// A pattern is a double quoted word that stands alone. A quoted value after `=`, as in a coverage flag, is not one.
export function testPatterns(command) {
  return [...command.matchAll(/(?:^|\s)"([^"]+)"/g)].map((match) => match[1]);
}

export function samePatterns(first, second) {
  const a = testPatterns(first);
  const b = testPatterns(second);
  return a.length > 0 && a.length === b.length && a.every((pattern, index) => pattern === b[index]);
}

// Every coverage flag is there, and each comes before the first pattern, since Node ignores one that comes after.
export function flagsBeforePatterns(command) {
  const [first] = testPatterns(command);
  if (first === undefined) return false;
  const firstAt = command.indexOf(` "${first}"`);
  return COVERAGE_FLAGS.every((flag) => {
    const at = command.indexOf(flag);
    return at !== -1 && at < firstAt;
  });
}
