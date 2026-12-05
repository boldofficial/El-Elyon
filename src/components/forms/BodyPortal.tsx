'use client';

import type {ReactNode} from 'react';
import {createPortal} from 'react-dom';

/**
 * Renders full-screen form overlays at the end of <body>.
 *
 * The admin modals that open these forms are centered with a CSS transform, and
 * a transformed ancestor becomes the containing block for `position: fixed`
 * descendants, which clamped the "full-screen" editor to the modal's box.
 * Portaling escapes that. The forms only open after a click, so there is no
 * server render to hydrate against.
 */
export default function BodyPortal({children}: {children: ReactNode}) {
	if (typeof document === 'undefined') return null;
	return createPortal(children, document.body);
}
