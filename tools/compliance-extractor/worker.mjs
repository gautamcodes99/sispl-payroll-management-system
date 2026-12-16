import { read } from './reader.mjs';
import { parse } from './parse.mjs';
import { readFileSync } from 'node:fs';
try {
  const pdf = readFileSync(0);
  if (!pdf.length || pdf.length > 10485760) throw Error();
  const output = parse(await read(pdf));
  process.stdout.write(JSON.stringify(output));
} catch {
  process.exitCode = 2;
}
