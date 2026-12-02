import type {AppSettings} from '../types/music';

function hexToRgb(hex: string): {r: number; g: number; b: number} {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {r: 0, g: 255, b: 102};
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function mixRgb(
  a: {r: number; g: number; b: number},
  b: {r: number; g: number; b: number},
  t: number,
): {r: number; g: number; b: number} {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    r: Math.round(a.r + (b.r - a.r) * clamped),
    g: Math.round(a.g + (b.g - a.g) * clamped),
    b: Math.round(a.b + (b.b - a.b) * clamped),
  };
}

function rgbCss(c: {r: number; g: number; b: number}): string {
  return `rgb(${c.r}, ${c.g}, ${c.b})`;
}

function rgbHex(c: {r: number; g: number; b: number}): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(c.r)}${toHex(c.g)}${toHex(c.b)}`;
}

const OPACITY_STEPS = [
  5, 8, 10, 12, 14, 15, 16, 18, 20, 22, 24, 25, 28, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80,
  85, 90, 92, 95, 96, 98,
];

export function applyVaultPlayTheme(
  settings: Pick<
    AppSettings,
    'accentColor' | 'textColor' | 'followDeviceTheme' | 'backgroundBrightness' | 'glassIntensity'
  >,
  devicePrefersLight = false,
) {
  const root = document.documentElement;
  const accent = /^#[0-9a-fA-F]{6}$/.test(settings.accentColor)
    ? settings.accentColor.toUpperCase()
    : '#00FF66';
  const accentRgb = hexToRgb(accent);
  const isDefaultAccent = accent === '#00FF66';

  // Keep true VaultPlay emerald secondary for default #00FF66, otherwise derive pure tonal shade
  // with ZERO green contamination when custom colors like orange/cyan/purple are chosen.
  const secondaryRgb = isDefaultAccent
    ? {r: 16, g: 185, b: 129}
    : mixRgb(accentRgb, {r: 120, g: 120, b: 128}, 0.24);

  const luminance = (0.299 * accentRgb.r + 0.587 * accentRgb.g + 0.114 * accentRgb.b) / 255;
  const onAccent = luminance > 0.52 ? '#040604' : '#F4F7F5';

  const effectiveBrightness = settings.followDeviceTheme
    ? devicePrefersLight
      ? Math.max(84, settings.backgroundBrightness)
      : Math.min(20, settings.backgroundBrightness)
    : settings.backgroundBrightness;

  const brightT = Math.max(0, Math.min(1, effectiveBrightness / 100));
  const isLightCanvas = brightT >= 0.62;

  const neutralDark = isDefaultAccent ? {r: 4, g: 6, b: 4} : {r: 6, g: 6, b: 7};
  const neutralLight = isDefaultAccent ? {r: 234, g: 242, b: 237} : {r: 241, g: 241, b: 243};
  const baseBgRgb = mixRgb(neutralDark, neutralLight, brightT);
  const bgRgb = isDefaultAccent
    ? baseBgRgb
    : mixRgb(baseBgRgb, accentRgb, isLightCanvas ? 0.08 : 0.05);

  const surfaceDarkLow = isDefaultAccent ? {r: 8, g: 13, b: 10} : {r: 12, g: 12, b: 14};
  const surfaceDarkHigh = isDefaultAccent ? {r: 26, g: 36, b: 30} : {r: 30, g: 30, b: 34};
  const surfaceLightLow = isDefaultAccent ? {r: 245, g: 250, b: 247} : {r: 248, g: 248, b: 250};
  const baseSurfaceRgb = isLightCanvas
    ? mixRgb(surfaceLightLow, {r: 255, g: 255, b: 255}, (brightT - 0.62) / 0.38)
    : mixRgb(surfaceDarkLow, surfaceDarkHigh, brightT / 0.62);
  const glassT = Math.max(0, Math.min(1, settings.glassIntensity / 100));
  const surfaceRgb = mixRgb(baseSurfaceRgb, accentRgb, glassT * (isLightCanvas ? 0.1 : 0.08));

  const blurPx = Math.round(glassT * 30);
  const glassOpacity = isLightCanvas
    ? 0.52 + (1 - glassT) * 0.36
    : 0.42 + (1 - glassT) * 0.46;
  const specularOpacity = +(glassT * 0.22).toFixed(3);

  const customTextHex =
    typeof settings.textColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(settings.textColor)
      ? settings.textColor.toUpperCase()
      : '#F4F7F5';
  const hasCustomText = customTextHex !== '#F4F7F5';

  const textPrimary = hasCustomText
    ? customTextHex
    : isLightCanvas
      ? '#0A130D'
      : '#F4F7F5';
  const textPrimaryRgb = hexToRgb(textPrimary);
  const textSecondaryRgb = mixRgb(textPrimaryRgb, bgRgb, 0.36);
  const textSecondary = rgbCss(textSecondaryRgb);
  const accentTextForSurface =
    luminance > 0.72 && isLightCanvas
      ? rgbCss(mixRgb(accentRgb, {r: 16, g: 16, b: 18}, 0.42))
      : accent;

  const accentRgbStr = `${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}`;
  const secondaryRgbStr = `${secondaryRgb.r}, ${secondaryRgb.g}, ${secondaryRgb.b}`;

  root.style.colorScheme = isLightCanvas ? 'light' : 'dark';
  root.style.setProperty('--accent-neon', accent);
  root.style.setProperty('--accent-emerald', rgbCss(secondaryRgb));
  root.style.setProperty('--vp-accent', accent);
  root.style.setProperty('--vp-accent-rgb', accentRgbStr);
  root.style.setProperty('--vp-secondary', rgbCss(secondaryRgb));
  root.style.setProperty('--vp-secondary-rgb', secondaryRgbStr);
  root.style.setProperty('--vp-on-accent', onAccent);
  root.style.setProperty('--vp-bg', rgbCss(bgRgb));
  root.style.setProperty(
    '--vp-surface',
    `rgba(${surfaceRgb.r}, ${surfaceRgb.g}, ${surfaceRgb.b}, ${glassOpacity.toFixed(2)})`,
  );
  root.style.setProperty('--vp-blur', `${blurPx}px`);
  root.style.setProperty('--vp-specular', `${specularOpacity}`);
  root.style.setProperty('--vp-text-primary', textPrimary);
  root.style.setProperty('--vp-text-secondary', textSecondary);
  root.style.setProperty(
    '--vp-glow-play',
    `0 0 28px rgba(${accentRgbStr}, 0.55), 0 0 12px rgba(${secondaryRgbStr}, 0.45)`,
  );
  root.style.setProperty('--vp-glow-nav', `0 0 18px rgba(${accentRgbStr}, 0.28)`);
  root.style.setProperty('--vp-glow-sm', `0 0 14px rgba(${accentRgbStr}, 0.28)`);
  root.style.setProperty(
    '--vp-glow-shell',
    `0 12px 32px rgba(0, 0, 0, 0.78), 0 0 22px rgba(${accentRgbStr}, 0.14)`,
  );
  root.style.setProperty(
    '--vp-active-pill-bg',
    `linear-gradient(180deg, rgba(${accentRgbStr}, 0.22) 0%, rgba(${secondaryRgbStr}, 0.14) 100%)`,
  );
  root.style.setProperty(
    '--vp-active-pill-bg-h',
    `linear-gradient(90deg, rgba(${accentRgbStr}, 0.2) 0%, rgba(${secondaryRgbStr}, 0.12) 100%)`,
  );

  const bgHex = rgbHex(bgRgb);
  const bgCss = rgbCss(bgRgb);
  root.style.backgroundColor = bgCss;
  document.body.style.backgroundColor = bgCss;
  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute('content', bgHex);
  }

  const isCustomTheme =
    !isDefaultAccent ||
    hasCustomText ||
    settings.followDeviceTheme ||
    settings.backgroundBrightness > 0 ||
    settings.glassIntensity !== 70;

  let styleTag = document.getElementById('vp-dynamic-theme') as HTMLStyleElement | null;
  if (!isCustomTheme) {
    styleTag?.remove();
    root.style.backgroundColor = '#040604';
    document.body.style.backgroundColor = '#040604';
    document.body.style.color = '#f4f7f5';
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', '#040604');
    }
    return;
  }

  if (!styleTag) {
    styleTag = document.createElement('style');
    styleTag.id = 'vp-dynamic-theme';
    document.head.appendChild(styleTag);
  }

  // Generate exact opacity-matched rules for all accent & secondary Tailwind utility classes
  const accentBgAlphaRules = OPACITY_STEPS.map(
    (op) => `.bg-\\[\\#00FF66\\]\\/${op} { background-color: rgba(${accentRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const secondaryBgAlphaRules = OPACITY_STEPS.map(
    (op) => `.bg-\\[\\#10B981\\]\\/${op} { background-color: rgba(${secondaryRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const accentBorderAlphaRules = OPACITY_STEPS.map(
    (op) => `.border-\\[\\#00FF66\\]\\/${op} { border-color: rgba(${accentRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const secondaryBorderAlphaRules = OPACITY_STEPS.map(
    (op) => `.border-\\[\\#10B981\\]\\/${op} { border-color: rgba(${secondaryRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const accentTextAlphaRules = OPACITY_STEPS.map(
    (op) => `.text-\\[\\#00FF66\\]\\/${op} { color: rgba(${accentRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const secondaryTextAlphaRules = OPACITY_STEPS.map(
    (op) => `.text-\\[\\#10B981\\]\\/${op} { color: rgba(${secondaryRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const hoverAccentBorderRules = OPACITY_STEPS.map(
    (op) => `.hover\\:border-\\[\\#00FF66\\]\\/${op}:hover { border-color: rgba(${accentRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const hoverSecondaryBorderRules = OPACITY_STEPS.map(
    (op) => `.hover\\:border-\\[\\#10B981\\]\\/${op}:hover { border-color: rgba(${secondaryRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const hoverAccentBgRules = OPACITY_STEPS.map(
    (op) => `.hover\\:bg-\\[\\#00FF66\\]\\/${op}:hover { background-color: rgba(${accentRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const hoverSecondaryBgRules = OPACITY_STEPS.map(
    (op) => `.hover\\:bg-\\[\\#10B981\\]\\/${op}:hover { background-color: rgba(${secondaryRgbStr}, ${(op / 100).toFixed(2)}) !important; }`,
  ).join('\n    ');

  const darkSurfaceBgColor = isLightCanvas
    ? `rgba(${mixRgb({r: 235, g: 236, b: 238}, accentRgb, 0.08).r}, ${mixRgb({r: 235, g: 236, b: 238}, accentRgb, 0.08).g}, ${mixRgb({r: 235, g: 236, b: 238}, accentRgb, 0.08).b}, 0.85)`
    : `rgba(${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}, 0.85)`;

  styleTag.textContent = `
    html, body {
      background-color: var(--vp-bg) !important;
      color: ${textPrimary} !important;
    }
    .vp-app-shell {
      background-color: var(--vp-bg) !important;
      color: ${textPrimary} !important;
      background-image:
        radial-gradient(circle at 18% 8%, rgba(${accentRgbStr}, ${(0.07 + glassT * 0.14).toFixed(3)}), transparent 44%),
        radial-gradient(circle at 85% 88%, rgba(${secondaryRgbStr}, ${(0.05 + glassT * 0.1).toFixed(3)}), transparent 48%),
        linear-gradient(145deg, rgba(255,255,255,${(glassT * 0.045).toFixed(3)}) 0%, transparent 45%) !important;
    }
    .text-\\[\\#00FF66\\] { color: ${accentTextForSurface} !important; }
    .text-\\[\\#10B981\\] { color: ${rgbCss(secondaryRgb)} !important; }
    .hover\\:text-\\[\\#00FF66\\]:hover { color: ${accentTextForSurface} !important; }
    .hover\\:text-\\[\\#10B981\\]:hover { color: ${rgbCss(secondaryRgb)} !important; }
    .group:hover .group-hover\\:text-\\[\\#00FF66\\] { color: ${accentTextForSurface} !important; }
    .group:hover .group-hover\\:border-\\[\\#00FF66\\]\\/45 { border-color: rgba(${accentRgbStr}, 0.45) !important; }
    .bg-\\[\\#00FF66\\] { background-color: ${accent} !important; color: ${onAccent} !important; }
    .hover\\:bg-\\[\\#00FF66\\]:hover { background-color: ${accent} !important; color: ${onAccent} !important; }
    .bg-\\[\\#10B981\\] { background-color: ${rgbCss(secondaryRgb)} !important; color: ${onAccent} !important; }
    .border-\\[\\#00FF66\\] { border-color: ${accent} !important; }
    .hover\\:border-\\[\\#00FF66\\]:hover { border-color: ${accent} !important; }
    .focus\\:border-\\[\\#00FF66\\]:focus { border-color: ${accent} !important; }
    .focus-visible\\:outline-\\[\\#00FF66\\]:focus-visible { outline-color: ${accent} !important; }
    .text-\\[\\#F4F7F5\\] { color: ${textPrimary} !important; }
    .hover\\:text-\\[\\#F4F7F5\\]:hover { color: ${textPrimary} !important; }
    .text-\\[\\#9CA8A0\\] { color: ${textSecondary} !important; }
    .text-\\[\\#040604\\], .hover\\:text-\\[\\#040604\\]:hover { color: ${onAccent} !important; }

    ${accentBgAlphaRules}
    ${secondaryBgAlphaRules}
    ${accentBorderAlphaRules}
    ${secondaryBorderAlphaRules}
    ${accentTextAlphaRules}
    ${secondaryTextAlphaRules}
    ${hoverAccentBorderRules}
    ${hoverSecondaryBorderRules}
    ${hoverAccentBgRules}
    ${hoverSecondaryBgRules}

    .bg-\\[\\#080D0A\\],
    .bg-\\[\\#080D0A\\]\\/98, .bg-\\[\\#080D0A\\]\\/96, .bg-\\[\\#080D0A\\]\\/95, .bg-\\[\\#080D0A\\]\\/92, .bg-\\[\\#080D0A\\]\\/90, .bg-\\[\\#080D0A\\]\\/88, .bg-\\[\\#080D0A\\]\\/85, .bg-\\[\\#080D0A\\]\\/80, .bg-\\[\\#080D0A\\]\\/75, .bg-\\[\\#080D0A\\]\\/70, .bg-\\[\\#080D0A\\]\\/65 {
      background-color: var(--vp-surface) !important;
      background-image: linear-gradient(160deg, rgba(255, 255, 255, ${(specularOpacity * 0.65).toFixed(3)}) 0%, rgba(${accentRgbStr}, ${(glassT * 0.055).toFixed(3)}) 45%, transparent 100%) !important;
      backdrop-filter: blur(${blurPx}px) saturate(${115 + Math.round(glassT * 50)}%) !important;
      -webkit-backdrop-filter: blur(${blurPx}px) saturate(${115 + Math.round(glassT * 50)}%) !important;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, ${specularOpacity}), 0 8px 28px rgba(${accentRgbStr}, ${(glassT * 0.08).toFixed(3)}) !important;
    }
    .hover\\:bg-\\[\\#080D0A\\]\\/95:hover, .hover\\:bg-\\[\\#080D0A\\]\\/90:hover {
      background-color: var(--vp-surface) !important;
    }
    .bg-\\[\\#040604\\], .bg-\\[\\#040604\\]\\/96, .bg-\\[\\#040604\\]\\/95, .bg-\\[\\#040604\\]\\/90, .bg-\\[\\#040604\\]\\/85, .bg-\\[\\#040604\\]\\/80, .bg-\\[\\#040604\\]\\/75, .bg-\\[\\#040604\\]\\/70, .bg-\\[\\#040604\\]\\/60, .bg-\\[\\#040604\\]\\/55, .bg-\\[\\#040604\\]\\/50 {
      background-color: ${darkSurfaceBgColor} !important;
    }
  `;
}
