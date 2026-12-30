// Every row is a distinct faulty statement and its known-good control.
// The harness supplies a boilerplate entry point. Test data never runs.
export const groups = {
  annotations: [
    ['let n: u8 = "1"', 'let n: u8 = 1'],
    ['let s: str = true', 'let s: str = "true"'],
    ['let ok: bool = 0', 'let ok: bool = false'],
    ['let n: u64 = false', 'let n: u64 = 0'],
    ['let x: str = 42', 'let x: str = "42"'],
  ],
  conditionals: [
    ['if 1 { return 0 }', 'if true { return 0 }'],
    ['if "" { return 0 }', 'if "".is_empty() { return 0 }'],
    ['let x: u8 = if true { 1 } else { "a" }', 'let x: u8 = if true { 1 } else { 2 }'],
    ['let x = true && "a"', 'let x = true && ! "a".is_empty()'],
    ['let x = false || 1', 'let x = false || true'],
  ],
  'function calls': [
    ['let n = twice("4")', 'let n = twice(4)'],
    ['let n = twice()', 'let n = twice(0)'],
    ['let n = twice(4, 2)', 'let n = twice(4)'],
    ['let n: bool = twice(6)', 'let n: bool = twice(6) == 12'],
    ['let n: str = twice(twice(2))', 'let n: u8 = twice(twice(2))'],
  ],
  identifiers: [
    ['let n = twcie(0)', 'let n = twice(0)'],
    ['let s = greeting', 'let greeting = "hello"; let s = greeting'],
    ['let size: u64 = value.len()', 'let value = "abc"; let size: u64 = value.len()'],
    ['if enabled { return 0 }', 'let enabled = false; if enabled { return 0 }'],
    ['let names = [name]', 'let name = "a"; let names = [name]'],
  ],
  collections: [
    ['let xs: Vec<u8> = [true]', 'let xs: Vec<u8> = [1]'],
    ['let x: Vec<str> = ["a",1]', 'let x: Vec<str> = ["a","1"]'],
    ['let y: Vec<bool> = false', 'let y: Vec<bool> = [false]'],
    ['let s = ["a"]; let v: bool = s[0]', 'let s = ["a"]; let v: str = s[0]'],
    ['let xs: Vec<str> = []; xs.push(true)', 'let xs: Vec<str> = []; xs.push("yes")'],
  ],
  strings: [
    ['let x: bool = " a ".trim()', 'let x: str = " a ".trim()'],
    ['let x: str = "a".is_empty()', 'let x: bool = "a".is_empty()'],
    ['let x = "a".starts_with(true)', 'let x = "a".starts_with("a")'],
    ['let x: str = "a:b".split(":")', 'let x: Vec<str> = "a:b".split(":")'],
    ['let x = "a".ends_with()', 'let x = "a".ends_with("a")'],
  ],
  'error handling': [
    ['let n = std.num.parse_u64("5")', 'let n = std.num.parse_u64("5") ?? 0'],
    ['let x = std.num.parse_u64(true) ?? 0', 'let x = std.num.parse_u64("1") ?? 0'],
    ['let n: u64 = std.num.parse_u64("0") ?? "zero"', 'let n: u64 = std.num.parse_u64("0") ?? 0'],
    ['let u: u8 = std.num.parse_u64("8") ?? 0', 'let u: u64 = std.num.parse_u64("8") ?? 0'],
    ['let n = std.num.parse_u64() ?? 1', 'let n = std.num.parse_u64("3") ?? 1'],
  ],
  services: [
    ['let v = std.sys.Env.var("PATH")', 'provide { std.sys.Host } { let v = std.sys.Env.var("PATH") }'],
    [
      'let path = std.sys.which("blood", .BinaryOnly)',
      'provide { std.sys.Host } { let path = std.sys.which("blood", .BinaryOnly) }',
    ],
    [
      'let home: str = std.sys.Env.var("HOME") ?? ""',
      'provide { std.sys.Host } { let home: str = std.sys.Env.var("HOME") ?? "" }',
    ],
    [
      'let msg = std.sys.Env.var(false)',
      'provide { std.sys.Host } { let msg = std.sys.Env.var("SHELL") }',
    ],
    [
      'let bin = std.sys.which("tool")',
      'provide { std.sys.Host } { let bin = std.sys.which("tool", .BinaryOnly) }',
    ],
  ],
  punctuation: [
    ['let n = twice(1', 'let n = twice(1)'],
    ['let n = [true, false', 'let n = [true, false]'],
    ['let s = "abc', 'let s = "abc"'],
    ['let = 4', 'let x: u8 = 4'],
    ['let b: bool =', 'let b: bool = true'],
  ],
  assignment: [
    ['let n: u8 = 0; n = "1"', 'let n: u8 = 0; n = 1'],
    ['let s = "a"; s = true', 'let s = "a"; s = "b"'],
    ['let x = true; x = twice(2)', 'let x = true; x = twice(2) == 4'],
    ['let xs = ["a"]; xs = "b"', 'let xs = ["a"]; xs = ["b"]'],
    ['let x = false; x = "a".len()', 'let x = false; x = "a".is_empty()'],
  ],
};
export function program(line) {
  return (
    'namespace sensor\npriv fn twice(x: u8) -> u8 { x + x }\npub fn main() -> u8 {\n    ' +
    line +
    '\n    0\n}\n'
  );
}
