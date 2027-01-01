import { svg } from './dom';

const PENCIL = ['.......##.', '......####', '.....#.###', '....#...#.', '...#...#..', '..#...#...', '.#...#....', '.##.#.....', '.###......'];

/** Drawn in squares like everything else here. */
export const pencil = (): SVGSVGElement => svg('svg', { viewBox: '0 0 10 9', width: 15, height: 13.5, 'aria-hidden': 'true', 'shape-rendering': 'crispEdges' },
  ...PENCIL.flatMap((row, y) => [...row].map((dot, x) => dot === '#' && svg('rect', { x, y, width: 1, height: 1, fill: 'currentColor' }))));
