/**
 * @file theme.js
 * @description Pure Core Theme Domain Model, Albedo Token Mapping & GitHub Spec Resolver.
 *
 * Pure JavaScript ES module with zero DOM, window, document, CSSOM, or fetch dependencies.
 * Defines canonical theme descriptors, maps Albedo 26-token palettes onto paraslides
 * semantic tokens, parses Albedo manifests, validates custom themes, and resolves
 * GitHub theme source descriptors into safe HTTPS URLs.
 */

export const THEME_MODE_DARK = 'dark';
export const THEME_MODE_LIGHT = 'light';
export const THEME_AUTO = 'auto';

export const DEFAULT_ALBEDO_REPO = 'nullsequitur/albedo';
export const DEFAULT_THEME_ID = 'albedo-umbra';
export const DEFAULT_DARK_THEME_ID = 'albedo-umbra';
export const DEFAULT_LIGHT_THEME_ID = 'albedo-antumbra';

const SAFE_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const GITHUB_REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const SAFE_REF_RE = /^[A-Za-z0-9._/-]{1,128}$/;
const SAFE_PATH_RE = /^[A-Za-z0-9._/-]{1,256}$/;
const SAFE_CSS_VAR_RE = /^--[a-z0-9][a-z0-9-]{0,63}$/i;

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function hasBalancedParens(str) {
  let depth = 0;
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '(') depth++;
    else if (str[i] === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function deepFreeze(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return obj;
}

/**
 * Built-in Albedo 4-flavor palette metadata (synced from nullsequitur/albedo).
 * Acts as the zero-dependency offline fallback and default palette set.
 */
export const BUILTIN_ALBEDO_FLAVORS = deepFreeze([
  {
    id: 'albedo-umbra',
    family: 'albedo',
    slug: 'umbra',
    label: 'Albedo Umbra',
    mode: THEME_MODE_DARK,
    summary: 'Shadow region where direct light is fully blocked. Deep dark slate canvas with light text.',
    source: 'builtin',
    accentFg: '#11111A',
    neutrals: {
      bg0: '#0B0B14',
      bg1: '#11111C',
      base: '#171723',
      surface0: '#1E1E2C',
      surface1: '#272739',
      surface2: '#33334B',
      overlay0: '#4C4D6A',
      overlay1: '#66678A',
      overlay2: '#8284A6',
      subtext0: '#9597B6',
      subtext1: '#BBBDD5',
      text: '#EBEBF5'
    },
    accents: {
      amethyst: '#A98AE1',
      violet: '#9CA1F4',
      indigo: '#6A98E5',
      sapphire: '#61B5EB',
      sky: '#65D6EC',
      teal: '#5EC9B7',
      sage: '#83C385',
      gold: '#E5BC6C',
      amber: '#E2A25F',
      copper: '#DB885A',
      coral: '#F49B87',
      crimson: '#DE7A81',
      maroon: '#EF96BE',
      rose: '#C683C7'
    }
  },
  {
    id: 'albedo-penumbra',
    family: 'albedo',
    slug: 'penumbra',
    label: 'Albedo Penumbra',
    mode: THEME_MODE_DARK,
    summary: 'Outer shadow where light is partly blocked. Lifted dark slate canvas with softer contrast.',
    source: 'builtin',
    accentFg: '#151520',
    neutrals: {
      bg0: '#151520',
      bg1: '#1B1B29',
      base: '#222231',
      surface0: '#29293A',
      surface1: '#333348',
      surface2: '#40405B',
      overlay0: '#595A78',
      overlay1: '#717396',
      overlay2: '#8E90B0',
      subtext0: '#9EA0BE',
      subtext1: '#C1C3DB',
      text: '#EDEDF6'
    },
    accents: {
      amethyst: '#AF92E5',
      violet: '#A4AAF6',
      indigo: '#719DE6',
      sapphire: '#6DBBEE',
      sky: '#70DBF0',
      teal: '#69CEBD',
      sage: '#8BC78C',
      gold: '#E9C276',
      amber: '#E6A96A',
      copper: '#DF9065',
      coral: '#F7A492',
      crimson: '#E08188',
      maroon: '#F39FC4',
      rose: '#CB8BCC'
    }
  },
  {
    id: 'albedo-antumbra',
    family: 'albedo',
    slug: 'antumbra',
    label: 'Albedo Antumbra',
    mode: THEME_MODE_LIGHT,
    summary: 'Shadow region past the umbra where the Sun appears as a bright ring. Warm cream paper canvas with dark slate text.',
    source: 'builtin',
    accentFg: '#FAF9F5',
    neutrals: {
      bg0: '#E1DDD2',
      bg1: '#EAE6DB',
      base: '#FBF8EF',
      surface0: '#F2EFE6',
      surface1: '#D5D1C5',
      surface2: '#C5C0B3',
      overlay0: '#A7A49B',
      overlay1: '#868583',
      overlay2: '#696B7E',
      subtext0: '#585B71',
      subtext1: '#32354C',
      text: '#1B1C2B'
    },
    accents: {
      amethyst: '#59318F',
      violet: '#4F4DAF',
      indigo: '#194897',
      sapphire: '#166E9D',
      sky: '#0F606D',
      teal: '#147669',
      sage: '#1C6A24',
      gold: '#886513',
      amber: '#7B4B0D',
      copper: '#9D4D19',
      coral: '#8A2917',
      crimson: '#A23343',
      maroon: '#852357',
      rose: '#8D3E90'
    }
  },
  {
    id: 'albedo-corona',
    family: 'albedo',
    slug: 'corona',
    label: 'Albedo Corona',
    mode: THEME_MODE_LIGHT,
    summary: 'Outer solar atmosphere visible during totality. Bright warm ivory canvas with near-black text.',
    source: 'builtin',
    accentFg: '#FFFFFF',
    neutrals: {
      bg0: '#E5E3DD',
      bg1: '#EDECE7',
      base: '#FEFDFA',
      surface0: '#F6F4F1',
      surface1: '#D9D7D0',
      surface2: '#C8C5BD',
      overlay0: '#A9A7A1',
      overlay1: '#888785',
      overlay2: '#6C6F84',
      subtext0: '#54576D',
      subtext1: '#2C2F45',
      text: '#131420'
    },
    accents: {
      amethyst: '#562E8B',
      violet: '#4C4AAB',
      indigo: '#154592',
      sapphire: '#156A98',
      sky: '#0D5C69',
      teal: '#137568',
      sage: '#196723',
      gold: '#8C6815',
      amber: '#77480C',
      copper: '#984A16',
      coral: '#852614',
      crimson: '#9E3040',
      maroon: '#802054',
      rose: '#893B8C'
    }
  }
]);

/**
 * Maps an Albedo 26-token flavor object to paraslides semantic CSS custom properties.
 *
 * @param {object} flavor - Albedo flavor object with `neutrals` and `accents`.
 * @returns {Record<string, string>} CSS custom property map (`--*`).
 */
export function mapAlbedoFlavorToTokens(flavor) {
  if (!isPlainObject(flavor) || !isPlainObject(flavor.neutrals) || !isPlainObject(flavor.accents)) {
    throw new TypeError('Albedo flavor must contain neutrals and accents objects.');
  }

  const n = flavor.neutrals;
  const a = flavor.accents;
  const isLight = flavor.mode === THEME_MODE_LIGHT;

  const tokens = {
    // Albedo raw namespace
    '--albedo-bg0': n.bg0,
    '--albedo-bg1': n.bg1,
    '--albedo-base': n.base,
    '--albedo-surface0': n.surface0,
    '--albedo-surface1': n.surface1,
    '--albedo-surface2': n.surface2,
    '--albedo-overlay0': n.overlay0,
    '--albedo-overlay1': n.overlay1,
    '--albedo-overlay2': n.overlay2,
    '--albedo-subtext0': n.subtext0,
    '--albedo-subtext1': n.subtext1,
    '--albedo-text': n.text,
    '--albedo-amethyst': a.amethyst,
    '--albedo-violet': a.violet,
    '--albedo-indigo': a.indigo,
    '--albedo-sapphire': a.sapphire,
    '--albedo-sky': a.sky,
    '--albedo-teal': a.teal,
    '--albedo-sage': a.sage,
    '--albedo-gold': a.gold,
    '--albedo-amber': a.amber,
    '--albedo-copper': a.copper,
    '--albedo-coral': a.coral,
    '--albedo-crimson': a.crimson,
    '--albedo-maroon': a.maroon,
    '--albedo-rose': a.rose,
    '--albedo-accent-fg': flavor.accentFg || (isLight ? '#FFFFFF' : '#11111A'),

    // paraslides semantic contract
    '--bg-main': n.base,
    '--fg-main': n.text,
    '--accent-main': a.amethyst,
    '--accent-fg': flavor.accentFg || (isLight ? '#FFFFFF' : '#11111A'),
    '--accent-secondary': a.indigo,

    '--bg-detour': n.bg1,
    '--fg-detour': n.text,
    '--accent-detour': a.copper,

    '--surface-chrome': n.bg0,
    '--surface-panel': n.bg1,
    '--surface-card': n.surface0,
    '--surface-hover': n.surface1,
    '--border-subtle': n.surface2,
    '--border-muted': n.overlay0,

    '--fg-secondary': n.subtext1,
    '--fg-muted': n.subtext0,
    '--fg-dim': n.overlay2,

    '--color-danger': a.crimson,
    '--color-warning': a.gold,
    '--color-success': a.sage,
    '--color-info': a.sapphire,

    '--syntax-keyword': a.violet,
    '--syntax-function': a.sapphire,
    '--syntax-type': a.teal,
    '--syntax-string': a.sage,
    '--syntax-number': a.gold,
    '--syntax-math': a.maroon,
    '--code-bg': isLight ? n.surface0 : n.bg0,
    '--code-fg': a.sapphire,

    '--hud-bg': n.surface0 ? `color-mix(in srgb, ${n.surface0} 86%, transparent)` : undefined,
    '--hud-fg': n.text,
    '--hud-fg-dim': n.overlay2,
    '--hud-border': n.surface2,
    '--hud-accent': a.amethyst,
    '--hud-accent-detour': a.copper,
    '--hud-lock-color': a.crimson,

    '--orb-color-main': a.amethyst,
    '--orb-color-detour': a.copper,
    '--orb-color-section-end': a.rose,

    '--laser-color': a.amethyst,
    '--telestrator-color': a.amethyst,
    '--telestrator-core': n.text
  };

  // Sanitize all mapped values and strip undefined/unsafe entries
  for (const key of Object.keys(tokens)) {
    const clean = sanitizeTokenValue(tokens[key]);
    if (clean === null) {
      delete tokens[key];
    } else {
      tokens[key] = clean;
    }
  }

  return tokens;
}

/**
 * Sanitizes a CSS custom property value to prevent style injection (rejects `;`, `{`, `}`,
 * backslashes, quotes, control chars/newlines, CSS comments, `@import`, `url()`, `expression()`,
 * `image-set()`, and unbalanced parentheses).
 *
 * @param {*} value
 * @returns {string|null}
 */
export function sanitizeTokenValue(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 256) return null;
  if (
    /[\x00-\x1f\x7f;{}<>\\"'`]/.test(trimmed) ||
    /\/\*|\*\//.test(trimmed) ||
    /@import\b/i.test(trimmed) ||
    /(?:url|expression|image-set)\s*\(/i.test(trimmed) ||
    !hasBalancedParens(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Normalizes and validates any theme descriptor (Albedo flavor or custom semantic token map).
 *
 * @param {object} raw - Candidate theme descriptor.
 * @returns {Readonly<object>} Frozen canonical ThemeDescriptor.
 * @throws {TypeError} If descriptor is invalid.
 */
export function normalizeThemeDescriptor(raw) {
  if (!isPlainObject(raw)) {
    throw new TypeError('Theme descriptor must be a non-null object.');
  }

  const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!rawId || !SAFE_ID_RE.test(rawId)) {
    throw new TypeError(`Theme id must match ${SAFE_ID_RE}, got: ${JSON.stringify(raw.id)}`);
  }

  const mode = raw.mode === THEME_MODE_LIGHT ? THEME_MODE_LIGHT : THEME_MODE_DARK;
  const label = typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : rawId;
  const family = typeof raw.family === 'string' && raw.family.trim() ? raw.family.trim() : 'custom';
  const slug = typeof raw.slug === 'string' && raw.slug.trim() ? raw.slug.trim() : rawId;
  const summary = typeof raw.summary === 'string' ? raw.summary.trim() : '';
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : 'custom';

  let mappedTokens = {};
  if (isPlainObject(raw.neutrals) && isPlainObject(raw.accents)) {
    mappedTokens = mapAlbedoFlavorToTokens({ ...raw, mode });
  }

  // Merge explicit CSS variable tokens (accepts `--bg-main` or shorthand `bg-main`)
  if (isPlainObject(raw.tokens)) {
    for (const [k, v] of Object.entries(raw.tokens)) {
      const varName = k.startsWith('--') ? k : `--${k}`;
      if (!SAFE_CSS_VAR_RE.test(varName)) continue;
      const cleanVal = sanitizeTokenValue(v);
      if (cleanVal !== null) {
        mappedTokens[varName] = cleanVal;
      }
    }
  }

  const swatch = isPlainObject(raw.swatch)
    ? {
        base: sanitizeTokenValue(raw.swatch.base) || mappedTokens['--bg-main'] || '#171723',
        surface: sanitizeTokenValue(raw.swatch.surface) || mappedTokens['--surface-card'] || '#1E1E2C',
        border: sanitizeTokenValue(raw.swatch.border) || mappedTokens['--border-subtle'] || '#33334B',
        text: sanitizeTokenValue(raw.swatch.text) || mappedTokens['--fg-main'] || '#EBEBF5',
        accent: sanitizeTokenValue(raw.swatch.accent) || mappedTokens['--accent-main'] || '#A98AE1',
        detour: sanitizeTokenValue(raw.swatch.detour) || mappedTokens['--accent-detour'] || '#DB885A'
      }
    : {
        base: mappedTokens['--bg-main'] || '#171723',
        surface: mappedTokens['--surface-card'] || '#1E1E2C',
        border: mappedTokens['--border-subtle'] || '#33334B',
        text: mappedTokens['--fg-main'] || '#EBEBF5',
        accent: mappedTokens['--accent-main'] || '#A98AE1',
        detour: mappedTokens['--accent-detour'] || '#DB885A'
      };

  const safeCssUrl = typeof raw.cssUrl === 'string' && isSafeThemeUrl(raw.cssUrl)
    ? raw.cssUrl.trim()
    : null;

  return deepFreeze({
    id: rawId,
    label,
    family,
    slug,
    mode,
    summary,
    source,
    swatch,
    tokens: mappedTokens,
    cssUrl: safeCssUrl
  });
}

/**
 * Returns the canonical built-in Albedo theme descriptors.
 * @returns {ReadonlyArray<Readonly<object>>}
 */
export function getBuiltinThemes() {
  return deepFreeze(BUILTIN_ALBEDO_FLAVORS.map(normalizeThemeDescriptor));
}

/**
 * Parses an Albedo-compatible `manifest.json` object into normalized ThemeDescriptors.
 * Supports both array `flavors` (dist/manifest.json) and map `flavors` (palette/albedo.json).
 *
 * @param {object} manifest - Parsed JSON object.
 * @param {string} [source='manifest'] - Source label (e.g. 'github:nullsequitur/albedo').
 * @returns {ReadonlyArray<Readonly<object>>}
 */
export function parseAlbedoManifest(manifest, source = 'manifest') {
  if (!isPlainObject(manifest) || !manifest.flavors) {
    throw new TypeError('Invalid Albedo manifest: expected an object with a "flavors" property.');
  }

  const rawFlavors = Array.isArray(manifest.flavors)
    ? manifest.flavors
    : (isPlainObject(manifest.flavors) ? Object.values(manifest.flavors) : []);

  if (rawFlavors.length === 0) {
    throw new TypeError('Invalid Albedo manifest: "flavors" is empty.');
  }

  const familyName = typeof manifest.name === 'string' && manifest.name.trim()
    ? manifest.name.trim()
    : 'albedo';

  const descriptors = rawFlavors.map((flavor) => {
    const labelPrefix = familyName.charAt(0).toUpperCase() + familyName.slice(1);
    const rawLabel = typeof flavor.label === 'string' && flavor.label.trim() ? flavor.label.trim() : flavor.id;
    const label = rawLabel.toLowerCase().startsWith(familyName.toLowerCase())
      ? rawLabel
      : `${labelPrefix} ${rawLabel}`;

    return normalizeThemeDescriptor({
      ...flavor,
      family: flavor.family || familyName,
      label,
      source
    });
  });

  return deepFreeze(descriptors);
}

/**
 * Validates and resolves a GitHub theme specification into safe HTTPS asset URLs.
 *
 * Supported input shapes:
 * - Shorthand string: `'github:nullsequitur/albedo'` or `'github:owner/repo@v1.0.0'`
 * - Object: `{ type: 'github', repo: 'owner/repo', ref?: 'latest'|'v1.0.0'|'main', strategy?: 'release'|'raw', css?: 'albedo.css', manifest?: 'manifest.json' }`
 *
 * @param {string|object} spec
 * @returns {Readonly<{
 *   type: 'github',
 *   repo: string,
 *   ref: string,
 *   strategy: 'release'|'raw',
 *   cssUrl: string|null,
 *   manifestUrl: string|null
 * }>}
 * @throws {TypeError} If repo, ref, or asset path is invalid or unsafe.
 */
export function resolveGitHubThemeSpec(spec) {
  let repo = '';
  let ref = 'latest';
  let strategy = 'release';
  let cssPath = 'albedo.css';
  let manifestPath = 'manifest.json';

  if (typeof spec === 'string') {
    const trimmed = spec.trim();
    if (!trimmed.startsWith('github:')) {
      throw new TypeError(`GitHub theme shorthand must start with "github:", got: ${JSON.stringify(spec)}`);
    }
    const body = trimmed.slice('github:'.length);
    const atIndex = body.indexOf('@');
    if (atIndex !== -1) {
      repo = body.slice(0, atIndex).trim();
      ref = body.slice(atIndex + 1).trim() || 'latest';
    } else {
      repo = body.trim();
    }
    if (ref !== 'latest' && !/^v?\d+\.\d+/.test(ref)) {
      strategy = 'raw';
    }
  } else if (isPlainObject(spec)) {
    repo = typeof spec.repo === 'string' ? spec.repo.trim() : '';
    if (typeof spec.ref === 'string' && spec.ref.trim()) {
      ref = spec.ref.trim();
    }
    if (spec.strategy === 'raw' || spec.strategy === 'release') {
      strategy = spec.strategy;
    } else if (ref !== 'latest' && !/^v?\d+\.\d+/.test(ref)) {
      strategy = 'raw';
    }
    if (spec.css === null) {
      cssPath = null;
    } else if (typeof spec.css === 'string' && spec.css.trim()) {
      cssPath = spec.css.trim();
    }
    if (spec.manifest === null) {
      manifestPath = null;
    } else if (typeof spec.manifest === 'string' && spec.manifest.trim()) {
      manifestPath = spec.manifest.trim();
    }
  } else {
    throw new TypeError('GitHub theme spec must be a "github:owner/repo" string or object.');
  }

  if (!GITHUB_REPO_RE.test(repo) || repo.includes('..')) {
    throw new TypeError(`Invalid GitHub repository slug: ${JSON.stringify(repo)}`);
  }
  if (!SAFE_REF_RE.test(ref) || ref.includes('..')) {
    throw new TypeError(`Invalid GitHub ref: ${JSON.stringify(ref)}`);
  }

  const validatePath = (p, name) => {
    if (p === null) return null;
    const cleaned = p.replace(/^\/+/, '');
    if (!SAFE_PATH_RE.test(cleaned) || cleaned.includes('..')) {
      throw new TypeError(`Invalid GitHub asset ${name} path: ${JSON.stringify(p)}`);
    }
    return cleaned;
  };

  const cleanCss = validatePath(cssPath, 'css');
  const cleanManifest = validatePath(manifestPath, 'manifest');

  const buildUrl = (assetPath) => {
    if (!assetPath) return null;
    if (strategy === 'raw') {
      const branchRef = ref === 'latest' ? 'main' : ref;
      return `https://raw.githubusercontent.com/${repo}/${branchRef}/${assetPath}`;
    }
    if (ref === 'latest') {
      return `https://github.com/${repo}/releases/latest/download/${assetPath}`;
    }
    return `https://github.com/${repo}/releases/download/${ref}/${assetPath}`;
  };

  return deepFreeze({
    type: 'github',
    repo,
    ref,
    strategy,
    cssUrl: buildUrl(cleanCss),
    manifestUrl: buildUrl(cleanManifest)
  });
}

/**
 * Checks whether a theme URL points to a remote HTTP(S) origin.
 *
 * @param {string} url
 * @returns {boolean}
 */
export function isRemoteThemeUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

/**
 * Validates that an external URL is a safe relative path or HTTPS URL.
 * Rejects `javascript:`, `data:`, `http:` (unless localhost), backslashes, and protocol-relative URLs.
 *
 * @param {string} url
 * @returns {boolean}
 */
export function isSafeThemeUrl(url) {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || /[\s<>"'\\\x00-\x1f\x7f]/.test(trimmed)) return false;
  if (trimmed.startsWith('./') || trimmed.startsWith('../') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return !trimmed.includes('..//');
  }
  if (/^https:\/\//i.test(trimmed)) {
    return true;
  }
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Resolves the effective theme ID when `activeId` may be `'auto'`.
 *
 * @param {string} activeId - Requested theme ID or `'auto'`.
 * @param {boolean} prefersDark - True when user/OS prefers dark mode.
 * @param {{ darkFallback?: string, lightFallback?: string }} [options={}]
 * @returns {string}
 */
export function resolveActiveThemeId(activeId, prefersDark = true, options = {}) {
  const darkFallback = options.darkFallback || DEFAULT_DARK_THEME_ID;
  const lightFallback = options.lightFallback || DEFAULT_LIGHT_THEME_ID;

  if (!activeId || activeId === THEME_AUTO) {
    return prefersDark ? darkFallback : lightFallback;
  }
  return activeId;
}

/**
 * Builds a scoped CSS rule string (`[data-theme="<id>"] { ... }`) from a ThemeDescriptor.
 *
 * @param {object} descriptor - Normalized ThemeDescriptor.
 * @returns {string}
 */
export function buildThemeCSS(descriptor) {
  const normalized = normalizeThemeDescriptor(descriptor);
  const lines = [`[data-theme="${normalized.id}"] {`, `  color-scheme: ${normalized.mode};`];
  for (const [prop, val] of Object.entries(normalized.tokens)) {
    lines.push(`  ${prop}: ${val};`);
  }
  lines.push('}');
  return lines.join('\n');
}
