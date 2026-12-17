const ASSET_KEYS = [
  'floor_tile',
  'elf',
  'wood_source',
  'paint_source',
  'paint_house',
  'fabric_source',
  'spring_source',
  'carpentry',
  'sewing',
  'assembly',
  'delivery_house',
  'sleigh',
  'trash',
];

export class AssetManager {
  constructor(basePath = './assets') {
    this.basePath = basePath;
    this.images = new Map();
    this.floorPattern = null;
    this.floorPatternCtx = null;
  }

  loadAll() {
    if (typeof Image === 'undefined') return Promise.resolve();
    const promises = ASSET_KEYS.map(
      (key) =>
        new Promise((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = `${this.basePath}/${key}.png`;
          this.images.set(key, img);
        })
    );
    return Promise.all(promises);
  }

  get(key) {
    const img = this.images.get(key);
    if (img && img.complete && img.naturalWidth > 0) {
      return img;
    }
    return null;
  }

  getFloorPattern(ctx) {
    const img = this.get('floor_tile');
    if (!img) return null;
    if (!this.floorPattern || this.floorPatternCtx !== ctx) {
      const pattern = ctx.createPattern(img, 'repeat');
      if (pattern && typeof DOMMatrix !== 'undefined' && pattern.setTransform) {
        const scale = 180 / img.naturalWidth;
        pattern.setTransform(new DOMMatrix().scale(scale, scale));
      }
      this.floorPattern = pattern;
      this.floorPatternCtx = ctx;
    }
    return this.floorPattern;
  }
}
