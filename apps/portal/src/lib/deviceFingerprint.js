// Lightweight, non-blocking browser & hardware fingerprint collector for /vote.
// Runs once per page load and caches the result in memory. Never stores
// cookies; if any browser API is blocked, falls back safely so voting works.

const FONT_CANDIDATES = [
  'Arial', 'Arial Black', 'Calibri', 'Cambria', 'Comic Sans MS', 'Consolas',
  'Courier New', 'Georgia', 'Helvetica', 'Helvetica Neue', 'Impact',
  'Lucida Console', 'Menlo', 'Monaco', 'Roboto', 'San Francisco', 'Segoe UI',
  'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Ubuntu', 'Verdana',
];

const canonicalize = (value) => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(',')}}`;
};

const toBase64Url = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const sha256Hex = async (str) => {
  if (!globalThis.crypto?.subtle) return null;
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
};

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

const getWebGLSignals = () => {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return null;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      vendor: dbg ? String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) ?? '') : String(gl.getParameter(gl.VENDOR) ?? ''),
      renderer: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '') : String(gl.getParameter(gl.RENDERER) ?? ''),
      version: String(gl.getParameter(gl.VERSION) ?? ''),
      slVersion: String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION) ?? ''),
      maxTex: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) ?? 0),
      extCount: gl.getSupportedExtensions()?.length ?? 0,
    };
  } catch {
    return null;
  }
};

const getCanvasSignals = async () => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 36;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#f60';
    ctx.fillRect(10, 2, 60, 20);
    ctx.fillStyle = '#069';
    ctx.fillText('Vortex-Vote-FP', 2, 4);
    ctx.strokeStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.beginPath();
    ctx.arc(160, 18, 12, 0, Math.PI * 2);
    ctx.stroke();
    const digest = await sha256Hex(canvas.toDataURL());
    return digest ? digest.slice(0, 24) : null;
  } catch {
    return null;
  }
};

const getInstalledFontsHash = async () => {
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const sample = 'mmmmmmmmmmlli123!@#';
    const bases = ['monospace', 'sans-serif', 'serif'];
    const baseWidths = {};
    for (const base of bases) {
      ctx.font = `72px ${base}`;
      baseWidths[base] = ctx.measureText(sample).width;
    }
    const found = [];
    for (const font of FONT_CANDIDATES) {
      for (const base of bases) {
        ctx.font = `72px "${font}", ${base}`;
        if (ctx.measureText(sample).width !== baseWidths[base]) {
          found.push(font);
          break;
        }
      }
    }
    if (!found.length) return '';
    const digest = await sha256Hex(found.join(','));
    return digest ? digest.slice(0, 20) : found.join(',');
  } catch {
    return null;
  }
};

const getAudioSignals = async () => {
  try {
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx(1, 4096, 44100);
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(10000, ctx.currentTime);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-50, ctx.currentTime);
    comp.knee.setValueAtTime(40, ctx.currentTime);
    comp.ratio.setValueAtTime(12, ctx.currentTime);
    comp.attack.setValueAtTime(0, ctx.currentTime);
    comp.release.setValueAtTime(0.25, ctx.currentTime);
    osc.connect(comp);
    comp.connect(ctx.destination);
    osc.start(0);

    const rendered = await withTimeout(ctx.startRendering(), 120);
    if (!rendered) return null;
    const samples = rendered.getChannelData(0);
    let acc = 0;
    for (let i = 3000; i < Math.min(samples.length, 3500); i += 1) {
      acc += Math.abs(samples[i]);
    }
    return acc.toFixed(6);
  } catch {
    return null;
  }
};

const getBatterySignals = async () => {
  try {
    if (typeof navigator.getBattery !== 'function') return { supported: false };
    const bat = await withTimeout(navigator.getBattery(), 50);
    return { supported: Boolean(bat) };
  } catch {
    return { supported: false };
  }
};

const collectDeviceSignals = async () => {
  const [canvas, fonts, audio, battery] = await Promise.all([
    getCanvasSignals(),
    getInstalledFontsHash(),
    getAudioSignals(),
    getBatterySignals(),
  ]);

  let tzName = '';
  try {
    tzName = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  } catch { /* ignore */ }

  return {
    webgl: getWebGLSignals(),
    screen: {
      w: window.screen?.width ?? 0,
      h: window.screen?.height ?? 0,
      aw: window.screen?.availWidth ?? 0,
      ah: window.screen?.availHeight ?? 0,
      cd: window.screen?.colorDepth ?? 0,
      pd: window.screen?.pixelDepth ?? 0,
      dpr: Number((window.devicePixelRatio ?? 1).toFixed(2)),
    },
    fonts,
    audio,
    canvas,
    battery,
    tz: {
      name: tzName,
      offset: new Date().getTimezoneOffset(),
    },
    hw: {
      cores: navigator.hardwareConcurrency ?? 0,
      memory: navigator.deviceMemory ?? 0,
      touch: navigator.maxTouchPoints ?? 0,
      platform: navigator.platform ?? '',
      lang: navigator.language ?? '',
      langs: Array.isArray(navigator.languages) ? navigator.languages.slice(0, 5).join(',') : '',
      pdf: Boolean(navigator.pdfViewerEnabled),
    },
    auto: {
      webdriver: Boolean(navigator.webdriver),
    },
  };
};

let cachedHeadersPromise = null;

export const getDeviceHeaders = () => {
  if (!cachedHeadersPromise) {
    cachedHeadersPromise = (async () => {
      try {
        const signals = await collectDeviceSignals();
        const canonical = canonicalize(signals);
        const fingerprint = await sha256Hex(canonical);
        if (!fingerprint) return {};
        return {
          'X-Device-Fingerprint': fingerprint,
          'X-Device-Signals': toBase64Url(canonical),
        };
      } catch {
        return {};
      }
    })();
  }
  return cachedHeadersPromise;
};
