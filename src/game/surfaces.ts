import { TableSurfaceId, TableSurfaceSpec } from './types';

// Raised rim height & thickness for tables that have a frame (Cork Board)
export const LIP_HEIGHT = 1.6;
export const LIP_THICKNESS = 0.5;

/**
 * Table surfaces.
 * friction – multiplies every pen contact's Coulomb grip (higher = grippier, shorter slides)
 * bounce  – multiplies pen-vs-desk restitution (higher = livelier rebounds)
 * damping – multiplies air/varnish drag while sliding (higher = pens lose speed faster)
 * lip     – raised frame: pens hitting the edge rebound instead of falling off
 */
export const TABLE_SURFACES: TableSurfaceSpec[] = [
  {
    id: 'teak',
    name: 'Teak Bench',
    material: 'VARNISHED TEAK',
    feature: 'BALANCED // predictable grip & bounce',
    description: 'Classic varnished teakwood school desk. Honest grip, medium rebound.',
    friction: 1.35,
    bounce: 1.0,
    damping: 1.2,
    lip: false,
    roughness: 0.62,
    metalness: 0.02,
    clearcoat: 0.28,
    clearcoatRoughness: 0.38,
    bumpScale: 0.035,
    edgeColor: 0x8d5b2d,
    swatch: '#c38f54',
    transparent: false,
    opacity: 1,
  },
  {
    id: 'laminate',
    name: 'Lab Laminate',
    material: 'HPL LAMINATE',
    feature: 'SLICK // long glides, weak edge grip',
    description: 'Glossy science-lab laminate. Pens skate far and rarely stop on a dime.',
    friction: 0.8,
    bounce: 0.9,
    damping: 0.9,
    lip: false,
    roughness: 0.85,
    metalness: 0,
    clearcoat: 0.4,
    clearcoatRoughness: 0.2,
    bumpScale: 0.01,
    edgeColor: 0x9aa0a6,
    swatch: '#d9d3c3',
    transparent: false,
    opacity: 1,
  },
  {
    id: 'cork',
    name: 'Cork Board',
    material: 'COMPRESSED CORK',
    feature: 'GRIPPY // short stops · framed edge bounces pens back',
    description: 'Pinboard cork inside a wooden frame. Bites hard and the rim rebounds pens.',
    friction: 2.0,
    bounce: 0.45,
    damping: 1.6,
    lip: true,
    roughness: 1.0,
    metalness: 0,
    clearcoat: 0.05,
    clearcoatRoughness: 0.9,
    bumpScale: 0.09,
    edgeColor: 0x6b4a2a,
    swatch: '#b98a55',
    transparent: false,
    opacity: 1,
  },
  {
    id: 'felt',
    name: 'Felt Cloth',
    material: 'WOOL FELT',
    feature: 'DEAD // soaks momentum, almost no rebound',
    description: 'Thick wool baize. Every flick dies quickly; great for precision finishing blows.',
    friction: 1.8,
    bounce: 0.2,
    damping: 2.3,
    lip: false,
    roughness: 1.0,
    metalness: 0,
    clearcoat: 0,
    clearcoatRoughness: 1,
    bumpScale: 0.05,
    edgeColor: 0x2c4a44,
    swatch: '#2f5a52',
    transparent: false,
    opacity: 1,
  },
  {
    id: 'glass',
    name: 'Glass Sheet',
    material: 'TEMPERED GLASS',
    feature: 'ICE // endless slides, violent rebounds',
    description: 'Frosted tempered glass. Almost no friction — a single flick can cross the room.',
    friction: 0.35,
    bounce: 1.35,
    damping: 0.6,
    lip: false,
    roughness: 1.0,
    metalness: 0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    bumpScale: 0,
    edgeColor: 0xb8d6dd,
    swatch: '#cfe9ee',
    transparent: true,
    opacity: 0.86,
  },
  {
    id: 'marble',
    name: 'Marble Slab',
    material: 'POLISHED MARBLE',
    feature: 'HARD & LIVELY // fast, bouncy, unforgiving',
    description: 'Cold polished marble. Medium grip but the hardest, liveliest rebounds.',
    friction: 0.6,
    bounce: 1.2,
    damping: 0.8,
    lip: false,
    roughness: 1.0,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.15,
    bumpScale: 0.01,
    edgeColor: 0xd6d0c6,
    swatch: '#ece8e1',
    transparent: false,
    opacity: 1,
  },
];

export const TABLE_MAP: Record<TableSurfaceId, TableSurfaceSpec> = TABLE_SURFACES.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<TableSurfaceId, TableSurfaceSpec>
);
