export const go = (path) => {
  const hash = `#/${path}`;
  if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
};
export const parseRoute = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
