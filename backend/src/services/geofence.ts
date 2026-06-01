const EARTH_RADIUS_METERS = 6371000;

function toRadians(value: number) {
  return (value * Math.PI) / 180;
}

export function distanceMeters(aLat: number, aLong: number, bLat: number, bLong: number) {
  const dLat = toRadians(bLat - aLat);
  const dLong = toRadians(bLong - aLong);
  const lat1 = toRadians(aLat);
  const lat2 = toRadians(bLat);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLong / 2) ** 2;

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

export function isInsideGeofence(
  userLat: number,
  userLong: number,
  centerLat: number,
  centerLong: number,
  radiusMeters: number
) {
  return distanceMeters(userLat, userLong, centerLat, centerLong) <= radiusMeters;
}
