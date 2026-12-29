// Map sources. Check each provider's terms before changing these.
self.CONFIG = {
  style: 'https://tiles.openfreemap.org/styles/liberty',
  dem: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  start: [83.70, 28.40], // Ghorepani / Poon Hill area
};
// Ignore the weekly version folder in map tile addresses, so saved tiles keep matching.
self.cacheKey = url => url.replace(/\/planet\/[^/]+\/(\d+\/\d+\/\d+\.pbf)/, '/planet/_/$1');
