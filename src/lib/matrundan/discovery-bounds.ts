export type MapBounds = [number, number, number, number];
export function bufferBounds([west, south, east, north]: MapBounds): MapBounds {
  const dx = (east - west) / 4,
    dy = (north - south) / 4;
  return [
    Math.max(-180, west - dx),
    Math.max(-90, south - dy),
    Math.min(180, east + dx),
    Math.min(90, north + dy),
  ];
}
export function containsBounds(outer: MapBounds, inner: MapBounds) {
  return (
    outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3]
  );
}
