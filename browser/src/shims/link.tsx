import type { AnchorHTMLAttributes } from "react";
/** Stands in for next/link: GitHub Pages is static, so routes live after the #. */
export default function Link({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={`#${href}`} {...rest} />;
}
