// TechXpress Worker.
//
// Registration is closed: every page request gets the closed notice below,
// and the site and portal are not served. The static build in ./dist is kept
// so the app can be switched back on by setting CLOSED to false.
//
// Non-page requests (a .js, .png, ...) and non-GET methods get a plain 404.

const CLOSED = true;

const CLOSED_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Registration closed · TechXpress</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center;
           font-family: system-ui, -apple-system, sans-serif; background: #0b0d12; color: #f2f4f8; }
    main { max-width: 36rem; padding: 2rem; text-align: center; }
    h1 { font-size: 2rem; margin: 0 0 1rem; }
    p { line-height: 1.6; color: #b8bfcc; margin: 0.5rem 0; }
  </style>
</head>
<body>
  <main>
    <h1>Registration is closed</h1>
    <p>Thank you for your interest in TechXpress VORTEX. Registration for this event has now closed.</p>
    <p>Please follow the official channels for updates.</p>
  </main>
</body>
</html>`;

const isPageRequest = (request, pathname) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  const lastSegment = pathname.slice(pathname.lastIndexOf('/') + 1);
  if (lastSegment.includes('.')) return false; // looks like a file
  const accept = request.headers.get('Accept') ?? '';
  return accept === '' || accept.includes('text/html') || accept.includes('*/*');
};

const PORTAL_PREFIX = '/vortex';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (CLOSED) {
      if (!isPageRequest(request, pathname)) {
        return new Response('Not found', { status: 404 });
      }
      return new Response(request.method === 'HEAD' ? null : CLOSED_PAGE, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (!isPageRequest(request, pathname)) {
      return new Response('Not found', { status: 404 });
    }

    const inPortal = pathname === PORTAL_PREFIX || pathname.startsWith(`${PORTAL_PREFIX}/`);
    // Fetch the directory path, not ".../index.html": the assets binding
    // redirects index.html to the bare directory under its default
    // html_handling, and we want the page itself.
    const shell = new URL(inPortal ? `${PORTAL_PREFIX}/` : '/', url);
    return env.ASSETS.fetch(new Request(shell, request));
  },
};
