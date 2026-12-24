// What the Library's column lists (docs/specs/013-workspace/explorer-designs.md "Columns"): the places looked up now
// and then, one press further than the ones used all day.
import {
  ImageIcon,
  PaletteIcon,
  ShapesIcon,
  StarIcon,
  TagIcon,
  TimelineIcon,
} from '@/components/primitives/explorer-icons';
import { SIDEBAR_LABELS } from '../../sidebar/sidebar-structure';
import type { SelectedNode } from '../../views';

export const LIBRARY_PLACES = [
  { kind: 'favourites', label: 'Favourites', Icon: StarIcon },
  { kind: 'tags', label: SIDEBAR_LABELS.tags, Icon: TagIcon },
  { kind: 'timeline', label: SIDEBAR_LABELS.timeline, Icon: TimelineIcon },
  { kind: 'gallery', label: SIDEBAR_LABELS.gallery, Icon: ImageIcon },
  { kind: 'themes', label: SIDEBAR_LABELS.themes, Icon: PaletteIcon },
  { kind: 'shape-libraries', label: SIDEBAR_LABELS.shapeLibraries, Icon: ShapesIcon },
] as const;

export const LIBRARY_FIRST: SelectedNode = { kind: LIBRARY_PLACES[0].kind };

export const inLibrary = (kind: SelectedNode['kind']): boolean =>
  LIBRARY_PLACES.some((place) => place.kind === kind);
