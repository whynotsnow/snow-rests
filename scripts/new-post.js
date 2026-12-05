/* This script creates an article folder with a Markdown entry point. */

import fs from "node:fs";
import path from "node:path";

function getDate() {
	const today = new Date();
	const year = today.getFullYear();
	const month = String(today.getMonth() + 1).padStart(2, "0");
	const day = String(today.getDate()).padStart(2, "0");

	return `${year}-${month}-${day}`;
}

const args = process.argv.slice(2);
if (args[0] === "--") args.shift();

if (args.length === 0 || !args[0].trim()) {
	console.error(`Error: No filename argument provided
Usage: pnpm new-post -- <filename>`);
	process.exit(1);
}

const inputPath = path.normalize(args[0].trim());
if (path.isAbsolute(inputPath) || inputPath.split(path.sep).includes("..")) {
	console.error("Error: Filename must stay inside src/content/posts");
	process.exit(1);
}

const relativePostPath = inputPath.replace(/\.(md|mdx)$/i, "");
const postName = path.basename(relativePostPath);
if (!postName || postName === "." || postName === path.sep) {
	console.error("Error: Filename must include an article name");
	process.exit(1);
}

const targetDir = path.resolve("./src/content/posts");
const postDir = path.resolve(targetDir, relativePostPath);
const fullPath = path.join(postDir, "index.md");

if (fs.existsSync(fullPath)) {
	console.error(`Error: File ${fullPath} already exists`);
	process.exit(1);
}

fs.mkdirSync(postDir, { recursive: true });

const content = `---
title: ${postName}
published: ${getDate()}
description: ''
image: ''
tags: []
category: ''
draft: false
lang: ''
---
`;

fs.writeFileSync(fullPath, content);
console.log(`Post ${fullPath} created`);
