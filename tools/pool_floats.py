"""Share frequently repeated f32 literals in Binaryen's disassembly."""

from collections import Counter
import re
import sys


# Preserve types, data segments, exports and global initializers verbatim.
header, start, code = sys.stdin.read().partition("\n (func ")
if not start:
    sys.exit("No function bodies found in wasm-dis output")

# A literal costs five bytes. A get costs two while the index fits in a
# single byte. Leave index 0 for the stack pointer. Reuse the original text
# for the initializer to preserve its exact f32 value, including signed zero.
literal = re.compile(r"\(f32\.const [-+.0-9e]+\)")
frequent = Counter(literal.findall(code)).most_common(127)
names = {value: f"$pool{i}" for i, (value, count) in enumerate(frequent) if count >= 4}
declarations = "".join(f"\n (global {name} f32 {value})" for value, name in names.items())


def load(match):
    name = names.get(match[0])
    return f"(global.get {name})" if name else match[0]


sys.stdout.write(header + declarations + start + literal.sub(load, code))
