/** Additional parser APIs used by the documentation-only exporters. */
declare module 'css-tree' {
  interface CssNode {
    loc?: { start: { line: number } };
  }
  interface ParseOptions {
    parseCustomProperty?: boolean;
  }
  function walk(
    node: CssNode,
    visitor: { enter?: (node: CssNode) => void; leave?: (node: CssNode) => void }
  ): void;
}
