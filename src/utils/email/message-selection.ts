/** Read only this reader's light/shadow-DOM selection, never another pane's. */
export function messageSelection(
  roots: Array<HTMLElement | null>
): { text: string; rect: DOMRect } | null {
  const hosts = roots.filter((root): root is HTMLElement => !!root);
  const shadows = hosts.flatMap((root) =>
    Array.from(root.querySelectorAll<HTMLElement>('*')).flatMap((node) =>
      node.shadowRoot ? [node.shadowRoot] : []
    )
  );
  const candidates = [
    ...shadows.map((shadow) =>
      (shadow as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.()
    ),
    window.getSelection(),
  ];
  const ownedBy = (host: HTMLElement, node: Node | null): boolean => {
    if (!node) return false;
    const tree = node.getRootNode();
    return host.contains(node) || (tree instanceof ShadowRoot && ownedBy(host, tree.host));
  };
  for (const selection of candidates) {
    if (!selection) continue;
    let range: Range;
    // Chromium can retarget getRangeAt() to the host's parent. Composed ranges
    // retain the actual endpoints when the permitted open shadow roots are named.
    const composed = (
      selection as Selection & {
        getComposedRanges?: (options: { shadowRoots: ShadowRoot[] }) => StaticRange[];
      }
    ).getComposedRanges?.({ shadowRoots: shadows })?.[0];
    if (composed) {
      range = document.createRange();
      range.setStart(composed.startContainer, composed.startOffset);
      range.setEnd(composed.endContainer, composed.endOffset);
    } else if (!selection.isCollapsed && selection.rangeCount) range = selection.getRangeAt(0);
    else continue;
    // WebKit's document Selection can report collapsed while a composed
    // shadow selection is nonempty. Judge the actual range, not the retarget.
    if (range.collapsed) continue;
    const owner = hosts.find(
      (host) => ownedBy(host, range.startContainer) && ownedBy(host, range.endContainer)
    );
    if (!owner) continue;
    const text = range.toString().trim();
    if (!text || text.length >= 500) continue;
    const rect = range.getBoundingClientRect();
    const bounds = owner.getBoundingClientRect();
    if (
      (rect.width || rect.height) &&
      rect.bottom > Math.max(0, bounds.top) &&
      rect.top < Math.min(window.innerHeight, bounds.bottom) &&
      rect.right > 0 &&
      rect.left < window.innerWidth
    )
      return { text, rect };
  }
  return null;
}
