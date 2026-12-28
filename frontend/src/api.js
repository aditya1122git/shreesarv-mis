// sessionStorage survives refresh and stays separate in independently opened tabs.
// Only a random cookie selector lives here; authentication tokens stay HttpOnly.
export function tabSession() {
  let scope = sessionStorage.getItem('mis-tab-session');
  if (!/^[a-f0-9]{32}$/.test(scope || '')) scope = beginTabSession();
  return scope;
}
export function beginTabSession() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const scope = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem('mis-tab-session', scope);
  return scope;
}
export function privateUrl(url) {
  return '/api' + url + (url.includes('?') ? '&' : '?') + '__misTab=' + tabSession();
}
export async function api(url, options = {}) {
  const {
    body,
    ...rest
  } = options;
  let response;
  try {
    response = await fetch('/api' + url, {
      credentials: 'same-origin',
      ...rest,
      headers: {
        ...(body && !(body instanceof FormData) ? {
          'Content-Type': 'application/json'
        } : {}),
        ...options.headers,
        'X-MIS-Tab': tabSession()
      },
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new Error('API unavailable. Start the backend and check your MongoDB connection.');
  }
  const type = response.headers.get('content-type') || '';
  if (!type.includes('application/json')) throw new Error('API unavailable. Start the backend and check your MongoDB connection.');
  const data = await response.json();
  if (!response.ok) {
    if (response.status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('mis-session-expired'));
    throw new Error(data.message || 'Request failed.');
  }
  return data;
}
export async function download(url, name) {
  const response = await fetch('/api' + url, {
    credentials: 'same-origin',
    headers: {'X-MIS-Tab': tabSession()}
  });
  if (!response.ok) {
    let data = {};
    try {
      data = await response.json();
    } catch {}
    throw new Error(data.message || 'Download failed.');
  }
  const blob = await response.blob(),
    href = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
export const money = n => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
}).format(n || 0);
export const label = s => String(s ?? '').replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
export const day = d => d ? new Date(d).toLocaleDateString('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kolkata'
}) : '—';
export const time = d => d ? new Date(d).toLocaleTimeString('en-IN', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata'
}) : '—';
export const today = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
}).format(new Date());
