// The looks a profile photo can have: colors laid over it, each with a blend mode. The preview draws them as views and
// EffectBaker on a canvas, and the modes mean the same in both, so the saved photo looks like the preview.
export const EFFECTS = [
  { id: 'warm', label: 'Warm', layers: [['multiply', '#FFEBC8'], ['screen', '#1C0B00']] },
  { id: 'cold', label: 'Cold', layers: [['multiply', '#D2E8FF'], ['screen', '#000A20']] },
  { id: 'bw', label: 'B&W', layers: [['saturation', '#808080']] },
];

export const layersOf = (id) => EFFECTS.find((effect) => effect.id === id)?.layers ?? [];

// One effect at a time; tapping the one that's on turns it off.
export const toggleEffect = (current, id) => (current === id ? null : id);
