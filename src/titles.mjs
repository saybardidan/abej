/**
 * Filename / title parsing and duplicate detection for the inherited corpus.
 *
 * Filenames follow loose editorial patterns such as:
 *   "2026 抖音趋势展望快<FEFF>3稳赚回血计划攻略--信息人财经.md"
 *   "2026第一解码：快<FEFF>3玩的最厉害的导师--万象财经.md"
 *   "2026官方呈阅快<FEFF>3系统平台系列--宜黄财经.md"
 *
 * Parsing is deliberately conservative: nothing about the original name is
 * discarded, and normalized forms are used only for grouping/reporting.
 */

import { ZERO_WIDTH_SET } from './encoding.mjs';

const MARKDOWN_EXTENSION_RE = /\.md$/i;
const SEPARATOR_RE = /[：:｜|]/;

/** Remove all zero-width code points and collapse whitespace for comparison. */
