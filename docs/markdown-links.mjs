/** Rewrite links authored for the previous base without changing source Markdown. */
export function rewriteDocsLinks(base) {
  return () => (tree) => {
    function visit(node) {
      if (typeof node.url === 'string' && node.url.startsWith('/1click/')) {
        node.url = `${base}${node.url.slice('/1click/'.length)}`;
      }
      if (Array.isArray(node.children)) node.children.forEach(visit);
    }
    visit(tree);
    if (tree.children?.[0]?.type === 'heading' && tree.children[0].depth === 1) {
      tree.children.shift();
    }
  };
}
