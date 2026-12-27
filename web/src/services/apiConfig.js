const isDevelopment = () => {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    return host === 'localhost' ||
           host === '127.0.0.1' ||
           host.startsWith('192.168.') ||
           host.startsWith('10.');
  }
  return process.env.NODE_ENV === 'development';
};

export const getApiBaseUrl = () => {
  if (process.env.REACT_APP_API_BASE_URL) {
    return process.env.REACT_APP_API_BASE_URL.replace(/\/+$/, '');
  }

  if (isDevelopment()) {
    if (typeof window !== 'undefined') {
      const host = window.location.hostname;
      if (host.startsWith('192.168.') || host.startsWith('10.')) {
        return `${window.location.protocol}//${host}:5001`;
      }
    }
    return 'http://localhost:5001';
  }

  // In production on Vercel, use same-origin /api serverless functions
  return '';
};

export const getApiUrl = (endpoint) => {
  const baseUrl = getApiBaseUrl();
  const normalized = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return baseUrl ? `${baseUrl}${normalized}` : normalized;
};

const apiConfig = { getApiBaseUrl, getApiUrl };
export default apiConfig;
