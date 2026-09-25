#!/usr/bin/env node
/**
 * Inventory importer / verifier for the inherited Markdown corpus.
 *
 * Usage:
 *   node scripts/inventory-content.mjs [--root <dir>] [--out <file>] [--check] [--json] [--quiet]
 *
 * Default root is the repository root (the parent of scripts/).
 * Default output is content/inventory.json.
 *
 * --check verifies the checked-in inventory against the current corpus without
 * writing anything, exiting non-zero on any drift or validation failure.
 * This tool is strictly read-only with respect to Markdown document bodies.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInventory, compareInventories } from '../src/inventory.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = resolve(SCRIPT_DIR, '..');
const DEFAULT_OUT = join(DEFAULT_ROOT, 'content', 'inventory.json');

