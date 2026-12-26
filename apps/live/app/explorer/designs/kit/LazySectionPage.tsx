'use client';

// SectionPage as the designs draw it: its code, Classic's lists among it, comes with the first such page opened, or
// once the Explorer is quiet (docs/specs/016-platform/web-performance.md "A surface that is not on screen loads when it
// is").
import dynamic from 'next/dynamic';

export const loadSectionPage = () => import('./SectionPage').then((m) => m.SectionPage);

export const SectionPage = dynamic(loadSectionPage, { ssr: false });
