import type { MDXComponents } from 'mdx/types';

/**
 * Rendu des guides MDX (brief SEO du 2026-12-22, §6) : les balises Markdown
 * reçoivent les classes de lecture des pages de course (`race-page.css`).
 * Fichier requis par `@next/mdx` avec l'App Router.
 */
const components: MDXComponents = {
  h2: (props) => <h2 className="rp-h2 rp-h2-flow" {...props} />,
  h3: (props) => <h3 className="rp-h3" {...props} />,
  p: (props) => <p className="rp-p" {...props} />,
  ul: (props) => <ul className="rp-list" {...props} />,
  ol: (props) => <ol className="rp-list rp-list-ordered" {...props} />,
};

export function useMDXComponents(): MDXComponents {
  return components;
}
