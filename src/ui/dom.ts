import { plural } from '../core/plural';
import { t } from '../i18n';

export { plural };

type Child = Node | string | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | ((event: never) => void)>;

const SVG_NS = 'http://www.w3.org/2000/svg';

function build<T extends Element>(node: T, attrs: Attrs, children: readonly Child[]): T {
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (typeof value === 'function') node.addEventListener(key.slice(2), value as unknown as EventListener);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  // Strings become text nodes: diary and LLM text never reaches the HTML parser.
  node.append(...children.filter((c): c is Node | string => Boolean(c)));
  return node;
}

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] =>
  build(document.createElement(tag), attrs, children);

export const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): SVGElementTagNameMap[K] =>
  build(document.createElementNS(SVG_NS, tag) as SVGElementTagNameMap[K], attrs, children);

/** For `replaceChildren`, which would print a missing card as text. */
export const present = (...nodes: (HTMLElement | null | undefined | false)[]): HTMLElement[] => nodes.filter((n): n is HTMLElement => Boolean(n));

export const signed = (n: number): string => (n > 0 ? `+${n}` : String(n).replace('-', '−'));
export const daysText = (n: number): string => t(`${n} ${plural(n, 'день', 'дня', 'дней')}`, `${n} ${n === 1 ? 'day' : 'days'}`);
