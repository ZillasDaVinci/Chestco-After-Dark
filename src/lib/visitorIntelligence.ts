export function trackVisitor(event: string, dimension?: string, value?: number): void {
  window.dispatchEvent(new CustomEvent('chestco:visitor-metric', {detail:{event,dimension,value}}));
}
