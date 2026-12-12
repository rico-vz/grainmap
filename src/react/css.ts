const injected = new Set<string>();

export function injectCss(id: string, css: string): void {
  if (injected.has(id) || typeof document === 'undefined') {
    return;
  }

  injected.add(id);
  const el = document.createElement('style');
  el.dataset.grainmap = id;
  el.textContent = css;
  document.head.append(el);
}
