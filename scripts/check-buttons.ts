#!/usr/bin/env bun
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ALLOWED = [
  /^src\/components\/shared\/fatal\//,
  /^src\/components\/shared\/db\//,
  /^src\/components\/shared\/splash\//,
  /^src\/components\/shared\/hostStats\//,
  /^src\/components\/shared\/keyboard\/record\.keyboard\.tsx$/,
  /^src\/components\/shared\/screenshot\/crop\.screenshot\.tsx$/,
  /^src\/components\/shared\/video\/controls\/win95PlayerButton\.video\.tsx$/,
  /^src\/components\/ui\/color\//,
  /^src\/components\/ui\/dropdown\//,
  /^src\/components\/ui\/dualSlider\.component\.tsx$/,
  /^src\/components\/ui\/radio\//,
  /^src\/main\.tsx$/,
  /^src\/routes\/components\/game\//,
];

function collectTsx(directory: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectTsx(path));
    } else if (entry.name.endsWith(".tsx")) {
      files.push(path);
    }
  }

  return files;
}

function collectTags(text: string, name: string): { index: number; tag: string }[] {
  const tags: { index: number; tag: string }[] = [];
  const opener = `<${name}`;

  for (let index = text.indexOf(opener); index !== -1; index = text.indexOf(opener, index + 1)) {
    const boundary = text[index + opener.length];

    if (boundary !== undefined && !/[\s/>]/.test(boundary)) continue;

    let depth = 0;
    let end = -1;

    for (let cursor = index; cursor < text.length; cursor++) {
      const char = text[cursor];

      if (char === "{") {
        depth++;
      } else if (char === "}") {
        depth--;
      } else if (char === ">" && depth === 0) {
        end = cursor;
        break;
      }
    }

    if (end === -1) break;

    tags.push({ index, tag: text.slice(index, end + 1) });
  }

  return tags;
}

const offenders: string[] = [];
const sizeOffenders: string[] = [];

for (const file of collectTsx("src")) {
  const path = file.replaceAll("\\", "/");

  if (path.startsWith("src/tests/")) continue;

  if (ALLOWED.some((pattern) => pattern.test(path))) continue;

  const text = readFileSync(path, "utf-8");

  for (
    let index = text.indexOf("<button");
    index !== -1;
    index = text.indexOf("<button", index + 1)
  ) {
    const line = text.slice(0, index).split("\n").length;

    offenders.push(`${path}:${line}`);
  }

  for (const { index, tag } of collectTags(text, "Button")) {
    if (!tag.includes('variant="bare"') || tag.includes('size="none"')) continue;

    sizeOffenders.push(`${path}:${text.slice(0, index).split("\n").length}`);
  }
}

if (offenders.length > 0) {
  console.error(
    'Raw <button> found. Use Button from "@/components/ui/button.component"; variant="bare" keeps a custom layout.'
  );

  for (const offender of offenders) {
    console.error(`  ${offender}`);
  }
}

if (sizeOffenders.length > 0) {
  console.error(
    'Button variant="bare" must pair with size="none"; otherwise it keeps the control padding and min-height.'
  );

  for (const offender of sizeOffenders) {
    console.error(`  ${offender}`);
  }
}

if (offenders.length > 0 || sizeOffenders.length > 0) process.exit(1);

console.log("check-buttons OK - no raw <button> outside the allowlist");
