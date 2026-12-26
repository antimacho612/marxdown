import { releaseOnClose } from './lazy-resources';

export async function loadMarp() {
  const { mountMarp, disposeMarp, ready } = await import('./lazy/marp');
  await ready;
  releaseOnClose(disposeMarp);
  return mountMarp;
}
